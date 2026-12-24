"""The sidebar panel before Home Assistant has started (plain functions, Home Assistant mocked)."""
import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace as NS

sys.path.insert(0, str(Path(__file__).parent))
import ha_stub  # noqa: E402

Y = ha_stub.load()
LV = object()


class ConfigNotFound(Exception):
    pass


class FakeStorage:
    saved = None   # what the dashboard storage holds (shared: one store)

    def __init__(self, hass, conf): self.config = conf
    async def async_load(self, force):
        if FakeStorage.saved is None: raise ConfigNotFound
        return FakeStorage.saved
    async def async_save(self, cfg): FakeStorage.saved = cfg


async def _job(f, *a): return f(*a)


def _setup(monkeypatch, saved):
    FakeStorage.saved = saved
    monkeypatch.setitem(sys.modules, "homeassistant.components.lovelace.const", NS(LOVELACE_DATA=LV, ConfigNotFound=ConfigNotFound))
    monkeypatch.setitem(sys.modules, "homeassistant.components.lovelace.dashboard", NS(LovelaceStorage=FakeStorage))
    panels, hass = {}, None
    calls = []
    def register(h, name, **kw):
        calls.append(kw); panels[kw["frontend_url_path"]] = kw
    Y.frontend.async_register_built_in_panel = register
    hass = NS(data={LV: NS(dashboards={}), "frontend_panels": panels}, async_add_executor_job=_job, bus=NS(async_fire=lambda *a, **k: None))
    mgr = Y.Manager.__new__(Y.Manager)
    mgr.hass = hass; mgr.entry = NS(entry_id="e", data={}, options={}); mgr.url = None; mgr._panel = None; mgr.lock = asyncio.Lock()
    return mgr, hass, calls


def test_saved_dashboard_gets_its_panel_before_the_start(monkeypatch):
    mgr, hass, calls = _setup(monkeypatch, {"views": []})
    asyncio.run(mgr.async_register_saved())
    assert len(calls) == 1 and calls[0]["frontend_url_path"] == "home-dashboard"
    assert "home-dashboard" in hass.data[LV].dashboards
    # the generation after the start: same settings, so no second registration and the saved content stays
    async def regen():
        await mgr._async_write({"profile": {"general": Y.general_options({})}, "config": {"views": []}})
    asyncio.run(regen())
    assert len(calls) == 1 and FakeStorage.saved == {"views": []}


def test_first_install_has_no_panel_before_the_first_generation(monkeypatch):
    mgr, hass, calls = _setup(monkeypatch, None)
    asyncio.run(mgr.async_register_saved())
    assert calls == [] and hass.data[LV].dashboards == {}
    asyncio.run(mgr._async_write({"profile": {"general": Y.general_options({})}, "config": {"views": [1]}}))
    assert len(calls) == 1 and FakeStorage.saved == {"views": [1]}


def test_failed_dashboard_read_never_overwrites_saved_content(monkeypatch):
    import pytest
    saved = {'views': [{'title': 'Saved remote settings'}]}
    mgr, _, _ = _setup(monkeypatch, saved)
    asyncio.run(mgr.async_register_saved())
    async def broken(self, force):
        raise OSError('storage unavailable')
    monkeypatch.setattr(FakeStorage, 'async_load', broken)
    with pytest.raises(OSError, match='storage unavailable'):
        asyncio.run(mgr._async_write({'profile': {'general': Y.general_options({})}, 'config': {'views': []}}))
    assert FakeStorage.saved == saved
