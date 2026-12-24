"""EnergyTodaySensor end to end with a fake hass: listeners are @callback (run in the loop), a run writes the state."""
import asyncio
import importlib
import sys
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).parent))
import ha_stub  # noqa: E402

MID = datetime(2026, 11, 27, tzinfo=timezone.utc)
ST = MID.timestamp()
PREFS = {"energy_sources": [
    {"type": "grid", "flow_from": [{"stat_energy_from": "sensor.in1", "entity_energy_price": "sensor.np"}], "flow_to": [{"stat_energy_to": "sensor.out1"}]},
    {"type": "grid", "flow_from": [{"stat_energy_from": "sensor.in2", "entity_energy_price": "sensor.np"}]},
    {"type": "gas", "stat_energy_from": "sensor.gas", "entity_energy_price": "sensor.gp"}]}


def _load():
    """sensor.py with Home Assistant mocked, `callback` tagging what it decorates; the mocks stay in sys.modules until cleanup."""
    saved = {k: sys.modules.pop(k) for k in list(sys.modules) if ha_stub._mocked(k) or k.startswith("custom_components.yadash")}
    finder = ha_stub._Finder(); sys.meta_path.insert(0, finder)
    def callback(f): f._ha_callback = True; return f
    importlib.import_module("homeassistant.core").callback = callback
    importlib.import_module("homeassistant.helpers.restore_state").RestoreEntity = type("RestoreEntity", (), {})
    importlib.import_module("homeassistant.components.sensor").SensorEntity = type("SensorEntity", (), {})
    mod = importlib.import_module("custom_components.yadash.sensor")
    for m in ("homeassistant.components.recorder", "homeassistant.helpers.start", "homeassistant.helpers.event"): importlib.import_module(m)   # imported inside the methods
    sys.meta_path.remove(finder)
    return mod, saved


def _cleanup(saved):
    for k in [k for k in sys.modules if ha_stub._mocked(k) or k.startswith("custom_components.yadash")]: del sys.modules[k]
    sys.modules.update(saved)


def test_ev_charge_cost_leaves_today_unknown_until_the_recorder_reports(monkeypatch):
    mod, saved = _load()
    try:
        ev = "sensor.wallbox_energy"

        async def executor(fn, *args):
            return fn(*args)

        async def prefs():
            return {}

        recorder = sys.modules["homeassistant.components.recorder"]
        monkeypatch.setattr(recorder, "get_instance", lambda _: SimpleNamespace(async_add_executor_job=executor))
        monkeypatch.setattr(mod, "dt_util", SimpleNamespace(start_of_local_day=lambda: MID, now=lambda: MID + timedelta(hours=3)))
        monkeypatch.setattr(mod, "time", SimpleNamespace(time=lambda: ST + 600))
        stats = {ev: [(ST - 300, 0)]}
        monkeypatch.setattr(mod, "_stats", lambda *args: stats)
        monkeypatch.setattr(mod, "_history", lambda *args: {})
        hass = SimpleNamespace(states={})
        manager = SimpleNamespace(entry=SimpleNamespace(entry_id="e"), result={"ev_cost": {"energy": [ev], "price": "sensor.rate"}})
        sensor = mod.EvChargeCostSensor(hass, manager)
        sensor.hass = hass
        sensor._prefs = prefs
        sensor.async_write_ha_state = lambda: None
        asyncio.run(sensor._refresh())
        assert sensor._attr_native_value is None
        assert MID.date().isoformat() not in sensor._attrs["month_days"]
        stats[ev].append((ST, 0))
        asyncio.run(sensor._refresh())
        assert sensor._attr_native_value == 0
        assert sensor._attrs["month_days"][MID.date().isoformat()] == 0
        # Yesterday and today are known, but earlier days are missing.
        assert sensor._attrs["month_cost"] == 0
        assert sensor._attrs["month_complete"] is False
        sensor._attrs["month_days"].update({MID.replace(day=d).date().isoformat(): 1 for d in range(1, MID.day - 1)})
        asyncio.run(sensor._refresh())
        assert sensor._attrs["month_cost"] == MID.day - 2
        assert sensor._attrs["month_complete"] is True
        stats[ev].pop(0)
        asyncio.run(sensor._refresh())
        assert (MID - timedelta(days=1)).date().isoformat() not in sensor._attrs["month_days"]
        assert sensor._attrs["month_cost"] == MID.day - 2
        assert sensor._attrs["month_complete"] is False
    finally:
        _cleanup(saved)


def test_town_lookup_serializes_people_and_rechecks_local_data():
    mod, saved = _load()
    try:
        people = ["person.a", "person.b", "person.c", "person.d", "person.e"]
        states = {p: SimpleNamespace(entity_id=p, state="not_home", attributes={"latitude": 51 + i, "longitude": 4}) for i, p in enumerate(people)}
        states["sensor.phone"] = SimpleNamespace(attributes={"Locality": "Home town"})
        profile = {"home": {"people": people, "place_lookup": True}}
        mgr = SimpleNamespace(entry=SimpleNamespace(entry_id="e"), result={"profile": profile, "geo_sensors": {"person.d": {"g": "sensor.phone"}}})
        sensor = mod.PlaceSensor(SimpleNamespace(states=states, data={}), mgr)
        sensor.async_write_ha_state = lambda: None
        calls = []
        async def lookup(lat, lon):
            calls.append(asyncio.get_running_loop().time())
            await asyncio.sleep(0)   # let the other people queue
            states["person.c"].state = "home"
            return "Town"
        sensor._lookup = lookup
        async def check():
            await asyncio.gather(*(sensor._check(p) for p in people))
        asyncio.run(check())
        assert len(calls) == 3 and all(b - a >= 1 for a, b in zip(calls, calls[1:]))
        assert sensor.extra_state_attributes["places"] == {"person.a": "Town", "person.b": "Town", "person.e": "Town"}
    finally:
        _cleanup(saved)


def test_listeners_are_callbacks_and_a_run_writes_the_state():
    mod, saved = _load()
    try:
        loop = asyncio.new_event_loop(); main = {}
        hooks = {}
        ev = sys.modules["homeassistant.helpers.event"]
        ev.async_track_state_change_event = lambda h, ids, cb: hooks.__setitem__("state", (ids, cb)) or (lambda: None)
        ev.async_track_time_interval = lambda h, cb, d: hooks.__setitem__("interval", cb) or (lambda: None)
        ev.async_track_time_change = lambda h, cb, **k: hooks.__setitem__("midnight", cb) or (lambda: None)
        ev.async_call_later = lambda h, d, cb: hooks.__setitem__("later", cb) or (lambda: None)
        sys.modules["homeassistant.helpers.start"].async_at_started = lambda h, cb: hooks.__setitem__("started", cb) or (lambda: None)
        mod.dt_util = SimpleNamespace(start_of_local_day=lambda: MID, now=lambda: MID + timedelta(hours=3))
        rows = {"sensor.in1": [(ST, 1.0), (ST + 3600, 0.5)], "sensor.in2": [(ST + 7200, 2.0)], "sensor.out1": [(ST, 1.0)], "sensor.gas": [(ST, 0.4)],
                "sensor.in1_cost": [(ST, 0.2), (ST + 3600, 0.1)], "sensor.in2_cost": [(ST + 7200, 0.6)], "sensor.out1_comp": [(ST, 0.05)]}
        mod._stats = lambda hass, start, ids: {k: rows[k] for k in ids if k in rows}
        mod._history = lambda hass, start, ents: {"sensor.gp": [(ST, 0.5)]} if "sensor.gp" in ents else {}
        sys.modules["homeassistant.components.recorder"].get_instance = lambda h: SimpleNamespace(async_add_executor_job=lambda f, *a: _done(f(*a)))
        async def _done(v): return v
        states = {"sensor.gp": SimpleNamespace(state="0.5", attributes={}), "sensor.gas": SimpleNamespace(state="1", attributes={"unit_of_measurement": "m³"})}
        hass = SimpleNamespace(config=SimpleNamespace(currency="EUR"), states=SimpleNamespace(get=states.get),
                               data={"energy": {"cost_sensors": {"sensor.in1": "sensor.in1_cost", "sensor.in2": "sensor.in2_cost", "sensor.out1": "sensor.out1_comp"}}})
        def create_task(coro):
            assert threading.get_ident() == main["tid"], "hass.async_create_task called outside the event loop"
            return loop.create_task(coro)
        hass.async_create_task = create_task
        s = mod.EnergyTodaySensor(hass, SimpleNamespace(entry=SimpleNamespace(entry_id="e1")))
        s.hass = hass
        written = []
        s.async_write_ha_state = lambda: written.append((s._attr_native_value, dict(s._attrs)))
        async def prefs(): return PREFS
        s._prefs = prefs
        async def last(): return None
        s.async_get_last_state = last
        s.async_on_remove = lambda f: None

        async def go():
            main["tid"] = threading.get_ident()
            await s.async_added_to_hass()
            assert set(hooks) == {"state", "interval", "midnight", "started"}
            for k, cb in [(k, v[1] if k == "state" else v) for k, v in hooks.items()]:
                assert getattr(cb, "_ha_callback", False), "%s listener is not a @callback (HA would run it in a thread)" % k
            assert set(hooks["state"][0]) == {"sensor.in1", "sensor.in2", "sensor.out1", "sensor.gas"}
            hooks["started"](None)   # start-up: the first run
            for _ in range(20):
                await asyncio.sleep(0)
                if written: break
            return written[-1]
        val, attrs = loop.run_until_complete(go())
        assert attrs["import_kwh"] == 3.5 and attrs["export_kwh"] == 1.0 and attrs["import_cost"] == 0.9 and attrs["compensation"] == 0.05
        assert attrs["gas_cost"] == 0.2 and attrs["electricity_cost"] == 0.85 and val == 1.05 and attrs["day"] == "2026-11-27" and attrs["gas_unit"] == "m³"
        loop.close()
    finally:
        _cleanup(saved)


def test_local_day_end_handles_23_and_25_hour_days():
    from zoneinfo import ZoneInfo

    mod, saved = _load()
    try:
        amsterdam = ZoneInfo("Europe/Amsterdam")
        for month, day, hours in [(3, 29, 23), (10, 25, 25)]:
            start = datetime(2026, month, day, tzinfo=amsterdam)
            assert mod._local_day_end(start) - start.timestamp() == hours * 3600
    finally:
        _cleanup(saved)


def test_town_lookup_rechecks_latest_position_after_inflight_request(monkeypatch):
    mod, saved = _load()
    try:
        person = "person.a"
        state = SimpleNamespace(entity_id=person, state="not_home",
                                attributes={"latitude": 51.5, "longitude": 4.0})
        scheduled, tasks = [], []
        clock = [1000.0]
        monkeypatch.setattr(mod, "time", SimpleNamespace(monotonic=lambda: clock[0]))

        def schedule(hass, delay, fn):
            scheduled.append((delay, fn))
            return lambda: None

        def create_task(coro):
            task = asyncio.create_task(coro)
            tasks.append(task)
            return task

        monkeypatch.setattr(mod, "async_call_later", schedule)
        hass = SimpleNamespace(data={}, states={person: state}, async_create_task=create_task)
        mgr = SimpleNamespace(entry=SimpleNamespace(entry_id="e"),
                              result={"profile": {"home": {"people": [person], "place_lookup": True}}})
        sensor = mod.PlaceSensor(hass, mgr)
        sensor.async_write_ha_state = lambda: None
        sensor._places[person] = "Previous town"

        async def run():
            started, release = asyncio.Event(), asyncio.Event()
            seen = []

            async def lookup(lat, lon):
                seen.append(lat)
                if len(seen) == 1:
                    started.set()
                    await release.wait()
                return "New town" if lat == 52 else "Old town"

            sensor._lookup = lookup
            first = asyncio.create_task(sensor._check(person))
            await started.wait()
            state.attributes["latitude"] = 52.0
            await sensor._check(person)
            release.set()
            await first
            delay, retry = scheduled.pop()
            assert delay == 0
            retry(None)
            await tasks.pop()
            delay, retry = scheduled.pop()
            assert delay == 300 and sensor.extra_state_attributes["places"] == {}
            clock[0] += delay
            retry(None)
            await tasks.pop()
            assert seen == [51.5, 52.0] and sensor.extra_state_attributes["places"][person] == "New town"

        asyncio.run(run())
    finally:
        _cleanup(saved)


def test_refresh_coalesces_and_discards_late_results():
    from unittest.mock import AsyncMock, Mock

    mod, saved = _load()
    try:
        mod.dt_util = SimpleNamespace(start_of_local_day=lambda: MID, now=lambda: MID + timedelta(days=1))
        sys.modules["homeassistant.components.recorder"].get_instance = lambda h: SimpleNamespace(
            async_add_executor_job=AsyncMock(return_value={}))
        for cls in (mod.EnergyTodaySensor, mod.EvChargeCostSensor):
            tasks = []
            hass = SimpleNamespace(states={}, data={}, async_create_task=tasks.append, config=SimpleNamespace(currency="EUR"))
            mgr = SimpleNamespace(entry=SimpleNamespace(entry_id="e"), result={"ev_cost": {"energy": ["in"], "price": "p"}})
            sensor = cls(hass, mgr)
            sensor.hass = hass
            sensor._prefs = AsyncMock(return_value=PREFS)
            sensor.async_write_ha_state = Mock()
            asyncio.run(sensor._refresh())
            assert sensor._again
            sensor.async_write_ha_state.assert_not_called()
            sensor._request(True)
            sensor._request(True)
            assert len(tasks) == 1
            sensor._refresh = AsyncMock()
            asyncio.run(sensor.async_will_remove_from_hass())
            asyncio.run(tasks.pop())
            sensor._refresh.assert_not_called()
    finally:
        _cleanup(saved)


def test_climate_removal_and_mixed_temperature_units():
    from unittest.mock import Mock
    mod, saved = _load()
    try:
        states = {"climate.room": SimpleNamespace(state="auto", attributes={
            "current_temperature": 20, "temperature": 22, "temperature_unit": "°C"}),
            "weather.home": SimpleNamespace(state="sunny", attributes={"temperature": 50, "temperature_unit": "°F"})}
        hass = SimpleNamespace(states=states, config=SimpleNamespace(units=SimpleNamespace(temperature_unit="°C")))
        sensor = mod.ClimateActionSensor(hass, SimpleNamespace(entry=SimpleNamespace(entry_id="e")), "climate.room", "weather.home")
        sensor.hass = hass
        sensor._hist = None
        sensor.async_write_ha_state = Mock()
        sensor._update()
        assert sensor._attr_native_value == "heat"
        states.pop("climate.room")
        sensor._update()
        assert sensor._attr_native_value is None
        assert sensor.async_write_ha_state.call_count == 2
    finally:
        _cleanup(saved)


def test_ev_charge_cost_uses_local_midnight_after_half_hour_clock_change(monkeypatch):
    from unittest.mock import AsyncMock, Mock
    from zoneinfo import ZoneInfo

    mod, saved = _load()
    try:
        midnight = datetime(2026, 4, 6, tzinfo=ZoneInfo("Australia/Lord_Howe"))
        day = midnight.timestamp()
        yesterday = (midnight - timedelta(days=1)).timestamp()
        assert day - yesterday == 24.5 * 3600
        ev, tariff = "sensor.wallbox_energy", "sensor.tariff"
        hass = SimpleNamespace(states={})
        mgr = SimpleNamespace(entry=SimpleNamespace(entry_id="e"), result={"ev_cost": {"energy": [ev], "price": tariff}})
        sensor = mod.EvChargeCostSensor(hass, mgr)
        sensor.hass = hass
        sensor._prefs = AsyncMock(return_value={})
        sensor.async_write_ha_state = Mock()

        async def execute(fn, *args):
            return fn(*args)

        monkeypatch.setattr(mod, "dt_util", SimpleNamespace(start_of_local_day=lambda: midnight,
                            now=lambda: midnight + timedelta(minutes=10), as_local=lambda d: d,
                            utc_from_timestamp=lambda t: datetime.fromtimestamp(t, timezone.utc)))
        monkeypatch.setattr(mod, "time", SimpleNamespace(time=lambda: day + 600))
        monkeypatch.setattr(sys.modules["homeassistant.components.recorder"], "get_instance",
                            lambda _: SimpleNamespace(async_add_executor_job=execute))
        monkeypatch.setattr(mod, "_stats", lambda *args: {ev: [(day - 300, 1), (day, 2)]})
        monkeypatch.setattr(mod, "_history", lambda *args: {tariff: [(yesterday, 0.30)]})
        asyncio.run(sensor._refresh())
        assert sensor._attr_native_value == 0.60
        assert sensor._attrs["month_days"]["2026-04-05"] == 0.30
        assert sensor._attrs["session_kwh"] == 3
    finally:
        _cleanup(saved)
