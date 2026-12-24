"""Room tile data without entities: the generated room templates (engine/generator.py ROOM_SENS) are tracked while a browser
is subscribed (ws yadash/rooms) and the values are pushed to the `yadash-room-tile` cards. Nothing is created in Home Assistant
(no entities, no recorder rows) and nothing is tracked while no dashboard is open. Writes per room are throttled
(ROOM_MIN_INTERVAL idle, ROOM_FAST_INTERVAL for ROOM_BURST s after a push) only for temperature, humidity and appliances; everything else is pushed at once, and only changed rooms are sent."""
from __future__ import annotations

import time
from typing import Any, Callable

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.event import TrackTemplate, async_call_later, async_track_template_result
from homeassistant.helpers.template import Template

from .const import ROOM_BURST, ROOM_FAST_INTERVAL, ROOM_MIN_INTERVAL, ROOM_SLOW_ATTRS, SENSOR_JITTER, SIGNAL_GENERATED


def _core(vals: dict, k: str) -> Any:
    """A value for the instant / throttled decision: the temperature and humidity parts of the tile text do not count."""
    v = vals.get(k)
    if k == "state" and isinstance(v, str): return " · ".join(t for t in v.split(" · ") if not t.endswith(("°", "%")))
    return v


def _plain(v: Any) -> Any:
    return v if v is None or isinstance(v, (str, int, float, bool, list, dict)) else str(v)


class RoomHub:
    def __init__(self, hass: HomeAssistant, mgr) -> None:
        self.hass = hass; self.mgr = mgr
        self._subs: dict[int, Callable[[dict], None]] = {}
        self._n = 0
        self._vals: dict[str, dict[str, Any]] = {}   # room -> rendered values (the cached bundle)
        self._sent: dict[str, dict[str, Any]] = {}   # room -> what the browsers last got
        self._last: dict[str, float] = {}
        self._burst: dict[str, float] = {}
        self._track: dict[str, Any] = {}; self._timers: dict[str, Any] = {}; self._pend: dict[str, Any] = {}   # _timers: room -> its start timer (until it fired)
        self._unsig = None

    @callback
    def subscribe(self, send: Callable[[dict], None]) -> Callable[[], None]:
        """send({room: values}) is called with the cached bundle now and with changed rooms later."""
        self._n += 1; sid = self._n
        self._subs[sid] = send
        if len(self._subs) == 1: self._start()

        def _unsub() -> None:
            self._subs.pop(sid, None)
            if not self._subs: self._stop()
        if self._sent:
            try: send({r: dict(v) for r, v in self._sent.items()})
            except Exception:
                _unsub()
                raise
        return _unsub

    @callback
    def _start(self) -> None:
        self._unsig = async_dispatcher_connect(self.hass, SIGNAL_GENERATED.format(self.mgr.entry.entry_id), self._restart)
        self._begin()

    def _specs(self) -> dict[str, dict[str, str]]:
        return {r: {k: v for k, v in t.items() if k not in ("name", "icon")} for r, t in (self.mgr.result.get("room_sensors") or {}).items()}

    @callback
    def _restart(self) -> None:
        """A regeneration: only the rooms whose templates changed are tracked again (an edit elsewhere re-renders nothing)."""
        new = self._specs(); old = getattr(self, "_spec", {})
        removed = {r: {} for r in self._sent if r not in new}
        if removed:
            self._broadcast(removed)
            if not self._subs:
                return
        if self._timers or set(self._track) != set(old):   # still starting, or out of step: everything again
            self._halt(); self._begin(); return
        gone = [r for r in old if new.get(r) != old[r]]
        for r in gone:
            tr = self._track.pop(r, None)
            if tr: tr.async_remove()
            p = self._pend.pop(r, None)
            if p: p()
            self._vals.pop(r, None)
            self._sent.pop(r, None)
        self._spec = new
        self._begin([r for r in new if new[r] != old.get(r)])

    @callback
    def _begin(self, only: list[str] | None = None) -> None:
        specs = self._specs()
        if only is None:
            # Settings may have changed with no subscribers or during staggered startup.
            previous = getattr(self, "_spec", {})
            for rid in set(self._vals) | set(self._sent):
                if rid not in specs or previous.get(rid) != specs[rid]:
                    self._vals.pop(rid, None)
                    self._sent.pop(rid, None)
            self._spec = specs
        todo = [(r, specs[r]) for r in (only if only is not None else specs) if r in specs]
        n = max(len(todo), 1)
        for i, (rid, spec) in enumerate(todo):   # the rooms start one after the other, not all at once
            d = SENSOR_JITTER[0] + (SENSOR_JITTER[1] - SENSOR_JITTER[0]) * i / n
            old = self._timers.pop(rid, None)
            if old: old()
            self._timers[rid] = async_call_later(self.hass, d, callback(lambda _n, r=rid, s=spec: self._room(r, s)))   # callback: a plain lambda runs in a worker thread, not allowed to touch the event loop

    @callback
    def _room(self, rid: str, spec: dict[str, str]) -> None:
        self._timers.pop(rid, None)
        keys = list(spec)
        tts = [TrackTemplate(Template(spec[k], self.hass), None) for k in keys]
        of = {id(t.template): k for t, k in zip(tts, keys)}
        vals = self._vals.setdefault(rid, {})

        @callback
        def _upd(event, updates) -> None:
            for u in updates:
                k = of.get(id(u.template))
                if k is not None: vals[k] = None if isinstance(u.result, Exception) else _plain(u.result)
            self._push(rid)

        tr = async_track_template_result(self.hass, tts, _upd)
        self._track[rid] = tr
        tr.async_refresh()

    @callback
    def _push(self, rid: str) -> None:
        cur = self._vals.get(rid) or {}; old = self._sent.get(rid)
        if cur == old: return
        fast = old is None or any(_core(cur, k) != _core(old, k) for k in set(cur) | set(old) if k not in ROOM_SLOW_ATTRS)   # lights, motion, doors, windows, media, alerts: at once
        now = time.monotonic()
        wait = (ROOM_FAST_INTERVAL if now < self._burst.get(rid, 0) else ROOM_MIN_INTERVAL) - (now - self._last.get(rid, 0))
        if not fast and wait > 0:
            if rid not in self._pend: self._pend[rid] = async_call_later(self.hass, wait, callback(lambda _n, r=rid: self._trail(r)))
            return
        if self._pend.get(rid): self._pend.pop(rid)()
        self._sent[rid] = dict(cur); self._last[rid] = now; self._burst[rid] = now + ROOM_BURST
        self._broadcast({rid: cur})

    def _broadcast(self, rooms: dict[str, dict[str, Any]]) -> None:
        for sid, send in list(self._subs.items()):
            try: send({rid: dict(values) for rid, values in rooms.items()})
            except Exception:  # a disconnected browser must not interrupt delivery to the others
                self._subs.pop(sid, None)
        if not self._subs: self._stop()

    @callback
    def _trail(self, rid: str) -> None:
        self._pend.pop(rid, None); self._push(rid)

    @callback
    def _halt(self) -> None:
        for t in self._timers.values(): t()
        self._timers.clear()
        for t in self._track.values(): t.async_remove()
        self._track.clear()
        for t in self._pend.values(): t()
        self._pend.clear()

    @callback
    def shutdown(self) -> None:
        """The entry unloads: tell the subscribers that this subscription ended (the tiles subscribe again, to the next entry's hub), drop them and every tracker."""
        subs = list(self._subs.values()); self._subs.clear(); self._stop()
        for send in subs:
            try: send(None)   # None = ended
            except Exception: pass  # noqa: BLE001 - a closed socket

    @callback
    def _stop(self) -> None:
        self._halt()
        if self._unsig: self._unsig(); self._unsig = None
