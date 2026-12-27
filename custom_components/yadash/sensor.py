"""The two alert sensors (errors / warnings), rendered server-side from the generated templates. The room tiles have no entities (rooms_hub.py)."""
from __future__ import annotations

import asyncio
import logging
import time
from datetime import timedelta
from typing import Any

from homeassistant.components.sensor import SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.event import TrackTemplate, async_call_later, async_track_state_change_event, async_track_template_result, async_track_time_interval
from homeassistant.helpers.restore_state import RestoreEntity
from homeassistant.helpers.template import Template
from homeassistant.util import dt as dt_util

from .engine.generator import APP_KEYS
from .engine.ev import CHARGER_POWER_MAX_AGE_S, CHARGING_POWER_W, charger_watts
from .const import DOMAIN, SENSOR_FAST_ATTRS, SENSOR_JITTER, SENSOR_MIN_INTERVAL, SIGNAL_GENERATED

_LOGGER = logging.getLogger(__name__)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, add: AddEntitiesCallback) -> None:
    mgr = hass.data[DOMAIN][entry.entry_id]
    G = mgr.result.get("profile", {}).get("general", {})
    ents: list[Any] = []
    from . import energy_prefs
    from .engine.energy_today import has_sources
    if any(has_sources(await energy_prefs(hass)).values()): ents.append(EnergyTodaySensor(hass, mgr))   # today's cost of the Energy dashboard sources (one sensor, no YAML)
    evc = mgr.result.get("ev_cost") or {}
    if evc.get("price") and evc.get("energy"): ents.append(EvChargeCostSensor(hass, mgr))   # the cost of charging the car (solar counts as free); none without a price sensor
    for entity_id, meter in (mgr.result.get("ev_meters") or {}).items():
        ents.append(EvChargerMeterSensor(mgr, entity_id, meter["power"], meter["switch"]))
    jit = lambda i: SENSOR_JITTER[0] + (SENSOR_JITTER[1] - SENSOR_JITTER[0]) * i / 2
    if mgr.result.get("alerts"):
        for i, k in enumerate(("errors", "warnings")):
            ents.append(TemplateSensor(mgr, f"alerts_{k}", G["alert_sensors"][i], f"Alerts {k}", "mdi:alert-circle-outline" if k == "errors" else "mdi:battery-alert-variant-outline",
                                       lambda k=k: (mgr.result.get("alerts") or {}).get(k), jit(i)))
    from .engine.climate_action import needs_estimate
    W = next((x.entity_id for x in hass.states.async_all("weather")), None)   # the outdoor temperature, when there is a weather entity
    done = {x.entity_id for x in hass.states.async_all("climate") if needs_estimate(x.attributes)}
    ents += [ClimateActionSensor(hass, mgr, e, W) for e in sorted(done)]   # heat or cool in auto mode, for climates that do not say it
    if mgr.result.get("profile", {}).get("home", {}).get("people"): ents.append(PlaceSensor(hass, mgr))
    if mgr.result.get("alerts"): ents.append(FailedIntegrationsSensor(hass, mgr))   # failed integrations in the errors alerts (Home alerts pop-up)
    if mgr.result.get("offline_scan") is not None: ents.append(OfflineDevicesSensor(hass, mgr))   # built-in offline detection, every 5 minutes (no offline_devices_entity)
    mgr.sensor_ids.update(e.unique_id for e in ents)
    add(ents)

    @callback
    def _late(ev):   # a climate that loads after YADASH (a cloud air conditioner at start) or was unavailable then: its sensor now, else its tile stays grey
        e, new = ev.data.get("entity_id", ""), ev.data.get("new_state")
        if not e.startswith("climate.") or e in done or new is None or not needs_estimate(new.attributes): return
        done.add(e); add([ClimateActionSensor(hass, mgr, e, W)])
    entry.async_on_unload(hass.bus.async_listen("state_changed", _late))


class EvChargerMeterSensor(SensorEntity):
    """Charger evidence shared by the Home tile and the EV pop-up."""
    _attr_should_poll = False
    _attr_entity_registry_visible_default = False
    _unrecorded_attributes = frozenset({"watts"})

    def __init__(self, mgr, entity_id: str, power: str | None, switch: str | None) -> None:
        self.entity_id = entity_id
        self._attr_unique_id = f"{mgr.entry.entry_id}_{entity_id.removeprefix('sensor.yadash_')}"
        self._attr_name = "EV charger status " + entity_id.removeprefix("sensor.yadash_ev_meter_").replace("_", " ")
        self._power = power
        self._switch = switch
        self._attr_native_value = None
        self._attr_extra_state_attributes = {}

    async def async_added_to_hass(self) -> None:
        watched = [entity for entity in (self._power, self._switch) if entity]
        self.async_on_remove(async_track_state_change_event(self.hass, watched, self._update))
        if self._power:
            # A meter can stop reporting with no state-change event or continue to report the same value.
            self.async_on_remove(async_track_time_interval(self.hass, self._update, timedelta(minutes=1)))
        self._update()

    @callback
    def _update(self, _event=None) -> None:
        meter = self.hass.states.get(self._power) if self._power else None
        switch = self.hass.states.get(self._switch) if self._switch else None
        switch_state = switch.state if switch else None
        watts = charger_watts(meter)
        if watts is None or watts < 0 or (dt_util.utcnow() - meter.last_reported).total_seconds() >= CHARGER_POWER_MAX_AGE_S:
            watts = None

        if switch_state in ("on", "off"):
            status = "charging" if switch_state == "on" else "off"
        elif watts is not None:
            status = "charging" if watts >= CHARGING_POWER_W else "off"
        else:
            status = None
        attrs = {} if watts is None else {"watts": watts}
        if status != self._attr_native_value or attrs != self._attr_extra_state_attributes:
            self._attr_native_value = status
            self._attr_extra_state_attributes = attrs
            self.async_write_ha_state()


class ClimateActionSensor(RestoreEntity, SensorEntity):
    """The mode to show on the tile badge of a climate without hvac_action: in an automatic mode "heat" or "cool" from the room temperature,
    its target, the last result (history) and the outdoor temperature, else the mode itself (engine/climate_action.py)."""
    _attr_should_poll = False
    _attr_icon = "mdi:thermostat-auto"

    def __init__(self, hass, mgr, climate: str, weather: str | None) -> None:
        from .engine.climate_action import action_sensor_id
        self._c = climate; self._w = weather
        self._attr_unique_id = f"{mgr.entry.entry_id}_action_{climate}"
        self.entity_id = action_sensor_id(climate)
        self._attr_name = (hass.states.get(climate).attributes.get("friendly_name") or climate) + " action"
        self._attr_native_value = None

    async def async_added_to_hass(self) -> None:
        from homeassistant.helpers.event import async_track_state_change_event
        last = await self.async_get_last_state()
        self._hist = (last.attributes.get("last_seen") if last else None) or (last.state if last and last.state in ("heat", "cool") else None)   # history: the last heat or cool, also while amber shows
        self.async_on_remove(async_track_state_change_event(self.hass, [self._c] + ([self._w] if self._w else []), callback(lambda e: self._update())))   # callback: runs in the event loop (a plain lambda ran in a worker thread, the write failed and the sensor kept its old value)
        self._update()

    @callback
    def _update(self) -> None:
        from .engine.climate_action import estimate
        s = self.hass.states.get(self._c)
        if s is None:
            if self._attr_native_value is not None:
                self._attr_native_value = None
                self.async_write_ha_state()
            return
        a = s.attributes; f = lambda v: float(v) if isinstance(v, (int, float)) or (isinstance(v, str) and v.replace(".", "", 1).lstrip("-").isdigit()) else None
        cur = f(a.get("current_temperature"))
        low = f(a.get("target_temp_low")) if a.get("target_temp_low") is not None else f(a.get("temperature"))
        high = f(a.get("target_temp_high")) if a.get("target_temp_high") is not None else f(a.get("temperature"))
        w = self.hass.states.get(self._w) if self._w else None
        out = f(w.attributes.get("temperature")) if w and w.state not in ("unavailable", "unknown") else None
        # The estimator's margins are degrees Celsius. Weather has its own display unit.
        unit = a.get("temperature_unit") or self.hass.config.units.temperature_unit
        def celsius(value, display):
            return (value - 32) / 1.8 if value is not None and display == "°F" else value
        cur, low, high = (celsius(v, unit) for v in (cur, low, high))
        if out is not None: out = celsius(out, w.attributes.get("temperature_unit") or unit)
        prev = self._attr_native_value
        v = estimate(s.state, cur, low, high, out, self._hist)
        if v in ("heat", "cool"): self._hist = v; self._attr_extra_state_attributes = {"last_seen": v}
        if v != prev or self._attr_native_value is None: self._attr_native_value = v; self.async_write_ha_state()


SPEC_META = ("name", "icon", "state_from", "merge", "rate_limit")   # keys of a sensor spec that are no templates


class TemplateSensor(SensorEntity):
    _attr_should_poll = False
    # visual / helper attributes: needed by the dashboard (state machine) but not worth recording in the history
    _unrecorded_attributes = frozenset({"color", "bg", "motion", "pet", "appliances", "appliance_left", "items", *APP_KEYS})

    def __init__(self, mgr, key: str, entity_id: str, name: str, icon: str | None, source, delay: float = 0) -> None:
        self._mgr = mgr; self._source = source; self._delay = delay
        self._last = 0.0; self._shown: tuple | None = None; self._pending = None; self._start = None
        self._attr_unique_id = f"{mgr.entry.entry_id}_{key}"
        self.entity_id = entity_id
        self._attr_name = name
        self._attr_icon = icon
        self._attrs: dict[str, Any] = {}
        self._unsub = None

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL_GENERATED.format(self._mgr.entry.entry_id), self._track))
        self._track()

    @callback
    def _track(self) -> None:
        """(Re)start the templates after a small per-sensor delay, so the sensors do not all render at once. A regeneration that left
        this sensor's templates as they were keeps the running tracker (no re-render burst after every edit)."""
        if self._unsub and getattr(self, "_tpls", None) == {k: v for k, v in (self._source() or {}).items() if k not in SPEC_META}: return
        if self._start: self._start(); self._start = None
        self._start = async_call_later(self.hass, self._delay, self._begin)

    @callback
    def _begin(self, _now=None) -> None:
        self._start = None
        if self._unsub: self._unsub.async_remove(); self._unsub = None
        spec = self._source() or {}
        tpls = {k: v for k, v in spec.items() if k not in SPEC_META}
        cnt = spec.get("state_from")   # the state is the number of items of that template (no second render of the same template)
        merge = spec.get("merge") or {}; part_of = {p: dst for dst, ps in merge.items() for p in ps}; parts: dict[str, Any] = {}   # templates whose lists are joined into one attribute
        rl = spec.get("rate_limit") or {}
        self._tpls = tpls
        if not tpls: return
        order = list(tpls)
        tts = [TrackTemplate(Template(tpls[k], self.hass), None, float(rl[k]) if rl.get(k) else None) for k in order]   # rate_limit: a heavy template renders at most that often
        key_of = {id(t.template): k for t, k in zip(tts, order)}

        @callback
        def _update(event, updates) -> None:
            for u in updates:
                k = key_of.get(id(u.template))
                if k is None: continue
                v = None if isinstance(u.result, Exception) else u.result
                if k == "state":
                    s = "" if v is None else str(v)
                    self._attr_native_value = s[:255]
                elif k in part_of:
                    parts[k] = v if isinstance(v, (list, tuple)) else []
                    dst = part_of[k]; joined = [x for p in merge[dst] for x in parts.get(p, [])]
                    self._attrs[dst] = joined
                    if dst == cnt: self._attr_native_value = str(len(joined))
                else:
                    self._attrs[k] = v
                    if k == cnt: self._attr_native_value = str(len(v)) if isinstance(v, (list, tuple)) else "0"
            self._write()

        self._unsub = async_track_template_result(self.hass, tts, _update)
        self._unsub.async_refresh()

    @callback
    def _write(self) -> None:
        """Write only a changed value; at most once per SENSOR_MIN_INTERVAL, except playing / alert changes (at once). A trailing write lands the last value."""
        cur = (self._attr_native_value if hasattr(self, "_attr_native_value") else None, tuple(sorted((k, str(v)) for k, v in self._attrs.items())))
        if cur == self._shown: return
        if self._shown is None: fast = True
        else:
            a, b = dict(cur[1]), dict(self._shown[1])   # once, not once per fast key
            fast = any(a.get(k) != b.get(k) for k in SENSOR_FAST_ATTRS)
        wait = SENSOR_MIN_INTERVAL - (time.monotonic() - self._last)
        if not fast and wait > 0:
            if self._pending is None: self._pending = async_call_later(self.hass, wait, self._trail)
            return
        self._flush(cur)

    @callback
    def _trail(self, _now=None) -> None:
        self._pending = None
        self._write()

    @callback
    def _flush(self, cur) -> None:
        if self._pending: self._pending(); self._pending = None
        self._shown = cur; self._last = time.monotonic(); self.async_write_ha_state()

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return self._attrs

    async def async_will_remove_from_hass(self) -> None:
        if self._unsub: self._unsub.async_remove()
        if self._start: self._start()
        if self._pending: self._pending()


def _local_day_end(start):
    from datetime import timedelta
    return (start + timedelta(days=1)).timestamp()


class EnergyTodaySensor(RestoreEntity, SensorEntity):
    """Today's electricity (import - export compensation) and gas cost from the Energy dashboard preferences, with the day's kWh as attributes.
    Computed from recorder statistics off the event loop (engine/energy_today.py): every few minutes, shortly after the grid totals change and at midnight.
    State = net cost today (all sources), None until computed. A restart recomputes the day from history."""
    _attr_should_poll = False
    _attr_icon = "mdi:cash"
    _attr_has_entity_name = False
    _unrecorded_attributes = frozenset({"import_kwh", "export_kwh", "gas_amount", "gas_unit", "import_cost", "compensation", "electricity_cost", "gas_cost", "day", "sources"})

    def __init__(self, hass: HomeAssistant, mgr) -> None:
        from .engine.energy_today import ENTITY
        self._mgr = mgr
        self._attr_unique_id = f"{mgr.entry.entry_id}_energy_today"
        self.entity_id = ENTITY
        self._attr_name = "YADASH energy today"
        self._attr_native_value = None
        self._attrs: dict[str, Any] = {}
        self._busy = False; self._again = False; self._failed = False; self._later = None; self._last = 0.0
        self._removed = False

    @property
    def native_unit_of_measurement(self) -> str | None:
        return self.hass.config.currency

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return self._attrs

    async def async_added_to_hass(self) -> None:
        from datetime import timedelta
        from homeassistant.core import CoreState
        from homeassistant.helpers.event import async_track_state_change_event, async_track_time_change, async_track_time_interval
        from homeassistant.helpers.start import async_at_started
        from .engine.energy_today import plan
        last = await self.async_get_last_state()   # shown until the recompute lands, only for the same day (never yesterday's cost)
        if last is not None and last.attributes.get("day") == dt_util.now().date().isoformat() and last.state not in ("unknown", "unavailable", ""):
            try: self._attr_native_value = float(last.state); self._attrs = {k: v for k, v in last.attributes.items() if k in self._unrecorded_attributes}
            except ValueError: pass
        self.async_on_remove(async_track_time_interval(self.hass, self._on_interval, timedelta(minutes=5)))
        self.async_on_remove(async_track_time_change(self.hass, self._on_midnight, hour=0, minute=0, second=15))   # the new day
        prefs = await self._prefs()
        ids = sorted({it["energy"] for items in plan(prefs).values() for it in items})
        if ids: self.async_on_remove(async_track_state_change_event(self.hass, ids, self._on_state))
        self.async_on_remove(async_at_started(self.hass, self._on_started))

    # Every listener is a @callback: a plain function would run in an executor thread, where hass.async_create_task is not allowed.
    @callback
    def _on_interval(self, _now=None) -> None: self._request()

    @callback
    def _on_midnight(self, _now=None) -> None: self._request(True)

    @callback
    def _on_state(self, _event=None) -> None: self._request()

    @callback
    def _on_started(self, _hass=None) -> None: self._request(True)

    async def async_will_remove_from_hass(self) -> None:
        self._removed = True
        if self._later: self._later(); self._later = None

    async def _prefs(self):
        from . import energy_prefs
        return await energy_prefs(self.hass)

    @callback
    def _request(self, now: bool = False) -> None:
        """Ask for a recompute: at most one running, state changes at most once a minute (a trailing run lands the last)."""
        if self._removed: return
        if self._busy: self._again = True; return
        wait = 0 if now else 60 - (time.monotonic() - self._last)
        if wait > 0:
            if self._later is None: self._later = async_call_later(self.hass, wait, self._trail)
            return
        if self._later: self._later(); self._later = None
        self._busy = True
        self.hass.async_create_task(self._run())

    @callback
    def _trail(self, _now=None) -> None:
        self._later = None; self._request(True)

    async def _run(self) -> None:
        if self._removed: return
        try:
            await self._refresh()
        except Exception:  # noqa: BLE001 - the dashboard shows no cost, never an error
            (_LOGGER.debug if self._failed else _LOGGER.warning)("YADASH: energy today failed", exc_info=True); self._failed = True   # the first failure is visible, repeats are not
        finally:
            self._busy = False; self._last = time.monotonic()
            if self._again: self._again = False; self._request()

    async def _refresh(self) -> None:
        from homeassistant.components.recorder import get_instance
        from .engine import energy_today as E
        prefs = await self._prefs()
        p = E.plan(prefs)
        cs = self._cost_sensors()
        w = E.wanted(p, cs)
        start = dt_util.start_of_local_day(); st = start.timestamp()
        rec = get_instance(self.hass)
        stats = await rec.async_add_executor_job(_stats, self.hass, start, w["energy"] + w["cost"])
        pts = await rec.async_add_executor_job(_history, self.hass, start, w["price"]) if w["price"] else {}
        end = _local_day_end(start)
        now_price, units = {}, {}
        for e in w["price"]:
            x = self.hass.states.get(e)
            if x is None: continue
            units[e] = x.attributes.get("unit_of_measurement")
            try: now_price[e] = float(x.state)
            except (TypeError, ValueError): pass
        res = E.compute(p, st, end, {k: stats.get(k) for k in w["energy"]}, {k: stats.get(k) for k in w["cost"]},
                        now_price=now_price, cost_sensors=cs, units=units, price_history=pts)
        gas = next((it["energy"] for it in p["gas"]), None)
        gx = self.hass.states.get(gas) if gas else None
        res["gas_unit"] = gx.attributes.get("unit_of_measurement") if gx else None
        if self._removed: return
        if start.date() != dt_util.now().date():
            self._again = True
            return
        res["day"] = start.date().isoformat()
        res["sources"] = {k: len(v) for k, v in p.items()}
        self._attr_native_value = res.pop("cost")
        self._attrs = res
        self.async_write_ha_state()

    def _cost_sensors(self) -> dict:
        """Home Assistant's own cost sensors per energy statistic (what the Energy dashboard reads): energy/info `cost_sensors`."""
        try:
            d = self.hass.data.get("energy")
            cs = d.get("cost_sensors") if isinstance(d, dict) else getattr(d, "cost_sensors", None)
            return dict(cs or {})
        except Exception:  # noqa: BLE001
            return {}


class EvChargeCostSensor(EnergyTodaySensor):
    """The cost of charging the car today: per period (15 min or 1 h) EV energy x (1 - solar share) x price (engine/ev_cost.py).
    Attributes: the current (or last) session and this month. The month keeps its days in the state (restored after a restart);
    today and yesterday are computed again from the recorder statistics every few minutes."""
    _attr_icon = "mdi:ev-station"
    _unrecorded_attributes = frozenset({"day", "kwh_today", "solar_kwh_today", "session_cost", "session_kwh", "session_start", "session_active", "month", "month_cost", "month_complete", "month_days", "price_entity", "period_minutes"})

    def __init__(self, hass: HomeAssistant, mgr) -> None:
        super().__init__(hass, mgr)
        from .engine.ev_cost import ENTITY
        self._attr_unique_id = f"{mgr.entry.entry_id}_ev_charge_cost"
        self.entity_id = ENTITY
        self._attr_name = "YADASH EV charge cost today"

    @property
    def native_unit_of_measurement(self) -> str | None:   # the currency of the price sensor (EUR/kWh -> EUR), else Home Assistant's
        pe = ((self._mgr.result or {}).get("ev_cost") or {}).get("price"); x = self.hass.states.get(pe) if pe else None
        u = str((x.attributes.get("unit_of_measurement") if x else "") or "")
        return u.split("/")[0].strip() if "/" in u else self.hass.config.currency

    async def async_added_to_hass(self) -> None:
        from datetime import timedelta
        from homeassistant.helpers.event import async_track_time_change, async_track_time_interval
        from homeassistant.helpers.start import async_at_started
        last = await self.async_get_last_state()
        if last is not None:
            md = last.attributes.get("month_days")
            if isinstance(md, dict): self._attrs = {"month_days": dict(md)}   # the days of this month before the restart
            if last.attributes.get("day") == dt_util.now().date().isoformat() and last.state not in ("unknown", "unavailable", ""):
                try: self._attr_native_value = float(last.state); self._attrs = {k: v for k, v in last.attributes.items() if k in self._unrecorded_attributes}
                except ValueError: pass
        self.async_on_remove(async_track_time_interval(self.hass, self._on_interval, timedelta(minutes=5)))
        self.async_on_remove(async_track_time_change(self.hass, self._on_midnight, hour=0, minute=0, second=15))
        self.async_on_remove(async_at_started(self.hass, self._on_started))

    async def _refresh(self) -> None:
        from datetime import timedelta
        from homeassistant.components.recorder import get_instance
        from .engine import ev_cost as V
        from .engine.energy_today import _unit_factor
        info = (self._mgr.result or {}).get("ev_cost") or {}; ev = list(info.get("energy") or []); pe = info.get("price")
        if not ev or not pe: return
        src = V.sources(await self._prefs())
        day0 = dt_util.start_of_local_day(); y0 = day0 - timedelta(days=1)   # yesterday too: a session over midnight, and yesterday's last cost for the month
        rec = get_instance(self.hass)
        stats = await rec.async_add_executor_job(_stats, self.hass, y0, sorted(set(ev + [i for v in src.values() for i in v])))
        price = (await rec.async_add_executor_job(_history, self.hass, y0, [pe])).get(pe) or []
        x = self.hass.states.get(pe); now = time.time()
        factor = _unit_factor(x.attributes.get("unit_of_measurement") if x else None)
        start, previous = day0.timestamp(), y0.timestamp()
        # A local day can end partway through an hourly bucket after a half-hour clock change.
        ps = V.periods(previous, start, ev, src, stats, price, factor)
        ps.extend(V.periods(start, now + 1, ev, src, stats, price, factor))
        sm = V.summary(ps, start, now)
        if not V.has_meter_data(stats, ev, start, now + 1):
            sm["cost"] = None
        if not V.has_meter_data(stats, ev, previous, start):
            sm["before"] = None
        if self._removed: return
        if day0.date() != dt_util.now().date():
            self._again = True
            return
        day = day0.date().isoformat()
        yesterday = y0.date().isoformat()
        md = V.month_days(self._attrs.get("month_days"), day, sm["cost"], yesterday, sm["before"])
        if sm["cost"] is None: md.pop(day, None)
        if sm["before"] is None: md.pop(yesterday, None)
        month_complete = all(day0.replace(day=d).date().isoformat() in md for d in range(1, day0.day + 1))
        st = sm["session_start"]
        self._attr_native_value = round(sm["cost"], 2) if sm["cost"] is not None else None
        self._attrs = {"day": day, "kwh_today": round(sm["kwh"], 2), "solar_kwh_today": round(sm["solar_kwh"], 2),
                       "session_cost": round(sm["session_cost"], 2) if sm["session_cost"] is not None else None, "session_kwh": round(sm["session_kwh"], 2),
                       "session_start": dt_util.as_local(dt_util.utc_from_timestamp(st)).isoformat() if st else None, "session_active": sm["session_active"],
                       "month": day[:7], "month_cost": round(sum(md.values()), 2) if md else None, "month_complete": month_complete,
                       "month_days": md, "price_entity": pe, "period_minutes": V.step_of(price) // 60}
        self.async_write_ha_state()


def _stats(hass, start, ids) -> dict[str, list]:
    """Changes of today per statistic in 5-minute steps (recorder thread): {id: [(start ts, change)]}; energy in kWh. Not hourly: the hour in progress has no hourly row yet."""
    from homeassistant.components.recorder.statistics import statistics_during_period
    if not ids: return {}
    raw = statistics_during_period(hass, start, None, set(ids), "5minute", {"energy": "kWh"}, {"change"})
    out = {}
    for k, rows in raw.items():
        out[k] = [(float(r["start"].timestamp() if hasattr(r["start"], "timestamp") else r["start"]), r.get("change")) for r in rows]
    return out


def _history(hass, start, ents) -> dict[str, list]:
    """The numeric states of the price entities since midnight, with the one the day began with (recorder thread): {entity: [(ts, price)]}."""
    from homeassistant.components.recorder.history import get_significant_states
    raw = get_significant_states(hass, start, None, list(ents), include_start_time_state=True, significant_changes_only=False, minimal_response=True, no_attributes=True)
    out: dict[str, list] = {}
    for k, rows in raw.items():
        pts = []
        for r in rows:
            try:
                try: v = float(r["state"] if isinstance(r, dict) else r.state)
                except (TypeError, ValueError): v = None
                t = r.get("last_changed") if isinstance(r, dict) else r.last_changed
                if isinstance(t, str): t = dt_util.parse_datetime(t)
                pts.append((max(t.timestamp(), start.timestamp()) if t else start.timestamp(), v))   # the start state is stamped before midnight: it holds from midnight
            except (TypeError, ValueError, AttributeError):
                continue
        out[k] = pts
    return out


PLACES = "sensor.yadash_places"
NOMINATIM = "https://nominatim.openstreetmap.org/reverse"


class PlaceSensor(SensorEntity):
    """The town of each away person (not in a zone) from the latitude and longitude of the person, looked up online (OpenStreetMap Nominatim)
    only when the People pop-up setting place_lookup is on (default off: the coordinates leave the house), and only when no tracker of the
    person has a town or address of its own. Attributes: person entity id -> town. A new lookup only after a move of more than 500 m and
    at most one per 5 minutes per person; the answers are kept per 0.001 degree (about 100 m); at most one request per second (Nominatim policy)."""
    _attr_should_poll = False
    _attr_icon = "mdi:map-marker-radius"
    _unrecorded_attributes = frozenset({"places"})

    def __init__(self, hass: HomeAssistant, mgr) -> None:
        self.hass = hass; self._mgr = mgr
        self._attr_unique_id = f"{mgr.entry.entry_id}_places"
        self.entity_id = PLACES
        self._attr_name = "YADASH places"
        self._places: dict[str, str] = {}; self._cache: dict[tuple, str] = {}
        self._busy: set[str] = set()
        self._place_retry: dict[str, Any] = {}
        # A helper reload can overlap the last request from the previous sensor.
        self._rate = hass.data.setdefault(f"{DOMAIN}_place_rate", {"lock": asyncio.Lock(), "next": 0.0, "last": {}})
        self._last = self._rate["last"]
        self._untrack = None
        self._removed = False

    @property
    def native_value(self): return len(self._places)

    @property
    def extra_state_attributes(self): return {"places": dict(self._places)}

    def _on(self, p: str) -> bool:
        H = (self._mgr.result or {}).get("profile", {}).get("home") or {}
        return not self._removed and bool(H.get("place_lookup")) and p in (H.get("people") or [])

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL_GENERATED.format(self._mgr.entry.entry_id), self._track_people))
        self._track_people()

    async def async_will_remove_from_hass(self) -> None:
        self._removed = True
        for cancel in self._place_retry.values(): cancel()
        self._place_retry.clear()
        if self._untrack: self._untrack()

    @callback
    def _track_people(self) -> None:
        from homeassistant.helpers.event import async_track_state_change_event
        if self._untrack: self._untrack()
        people = [p for p in self.hass.states.async_entity_ids("person") if self._on(p)]
        self._untrack = async_track_state_change_event(self.hass, people, self._changed) if people else None
        for p in set(people) | set(self._places): self.hass.async_create_task(self._check(p))

    @callback
    def _changed(self, ev) -> None:
        p = ev.data["entity_id"]
        self.hass.async_create_task(self._check(p))

    def _own_town(self, st) -> bool:   # a tracker of the person has a town or an address: the card uses that, no lookup
        import re
        geo = ((self._mgr.result or {}).get("geo_sensors") or {}).get(st.entity_id) or {}
        g = self.hass.states.get(geo["g"]) if geo.get("g") else None
        if g:
            if g.attributes.get("locality") or g.attributes.get("Locality"): return True
            act = self.hass.states.get(geo["a"]) if geo.get("a") else None
            if act and act.state in ("Stationary", "still") and g.state not in ("unknown", "unavailable", ""): return True
        for d in st.attributes.get("device_trackers") or []:
            t = self.hass.states.get(d)
            for k, v in ((t.attributes.items()) if t else ()):
                if isinstance(v, str) and v.strip() and (k.lower() in ("locality", "city", "town") or ("," in v and (re.search("geocod|address", k.lower()) or k.lower() == "place"))): return True
        return False

    def _position(self, p: str) -> tuple | None:
        st = self.hass.states.get(p)
        if not self._on(p) or not st or st.state != "not_home" or self._own_town(st): return None
        lat, lon = st.attributes.get("latitude"), st.attributes.get("longitude")
        if isinstance(lat, (int, float)) and isinstance(lon, (int, float)) and -90 <= lat <= 90 and -180 <= lon <= 180:
            return lat, lon
        return None

    def _needs_lookup(self, p, lat, lon) -> bool:
        import math
        k = (round(lat, 3), round(lon, 3))
        if k in self._cache:
            self._set(p, self._cache[k])
            return False
        last = self._last.get(p)
        if not last: return True
        distance = math.hypot((lat - last[0]) * 111.0, (lon - last[1]) * 111.0 * math.cos(math.radians(lat)))   # km
        if distance < 0.5 and last[3]:
            self._set(p, last[3])
            return False
        if distance >= 0.5 and self._places.pop(p, None) is not None:
            self.async_write_ha_state()
        delay = 300 - (time.monotonic() - last[2])
        if delay > 0:
            self._retry_place(p, delay)
            return False
        return True

    def _retry_place(self, p, delay):
        if self._removed or p in self._place_retry:
            return

        @callback
        def retry(_now):
            self._place_retry.pop(p, None)
            self.hass.async_create_task(self._check(p))

        self._place_retry[p] = async_call_later(self.hass, delay, retry)

    async def _check(self, p: str) -> None:
        if self._removed: return
        cancel = self._place_retry.pop(p, None)
        if cancel: cancel()
        pos = self._position(p)
        if pos is None:
            if self._places.pop(p, None) is not None: self.async_write_ha_state()
            return
        if p in self._busy or not self._needs_lookup(p, *pos): return
        self._busy.add(p)
        queried = current = None
        try:
            async with self._rate["lock"]:
                wait = self._rate["next"] - time.monotonic()
                if wait > 0: await asyncio.sleep(wait)
                # The person may have moved or turned lookup off while waiting.
                pos = self._position(p)
                if pos is None or not self._needs_lookup(p, *pos): return
                lat, lon = pos
                k = (round(lat, 3), round(lon, 3))
                self._rate["next"] = time.monotonic() + 1.1
                queried = pos
                town = await self._lookup(lat, lon)
                self._last[p] = (lat, lon, time.monotonic(), town)
                current = self._position(p)
                if town and current and tuple(round(x, 3) for x in current) == k:
                    self._cache[k] = town; self._set(p, town)
        finally:
            self._busy.discard(p)
            if queried is not None and current is not None and current != queried:
                # A position update arrived while the request was in flight.
                # Re-evaluate the latest position, still subject to the per-person interval.
                self._retry_place(p, 0)

    def _set(self, p: str, town: str) -> None:
        if self._places.get(p) != town: self._places[p] = town; self.async_write_ha_state()

    async def _lookup(self, lat: float, lon: float) -> str | None:
        from homeassistant.helpers.aiohttp_client import async_get_clientsession
        try:
            params = {"format": "jsonv2", "lat": f"{lat:.4f}", "lon": f"{lon:.4f}", "zoom": 12, "addressdetails": 1,
                      "accept-language": self.hass.config.language or "en"}
            headers = {"User-Agent": "YADASH (Home Assistant integration; https://github.com/vandalon/ha-yadash)"}
            async with async_get_clientsession(self.hass).get(NOMINATIM, params=params, headers=headers, timeout=10) as r:
                if r.status != 200:
                    _LOGGER.debug("place lookup: HTTP %s", r.status)
                    return None
                a = (await r.json()).get("address") or {}
            return next((a[x] for x in ("city", "town", "village", "municipality", "suburb") if a.get(x)), None)
        except Exception as e:   # offline, slow, refused: the card shows the distance
            _LOGGER.debug("place lookup failed: %s", e); return None


class OfflineDevicesSensor(SensorEntity):
    """Built-in offline detection (no offline_devices_entity set): the devices that went offline, found in Python every 5 minutes
    (engine/offline.py) instead of a live template that read every state of the house. State: the count; attribute devices:
    [{"n": name, "d": device id, "a": area name}], read by the errors alert sensor. The ignore lists come from the generator."""
    _attr_should_poll = False
    _attr_icon = "mdi:lan-disconnect"
    _unrecorded_attributes = frozenset({"devices"})

    def __init__(self, hass: HomeAssistant, mgr) -> None:
        from .engine.generator import OFFLINE_SENSOR
        self.hass = hass; self._mgr = mgr
        self._attr_unique_id = f"{mgr.entry.entry_id}_offline_devices"
        self.entity_id = OFFLINE_SENSOR
        self._attr_name = "YADASH offline devices"
        self._devices: list[dict[str, str]] = []

    @property
    def native_value(self): return len(self._devices)

    @property
    def extra_state_attributes(self): return {"devices": list(self._devices)}

    async def async_added_to_hass(self) -> None:
        from homeassistant.helpers.event import async_track_time_interval
        from .engine.offline import SCAN_EVERY
        self.async_on_remove(async_track_time_interval(self.hass, self._scan, SCAN_EVERY))
        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL_GENERATED.format(self._mgr.entry.entry_id), self._scan))   # new ignore lists
        self._scan()

    @callback
    def _scan(self, _now=None) -> None:
        from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er, label_registry as lr
        from .engine.offline import scan
        cfg = (self._mgr.result or {}).get("offline_scan")
        if cfg is None: return
        ereg, dreg, areg = er.async_get(self.hass), dr.async_get(self.hass), ar.async_get(self.hass)
        lab = {x.label_id for x in lr.async_get(self.hass).async_list_labels() if "offline_ignore" in (x.label_id, x.name)}   # label_entities('offline_ignore'): id or name
        ign_e = set(cfg.get("ignore_entities") or []); ent_dev: dict[str, str] = {}; dev_ents: dict[str, list[str]] = {}
        for e in ereg.entities.values():
            if e.labels & lab or e.platform in ("mobile_app", "private_ble_device"): ign_e.add(e.entity_id)
            if e.device_id:
                ent_dev[e.entity_id] = e.device_id
                if not e.disabled_by: dev_ents.setdefault(e.device_id, []).append(e.entity_id)
        ign_d = set(cfg.get("ignore_devices") or []) | {d.id for d in dreg.devices if d.labels & lab}
        devices = {d.id: {"name": d.name_by_user or d.name, "disabled": bool(d.disabled_by), "area": (a.name if (a := areg.async_get_area(d.area_id or "")) else "")}
                   for d in dreg.devices}
        states = {s.entity_id: (s.state, s.attributes, s.last_changed) for s in self.hass.states.async_all()}
        found = scan(states, ent_dev, dev_ents, devices, ign_e, ign_d, set(cfg.get("loud") or []), dt_util.utcnow())
        if found != self._devices:
            self._devices = found; self.async_write_ha_state()


class FailedIntegrationsSensor(SensorEntity):
    """The integrations that failed to start or keep retrying (config entry state setup_error, setup_retry, migration_error, failed_unload).
    State: the count; attribute items: [{"k": "integration", "n": title, "m": reason, "i": domain, "s": "failed" | "retry"}], read by the errors
    alert sensor. Updated when a config entry changes (no polling, no template). Disabled and ignored entries are never loaded: not listed."""
    _attr_should_poll = False
    _attr_icon = "mdi:puzzle-remove"
    _unrecorded_attributes = frozenset({"items"})

    def __init__(self, hass: HomeAssistant, mgr) -> None:
        from .engine.generator import FAILED_INT_SENSOR
        self.hass = hass; self._mgr = mgr
        self._attr_unique_id = f"{mgr.entry.entry_id}_failed_integrations"
        self.entity_id = FAILED_INT_SENSOR
        self._attr_name = "YADASH failed integrations"
        self._items: list[dict[str, str]] = []
        self._by: dict[str, dict[str, str]] = {}   # entry id -> item of the last scan

    @property
    def native_value(self): return len(self._items)

    @property
    def extra_state_attributes(self): return {"items": list(self._items)}

    async def async_added_to_hass(self) -> None:
        from homeassistant.config_entries import SIGNAL_CONFIG_ENTRY_CHANGED
        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL_CONFIG_ENTRY_CHANGED, self._scan))
        self._scan()

    @callback
    def _scan(self, *_args) -> None:
        from .engine.offline import failed_integrations
        self._by = failed_integrations([(x.entry_id, x.title, x.domain, x.state.value, x.reason, x.disabled_by) for x in self.hass.config_entries.async_entries()], self._by)
        found = sorted(self._by.values(), key=lambda d: (d["s"] != "failed", d["n"].lower()))
        if found != self._items:
            self._items = found
            if self.hass is not None and self.entity_id: self.async_write_ha_state()
