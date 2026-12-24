"""Edit-mode websocket commands (ws.py) on stubbed Home Assistant: read, write, reset, added cards."""
import asyncio
import copy
import importlib.util
import re
import sys
import types

import pytest

sys.modules["voluptuous_serialize"] = None   # not shipped with every Home Assistant: importing it must not be needed
import test_yadash_flow as flow   # noqa: E402  (stubs + loader)
from test_yadash import snap   # noqa: E402


def _load_ws():
    cf = flow._load()
    _id = lambda f: f
    wsapi = flow._mod("homeassistant.components.websocket_api", websocket_command=lambda schema: _id, require_admin=_id, async_response=_id,
                      async_register_command=lambda h, f: None)
    flow._mod("homeassistant.components", websocket_api=wsapi)
    flow._mod("homeassistant.helpers.config_validation", entity_id=str)
    sys.modules["homeassistant.helpers"].config_validation = sys.modules["homeassistant.helpers.config_validation"]
    flow._mod("homeassistant.helpers.area_registry", async_get=lambda h: types.SimpleNamespace(async_list_areas=lambda: []))
    spec = importlib.util.spec_from_file_location("hdflow.ws", flow.D / "ws.py"); m = importlib.util.module_from_spec(spec)
    sys.modules["hdflow.ws"] = m; spec.loader.exec_module(m)
    return m


class Conn:
    def __init__(self): self.results = []
    def send_result(self, i, r=None): self.results.append(r)


def test_ws_room_card_and_added_cards():
    ws = _load_ws()
    S = snap()
    sys.modules["hdflow"].build_snapshot = lambda h: copy.deepcopy(S)
    entry = types.SimpleNamespace(options={"general": {"title": "T"}})
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={"profile": {"general": {"managed": True}, "rooms": {"living": {"name": ""}}}})
    def update(e, options): e.options = options
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=update))
    c = Conn()
    ws.ws_info(hass, c, {"id": 1})
    assert c.results[-1]["rooms"]["room-living"]["area_id"] == "living" and c.results[-1]["url_path"] == "home-b"
    asyncio.run(ws.ws_room_get(hass, c, {"id": 2, "area_id": "living"}))
    got = c.results[-1]
    assert {f["name"] for f in got["room"]["schema"]} >= {"name", "devices"} and "entities" not in {f["name"] for f in got["room"]["schema"]} and {"headers", "graphs", "popup_columns"} == {f["name"] for f in got["layout"]["schema"]} and [o["key"] for o in got["order"]][0] == "header"
    assert "name" not in got["room"]["auto"] and "icon" not in got["room"]["auto"] and "temperature" in got["room"]["auto"] and "meta" in got["room"]   # Back to automatic only for auto-detected entities, never plain values   
    asyncio.run(ws.ws_room_set(hass, c, {"id": 3, "area_id": "living", "room": {**got["room"]["data"], "name": "Lounge"}, "reset": False}))
    assert entry.options["rooms"]["living"]["name"] == "Lounge" and entry.options["general"] == {"title": "T"}   # same keys as the options flow
    asyncio.run(ws.ws_card_set(hass, c, {"id": 4, "area_id": "living", "entity_id": "switch.living_plug", "shown": False}))
    assert entry.options["rooms"]["living"]["hidden"] == ["switch.living_plug"]
    asyncio.run(ws.ws_card_get(hass, c, {"id": 5, "area_id": "living", "entity_id": "switch.living_plug"}))
    assert c.results[-1]["shown"] is False and c.results[-1]["default_shown"] is True
    asyncio.run(ws.ws_room_cards_set(hass, c, {"id": 6, "area_id": "living", "cards": [{"type": "markdown", "content": "x"}]}))
    ex = entry.options["rooms"]["living"]["extra_cards"]   # a saved card gets a stable id, the edit mode finds it on the page by it
    assert [{k: v for k, v in c.items() if k != "view_layout"} for c in ex] == [{"type": "markdown", "content": "x"}] and len(ex[0]["view_layout"]["yadash_id"]) == 8
    asyncio.run(ws.ws_room_set(hass, c, {"id": 7, "area_id": "living", "reset": True}))
    assert entry.options["rooms"] == {"living": {"extra_cards": ex}}   # reset to defaults: own cards stay
    asyncio.run(ws.ws_room_set(hass, c, {"id": 71, "area_id": "living", "reset": True, "remove_cards": True}))
    assert "rooms" not in entry.options and c.results[-1]["undo"]["rooms"]["living"]["extra_cards"]   # nothing stored; the previous options come back for Undo
    with pytest.raises(Exception):
        asyncio.run(ws.ws_room_get(hass, c, {"id": 8, "area_id": "nope"}))
    # card order (drag and drop), Home column / players / floors forms, player dialog
    asyncio.run(ws.ws_card_set(hass, c, {"id": 9, "area_id": "living", "entity_id": "light.living_lamp", "place": {"entity": "light.living", "after": False}}))
    assert entry.options["rooms"]["living"]["order"][0] == "light.living_lamp"
    hass.config_entries.async_entries = lambda d: []
    asyncio.run(ws.ws_form_get(hass, c, {"id": 10, "form": "home"}))
    assert {"people", "weather", "outdoor_temperature", "climate_main"} <= {f["name"] for f in c.results[-1]["schema"]}
    asyncio.run(ws.ws_form_set(hass, c, {"id": 11, "form": "home", "data": {**c.results[-1]["data"], "person_popups": False}}))
    assert entry.options["home"] == {"person_popups": False}   # untouched defaults not stored
    asyncio.run(ws.ws_form_set(hass, c, {"id": 12, "form": "media", "data": {"players": ["media_player.living_speaker"]}}))
    assert entry.options["media"]["players"] == [{"entity": "media_player.living_speaker", "type": "music"}]
    asyncio.run(ws.ws_player_get(hass, c, {"id": 13, "entity_id": "media_player.living_speaker"}))
    assert "type" in {f["name"] for f in c.results[-1]["schema"]} and "main" not in c.results[-1]["data"]   # main player: a carousel setting
    asyncio.run(ws.ws_player_set(hass, c, {"id": 14, "entity_id": "media_player.living_speaker", "data": {**c.results[-1]["data"], "name": "Speaker"}, "remove": False}))
    assert entry.options["media"]["players"][0]["name"] == "Speaker" and "carousel" not in entry.options["media"]
    # carousels: Home and per room, only changes stored
    asyncio.run(ws.ws_carousel_get(hass, c, {"id": 30}))
    d = c.results[-1]
    assert d["data"]["players"] == ["media_player.living_speaker"] and d["data"]["main"] == "media_player.living_speaker" and d["data"]["behaviour"] == "playing"
    assert "enabled" not in d["data"] and d["players"][0]["entity"] == "media_player.living_speaker"
    assert d["auto"]["players"] == ["media_player.living_speaker"] and {k["value"] for k in d["known"]} >= {"media_player.living_speaker"} and all(k["value"].startswith("media_player.") for k in d["known"])   # the automatic list (Back to automatic) and the players that can be added
    asyncio.run(ws.ws_carousel_set(hass, c, {"id": 31, "data": d["data"]}))
    assert "carousel" not in entry.options["media"]   # untouched: nothing stored
    asyncio.run(ws.ws_carousel_set(hass, c, {"id": 32, "data": {**d["data"], "behaviour": "manual", "players": ["media_player.living_speaker", "media_player.kitchen_tv"]}}))
    assert entry.options["media"]["carousel"] == {"players": ["media_player.living_speaker", "media_player.kitchen_tv"], "behaviour": "manual"}
    assert [p["entity"] for p in entry.options["media"]["players"]] == ["media_player.living_speaker", "media_player.kitchen_tv"]   # added player gets settings
    asyncio.run(ws.ws_carousel_get(hass, c, {"id": 33, "area_id": "living"}))
    r = c.results[-1]
    assert r["name"] and r["data"]["enabled"] is True
    asyncio.run(ws.ws_carousel_set(hass, c, {"id": 34, "area_id": "living", "data": {**r["data"], "enabled": False}}))
    assert entry.options["rooms"]["living"]["carousel"] == {"enabled": False}
    asyncio.run(ws.ws_carousel_set(hass, c, {"id": 35, "area_id": "living", "data": {**r["data"], "enabled": True}}))
    assert "carousel" not in (entry.options.get("rooms") or {}).get("living", {})
    asyncio.run(ws.ws_carousel_set(hass, c, {"id": 36, "data": {**d["data"], "behaviour": "playing", "players": ["media_player.living_speaker"]}}))
    assert "carousel" not in entry.options["media"]
    entry.options["media"]["players"] = entry.options["media"]["players"][:1]
    asyncio.run(ws.ws_player_set(hass, c, {"id": 15, "entity_id": "media_player.living_speaker", "remove": True}))
    assert [p.get("hidden") for p in entry.options["media"]["players"]] == [True]   # removed = hidden: it keeps its settings and is not found again as new
    asyncio.run(ws.ws_form_get(hass, c, {"id": 17, "form": "floors", "floor": "First"}))
    assert {f["name"] for f in c.results[-1]["schema"]} == {"group_2_name", "group_2_icon", "group_2_floors", "group_2_extra", "group_2_rooms", "group_2_hidden", "group_2_owners"} and c.results[-1]["data"]["group_2_rooms"] == ["bedroom"]
    asyncio.run(ws.ws_form_set(hass, c, {"id": 18, "form": "floors", "floor": "First", "data": {**c.results[-1]["data"], "group_2_name": "Up", "group_2_rooms": []}}))
    assert entry.options["rooms"]["bedroom"] == {"include": False} and [g["name"] for g in entry.options["floors"]][:2] == ["Ground", "Up"]
    asyncio.run(ws.ws_form_get(hass, c, {"id": 19, "form": "floors"}))
    names = {f["name"] for f in c.results[-1]["schema"]}
    assert "reset" in names and {"group_1_position", "group_2_position"} <= names and "group_1_name" not in names   # the Rooms dialog: order of the groups, a spare group, reset; no per-group fields
    before = copy.deepcopy(entry.options.get("floors"))
    asyncio.run(ws.ws_form_set(hass, c, {"id": 191, "form": "floors", "data": {"group_1_position": 2, "group_2_position": 1}}))   # reorder groups: only the order changes
    assert [g["name"] for g in entry.options["floors"]][:2] == ["Up", "Ground"] and {g["name"]: g for g in entry.options["floors"]}["Ground"].get("floors") == {g["name"]: g for g in before}["Ground"].get("floors")
    asyncio.run(ws.ws_form_set(hass, c, {"id": 20, "form": "floors", "data": {"reset": True}}))
    assert "floors" not in entry.options


def test_home_sections_round_trip():
    """Each Home section: its own fields (same keys as the Home form) + Show on the dashboard; untouched = nothing stored;
    switching off / back on; Reset to defaults touches only that section; the full Home form lists every section."""
    ws = _load_ws()
    cf = sys.modules["hdflow.config_flow"]
    S = snap(); S["states"]["camera.door"] = {"state": "idle", "attributes": {}}
    sys.modules["hdflow"].build_snapshot = lambda h: copy.deepcopy(S)
    entry = types.SimpleNamespace(options={"home": {"alerts": {"enabled": False}, "weather": "weather.home"}})
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={"profile": {}})
    def update(e, options): e.options = options
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=update, async_entries=lambda d: []))
    c = Conn()
    for sec, (title, keys) in cf.HOME_SECTIONS.items():
        asyncio.run(ws.ws_home_section_get(hass, c, {"id": 1, "section": sec}))
        d = c.results[-1]; names = [f["name"] for f in d["schema"]]
        assert d["title"] == title and names[0] == "shown", sec
        before = copy.deepcopy(entry.options)
        asyncio.run(ws.ws_home_section_set(hass, c, {"id": 2, "section": sec, "data": d["data"]}))
        assert entry.options == before, sec   # submitted as shown: nothing changes (alerts stay off)
    asyncio.run(ws.ws_home_section_set(hass, c, {"id": 3, "section": "cameras", "data": {"shown": True, "snapshot_camera": "camera.door"}}))
    assert entry.options["home"]["snapshot_camera"] == "camera.door" and entry.options["home"]["alerts"] == {"enabled": False}
    asyncio.run(ws.ws_home_section_set(hass, c, {"id": 4, "section": "people", "data": {"shown": False}}))
    assert entry.options["home"]["hidden"] == ["people"]
    asyncio.run(ws.ws_home_section_get(hass, c, {"id": 5, "section": "people"}))
    assert c.results[-1]["data"]["shown"] is False and c.results[-1]["customised"] is True
    asyncio.run(ws.ws_form_get(hass, c, {"id": 6, "form": "home"}))
    assert {"key": "people", "title": "People", "shown": False, "kind": None} in c.results[-1]["sections"]
    asyncio.run(ws.ws_home_section_get(hass, c, {"id": 70, "section": "alerts"}))   # the dialog sends the form as shown (an empty field = cleared = none)
    asyncio.run(ws.ws_home_section_set(hass, c, {"id": 7, "section": "alerts", "data": {**c.results[-1]["data"], "shown": True}}))
    assert "alerts" not in entry.options["home"]   # back on = the default
    asyncio.run(ws.ws_home_section_set(hass, c, {"id": 8, "section": "cameras", "reset": True}))
    assert "snapshot_camera" not in entry.options["home"] and entry.options["home"]["hidden"] == ["people"]
    asyncio.run(ws.ws_home_section_set(hass, c, {"id": 9, "section": "people", "reset": True}))
    assert "hidden" not in entry.options["home"]
    # hidden sections are left out of the generated dashboard
    import test_yadash as T
    out = T.gen({"home": {"hidden": ["weather", "people"]}})
    j = __import__("json").dumps(out["config"])
    assert "custom:weather-icon" not in j and "#people" not in j


def test_talk_presets_round_trip():
    """Talk presets: the shared list and per talk field (Home, a player): show, own list, the list (text + label)."""
    ws = _load_ws()
    S = snap(); sys.modules["hdflow"].build_snapshot = lambda h: copy.deepcopy(S)
    shared = ["Dinner is ready", {"label": "Bed", "text": "Time for bed"}]
    entry = types.SimpleNamespace(options={"general": {"tts_presets": shared}, "media": {"players": [{"entity": "media_player.living_speaker", "type": "music"}]}})
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={"profile": {}})
    def update(e, options): e.options = options
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=update, async_entries=lambda d: []))
    c = Conn()
    asyncio.run(ws.ws_presets_get(hass, c, {"id": 1, "target": "shared"}))
    d = c.results[-1]
    assert d["data"]["presets"] == [{"text": "Dinner is ready", "label": "Dinner is ready"}, {"text": "Time for bed", "label": "Bed"}]
    assert d["schema"][0]["selector"]["ObjectSelector"]["multiple"] is True
    before = copy.deepcopy(entry.options)
    asyncio.run(ws.ws_presets_set(hass, c, {"id": 2, "target": "shared", "data": d["data"]}))
    assert entry.options == before   # unchanged list: stored as it was (text, or label + text)
    asyncio.run(ws.ws_presets_get(hass, c, {"id": 3, "target": "home"}))
    h = c.results[-1]
    assert h["data"]["shown"] is True and h["data"]["own"] is False and len(h["data"]["presets"]) == 2
    asyncio.run(ws.ws_presets_set(hass, c, {"id": 4, "target": "home", "data": {**h["data"], "own": True, "presets": [{"text": "Hi", "label": ""}]}}))
    assert entry.options["home"]["tts"]["presets"] == ["Hi"]
    asyncio.run(ws.ws_presets_set(hass, c, {"id": 5, "target": "media_player.living_speaker", "data": {"shown": False, "own": False, "presets": []}}))
    assert entry.options["media"]["players"][0]["tts_presets"] is False
    asyncio.run(ws.ws_presets_set(hass, c, {"id": 6, "target": "media_player.living_speaker", "data": {"shown": True, "own": False, "presets": []}}))
    assert "tts_presets" not in entry.options["media"]["players"][0]   # back to the shared list
    import test_yadash as T
    out = T.gen({**entry.options, "media": {"players": [{"entity": "media_player.living_speaker", "type": "music", "room": "living", "tts_presets": ["Own"]}]}})
    pills = [x for x in T._walk(T.popups(out)["#room-living"]) if x.get("type") == "custom:tts-pill"]
    assert pills and all(p["presets"] == ["Own"] for p in pills)


def test_home_popup_ws():
    ws = _load_ws()
    import test_yadash as T
    S = snap()
    for e in ("sensor.home_power", "sensor.price"): S["states"][e] = {"state": "1", "attributes": {}}
    sys.modules["hdflow"].build_snapshot = lambda h: copy.deepcopy(S)
    opts = {"home": {"power": {"home_power": "sensor.home_power", "price": "sensor.price"}, "popups": {"#power": {"hidden": ["custom:price-bars|sensor.price"]}}}}
    entry = types.SimpleNamespace(options=opts)
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={"profile": T.options.resolve(S, opts)})
    def update(e, options): e.options = options
    async def job(f, *a): return f(*a)
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=update, async_entries=lambda d: []), async_add_executor_job=job)
    c = Conn()
    asyncio.run(ws.ws_popup_get(hass, c, {"id": 1, "hash": "#power"}))
    d = c.results[-1]
    assert d["section"] == "power" and d["hidden"] == ["custom:price-bars|sensor.price"] and d["customised"]
    assert "custom:price-bars|sensor.price" in [x["key"] for x in d["cards"]]   # hidden cards are still listed (to show them again)
    asyncio.run(ws.ws_popup_set(hass, c, {"id": 2, "hash": "#power", "hidden": [], "added": [{"type": "markdown", "content": "x"}]}))
    pc = entry.options["home"]["popups"]["#power"]["cards"]
    assert list(entry.options["home"]["popups"]["#power"]) == ["cards"] and [{k: v for k, v in c.items() if k != "view_layout"} for c in pc] == [{"type": "markdown", "content": "x"}] and pc[0]["view_layout"]["yadash_id"]
    asyncio.run(ws.ws_popup_set(hass, c, {"id": 3, "hash": "#power", "reset": True}))
    assert "popups" not in entry.options["home"]


def test_room_tile_form():
    ws = _load_ws()
    S = snap(); sys.modules["hdflow"].build_snapshot = lambda h: copy.deepcopy(S)
    entry = types.SimpleNamespace(options={"rooms": {"living": {"pet": ["binary_sensor.living_motion"]}}})
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={"profile": {}})
    def update(e, options): e.options = options
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=update, async_entries=lambda d: []))
    c = Conn()
    asyncio.run(ws.ws_room_get(hass, c, {"id": 1, "area_id": "living"}))
    t = c.results[-1]["tile"]
    assert {"motion", "alert_exclude", "tile_doors", "tile_windows", "appliances", "tile_lights", "tile_players"} == {f["name"] for f in t["schema"]}
    assert "pet" not in {f["name"] for f in c.results[-1]["details"]["schema"]}   # one place per option
    assert t["data"]["tile_players"] == ["media_player.living_speaker"]   # the default (found in the room) is shown in the field, and not stored when left alone
    asyncio.run(ws.ws_room_get(hass, c, {"id": 9, "area_id": "bedroom"}))
    names = {f["name"] for f in c.results[-1]["room"]["schema"]}
    assert "show_hidden" not in names   # no separate field: the devices list holds the hidden-in-HA choices
    dev = next(f for f in c.results[-1]["room"]["schema"] if f["name"] == "devices")["selector"]["SelectSelector"]["options"]
    assert dev[-1]["label"].endswith(", hidden in HA") and all(not o["label"].endswith("hidden in HA") for o in dev[:-1])   # off by default, listed last
    asyncio.run(ws.ws_room_get(hass, c, {"id": 10, "area_id": "living"}))
    asyncio.run(ws.ws_room_set(hass, c, {"id": 2, "area_id": "living", "tile": t["data"]}))
    assert entry.options["rooms"]["living"] == {"pet": ["binary_sensor.living_motion"]}   # untouched: unchanged
    asyncio.run(ws.ws_room_set(hass, c, {"id": 3, "area_id": "living", "tile": {**t["data"], "appliances": [{"entity": "binary_sensor.x", "icon": "", "color": "#f00"}]}}))
    assert entry.options["rooms"]["living"]["appliances"] == [{"entity": "binary_sensor.x", "color": "#f00"}]


def test_serializer_matches_home_assistant_format():
    """ws.serialize gives what Home Assistant's own flow serialization gives (name, required, optional, description,
    default, selector) for every kind of field the edit forms use."""
    ws = _load_ws()
    cf = sys.modules["hdflow.config_flow"]
    import voluptuous as vol
    fields = {
        vol.Required("type", default="music"): cf.choice([("music", "Music")]),
        cf._opt("name", "Lounge"): cf.TEXT, cf._opt("icon", None): cf.ICON, vol.Optional("tv", default=False): cf.BOOL,
        cf._opt("room", "living"): cf.AREA, cf._opt("device", None): cf.DEVICE, vol.Optional("n", default=2): cf.num(1, 4),
        cf._opt("players", ["media_player.a"]): cf.ent("media_player", multiple=True, reorder=True),
    }
    out = {f["name"]: f for f in ws.serialize(fields)}
    assert out["type"] == {"name": "type", "required": True, "default": "music", "selector": {"SelectSelector": out["type"]["selector"]["SelectSelector"]}}
    assert out["name"] == {"name": "name", "required": False, "optional": True, "description": {"suggested_value": "Lounge"}, "selector": {"TextSelector": {}}}
    assert out["icon"] == {"name": "icon", "required": False, "optional": True, "selector": {"IconSelector": {}}}   # nothing suggested: no description
    assert out["tv"]["default"] is False and out["tv"]["optional"] is True and "BooleanSelector" in out["tv"]["selector"]
    assert out["n"]["default"] == 2 and out["players"]["selector"]["EntitySelector"]["reorder"] is True
    assert all(len(f["selector"]) == 1 for f in out.values())   # exactly one selector type per field, as ha-form expects


def test_back_to_automatic_is_only_for_auto_detected_fields():
    ws_mod = _load_ws()
    cf = sys.modules["hdflow.config_flow"]
    for plain in ("theme", "max_columns", "tile_columns", "autohide_header", "currency", "name", "icon", "title", "safety_classes", "popup_width", "headers"):
        assert plain not in cf.AUTO_BUTTON
    assert {"temperature", "motion", "tile_doors", "players", "light_group"} <= cf.AUTO_BUTTON


def test_room_talk_field():
    """A room's talk field: its own dialog (show, text, speakers) stored in the room; Reset drops them; the generator follows."""
    ws = _load_ws()
    import test_yadash as T
    S = snap(); sys.modules["hdflow"].build_snapshot = lambda h: copy.deepcopy(S)
    players = {"players": [{"entity": "media_player.living_speaker", "type": "music", "room": "living"}]}
    entry = types.SimpleNamespace(options={"media": players})
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={"profile": {}})
    def update(e, options): e.options = options
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=update, async_entries=lambda d: []))
    c = Conn()
    asyncio.run(ws.ws_talk_get(hass, c, {"id": 1, "area_id": "living"}))
    d = c.results[-1]
    assert d["data"]["show_tts"] is True and not d["customised"] and d["meta"]["tts_players"] == "the player above it"
    asyncio.run(ws.ws_talk_set(hass, c, {"id": 2, "area_id": "living", "data": {"show_tts": True, "tts_hint": " Hi there ", "tts_players": ["media_player.kitchen"]}, "reset": False}))
    assert entry.options["rooms"]["living"] == {"tts_hint": "Hi there", "tts_players": ["media_player.kitchen"]}   # only what differs; the default 'shown' not stored
    pill = lambda o: [x for x in T._walk(T.popups(T.gen(o))["#room-living"]) if x.get("type") == "custom:tts-pill"]
    p = pill(entry.options); assert p and p[0]["placeholder"] == "Hi there" and p[0]["players"] == ["media_player.kitchen"]
    asyncio.run(ws.ws_talk_set(hass, c, {"id": 3, "area_id": "living", "data": {"show_tts": False}, "reset": False}))
    assert entry.options["rooms"]["living"] == {"show_tts": False} and not pill(entry.options)
    assert pill({"media": players})   # shown by default
    asyncio.run(ws.ws_talk_set(hass, c, {"id": 4, "area_id": "living", "reset": True}))
    assert "rooms" not in entry.options


def test_room_media_players_from_its_dialog():
    """A room's Media players list (its carousel key) also works with one player, and with a player of another room."""
    import json
    import test_yadash as T
    pops = T.popups(T.gen({}))
    other = next(h for h in pops if h.startswith("#room-") and "media_player.living_speaker" not in json.dumps(pops[h]))
    rid = other[len("#room-"):]
    out = T.popups(T.gen({"rooms": {rid: {"carousel": {"players": ["media_player.living_speaker"]}}}}))
    assert "media_player.living_speaker" in json.dumps(out[other])


def test_edit_commands_not_admin_only():
    """The editor must work for a non-admin user (kiosk): no command needs require_admin."""
    src = (flow.D / "ws.py").read_text()
    blocks = re.findall(r'((?:^@.*\n(?:[ \t]+.*\n)*)+)async def (\w+)', src, re.M)
    admin = {n for b, n in blocks if "require_admin" in b}
    assert admin == set()
    assert len(blocks) > 30


def test_ws_entity_toggles():   # the per-entity switches of the entity panel: same room options as the room dialog
    ws = _load_ws()
    S = snap()
    sys.modules["hdflow"].build_snapshot = lambda h: copy.deepcopy(S)
    entry = types.SimpleNamespace(options={"general": {"title": "T"}})
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={"profile": {"general": {"managed": True}, "rooms": {"living": {"name": ""}}}})
    def update(e, options): e.options = options
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=update))
    c = Conn()
    get = lambda e: (asyncio.run(ws.ws_card_get(hass, c, {"id": 1, "area_id": "living", "entity_id": e})), c.results[-1])[1]
    t = {x["name"]: x for x in get("light.living_lamp")["toggles"]}
    assert set(t) == {"tile_lights", "featured"} and t["featured"]["on"] is False
    asyncio.run(ws.ws_card_set(hass, c, {"id": 2, "area_id": "living", "entity_id": "light.living_lamp", "data": {"featured": True}}))
    assert entry.options["rooms"]["living"]["featured_lights"] == ["light.living_lamp"] and c.results[-1]["undo"] == {"general": {"title": "T"}}
    assert {x["name"]: x["on"] for x in get("light.living_lamp")["toggles"]}["featured"] is True
    m = get("binary_sensor.living_motion")["toggles"]
    assert [x["name"] for x in m] == ["motion"] and m[0]["on"] is True   # found in the room = on
    asyncio.run(ws.ws_card_set(hass, c, {"id": 3, "area_id": "living", "entity_id": "binary_sensor.living_motion", "data": {"motion": False}}))
    assert entry.options["rooms"]["living"]["motion"] == []   # none on purpose (an empty list stays stored)
    assert get("binary_sensor.living_motion")["toggles"][0]["on"] is False
    assert [x["name"] for x in get("binary_sensor.living_door")["toggles"]] == ["tile_doors"] and get("switch.living_plug")["toggles"] == []


def test_only_admins_edit_by_default():
    ws = _load_ws()
    sys.modules["hdflow"].build_snapshot = lambda h: snap()
    entry = types.SimpleNamespace(options={})
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={"profile": {"general": {"managed": True}, "rooms": {}}})
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=lambda e, options: None))
    c = Conn(); c.errors = []; c.send_error = lambda i, code, m: c.errors.append(code); c.user = types.SimpleNamespace(is_admin=False)
    ws._replying(ws.ws_info)(hass, c, {"id": 1})
    assert c.results[-1]["can_edit"] is False   # the cog stays hidden
    ws._replying(ws.ws_room_hide)(hass, c, {"id": 2, "area_id": "living", "hidden": True})
    assert c.errors == ["unauthorized"] and "rooms" not in entry.options
    entry.options = {"general": {"admin_edit": False}}
    ws._replying(ws.ws_info)(hass, c, {"id": 3})
    assert c.results[-1]["can_edit"] is True


def test_settings_have_no_top_bar_picker():
    """The top bar of status chips is gone: no Top bar field in Settings, and a stale chips value in a save is ignored."""
    _load_ws()
    cf = sys.modules["hdflow.config_flow"]
    assert "chips" not in [k.schema for k in cf.settings_fields({}, "general", ())]
    o = cf.settings_apply({"home": {"assistant": {"enabled": True}}}, "general", {"chips": ["weather"]})
    assert o["home"]["assistant"]["enabled"] is True and "chips" not in o.get("general", {})


def test_combined_group_move_rejects_a_removed_group():
    from unittest.mock import Mock
    ws = _load_ws()
    mgr = types.SimpleNamespace(_batch={}, result={"home_units": {"items": ["group:Office", "media"]}})
    o = {"home": {"order": ["group:Office", "media"]}}
    c = Mock()
    assert ws._combined(o)
    assert not ws._comb_move(None, mgr, o, c, {"id": 1}, "group:Removed", "group:Office", False)
    c.send_error.assert_called_once()
    assert o["home"]["order"] == ["group:Office", "media"]


@pytest.mark.parametrize("cycle", [False, True])
def test_nested_light_groups_match_editor_and_count_each_light_once(cycle):
    import test_yadash as T
    ws = _load_ws()
    s = T.snap()
    for eid, members in [("light.living_first", ["light.living"]), ("light.living_second", ["light.living"])]:
        s["entities"].append(dict(s["entities"][0], entity_id=eid))
        s["states"][eid] = T.S("on", entity_id=members)
    ids = ["light.living_first", "light.living_second", "light.living"]
    if cycle:
        ids.append("light.living_all")
    s["states"]["light.living_all"]["attributes"]["entity_id"] = ids
    s["states"]["light.living_real"] = T.S("on", entity_id=["light.living", "light.living_lamp"])
    s["entities"].append(dict(s["entities"][0], entity_id="light.living_real"))
    hass = types.SimpleNamespace(states={e: types.SimpleNamespace(attributes=v["attributes"]) for e, v in s["states"].items()})
    assert ws._sliders(hass, types.SimpleNamespace(result={}), "living", {}, s)[0] == "light.living_real"
    assert T.gen({}, s)["picks"]["rooms"]["living"]["light_group"] == "light.living_real"


@pytest.mark.parametrize("kind,field", [("sliders", "slider_order"), ("openings", "openings_order"),
                                        ("devices", "devices_order"), ("appliances", "appliances_order")])
def test_second_room_move_keeps_first_before_regeneration(kind, field):
    ws = _load_ws()
    snapshot = snap()
    sys.modules["hdflow"].build_snapshot = lambda h: snapshot
    items = ["light.a", "light.b", "light.c", "light.d"]
    mgr = types.SimpleNamespace(entry=types.SimpleNamespace(options={}), _batch={"opts": {}},
                                result={"room_lists": {"living": {kind: items}}})
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}})
    for entity, ref in [(items[1], items[0]), (items[3], items[2])]:
        asyncio.run(ws.ws_list_place(hass, Conn(), dict(id=1, area_id="living", list=kind,
                                                      entity=entity, ref=ref, after=False)))
    assert mgr._batch["opts"]["rooms"]["living"][field] == ["light.b", "light.a", "light.d", "light.c"]


@pytest.mark.parametrize("master", ["light.living_all", ""])
def test_featured_light_already_in_room_has_one_slider(master):
    import test_yadash as T
    ws = _load_ws()
    s = snap()
    opts = {"light_group": master, "featured_lights": [master or "light.living", "light.living"]}
    expected = [master, "light.living"] if master else ["light.living", "light.living_lamp"]
    hass = types.SimpleNamespace(states={e: types.SimpleNamespace(attributes=v["attributes"]) for e, v in s["states"].items()})
    for order in ([], expected[::-1]):
        opts["slider_order"] = order
        result = T.gen({"rooms": {"living": opts}}, s)
        assert result["room_lists"]["living"]["sliders"] == (order or expected)
        assert ws._sliders(hass, types.SimpleNamespace(result={}), "living", opts, s) == (order or expected)
        cards = T._walk(T.popups(result)["#room-living"])
        assert [x.get("entity") for x in cards if x.get("type") == "custom:bubble-card"
                and x.get("entity") in expected] == (order or expected)
        if master:
            assert "#living-color" in T.popups(result)


@pytest.mark.parametrize("name,expected", [(None, "Switch.living_plug"), ("Living Plug", "Plug")])
def test_own_name_handles_missing_friendly_name(name, expected):
    import test_yadash as T
    s = snap()
    s["devices"][0]["name"] = "Living"
    entity = "switch.living_plug"
    s["states"][entity]["attributes"]["friendly_name"] = name
    room = {"extra_cards": [{"type": "tile", "entity": entity}], "own_names": [entity]}
    result = T.gen({"rooms": {"living": room}}, s)
    assert any(c.get("entity") == entity and c.get("name") == expected for c in T._walk(result["config"]))


def test_style_template_preserves_first_matching_state():
    from test_yadash import assets
    css = "{{ 'red' if is_state('sensor.x','on') else 'blue' if is_state('sensor.x','on') else 'green' }}"
    card = {"type": "tile", "card_mod": {"style": css}}
    assets.styles_pass(card)
    assert card["style_vars"]["tile-v1"]["map"] == {"on": "red", "*": "green"}
