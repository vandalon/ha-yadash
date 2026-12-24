"""The move to a real Home Assistant dashboard (Home Assistant mocked): content is copied, a failure keeps the old way."""
import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace as NS

sys.path.insert(0, str(Path(__file__).parent))
import ha_stub  # noqa: E402

Y = ha_stub.load()
LV = object()


def _run(monkeypatch, fail=False):
    disk = {"lovelace.yadash_e": {"config": {"views": [1]}}}

    class Store:
        def __init__(self, hass, version, key): self.key = key
        async def async_load(self): return disk.get(self.key)
        async def async_save(self, d): disk[self.key] = d
        async def async_remove(self): disk.pop(self.key, None)

    class Dash:
        def __init__(self, hass, conf): self.config = conf
        async def async_save(self, cfg): disk[f"lovelace.{self.config['id']}"] = {"config": cfg}

    dashboards, panels = {}, {}

    class Col:
        items = {}
        def async_items(self): return list(self.items.values())
        async def async_create_item(self, d):
            if fail: raise ValueError("no")
            assert d["url_path"] not in panels
            i = {**d, "id": d["url_path"].replace("-", "_")}; self.items[i["id"]] = i; dashboards[d["url_path"]] = Dash(None, i); panels[d["url_path"]] = 1
            return i
        async def async_update_item(self, i, d): self.items[i].update(d)
        async def async_delete_item(self, i): self.items.pop(i)

    monkeypatch.setitem(sys.modules, "homeassistant.components.lovelace.const", NS(LOVELACE_DATA=LV))
    monkeypatch.setitem(sys.modules, "homeassistant.components.lovelace.dashboard", NS(LovelaceStorage=Dash))
    monkeypatch.setattr(Y, "Store", Store)
    monkeypatch.setattr(Y.native, "Store", Store)
    monkeypatch.setattr(Y.frontend, "async_register_built_in_panel", lambda h, n, **kw: panels.__setitem__(kw["frontend_url_path"], kw), raising=False)
    monkeypatch.setattr(Y.frontend, "async_remove_panel", lambda h, u, **kw: panels.pop(u, None), raising=False)
    col = Col(); col.items = {}
    entry = NS(entry_id="e", data={}, options={})
    ws = {"lovelace/dashboards/list": (NS(__self__=NS(storage_collection=col)), None)}
    update = lambda e, data: setattr(e, "data", data)
    hass = NS(data={LV: NS(dashboards=dashboards, resources=None), "frontend_panels": panels, "websocket_api": ws}, config_entries=NS(async_update_entry=update))
    mgr = Y.Manager.__new__(Y.Manager)
    mgr.hass, mgr.entry, mgr.url, mgr._panel, mgr.native_failed = hass, entry, None, None, False
    got = asyncio.run(mgr._async_register(Y.general_options({})))
    return disk, col, entry, got


def test_existing_dashboard_moves_over_with_its_content(monkeypatch):
    disk, col, entry, got = _run(monkeypatch)
    assert entry.data == {"legacy_dashboard_id": "yadash_e", "dashboard_id": "home_dashboard"} and got.config["id"] == "home_dashboard"
    assert disk["lovelace.home_dashboard"] == disk["lovelace.yadash_e"] == disk["yadash.backup_yadash_e"] == {"config": {"views": [1]}}


def test_a_failed_move_keeps_the_old_dashboard(monkeypatch):
    disk, col, entry, got = _run(monkeypatch, fail=True)
    assert entry.data == {} and col.items == {} and got.config["id"] == "yadash_e" and disk["lovelace.yadash_e"] == {"config": {"views": [1]}}


def test_default_uses_registered_address_when_requested_address_is_occupied(monkeypatch):
    monkeypatch.setitem(sys.modules, "homeassistant.components.lovelace.const", NS(ConfigNotFound=LookupError))
    names = []
    entry = NS(data={"make_default": True})
    mgr = Y.Manager.__new__(Y.Manager)
    mgr.entry = entry
    mgr.hass = NS(config_entries=NS(async_update_entry=lambda e, data: setattr(e, "data", data)))

    async def register(general):
        assert general["url_path"] == "home-dashboard"
        mgr.url = "home-dashboard-2"
        async def load(force): return {}
        async def save(config): assert config["views"]
        return NS(async_load=load, async_save=save)

    async def set_default(hass, address):
        names.append(address)

    async def job(fn, *args):
        return fn(*args)

    mgr.hass.async_add_executor_job = job
    mgr._async_register = register
    monkeypatch.setattr(Y.native, "async_set_default", set_default)
    asyncio.run(mgr._async_write({"profile": {"general": {"url_path": "home-dashboard"}}, "config": {"views": [{}]}}))
    assert names == ["home-dashboard-2"]
    assert entry.data == {}
