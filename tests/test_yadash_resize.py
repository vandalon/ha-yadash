"""Resize: a room tile's width (rooms.<r>.tile_columns) and a Home pop-up card's width (home.popups[hash].sizes[pkey]); nothing changes when nothing is stored."""
import copy
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402


def tile_cols(out, hash_):
    res = []
    def walk(x):
        if isinstance(x, dict):
            if (x.get("tap_action") or {}).get("navigation_path") == hash_ and x.get("grid_options"): res.append(x["grid_options"].get("columns"))
            for v in x.values(): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(out["config"]); return res


def test_room_tile_width_override():
    base = T.gen({})
    cols0 = tile_cols(base, "#room-living")
    assert cols0, "the tile of the living room is in the dashboard"
    out = T.gen({"rooms": {"living": {"tile_columns": 6}}})
    assert tile_cols(out, "#room-living") == [6] * len(cols0)
    assert tile_cols(out, "#room-bedroom") == tile_cols(base, "#room-bedroom")   # the others keep the global width
    assert json.dumps(T.gen({"rooms": {"living": {"tile_columns": None}}})["config"], sort_keys=True) == json.dumps(base["config"], sort_keys=True)


def test_popup_card_size_override():
    base = T.gen({})
    pop = T.popups(base)["#people"]
    from importlib import import_module  # noqa: F401
    pk = T.generator.pkey(pop["cards"][0])
    out = T.gen({"home": {"popups": {"#people": {"sizes": {pk: 6}}}}})
    new = T.popups(out)["#people"]
    assert new["cards"][0]["grid_options"]["columns"] == 6
    assert [c.get("grid_options") for c in new["cards"][1:]] == [c.get("grid_options") for c in pop["cards"][1:]]   # only that card
    assert T.gen({"home": {"popups": {"#people": {"sizes": {}}}}})["config"] == base["config"]


def test_popup_card_rows_override():
    base = T.gen({})
    pop = T.popups(base)["#people"]
    pk = T.generator.pkey(pop["cards"][0])
    g = T.popups(T.gen({"home": {"popups": {"#people": {"sizes": {pk: {"columns": 6, "rows": 3}}}}}}))["#people"]["cards"][0]["grid_options"]
    assert g["columns"] == 6 and g["rows"] == 3
    g = T.popups(T.gen({"home": {"popups": {"#people": {"sizes": {pk: {"rows": "auto"}}}}}}))["#people"]["cards"][0]["grid_options"]
    assert g["rows"] == "auto" and g.get("columns") == (pop["cards"][0].get("grid_options") or {}).get("columns")


def test_light_slider_order():
    s = T.snap()
    s["states"]["light.living_spot"] = T.S("off", friendly_name="Living Spot")
    s["entities"].append({"entity_id": "light.living_spot", "area_id": "living", "device_id": None, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    def first(o):
        j = json.dumps(T.popups(T.gen(o, s))["#room-living"])
        return "spot" if j.index('"light.living_spot"') < j.index('"light.living_all"') else "main"
    base = {"rooms": {"living": {"featured_lights": ["light.living_spot"]}}}
    assert first(base) == "main"   # unset: the main slider first
    turned = {"rooms": {"living": {"featured_lights": ["light.living_spot"], "slider_order": ["light.living_spot", "light.living_all"]}}}
    assert first(turned) == "spot"


def _entry_gen(extra=None):
    s = T.snap()
    s["states"]["lock.front"] = T.S("locked", friendly_name="Front door lock")
    s["states"]["button.opener"] = T.S("unknown", friendly_name="Door opener")
    s["entities"] += [{"entity_id": e, "area_id": "living", "device_id": None, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"} for e in ("lock.front", "button.opener")]
    ro = {"entry": {"lock": "lock.front", "opener": "button.opener", "light": "light.living"}, **(extra or {})}
    out = T.gen({"rooms": {"living": ro}}, s)
    return out, T.popups(out)["#room-living"]


def test_entrance_is_a_normal_room():   # the special entrance layout is gone (owner 2026-12-09)
    out, pop = _entry_gen()
    assert not any(c.get("type") == "grid" and any(x.get("entity") in ("lock.front", "button.opener") for x in c.get("cards") or []) and len(c.get("cards")) <= 3 and c.get("columns") == 2 and not c.get("_xg") and "Open door" in str(c) for c in pop["cards"])
    assert "Open door" not in str(pop) and "entry" not in (out["room_lists"].get("living") or {})
    assert "entry" not in T.options.migrate_options({"rooms": {"living": {"entry": {"lock": "lock.front"}, "entry_order": ["lock.front"], "pet": []}}})["rooms"]["living"]
