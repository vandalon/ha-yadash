"""Edit saves: the reply goes first, the next read sees the new options at once, and back-to-back edits are stored once (one regeneration)."""
import sys
import types
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash_edit as E  # noqa: E402


class Loop:
    def __init__(self): self.q = []
    def call_soon(self, f, *a): self.q.append((f, a))
    def call_later(self, d, f, *a): self.q.append((f, a))
    def run(self):
        while self.q:
            f, a = self.q.pop(0); f(*a)


def test_write_is_deferred_coalesced_and_read_back():
    ws = E._load_ws()
    entry = types.SimpleNamespace(options={"rooms": {}})
    writes = []
    def update(e, options): writes.append(options); e.options = options
    loop = Loop()
    hass = types.SimpleNamespace(loop=loop, config_entries=types.SimpleNamespace(async_update_entry=update))
    mgr = types.SimpleNamespace(entry=entry)
    ws._write_all(hass, mgr, {"rooms": {"a": {"name": "A"}}})
    assert writes == [] and ws._opts(mgr)["rooms"]["a"]["name"] == "A"   # not stored yet, but the next edit call sees it
    ws._write_all(hass, mgr, dict(ws._opts(mgr), general={"title": "T"}))
    loop.run()
    assert len(writes) == 1 and writes[0]["rooms"]["a"]["name"] == "A" and writes[0]["general"]["title"] == "T"   # both edits, one entry update
    assert ws._raw(mgr) is entry.options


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
    mgr._pending_opts = {"a": 2}
    assert ws._rev(mgr) != r   # a write not yet stored counts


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


def test_flush_does_not_overwrite_a_save_made_elsewhere():
    ws = E._load_ws()
    from types import MappingProxyType
    entry = types.SimpleNamespace(entry_id="e", options=MappingProxyType({"a": 1}))
    writes = []
    def update(e, options): writes.append(options); e.options = MappingProxyType(options)
    hass = types.SimpleNamespace(config_entries=types.SimpleNamespace(async_update_entry=update, async_get_entry=lambda i: entry))
    mgr = types.SimpleNamespace(entry=entry)
    ws._put(hass, mgr, {"a": 2})   # no loop: written at once
    assert writes == [{"a": 2}]
    ws._put(hass, mgr, {"a": 3}); mgr._pending_opts = {"a": 4}; mgr._pending_base = MappingProxyType({"a": 0})   # the options form saved in between
    ws._flush(hass, mgr)
    assert writes == [{"a": 2}, {"a": 3}]   # the stale edit {a: 4} is not written


def test_a_removed_entry_is_not_written():
    ws = E._load_ws()
    entry = types.SimpleNamespace(entry_id="e", options={})
    writes = []
    hass = types.SimpleNamespace(config_entries=types.SimpleNamespace(async_update_entry=lambda e, options: writes.append(1), async_get_entry=lambda i: None))
    mgr = types.SimpleNamespace(entry=entry, _pending_opts={"a": 1})
    ws._flush(hass, mgr); assert writes == []
