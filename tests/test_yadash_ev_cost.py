"""EV charge cost: per period EV energy x (1 - solar share) x price; fair solar share; sessions; the month."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

V = T._load("ev_cost")
H = 3600.0
SRC = {"import": ["imp"], "export": ["exp"], "solar": ["pv"], "battery_out": [], "battery_in": []}


def rows(per5):   # {id: {t: kWh per 5-minute step}}
    return {k: sorted(v.items()) for k, v in per5.items()}


def test_charge_now_uses_watts_and_keeps_previous_mode_until_restored(monkeypatch):
    import asyncio
    from types import SimpleNamespace as NS
    from unittest.mock import AsyncMock, MagicMock
    import pytest
    import ha_stub
    mod = ha_stub.load("custom_components.yadash.charge_now")
    def power(value, unit): return NS(state=value, attributes={"unit_of_measurement": unit})
    assert mod._watts(power("0.5", "kW")) == 500
    for state in (None, power("unavailable", "W"), power("NaN", "W"), power("1", "kWh")):
        assert mod._watts(state) is None
    mode = "select.mode"
    states = {mode: NS(state="now", attributes={"options": ["auto", "now"]})}
    service = AsyncMock(side_effect=RuntimeError("charger offline"))
    monkeypatch.setattr(mod, "Store", MagicMock())
    charger = mod.ChargeNow(NS(states=states, services=NS(async_call=service)))
    run = charger.runs[mode] = {"prev": "auto"}
    async def finish():
        with pytest.raises(RuntimeError): await charger._finish(mode, True)
        assert charger.runs[mode]["prev"] == "auto" and run["restoring"]
        service.side_effect = None
        await charger._end(mode, run, True)
        assert mode not in charger.runs and service.await_args.args[2]["option"] == "auto"
    asyncio.run(finish())


def test_charge_now_stops_the_charger_if_the_previous_mode_disappears(monkeypatch):
    import asyncio
    from types import SimpleNamespace as NS
    from unittest.mock import AsyncMock, MagicMock
    import pytest
    import ha_stub

    mod = ha_stub.load("custom_components.yadash.charge_now")
    if not isinstance(mod.HomeAssistantError, type):
        monkeypatch.setattr(mod, "HomeAssistantError", RuntimeError)
    monkeypatch.setattr(mod, "Store", MagicMock())
    mode, switch = "select.mode", "switch.charger"
    service = AsyncMock()
    charger = mod.ChargeNow(NS(states={mode: NS(state="now", attributes={"options": ["now", "solar"]})},
                               services=NS(async_call=service)))
    charger.runs[mode] = {"prev": "auto", "switch": switch}
    with pytest.raises(mod.HomeAssistantError, match="previous charge mode is no longer available"):
        asyncio.run(charger.toggle(NS(data={"mode": mode, "switch": switch})))
    service.assert_awaited_once_with("switch", "turn_off", {"entity_id": switch}, blocking=True)
    assert mode not in charger.runs


def test_charge_now_timer_and_manual_override_after_restart(monkeypatch):
    import asyncio
    from copy import deepcopy
    from types import SimpleNamespace as NS
    from unittest.mock import AsyncMock, Mock, call
    import ha_stub

    mod = ha_stub.load("custom_components.yadash.charge_now")
    mode, power, switch = "select.mode", "sensor.charger_power", "switch.charger"
    modes = {"options": ["auto", "now", "solar"]}
    states = {mode: NS(state="auto", attributes=modes), power: NS(state="500", attributes={"unit_of_measurement": "W"})}
    persisted, listeners, timers, tasks = {}, {}, [], []

    def save(data, _delay):
        persisted.update(deepcopy(data()))

    def watch(_hass, entities, callback):
        listeners.update(dict.fromkeys(entities, callback))

        def unsubscribe():
            for entity in entities:
                listeners.pop(entity)

        return unsubscribe

    def later(_hass, delay, callback):
        timer = NS(delay=delay, fire=lambda: callback(None), cancel=Mock())
        timers.append(timer)
        return timer.cancel

    def change(entity, state):
        old = states[entity]
        states[entity] = new = NS(state=state, attributes=old.attributes)
        if entity in listeners:
            listeners[entity](NS(data={"entity_id": entity, "old_state": old, "new_state": new}))

    async def service_call(domain, service, data, *, blocking):
        if domain == "select":
            change(data["entity_id"], data["option"])

    def schedule(coro):
        tasks.append(asyncio.create_task(coro))

    async def drain():
        while tasks:
            await tasks.pop(0)

    store = NS(async_delay_save=save, async_load=AsyncMock(side_effect=lambda: deepcopy(persisted)))
    monkeypatch.setattr(mod, "Store", Mock(return_value=store))
    monkeypatch.setattr(mod, "async_track_state_change_event", watch)
    monkeypatch.setattr(mod, "async_call_later", later)
    service = AsyncMock(side_effect=service_call)
    hass = NS(states=states, services=NS(async_call=service), async_create_task=schedule)
    request = NS(data={"mode": mode, "power": power, "switch": switch})

    async def run():
        charger = mod.ChargeNow(hass)
        await charger.toggle(request)
        assert service.await_args_list == [
            call("select", "select_option", {"entity_id": mode, "option": "now"}, blocking=True),
            call("switch", "turn_on", {"entity_id": switch}, blocking=True),
        ]
        assert persisted["runs"][mode]["prev"] == "auto"

        change(power, "99")
        first = timers[-1]
        assert first.delay == 300
        change(power, "100")
        first.cancel.assert_called_once_with()
        await drain()
        assert states[mode].state == "now"
        change(power, "20")
        second = timers[-1]
        assert second is not first
        change(power, "10")
        assert timers[-1] is second
        second.fire()
        await drain()
        assert states[mode].state == "auto"
        assert service.await_args_list[2:] == [
            call("select", "select_option", {"entity_id": mode, "option": "auto"}, blocking=True)
        ]
        assert not charger.runs and not listeners and persisted == {"runs": {}}

        change(power, "500")
        await charger.toggle(request)
        charger._unwatch(mode)
        restarted = mod.ChargeNow(hass)
        await restarted.load()
        assert restarted.runs[mode]["prev"] == "auto"
        service.reset_mock()
        change(power, "20")
        timers[-1].fire()   # restoration is queued but has not read the mode yet
        change(mode, "solar")
        await drain()
        assert states[mode].state == "solar"
        service.assert_not_awaited()
        assert not restarted.runs and not listeners and persisted == {"runs": {}}

    asyncio.run(run())


def test_hourly_cost_with_fair_solar_share():
    t0 = 0.0
    # hour 0: house uses 4 kWh (3 import + 2 solar - 1 export): solar used 1 -> share 0.25; the car takes 2 kWh at 0.40 -> 2 * 0.75 * 0.40 = 0.60
    r = rows({"ev": {t0: 1.0, t0 + 300: 1.0}, "imp": {t0: 3.0}, "pv": {t0: 2.0}, "exp": {t0: 1.0}})
    ps = V.periods(t0, 2 * H, ["ev"], SRC, r, [(t0, 0.40), (H, 0.10)])
    assert len(ps) == 1 and abs(ps[0]["share"] - 0.25) < 1e-9 and abs(ps[0]["cost"] - 0.60) < 1e-9
    no_pv = V.periods(t0, 2 * H, ["ev"], {**SRC, "solar": []}, r, [(t0, 0.40)])
    assert abs(no_pv[0]["cost"] - 0.80) < 1e-9   # no solar sensor: share 0
    all_pv = V.periods(t0, 2 * H, ["ev"], SRC, rows({"ev": {t0: 2.0}, "pv": {t0: 5.0}, "exp": {t0: 3.0}}), [(t0, 0.40)])
    assert all_pv[0]["share"] == 1.0 and all_pv[0]["cost"] == 0.0   # all from the sun: free
    assert abs(V.periods(t0, H, ["ev"], SRC, rows({"ev": {t0: 1.0}}), [(t0, 400.0)], 0.001)[0]["cost"] - 0.40) < 1e-9   # a price per MWh


def test_quarter_hour_prices_and_sessions():
    pr = [(0.0, 0.2), (900.0, 0.4), (1800.0, 0.2), (2700.0, 0.4)]
    assert V.step_of(pr) == 900 and V.step_of([(0.0, 1), (H, 2)]) == 3600
    ps = V.periods(0.0, H, ["ev"], SRC, rows({"ev": {0.0: 1.0, 900.0: 1.0}}), pr)
    assert [p["price"] for p in ps] == [0.2, 0.4] and abs(sum(p["cost"] for p in ps) - 0.6) < 1e-9
    day = 10 * H
    ps = V.periods(0.0, 20 * H, ["ev"], SRC, rows({"ev": {1 * H: 1.0, 9.5 * H: 2.0, 10 * H: 2.0}}), [(0.0, 0.5)])   # a session over midnight (day starts at 10 h)
    sm = V.summary(ps, day, 10.5 * H)
    assert sm["cost"] == 1.0 and sm["before"] == 1.5 and sm["session_cost"] == 2.0 and sm["session_active"] is True


def test_delayed_quarter_hour_tariffs_apply_within_each_meter_interval():
    from pytest import approx

    price = [(0, .20), (902, .50), (1802, .30)]
    readings = rows({"ev": {600: 1, 900: 2, 1200: 1}})
    assert V.step_of(price) == 900
    periods = V.periods(0, 3600, ["ev"], SRC, readings, price)
    assert [p["cost"] for p in periods] == approx([.20, 2 * (.20 * 2 + .50 * 298) / 300 + .50])


def test_measured_zero_requires_readings_from_each_charger():
    meters = ["first", "second"]
    assert not V.has_meter_data({}, meters, 0, 3600)
    assert not V.has_meter_data(rows({"first": {0: 0}, "second": {0: None, -300: 0}}), meters, 0, 3600)
    assert V.has_meter_data(rows({"first": {0: 0}, "second": {0: 0}}), meters, 0, 3600)


def test_month_days_and_sources():
    md = V.month_days({"2026-11-30": 3.0, "2026-12-01": 1.0}, "2026-12-07", 2.0, "2026-12-06", 4.0)
    assert md == {"2026-12-01": 1.0, "2026-12-06": 4.0, "2026-12-07": 2.0}
    assert V.month_days(md, "2027-01-01", 0.5, "2026-12-31", 9.0) == {"2027-01-01": 0.5}   # a new month starts empty
    src = V.sources({"energy_sources": [{"type": "grid", "flow_from": [{"stat_energy_from": "a"}], "flow_to": [{"stat_energy_to": "b"}]}, {"type": "solar", "stat_energy_from": "c"},
                                        {"type": "battery", "stat_energy_from": "d", "stat_energy_to": "e"}]})
    assert src == {"import": ["a"], "export": ["b"], "solar": ["c"], "battery_out": ["d"], "battery_in": ["e"]}


def test_generator_names_the_meters_and_the_price():
    s = T.snap()
    s["devices"] = (s.get("devices") or []) + [{"id": "wb", "name": "Wallbox", "area_id": None}]
    for e, dc, u, v in (("sensor.wallbox_power", "power", "W", "0"), ("sensor.wallbox_energy", "energy", "kWh", "12")):
        s["entities"].append({"entity_id": e, "device_id": "wb", "area_id": None, "hidden_by": None, "platform": "x"}); s["states"][e] = T.S(v, device_class=dc, unit_of_measurement=u)
    s["states"]["sensor.price"] = T.S("0.3", unit_of_measurement="EUR/kWh")
    out = T.gen({"home": {"power": {"price": "sensor.price"}}}, s)
    assert out["ev_cost"] == {"energy": ["sensor.wallbox_energy"], "price": "sensor.price"}
    assert T.gen({}, s)["ev_cost"]["price"] in (None, "")   # no price sensor: no cost sensor (sensor.py makes none)


def test_unknown_tariff_does_not_turn_into_free_charging_or_replace_month_cost():
    ps = V.periods(0, 3600, ["ev"], SRC, rows({"ev": {0: 1}}), [])
    assert ps[0]["cost"] is None
    sm = V.summary(ps, 0, 3600)
    assert sm["cost"] is None and sm["session_cost"] is None and sm["kwh"] == 1
    assert V.month_days({"2026-12-22": 3.5}, "2026-12-22", sm["cost"]) == {"2026-12-22": 3.5}
    crossing = V.periods(0, 3600, ["ev"], SRC, rows({"ev": {900: 1}}), [(0, .3), (950, None), (1100, .4)])
    assert crossing[0]["cost"] is None


def test_restart_does_not_restore_charge_override_after_manual_mode_change(monkeypatch):
    import asyncio
    from types import SimpleNamespace as NS
    from unittest.mock import AsyncMock, Mock
    import ha_stub

    mod = ha_stub.load("custom_components.yadash.charge_now")
    mode = "select.mode"
    checkout = NS(async_load=AsyncMock(return_value={"runs": {mode: {"prev": "auto"}}}), async_delay_save=Mock())
    monkeypatch.setattr(mod, "Store", Mock(return_value=checkout))
    charger = mod.ChargeNow(NS(states={mode: NS(state="solar")}))
    charger._watch = Mock()
    asyncio.run(charger.load())
    assert charger.runs == {}
    charger._watch.assert_not_called()
    assert checkout.async_delay_save.call_args.args[0]() == {"runs": {}}


def test_sessions_follow_meter_readings_not_tariff_boundaries():
    def session(first, last, now):
        data = rows({"ev": {first: 1, last: 2}})
        return V.summary(V.periods(0, now, ["ev"], SRC, data, [(0, .3)]), 0, now)

    late = session(3300, 3600, 3900)
    assert late["session_start"] == 3300
    assert late["session_kwh"] == 3
    assert session(3000, 3300, 3900)["session_active"]
    assert session(0, 6900, 7200)["session_kwh"] == 2
