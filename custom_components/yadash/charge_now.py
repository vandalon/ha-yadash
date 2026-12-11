"""Charge now (SEM): one tap in a car's pop-up sets the SEM charge mode to "now" and switches the charger on (owner 2026-12-11: "now" alone waits,
the switch alone is switched off again by SEM). The mode it had before comes back when the charging is done (the charger draws less than DONE_W
for DONE_S), Pause charging is pressed, the car is unplugged, or the button is tapped again. A mode chosen by hand in between wins: no restore.
Running charges are stored, so a restart of Home Assistant keeps watching them."""
from __future__ import annotations

import logging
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


class ChargeNow:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.store = Store(hass, 1, "yadash.charge_now")
        self.runs: dict[str, dict[str, Any]] = {}   # per charge-mode select: prev (the mode to go back to), switch, pause, connected, power
        self.unsub: dict[str, list] = {}

    async def load(self) -> None:
        for mode, run in ((await self.store.async_load() or {}).get("runs") or {}).items():
            self.runs[mode] = run; self._watch(mode)

    def _save(self) -> None:
        self.store.async_delay_save(lambda: {"runs": self.runs}, 1)

    async def toggle(self, call: ServiceCall) -> None:
        d = dict(call.data); mode = d["mode"]; st = self.hass.states.get(mode)
        if st is None or "now" not in (st.attributes.get("options") or []): raise HomeAssistantError("YADASH: %s is not a charge mode with the choice 'now'" % mode)
        if mode in self.runs: await self._end(mode, True); return   # the lit button tapped again: stop, back to the mode before
        self.runs[mode] = {**d, "prev": st.state if st.state not in ("now", *BAD) else None}   # set to "now" by hand before: nothing to go back to
        self._save(); self._watch(mode)
        if st.state != "now": await self.hass.services.async_call("select", "select_option", {"entity_id": mode, "option": "now"}, blocking=True)
        if d.get("switch"): await self.hass.services.async_call(d["switch"].split(".")[0], "turn_on", {"entity_id": d["switch"]}, blocking=True)

    async def _end(self, mode: str, restore: bool) -> None:
        run = self.runs.pop(mode, None); self._unwatch(mode); self._save()   # first: our own mode change below must not look like a change by hand
        if run and restore and run.get("prev"):
            st = self.hass.states.get(mode)
            if st and st.state == "now" and run["prev"] in (st.attributes.get("options") or []):
                await self.hass.services.async_call("select", "select_option", {"entity_id": mode, "option": run["prev"]}, blocking=True)

    def _unwatch(self, mode: str) -> None:
        for u in self.unsub.pop(mode, []): u()

    def _watch(self, mode: str) -> None:
        self._unwatch(mode); run = self.runs[mode]; un = self.unsub[mode] = []
        end = lambda restore: self.hass.async_create_task(self._end(mode, restore))
        low = {"t": None}

        def low_off() -> None:
            if low["t"]: low["t"](); low["t"] = None

        @callback
        def done(_now) -> None:   # @callback: runs in the event loop, not in a worker thread
            low["t"] = None; end(True)

        def power_check() -> None:   # the timer runs while the charger draws less than DONE_W
            s = self.hass.states.get(run["power"]) if run.get("power") else None
            try: w = float(s.state) if s else None
            except ValueError: w = None
            if w is not None and w >= DONE_W: low_off()
            elif low["t"] is None: low["t"] = async_call_later(self.hass, DONE_S, done)

        @callback
        def changed(ev: Event) -> None:
            eid, new, old = ev.data["entity_id"], ev.data.get("new_state"), ev.data.get("old_state")
            if new is None or new.state in BAD: return
            if eid == mode and new.state != "now": end(False)   # another mode chosen by hand: that choice stays
            elif eid == run.get("pause") and old is not None and new.state != old.state: end(True)   # a button's state is the time of its last press
            elif eid == run.get("connected") and new.state == "off": end(True)
            elif eid == run.get("power"): power_check()

        un.append(async_track_state_change_event(self.hass, [e for e in (mode, run.get("pause"), run.get("connected"), run.get("power")) if e], changed))
        un.append(low_off)
        if run.get("power"): power_check()   # start: the car has DONE_S to begin drawing power


async def async_setup(hass: HomeAssistant, domain: str) -> None:
    """Once per Home Assistant run: the service and the watchers of stored charges."""
    if KEY in hass.data: return
    cn = hass.data[KEY] = ChargeNow(hass)
    await cn.load()
    hass.services.async_register(domain, "charge_now", cn.toggle, schema=SCHEMA)
