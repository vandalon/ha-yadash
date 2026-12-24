"""Card setup and browser resource caching with isolated Home Assistant callbacks."""
import asyncio
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock, MagicMock

import pytest

import ha_stub

ROOT = Path(__file__).parents[1] / "custom_components/yadash"
CARDS = sorted(p.parent.name for p in (ROOT / "cards").glob("*/frontend_serve.py"))


async def execute(fn, *args):
    return fn(*args)


@pytest.mark.parametrize("card", ["", *CARDS])
def test_versioned_resource_rechecks_changes_and_lazy_files(card, tmp_path, monkeypatch):
    pkg = "custom_components.yadash" + (".cards." + card if card else "")
    mod = ha_stub.load(pkg + ".frontend_serve", websocket_handlers=True)
    views, extra = [], []
    hass = NS(http=NS(register_view=views.append), async_add_executor_job=execute)
    monkeypatch.setattr(mod, "add_extra_js_url", lambda h, url: extra.append(url))
    script = tmp_path / "card.js"
    script.write_text("first")

    async def run():
        await mod.async_serve(hass, [("/card.js", script), ("/lazy.js", tmp_path / "lazy.js")], {"lazy.js"})
        assert len(views) == 2 and len(extra) == 1
        request = NS(query={"v": extra[0].split("?v=")[1]})
        assert "immutable" in (await views[0].get(request)).headers["Cache-Control"]
        script.write_text("replacement")
        assert (await views[0].get(request)).headers["Cache-Control"] == "no-cache"
        assert (await views[0].get(None)).headers["Cache-Control"] == "no-cache"
    asyncio.run(run())


@pytest.mark.parametrize("card", CARDS)
def test_standalone_card_reload_registers_script_once(card, monkeypatch):
    mod = ha_stub.load("custom_components.yadash.cards." + card, websocket_handlers=True)
    hass = MagicMock(data={}, async_add_executor_job=execute)
    entry = MagicMock(options={}, data={})
    serve = AsyncMock()
    if card == "tts_pill":
        monkeypatch.setattr(mod, "async_setup_intercom", MagicMock())
    monkeypatch.setattr(mod, "async_serve", serve)
    for name in ("async_setup_server", "async_setup_backend"):
        if hasattr(mod, name):
            monkeypatch.setattr(mod, name, AsyncMock())

    async def run():
        assert await mod.async_setup(hass, {})
        assert await mod.async_setup_entry(hass, entry)
        assert await mod.async_unload_entry(hass, entry)
        assert await mod.async_setup_entry(hass, entry)
        if card in ("webos_pointer", "apple_tv_remote"):
            mod.async_setup_backend.assert_awaited_once()
        else:
            serve.assert_awaited_once()
            assert serve.call_args.args[1]
    asyncio.run(run())
