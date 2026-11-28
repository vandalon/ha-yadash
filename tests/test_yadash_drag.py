"""Drag and drop on the dashboard: a card goes before / after another card of the same kind (the room's order list)."""
import importlib.util
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402


def _gen(o=None, s=None):   # no media players: the Home order tests are about the units, the media cards sit outside them
    return T.gen({"media": {"players": []}, **(o or {})}, s)

options = T.options


def test_place_before_and_after_same_kind():
    s = T.snap()
    from_ = options.set_card_order_to
    r = from_(s, "living", {}, "light.living_lamp", "light.living", False)   # before
    order = r["order"]
    assert order.index("light.living_lamp") < order.index("light.living")
    r2 = from_(s, "living", r, "light.living_lamp", "light.living", True)   # after
    assert r2["order"].index("light.living_lamp") > r2["order"].index("light.living")
    assert sorted(r2["order"]) == sorted(order)   # nothing lost or added


def test_other_kind_or_unknown_is_ignored():
    s = T.snap()
    f = options.set_card_order_to
    assert f(s, "living", {}, "light.living", "sensor.living_temperature", False) == {}   # not the same kind: nothing changes
    assert f(s, "living", {}, "light.living", "light.nowhere", True) == {}
    assert f(s, "living", {}, "light.living", "light.living", True) == {}


def test_room_order_inside_a_group_as_room_place_does():
    s = T.snap()
    view = options.floors_view(s, {})
    g = next(x for x in view if len(x["areas"]) >= 1)
    s["areas"].append({"area_id": "study", "name": "Study", "icon": None, "floor_id": g["floors"][0] if g["floors"] else None})
    view = options.floors_view(s, {})
    i, g = next((i, x) for i, x in enumerate(view) if len(x["areas"]) >= 2)
    first, second = g["areas"][0], g["areas"][1]
    areas = [a for a in g["areas"] if a != first]; areas.insert(areas.index(second) + 1, first)   # first after second
    o2, err = options.apply_groups(s, {}, {i: {"name": g["name"], "icon": g.get("icon"), "floors": list(g["floors"]), "extra": list(g["extra"]), "areas": areas}})
    assert not err
    assert options.floors_view(s, o2)[i]["areas"] == areas   # the group's order changed, nothing hidden, other groups untouched
    assert [x["areas"] for k, x in enumerate(options.floors_view(s, o2)) if k != i] == [x["areas"] for k, x in enumerate(view) if k != i]


def test_group_order_as_group_place_does():
    s = T.snap()
    view = options.floors_view(s, {})
    ruled = [g["name"] for g in view if g["rule"]]
    assert len(ruled) >= 2
    name, ref = ruled[0], ruled[1]
    order = [n for n in ruled if n != name]; order.insert(order.index(ref) + 1, name)   # first after second
    i, g = next((k, x) for k, x in enumerate(view) if x["name"] == name)
    o2, err = options.apply_groups(s, {}, {i: {"name": g["name"], "icon": g.get("icon"), "floors": list(g["floors"]), "extra": list(g["extra"]), "areas": list(g["areas"]), "position": order.index(name) + 1}})
    assert not err
    assert [x["name"] for x in options.floors_view(s, o2) if x["rule"]] == order


def _units(out): return out["home_units"]


def test_home_order_keys():
    base = _gen({})
    u = _units(base)
    assert u["tiles"] and u["items"]
    # nothing stored: unchanged; an empty list is nothing stored too
    assert _gen({"home": {"order": [], "top_order": []}})["config"] == base["config"]
    # top tiles: the stored order wins, unknown / new tiles follow in the default order
    if len(u["tiles"]) >= 2:
        rev = list(reversed(u["tiles"]))
        o = _gen({"home": {"top_order": rev}})
        assert _units(o)["tiles"] == rev
        assert _units(_gen({"home": {"top_order": [rev[0]]}}))["tiles"][0] == rev[0]
        assert sorted(_units(_gen({"home": {"top_order": [rev[0]]}}))["tiles"]) == sorted(u["tiles"])
    # Home column items (legacy: units only): reordered, nothing lost, pop-ups still there; the groups stay after them
    unit_ids = [x for x in u["items"] if not x.startswith("group:")]
    groups = [x for x in u["items"] if x.startswith("group:")]
    assert groups and u["items"] == unit_ids + groups
    if len(unit_ids) >= 2:
        rev = list(reversed(unit_ids))
        o = _gen({"home": {"order": rev}})
        assert _units(o)["items"] == rev + groups
        assert sorted(json.dumps(c, sort_keys=True) for c in o["config"]["views"][0]["sections"][0]["cards"]) == sorted(json.dumps(c, sort_keys=True) for c in base["config"]["views"][0]["sections"][0]["cards"])
    assert _gen({"home": {"order": ["no-such-item"]}})["config"] == base["config"]   # an unknown id changes nothing


def _secs(out): return [[json.dumps(c, sort_keys=True) for c in s["cards"]] for s in out["config"]["views"][0]["sections"]]


def test_home_order_combined():
    base = _gen({}); items = _units(base)["items"]
    # the full default sequence stored = the default output (migrated legacy forms too)
    assert _gen({"home": {"order": items}})["config"] == base["config"]
    o = _gen({"home": {"outdoor_temperature": "sensor.living_temperature"}})
    assert _gen({"home": {"outdoor_temperature": "sensor.living_temperature", "order": _units(o)["items"]}})["config"] == o["config"]
    units = [x for x in items if not x.startswith("group:")]; groups = [x for x in items if x.startswith("group:")]
    # a group between two units: the rooms column starts at it, the units after it follow in that column
    seq = units[:1] + groups[:1] + units[1:] + groups[1:]
    out = _gen({"home": {"order": seq}}); s0, s1 = _secs(out); b0, b1 = _secs(base)
    assert _units(out)["items"] == seq and len(s0) < len(b0) and len(s1) > len(b1)
    assert len(s0) + len(s1) == len(b0) + len(b1)
    # a unit after all groups: the rooms column ends with it; unknown units keep their place after their default predecessor
    seq2 = units[1:] + groups + units[:1]
    out2 = _gen({"home": {"order": seq2}}); assert _units(out2)["items"] == seq2
    assert _units(_gen({"home": {"order": groups[::-1]}}))["items"] == units + groups[::-1]


def test_room_parts_follow_the_section_order():
    base = _gen({})
    parts = base["room_parts"]["living"]
    keys = [p["key"] for p in parts]
    assert keys and all(p["ids"] for p in parts) and len(keys) == len(set(keys))
    assert len({i for p in parts for i in p["ids"]}) == sum(len(p["ids"]) for p in parts)   # ids are unique
    rev = list(reversed(keys))
    cur = [k for k in ["header", "tts", "scenes", "media", "light", "other", "motion", "curtains", "openings", "sensors", "switches"]]
    order = rev + [k for k in cur if k not in rev]
    out = _gen({"rooms": {"living": {"section_order": order}}})
    assert [p["key"] for p in out["room_parts"]["living"]] == rev   # the parts come in the stored order
    assert _gen({"rooms": {"living": {"section_order": None}}})["config"] == base["config"]


def test_talk_field_stays_first_whatever_the_stored_order():
    pl = {"media": {"players": [{"entity": "media_player.living_speaker", "type": "music"}]}}
    assert [p["key"] for p in _gen(pl)["room_parts"]["living"]][0] == "tts"
    out = _gen({**pl, "rooms": {"living": {"section_order": ["header", "scenes", "media", "light", "tts"]}}})   # an old stored order with the talk field last
    keys = [p["key"] for p in out["room_parts"]["living"]]
    assert keys[0] == "tts" and keys.index("media") < keys.index("light")   # the talk field is first, the rest keeps the stored order


def test_unstored_unit_never_goes_after_the_groups():
    """A unit missing from the stored order (a hidden / new one) keeps the rooms column: it stays in the Home column even when its predecessor was stored after the groups."""
    pl = {"media": {"players": [{"entity": "media_player.living_speaker", "type": "music"}]}}
    base = _gen(pl); items = _units(base)["items"]; v = items[3]
    seq = [i for i in items if i not in ("media", v)] + [v]   # media not stored; its predecessor v after the groups
    out = _gen({**pl, "home": {"order": seq}}); ids = _units(out)["items"]
    assert ids.index("media") < ids.index("group:Ground")
    out2 = _gen({**pl, "home": {"order": [i for i in items if i != "media"]}})
    assert _units(out2)["items"] == items and [len(s) for s in _secs(out2)] == [len(s) for s in _secs(base)]   # the default sequence minus the hidden unit: it keeps its place, 2 columns


def test_unit_after_the_groups_stays_in_the_rooms_column():
    """The Home column = the units before the first group; the rooms column = from the first group on (groups and the units after them): two columns stay."""
    pl = {"media": {"players": [{"entity": "media_player.living_speaker", "type": "music"}]}}
    base = _gen(pl); items = _units(base)["items"]; b0, b1 = _secs(base)
    seq = [i for i in items if i != "media"] + ["media"]   # the media unit after the room groups
    out = _gen({**pl, "home": {"order": seq}}); s0, s1 = _secs(out)
    assert _units(out)["items"] == seq and s1 and len(s1) > len(b1) and len(s0) < len(b0)   # media moved to the rooms column (after the groups)
    assert len(s0) + len(s1) == len(b0) + len(b1)
    out2 = _gen({**pl, "home": {"order": items}})   # media before the groups: as the default
    assert _units(out2)["items"] == items and [len(x) for x in _secs(out2)] == [len(b0), len(b1)]
