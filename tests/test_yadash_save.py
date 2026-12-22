"""Edit saves commit options before reporting success."""
import sys
import types

import pytest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash_edit as E  # noqa: E402


def test_write_commits_before_reply_even_when_running_on_the_event_loop():
    ws = E._load_ws()
    entry = types.SimpleNamespace(options={"rooms": {}})
    writes = []
    def update(e, options): writes.append(options); e.options = options
    mgr = types.SimpleNamespace(entry=entry, result={}, url="x")
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=update))
    conn = _Admin(True)
    async def save(h, c, msg):
        ws._write_all(h, mgr, {"rooms": {"a": {"name": "A"}}})
        assert writes == [{"rooms": {"a": {"name": "A"}}}]
        c.send_result(msg["id"], {"ok": True})
    async def edit():
        hass.loop = asyncio.get_running_loop()
        await ws._replying(save)(hass, conn, {"id": 1})
    asyncio.run(edit())
    assert conn.results[0]["changed"] and conn.results[0]["revision"] == ws._rev(mgr)


def test_lazy_room_dialog_rebuilds_the_full_forms():   # room/get lazy + options: the same schemas and values as the full reply, the long lists later
    import asyncio, copy, json
    ws = E._load_ws()
    S = E.snap(); base = S["entities"][0]
    for i in range(120):
        e = f"sensor.x{i}"; S["states"][e] = {"state": "1", "attributes": {"friendly_name": f"X {i}"}}; S["entities"].append(dict(base, entity_id=e, device_id=None))
    def snap(h):   # as build_snapshot: the chip pickers list the entities of this snapshot
        s = copy.deepcopy(S); sys.modules["hdflow.config_flow"].CTX["snap"] = s; return s
    sys.modules["hdflow"].build_snapshot = snap
    import test_yadash as T
    entry = types.SimpleNamespace(options={"rooms": {"living": {"extra": ["sensor.x5"]}}})
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={"profile": T.options.resolve(S, entry.options)})
    async def job(f, *a): return f(*a)
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=lambda e, options: None, async_entries=lambda d: []), async_add_executor_job=job)
    c = E.Conn(); get = lambda **m: (asyncio.run(ws.ws_room_get(hass, c, {"id": 1, "area_id": "living", **m})), c.results[-1])[1]
    full, lazy = get(), get(lazy=True)
    assert "extra" in lazy["lazy"]["room"] and len(json.dumps(lazy)) < len(json.dumps(full))
    ex = [s for s in lazy["room"]["schema"] if s["name"] == "extra"][0]
    assert [o["value"] for o in next(iter(ex["selector"].values()))["options"]] == ["sensor.x5"]   # only the chosen value (its label) until the list comes
    for fm, names in lazy["lazy"].items():
        opt = get(options=fm)["options"]
        for s in lazy[fm]["schema"]:
            if s["name"] in names: next(iter(s["selector"].values()))["options"] = opt[s["name"]]
        assert lazy[fm] == full[fm]


def test_snapshot_cache_serves_the_old_one_while_a_new_one_is_made():
    import time
    ws = E._load_ws()
    built = []
    def build(h): built.append(1); return {"areas": [{"area_id": "a"}], "n": len(built)}
    sys.modules["hdflow"].build_snapshot = build
    started = []
    async def abuild(h): return {"areas": [{"area_id": "a"}], "n": 99}
    sys.modules["hdflow"].async_build_snapshot = abuild
    class H:
        loop = object()
        def async_create_task(self, coro): started.append(coro); coro.close()
    h = H()
    ws._SNAP_CACHE.clear(); ws._RENEWING.clear()
    first = ws._bs(h); assert first["n"] == 1 and ws._bs(h) is first and len(built) == 1   # built once, then cached
    ws._SNAP_CACHE[id(h)] = (0.0, first, h)   # a registry change (or the age) made it stale
    assert ws._bs(h) is first and len(started) == 1 and len(built) == 1   # still the old one now, a renewal runs in the background
    assert ws._bs(h) is first and len(started) == 1   # one renewal at a time
    ws._RENEWING.clear()


def test_revision_is_kept_for_stored_options_only():
    from types import MappingProxyType
    ws = E._load_ws()
    stored = MappingProxyType({"a": 1})
    mgr = types.SimpleNamespace(entry=types.SimpleNamespace(options=stored))
    r = ws._rev(mgr); assert mgr._revc[0] is stored and ws._rev(mgr) == r
    mgr.entry.options = MappingProxyType({"a": 2})
    assert ws._rev(mgr) != r


class _Admin:
    def __init__(self, admin): self.user = types.SimpleNamespace(is_admin=admin); self.errors = []; self.results = []
    def send_error(self, i, code, msg=""): self.errors.append(code)
    def send_result(self, i, r=None): self.results.append(r)


def _run(ws, h, hass, conn, msg):
    r = ws._replying(h)(hass, conn, {"id": 1, **msg})
    if asyncio.iscoroutine(r): asyncio.run(r)


import asyncio  # noqa: E402


def test_admin_only_commands_stay_admin_only_when_admin_edit_is_off():
    ws = E._load_ws()
    entry = types.SimpleNamespace(options={"general": {"admin_edit": False}})
    mgr = types.SimpleNamespace(entry=entry, result={}, url="x")
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=lambda e, options: None))
    seen = []
    def handler(h, c, m): seen.append(m["type"])
    for t, extra in (("restore", {"options": {}}), ("reset_all", {}), ("settings/set", {}), ("home_cards/set", {}), ("room_cards/set", {}), ("popup/set", {"added": [{"type": "x"}]})):
        u = _Admin(False); _run(ws, handler, hass, u, {"type": "yadash/edit/" + t, **extra})
        assert u.errors == ["unauthorized"], t
    u = _Admin(False); _run(ws, handler, hass, u, {"type": "yadash/edit/popup/set", "hidden": ["a"]})
    assert u.errors == [] and seen == ["yadash/edit/popup/set"]   # a layout change is still allowed (admin_edit off)
    u = _Admin(True); _run(ws, handler, hass, u, {"type": "yadash/edit/restore", "options": {}})
    assert u.errors == []


def test_room_patch_combines_disjoint_fields_and_flags_a_same_field_conflict(monkeypatch):
    ws = E._load_ws()
    entry = types.SimpleNamespace(options={"rooms": {"living": {"temperature": "sensor.old_t", "humidity": "sensor.old_h"}}})
    mgr = types.SimpleNamespace(entry=entry)
    hass = types.SimpleNamespace(config_entries=types.SimpleNamespace(async_update_entry=lambda e, options: setattr(e, "options", options)))
    monkeypatch.setattr(ws, "_mgr", lambda h: mgr)
    monkeypatch.setattr(ws, "_snap", lambda h, r: E.snap())
    def save(values, base):
        conn = _Admin(True)
        asyncio.run(ws.ws_room_set(hass, conn, {"id": 1, "area_id": "living", "room": values, "room_base": {"room": base}}))
        return conn
    assert save({"temperature": "sensor.new_t"}, {"temperature": "sensor.old_t"}).results
    assert save({"humidity": "sensor.new_h"}, {"humidity": "sensor.old_h"}).results
    assert save({"temperature": "sensor.other_t", "humidity": None},
                {"temperature": "sensor.old_t", "humidity": "sensor.new_h"}).errors == ["stale"]
    assert entry.options["rooms"]["living"] == {"temperature": "sensor.new_t", "humidity": "sensor.new_h"}


def test_a_removed_entry_is_not_written():
    import pytest
    ws = E._load_ws()
    entry = types.SimpleNamespace(entry_id="e", options={})
    writes = []
    hass = types.SimpleNamespace(config_entries=types.SimpleNamespace(async_update_entry=lambda e, options: writes.append(1), async_get_entry=lambda i: None))
    mgr = types.SimpleNamespace(entry=entry)
    with pytest.raises(ws.vol.Invalid, match="Nothing was saved"):
        ws._put(hass, mgr, {"a": 1})
    assert writes == []


def test_reset_preview_counts_appliance_cards(monkeypatch):
    ws = E._load_ws()
    room = {"appliance_cards": {"sensor.washer": {"type": "tile"}}}
    mgr = types.SimpleNamespace(entry=types.SimpleNamespace(options={"rooms": {"a": room}}))
    monkeypatch.setattr(ws, "_mgr", lambda hass: mgr)
    conn = _Admin(True)
    asyncio.run(ws.ws_reset_all(None, conn, {"id": 1, "preview": True}))
    assert conn.results[0]["cards"] == 1


def test_remote_save_changes_only_the_matching_card(monkeypatch):
    import sys

    ws = E._load_ws()
    remote = {"type": "custom:webos-touchpad", "entity": "media_player.tv", "yadash_remote_id": "first"}
    peer = {**remote, "yadash_remote_id": "peer", "pointer_speed": 5}
    saved = {"title": "Changed in another editor", "cards": [remote, peer]}
    async def load(_):
        return saved
    async def save(config):
        saved.update(config)
    dash = types.SimpleNamespace(async_load=load, async_save=save)
    mgr = types.SimpleNamespace(url="home-dashboard", lock=asyncio.Lock())
    monkeypatch.setattr(ws, "_mgr", lambda hass: mgr)
    monkeypatch.setitem(sys.modules, "homeassistant.components.lovelace.const", types.SimpleNamespace(LOVELACE_DATA="lovelace"))
    hass = types.SimpleNamespace(data={"lovelace": types.SimpleNamespace(dashboards={mgr.url: dash})})
    command = {"id": 1, "url_path": mgr.url, "remote_id": "first", "before": dict(remote), "card": {"pointer_speed": 2}}
    conn = _Admin(True)
    asyncio.run(ws.ws_remote_set(hass, conn, command))
    assert saved["title"] == "Changed in another editor"
    assert saved["cards"] == [{**remote, "pointer_speed": 2}, peer]
    assert conn.results[0]["card"] == saved["cards"][0]
    asyncio.run(ws.ws_remote_set(hass, conn, command))
    assert conn.errors == ["stale"]


def test_hiding_two_openings_keeps_both_and_preserves_alert_settings(monkeypatch):
    ws = E._load_ws()
    states = {"binary_sensor.front": {}, "binary_sensor.back": {}}
    entry = types.SimpleNamespace(options={"home": {"alerts": {
        "openings_hidden": ["binary_sensor.printer"], "openings_show_closed": True,
    }}})
    mgr = types.SimpleNamespace(entry=entry)
    monkeypatch.setattr(ws, "_mgr", lambda h: mgr)
    monkeypatch.setattr(ws, "_bs", lambda h: {"states": states})
    monkeypatch.setattr(ws, "_seed_picks", lambda h, snap: None)
    hass = types.SimpleNamespace(config_entries=types.SimpleNamespace(
        async_update_entry=lambda e, options: setattr(e, "options", options),
    ))
    conn = _Admin(True)

    async def hide():
        await asyncio.gather(*(ws.ws_opening_hide(hass, conn, {"id": 1, "entity_id": e}) for e in states))
        await ws.ws_opening_hide(hass, conn, {"id": 2, "entity_id": "binary_sensor.front"})

    asyncio.run(hide())
    assert conn.errors == []
    assert entry.options["home"]["alerts"] == {
        "openings_hidden": ["binary_sensor.printer", "binary_sensor.front", "binary_sensor.back"],
        "openings_show_closed": True,
    }


def test_color_undo_does_not_overwrite_a_newer_color_change():
    import ha_stub

    options = ha_stub.load("custom_components.yadash.engine.options")
    before = options.GENERAL["color_presets"]
    set_color_presets = options.set_color_presets
    opts, first = set_color_presets({}, "save", index=0, rgb=[24, 31, 69])
    restored, colors = set_color_presets(opts, "undo", presets=before, expected=first)
    assert colors == before
    added, second = set_color_presets(restored, "add", rgb=[15, 20, 33])
    assert set_color_presets(added, "undo", presets=before, expected=second)[1] == before

    newer, third = set_color_presets(opts, "save", index=1, rgb=[49, 71, 55])
    with pytest.raises(ValueError, match="changed on another device"):
        set_color_presets(newer, "undo", presets=before, expected=first)
    assert newer["general"]["color_presets"] == third
