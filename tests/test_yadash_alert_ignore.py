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


def test_ignored_left_out_of_alerts_and_room_badge():
    s = T.snap()
    s["entities"] = [{**e, "area_id": "living"} if e["entity_id"] == "binary_sensor.smoke" else e for e in s["entities"]]
    out = T.gen({}, s)
    assert "binary_sensor.smoke" in json.dumps(out["alerts"])
    out = T.gen({"home": {"alerts": {"ignore_patterns": ["*smoke*"], "ignore_devices": ["d_living"]}}}, s)
    assert "binary_sensor.smoke" not in json.dumps(out["alerts"]["errors"]["items_danger"])
    badge = out["room_sensors"]["living"]["alert"]
    assert "binary_sensor.smoke" in badge.split("| reject('in', ")[1].split(")")[0]   # the room tile skips it too
    assert "d_living" in json.dumps(out["alerts"]["errors"]["items_offline"])   # offline: the device is in the ignore list of the template
    pop = json.dumps(out["config"])
    assert '"type": "custom:alert-list", "entities": ["sensor.yadash_alerts_errors", "sensor.yadash_alerts_warnings"], "ignore": true' in pop
