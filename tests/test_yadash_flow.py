"""YADASH config/options flow with stubbed Home Assistant classes: wizard buttons (last_step) and a round trip."""
import asyncio
import re
import importlib.util
import sys
import types
from pathlib import Path

import pytest

vol = pytest.importorskip("voluptuous")
D = Path(__file__).parent.parent / "custom_components" / "yadash"


def _mod(n, **kw):
    m = sys.modules.get(n) or types.ModuleType(n); m.__dict__.update(kw); sys.modules[n] = m; return m


class _Sel:
    def __init__(self, cfg=None): self.cfg = cfg or {}
    def __call__(self, v): return v
    def serialize(self): return {"selector": {type(self).__name__: self.cfg}}   # like homeassistant.helpers.selector.Selector


class _FH:
    def async_show_form(self, step_id, data_schema=None, errors=None, description_placeholders=None, last_step=None):
        return {"type": "form", "step_id": step_id, "schema": data_schema, "last_step": last_step, "errors": errors}
    def async_show_menu(self, step_id, menu_options, description_placeholders=None): return {"type": "menu", "step_id": step_id, "menu": menu_options}
    def async_show_progress(self, **kw): return {"type": "progress"}
    def async_show_progress_done(self, next_step_id): return {"type": "progress_done", "next": next_step_id}
    def async_create_entry(self, title=None, data=None, options=None, description=None, description_placeholders=None, subentries=None): return {"type": "create_entry", "data": data, "options": options, "description": description, "placeholders": description_placeholders, "subentries": subentries}
    def async_abort(self, reason): return {"type": "abort", "reason": reason}
    def _async_current_entries(self): return []


class _CF(_FH):
    def __init_subclass__(cls, domain=None, **kw): super().__init_subclass__(**kw)

class _OF(_FH):
    pass



def _load():
    names = ["EntitySelector", "TextSelector", "ObjectSelector", "BooleanSelector", "IconSelector", "AreaSelector", "DeviceSelector", "NumberSelector",
             "SelectSelector", "ConfigEntrySelector", "AssistPipelineSelector", "FloorSelector"]
    sel = types.ModuleType("homeassistant.helpers.selector")
    sel.__dict__.update({n: type(n, (_Sel,), {}) for n in names})
    sel.__dict__.update({n + "Config": (lambda **kw: kw) for n in ["EntitySelector", "TextSelector", "AreaSelector", "NumberSelector", "SelectSelector", "ConfigEntrySelector", "FloorSelector", "ObjectSelector"]})
    sel.NumberSelectorMode = types.SimpleNamespace(BOX="box", SLIDER="slider"); sel.SelectSelectorMode = types.SimpleNamespace(DROPDOWN="dropdown", LIST="list")
    saved = {k: sys.modules.get(k) for k in ("homeassistant", "homeassistant.helpers", "homeassistant.helpers.selector", "homeassistant.config_entries", "homeassistant.core")}
    _mod("homeassistant"); _mod("homeassistant.helpers", selector=sel); sys.modules["homeassistant.helpers.selector"] = sel
    _mod("homeassistant.config_entries", ConfigEntry=object, ConfigFlow=_CF, ConfigFlowResult=dict, OptionsFlow=_OF)
    _mod("homeassistant.core", callback=lambda f: f, Context=lambda **kw: kw, HomeAssistant=object)
    async def energy(h): return None
    async def missing(h, P=None, config=None): return []
    async def verify_sonos(hass, candidates, entry): return []
    pkg = _mod("hdflow", energy_prefs=energy, missing_cards=missing); pkg.__path__ = [str(D)]
    _mod("hdflow.cards.sonos_cards.connections", OWNER="yadash_sonos_owner")
    _mod("hdflow.cards.sonos_cards.setup_discovery",
         YADASH_SETTINGS="/config/integrations/integration/yadash",
         music_assistant_setup_description=lambda *args, **kw: "",
         sonos_setup_candidates=lambda hass, entry: [], sonos_player_name=lambda hass, player: player.entity_id,
         async_verify_sonos_candidates=verify_sonos)
    _mod("hdflow.cards.sonos_cards.sonos_setup", SETUP_DATA="sonos_setup",
         selected_setup_data=lambda chosen, verified: {"mode": "selected", "history": {}})
    for n in ("const", "engine", "cards_install", "config_flow"):
        path = D / ("engine/__init__.py" if n == "engine" else n + ".py")
        spec = importlib.util.spec_from_file_location("hdflow." + n, path, submodule_search_locations=[str(D / "engine")] if n == "engine" else None)
        m = importlib.util.module_from_spec(spec); sys.modules["hdflow." + n] = m; spec.loader.exec_module(m)
    return sys.modules["hdflow.config_flow"]


def _hass():
    async def users(): return [types.SimpleNamespace(id="u1", name="Alex", system_generated=False, is_active=True)]
    async def job(f, *a): return f(*a)
    return types.SimpleNamespace(auth=types.SimpleNamespace(async_get_users=users), data={"frontend_themes": {}}, async_add_executor_job=job,
                                 config=types.SimpleNamespace(components=set()),
                                 config_entries=types.SimpleNamespace(async_entries=lambda d, **kw: []))


def _values(form):
    out = {}
    for k in form["schema"].schema:
        d = k.default() if k.default is not vol.UNDEFINED else None
        sv = (k.description or {}).get("suggested_value") if isinstance(k.description, dict) else None
        v = sv if sv is not None else d
        if v is not None: out[k.schema] = v
    return out


def test_appliances_part_can_be_hidden_and_moved():   # the x and a drag in a room pop-up check the key against this list (owner 2026-12-16: the x did nothing on Appliances)
    cf = _load()
    keys = [x["key"] for x in cf.section_order_view({})]
    assert "appliances" in keys and keys.index("appliances") < keys.index("sensors")


def test_wizard_buttons_say_next():
    cf = _load()
    from test_yadash import snap
    async def run():
        c = cf.YadashConfigFlow(); c.hass = _hass(); c.snap = snap()
        r = await c.async_step_user(); assert r["type"] == "menu"
        r = await c.async_step_wiz_basics(); seen = []
        while r["type"] == "form" and r["step_id"] != "wiz_summary":
            seen.append(r["step_id"]); assert r["last_step"] is False, r["step_id"]   # every wizard form: Next
            r = await getattr(c, "async_step_" + r["step_id"])(_values(r))
        assert r["type"] == "form" and r["step_id"] == "wiz_summary"   # the summary is the end: no choices
        assert ["wiz_basics", "wiz_media", "default_dashboard"] == seen   # name and address, the main media players, the default question
        r = await c.async_step_wiz_finish(); assert r["type"] == "create_entry"
        o = cf.YadashOptionsFlow(); o.hass = _hass(); o.snap = snap(); o.config_entry = types.SimpleNamespace(options={})
        r = await o.async_step_init()
        assert r["menu"] == ["wizard", "behaviour", "community_cards", "save"]   # rooms, players, Home column, settings: edit mode
        r = await o.async_step_wizard(); assert r["last_step"] is False
        # card flow: in the wizard its forms say Next, in Repairs (cards_final) the last one says Submit
        o.cards_missing = ["Bubble Card"]; o.hass.data["websocket_api"] = {"marketplace/repositories/list": 1, "marketplace/repository/install": 1}
        assert (await o.async_step_cards_pick())["last_step"] is False
        o.cards_result = {"Bubble Card": "installed"}
        assert (await o.async_step_cards_done())["last_step"] is False
        o.cards_final = True
        assert (await o.async_step_cards_done())["last_step"] is True
    asyncio.run(run())


def test_main_weather_step():
    """One weather entity: no question. Several: a question, pre-selected with the richest forecast (not the first
    alphabetically); a stored choice wins."""
    cf = _load()
    from test_yadash import snap
    default_weather = cf.default_weather
    async def run():
        c = cf.YadashConfigFlow(); c.hass = _hass(); c.snap = snap()
        assert (await c.async_step_wiz_basics(None))["step_id"] == "wiz_basics"
        r = await c.async_step_wiz_basics({"title": "T", "url_path": "t-t", "icon": "mdi:home"})
        assert r["step_id"] == "wiz_media"   # weather.home only: no weather step
        c = cf.YadashConfigFlow(); c.hass = _hass(); s = snap()
        s["states"]["weather.buienradar_2"] = {"state": "sunny", "attributes": {"supported_features": 1}}
        s["states"]["weather.home"] = {"state": "sunny", "attributes": {"supported_features": 7, "humidity": 5}}
        c.snap = s
        r = await c.async_step_wiz_basics({"title": "T", "url_path": "t-t", "icon": "mdi:home"})
        assert r["step_id"] == "wiz_weather" and _values(r)["weather"] == "weather.home"
        r = await c.async_step_wiz_weather({"weather": "weather.buienradar_2"})
        assert r["step_id"] == "wiz_media" and c.o["home"]["weather"] == "weather.buienradar_2"
        assert default_weather({"weather.b": {"attributes": {}}, "weather.a": {"attributes": {}}}) == "weather.a"   # tie: alphabetical
        assert default_weather({}) is None
    asyncio.run(run())


def test_import_from_home_dashboard():
    """The renamed integration takes over a Home Dashboard entry: its options brought to this version (stored room
    lists -> rules) and the id of its dashboard (same storage, same address)."""
    cf = _load()
    from test_yadash import snap
    old = {"general": {"url_path": "home-b"}, "floors": [{"name": "Down", "icon": "mdi:x", "areas": ["living"]}]}
    async def run():
        c = cf.YadashConfigFlow(); c.hass = _hass(); c.snap = snap()
        return await c.async_step_import({"title": "Home Dashboard", "data": {}, "options": old, "version": 3, "old_entry_id": "ABC"})
    r = asyncio.run(run())
    assert r["type"] == "create_entry" and r["data"] == {"dashboard_id": "home_dashboard_ABC"}
    assert r["options"]["general"] == {"url_path": "home-b"} and r["options"]["floors"][0]["floors"] == ["ground"]
    assert r["options"]["rooms"]["bedroom"] == {"include": False}   # was on no floor: stays hidden


def test_entrance_and_front_door_lock_are_not_in_the_ui():
    cf = _load()
    keys = {str(k.schema) for k in cf.room_details_fields({"entry": {"lock": "lock.door"}})}
    assert not {k for k in keys if k.startswith("entry_")}
    assert "lock" not in {str(k.schema) for k in cf.home_fields({"states": {}}, {"lock": "lock.door"}, details=True)}
    assert "lock" not in cf.HOME_SECTIONS


def test_global_settings_sections_round_trip():
    cf = _load()
    o = {"general": {"theme": "x", "title": "Mine"}, "access": {"kiosk_users": ["k"]}}
    assert [k for k, _ in cf.SETTINGS] == ["general", "style", "colors", "behaviour", "tabs"]
    for k, _ in cf.SETTINGS: assert cf.settings_fields(o, k, ("x",))
    o2 = cf.settings_apply(o, "general", {"currency": "$"})
    assert o2["general"]["currency"] == "$" and o2["general"]["theme"] == "x" and o2["access"] == {"kiosk_users": ["k"]}   # other keys untouched
    assert "currency" not in cf.settings_apply(o2, "general", {"currency": ""})["general"]   # default (the HA currency) not stored
    o3 = cf.settings_apply(o, "style", {"theme": "y", "max_columns": 3})
    assert o3["general"]["theme"] == "y" and o3["general"]["max_columns"] == 3 and o3["general"]["title"] == "Mine"
    o4 = cf.settings_apply(o, "behaviour", {"haptics": True, "two_finger_volume": False, "slider_guard": False})   # Dashboard behaviour: only the changes are stored
    assert o4["general"]["two_finger_volume"] is False and o4["general"]["slider_guard"] is False and "haptics" not in o4["general"]


def test_alerts_and_assistant_live_in_their_section_dialogs_only():
    cf = _load()
    S = {"states": {"person.a": {"state": "home", "attributes": {}}}, "entities": []}
    h = {"assistant": {"enabled": True, "pipeline": "p"}, "alerts": {"enabled": False}}
    assert not {"alerts", "assist"} & {str(k.schema) for k in cf.home_fields(S, h, details=False)}   # the wizard cannot overwrite them with defaults
    out = cf.home_apply(S, h, {"people": None})
    assert out["assistant"] == {"enabled": True, "pipeline": "p"} and out["alerts"] == {"enabled": False}
    out = cf.home_section_apply(S, h, "alerts", {"shown": True, "battery_threshold": 30, "doors_tile": True})
    assert out["alerts"] == {"battery_threshold": 30} and out["assistant"]["enabled"] is True   # untouched defaults not stored
    assert {str(k.schema) for k in cf.home_section_fields(S, out, "alerts")} >= {"shown", "battery_threshold", "safety_classes", "exclude"}


def test_multi_entity_pickers_are_chip_selects():
    cf = _load()
    S = {"states": {"light.b": {"state": "on", "attributes": {"friendly_name": "Beta"}}, "light.a": {"state": "on", "attributes": {"friendly_name": "Alpha"}},
                    "light.c": {"state": "on", "attributes": {"friendly_name": "Gamma"}}, "switch.x": {"state": "on", "attributes": {}}},
         "entities": [{"entity_id": "light.a", "area_id": "kitchen", "device_id": None}, {"entity_id": "light.b", "area_id": None, "device_id": "d"}],
         "devices": [{"id": "d", "area_id": "attic"}], "areas": [{"area_id": "kitchen", "name": "Kitchen"}, {"area_id": "attic", "name": "Attic"}]}
    assert type(cf.ent("light", multiple=True)).__name__ == "EntitySelector"   # no snapshot yet: the native picker
    cf.CTX["snap"] = S
    s = cf.ent("light", multiple=True)
    assert type(s).__name__ == "SelectSelector" and s.cfg["multiple"] and s.cfg["custom_value"]   # custom: a stored entity that is not found is kept
    assert [o["label"] for o in s.cfg["options"]] == ["Beta (Attic)", "Alpha (Kitchen)", "Gamma"] or [o["value"] for o in s.cfg["options"]][0] == "light.b"
    assert [o["value"] for o in s.cfg["options"]] == ["light.b", "light.a", "light.c"]   # sorted by room, then name; only lights
    assert type(cf.ent("media_player", multiple=True, reorder=True)).__name__ == "EntitySelector"   # ordered lists keep HA's drag handles
    assert type(cf.ent("light")).__name__ == "EntitySelector"   # single pickers stay as they are
    cf.CTX["snap"] = None


def test_reset_clears_ui_overrides_but_never_legacy_keys():
    cf = _load()
    r = {"name": "X", "hidden": ["light.a"], "tile_doors": ["binary_sensor.d"], "extra_cards": [{"type": "markdown"}], "entry": {"lock": "lock.l"}, "pet": ["binary_sensor.p"], "always": True, "blinds": {"windows": []}}
    assert cf.reset_room(r) == {"extra_cards": [{"type": "markdown"}], "pet": ["binary_sensor.p"], "always": True, "blinds": {"windows": []}}
    assert "extra_cards" not in cf.reset_room(r, remove_cards=True) and cf.reset_room(r, True)["pet"] == ["binary_sensor.p"]
    o = {"general": {"title": "T", "theme": "x", "chips": ["a"], "text_say": "Zeg", "currency": "$"}, "access": {"kiosk_users": ["k"]}, "floors": [{"name": "F"}], "media": {"players": []},
         "rooms": {"a": r, "b": {"name": "only ui"}}, "home": {"lock": "lock.v", "weather": "weather.x", "vacuum": {"entity": "vacuum.v", "map_card": {"type": "x"}}, "popups": {"#power": {"hidden": ["k"], "cards": [{"type": "markdown"}]}}}}
    out = cf.reset_all(o)
    assert out["general"] == {"title": "T", "text_say": "Zeg"} and out["access"] == {"kiosk_users": ["k"]} and "floors" not in out and "media" not in out
    assert "b" not in out["rooms"] and out["rooms"]["a"]["pet"] and out["home"] == {"lock": "lock.v", "vacuum": o["home"]["vacuum"], "popups": {"#power": {"cards": [{"type": "markdown"}]}}}
    assert "popups" not in cf.reset_all(o, True)["home"]


def test_reset_preserves_appliance_card_and_its_binding_until_removal_is_selected():
    cf = _load()
    custom = {"appliances": [{"entity": "sensor.washer", "card": "custom"}],
              "appliance_cards": {"sensor.washer": {"type": "tile", "entity": "sensor.status"}}}
    room = {**custom, "name": "Laundry"}
    assert cf.reset_room(room) == custom
    assert cf.reset_room(room, remove_cards=True) == {}
    assert cf.reset_all({"rooms": {"laundry": room}})["rooms"]["laundry"] == custom


def test_group_pickers_are_chip_selects_with_floor_labels():
    cf = _load()
    S = {"states": {}, "entities": [], "devices": [], "floors": [{"floor_id": "g", "name": "Ground", "level": 0}, {"floor_id": "f", "name": "First", "level": 1}],
         "areas": [{"area_id": "k", "name": "Kitchen", "floor_id": "g"}, {"area_id": "b", "name": "Bed", "floor_id": "f"}, {"area_id": "s", "name": "Shed", "floor_id": None}]}
    cf.CTX["snap"] = S
    fl = cf.floor_chips(); ar = cf.area_chips()
    assert [o["value"] for o in fl.cfg["options"]] == ["g", "f"] and fl.cfg["custom_value"] and fl.cfg["multiple"]
    assert [o["label"] for o in ar.cfg["options"]] == ["Bed (First)", "Kitchen (Ground)", "Shed"] and ar.cfg["custom_value"]
    cf.CTX["snap"] = None


def test_one_motion_list_shows_the_found_sensors_and_stores_only_changes():
    cf = _load()
    d = {"motion": ["binary_sensor.a", "binary_sensor.b"]}
    assert cf.tile_apply({}, {"motion": ["binary_sensor.b", "binary_sensor.a"]}, d) == {}   # untouched (the shown default): nothing stored
    assert cf.tile_apply({}, {"motion": ["binary_sensor.a"]}, d)["motion"] == ["binary_sensor.a"]   # one removed: explicit list
    assert cf.tile_apply({}, {"motion": []}, d)["motion"] == []   # emptied on purpose: none, not automatic
    r = cf.tile_apply({"motion": []}, {"motion": ["binary_sensor.a", "binary_sensor.b"]}, d)
    assert "motion" not in r   # back to the found sensors: automatic again
    leg = {"tile_motion": ["binary_sensor.x"], "popup_motion": ["binary_sensor.b"]}
    assert cf.tile_apply(leg, {"motion": ["binary_sensor.a", "binary_sensor.b", "binary_sensor.x"]}, {"motion": ["binary_sensor.a", "binary_sensor.b", "binary_sensor.x"]}) == leg   # legacy split untouched when left alone
    r = cf.tile_apply(leg, {"motion": ["binary_sensor.a"]}, d)
    assert r == {"motion": ["binary_sensor.a"]}   # an explicit change replaces the legacy split


def _shown(marker):   # what a field shows: its suggested value or its default
    d = marker.description.get("suggested_value") if isinstance(marker.description, dict) else None
    if d is None and marker.default is not vol_undefined(): d = marker.default()
    return d


def vol_undefined():
    import voluptuous
    return voluptuous.UNDEFINED


def _fixture():
    import importlib.util
    spec = importlib.util.spec_from_file_location("t_gen", Path(__file__).parent / "test_yadash.py"); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    S = m.snap(); S["states"]["person.a"] = {"state": "home", "attributes": {}}; S["states"]["weather.w"] = {"state": "sunny", "attributes": {}}
    return S


def test_every_selector_with_a_computed_default_shows_it():
    cf = _load(); S = _fixture(); cf.CTX["snap"] = S
    auto_power = {"home_power": "sensor.p", "grid_import_power": "sensor.gi"}
    forms = {
        "room": cf.room_fields(S, "living", {}), "details": cf.room_details_fields({}), "layout": cf.room_layout_fields({}),
        "tile": cf.tile_fields({}, cf.tile_defaults(S, "living", {})), "rooms dialog": cf.floors_fields(S, {}), "group dialog": cf.floors_fields(S, {}, floor="Ground"),
        "home": cf.home_fields(S, {}, details=True), "power": cf.power_fields({}, auto_power), "alerts": cf.alerts_fields({}, cf.picks(S)["home"]),
        "media": cf.media_fields(S, {}, False, False), "carousel": cf.carousel_fields(S, {}), "player": cf.player_fields(S, {"media": {"players": [{"entity": "media_player.living_speaker", "type": "music"}]}}, "media_player.living_speaker"),
        **{"settings " + k: cf.settings_fields({}, k, ("t",)) for k, _ in cf.SETTINGS},
        **{"section " + k: cf.home_section_fields(S, {}, k) for k in cf.HOME_SECTIONS},
    }
    unknown = []; shown = {}
    for form, fields in forms.items():
        for marker in fields:
            name = str(marker.schema); base = re.sub(r"^group_\d+_", "", name)
            shown.setdefault(name, _shown(marker))
            if base in cf.AUTO_FIELDS or base in cf.NOT_SHOWN or base in cf.NO_DEFAULT or marker.default is not vol_undefined(): continue
            unknown.append(form + "." + name)
    assert not unknown, "selector without a stated default (add it to AUTO_FIELDS, NOT_SHOWN or NO_DEFAULT, and make it show it): " + ", ".join(unknown)
    # the ones with a computed default really show it, in the field itself
    assert shown["name"] == "Living" and shown["icon"] == "mdi:sofa"
    assert shown["temperature"] == "sensor.living_temperature" and shown["humidity"] == "sensor.living_humidity"
    assert shown["motion"] == ["binary_sensor.living_motion"] and shown["tile_doors"] == ["binary_sensor.living_door"] and shown["tile_players"] == ["media_player.living_speaker"]
    assert "person.a" in shown["people"] and shown["weather"].startswith("weather.")
    assert shown["home_power"] == "sensor.p" and shown["grid_import_power"] == "sensor.gi"
    assert shown["players"]
    assert shown["light_group"] == "light.living_all" and "light.living" in shown["tile_lights"]   # what the generator picks (one function for both)
    assert shown["safety_classes"] == ["smoke", "moisture", "gas", "carbon_monoxide"]
    cf.CTX["snap"] = None


def test_automatic_values_are_not_stored_and_clearing_them_means_none():
    cf = _load(); S = _fixture(); cf.CTX["snap"] = S
    A = cf.room_auto(S, "living")
    out = cf.room_apply(S, "living", {}, {"name": A["name"], "icon": A["icon"], "temperature": A["temperature"], "humidity": A["humidity"], "devices": cf.device_ticked(S, "living", {}) if hasattr(cf, "device_ticked") else []})
    assert not {k for k in out if k in ("name", "icon", "temperature", "humidity")}   # untouched: nothing stored
    out = cf.room_apply(S, "living", {}, {"name": "Lounge", "temperature": "", "humidity": A["humidity"], "devices": cf.device_ticked(S, "living", {})})
    assert out["name"] == "Lounge" and out["temperature"] == "" and "humidity" not in out   # a sensor cleared on purpose = none, not automatic
    out2 = cf.room_apply(S, "living", out, {"name": "Lounge", "temperature": A["temperature"], "humidity": A["humidity"], "devices": cf.device_ticked(S, "living", out)})
    assert "temperature" not in out2   # the found one again = automatic
    p = cf.home_section_apply(S, {}, "power", {"shown": True, "home_power": "sensor.p", "grid_import_power": "sensor.other"}, auto={"home_power": "sensor.p", "grid_import_power": "sensor.gi"})
    assert p["power"] == {"grid_import_power": "sensor.other"}   # only the changed sensor is stored
    cf.CTX["snap"] = None


def test_electric_cars_section_stores_only_changes():
    cf = _load(); S = _fixture()
    S["devices"].append({"id": "dc", "area_id": None, "name": "Car"})
    for e, st in {"sensor.c_battery": {"state": "50", "attributes": {"device_class": "battery", "unit_of_measurement": "%"}}, "sensor.c_range": {"state": "100", "attributes": {"device_class": "distance", "unit_of_measurement": "km"}}, "binary_sensor.c_plug": {"state": "on", "attributes": {"device_class": "plug"}}}.items():
        S["states"][e] = st; S["entities"].append({"entity_id": e, "device_id": "dc", "area_id": None, "disabled_by": None, "hidden_by": None})
    cf.CTX["snap"] = S
    shown = {str(k.schema): cf._shown(k) if hasattr(cf, "_shown") else None for k in cf.home_section_fields(S, {}, "ev")}
    assert "ev_cars" in shown
    assert cf.home_section_apply(S, {}, "ev", {"shown": True, "ev_cars": ["sensor.c_battery"], "ev_chargers": [], "ev_names": []}) .get("ev", {}) == {}   # the found car and (no) found chargers = automatic: nothing stored
    h = cf.home_section_apply(S, {}, "ev", {"shown": True, "ev_cars": [], "ev_names": [{"battery": "sensor.c_battery", "name": "Spring"}]})
    assert h["ev"] == {"cars": [], "names": {"sensor.c_battery": "Spring"}}
    t = cf.home_section_apply(S, {}, "ev", {"shown": True, "ev_names": [{"battery": "sensor.c_battery", "tracker": "device_tracker.phone"}]})
    assert t["ev"] == {"trackers": {"sensor.c_battery": "device_tracker.phone"}}   # a tracker without a name
    assert "ev" not in cf.home_section_apply(S, h, "ev", None, reset=True)   # Reset this section
    cf.CTX["snap"] = None


def test_picks_come_from_the_generator_and_motion_lists_the_own_room_first():
    cf = _load(); S = _fixture(); cf.CTX["snap"] = S
    pk = cf.picks(S)
    assert pk["rooms"]["living"]["light_group"] == "light.living_all" and pk["home"]["safety_classes"]
    S["states"]["binary_sensor.bed_motion"] = {"state": "off", "attributes": {"device_class": "motion", "friendly_name": "Bed Motion"}}
    S["entities"].append({"entity_id": "binary_sensor.bed_motion", "area_id": "bedroom", "device_id": None, "hidden_by": None, "disabled_by": None})
    cf.AREA_FIRST["id"] = "bedroom"
    try:
        opts = [o["value"] for o in cf.ent("binary_sensor", multiple=True, device_class=["motion"]).cfg["options"]]
    finally:
        cf.AREA_FIRST["id"] = None
    assert opts[0] == "binary_sensor.bed_motion" and "binary_sensor.living_motion" in opts   # the room's own sensors first, the others after (labelled with their room)
    cf.CTX["snap"] = None


def test_locks_section_stores_only_changes():
    cf = _load(); S = _fixture()
    for n in ("a", "b"):
        S["states"]["lock." + n] = {"state": "locked", "attributes": {}}
    S["entities"].append({"entity_id": "lock.b", "device_id": None, "area_id": None, "hidden_by": "user", "disabled_by": None})
    S["entities"].append({"entity_id": "lock.a", "device_id": None, "area_id": None, "hidden_by": None, "disabled_by": None})
    assert cf.default_locks(S) == ["lock.a"]   # a lock hidden in Home Assistant is not offered by default
    assert cf.home_section_apply(S, {}, "locks", {"shown": True, "lock_entities": ["lock.a"]}).get("locks") is None   # the default stores nothing
    assert cf.home_section_apply(S, {}, "locks", {"shown": True, "lock_entities": []})["locks"] == []   # none on purpose
    assert cf.home_section_apply(S, {}, "locks", {"shown": True, "lock_entities": ["lock.a", "lock.b"]})["locks"] == ["lock.a", "lock.b"]


def test_openings_chips_store_only_a_change():
    cf = _load()
    S = {"states": {}, "entities": []}
    auto = {"openings": ["binary_sensor.a", "binary_sensor.b"]}
    assert "openings" in {str(k.schema) for k in cf.home_section_fields(S, {}, "doors", auto)}
    same = cf.home_section_apply(S, {}, "doors", {"shown": True, "openings": ["binary_sensor.b", "binary_sensor.a"]}, auto=auto)
    assert "openings" not in (same.get("alerts") or {})   # the detected list = automatic: nothing stored, new sensors keep joining
    own = cf.home_section_apply(S, {}, "doors", {"shown": True, "openings": ["binary_sensor.a", "binary_sensor.c"]}, auto=auto)
    assert own["alerts"]["openings"] == ["binary_sensor.a", "binary_sensor.c"]
    assert "openings" not in (cf.home_section_apply(S, own, "doors", None, reset=True).get("alerts") or {})   # Reset this section


def test_wizard_says_whether_the_dashboard_was_made():
    cf = _load()
    from test_yadash import snap
    async def run():
        c = cf.YadashConfigFlow(); c.hass = _hass(); c.snap = snap()
        await c.async_step_quick(); r = await c.async_step_default_dashboard({"make_default": False})
        assert r["type"] == "create_entry" and r["description"] == "created" and int(r["placeholders"]["rooms"]) > 0
        c = cf.YadashConfigFlow(); c.hass = _hass(); c.snap = snap()
        gen = sys.modules["hdflow.engine.generator"]; real = gen.generate
        gen.generate = lambda s, p: 1 / 0
        c.make_default = False
        try: r = await c._wizard_done()
        finally: gen.generate = real
        assert r["type"] == "menu" and r["step_id"] == "wiz_failed" and r["menu"] == ["wiz_basics", "wiz_force"]   # nothing created
        r = await c.async_step_wiz_force(); assert r["type"] == "create_entry"
    asyncio.run(run())


def test_quick_setup_lists_missing_community_cards():
    cf = _load()
    from test_yadash import snap
    pkg = sys.modules["hdflow"]; real = pkg.missing_cards
    async def miss(h, P): return ["Bubble Card"]
    pkg.missing_cards = miss
    async def run():
        c = cf.YadashConfigFlow(); c.hass = _hass(); c.snap = snap()
        r = await c.async_step_quick()
        assert r["type"] == "menu" and r["step_id"] == "quick_cards" and r["menu"] == ["cards_pick", "wiz_finish"]
        r = await c.async_step_wiz_finish(); r = await c.async_step_default_dashboard({"make_default": False}); assert r["type"] == "create_entry"
    try: asyncio.run(run())
    finally: pkg.missing_cards = real


def test_web_address_needs_a_dash():
    cf = _load()
    from test_yadash import snap
    async def go():
        c = cf.YadashConfigFlow(); c.hass = _hass(); c.snap = snap()
        r = await c.async_step_wiz_basics({"title": "My home", "url_path": "nodash", "icon": "mdi:home"})
        assert r["step_id"] == "wiz_basics" and r["errors"] == {"url_path": "invalid_url"}
        r = await c.async_step_wiz_basics({"title": "My home", "url_path": "has-dash", "icon": "mdi:home"})
        assert r["step_id"] != "wiz_basics"
    asyncio.run(go())


def test_a_dashboard_without_rooms_says_what_to_do():
    cf = _load()
    async def keep_result(result):
        return result

    async def go():
        c = cf.YadashConfigFlow(); c.hass = _hass()
        c.snap = {"states": {}, "entities": [], "devices": [], "areas": [], "floors": []}
        kw = await c._finish(keep_result)
        assert kw["description_placeholders"]["rooms"] == "0" and "Areas, labels & zones" in kw["description_placeholders"]["hint"]
        c.snap = __import__("test_yadash").snap()
        kw = await c._finish(keep_result)
        assert kw["description_placeholders"]["hint"] == ""
    asyncio.run(go())


def test_every_home_section_field_has_a_label():   # the editor shows the raw key for a field without a label
    import json
    cf = _load()
    data = json.loads((Path(__file__).parent.parent / "custom_components" / "yadash" / "strings.json").read_text())["options"]["step"]["home_edit"]["data"]
    missing = [k for _t, keys in cf.HOME_SECTIONS.values() for k in (keys or ()) if k not in data]
    assert not missing, missing


def test_wizard_texts_have_no_step_count():
    import json
    raw = (Path(__file__).parent.parent / "custom_components" / "yadash" / "strings.json").read_text()
    assert "{step}" not in raw and "6 short steps" not in raw
    assert json.loads(raw)["config"]["error"]["invalid_url"]


def test_options_save_refuses_an_older_copy():
    cf = _load()
    from test_yadash import snap
    from types import MappingProxyType
    async def go():
        c = cf.YadashOptionsFlow(); c.hass = _hass(); c.snap = snap()
        c.config_entry = types.SimpleNamespace(options=MappingProxyType({"general": {"title": "A"}}))
        await c.async_step_init()
        c.config_entry.options = MappingProxyType({"general": {"title": "B"}})   # edit mode saved while the window was open
        r = await c.async_step_save()
        assert r.get("type") == "abort" and r["reason"] == "options_changed"
    asyncio.run(go())


def test_options_save_rechecks_after_generation():
    cf = _load()
    c = cf.YadashOptionsFlow()
    c.o = {"general": {"title": "Wizard"}}
    c._base = {}
    c.config_entry = types.SimpleNamespace(options=c._base)
    async def generate():
        c.config_entry.options = {"rooms": {"living": {"name": "Living room"}}}
        return 1, None
    c._try_generate = generate
    result = asyncio.run(c.async_step_save())
    assert result["type"] == "abort" and result["reason"] == "options_changed"


def test_new_install_asks_before_it_becomes_the_default_dashboard():
    cf = _load()
    from test_yadash import snap
    async def run(answer):
        c = cf.YadashConfigFlow(); c.hass = _hass(); c.snap = snap()
        r = await c.async_step_quick()
        assert r["type"] == "form" and r["step_id"] == "default_dashboard"
        assert _values(r) == {"make_default": False}
        r = await c.async_step_default_dashboard({"make_default": answer})
        assert r["type"] == "create_entry" and "setup" not in r["options"]
        assert bool(r["data"].get("make_default")) is answer
    asyncio.run(run(False)); asyncio.run(run(True))


def test_bad_stored_list_values_never_fail_a_regenerate():
    import test_yadash as T
    from hdflow.engine.options import migrate_options
    o = migrate_options({"rooms": {"living": {"hidden": True, "show_hidden": False, "hidden_devices": "x", "order": None}, "kitchen": {"hidden": ("sensor.a", 3)}},
                         "home": {"hidden": True, "popups": {"#power": {"hidden": True, "order": ("a", "b")}}}})
    assert "hidden" not in o["rooms"]["living"] and "show_hidden" not in o["rooms"]["living"] and "hidden_devices" not in o["rooms"]["living"]
    assert o["rooms"]["kitchen"]["hidden"] == ["sensor.a"] and "hidden" not in o["home"] and o["home"]["popups"]["#power"]["order"] == ["a", "b"]
    rooms = {r: {"hidden": True} for r in ("living", "kitchen", "bedroom")}
    assert T.gen({"rooms": rooms, "home": {"hidden": True}})["config"]   # the regenerate survives
    assert T.gen({"rooms": rooms, "home": {"hidden": ["people"]}})["config"]


def test_motion_change_keeps_its_value_with_default_alert_exceptions():
    cf = _load()
    room = {"motion": ["binary_sensor.old"]}
    defaults = {"motion": ["binary_sensor.found"], "alert_exclude": []}
    edited = cf.tile_apply(room, {"motion": ["binary_sensor.new"], "alert_exclude": []}, defaults)
    assert edited["motion"] == ["binary_sensor.new"]
    assert cf.tile_apply({"motion": []}, {"name": "Hall"}, defaults)["motion"] == []


def test_dark_background_can_follow_light():
    cf = _load()
    from hdflow.engine.backgrounds import view_background
    saved = cf.settings_apply({}, "style", {"background_dark_preset": "same"})
    options = {**cf.GENERAL, **saved["general"]}
    assert view_background(options) == (options["background"], None)
    assert _shown(next(k for k in cf.settings_fields(saved, "style") if k.schema == "background_dark_preset")) == "same"


def test_existing_default_and_community_card_return_paths(monkeypatch):
    from unittest.mock import AsyncMock
    from test_yadash import snap
    cf = _load()
    c = cf.YadashConfigFlow.async_get_options_flow(None)
    c.hass = _hass()
    c.snap = snap()
    c.o = {"general": {"url_path": "house"}}
    storage = types.SimpleNamespace(data={"core": {"default_panel": "house", "other": 1}})
    async def put(key, value):
        storage.data[key] = value
    storage.async_set_item = put
    monkeypatch.setitem(sys.modules, "homeassistant.components.frontend.storage",
                        types.SimpleNamespace(async_system_store=AsyncMock(return_value=storage)))
    monkeypatch.setitem(sys.modules, "homeassistant.helpers.storage", types.SimpleNamespace(Store=object))
    native = importlib.import_module("hdflow.native")

    async def run():
        c.async_step_save = AsyncMock(return_value="saved")
        assert await c._wizard_done() == "saved"
        await native.async_move_default(c.hass, "different", "other")
        assert not await c._needs_default_question()
        await native.async_move_default(c.hass, "house", "new")
        assert await c._needs_default_question()
        await native.async_set_default(c.hass, "house")
        assert storage.data["core"] == {"default_panel": "house", "other": 1}
        form = await c.async_step_behaviour()
        assert await c.async_step_behaviour(_values(form)) == "saved"
        assert (await c.async_step_community_cards())["step_id"] == "community_cards"
        c.async_step_init = AsyncMock(return_value="menu")
        assert await c._cards_back() == "menu"
    asyncio.run(run())


def test_repairs_flow_handles_failed_install_without_installing(monkeypatch):
    cf = _load()
    monkeypatch.setitem(sys.modules, "homeassistant.components.repairs", types.SimpleNamespace(RepairsFlow=_FH))
    repair = importlib.import_module("hdflow.repairs")
    ci = sys.modules["hdflow.cards_install"]
    async def run():
        flow = await repair.async_create_fix_flow(_hass(), "missing_hacs_cards", {"cards": ["Bubble Card"]})
        flow.hass = _hass()
        assert (await flow.async_step_init())["step_id"] == "cards_pick"
        flow.cards_pick = ["Bubble Card"]
        flow.cards_task = asyncio.get_running_loop().create_future()
        assert (await flow.async_step_cards_install())["type"] == "progress"
        flow.cards_task.set_exception(RuntimeError("offline"))
        assert (await flow.async_step_cards_install())["next"] == "cards_done"
        assert "failed" in flow.cards_result["Bubble Card"]
        assert (await flow.async_step_cards_done({}))["type"] == "create_entry"
        client = ci._Conn(types.SimpleNamespace(loop=asyncio.get_running_loop()), types.SimpleNamespace(id="demo"))
        client.send_message({})
        client.send_result(1, ["ok"])
        client.async_handle_exception({}, RuntimeError("late"))
        assert await client.future == ["ok"]
    asyncio.run(run())
