"""Edit-mode saves that must not lose or bring back state: the restore guard, the changed flag, partial room group forms,
Home moves before the regeneration, hidden / renamed / empty groups."""
import asyncio
import copy
import sys
import types

import test_yadash as T   # noqa: E402
from test_yadash_edit import _load_ws   # noqa: E402

O = T.options


class Conn:
    def __init__(self): self.results, self.errors = [], []
    def send_result(self, i, r=None): self.results.append(r)
    def send_error(self, i, code, text): self.errors.append(code)


def _setup(options, result=None):
    ws = _load_ws()
    S = T.snap()
    sys.modules["hdflow"].build_snapshot = lambda h: copy.deepcopy(S)
    entry = types.SimpleNamespace(options=options)
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result=result or {})
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=lambda e, options: setattr(e, "options", options)))
    return ws, S, mgr, hass


def _call(ws, hass, h, conn, msg):   # as registered: through the reply wrapper (revision, changed, undo _revision)
    r = ws._replying(h)(hass, conn, msg)
    if asyncio.iscoroutine(r): asyncio.run(r)


def test_undo_is_refused_after_a_later_edit():
    ws, S, mgr, hass = _setup({"rooms": {"living": {"include": False}}})
    a, b = Conn(), Conn()
    _call(ws, hass, ws.ws_room_hide, a, {"id": 1, "area_id": "living", "hidden": False})   # a: show the room
    undo = a.results[-1]["undo"]; assert undo["_revision"] == a.results[-1]["revision"]
    _call(ws, hass, ws.ws_room_hide, b, {"id": 2, "area_id": "bedroom", "hidden": True})   # b: another edit meanwhile
    _call(ws, hass, ws.ws_restore, a, {"id": 3, "options": undo})   # a's Undo would put living back to hidden and drop b's edit
    assert a.errors == ["stale"] and "include" not in (mgr.entry.options.get("rooms") or {}).get("living", {})
    assert mgr.entry.options["rooms"]["bedroom"]["include"] is False
    _call(ws, hass, ws.ws_room_hide, a, {"id": 4, "area_id": "attic", "hidden": True})
    _call(ws, hass, ws.ws_restore, a, {"id": 5, "options": a.results[-1]["undo"]})   # undo right away: allowed
    assert a.results[-1]["ok"] and "attic" not in mgr.entry.options.get("rooms", {})


def test_cancel_only_throws_away_own_edits():
    ws, S, mgr, hass = _setup({})
    a, b = Conn(), Conn()
    _call(ws, hass, ws.ws_options_get, a, {"id": 1}); start = a.results[-1]
    _call(ws, hass, ws.ws_room_hide, a, {"id": 2, "area_id": "living", "hidden": True})
    _call(ws, hass, ws.ws_restore, a, {"id": 3, "options": start["options"], "since_revision": start["revision"]})   # only a wrote: Cancel works
    assert a.results[-1]["ok"] and not mgr.entry.options.get("rooms")
    _call(ws, hass, ws.ws_options_get, a, {"id": 4}); start = a.results[-1]
    _call(ws, hass, ws.ws_room_hide, a, {"id": 5, "area_id": "living", "hidden": True})
    _call(ws, hass, ws.ws_room_hide, b, {"id": 6, "area_id": "bedroom", "hidden": True})   # b (another device) un-hid / hid something
    _call(ws, hass, ws.ws_restore, a, {"id": 7, "options": start["options"], "since_revision": start["revision"]})
    assert a.errors == ["stale"] and mgr.entry.options["rooms"]["bedroom"]["include"] is False


def test_changed_false_when_nothing_changes():
    ws, S, mgr, hass = _setup({"rooms": {"living": {"include": False}}})
    c = Conn()
    _call(ws, hass, ws.ws_room_hide, c, {"id": 1, "area_id": "living", "hidden": True})   # already hidden
    assert c.results[-1]["changed"] is False
    _call(ws, hass, ws.ws_room_hide, c, {"id": 2, "area_id": "living", "hidden": False})
    assert c.results[-1]["changed"] is True


def test_floors_form_sends_only_changes_and_matches_by_name():
    ws, S, mgr, hass = _setup({"floors": [{"name": "Ground", "icon": "mdi:a", "floors": ["ground"], "hidden": True}, {"name": "First", "icon": "mdi:b", "floors": ["first"]}]})
    c = Conn()
    _call(ws, hass, ws.ws_group_hide, c, {"id": 1, "name": "Ground", "hidden": False})   # shown again (heading x / Settings switch)
    # a dialog opened earlier for First (then group 2) sends only its changed icon; the groups list says which group each field is
    _call(ws, hass, ws.ws_form_set, c, {"id": 2, "form": "floors", "floor": "First", "groups": ["Ground", "First"], "data": {"group_2_icon": "mdi:c"}})
    fl = {g["name"]: g for g in mgr.entry.options["floors"]}
    assert not fl["Ground"].get("hidden") and fl["First"]["icon"] == "mdi:c" and fl["First"]["floors"] == ["first"]
    # numbered by an older order (First was group 1): still First that changes
    _call(ws, hass, ws.ws_form_set, c, {"id": 3, "form": "floors", "floor": "First", "groups": ["First", "Ground"], "data": {"group_1_icon": "mdi:d"}})
    fl = {g["name"]: g for g in mgr.entry.options["floors"]}
    assert fl["First"]["icon"] == "mdi:d" and fl["Ground"]["icon"] == "mdi:a"


def _units(o):
    return T.gen({"media": {"players": []}, **o})["home_units"]


def test_two_home_moves_before_the_regeneration():
    base = {"media": {"players": []}}
    res = {"home_units": _units({})}
    ws, S, mgr, hass = _setup(copy.deepcopy(base), res)
    it = res["home_units"]["items"]; c = Conn()
    _call(ws, hass, ws.ws_home_place, c, {"id": 1, "kind": "items", "item": it[0], "ref": it[2], "after": True})
    _call(ws, hass, ws.ws_home_place, c, {"id": 2, "kind": "items", "item": it[1], "ref": it[3], "after": True})   # mgr.result is still the old one
    order = mgr.entry.options["home"]["order"]
    assert order.index(it[0]) > order.index(it[2]) and order.index(it[1]) > order.index(it[3])   # both moves kept


def test_hidden_group_keeps_its_place_and_rename_moves_it():
    o = {"media": {"players": []}}
    res = {"home_units": _units(o)}
    ws, S, mgr, hass = _setup(copy.deepcopy(o), res)
    it = res["home_units"]["items"]; c = Conn()
    _call(ws, hass, ws.ws_home_place, c, {"id": 1, "kind": "items", "item": "group:First", "ref": it[0], "after": False})   # First to the top
    _call(ws, hass, ws.ws_group_hide, c, {"id": 2, "name": "First", "hidden": True})
    mgr.result = {"home_units": _units(mgr.entry.options)}
    assert "group:First" not in mgr.result["home_units"]["items"]
    _call(ws, hass, ws.ws_home_place, c, {"id": 3, "kind": "items", "item": it[2], "ref": it[1], "after": True})   # any Home move while it is hidden
    assert mgr.entry.options["home"]["order"][0] == "group:First"   # its place is kept
    _call(ws, hass, ws.ws_form_set, c, {"id": 4, "form": "floors", "floor": "First", "data": {"group_2_name": "Upstairs"}})
    assert mgr.entry.options["home"]["order"][0] == "group:Upstairs"


def test_extra_rooms_only_group_hides_nothing_on_resolve():   # was: resolve migrated it as a version 4 group and hid every room in no group
    s = T.snap()
    o = {"floors": [{"name": "Beneden", "icon": "mdi:home", "areas": ["living", "bedroom"]}]}
    assert O.resolve(s, o)["rooms"]["attic"]["include"] is True


def test_group_without_rooms_keeps_its_rule():
    s = T.snap()
    o = {"floors": [{"name": "Ground", "icon": "mdi:a", "floors": ["ground"]}, {"name": "Empty", "icon": "mdi:e", "hidden": True}, {"name": "First", "icon": "mdi:b", "floors": ["first"]}]}
    o2, err = O.hide_group(s, o, "Ground", True)
    assert not err and [g["name"] for g in o2["floors"]] == ["Ground", "Empty", "First"] and o2["floors"][1]["hidden"] is True


def test_section_set_reads_the_options_after_the_energy_await():
    ws, S, mgr, hass = _setup({})
    async def late(h):   # an edit lands while the energy preferences are read
        ws._put(hass, mgr, {"rooms": {"living": {"include": False}}}); return {}
    ws._energy_auto = late
    c = Conn()
    asyncio.run(ws.ws_home_section_set(hass, c, {"id": 1, "section": "power", "data": {}}))
    assert mgr.entry.options.get("rooms", {}).get("living", {}).get("include") is False


def test_consecutive_room_places_each_have_an_undo_that_restores_exactly():
    ws, S, mgr, hass = _setup({})
    for a in ["badkamer", "kid1", "kid2", "overloop", "slaapkamer"]:
        S["areas"].append({"area_id": a, "name": a, "floor_id": "first"})
    c = Conn()
    moves = [("kid2", "kid1", False), ("kid1", "kid2", False), ("overloop", "badkamer", False), ("overloop", "kid2", True), ("slaapkamer", "kid1", True)]   # the 4th puts the natural order back
    for i, (a, r, after) in enumerate(moves):
        before = copy.deepcopy(dict(mgr.entry.options))
        _call(ws, hass, ws.ws_room_place, c, {"id": i, "area_id": a, "ref": r, "after": after})
        res = c.results[-1]
        assert res["ok"] and res["changed"] and isinstance(res.get("undo"), dict), (i, res)
        u = {k: v for k, v in res["undo"].items() if k != "_revision"}
        assert u == before, i   # the inverse is exactly the options before this call
    assert not mgr.entry.options.get("floors") or "order" in mgr.entry.options["floors"][1]   # an order only when it differs from the natural one
    _call(ws, hass, ws.ws_restore, c, {"id": 9, "options": c.results[-1]["undo"]})
    assert c.results[-1]["ok"] and not c.errors
    _call(ws, hass, ws.ws_room_place, c, {"id": 10, "area_id": "slaapkamer", "ref": "overloop", "after": True})   # back to the natural order: no explicit order left
    assert not (mgr.entry.options.get("floors") or [{}, {}])[1].get("order")


def test_swap_a_tile_with_a_unit_that_is_not_a_tile():
    res = {"home_units": _units({})}
    ws, S, mgr, hass = _setup({"media": {"players": []}}, res)
    tiles = res["home_units"]["tiles"]; items = res["home_units"]["items"]; other = next(u for u in items if u not in tiles and not u.startswith("group:"))
    c = Conn()
    _call(ws, hass, ws.ws_home_place, c, {"id": 1, "kind": "tiles", "item": tiles[0], "ref": other, "after": True})   # a tile after a unit of the other sequence
    order = mgr.entry.options["home"]["order"]
    assert c.results[-1].get("ok") and order.index(tiles[0]) == order.index(other) + 1
    _call(ws, hass, ws.ws_home_place, c, {"id": 2, "kind": "items", "item": other, "ref": tiles[1], "after": False})   # and the reverse, the other way round
    order = mgr.entry.options["home"]["order"]
    assert order.index(other) < order.index(tiles[1])
    c2 = Conn()
    _call(ws, hass, ws.ws_home_place, c2, {"id": 3, "kind": "tiles", "item": tiles[0], "ref": "nope", "after": True})
    assert c2.errors == ["not_movable"]
