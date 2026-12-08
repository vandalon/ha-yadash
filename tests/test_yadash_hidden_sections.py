"""Every main screen section or tile hidden with its x (Alerts, Energy, Weather...) is listed in Settings > Hidden items; its Show brings it
back and keeps the section's other settings (the Alerts x stores alerts.enabled false, which the top bar's Alerts picker never undid)."""
import asyncio
import copy
import sys
import types

sys.modules["voluptuous_serialize"] = None
import test_yadash as T   # noqa: E402
import test_yadash_edit as E   # noqa: E402


def _hass(o):
    S = T.snap(); sys.modules["hdflow"].build_snapshot = lambda h: S
    entry = types.SimpleNamespace(options=o)
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={"profile": {"general": {"managed": True}}})
    return entry, types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=lambda e, options: setattr(e, "options", options)))


def _sections(ws, hass, c):
    asyncio.run(ws.ws_hidden_get(hass, c, {"id": 9}))
    return [i for i in c.results[-1]["items"] if i["kind"] == "section"]


def test_hide_and_show_alerts_energy_weather():
    ws = E._load_ws(); cf = E.flow._load()
    o = {"home": {"alerts": {"battery_threshold": 30}}}
    entry, hass = _hass(o); c = E.Conn()
    assert _sections(ws, hass, c) == []
    for sec in ("alerts", "power", "weather"):   # the x: home_section/set with the dialog's own data and shown false (as hideCard sends it)
        asyncio.run(ws.ws_home_section_get(hass, c, {"id": 1, "section": sec}))
        asyncio.run(ws.ws_home_section_set(hass, c, {"id": 2, "section": sec, "data": {**c.results[-1]["data"], "shown": False}}))
    h = entry.options["home"]
    assert h["alerts"]["enabled"] is False and set(h["hidden"]) == {"power", "weather"}
    listed = _sections(ws, hass, c)
    assert [i["name"] for i in listed] == ["Weather", "Alerts", "Energy"]
    assert all(i["call"] == {"type": "yadash/edit/home_section/show", "section": i["call"]["section"]} for i in listed)
    for i in listed:
        asyncio.run(ws.ws_home_section_show(hass, c, {"id": 3, **i["call"]}))
        assert c.results[-1]["ok"] and "undo" in c.results[-1]
    h = entry.options.get("home") or {}
    assert "hidden" not in h and "enabled" not in h.get("alerts", {}) and h["alerts"]["battery_threshold"] == 30   # back, the alert settings kept
    assert _sections(ws, hass, c) == []
    for sec in ("alerts", "power", "weather"): assert cf.section_shown(h, sec), sec


def test_doors_and_talk_listed_assist_not():
    cf = E.flow._load()
    h = {"alerts": {"doors_tile": False}, "hidden": ["talk"], "assistant": {"enabled": False}}
    assert cf.hidden_home_sections(h) == ["doors", "talk"]   # the voice assistant is off by default: not a hidden item
    h2 = cf.home_section_show(cf.home_section_show(copy.deepcopy(h), "doors"), "talk")
    assert h2 == {"assistant": {"enabled": False}}
