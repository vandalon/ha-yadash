"""Settings > Main screen sections > Top tiles: the picker shows and hides the top row sections in the order tapped, with the same stored data
as the x in edit mode, Hidden items (home.hidden, alerts.doors_tile) and a tile drag (home.top_order)."""
import asyncio
import sys

sys.modules["voluptuous_serialize"] = None
import test_yadash_flow as flow   # noqa: E402  (stubs + loader)
import test_yadash as T   # noqa: E402
import test_yadash_edit as E   # noqa: E402
from test_yadash_hidden_sections import _hass, _sections   # noqa: E402

OPTS = {"home": {"snapshot_camera": "camera.door", "outdoor_temperature": "sensor.living_temperature"}}


def _row(units):
    by_id = {i: k for k, v in units["sections"]["tiles"].items() for i in v}
    return list(dict.fromkeys(by_id[i] for i in units["tiles"] if i in by_id))


def test_view_lists_the_live_row():
    cf = flow._load(); u = T.gen(OPTS)["home_units"]
    view = cf.top_tiles_view(OPTS["home"], OPTS["home"], u)
    assert [t["key"] for t in view] == [k for k in _row(u) if k in cf.TOP_TILES] and all(t["shown"] and t["icon"] for t in view)


def test_order_hide_and_show_again():
    cf = flow._load(); u = T.gen(OPTS)["home_units"]
    offered = [t["key"] for t in cf.top_tiles_view(OPTS["home"], OPTS["home"], u)]
    assert {"people", "doors", "weather"} <= set(offered)
    keys = [k for k in reversed(offered) if k != "doors"]   # weather first, doors hidden
    h = cf.top_tiles_apply(OPTS["home"], keys, offered, u)
    assert h["alerts"]["doors_tile"] is False and "doors" in cf.hidden_home_sections(h)
    u2 = T.gen({"home": h})["home_units"]
    assert _row(u2) == keys   # the built row follows the picker
    view = cf.top_tiles_view(h, h, u2)
    assert [t["key"] for t in view] == keys + ["doors"] and not view[-1]["shown"]   # a hidden tile stays in the picker, last
    # show doors again, first: it has no tile ids yet, "sec:doors" stands in until the build places it
    h2 = cf.top_tiles_apply(h, ["doors"] + keys, offered, u2)
    assert h2["top_order"][0] == "sec:doors" and "doors_tile" not in (h2.get("alerts") or {}) and "doors" not in cf.hidden_home_sections(h2)
    assert _row(T.gen({"home": h2})["home_units"]) == ["doors"] + keys


def test_set_command_writes_flags_hidden_items_and_undo():
    ws = E._load_ws(); cf = flow._load()
    o = {"home": dict(OPTS["home"])}
    entry, hass = _hass(o); c = E.Conn()
    mgr = hass.data["yadash"]["x"]; mgr.result["home_units"] = T.gen(OPTS)["home_units"]
    asyncio.run(ws.ws_home_sections_get(hass, c, {"id": 1}))
    tt = c.results[-1]["top_tiles"]; keys = [t["key"] for t in tt if t["key"] != "weather"]
    asyncio.run(ws.ws_top_tiles_set(hass, c, {"id": 2, "sections": keys + ["nonsense"]}))
    assert c.results[-1]["ok"] and c.results[-1]["undo"]["home"] == OPTS["home"]
    h = entry.options["home"]
    assert "weather" in h["hidden"] and cf.section_shown(h, "people")
    assert [i["call"]["section"] for i in _sections(ws, hass, c)] == ["weather"]   # Hidden items lists it, with the same flag
    assert ws._admin_needed("top_tiles/set", {})
