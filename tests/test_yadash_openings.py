"""The generated Doors and windows pop-up (#openings): detected door/window sensors (not hidden), new ones join, a stored list wins
(also sensors without an area); a stored own pop-up for the doors tile (alerts.doors_tap) keeps the old behaviour."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402


def house(*extra, hidden=()):
    s = T.snap()
    for e, dc, area in extra:
        s["states"][e] = T.S("off", device_class=dc, friendly_name=e.split(".")[1].replace("_", " ").title())
        s["entities"].append({"entity_id": e, "area_id": area, "device_id": None, "hidden_by": "user" if e in hidden else None, "disabled_by": None, "entity_category": None, "platform": "x"})
    return s


def ents(pop):
    return [c["card"]["entity"] for c in pop["cards"] if c.get("type") == "conditional" and c.get("card", {}).get("type") == "tile" and c["conditions"][0].get("state") == "on"]


def doors_tile(out):
    hit = []
    def walk(x):
        if isinstance(x, dict):
            if "door-closed-lock" in str(x.get("icon", "")): hit.append(x)
            for v in x.values(): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(out["config"]); return hit[0]


def test_detected_new_sensor_joins_hidden_left_out():
    s = house(("binary_sensor.bed_window", "window", "bedroom"), ("binary_sensor.secret_door", "door", "living"), hidden=("binary_sensor.secret_door",))
    out = T.gen({}, s)
    pop = T.popups(out)["#openings"]
    got = ents(pop)
    assert "binary_sensor.living_door" in got and "binary_sensor.bed_window" in got and "binary_sensor.secret_door" not in got
    assert doors_tile(out)["tap_action"] == {"action": "navigate", "navigation_path": "#openings"}
    s2 = house(("binary_sensor.bed_window", "window", "bedroom"), ("binary_sensor.new_door", "door", "living"))
    assert "binary_sensor.new_door" in ents(T.popups(T.gen({}, s2))["#openings"])   # a new sensor joins without any change


def test_stored_list_wins_and_takes_sensors_without_area():
    s = house(("binary_sensor.bed_window", "window", "bedroom"), ("binary_sensor.contacts", "opening", None))
    out = T.gen({"home": {"alerts": {"openings": ["binary_sensor.bed_window", "binary_sensor.contacts"]}}}, s)
    assert sorted(ents(T.popups(out)["#openings"])) == ["binary_sensor.bed_window", "binary_sensor.contacts"]   # living_door removed by hand, contacts added


def test_own_doors_popup_keeps_old_behaviour():
    s = house(("binary_sensor.bed_window", "window", "bedroom"))
    out = T.gen({"home": {"alerts": {"doors_tap": "#open-contacts"}}}, s)
    assert "#openings" not in T.popups(out) and doors_tile(out)["tap_action"]["navigation_path"] == "#open-contacts"


def test_by_area_names():
    s = house(("binary_sensor.bed_window", "window", "bedroom"))
    pop = T.popups(T.gen({}, s))["#openings"]
    names = [c["card"]["name"] for c in pop["cards"] if c.get("type") == "conditional" and c.get("card", {}).get("type") == "tile" and c["conditions"][0].get("state") == "on"]
    assert names[0].startswith("Bedroom · ") and names[1].startswith("Living · ")


def test_opening_sensor_counts_as_a_room_door():
    s = house(("binary_sensor.bed_contact", "opening", "bedroom"))
    assert T.discovery.room_entities(s, "bedroom", {})["door"] == ["binary_sensor.bed_contact"]   # shown in the room like the Home doors tile shows it
    assert "binary_sensor.bed_contact" in ents(T.popups(T.gen({}, s))["#openings"])
