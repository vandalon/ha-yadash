"""Today's cost on the power tile and pop-up, derived from the Energy dashboard preferences (no new helpers)."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

ENERGY = {"energy_sources": [{"type": "grid", "stat_rate": "sensor.grid_w", "flow_from": [{"stat_energy_from": "sensor.grid_kwh", "number_energy_price": 0.3}],
                              "flow_to": [{"stat_energy_to": "sensor.export_kwh", "number_energy_price": 0.1}]}]}


def _gen(meters=True, energy=ENERGY):
    s = T.snap()
    if meters:
        s["states"]["sensor.grid_today"] = T.S("5", meter_period="daily", source="sensor.grid_kwh")
        s["states"]["sensor.export_today"] = T.S("2", meter_period="daily", source="sensor.export_kwh")
    return json.dumps(T.generator.generate(s, T.options.resolve(s, {}, energy))["config"])


def test_cost_today_from_daily_meter_and_fixed_price():
    j = _gen()
    assert "sensor.grid_today" in j and "0.3" in j and "sensor.export_today" in j and "0.1" in j and "'%.2f'|format(" in j   # the cost: always 2 decimals


def test_no_daily_meter_uses_the_energy_today_sensor():
    j = _gen(meters=False)
    assert "sensor.yadash_energy_today" in j and "sensor.grid_today" not in j


# ---- sensor.yadash_energy_today: all sources, no helpers ----
E = T.energy_today
H = 3600.0
MID = 1_000_000 * H   # a local midnight
PREFS = {"energy_sources": [
    {"type": "grid", "flow_from": [{"stat_energy_from": "sensor.in_t1", "stat_cost": None, "entity_energy_price": "sensor.nordpool", "number_energy_price": None}],
     "flow_to": [{"stat_energy_to": "sensor.out_t1", "stat_compensation": None, "entity_energy_price": "sensor.export_price"}], "power_config": {"stat_rate_from": "sensor.grid_w"}},
    {"type": "grid", "flow_from": [{"stat_energy_from": "sensor.in_t2", "stat_cost": None, "entity_energy_price": "sensor.nordpool"}],
     "flow_to": [{"stat_energy_to": "sensor.out_t2", "stat_compensation": None, "entity_energy_price": "sensor.export_price"}]},
    {"type": "solar", "stat_energy_from": "sensor.pv"},
    {"type": "gas", "stat_energy_from": "sensor.gas", "stat_cost": None, "entity_energy_price": "sensor.gas_price"},
]}


def test_plan_reads_all_grid_tariffs_and_gas():
    p = E.plan(PREFS)
    assert [i["energy"] for i in p["import"]] == ["sensor.in_t1", "sensor.in_t2"]
    assert [i["energy"] for i in p["export"]] == ["sensor.out_t1", "sensor.out_t2"] and [i["energy"] for i in p["gas"]] == ["sensor.gas"]
    assert E.has_sources(PREFS) == {"grid": True, "gas": True} and E.has_sources({}) == {"grid": False, "gas": False}


def test_unified_grid_uses_separate_export_tariffs():
    grid = {
        "type": "grid", "stat_energy_from": "sensor.import", "stat_energy_to": "sensor.export",
        "entity_energy_price": "sensor.import_price", "number_energy_price_export": 0.1,
    }
    prefs = {"energy_sources": [
        grid, {"type": "grid", "stat_energy_to": "sensor.export_2", "entity_energy_price_export": "sensor.export_price"},
        {"type": "gas", "stat_energy_from": "sensor.gas", "stat_cost": "sensor.gas_cost"},
    ]}
    p = E.plan(prefs)
    assert p["import"] == [{"energy": "sensor.import", "cost": None, "price": "sensor.import_price", "fixed": None}]
    assert p["export"] == [
        {"energy": "sensor.export", "cost": None, "price": None, "fixed": 0.1},
        {"energy": "sensor.export_2", "cost": None, "price": "sensor.export_price", "fixed": None},
    ]
    assert p["gas"][0]["cost"] == "sensor.gas_cost"
    without_tariff = E.plan({"energy_sources": [{**grid, "number_energy_price_export": None}]})
    assert without_tariff["export"] == [{"energy": "sensor.export", "cost": None, "price": None, "fixed": None}]
    values = {"sensor.import": [(MID, 3.0)], "sensor.export": [(MID, 2.0)], "sensor.export_2": [(MID, 1.0)]}
    result = E.compute(p, MID, None, values, {}, now_price={"sensor.import_price": 0.4, "sensor.export_price": 0.15})
    assert (result["import_cost"], result["compensation"], result["electricity_cost"]) == (1.2, 0.35, 0.85)

    defaults = T.options.energy_power(prefs)
    assert defaults["grid_export_total"] == "sensor.export"
    assert defaults["export_price_fixed"] == 0.1


def test_unified_grid_zero_tariffs_and_explicit_power_overrides():
    prefs = {"energy_sources": [{
        "type": "grid", "stat_energy_from": "sensor.import", "stat_energy_to": "sensor.export",
        "number_energy_price": 0.0, "number_energy_price_export": 0.0,
        "power_config": {"stat_rate_inverted": "sensor.inverted"},
    }]}
    raw = T.options.energy_power(prefs)
    assert raw["price_fixed"] == raw["export_price_fixed"] == 0
    assert raw["grid_import_power"] == raw["grid_power_inverted"] == "sensor.inverted"
    profile = T.options.resolve(T.snap(), {"home": {"power": {
        "grid_import_power": "sensor.override", "grid_export_total": "", "price_fixed": 0, "use_sem": False,
    }}}, prefs)
    pw = profile["home"]["power"]
    assert pw["grid_import_power"] == "sensor.override" and pw["grid_export_total"] is None
    assert pw["price_fixed"] == 0 and pw["use_sem"] is False


def test_cost_from_homeassistants_cost_sensors_sums_tariffs():
    cs = {"sensor.in_t1": "sensor.in_t1_cost", "sensor.in_t2": "sensor.in_t2_cost", "sensor.out_t1": "sensor.out_t1_comp", "sensor.gas": "sensor.gas_cost"}
    en = {"sensor.in_t1": [(MID, 1.0), (MID + H, 0.5)], "sensor.in_t2": [(MID + 2 * H, 2.0)], "sensor.out_t1": [(MID, 1.0)], "sensor.gas": [(MID, 0.4)]}
    co = {"sensor.in_t1_cost": [(MID, 0.2), (MID + H, 0.1)], "sensor.in_t2_cost": [(MID + 2 * H, 0.6)], "sensor.out_t1_comp": [(MID, 0.05)], "sensor.gas_cost": [(MID, 0.5)]}
    r = E.compute(E.plan(PREFS), MID, MID + 24 * H, en, co, cost_sensors=cs)
    assert r["import_kwh"] == 3.5 and r["export_kwh"] == 1.0 and r["import_cost"] == 0.9 and r["compensation"] == 0.05
    assert r["electricity_cost"] == 0.85 and r["gas_cost"] == 0.5 and r["cost"] == 1.35


def test_fallback_uses_each_hours_price_and_explicit_stat_cost_wins():
    p = E.plan({"energy_sources": [{"type": "grid", "flow_from": [{"stat_energy_from": "sensor.in", "entity_energy_price": "sensor.np"}], "flow_to": [{"stat_energy_to": "sensor.out", "number_energy_price": 0.1}]}]})
    prices = {"sensor.np": E.hourly_prices([(MID, 0.10), (MID + H, 0.30)], MID, MID + 24 * H)}   # price changes at 01:00
    en = {"sensor.in": [(MID, 1.0), (MID + H, 1.0)], "sensor.out": [(MID, 2.0)]}
    r = E.compute(p, MID, MID + 24 * H, en, {}, prices)
    assert r["import_cost"] == 0.4 and r["compensation"] == 0.2 and r["cost"] == 0.2
    p["import"][0]["cost"] = "sensor.c"
    assert E.compute(p, MID, None, en, {"sensor.c": [(MID, 9.0)]}, prices)["import_cost"] == 9.3  # second hour still needs its tariff


def test_hourly_price_is_time_weighted_and_mwh_units():
    pr = E.hourly_prices([(MID, 0.2), (MID + H / 2, 0.4)], MID, MID + 2 * H)
    assert abs(pr[MID] - 0.3) < 1e-9 and pr[MID + H] == 0.4
    p = E.plan({"energy_sources": [{"type": "grid", "flow_from": [{"stat_energy_from": "sensor.in", "entity_energy_price": "sensor.mwh"}]}]})
    r = E.compute(p, MID, None, {"sensor.in": [(MID, 2.0)]}, {}, {}, {"sensor.mwh": 100.0}, units={"sensor.mwh": "EUR/MWh"})
    assert r["import_cost"] == 0.2   # no history for the hour: the current price, per kWh


def test_midnight_rollover_ignores_yesterday_and_never_shows_zero_without_data():
    p = E.plan(PREFS); cs = {"sensor.in_t1": "sensor.c1"}
    yday = {"sensor.in_t1": [(MID - 3 * H, 5.0)]}; ycost = {"sensor.c1": [(MID - 3 * H, 1.5)]}
    r = E.compute(p, MID, MID + 24 * H, yday, ycost, cost_sensors=cs)
    assert r["cost"] is None and r["import_kwh"] is None   # new day, nothing yet: no value (the card shows no cost), not 0
    en = dict(yday, **{"sensor.in_t1": [(MID - 3 * H, 5.0), (MID, 0.5)]}); co = {"sensor.c1": [(MID - 3 * H, 1.5), (MID, 0.1)]}
    r = E.compute(p, MID, MID + 24 * H, en, co, cost_sensors=cs)
    assert r["import_kwh"] == 0.5 and r["cost"] == 0.1


def _power(extra=None, energy=PREFS, states=None):
    s = T.snap()
    s["states"].update(states or {})
    prof = T.options.resolve(s, {"home": {"power": extra or {}}}, energy)
    return prof, json.dumps(T.generator.generate(s, prof)["config"])


def test_tile_and_popup_use_energy_today_sensor_without_meters():
    prof, j = _power()
    assert prof["home"]["power"]["energy_today"] == "sensor.yadash_energy_today"
    assert j.count("sensor.yadash_energy_today") >= 5 and "electricity_cost" in j and "gas_cost" in j and '{% raw %}Total{% endraw %}' in j   # a plain second line: a template, or Bubble shows the entity state


def test_explicit_options_win_over_energy_today():
    _, j = _power({"cost_entities": ["sensor.my_cost"]}, energy={"energy_sources": PREFS["energy_sources"][:1]})
    assert "sensor.my_cost" in j and "electricity_cost" not in j
    _, j = _power({"grid_cost_daily": "sensor.mine_today"}, energy={"energy_sources": PREFS["energy_sources"][:1]})
    assert "sensor.mine_today" in j and "electricity_cost" not in j


def test_no_sensor_without_sources():
    s = T.snap()
    assert "energy_today" not in T.options.resolve(s, {}, {"energy_sources": []})["home"]["power"]


def test_in_progress_hour_counts_with_five_minute_rows():
    # 5-minute rows: the running hour (10:00-10:10 here) is included, each row priced with its hour; cost statistics sum the same way
    p = E.plan({"energy_sources": [{"type": "grid", "flow_from": [{"stat_energy_from": "sensor.in", "entity_energy_price": "sensor.np"}]},
                                   {"type": "gas", "stat_energy_from": "sensor.gas", "stat_cost": "sensor.gas_c"}]})
    h10 = MID + 10 * H
    en = {"sensor.in": [(MID, 1.0), (h10, 0.3), (h10 + 300, 0.2)], "sensor.gas": [(MID, 3.0), (h10 + 300, 0.9)]}
    pr = {"sensor.np": {MID: 0.1, h10: 0.5}}
    r = E.compute(p, MID, MID + 24 * H, en, {"sensor.gas_c": [(MID, 1.5), (h10 + 300, 0.45)]}, pr)
    assert r["import_kwh"] == 1.5 and r["import_cost"] == 0.35 and r["gas_amount"] == 3.9 and r["gas_cost"] == 1.95


def _tile(pw, extra=None):
    s = T.snap()
    for k, v in {"sensor.home_power": "78", "sensor.price": "0.3", "sensor.home_today": "4.2", **(extra or {})}.items(): s["states"][k] = T.S(v)
    out = T.generator.generate(s, T.options.resolve(s, {"home": {"power": pw}}, {}))["config"]
    return next(c for c in T._walk(out) if c.get("type") == "vertical-stack" and any(x.get("type") == "custom:price-bars" and "left:42%" in x.get("style", "") for x in c.get("cards", [])))


def test_power_tile_without_price_shows_power_bars_and_kwh_today():
    t = _tile({"home_power": "sensor.home_power", "home_daily": "sensor.home_today"})
    bars = t["cards"][1]
    assert bars["entity"] == "sensor.home_power" and bars["power_hours"] == 24 and "before" not in bars   # the last 24 hours of power, not prices
    assert "sensor.home_today" in t["cards"][0]["state_content"] and " kWh{%" in t["cards"][0]["state_content"]


def test_power_tile_with_price_is_unchanged():
    t = _tile({"home_power": "sensor.home_power", "home_daily": "sensor.home_today", "price": "sensor.price"})
    bars = t["cards"][1]
    assert bars["entity"] == "sensor.price" and bars["before"] == 2 and bars["after"] == 12 and "power_hours" not in bars
    assert "kWh" not in t["cards"][0].get("state_content", "")


def test_power_tile_without_any_price_shows_kwh_from_the_energy_today_sensor():
    e = {"energy_sources": [{"type": "grid", "stat_rate": "sensor.grid_w", "flow_from": [{"stat_energy_from": "sensor.grid_kwh"}]}]}
    s = T.snap(); s["states"]["sensor.grid_w"] = T.S("78")
    out = T.generator.generate(s, T.options.resolve(s, {}, e))["config"]
    t = next(c for c in T._walk(out) if c.get("type") == "vertical-stack" and any(x.get("type") == "custom:price-bars" for x in c.get("cards", [])))
    assert t["cards"][1]["entity"] == "sensor.grid_w" and t["cards"][1]["power_hours"] == 24
    assert "{% else %}" in t["cards"][0]["state_content"] and "import_kwh" in t["cards"][0]["state_content"]   # no cost (no price): the kWh in its place


def test_a_lifetime_total_as_one_change_is_ignored():
    p = {"import": [{"energy": "sensor.in", "fixed": 0.3}], "export": [{"energy": "sensor.out", "fixed": 0.3}], "gas": []}
    en = {"sensor.in": [(MID, 0.5), (MID + H, -11831.6), (MID + 2 * H, 0.2)], "sensor.out": [(MID, -4779.4)]}   # a statistics sum that started again from 0
    r = E.compute(p, MID, MID + 24 * H, en, {})
    assert r["import_kwh"] == 0.7 and r["export_kwh"] is None and r["electricity_cost"] == 0.21


# ---- the home battery sensors found for the home power (Energy dashboard, else the battery device) ----
def _battery(src, extra_states=None):
    s = T.snap()
    for e, v in {"sensor.grid_w": T.S("500", device_class="power"), **(extra_states or {})}.items():
        s["states"][e] = v; s["entities"].append({"entity_id": e, "area_id": None, "device_id": "d_bat" if "bat" in e else "d_grid", "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    prefs = {"energy_sources": [{"type": "grid", "stat_rate": "sensor.grid_w", "flow_from": [{"stat_energy_from": "sensor.grid_kwh"}]}, {"type": "battery", **src}]}
    pw = T.options.resolve(s, {}, prefs)["home"].get("power") or {}
    return {k: v for k, v in pw.items() if k.startswith("battery") and "energy" not in k and v} or None


KWH = {"stat_energy_from": "sensor.bat_out_kwh", "stat_energy_to": "sensor.bat_in_kwh"}
KWH_STATES = {"sensor.bat_out_kwh": T.S("10", device_class="energy"), "sensor.bat_in_kwh": T.S("12", device_class="energy")}


def test_battery_with_a_power_sensor_in_the_energy_dashboard():
    assert _battery({**KWH, "stat_rate": "sensor.bat_w"}, {**KWH_STATES, "sensor.bat_w": T.S("-300", device_class="power")}) == {"battery_power": "sensor.bat_w"}


def test_battery_with_only_kwh_meters_uses_the_power_sensor_of_its_device():
    b = _battery(KWH, {**KWH_STATES, "sensor.bat_w": T.S("-300", device_class="power", friendly_name="Battery power"), "sensor.bat_level": T.S("40", device_class="battery")})
    assert b == {"battery_power": "sensor.bat_w", "battery_soc": "sensor.bat_level"}   # the charge level of the same device too


def test_battery_with_only_kwh_meters_and_charge_discharge_sensors():
    b = _battery(KWH, {**KWH_STATES, "sensor.bat_charge_w": T.S("300", device_class="power", friendly_name="Battery charge power"),
                       "sensor.bat_discharge_w": T.S("0", device_class="power", friendly_name="Battery discharge power")})
    assert b == {"battery_discharge_power": "sensor.bat_discharge_w", "battery_charge_power": "sensor.bat_charge_w"}


def test_battery_inverted_sensor_and_charge_level():
    b = _battery({**KWH, "power_config": {"stat_rate_inverted": "sensor.bat_w"}, "stat_soc": "sensor.bat_soc"},
                 {**KWH_STATES, "sensor.bat_w": T.S("300", device_class="power"), "sensor.bat_soc": T.S("55", device_class="battery")})
    assert b == {"battery_power_charge": "sensor.bat_w", "battery_soc": "sensor.bat_soc"}   # positive = charge: the other way round


def test_battery_with_only_kwh_meters_and_no_power_sensor_is_not_guessed():
    assert _battery(KWH, KWH_STATES) is None
