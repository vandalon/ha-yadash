"""Cards and groups added to the Home column in edit mode (home.extra_cards): generator units + the ws command."""
import asyncio
import copy
import json
import sys
import types
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

MD = {"type": "markdown", "content": "a"}
HEAD = {"type": "heading", "heading": "Garden", "heading_style": "title"}
TILE = {"type": "tile", "entity": "light.living_lamp"}


def _col(out): return out["config"]["views"][0]["sections"][0]["cards"]


def test_none_stored_is_unchanged():
    base = T.gen({})
    assert T.gen({"home": {"extra_cards": []}})["config"] == base["config"] and "extra" not in base["home_units"]


def test_added_cards_are_home_units():
    base = T.gen({}); out = T.gen({"home": {"extra_cards": [MD, HEAD, TILE, dict(MD, content="b")]}})
    col = _col(out); b0 = _col(base)
    assert len(col) == len(b0) + 5 and col[next(k for k, c in enumerate(col) if c.get("type") == "markdown") + 4]["type"] == "custom:yadash-group-end"   # the group ends with its end card (a new row after it)
    u = out["home_units"]; ex = u["extra"]
    assert ex[0] == "home:markdown|" and ex[1] == ex[2] == ex[3] == "home:grp:Garden"   # a heading starts a group: the heading + the cards after it are one unit
    units = [x for x in u["items"] if not x.startswith("group:")]
    assert units[-2:] == ["home:markdown|", "home:grp:Garden"]   # after the generated units, before the room groups
    i = next(k for k, c in enumerate(col) if c.get("type") == "markdown")
    fold = ("yadash_fold", "yadash_fold_head", "tap_action", "styles")
    head = {k: v for k, v in col[i + 1].items() if k not in fold}
    assert col[i] == dict(MD, grid_options={"columns": 6}) and head == dict(HEAD, grid_options={"columns": 12})   # defaults: cards 6 of 12, a heading the full width
    k = col[i + 1]["yadash_fold_head"]   # the group collapses: its heading taps fold its key, its cards carry that key, the heading shows the count (2) while collapsed
    assert col[i + 1]["tap_action"] == {"action": "fire-dom-event", "yadash_fold": k} and "'2'" in col[i + 1]["styles"]["."]
    assert col[i + 2]["yadash_fold"] == col[i + 3]["yadash_fold"] == k and "yadash_fold" not in col[i]
    assert not any("_grp" in json.dumps(c) or "_uid" in json.dumps(c) for c in col)


def test_group_moves_as_one_block():
    out = T.gen({"home": {"extra_cards": [MD, HEAD, TILE]}}); items = out["home_units"]["items"]
    seq = ["home:grp:Garden"] + [x for x in items if x != "home:grp:Garden"]
    col = _col(T.gen({"home": {"extra_cards": [MD, HEAD, TILE], "order": seq}}))
    k = next(i for i, c in enumerate(col) if c.get("type") == "heading" and c.get("heading") == "Garden")
    assert col[k + 1].get("entity") == "light.living_lamp"   # its card goes with it


def test_ws_home_cards_set_and_reset():
    import test_yadash_edit as E
    ws = E._load_ws()
    from test_yadash_flow import _load
    cf = _load()
    sys.modules["hdflow"].build_snapshot = lambda h: T.snap()
    entry = types.SimpleNamespace(options={"general": {"title": "T"}, "home": {"person_popups": False}})
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={"profile": {}})
    def update(e, options): e.options = options
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=update))
    c = E.Conn()
    asyncio.run(ws.ws_home_cards_set(hass, c, {"id": 1, "cards": [HEAD, MD], "undo": True}))
    xc = entry.options["home"]["extra_cards"]   # each card gets its own stable id
    assert entry.options["home"]["person_popups"] is False and [{k: v for k, v in c.items() if k != "view_layout"} for c in xc] == [HEAD, MD] and "extra_cards" not in c.results[-1]["undo"]["home"]
    assert len({x["view_layout"]["yadash_id"] for x in xc}) == 2
    ws.ws_info(hass, c, {"id": 2})
    assert c.results[-1]["home_cards"] == xc
    assert cf.reset_all(copy.deepcopy(entry.options))["home"] == {"extra_cards": xc}   # Reset keeps own cards
    assert "home" not in cf.reset_all(copy.deepcopy(entry.options), remove_cards=True)
    asyncio.run(ws.ws_reset_all(hass, c, {"id": 3, "preview": True, "remove_cards": False}))
    assert c.results[-1]["cards"] == 2
    asyncio.run(ws.ws_home_cards_set(hass, c, {"id": 4, "cards": []}))
    assert entry.options["home"] == {"person_popups": False} and c.results[-1] == {"ok": True}


def test_legacy_home_popup_moves_out_of_the_group_without_losing_its_config():
    popup = {
        "type": "custom:popup-card", "hash": "maintenance", "name": "Maintenance",
        "view_layout": {"yadash_id": "old"}, "width": "630px",
        "cards": [{"type": "markdown", "content": "Fixture", "view_layout": {"yadash_id": "inside"}}],
        "visibility": [{"condition": "user", "users": ["owner"]}],
    }
    conditions = [{"condition": "state", "entity": "light.living_lamp", "state": "on"}]
    wrapped = {"type": "conditional", "conditions": conditions, "card": popup}
    nav = {"type": "button", "name": "Open", "tap_action": {"action": "navigate", "navigation_path": "#maintenance"}}
    visible = {"type": "custom:bubble-card", "card_type": "button", "hash": "#visible"}
    nested = {"type": "vertical-stack", "cards": [nav, dict(popup, hash="#inside-stack")]}
    options = {
        "home": {"extra_cards": [HEAD, wrapped, nav, visible, nested],
                 "order": ["home:custom:popup-card|", "home:grp:Garden"],
                 "sizes": {"home:custom:popup-card|#2": 4, "home:grp:Garden": 6}},
        "advanced": {"other": True, "custom_popups": [dict(popup, name="Old copy")]},
    }
    original = copy.deepcopy(options)
    migrated = T.options.migrate_options(options)
    assert migrated["home"]["extra_cards"] == [HEAD, nav, visible, nested]
    assert migrated["home"]["order"] == ["home:grp:Garden"]
    assert migrated["home"]["sizes"] == {"home:grp:Garden": 6}
    assert migrated["advanced"] == {"other": True, "custom_popups": [dict(popup, name="Old copy"), wrapped]}
    assert T.options.migrate_options(migrated) == migrated and options == original

    first = T.gen(migrated)
    saved = next(c for c in _col(first) if c.get("card", {}).get("hash") == "#maintenance")
    assert saved["conditions"] == conditions
    rendered = saved["card"]
    assert rendered["yadash_popup_definition"] and "view_layout" not in rendered
    for key in ("name", "width", "visibility", "cards"):
        assert rendered[key] == popup[key]
    assert len(first["home_units"]["extra"]) == 4
    assert T.gen(migrated)["config"] == first["config"]


def test_custom_popup_edit_checks_the_list_and_removing_the_winner_does_not_restore_duplicates():
    import test_yadash_edit as E
    ws = E._load_ws()

    def own(h, name):
        return {"type": "custom:popup-card", "hash": h, "name": name, "cards": [MD]}

    older = own("#controls", "Advanced original")
    middle = own("controls", "Earlier Home copy")
    winner = own("#controls", "Last Home copy")
    other = own("#lights", "Other pop-up")
    options = {
        "advanced": {"custom_popups": [older, other], "custom_setting": True},
        "home": {"extra_cards": [HEAD, middle, winner]},
    }
    entry = types.SimpleNamespace(options=options)
    mgr = types.SimpleNamespace(entry=entry, result={}, url="home-b")
    writes = []

    def update(e, options):
        writes.append(options)
        e.options = options

    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=update))
    conn = E.Conn()
    errors = []
    conn.send_error = lambda _id, code, _message: errors.append(code)
    ws.ws_custom_popups_get(hass, conn, {"id": 1})
    before = conn.results[-1]["cards"]
    assert before == [older, other, middle, winner]
    assert T.popups(T.gen(options))["#controls"]["name"] == winner["name"]

    entry.options = {**entry.options, "general": {"title": "Changed on another device"}}
    renamed_content = dict(winner, cards=[dict(MD, content="Edit from Settings")])
    asyncio.run(ws.ws_custom_popups_set(hass, conn, {"id": 2, "before": before, "index": 3, "card": renamed_content}))
    assert entry.options["general"]["title"] == "Changed on another device"
    assert entry.options["advanced"]["custom_popups"][-1] == renamed_content

    asyncio.run(ws.ws_custom_popups_set(hass, conn, {"id": 3, "before": before, "index": 3}))
    assert errors == ["stale"]
    assert len(writes) == 1

    current = entry.options["advanced"]["custom_popups"]
    asyncio.run(ws.ws_custom_popups_set(hass, conn, {"id": 4, "before": current, "index": 3}))
    assert entry.options["advanced"] == {"custom_popups": [other], "custom_setting": True}
    assert entry.options["home"]["extra_cards"] == [HEAD]
    for _ in range(2):
        assert "#controls" not in T.popups(T.gen(entry.options))
