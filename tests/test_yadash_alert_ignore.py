"""Alert ignore list: glob patterns on entity_id and names (case-insensitive), the Ignore button's ids, and their effect on the alerts
and the room tile badge."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

AI = T._load("alert_ignore")


def test_glob_matches_entity_id_and_name_case_insensitive():
    assert AI.matches(["*swimmingpool*"], "sensor.swimmingpool_pump_battery")
    assert AI.matches(["*SwimmingPool*"], "sensor.x", "Garden SWIMMINGPOOL pump")
    assert AI.matches("*pool*\n\n  sensor.garage_?  ", "sensor.garage_1")   # a text: one pattern per line, trimmed, empty lines left out
    assert not AI.matches(["*pool*"], "sensor.garage", "Garage door")
    assert not AI.matches(["swimmingpool"], "sensor.swimmingpool_pump")   # no * = the whole text
    assert not AI.matches([], "sensor.pool") and not AI.matches(None, "sensor.pool") and not AI.matches(["", "  "], "sensor.pool")
    assert not AI.matches(["*"], None, "")   # no text: nothing to match


def test_ignored_by_id_and_pattern():
    s = T.snap()
    s["devices"][0]["name"] = "Pool Pump"
    ents, devs = AI.ignored(s, {"exclude": ["light.bed"], "ignore_devices": ["d_bed"], "ignore_patterns": ["*living_m*", "*SMOKE*"]})
    assert {"light.bed", "binary_sensor.living_motion", "binary_sensor.smoke"} <= ents and "binary_sensor.living_door" not in ents
    assert devs == {"d_bed"}
    assert AI.ignored(s, {"ignore_patterns": ["pool*"]})[1] == {"d_living"}   # a device by its name
    assert AI.ignored(s, {}) == (set(), set())   # nothing stored: nothing ignored


def test_room_badge_reads_only_alert_entities():
    """The room badge loops over a fixed list of the area's alert entities, not area_entities() at runtime: a template listens to every
    entity it reads, so a busy power sensor in the room re-rendered the room sensor on every change (hundreds of times a minute)."""
    s = T.snap()
    for e, dc in (("sensor.living_plug_power", "power"), ("sensor.living_battery", "battery"), ("binary_sensor.living_battery_low", "battery"), ("binary_sensor.living_leak", "moisture")):
        s["states"][e] = T.S("1", device_class=dc)
        s["entities"].append({"entity_id": e, "area_id": None, "device_id": "d_living", "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    s["states"]["sensor.living_gone_battery"] = T.S("5", device_class="battery")
    s["entities"].append({"entity_id": "sensor.living_gone_battery", "area_id": None, "device_id": "d_living", "hidden_by": None, "disabled_by": "user", "entity_category": None, "platform": "x"})
    badge = T.gen({}, s)["room_sensors"]["living"]["alert"]
    assert "area_entities(" not in badge
    loop = badge.split("{% for e in ")[1].split(" %}")[0]
    for e in ("sensor.living_battery", "binary_sensor.living_battery_low", "binary_sensor.living_leak", "media_player.living_speaker"):
        assert e in loop
    for e in ("sensor.living_plug_power", "sensor.living_temperature", "binary_sensor.living_motion", "light.living", "sensor.living_gone_battery"):
        assert e not in loop   # not an alert class, or disabled


def test_ignored_left_out_of_alerts_and_room_badge():
    s = T.snap()
    s["entities"] = [{**e, "area_id": "living"} if e["entity_id"] == "binary_sensor.smoke" else e for e in s["entities"]]
    out = T.gen({}, s)
    assert "binary_sensor.smoke" in json.dumps(out["alerts"])
    loop = lambda o: o["room_sensors"]["living"]["alert"].split("{% for e in ")[1].split(" %}")[0]   # the fixed list the room badge loops over
    assert "binary_sensor.smoke" in loop(out)
    out = T.gen({"home": {"alerts": {"ignore_patterns": ["*smoke*"], "ignore_devices": ["d_living"]}}}, s)
    assert "binary_sensor.smoke" not in json.dumps(out["alerts"]["errors"]["items_danger"])
    assert "binary_sensor.smoke" not in loop(out)   # the room tile skips it too
    assert "d_living" in json.dumps(out["alerts"]["errors"]["items_offline"])   # offline: the device is in the ignore list of the template
    pop = json.dumps(out["config"])
    assert '"type": "custom:alert-list", "entities": ["sensor.yadash_alerts_errors", "sensor.yadash_alerts_warnings"], "ignore": true' in pop
