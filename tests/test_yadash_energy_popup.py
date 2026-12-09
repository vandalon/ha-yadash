"""Power pop-up: usage on the price graphs (Energy dashboard meters) and the Top consumers list."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

S, options, generator = T.S, T.options, T.generator
E = {"energy_sources": [{"type": "grid", "flow_from": [{"stat_energy_from": "sensor.meter_t1", "entity_energy_price": "sensor.price"}, {"stat_energy_from": "sensor.meter_t2"}],
                         "power_config": {"stat_rate_from": "sensor.p_in"}},
                        {"type": "gas", "stat_energy_from": "sensor.gas_meter", "entity_energy_price": "sensor.gas_price"},
                        {"type": "solar", "stat_rate": "sensor.solar"}]}
W = {"device_class": "power", "unit_of_measurement": "W"}


def snap():
    s = T.snap()
    for x in ("sensor.price", "sensor.gas_price", "sensor.meter_t1", "sensor.meter_t2", "sensor.gas_meter"): s["states"][x] = S("1")
    for x in ("sensor.p_in", "sensor.solar"): s["states"][x] = S("500", **W)
    s["states"]["sensor.fridge_power"] = S("80", friendly_name="Fridge", **W)
    s["states"]["sensor.heater_power"] = S("1.5", friendly_name="Heater", device_class="power", unit_of_measurement="kW")
    s["states"]["sensor.all_plugs_power"] = S("90", friendly_name="All plugs", entity_id=["sensor.fridge_power"], **W)   # a group of other sensors
    return s


def cards(out):
    return list(T._walk(T.popups(out)["#power"]))


def test_usage_meters_from_energy_dashboard():
    pw = options.energy_power(E)
    assert "usage_power" not in pw and pw["usage_gas"] == ["sensor.gas_meter"]
    out = generator.generate(snap(), options.resolve(snap(), {}, E))
    bars = {c["entity"]: c for c in cards(out) if c.get("type") == "custom:price-bars"}
    assert "usage" not in bars["sensor.price"] and bars["sensor.gas_price"]["usage"] == ["sensor.gas_meter"]   # the electricity price graph shows prices only; the gas graph keeps its m³ per day
    assert "usage" not in json.dumps([c for c in cards(generator.generate(snap(), options.resolve(snap(), {}, {"energy_sources": [{"type": "grid", "entity_energy_price": "sensor.price", "stat_rate": "sensor.p_in"}]}))) if c.get("type") == "custom:price-bars"])   # no meter: as before


def test_top_power_list_and_hide():
    out = generator.generate(snap(), options.resolve(snap(), {}, E))
    top = next(c for c in cards(out) if c.get("type") == "custom:yadash-top-power")
    ents = [x["entity"] for x in top["sensors"]]
    assert "sensor.fridge_power" in ents and "sensor.heater_power" in ents
    assert not {"sensor.p_in", "sensor.solar", "sensor.all_plugs_power"} & set(ents)   # grid, solar and a group are left out
    assert top["count"] == 50 and top["rows"] == 5 and top["title"] == "Live top power users"   # up to 50 held, 5 in view (the list scrolls)
    assert {"entity": "sensor.p_in", "reason": "Energy dashboard"} in out["top_power_hidden"]   # Settings > Hidden items lists it
    ign = generator.generate(snap(), options.resolve(snap(), {"home": {"top_power": {"ignored": ["sensor.fridge_power"]}}}, E))
    assert "sensor.fridge_power" not in [x["entity"] for c in cards(ign) if c.get("type") == "custom:yadash-top-power" for x in c["sensors"]]
    hid = {"home": {"popups": {"#power": {"hidden": ["custom:yadash-top-power|"]}}}}
    assert not any(c.get("type") == "custom:yadash-top-power" for c in cards(generator.generate(snap(), options.resolve(snap(), hid, E))))


def test_solar_and_grid_stacked_with_export_below_zero():
    e2 = {"energy_sources": [{"type": "grid", "flow_from": [{"stat_energy_from": "sensor.meter_t1"}], "power_config": {"stat_rate_from": "sensor.p_in", "stat_rate_to": "sensor.p_out"}},
                             {"type": "solar", "stat_rate": "sensor.solar"}]}
    s = snap(); s["states"]["sensor.p_out"] = S("0", **W)
    g = next(c for c in cards(generator.generate(s, options.resolve(s, {}, e2))) if c.get("type") == "custom:yadash-graph-card" and c.get("chart") == "bar")
    assert g["stacked"] is True and [x["name"] for x in g["series"]] == ["Solar", "Grid"]
    assert g["series"][1] == {"entity": "sensor.p_in", "name": "Grid", "color": "#4d9fff", "minus": "sensor.p_out"}   # import minus export
    net = {"energy_sources": [{"type": "grid", "power_config": {"stat_rate": "sensor.p_in"}}, {"type": "solar", "stat_rate": "sensor.solar"}]}   # one net sensor: as it is
    g2 = next(c for c in cards(generator.generate(snap(), options.resolve(snap(), {}, net))) if c.get("type") == "custom:yadash-graph-card" and c.get("chart") == "bar")
    assert g2["stacked"] is True and "minus" not in g2["series"][-1] and g2["series"][-1]["entity"] == "sensor.p_in"


def test_power_graph_between_the_price_graphs():   # the owner: the graph from the bottom sits between the electricity and the gas price graphs (phone and both wide layouts)
    out = generator.generate(snap(), options.resolve(snap(), {}, E))
    pop = T.popups(out)["#power"]
    key = lambda c: (c["type"], c.get("entity"))
    want = [("custom:price-bars", "sensor.price"), ("custom:yadash-graph-card", None), ("custom:price-bars", "sensor.gas_price")]
    port = pop["cards"][0]["cards"]
    assert port[0]["type"] == "horizontal-stack" and [key(c) for c in port[1:4]] == want and port[-1]["type"] != "custom:yadash-graph-card"   # the costs on top (owner 2026-12-09)
    left = pop["cards"][1]["cards"][0]["cards"]
    assert [key(c) for c in left if c["type"] != "horizontal-stack"] == want and left[0]["type"] == "horizontal-stack"   # no SEM: the costs and the graphs left; flow and top users right   # the top users under the graphs (left), next to the flow
