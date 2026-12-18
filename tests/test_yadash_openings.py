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
    assert names == ["Living · Door", "Bedroom · Bed Window"]   # by level (ground floor red first), then by area


def test_opening_sensor_counts_as_a_room_door():
    s = house(("binary_sensor.bed_contact", "opening", "bedroom"))
    assert T.discovery.room_entities(s, "bedroom", {})["door"] == ["binary_sensor.bed_contact"]   # shown in the room like the Home doors tile shows it
    assert "binary_sensor.bed_contact" in ents(T.popups(T.gen({}, s))["#openings"])


# ---- three levels: red (critical), orange (warning), inside; groups, exceptions, hidden device doors ----

def levels(pop):
    """{heading: [entities]} of the open part of the pop-up, in order."""
    out, cur = {}, None
    for c in pop["cards"]:
        inner = c.get("card", {}) if c.get("type") == "conditional" else c
        if inner.get("type") == "heading": cur = inner["heading"]; out.setdefault(cur, [])
        elif inner.get("type") == "tile" and c["conditions"][0].get("state") == "on": out[cur].append(inner["entity"])
    return out


def test_floor_decides_red_or_orange():
    s = house(("binary_sensor.bed_window", "window", "bedroom"), ("binary_sensor.attic_hatch", "opening", "attic"))
    lv = levels(T.popups(T.gen({}, s))["#openings"])
    assert lv["Critical"] == ["binary_sensor.attic_hatch", "binary_sensor.living_door"]   # ground floor (level 0), and no floor = the safe side
    assert lv["Warning"] == ["binary_sensor.bed_window"]   # first floor


def test_groups_and_exceptions():
    s = house(("binary_sensor.bed_window", "window", "bedroom"), ("binary_sensor.bed_door", "door", "bedroom"))
    s["states"]["binary_sensor.outside"] = T.S("off", device_class="opening", entity_id=["binary_sensor.living_door", "binary_sensor.bed_window"])
    s["states"]["binary_sensor.critical"] = T.S("off", device_class="door", entity_id=["binary_sensor.bed_window"])
    al = {"outside_group": "binary_sensor.outside", "critical_group": "binary_sensor.critical"}
    out = T.gen({"home": {"alerts": al}}, s)
    lv = levels(T.popups(out)["#openings"])
    assert lv == {"Critical": ["binary_sensor.bed_window"], "Warning": ["binary_sensor.living_door"], "Ignored": ["binary_sensor.bed_door"]}   # a group is no door itself
    tpl = doors_tile(out)["icon"]
    assert "state_attr('binary_sensor.outside', 'entity_id')" in tpl and "state_attr('binary_sensor.critical', 'entity_id')" in tpl   # the tile follows the groups live
    assert "expand(" not in tpl   # the member list of the group, not every member: a member change does not render the tile again
    out = T.gen({"home": {"alerts": {**al, "opening_kind": {"binary_sensor.bed_door": "red", "binary_sensor.bed_window": "inside"}}}}, s)
    lv = levels(T.popups(out)["#openings"])
    assert lv["Critical"] == ["binary_sensor.bed_door"] and lv["Ignored"] == ["binary_sensor.bed_window"]   # an exception wins over the groups


def test_device_door_starts_hidden_and_can_be_shown():
    s = house(("binary_sensor.printer_door", "door", "attic"))
    s["entities"][-1]["device_id"] = "d_printer"
    s["states"]["camera.printer"] = T.S("idle")
    s["entities"].append({"entity_id": "camera.printer", "area_id": None, "device_id": "d_printer", "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    out = T.gen({}, s)
    assert "binary_sensor.printer_door" not in ents(T.popups(out)["#openings"]) and out["picks"]["home"]["openings_hidden"] == ["binary_sensor.printer_door"]
    out = T.gen({"home": {"alerts": {"openings_hidden": []}}}, s)   # shown again (x on its chip)
    assert "binary_sensor.printer_door" in ents(T.popups(out)["#openings"])


def test_closed_ones_only_with_the_option():
    s = house(("binary_sensor.bed_window", "window", "bedroom"))
    closed = lambda o: [c["card"]["entity"] for c in T.popups(T.gen(o, s))["#openings"]["cards"] if c.get("type") == "conditional" and c["card"].get("type") == "tile" and c["conditions"][0].get("state") == "off"]
    assert closed({}) == []
    assert sorted(closed({"home": {"alerts": {"openings_show_closed": True}}})) == ["binary_sensor.bed_window", "binary_sensor.living_door"]


def test_old_options_migrate():
    from test_yadash import options
    o = options.migrate_options({"home": {"alerts": {"outside_doors": ["binary_sensor.front"], "doors_entity": "binary_sensor.front", "battery_threshold": 15}}})
    assert o["home"]["alerts"] == {"opening_kind": {"binary_sensor.front": "red"}, "battery_threshold": 15}   # Outside doors = red when open; the tile's sensor is gone
    assert options.migrate_options(o) == o


def test_doors_section_stores_exceptions_and_the_tile_switch():
    import test_yadash_flow as flow
    cf = flow._load(); S = {"states": {}, "entities": []}
    h = cf.home_section_apply(S, {"alerts": {"battery_threshold": 15}}, "doors", {"shown": False, "opening_kind": {"binary_sensor.a": "inside", "binary_sensor.b": "ignore", "bad": "red"}, "openings_show_closed": False}, auto={})
    assert h["alerts"] == {"battery_threshold": 15, "doors_tile": False, "opening_kind": {"binary_sensor.a": "inside"}}   # an unknown choice or no entity id is dropped; Alerts keeps its own
    assert {str(k.schema) for k in cf.home_section_fields(S, {}, "alerts", {})} == {"shown", "exclude", "ignore_devices", "ignore_patterns", "battery_threshold", "safety_classes"}
