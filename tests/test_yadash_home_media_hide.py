"""The x on the main screen media carousel: hides the carousel on the main screen only (Home section "media"), the players stay in the
room pop-ups; the hidden carousel is listed in Settings > Hidden items, and its Show brings it back."""
import asyncio
import json
import sys
import types

sys.modules["voluptuous_serialize"] = None
import test_yadash as T   # noqa: E402
import test_yadash_edit as E   # noqa: E402
from test_yadash_carousel_hide import _o, SP   # noqa: E402


def _home_has_carousel(o):   # the main screen's player cards (the carousel, or its single player as conditional stacks), pop-ups and the talk field left out
    return any(SP in json.dumps(c) for s in T.cards(T.gen(o, T.snap())) for c in s.get("cards", []) if c.get("type") not in ("custom:popup-card", "custom:tts-pill"))


def test_hide_and_restore_the_main_carousel():
    ws = E._load_ws(); cf = E.flow._load(); S = T.snap()
    sys.modules["hdflow"].build_snapshot = lambda h: S
    o = _o(); o["media"]["main_player"] = SP
    assert _home_has_carousel(o)
    entry = types.SimpleNamespace(options=o)
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={"profile": {"general": {"managed": True}}})
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=lambda e, options: setattr(e, "options", options)))
    c = E.Conn()
    asyncio.run(ws.ws_home_section_set(hass, c, {"id": 1, "section": "media", "data": {"shown": False}}))   # what the x sends
    assert entry.options["home"]["hidden"] == ["media"]
    assert not _home_has_carousel(entry.options)   # gone from the main screen
    assert any(SP in json.dumps(c) for s in T.cards(T.gen(entry.options, T.snap())) for c in s.get("cards", []) if c.get("hash") == "#room-living")   # the player stays in its room pop-up
    asyncio.run(ws.ws_hidden_get(hass, c, {"id": 2}))
    it = [i for i in c.results[-1]["items"] if i["kind"] == "section"]
    assert it == [{"kind": "section", "name": "Media players", "call": {"type": "yadash/edit/home_section/show", "section": "media"}}]
    asyncio.run(ws.ws_home_section_show(hass, c, {"id": 3, **it[0]["call"]}))   # Show in Hidden items
    assert "media" not in (entry.options.get("home") or {}).get("hidden", [])
    assert _home_has_carousel(entry.options)
    asyncio.run(ws.ws_hidden_get(hass, c, {"id": 4}))
    assert not [i for i in c.results[-1]["items"] if i["kind"] == "section"]
    assert "media" in cf.HOME_SECTIONS and cf.section_shown({"hidden": ["media"]}, "media") is False
