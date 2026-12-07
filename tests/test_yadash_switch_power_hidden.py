"""Room pop-up: a power sensor whose watts a switch button already shows is hidden by default (Settings > Hidden items shows it again)."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

options = T.options
W = {"device_class": "power", "unit_of_measurement": "W"}


def snap():
    ents = {"switch.study_plug": "d1", "sensor.study_plug_power": "d1",      # the switch button shows these watts
            "switch.study_lamp": "d2", "sensor.study_lamp_power": "d2",      # the switch has its own power attribute
            "sensor.study_heater_power": "d3", "light.study": "d4"}          # no switch; a light (a room pop-up needs one)
    st = {"switch.study_plug": T.S("on", friendly_name="Plug"), "switch.study_lamp": T.S("on", friendly_name="Lamp", current_power_w=12),
          "sensor.study_plug_power": T.S("80", friendly_name="Plug power", **W), "sensor.study_lamp_power": T.S("12", friendly_name="Lamp power", **W),
          "sensor.study_heater_power": T.S("900", friendly_name="Heater power", **W), "light.study": T.S("on", friendly_name="Study light")}
    return {"areas": [{"area_id": "study", "name": "Study"}], "devices": [{"id": d, "area_id": "study", "name": d} for d in ("d1", "d2", "d3", "d4")],
            "entities": [{"entity_id": e, "device_id": d, "area_id": None, "hidden_by": None} for e, d in ents.items()], "states": st}


def tiles(out):
    return json.dumps(T.popups(out)["#room-study"])


def test_switch_power_sensor_hidden_by_default_and_counted():
    out = T.gen({}, snap()); txt = tiles(out)
    assert '"entity": "sensor.study_plug_power"' not in txt
    assert '"sensor.study_heater_power"' in txt and '"sensor.study_lamp_power"' in txt   # no matching switch button: as before
    tot = T.gen({"rooms": {"study": {"power_total": True}}}, snap())
    g = next(c for c in T._walk(T.popups(tot)["#room-study"]) if c.get("total"))
    assert {"sensor.study_plug_power", "sensor.study_heater_power", "sensor.study_lamp_power"} <= {x["entity"] for x in g["series"]}   # the Total counts every power sensor


def test_listed_in_hidden_items_and_shown_again():
    s = snap(); items = options.hidden_items(s, {})
    it = [i for i in items if i.get("entity_id") == "sensor.study_plug_power"]
    assert len(it) == 1 and it[0]["call"] == {"type": "yadash/edit/card/set", "area_id": "study", "entity_id": "sensor.study_plug_power", "shown": True}
    room = options.set_card_shown(s, "study", {}, "sensor.study_plug_power", True)
    assert room == {"show_hidden": ["sensor.study_plug_power"]} and options.card_shown(s, "study", room, "sensor.study_plug_power")
    assert '"entity": "sensor.study_plug_power"' in tiles(T.gen({"rooms": {"study": room}}, snap()))
    assert not [i for i in options.hidden_items(s, {"rooms": {"study": room}}) if i.get("entity_id") == "sensor.study_plug_power"]
    assert options.set_card_shown(s, "study", room, "sensor.study_plug_power", False) == {}   # the x in edit mode hides it again
