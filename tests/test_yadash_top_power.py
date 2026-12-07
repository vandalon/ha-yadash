"""Power pop-up, Top consumers: whole-home flows, sums and groups are left out by themselves; Ignore and Show per sensor."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402
TP = T._load("top_power"); auto_reason, set_top_power, top_power = TP.auto_reason, TP.set_top_power, TP.top_power

W = {"device_class": "power", "unit_of_measurement": "W"}


def snap():
    ents = [("sensor.fridge_power", "d1", "shelly"), ("switch.fridge", "d1", "shelly"),
            ("sensor.home_theater_power", "d2", "shelly"), ("switch.home_theater", "d2", "shelly"),   # a word in the name, but a device you can switch
            ("sensor.p1_power", "d3", "homewizard"), ("sensor.sem_house_power", None, "sem"), ("sensor.dsmr_power", "d4", "dsmr"),
            ("sensor.all_plugs", None, "group"), ("sensor.kitchen_sum", None, "template"), ("sensor.grid_power", None, "template"),
            ("sensor.pc_group", None, "powercalc"), ("sensor.desk_power", None, "powercalc"), ("sensor.solar_in", None, "x")]
    st = {e: T.S("50", friendly_name=e.split(".")[1].replace("_", " "), **W) for e, _, _ in ents if e.startswith("sensor.")}
    st["switch.fridge"] = T.S("on"); st["switch.home_theater"] = T.S("on")
    st["sensor.pc_group"]["attributes"]["entities"] = ["sensor.desk_power"]
    return {"areas": [], "devices": [{"id": "d1", "model": "Plug S"}, {"id": "d2", "model": "Plug"}, {"id": "d3", "model": "HWE-P1"}, {"id": "d4", "model": "Meter"}],
            "entities": [{"entity_id": e, "device_id": d, "platform": p, "area_id": None, "hidden_by": None} for e, d, p in ents], "states": st}


def test_auto_rules():
    s = snap(); why = {e: auto_reason(s, e, {"sensor.solar_in"}) for e in s["states"] if e.startswith("sensor.")}
    assert why["sensor.fridge_power"] is None and why["sensor.home_theater_power"] is None and why["sensor.desk_power"] is None
    assert why["sensor.solar_in"] == "Energy dashboard"
    assert why["sensor.p1_power"] == why["sensor.sem_house_power"] == why["sensor.dsmr_power"] == "whole home"
    assert why["sensor.all_plugs"] == why["sensor.pc_group"] == "sum of other sensors"
    assert why["sensor.kitchen_sum"] == why["sensor.grid_power"] == "name"


def test_ignore_and_show():
    s = snap()
    keep, hid = top_power(s, set(), {"ignored": ["sensor.fridge_power"], "shown": ["sensor.grid_power"]})
    assert "sensor.fridge_power" not in keep and {"entity": "sensor.fridge_power", "reason": "ignored"} in hid
    assert "sensor.grid_power" in keep and "sensor.home_theater_power" in keep
    o = set_top_power({}, "sensor.fridge_power", True, False)
    assert o == {"home": {"top_power": {"ignored": ["sensor.fridge_power"]}}}
    assert set_top_power(o, "sensor.fridge_power", False, False) == {}   # Show of an ignored sensor
    assert set_top_power({}, "sensor.grid_power", False, True) == {"home": {"top_power": {"shown": ["sensor.grid_power"]}}}   # Show of an auto-hidden one
    assert set_top_power({"home": {"top_power": {"shown": ["sensor.grid_power"]}}}, "sensor.grid_power", True, True) == {"home": {"top_power": {"ignored": ["sensor.grid_power"]}}}


def test_ignore_only_hits_the_top5():
    import json
    s = {"areas": [{"area_id": "study", "name": "Study"}], "devices": [{"id": "d1", "area_id": "study", "name": "d1"}],
         "entities": [{"entity_id": e, "device_id": "d1", "area_id": None, "hidden_by": None} for e in ("light.study", "sensor.study_heater_power", "sensor.study_grid_power")],
         "states": {"light.study": T.S("on", friendly_name="L"), "sensor.study_heater_power": T.S("900", friendly_name="Heater", **W), "sensor.study_grid_power": T.S("50", friendly_name="Grid", **W)}}
    out = T.gen({"home": {"top_power": {"ignored": ["sensor.study_heater_power"]}}, "rooms": {"study": {"power_total": True}}}, s)
    room = json.dumps(T.popups(out)["#room-study"])
    assert '"entity": "sensor.study_heater_power"' in room and '"entity": "sensor.study_grid_power"' in room   # ignored / auto-hidden: still in the room pop-up and its Total
    assert "sensor.study_heater_power" in json.dumps(out["room_sensors"]["study"])   # and in the room tile's watts
