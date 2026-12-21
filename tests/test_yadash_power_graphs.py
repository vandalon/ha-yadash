"""Room power: a power sensor is a small graph, and a Total graph adds up every sensor of the room total (hidden in HA or not)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

P = {"device_class": "power", "unit_of_measurement": "W"}
ENTS = [  # (entity, device, hidden_by, state): a plug with its own use shown and its load hidden, a switch with load + own use hidden, two lights' Powercalc hidden
    ("sensor.aaron_bureau_plug_device_power", "d552", None, "1.14"), ("sensor.aaron_bureau_plug_edda_power", "d552", "user", "27.7"),
    ("switch.aaron_bureau_plug_edda_plug_switch", "d552", None, "on"), ("sensor.aaron_power_2", "d57a", "user", "1.9"),
    ("sensor.aaron_device_power", "d57a", "user", "0.8"), ("switch.aaron", "d57a", None, "on"),
    ("sensor.aaron_kledingkast_power", "d972", "user", "0.4"), ("sensor.aaron_plafondlamp_power", "d164", "user", "0.4"),
    ("light.aaron_kledingkast", "d972", None, "on"), ("light.aaron_plafondlamp", "d164", None, "on")]
POWER = sorted(e for e, _, _, _ in ENTS if e.startswith("sensor."))


def snap():
    return {"areas": [{"area_id": "aaron", "name": "Aaron"}], "devices": [{"id": d, "area_id": "aaron", "name": d} for d in ("d552", "d57a", "d972", "d164")],
            "entities": [{"entity_id": e, "device_id": d, "area_id": None, "hidden_by": h} for e, d, h, _ in ENTS],
            "states": {e: {"state": v, "attributes": {**(P if e.startswith("sensor.") else {}), "friendly_name": e}} for e, _, _, v in ENTS}}


def popup(out):
    return list(T._walk(T.popups(out)["#room-aaron"]))


def graphs(out):
    return [c for c in popup(out) if c.get("type") == "custom:yadash-graph-card"]


ON = {"rooms": {"aaron": {"power_total": True}}}   # the Total graph is off by default: shown per room


def test_private_series_and_room_total_only_include_permitted_sensors():
    s = snap()
    s["states"]["person.alex"] = T.S("home", user_id="alex")
    s["admins"] = ["admin"]
    private = ENTS[0][0]
    opts = {"rooms": {"aaron": {"power_total": True, "graph_sensors": [private], "card_owners": {private: ["person.alex"]}}}}
    cards = graphs(T.gen(opts, s))
    restricted = [c for c in cards if any(x["entity"] == private for x in c["series"])]
    assert len(restricted) == 2
    assert all(c["visibility"] == [{"condition": "user", "users": ["admin", "alex"]}] for c in restricted)
    shared = next(c for c in cards if c.get("total") and c not in restricted)
    assert shared["visibility"] == [{"condition": "not", "conditions": restricted[0]["visibility"]}]


def test_total_graph_counts_hidden_power_and_comes_first():
    out = T.gen(ON, snap())
    total = out["room_sensors"]["aaron"]["power"]
    assert all(e in total for e in POWER)
    g = graphs(out)
    assert g[0]["total"] == "Total" and sorted(s["entity"] for s in g[0]["series"]) == POWER   # the room total, hidden in HA or not
    assert [c["entity"] for c in g[1:]] == ["sensor.aaron_bureau_plug_device_power"]   # the sensors themselves: only the ones shown in HA
    assert g[0]["hours"] == 12 and g[0]["axes"] is False and g[0]["compact"] is True


def test_hidden_in_room_settings_still_counts_and_hours_setting():
    out = T.gen({"rooms": {"aaron": {"hidden": ["sensor.aaron_bureau_plug_edda_power"], "power_total": True}}}, snap())
    assert "aaron_bureau_plug_edda_power" in out["room_sensors"]["aaron"]["power"]   # every power sensor counts in the tile watts and the Total, hidden or not
    assert "sensor.aaron_bureau_plug_edda_power" in [s["entity"] for s in graphs(out)[0]["series"]]
    assert not [g for g in graphs(out)[1:] if any(x["entity"] == "sensor.aaron_bureau_plug_edda_power" for x in g["series"])]   # but no graph of its own
    assert {c["hours"] for c in graphs(T.gen({"general": {"sensor_graph_hours": 6}}, snap()))} == {6}
    off = popup(T.gen({"general": {"sensor_graph_hours": 0}}, snap()))
    assert not any(c.get("type") == "custom:yadash-graph-card" for c in off)
    assert [c["entity"] for c in off if c.get("type") == "tile" and c.get("entity", "").startswith("sensor.")] == ["sensor.aaron_bureau_plug_device_power"]


def test_total_graph_has_its_own_size():
    out = T.gen({"rooms": {"aaron": {"sizes": {"power_total": {"columns": 12}}, "power_total": True}}}, snap())
    gs = [c for c in popup(out) if c.get("type") == "custom:yadash-graph-card"]
    assert [c["grid_options"]["columns"] for c in gs if c.get("total")] == [12] and all(c["grid_options"]["columns"] == 4 for c in gs if not c.get("total"))   # the Total spans the row, the Fridge graph keeps its own size (one cell)


def test_total_graph_off_by_default_and_listed_in_hidden_items():
    O = T._load("options"); hidden_items, set_power_total = O.hidden_items, O.set_power_total
    out = T.gen({}, snap())
    assert not any(c.get("total") for c in graphs(out)) and out["power_total_rooms"] == ["aaron"]   # off, but it could show here
    item = [i for i in hidden_items(snap(), {}, total_rooms={"aaron"}) if i["call"]["type"] == "yadash/edit/power_total"]
    assert item and item[0]["call"] == {"type": "yadash/edit/power_total", "area_id": "aaron", "shown": True}
    o = set_power_total({}, "aaron", True)
    assert o == {"rooms": {"aaron": {"power_total": True}}} and not [i for i in hidden_items(snap(), o, total_rooms={"aaron"}) if i["call"]["type"] == "yadash/edit/power_total"]
    assert set_power_total(o, "aaron", False) == {}
