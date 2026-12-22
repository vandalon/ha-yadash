"""yadash/edit/batch: an edit-mode draft saved at once. One working copy, one write, one undo; nothing written when anything is wrong."""
import asyncio
import sys
import types
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash_edit as E  # noqa: E402


class C:
    def __init__(self, admin=True): self.user = types.SimpleNamespace(is_admin=admin); self.results = []; self.errors = []
    def send_result(self, i, r=None): self.results.append(r)
    def send_error(self, i, code, msg=""): self.errors.append((code, msg))


def _setup(options=None):
    ws = E._load_ws()
    sys.modules["hdflow"].build_snapshot = lambda h: E.snap()
    entry = types.SimpleNamespace(options=options if options is not None else {"general": {"title": "T"}})
    writes = []
    def update(e, options): writes.append(options); e.options = options
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={})
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=update))
    return ws, hass, mgr, writes


def _batch(ws, hass, mgr, ops, conn=None, base=None):
    c = conn or C()
    asyncio.run(ws.ws_batch(hass, c, {"id": 1, "ops": ops, "base_revision": ws._rev(mgr) if base is None else base}))
    return c


def hide(area, hidden=True): return {"type": "yadash/edit/room_hide", "area_id": area, "hidden": hidden}


def test_appliance_save_rejects_stale_dialog_even_after_a_fresh_options_read():
    item = {"entity": "sensor.washer", "name": "Washer"}
    ws, hass, mgr, writes = _setup({"rooms": {"living": {"appliances": [item]}}})
    a, b = C(), C()
    for editor in (a, b):
        asyncio.run(ws.ws_appliances_get(hass, editor, {"id": 1, "area_id": "living"}))
    def save(editor, **change):
        snapshot = editor.results[0]
        return {"type": "appliances/set", "area_id": "living", "id": 2,
                "appliance_revision": snapshot["appliance_revision"], "items": [{**snapshot["items"][0], **change}]}
    # Unrelated layout changes should not prevent the appliance save.
    assert not _batch(ws, hass, mgr, [hide("bedroom")]).errors
    asyncio.run(ws.ws_appliances_set(hass, a, save(a, name="Laundry")))
    assert a.results[-1]["ok"]
    stale = save(b, card="tile")
    asyncio.run(ws.ws_appliances_set(hass, b, stale))
    assert b.errors[-1][0] == "stale"
    assert _batch(ws, hass, mgr, [stale, hide("living")]).errors[0][0] == "stale"
    assert len(writes) == 2
    assert writes[-1]["rooms"]["living"]["appliances"][0]["name"] == "Laundry"


def test_missing_running_sensor_does_not_hide_an_appliance():
    ws, hass, mgr, writes = _setup()
    for item in ({"entity": ""}, {"name": "Washer"}, {"entity": "  "}):
        c = C()
        asyncio.run(ws.ws_appliances_set(hass, c, {"id": 1, "area_id": "living", "items": [item]}))
        assert c.errors and c.errors[0][0] == "invalid_appliance"
    assert not writes


def test_duplicate_running_sensor_rejects_whole_batch():
    ws, hass, mgr, writes = _setup()
    items = [{"entity": "sensor.washer", "name": name} for name in ("Washer", "Dryer")]
    c = _batch(ws, hass, mgr, [hide("bedroom"), {"type": "appliances/set", "area_id": "living", "items": items}])
    assert c.errors and c.errors[0][0] == "invalid_appliance"
    assert not writes


def test_ops_run_in_order_on_one_working_copy_and_write_once():
    ws, hass, mgr, writes = _setup()
    c = _batch(ws, hass, mgr, [hide("living"), hide("bedroom")])
    assert c.errors == [] and len(writes) == 1
    assert [r["type"] for r in c.results[-1]["results"]] == ["room_hide", "room_hide"]
    rooms = writes[0]["rooms"]
    assert rooms["living"]["include"] is False and rooms["bedroom"]["include"] is False
    assert c.results[-1]["undo"] == {"general": {"title": "T"}}   # one undo for the whole draft
    assert mgr._batch is None


def test_custom_appliance_and_owner_are_one_admin_save():
    ws, hass, mgr, writes = _setup()
    entity = "sensor.dryer"
    card = {"type": "tile", "entity": entity}
    ops = [{"type": "appliances/set", "area_id": "living", "items": [{"entity": entity, "card": "custom"}], "cards": {entity: card}},
           {"type": "card/set", "area_id": "living", "entity_id": entity, "owners": ["person.alex"]}]
    denied = _batch(ws, hass, mgr, ops, C(admin=False))
    assert denied.errors[0][0] == "unauthorized" and not writes
    failed = _batch(ws, hass, mgr, [ops[0], {**ops[1], "area_id": "nope"}])
    assert failed.errors and not writes
    c = _batch(ws, hass, mgr, ops)
    assert not c.errors and len(writes) == 1
    room = writes[0]["rooms"]["living"]
    assert room["appliance_cards"][entity] == card and room["card_owners"][entity] == ["person.alex"]
    assert c.results[0]["undo"] == {"general": {"title": "T"}}


def test_editor_undo_and_cancel_only_restore_own_uninterrupted_session():
    initial = {"general": {"admin_edit": False}}
    ws, hass, mgr, writes = _setup(initial)
    a, b = C(False), C(False)
    def send(c, command, **data):
        msg = {"id": 1, "type": "yadash/edit/" + command, **data}
        result = ws._replying(ws._op_handler(command))(hass, c, msg)
        if asyncio.iscoroutine(result): asyncio.run(result)
    start = ws._rev(mgr)
    send(a, "options/get", begin=True)
    send(a, "room_hide", area_id="living", hidden=True)
    first = ws._rev(mgr)
    send(b, "options/get", begin=True)
    send(a, "room_hide", area_id="bedroom", hidden=True)
    send(b, "revert", base_revision=ws._rev(mgr))
    assert b.errors[-1][0] == "stale" and len(writes) == 2
    send(a, "revert", base_revision=ws._rev(mgr))
    assert ws._rev(mgr) == first
    send(a, "revert", base_revision=first, since_revision=start)
    assert not a.errors and mgr.entry.options == initial
    send(a, "room_hide", area_id="living", hidden=True)
    send(b, "room_hide", area_id="bedroom", hidden=True)
    send(a, "revert", base_revision=ws._rev(mgr), since_revision=start)
    assert a.errors[-1][0] == "stale" and len(writes) == 6


def test_an_op_sees_the_earlier_ones_and_a_round_trip_writes_nothing():
    ws, hass, mgr, writes = _setup()
    c = _batch(ws, hass, mgr, [hide("living"), hide("living", False)])
    assert c.errors == [] and writes == []   # hidden, then shown again: the options are the same as before
    assert c.results[-1]["changed"] is False and "undo" not in c.results[-1]   # the editor then waits for no regeneration (it would wait 12 s)


def test_a_stale_base_revision_writes_nothing():
    ws, hass, mgr, writes = _setup()
    c = _batch(ws, hass, mgr, [hide("living")], base="0000")
    assert [e[0] for e in c.errors] == ["stale"] and writes == []


def test_an_unknown_or_non_layout_op_refuses_the_whole_batch():
    ws, hass, mgr, writes = _setup()
    for bad in ({"type": "yadash/edit/form/set"}, {"type": "nonsense"}, {}):
        c = _batch(ws, hass, mgr, [hide("living"), bad])
        assert [e[0] for e in c.errors] == ["invalid_op"], bad
    assert writes == []


def test_a_failing_op_rolls_everything_back():
    ws, hass, mgr, writes = _setup()
    c = _batch(ws, hass, mgr, [hide("living"), {"type": "yadash/edit/card/set", "area_id": "nope", "entity_id": "light.x", "shown": False}])
    assert c.errors and c.errors[0][0] == "invalid_op" and "Nothing was saved" in c.errors[0][1]
    assert writes == [] and mgr._batch is None
    assert ws._opts(mgr).get("rooms") is None   # the first op's change is gone too


def test_a_normal_user_cannot_put_free_cards_in_a_draft():
    ws, hass, mgr, writes = _setup({"general": {"admin_edit": False}})
    c = _batch(ws, hass, mgr, [{"type": "yadash/edit/room_cards/set", "area_id": "living", "cards": [{"type": "markdown", "content": "x"}]}], conn=C(admin=False))
    assert [e[0] for e in c.errors] == ["unauthorized"] and writes == []
