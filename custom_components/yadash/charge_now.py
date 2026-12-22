"""Charge now (SEM): one tap in a car's pop-up sets the SEM charge mode to "now" and switches the charger on (owner 2026-12-11: "now" alone waits,
the switch alone is switched off again by SEM). The mode it had before comes back when the charging is done (the charger draws less than DONE_W
for DONE_S), Pause charging is pressed, the car is unplugged, or the button is tapped again. A mode chosen by hand in between wins: no restore.
Running charges are stored, so a restart of Home Assistant keeps watching them."""
from __future__ import annotations

import asyncio
import logging
import math
from typing import Any

import voluptuous as vol
from homeassistant.core import Event, HomeAssistant, ServiceCall, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.event import async_call_later, async_track_state_change_event
from homeassistant.helpers.storage import Store

_LOGGER = logging.getLogger(__name__)
KEY = "yadash_charge_now"
DONE_W, DONE_S = 100, 300   # below 100 W for 5 minutes = the car takes no more: done
SCHEMA = vol.Schema({vol.Required("mode"): cv.entity_id, vol.Optional("switch"): cv.entity_id, vol.Optional("pause"): cv.entity_id,
                     vol.Optional("connected"): cv.entity_id, vol.Optional("power"): cv.entity_id})
BAD = ("unknown", "unavailable", None)


def _watts(state) -> float | None:
    if state is None: return None
    scale = {"mW": 0.001, "W": 1, "kW": 1000, "MW": 1000000}.get(state.attributes.get("unit_of_measurement"))
    if scale is None: return None
    try: watts = float(state.state) * scale
    except (ValueError, TypeError): return None
    return watts if math.isfinite(watts) else None


class ChargeNow:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.store = Store(hass, 1, "yadash.charge_now")
        self.runs: dict[str, dict[str, Any]] = {}   # per charge-mode select: prev (the mode to go back to), switch, pause, connected, power
        self.unsub: dict[str, list] = {}
        self._locks: dict[str, asyncio.Lock] = {}
        self._retries = {}

    async def load(self) -> None:
        for mode, run in ((await self.store.async_load() or {}).get("runs") or {}).items():
            current = self.hass.states.get(mode)
            if current and current.state not in (*BAD, "now"):
                self._save()
                continue
            self.runs[mode] = run
            self._watch(mode, resumed=True)

    def _save(self) -> None:
        self.store.async_delay_save(lambda: {"runs": self.runs}, 1)

    async def toggle(self, call: ServiceCall) -> None:
        d = dict(call.data); mode = d["mode"]
        async with self._locks.setdefault(mode, asyncio.Lock()):
            if mode in self.runs:
                warning = await self._finish(mode, True)
                if warning:
                    raise HomeAssistantError(warning)
                return
            st = self.hass.states.get(mode)
            if not st or st.state in BAD or "now" not in (st.attributes.get("options") or []):
                raise HomeAssistantError(f"YADASH: {mode} has no available charge mode with the choice 'now'")
            self.runs[mode] = {**d, "prev": st.state if st.state != "now" else None}
            self._save(); self._watch(mode)
            try:
                if st.state != "now": await self.hass.services.async_call("select", "select_option", {"entity_id": mode, "option": "now"}, blocking=True)
                if d.get("switch"): await self.hass.services.async_call(d["switch"].split(".")[0], "turn_on", {"entity_id": d["switch"]}, blocking=True)
            except Exception:
                try:
                    await self._finish(mode, True)
                except Exception:
                    _LOGGER.debug("YADASH: charge startup rollback will be retried", exc_info=True)
                raise

    async def _end(self, mode: str, run: dict, restore: bool) -> None:
        async with self._locks.setdefault(mode, asyncio.Lock()):
            if self.runs.get(mode) is not run:
                return
            try:
                await self._finish(mode, restore)
            except Exception:
                _LOGGER.debug("YADASH: charge-mode restore for %s will be retried", mode, exc_info=True)

    def _retry_restore(self, mode: str, run: dict) -> None:
        if mode in self._retries:
            return

        @callback
        def retry(_now):
            self._retries.pop(mode, None)
            self.hass.async_create_task(self._end(mode, run, True))

        self._retries[mode] = async_call_later(self.hass, 30, retry)

    async def _finish(self, mode: str, restore: bool) -> str | None:
        run = self.runs[mode]
        warning = None
        if restore:
            run["restoring"] = True
            self._save()
            st = self.hass.states.get(mode)
            if not st or st.state in BAD: return None   # retry when the mode comes back
            if st.state == "now":
                try:
                    previous = run.get("prev")
                    if previous and previous in (st.attributes.get("options") or []):
                        await self.hass.services.async_call("select", "select_option", {"entity_id": mode, "option": previous}, blocking=True)
                    else:
                        if switch := run.get("switch"):
                            await self.hass.services.async_call(switch.split(".")[0], "turn_off", {"entity_id": switch}, blocking=True)
                        if previous:
                            warning = f"YADASH: the previous charge mode is no longer available for {mode}. Choose a charge mode."
                            _LOGGER.warning("%s", warning)
                except Exception:
                    self._retry_restore(mode, run)
                    raise
        self._unwatch(mode)
        self.runs.pop(mode)
        self._save()
        return warning

    def _unwatch(self, mode: str) -> None:
        if cancel := self._retries.pop(mode, None):
            cancel()
        for u in self.unsub.pop(mode, []): u()

    def _watch(self, mode: str, *, resumed: bool = False) -> None:
        self._unwatch(mode); run = self.runs[mode]; un = self.unsub[mode] = []
        end = lambda restore: self.hass.async_create_task(self._end(mode, run, restore))
        low = {"t": None}

        def low_off() -> None:
            if low["t"]: low["t"](); low["t"] = None

        @callback
        def done(_now) -> None:   # @callback: runs in the event loop, not in a worker thread
            low["t"] = None
            watts = _watts(self.hass.states.get(run["power"]))
            if watts is not None and watts < DONE_W: end(True)

        def power_check() -> None:   # the timer runs while the charger draws less than DONE_W
            s = self.hass.states.get(run["power"]) if run.get("power") else None
            w = _watts(s)
            if w is None or w >= DONE_W: low_off()
            elif low["t"] is None: low["t"] = async_call_later(self.hass, DONE_S, done)

        @callback
        def changed(ev: Event) -> None:
            eid, new, old = ev.data["entity_id"], ev.data.get("new_state"), ev.data.get("old_state")
            if eid == run.get("power"):
                power_check()
                return
            if new is None or new.state in BAD: return
            if eid == mode and new.state != "now": end(False)   # another mode chosen by hand: that choice stays
            elif eid == mode and run.get("restoring"): end(True)
            elif eid == run.get("pause") and old is not None and old.state != "unavailable" and new.state != old.state: end(True)   # a button's state is the time of its last press
            elif eid == run.get("connected") and new.state == "off": end(True)

        un.append(async_track_state_change_event(self.hass, [e for e in (mode, run.get("pause"), run.get("connected"), run.get("power")) if e], changed))
        un.append(low_off)
        cable = self.hass.states.get(run["connected"]) if resumed and run.get("connected") else None
        if run.get("restoring") or (cable and cable.state == "off"): end(True)
        elif run.get("power"): power_check()


async def async_setup(hass: HomeAssistant, domain: str) -> None:
    """Once per Home Assistant run: the service and the watchers of stored charges."""
    if KEY in hass.data: return
    cn = hass.data[KEY] = ChargeNow(hass)
    await cn.load()
    hass.services.async_register(domain, "charge_now", cn.toggle, schema=SCHEMA)
