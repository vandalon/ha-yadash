"""Drag a room tile onto another room group (yadash/edit/room_move): options.move_room."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

options = T.options


def _snap():
    s = T.snap()
    s["areas"].append({"area_id": "hall", "name": "Hall", "icon": None, "floor_id": "ground"})
    return s


def _shown(s, o):
    return {g["name"]: g["areas"] for g in options.floors_view(s, o)}


def test_move_to_another_group_and_back():
    s = _snap(); v = _shown(s, {})
    assert v["Ground"] == ["living", "hall"] and v["First"] == ["bedroom"]
    o, err = options.move_room(s, {}, "hall", "First", "bedroom", False)   # before the bedroom
    assert not err
    assert _shown(s, o)["First"] == ["hall", "bedroom"] and _shown(s, o)["Ground"] == ["living"]
    assert [g for g in o["floors"] if g["name"] == "First"][0]["areas"] == ["hall"]   # an extra room of First
    o2, err = options.move_room(s, o, "hall", "Ground", "living", True)   # back to its own floor group, after the living room
    assert not err and _shown(s, o2) == v
    assert all("hall" not in (g.get("areas") or []) for g in o2.get("floors", []))   # no redundant extra room kept


def test_move_to_the_end_and_to_the_start():
    s = _snap()
    o, _ = options.move_room(s, {}, "hall", "First", None, True)
    assert _shown(s, o)["First"] == ["bedroom", "hall"]
    o, _ = options.move_room(s, {}, "hall", "First", None, False)
    assert _shown(s, o)["First"] == ["hall", "bedroom"]


def test_a_room_in_another_groups_extra_rooms_leaves_it():
    s = _snap()
    o, _ = options.move_room(s, {}, "hall", "First", None, True)
    o, err = options.move_room(s, o, "hall", "Ground", None, True)
    assert not err
    assert [g for g in o["floors"] if g["name"] == "First"][0].get("areas", []) == []   # only one group names it


def test_ungrouped_room_and_empty_group_and_hidden_room():
    s = _snap()
    o, _ = options.move_room(s, {}, "attic", "First", "bedroom", True)   # a room of Other joins a group
    assert _shown(s, o)["First"] == ["bedroom", "attic"] and "Other" not in _shown(s, o)
    # a group that loses its last room leaves the dashboard; its rule stays, so a room can be dragged into it by the Rooms dialog
    o, _ = options.move_room(s, {}, "bedroom", "Ground", None, True)
    assert "First" not in _shown(s, o) and any(g["name"] == "First" for g in o["floors"])
    # a hidden room is not on the dashboard: it cannot be dragged, and it stays hidden when others move
    oh = {"rooms": {"hall": {"include": False}}}
    assert options.move_room(s, oh, "hall", "First")[1]
    o, _ = options.move_room(s, oh, "living", "First", None, True)
    assert o["rooms"]["hall"]["include"] is False and _shown(s, o)["Ground"] == []


def test_to_other_and_back_but_not_to_an_unknown_group():
    s = _snap()
    o, err = options.move_room(s, {}, "hall", "Other")   # a room of a floor leaves its group: Other (rooms in no group)
    assert err is None and "hall" in _shown(s, o)["Other"] and "hall" not in _shown(s, o)["Ground"]
    o2, err = options.move_room(s, o, "hall", "Ground", "living", True)   # and back to its floor group
    assert err is None and _shown(s, o2)["Ground"] == ["living", "hall"] and "hall" not in _shown(s, o2)["Other"]
    assert options.move_room(s, {}, "hall", "Nowhere")[1]


def test_hide_room_and_show_again():
    s = _snap(); o = options.hide_room({}, "hall")
    assert o["rooms"]["hall"]["include"] is False and _shown(s, o)["Ground"] == ["living"]
    assert o == options.hide_room(o, "hall") and options.hide_room(o, "hall", False) == {}   # idempotent; shown again leaves nothing behind
    o2, _ = options.move_room(s, {}, "hall", "First", None, True)   # an extra room of another group: hidden there too, back with the flag
    o3 = options.hide_room(o2, "hall")
    assert _shown(s, o3)["First"] == ["bedroom"] and _shown(s, options.hide_room(o3, "hall", False))["First"] == ["bedroom", "hall"]
    assert options.hide_room({"rooms": {"hall": {"name": "X", "include": False}}}, "hall", False) == {"rooms": {"hall": {"name": "X"}}}   # other options stay


def test_hide_last_room_leaves_group_off_the_dashboard():
    s = _snap(); o = options.hide_room(options.hide_room({}, "living"), "hall")
    assert _shown(s, o)["Ground"] == []   # generator drops a group without rooms; the group rule stays
    assert {"Ground", "First"} <= {g["name"] for g in options.groups_overview(s, o)}
    assert [r["shown"] for r in options.groups_overview(s, o)[0]["rooms"]] == [False, False]   # still listed, to switch back on


def test_hide_group_keeps_room_flags():
    s = _snap(); o = options.hide_room({}, "hall")
    o2, err = options.hide_group(s, o, "First", True)
    assert not err and o2["rooms"] == {"hall": {"include": False}}
    ov = {g["name"]: g for g in options.groups_overview(s, o2)}
    assert ov["First"]["hidden"] and [r["shown"] for r in ov["First"]["rooms"]] == [True]
    assert {g["name"]: g["hidden"] for g in options.groups_overview(s, o2)}["Ground"] is False
    o3, err = options.hide_group(s, o2, "First", False)
    assert not err and not {g["name"]: g for g in options.groups_overview(s, o3)}["First"]["hidden"] and o3["rooms"] == {"hall": {"include": False}}
    assert options.hide_group(s, {}, "Nope")[1]
