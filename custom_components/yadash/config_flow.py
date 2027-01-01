"""Config flow (setup wizard) + options flow.

Wizard (first install, and "Run setup wizard" in the options): Dashboard -> Floors and rooms -> Devices per room ->
Media players -> Home sections -> Summary. Each step is pre-filled with what discovery does today, so Next-Next-Finish
gives a good dashboard.

Options menu (short): Run setup wizard / Dashboard / Floors and rooms / Rooms / Media players / Home sections /
Card access / Advanced / Save. Rare settings and the few free-form YAML fields live under Advanced.

Only changed values are stored: a field left at its default (or emptied) is removed from the options, so a fresh
install keeps following discovery (areas, floors, Energy dashboard) as the house changes. "Not shown" only ever means
left out of the dashboard: nothing is enabled, disabled or hidden in the Home Assistant registries.
"""
from __future__ import annotations

import copy
from typing import Any

import voluptuous as vol
from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import callback
from homeassistant.helpers import selector as sel

from .cards_install import CardsFlowMixin
from .const import DOMAIN
from .engine.appliances import TYPES as APPLIANCE_TYPES
from .engine.backgrounds import PRESETS, current, LIGHT_ONLY, DARK_ONLY
from .engine.climate import found as climate_found, resolve as climate_resolve, default_card as climate_default_card, default_main as climate_default_main, default_acs as climate_default_acs
from .engine.ev import charge_setups, detect_cars, detect_chargers, home_car_climates
from .engine.discovery import HIDDEN_NOTE, area_warning, candidates, link_how, ma_in_use, ma_twin, sonos_link, speaker_link, default_hidden, device_groups, registry_map_cached, room_entities
from .engine.options import INPUT_ICONS, input_source, default_players as _default_players, player_area, assist_available, assistant_card_available, default_tts_players, default_weather, effective_home, popup_definition_hash, weather_entities
from .engine.options import (BEHAVIOUR, UI_COLORS, GENERAL, group_keys, ROOM, apply_devices, apply_groups, device_ticked, floors_view, found_players, guess_type, home_carousel,
                             migrate_options, resolve, room_carousel)

BACKGROUNDS = [("none", "None (theme default)")] + sorted(((k, v[0]) for k, v in PRESETS.items()), key=lambda b: b[1].lower())   # by name, A to Z (owner 2026-12-11)
BG_CSS = {k: v[1] for k, v in PRESETS.items()}


CTX: dict[str, Any] = {"snap": None}
AREA_FIRST: dict[str, Any] = {"id": None}   # while a room form is built: the sensors of that room come first in the pickers   # the latest snapshot (set by __init__.build_snapshot): the options of the chip pickers


_LABELS: dict = {}   # the last snapshot's labels: every chip picker of one dialog reads the same list (once, not once per picker)


def _entity_labels(snap) -> list[tuple[str, str, str, dict]]:
    """(entity_id, 'Name (Room)', sort key, attributes) of every entity of the snapshot."""
    key = (id(snap), AREA_FIRST["id"], len(snap.get("states", {})))
    if _LABELS.get("key") == key and _LABELS.get("snap") is snap: return _LABELS["v"]
    out = _labels(snap); _LABELS.update(key=key, snap=snap, v=out)
    return out


def labels_for(snap, ids) -> dict[str, str]:
    """The 'Name (Room)' labels of these entities, as the chip pickers show them (one pass, not the whole sorted list)."""
    return {e: lab for e, lab, _, _ in _labels(snap, only=set(ids))}


def _labels(snap, only: set | None = None) -> list[tuple[str, str, str, dict]]:
    areas = {a["area_id"]: a["name"] for a in snap.get("areas", [])}
    dev_area = {d["id"]: d.get("area_id") for d in snap.get("devices", [])}
    reg = {e["entity_id"]: e for e in snap.get("entities", [])}
    out = []
    states = snap.get("states", {})
    for eid, st in (((e, states[e]) for e in only if e in states) if only is not None else states.items()):
        at = st.get("attributes", {}); r = reg.get(eid) or {}
        room = areas.get(r.get("area_id") or dev_area.get(r.get("device_id")), "")
        name = at.get("friendly_name") or eid
        hid = bool(r.get("hidden_by"))   # hidden in Home Assistant: offered, but after the others
        lab = ("%s (%s)" % (name, room) if room else name) + (HIDDEN_NOTE if hid else "")
        own = (r.get("area_id") or dev_area.get(r.get("device_id"))) == AREA_FIRST["id"] if AREA_FIRST["id"] else False
        out.append((eid, lab, ("%d|%d|%s|%s" % (hid, 0 if own else 1, room or "~", name)).lower(), at))
    return out


def floor_chips():
    """The Home Assistant floors as chips (value: floor id)."""
    snap = CTX["snap"]
    if not snap: return FLOORS
    fl = sorted(snap.get("floors", []), key=lambda f: (f.get("level") if f.get("level") is not None else 0, f["name"].lower()))
    return sel.SelectSelector(sel.SelectSelectorConfig(options=[{"value": f["floor_id"], "label": f["name"]} for f in fl], multiple=True, custom_value=True, mode=sel.SelectSelectorMode.DROPDOWN))


def area_chips():
    """The Home Assistant areas as chips, labelled 'Room (Floor)' (value: area id); stored values stay selectable."""
    snap = CTX["snap"]
    if not snap: return AREAS
    fl = {f["floor_id"]: f["name"] for f in snap.get("floors", [])}
    rows = [(a["name"] + (" (%s)" % fl[a["floor_id"]] if a.get("floor_id") in fl else ""), a["area_id"]) for a in snap.get("areas", [])]
    rows.sort(key=lambda r: r[0].lower())
    return sel.SelectSelector(sel.SelectSelectorConfig(options=[{"value": v, "label": l} for l, v in rows], multiple=True, custom_value=True, mode=sel.SelectSelectorMode.DROPDOWN))


def ent(domain: str | list[str] | None = None, multiple: bool = False, device_class: str | list[str] | None = None, reorder: bool = False):
    """An entity picker. A list of entities (not reorderable) is the chip picker: removable chips + search, options
    'Name (Room)' sorted by room; custom values are allowed, so a stored entity that is not found is kept and shown as it is."""
    snap = CTX["snap"]
    if multiple and not reorder and snap and CTX.get("lazy"):   # the lazy room dialog: no list now (ws fills the chosen values' labels, the list comes later)
        return sel.SelectSelector(sel.SelectSelectorConfig(options=[], multiple=True, custom_value=True, mode=sel.SelectSelectorMode.DROPDOWN))
    if multiple and not reorder and snap:
        doms = [domain] if isinstance(domain, str) else list(domain or [])
        dcs = [device_class] if isinstance(device_class, str) else list(device_class or [])
        rows = [(eid, lab, key) for eid, lab, key, at in _entity_labels(snap)
                if (not doms or eid.split(".")[0] in doms) and (not dcs or at.get("device_class") in dcs)]
        rows.sort(key=lambda r: r[2])
        return sel.SelectSelector(sel.SelectSelectorConfig(options=[{"value": e, "label": l} for e, l, _ in rows], multiple=True, custom_value=True, mode=sel.SelectSelectorMode.DROPDOWN))
    cfg: dict[str, Any] = {"multiple": multiple}
    if domain: cfg["domain"] = domain
    if device_class: cfg["device_class"] = device_class
    if reorder: cfg["reorder"] = True
    return sel.EntitySelector(sel.EntitySelectorConfig(**cfg))


OBJECT = sel.ObjectSelector(); TEXT = sel.TextSelector(); BOOL = sel.BooleanSelector(); ICON = sel.IconSelector()
AREA = sel.AreaSelector(); AREAS = sel.AreaSelector(sel.AreaSelectorConfig(multiple=True))
FLOORS = sel.FloorSelector(sel.FloorSelectorConfig(multiple=True))
DEVICE = sel.DeviceSelector()
def num(lo, hi, step=1): return sel.NumberSelector(sel.NumberSelectorConfig(min=lo, max=hi, step=step, mode=sel.NumberSelectorMode.BOX))
def choice(opts, multiple=False, custom=False, mode=sel.SelectSelectorMode.DROPDOWN):
    return sel.SelectSelector(sel.SelectSelectorConfig(options=[{"value": v, "label": l} for v, l in opts], multiple=multiple, custom_value=custom, mode=mode))
EMPTY = (None, "", [], {})


def _opt(key: str, cur: Any, default: Any = None):
    """Optional field pre-filled with the current value (suggested), so emptying it clears the option."""
    v = cur if cur not in EMPTY else default
    return vol.Optional(key, description={"suggested_value": v} if v not in EMPTY else None)


def _store(target: dict, values: dict, defaults: dict | None = None) -> dict:
    """Write submitted values; drop empties and untouched defaults."""
    out = dict(target)
    for k, v in values.items():
        if v in EMPTY or (defaults is not None and k in defaults and defaults[k] == v):
            out.pop(k, None)
        else:
            out[k] = v
    return out


def _clean(o: dict) -> dict:
    return {k: v for k, v in o.items() if v not in EMPTY}


PRESETS = sel.ObjectSelector(sel.ObjectSelectorConfig(multiple=True, label_field="label", description_field="text", fields={
    "text": {"label": "Text to say", "required": True, "selector": {"text": {}}},
    "label": {"label": "Button label (empty: the text)", "selector": {"text": {}}}}))


def presets_in(v):   # stored presets (text, or {label, text}) -> the list editor's items
    return [{"text": p, "label": p} if isinstance(p, str) else {"text": p.get("text", ""), "label": p.get("label") or p.get("text", "")} for p in v or []]


def presets_out(v):   # list editor items -> stored presets: a plain text when the label is the text (as before)
    out = []
    for p in v or []:
        if isinstance(p, str): p = {"text": p}
        t = (p.get("text") or "").strip(); lb = (p.get("label") or "").strip()
        if not t: continue
        out.append(t if not lb or lb == t else {"label": lb, "text": t})
    return out


def presets_fields(snap, o, target: str) -> dict:
    """Talk presets dialog. target: "shared" (the default list, from the Talk presets button), "home" (the Home talk
    field) or a player entity (its talk field): show presets, use an own list, the list."""
    G = {**GENERAL, **(o.get("general") or {})}
    if target == "shared":
        return {_opt("presets", presets_in(G["tts_presets"])): PRESETS}
    own = _own_presets(o, target)
    return {vol.Optional("shown", default=own is not False): BOOL, vol.Optional("own", default=isinstance(own, list)): BOOL,
            _opt("presets", presets_in(own if isinstance(own, list) else G["tts_presets"])): PRESETS}


def _own_presets(o, target):
    if target == "home": return ((o.get("home") or {}).get("tts") or {}).get("presets")
    p = next((p for p in (o.get("media") or {}).get("players") or [] if p["entity"] == target), {})
    v = p.get("tts_presets", True)
    return None if v is True else v


def presets_apply(snap, o, target: str, u: dict) -> dict:
    o = copy.deepcopy(o)
    if target == "shared":
        g = o.setdefault("general", {}); g["tts_presets"] = presets_out(u.get("presets"))
        o["general"] = _store(g, {"tts_presets": g["tts_presets"]}, GENERAL)
        if not o["general"]: o.pop("general")
        return o
    val = False if u.get("shown") is False else presets_out(u.get("presets")) if u.get("own") else None
    if target == "home":
        h = o.setdefault("home", {}); t = dict(h.get("tts") or {})
        if val is None: t.pop("presets", None)
        else: t["presets"] = val
        if t: h["tts"] = t
        else: h.pop("tts", None)
        if not h: o.pop("home")
        return o
    o = player_apply(snap, o, target, None)
    pl = o["media"]["players"]; i = next(k for k, p in enumerate(pl) if p["entity"] == target)
    if val is None: pl[i].pop("tts_presets", None)
    else: pl[i]["tts_presets"] = val
    return o


# ---- room forms: shared by the options flow and the dashboard edit mode (ws.py), one set of option keys ----

def area_name(snap, rid):
    return next((a["name"] for a in snap["areas"] if a["area_id"] == rid), rid)


def _room_state(snap, rid, r):
    """(entity candidates of the shown devices, shown entities in order) as the room form shows them."""
    reg = registry_map_cached(snap)
    hd = set(r.get("hidden_devices") or [])
    cand = [e for e in candidates(snap, rid) if reg.get(e, {}).get("device_id") not in hd]
    hid = r.get("hidden"); sh = set(r.get("show_hidden") or [])
    shown = [e for e in cand if (e in sh if default_hidden(snap, e) else (e not in hid if hid is not None else True))]
    order = r.get("order") or []
    if order:
        rank = {e: i for i, e in enumerate(order)}; shown = sorted(shown, key=lambda e: rank.get(e, len(order)))
    return cand, shown


AUTO_BUTTON = {"openings", "climate_main", "climate_acs", "temperature", "humidity", "light_group", "motion", "tile_doors", "tile_windows", "tile_players", "tile_lights", "people", "weather", "openings_hidden", "players", "alarm_entity",
               "home_power", "grid_import_power", "grid_export_power", "solar_power", "home_daily", "grid_import_daily", "grid_cost_daily", "solar_daily", "price", "tariff_level", "gas_daily", "gas_price", "battery_power", "battery_soc"}   # Back to automatic only for auto-detected entities and lists, never for plain values (theme, columns, names, booleans ...)
# Every selector field and what it shows when nothing is stored (tests/test_yadash_flow.py walks all forms and fails on a field that is in none of these):
AUTO_FIELDS = {   # a computed default, shown IN the field (value or chips); an untouched default stores nothing
    "name": "the name in Home Assistant", "icon": "the icon of the area", "popup_width": "the room pop-up width of the general settings", "popup_columns": "automatic: 3, fewer on phones", "temperature": "the temperature sensor found in the area", "humidity": "the humidity sensor found in the area",
    "motion": "the motion sensors found in the area", "tile_doors": "the door sensors found in the area", "tile_windows": "the window sensors found in the area", "openings": "every door, window and garage door sensor that is not hidden",
    "tile_players": "the media players found in the area", "people": "every person", "climate_main": "the first heating thermostat that is not hidden", "climate_acs": "the air conditioners that are not hidden", "lock_entities": "every lock that is not hidden", "alarm_entity": "the first alarm panel that is not hidden", "ev_cars": "the cars found by device", "ev_chargers": "the chargers found by device", "weather": "the weather source with the most detailed forecast", "players": "the players found", "main": "the main player (carousel)",
    "devices": "the devices shown by default", "dial_player": "the main player of the room's carousel", "light_group": "the main light group the generator picks", "tile_lights": "the lights the room tile counts", "openings_hidden": "doors of devices (a 3D printer, a fridge)", "safety_classes": "smoke, water leak, gas and carbon monoxide", "home_power": "calculated from the grid, solar and battery power of the Energy dashboard", **{k: "the Energy dashboard sensor" for k in ("grid_import_power", "grid_export_power", "solar_power", "home_daily", "grid_import_daily", "grid_cost_daily", "solar_daily", "price", "tariff_level", "gas_daily", "gas_price", "battery_power", "battery_soc")}}
NOT_SHOWN: dict[str, str] = {   # automatic, but only the generator can compute it
    "dial_player": "the main player of the main screen carousel",
    }
NO_DEFAULT = {   # nothing is used when empty: the field shows empty
    "extra", "featured_lights", "appliances", "cameras", "snapshot_camera", "vacuum", "climate_details", "outdoor_temperature", "outdoor_humidity", "tts_players", "tts_hint", "tts_engine", "tts_language", "tts_voice", "tts_script",
    "exclude", "outside_group", "critical_group", "opening_kind", "ignore_devices", "ignore_patterns", "alert_exclude", "assist_pipeline", "cost_entities", "cost_name", "price_title", "group_ignore", "music_assistant_entry",
    "select_entity", "hidden_players", "theme", "room_lights_script", "currency", "title", "url_path", "icon_", "headers", "idle_art", "input_icon", "input_source", "twin", "watermark",
    "presets", "rooms", "floors", "room", "owners", "person_owners", "see_all_users", "group_ignore", "ev_names", "card_control", "card_hide", "fav_sonos_entity", "card_extra", "fav_ma_entity", "location_areas"}


_PICKS: tuple[Any, Any] = (None, None)   # (snapshot, picks), replaced as a whole: an executor job and the event loop both use it


def picks(snap) -> dict:
    """What the generator picks when nothing is chosen (main light group, the lights of a tile, the doors entity, the safety classes): the forms show it.
    This runs the whole generator: call it in an executor job (flows: `_prime`; edit calls: ws._seed_picks hands over the last generation's picks)."""
    global _PICKS
    sid, v = _PICKS
    if sid is not snap:
        try:
            from .engine.generator import generate
            v = generate(snap, resolve(snap, {}))["picks"]
        except Exception:  # noqa: BLE001 - never block a form on this
            v = {"rooms": {}, "home": {}}
        _PICKS = (snap, v)
    return v


def room_auto(snap, rid, o=None) -> dict:
    """What a room uses when nothing is stored: shown in the fields themselves (name, icon, temperature and humidity sensor)."""
    a = next((x for x in snap.get("areas", []) if x["area_id"] == rid), {})
    P = (resolve(snap, {}).get("rooms") or {}).get(rid) or {}
    pk = picks(snap)["rooms"].get(rid) or {}
    try: dp = (carousel_view(snap, o or {}, rid) or {}).get("main") or ""   # the player the two-finger volume control uses: the main player of the room's carousel
    except Exception: dp = ""
    return {"name": a.get("name") or rid, "icon": a.get("icon") or "", "temperature": P.get("temperature") or "", "humidity": P.get("humidity") or "", "light_group": pk.get("light_group") or "", "dial_player": dp}


def room_fields(snap, rid, r, o=None) -> dict:
    groups = sorted(device_groups(snap, rid), key=lambda g: (g[1].endswith(HIDDEN_NOTE), g[1].lower()))   # hidden in Home Assistant last
    cand, shown = _room_state(snap, rid, r)
    R = {**ROOM, **r}; A = room_auto(snap, rid, o)
    cur = lambda k: R[k] if R[k] not in (None, "") else (A[k] if R[k] is None else None)   # stored, else the automatic one; "" = none on purpose
    return {
        _opt("name", R["name"] or A["name"]): TEXT, _opt("icon", R["icon"] or A["icon"]): ICON,
        vol.Optional("devices", default=device_ticked(snap, rid, r)): choice([(k, l) for k, l, _ in groups], multiple=True, mode=sel.SelectSelectorMode.DROPDOWN),
        _opt("extra", R["extra"]): ent(multiple=True),
        _opt("temperature", cur("temperature")): ent("sensor", device_class="temperature"), _opt("humidity", cur("humidity")): ent("sensor", device_class="humidity"),
        _opt("light_group", None if R["light_group"] == "" else R["light_group"] or A["light_group"] or None): ent("light"),
        _opt("featured_lights", R["featured_lights"]): ent("light", multiple=True),
        vol.Optional("dial", default=R["dial"] is not False): BOOL, _opt("dial_player", R["dial_player"] or A["dial_player"] or None): ent("media_player"),   # the two-finger volume dial in this room's pop-up
        _opt("owners", R["owners"]): ent("person", multiple=True),   # Belongs to: empty = everyone; else these persons, the administrators and the users who see everything
    }


def room_apply(snap, rid, r, u, o=None) -> dict:
    """Submitted room form (every field, cleared = None) -> new room options."""
    u = dict(u); r = dict(r or {})
    cand, shown0 = _room_state(snap, rid, r)
    ticked0 = device_ticked(snap, rid, r)
    shown = u.pop("entities", None) if "entities" in u else shown0   # (no entity list in the form any more: cards are shown / hidden / moved in edit mode)
    shown = shown or []
    if shown != shown0:   # entity list edited: hide the unticked ones of the shown devices
        defh = [e for e in candidates(snap, rid) if default_hidden(snap, e)]
        keep = [e for e in (r["hidden"] if r.get("hidden") is not None else defh) if e not in cand]
        hidden = keep + [e for e in cand if e not in shown]
        if sorted(hidden) == sorted(defh): r.pop("hidden", None)
        else: r["hidden"] = hidden
        if shown != [e for e in cand if e in shown] or r.get("order"): r["order"] = shown + [e for e in u.get("extra") or [] if e not in shown]
    if "devices" in u:
        r = apply_devices(snap, rid, r, u.pop("devices") or [], before=ticked0)
    A = room_auto(snap, rid, o)
    lg_none = "light_group" in u and u["light_group"] in EMPTY and (bool(A["light_group"]) or r.get("light_group") == "")   # cleared while a group is found = no main light group on purpose ("")
    for k in ("name", "icon", "light_group", "dial_player"):   # the shown automatic value stored nothing; the same value again = automatic
        if k in u and u[k] == A[k]: u[k] = None
    for k in ("temperature", "humidity"):   # the found sensor = automatic; cleared when one was found = none on purpose ("")
        if k not in u: continue
        if A[k] and u.get(k) == A[k]: u[k] = None; r.pop(k, None)
        elif A[k] and u.get(k) in (None, ""): u[k] = ""
        elif u.get(k) in (None, "") and r.get(k) == "": u[k] = ""
    r = _store(r, u, ROOM)
    for k in ("temperature", "humidity"):
        if u.get(k) == "": r[k] = ""
    if lg_none: r["light_group"] = ""
    return r


SECTIONS = [("header", "Room header"), ("tts", "Announce field"), ("scenes", "Scenes"), ("media", "Media player"), ("light", "Lights"), ("fans", "Fans"), ("other", "Devices"),
            ("cameras", "Cameras"), ("motion", "Motion"), ("curtains", "Shutters"), ("openings", "Doors and windows"), ("climate", "Climate"), ("appliances", "Appliances"), ("sensors", "Sensors"), ("switches", "Switches")]   # appliances: where the generator puts them (above the sensors), so the x and a drag in edit mode accept the part


def room_details_fields(r) -> dict:
    R = {**ROOM, **r}
    return {
    }


SECTION_DEFAULT = [k for k, _ in SECTIONS]   # the standard order of the parts of a room pop-up


COLUMNS_AUTO = "auto"   # the Columns field's automatic choice: nothing stored (3 on wide screens, fewer on phones)


def room_layout_fields(r, width_default: str | None = None) -> dict:
    """Layout of this room: the headings, graphs and empty rooms (the order of the parts is its own list in the dialog).
    Width and Columns show what is used when nothing is stored: the general pop-up width, and Automatic."""
    R = {**ROOM, **r}
    return {
        vol.Optional("headers", default=R["headers"] != []): BOOL,   # show headings: on = the stored choice (all by default), off = none ([])
        vol.Optional("graphs", default=R["graphs"]): BOOL,
        _opt("popup_columns", R["popup_columns"] or COLUMNS_AUTO): choice([(COLUMNS_AUTO, "Automatic (3, fewer on phones)")] + [(str(n), str(n)) for n in (1, 2, 3, 4)]),
    }


def room_layout_unauto(u: dict, width_default: str | None) -> dict:
    """A submitted layout form: the automatic Width / Columns store nothing (they follow the general setting / the screen)."""
    u = dict(u)
    if u.get("popup_width") == width_default: u["popup_width"] = None
    if u.get("popup_columns") == COLUMNS_AUTO: u["popup_columns"] = None
    return u


def talk_fields(r) -> dict:
    """The talk field of a room pop-up (under its media player): shown or not, its text, the speakers it talks to."""
    return {vol.Optional("show_tts", default=r.get("show_tts", True)): BOOL,
            _opt("tts_hint", r.get("tts_hint")): TEXT, _opt("tts_players", r.get("tts_players")): ent("media_player", multiple=True)}


def talk_apply(r, u: dict | None) -> dict:
    """Store only what differs from automatic (None = Reset: the talk field as generated)."""
    r = dict(r)
    for k in ("show_tts", "tts_hint", "tts_players"): r.pop(k, None)
    u = u or {}
    if u.get("show_tts") is False: r["show_tts"] = False
    if (u.get("tts_hint") or "").strip(): r["tts_hint"] = u["tts_hint"].strip()
    if u.get("tts_players"): r["tts_players"] = list(u["tts_players"])
    return r


APPLIANCE_KEYS = ("entity", "name", "type", "icon", "color", "card", "hidden", "mode", "on_states", "threshold", "remaining", "finish", "progress")


def appliances_view(r, detected: list[dict]) -> list[dict]:
    """The chips of a room's Appliances section: the stored list (unset = the detected ones), then the detected ones not in it (off)."""
    stored = r.get("appliances")
    base = detected if stored is None else stored
    have = {a.get("entity") for a in base}
    out = [{**a, "shown": not a.get("hidden"), "detected": any(d["entity"] == a.get("entity") for d in detected)} for a in base if a.get("entity")]
    out += [{**d, "shown": False, "detected": True} for d in detected if d["entity"] not in have]
    for a in out: a.pop("hidden", None)
    return out


def appliances_apply(r, items: list | None) -> dict:
    """rooms.<r>.appliances from the chips (None = Back to detected: nothing stored). Hidden ones stay stored with hidden: true."""
    r = dict(r); r.pop("appliances", None)
    if items is None: return r
    out = []
    for a in items:
        if not isinstance(a, dict) or not a.get("entity"): continue
        x = {k: a[k] for k in APPLIANCE_KEYS if k in a and a[k] not in EMPTY and k != "hidden"}
        if a.get("shown") is False or a.get("hidden"): x["hidden"] = True
        if x.get("card") == "compact": x.pop("card")
        T = APPLIANCE_TYPES.get(x.get("type"))
        if T and T[1] and x.get("icon") == T[1]: x.pop("icon")   # the type's own icon and color are not stored: the type decides (Other has no icon of its own)
        if T and x.get("color") == T[2]: x.pop("color")
        if T: x.pop("threshold", None)   # the type sets the power threshold (no field for it): a new type brings its own
        out.append(x)
    r["appliances"] = out   # also [] (none): a choice, not detection
    return r


def section_default(r) -> list[str]:
    """The standard order of the parts of a room pop-up, with the user's own groups (heading + cards added in edit mode) before the doors / windows."""
    d = list(SECTION_DEFAULT); g = [k for k, _ in group_keys((r or {}).get("extra_cards"))]
    d[d.index("openings"):d.index("openings")] = g
    return d


def section_order_view(r) -> list[dict]:
    """The parts of the room pop-up in the order they are shown now."""
    names = {**dict(SECTIONS), **dict(group_keys(r.get("extra_cards")))}; cur = [k for k in (r.get("section_order") or []) if k in names]
    if cur and "cameras" not in cur: cur.insert(cur.index("other") + 1 if "other" in cur else len(cur), "cameras")   # an order stored before the Cameras part: after the devices (as the generator does)
    if cur and "climate" not in cur: cur.insert(cur.index("sensors") if "sensors" in cur else len(cur), "climate")   # an order stored before the Climate part: right above the sensors (as the generator does)
    own = r.get("heading_names") or {}   # a heading renamed in edit mode: its own name
    return [{"key": k, "label": own.get(k) or names[k]} for k in cur + [k for k in section_default(r) if k not in cur]]


APPLIANCES = sel.ObjectSelector(sel.ObjectSelectorConfig(multiple=True, label_field="entity", fields={
    "entity": {"label": "Running sensor", "required": True, "selector": {"entity": {"domain": "binary_sensor"}}},
    "icon": {"label": "Icon (empty: from the name)", "selector": {"icon": {}}},
    "color": {"label": "Color (empty: blue)", "selector": {"text": {}}},
    "finish": {"label": "Finish time sensor", "selector": {"entity": {"domain": "sensor"}}}}))


TILE_DEFAULTS = {"tile_doors": "door", "tile_windows": "window", "tile_players": "media_player"}   # field -> what discovery finds in the room
MOTION_CLASSES = ["motion", "occupancy", "presence"]


def tile_defaults(snap, rid, r) -> dict:
    """What the tile shows when the field is empty (found in the room): shown in the field, not stored."""
    found = room_entities(snap, rid, {**ROOM, **r})
    out = {k: list(found.get(cat) or []) for k, cat in TILE_DEFAULTS.items()}
    out["tile_lights"] = list((picks(snap)["rooms"].get(rid) or {}).get("tile_lights") or [])
    out["alert_exclude"] = list(found.get("media_player") or [])   # no alerts for: by default the room's players (a TV switched off is no alert)
    r = r or {}   # the motion sensors: found in the area; a legacy tile / pop-up split shows as one list (its union)
    out["motion"] = list(found.get("motion") or []) + [m for m in (r.get("tile_motion") or []) if m not in (found.get("motion") or [])]
    return out


def tile_fields(r, defaults: dict | None = None, rid: str | None = None) -> dict:
    """The room tile's indicators: the badge (motion, alert) and what the name line shows. Empty = found in the room (shown in the field)."""
    R = {**ROOM, **r}; d = defaults or {}
    cur = lambda k: R[k] if R[k] is not None else d.get(k)
    AREA_FIRST["id"] = rid
    try:
        return _tile_fields(R, cur)
    finally:
        AREA_FIRST["id"] = None


def _tile_fields(R, cur) -> dict:
    return {
        _opt("motion", cur("motion")): ent("binary_sensor", multiple=True, device_class=MOTION_CLASSES),
        _opt("alert_exclude", cur("alert_exclude")): ent(multiple=True),
        _opt("tile_doors", cur("tile_doors")): ent("binary_sensor", multiple=True), _opt("tile_windows", cur("tile_windows")): ent("binary_sensor", multiple=True),
        _opt("appliances", [{k: v for k, v in a.items() if v} for a in R["appliances"] or []]): APPLIANCES,
        _opt("tile_lights", cur("tile_lights")): ent("light", multiple=True), _opt("tile_players", cur("tile_players")): ent("media_player", multiple=True),
    }


def tile_apply(r, u, defaults: dict | None = None) -> dict:
    u = dict(u); r = dict(r or {}); d = defaults or {}
    if "appliances" in u:
        u["appliances"] = [{k: v for k, v in a.items() if v not in EMPTY} for a in u.get("appliances") or [] if isinstance(a, dict) and a.get("entity")] or None
    explicit = None
    if "motion" in u:   # the one motion list (tile badge and pop-up): the found sensors = automatic, anything else = explicit (also an empty list = none)
        m = list(u.pop("motion") or []); auto = sorted(m) == sorted(d.get("motion") or [])
        if not auto: explicit = m
        elif r.get("motion") is not None: r.pop("motion")   # back to the found sensors
        if explicit is not None: r.pop("tile_motion", None); r.pop("popup_motion", None)   # the one list replaces the legacy split
    xa = None
    if "alert_exclude" in u:   # no alerts for: the room's players = automatic, anything else = explicit (also an empty list = every device alerts)
        x = list(u.pop("alert_exclude") or []); r.pop("alert_players", None)   # the legacy player switch: the list replaces it
        if sorted(x) != sorted(d.get("alert_exclude") or []): xa = x
        else: r.pop("alert_exclude", None)
    none = [k for k in ("tile_doors", "tile_windows", "tile_lights", "tile_players") if k in u and not u[k] and d.get(k)]   # cleared while something is found = none on purpose (an empty list is stored)
    for k in ("tile_doors", "tile_windows", "tile_lights", "tile_players"):
        if k in u and (not u[k] or (r.get(k) is None and sorted(u[k]) == sorted(d.get(k) or []))): u[k] = None   # the shown default = found in the room, not stored
    out = _clean(_store(r, u, ROOM))
    out.update({k: [] for k in none})
    if explicit is not None: out["motion"] = explicit   # kept even when empty: none is not automatic
    elif r.get("motion") is not None: out["motion"] = r["motion"]
    if xa is not None: out["alert_exclude"] = xa
    return out


def room_details_apply(r, u) -> dict:
    u = dict(u); r = dict(r or {})   # a stored legacy `entry` (entrance layout) is kept as it is: it has no settings any more
    if "headers" in u:
        hdr = u.get("headers")
        if isinstance(hdr, bool): u["headers"] = (r.get("headers") or None) if hdr else []   # the switch: on keeps a stored subset (legacy), off = none
        else: u["headers"] = None if not hdr else [h for h in hdr if h != "none"]   # the legacy list: "none" = no headers at all ([])
    if "section_order" in u:
        dflt = section_default(r); so = [k for k in u.get("section_order") or [] if k in dflt]
        u["section_order"] = None if not so or so == dflt else so   # the standard order is not stored
    r = _store(r, u, ROOM)
    if u.get("headers") == []: r["headers"] = []
    return r


# ---- forms shared by the wizard / settings and the dashboard edit mode (ws.py): one set of option keys ----

MAX_GROUPS = 10


def floors_fields(snap, o, wizard: bool = False, floor: str | None = None) -> dict:
    """Room groups. With `floor`: that group's own dialog (name, icon, floors, extra rooms, rooms shown; their order is a
    drag list in the dialog). Without: the Rooms dialog = the order of the groups, a spare group to add one, and Reset."""
    view = floors_view(snap, o)
    only = next((i for i, f in enumerate(view) if f["name"] == floor), None) if floor else None
    fields = {}
    if only is not None:
        f = view[only]; k = "group_%d_" % (only + 1)
        fields[_opt(k + "name", f["name"])] = TEXT
        fields[_opt(k + "icon", f.get("icon"))] = ICON
        fields[_opt(k + "floors", f.get("floors"))] = floor_chips()
        fields[_opt(k + "extra", f.get("extra"))] = area_chips()
        fields[_opt(k + "rooms", f["areas"])] = area_chips()
        if f["rule"]: fields[vol.Optional(k + "hidden", default=bool(f.get("hidden")))] = BOOL   # the whole group off the dashboard
        if f["rule"]: fields[_opt(k + "owners", f.get("owners"))] = ent("person", multiple=True)   # Belongs to (a group of your own; Other has no rule to keep it)
        return fields
    for i in range(len(view)):   # the groups already there: only their order here
        if len(view) > 1: fields[vol.Optional("group_%d_position" % (i + 1), default=i + 1)] = num(1, len(view))
    if len(view) < MAX_GROUPS:   # a spare group to add one
        k = "group_%d_" % (len(view) + 1)
        fields[_opt(k + "name", "")] = TEXT; fields[_opt(k + "icon", None)] = ICON
        fields[_opt(k + "floors", None)] = floor_chips(); fields[_opt(k + "extra", None)] = area_chips(); fields[_opt(k + "rooms", [])] = area_chips()
    if o.get("floors"): fields[vol.Optional("reset", default=False)] = BOOL
    return fields


def floors_apply(snap, o, u) -> tuple[dict, dict]:
    """-> (new options, errors). Only the groups in u change."""
    view = floors_view(snap, o); rows = {}
    for i in range(MAX_GROUPS):
        k = "group_%d_" % (i + 1)
        if not any(x.startswith(k) for x in u): continue   # a group with no field sent stays as it is
        if i >= len(view) and not any(u.get(k + x) for x in ("rooms", "floors", "extra")): continue   # spare group left empty
        v = view[i] if i < len(view) else {}
        get = lambda f, d: u[k + f] if k + f in u else d   # a field not sent keeps the group's current value (the edit mode sends only what changed)
        pos = u.get(k + "position")
        rows[i] = {"name": get("name", v.get("name")), "icon": get("icon", v.get("icon")), "floors": list(get("floors", v.get("floors")) or []),
                   "extra": list(get("extra", v.get("extra")) or []), "areas": list(get("rooms", v.get("areas")) or []),
                   "position": int(pos) if pos and int(pos) != i + 1 else None}
        if k + "hidden" in u: rows[i]["hidden"] = bool(u[k + "hidden"])
        if k + "owners" in u: rows[i]["owners"] = list(u[k + "owners"] or [])
    o2, err = apply_groups(snap, o, rows, reset=bool(u.get("reset")))
    if err: return o, {"base": err}
    return o2, {}


def default_players(snap, o):
    return _default_players(snap, o, resolve(snap, o)["rooms"])


def media_fields(snap, o, wizard: bool, has_ma: bool) -> dict:
    m = o.get("media") or {}
    cur = [p["entity"] for p in resolve(snap, o)["media"]["players"]]   # the shown players (stored ones + newly found ones; excluded / hidden ones are not in it)
    fields = {_opt("players", cur): ent("media_player", multiple=True)}
    if not wizard:
        fields[_opt("group_ignore", m.get("group_ignore"))] = ent("media_player", multiple=True)
        if has_ma or m.get("music_assistant_entry"):
            fields[_opt("music_assistant_entry", m.get("music_assistant_entry"))] = sel.ConfigEntrySelector(sel.ConfigEntrySelectorConfig(integration="music_assistant"))
        if has_ma or m.get("keep_playing"):   # the Sonos cards integration adds similar songs to a Sonos that plays Apple Music itself (default off)
            fields[vol.Optional("keep_playing", default=bool(m.get("keep_playing")))] = BOOL
        fields[vol.Optional("tap_to_seek", default=bool(m.get("tap_to_seek")))] = BOOL
    return fields


def media_apply(snap, o, u) -> dict:
    """The Players field: the picked players are shown in that order; every other known or found player stays in the list, hidden
    (so it keeps its settings and does not come back as a new player)."""
    o = copy.deepcopy(o); m = o.setdefault("media", {})
    full = known_players(snap, o)
    cur = [p["entity"] for p in full if not p.get("hidden")]
    pick = u.get("players") or []
    if (m.get("players") is None and pick == cur) or pick != cur or any(p.get("new") for p in full):
        by = {p["entity"]: {k: v for k, v in p.items() if k not in ("new", "hidden")} for p in full}
        m["players"] = [by.get(e) or {"entity": e, "type": guess_type(snap, e)} for e in pick] + [{**by[e], "hidden": True} for e in by if e not in pick]
        C = m.get("carousel") or {}
        if C.get("main") and C["main"] not in pick: C.pop("main")
        if C.get("players"):
            C["players"] = [e for e in C["players"] if e in pick]
            if not C["players"]: C.pop("players")
        if "carousel" in m and not C: m.pop("carousel")
    o["media"] = _store(m, {k: u.get(k) for k in ("group_ignore", "music_assistant_entry", "keep_playing", "tap_to_seek") if k in u}, {"keep_playing": False, "tap_to_seek": False})
    if not o["media"]: o.pop("media")
    return o


def known_players(snap, o) -> list[dict]:
    """Every player with its settings as stored, then the newly found ones (new: True) as resolve adds them; hidden ones flagged."""
    M = resolve(snap, o)["media"]; hid = set(M.get("hidden_players") or [])
    stored = {p["entity"]: p for p in (o.get("media") or {}).get("players") or []}
    out = [dict(stored.get(p["entity"]) or {"entity": p["entity"], "type": p["type"]}) for p in M["players"]]   # a found one: only its kind (room, hash ... stay derived)
    out += [dict(stored.get(e) or {"entity": e, "type": guess_type(snap, e)}, hidden=True) for e in M.get("hidden_players") or [] if e not in {p["entity"] for p in out}]
    for p in out:
        if p["entity"] in hid: p["hidden"] = True
        if p["entity"] not in stored: p["new"] = True
    return out


BEHAVIOURS = [("playing", "The player that is playing"), ("select", "The same player on every screen"), ("manual", "The main player")]
CAROUSEL_KEYS = ("enabled", "players", "main", "behaviour", "select_entity", "loop")


def carousel_view(snap, o, rid=None, cfg=None) -> dict:
    """A carousel's settings with their defaults: the Home one (rid None) or a room pop-up's."""
    P = resolve(snap, o); M = P["media"]
    if rid is None:
        return home_carousel({**M, "carousel": cfg if cfg is not None else (o.get("media") or {}).get("carousel") or {}}, set(snap.get("states") or {}) or None)
    rp = room_entities(snap, rid, P["rooms"][rid])["media_player"] if rid in P["rooms"] else []
    return room_carousel(M, M["carousel"], rp, cfg if cfg is not None else ((o.get("rooms") or {}).get(rid) or {}).get("carousel"), view=True)


def carousel_fields(snap, o, rid=None) -> dict:
    """Media players dialog of one carousel (edit mode) and wizard step 4 (the Home carousel)."""
    v = carousel_view(snap, o, rid); f = {}
    if rid is not None: f[vol.Optional("enabled", default=v["enabled"])] = BOOL
    f[_opt("players", v["players"])] = ent("media_player", multiple=True, reorder=True)
    f[_opt("main", v["main"])] = ent("media_player")
    f[vol.Optional("behaviour", default=v["behaviour"])] = choice(BEHAVIOURS)
    f[_opt("select_entity", v["select_entity"])] = ent(["input_select", "select"])
    f[vol.Optional("loop", default=v.get("loop", True))] = BOOL
    hid = resolve(snap, o)["media"].get("hidden_players") or []
    f[_opt("hidden_players", hid)] = ent("media_player", multiple=True)   # the hidden players: remove one to show it again
    if rid is None:   # Home: which players may be on Home at all (automatic = the ground floor); stored as media.home_players
        P = resolve(snap, o); M = P["media"]; stored = (o.get("media") or {}).get("home_players")
        rn = lambda e: next((a.get("name") for a in snap.get("areas") or [] if a["area_id"] == next((p.get("room") for p in M["players"] if p["entity"] == e), None)), None)
        opts = sorted([(p["entity"], (rn(p["entity"]) + ": " if rn(p["entity"]) else "") + str(snap["states"].get(p["entity"], {}).get("attributes", {}).get("friendly_name") or p["entity"])) for p in M["players"]], key=lambda x: x[1].lower())
        f[vol.Optional("home_auto", default=stored is None)] = BOOL
        f[vol.Optional("home_players", default=list(M.get("home_eligible") or []))] = choice(opts, multiple=True)
    if rid is not None: f[vol.Optional("reset", default=False)] = BOOL   # back to automatic: all (shown) players of the room
    return f


def carousel_apply(snap, o, rid, u) -> dict:
    """Submitted carousel form -> options. Only what differs from the defaults is stored (each key against the defaults
    that follow from the keys before it); keys not in the form keep their stored value."""
    o = copy.deepcopy(o); m = o.get("media") or {}
    rooms = o.get("rooms") or {}
    if rid is None and ("home_auto" in u or "home_players" in u):   # Players on Home: automatic (the ground floor) stores nothing, else the ticked list
        u = dict(u); auto = u.pop("home_auto", None); hp = u.pop("home_players", None)
        if auto is False: m["home_players"] = list(hp or [])
        elif auto: m.pop("home_players", None)
        o["media"] = m
    stored = dict((m.get("carousel") if rid is None else (rooms.get(rid) or {}).get("carousel")) or {})
    hidden_now = set(resolve(snap, o)["media"].get("hidden_players") or []); hid_after = hidden_now
    newp = [p for p in resolve(snap, o)["media"]["players"] if p.get("new")]
    if newp and m.get("players"):   # players found since the list was stored: saving this dialog stores them (the New player note goes)
        m["players"] = m["players"] + [{"entity": p["entity"], "type": p["type"]} for p in newp]; o["media"] = m
    if "hidden_players" in u or u.get("reset"):
        if u.get("hidden_players") is not None:
            want = hid_after = set(u["hidden_players"])
            mp = m.get("players")
            if mp is None: mp = m["players"] = found_players(snap, default_players(snap, o))
            for p in mp:
                if p["entity"] in want: p["hidden"] = True
                elif p["entity"] in hidden_now: p.pop("hidden", None)
            for e in want - {p["entity"] for p in mp}: mp.append({"entity": e, "type": guess_type(snap, e), "hidden": True})
            o["media"] = m
    if u.get("reset") and rid is not None:
        u = {k: v for k, v in u.items() if k not in CAROUSEL_KEYS}; stored = {}
    pick = list(u.get("players") or [])
    for i, e in enumerate(stored.get("players") or []):   # a hidden player keeps its place in the stored list (the dialog only shows the shown ones)
        if e in hid_after and e not in pick and "players" in u: pick.insert(min(i, len(pick)), e)
    if u.get("main") and pick and u["main"] not in pick: pick.insert(0, u["main"])
    vals = {**{k: stored.get(k) for k in CAROUSEL_KEYS}, **{k: u[k] for k in CAROUSEL_KEYS if k in u}}
    if "players" in u: vals["players"] = pick
    new: dict = {}
    for k in CAROUSEL_KEYS:
        if k == "enabled" and rid is None: continue
        v = vals.get(k)
        if v in EMPTY or v == carousel_view(snap, o, rid, cfg=new).get(k, True if k == "loop" else None): continue
        new[k] = v
    if rid is None:
        m = o.setdefault("media", {})
        if new: m["carousel"] = new
        else: m.pop("carousel", None)
    else:
        r = rooms.setdefault(rid, {})
        if new: r["carousel"] = new
        else: r.pop("carousel", None)
        if not r: rooms.pop(rid)
        if rooms: o["rooms"] = rooms
        else: o.pop("rooms", None)
    pl = (o.get("media") or {}).get("players")
    if pl is not None:   # players from the carousel that have no settings yet get them (their kind guessed)
        have = {p["entity"] for p in pl}
        for e in (new.get("players") or []) + ([new["main"]] if new.get("main") else []):
            if e not in have: pl.append({"entity": e, "type": guess_type(snap, e)}); have.add(e)
    if not o.get("media"): o.pop("media", None)
    return o


MIC_NUMBERS = (("intercom_max", 60, 5, 300, 1), ("intercom_auto_send", 1.5, 0, 10, 0.5), ("intercom_wait", 5, 0, 30, 1))   # (key, card default, min, max, step): recording limit, silence that sends it, wait for the first word


def home_fields(snap, h, details: bool) -> dict:
    """The Home column: wizard step 5 (details=False) and the Home column dialog in edit mode (details=True)."""
    st = snap["states"]
    people0 = sorted(e for e in st if e.startswith("person."))
    weather0 = default_weather(st)
    f = {
        _opt("people", h.get("people", people0)): ent("person", multiple=True),
        _opt("weather", h.get("weather", weather0)): ent("weather"),
        **({_opt("cameras", (h.get("cameras_popup") or {}).get("cameras")): ent("camera", multiple=True)} if not (h.get("cameras_popup") or {}).get("cards") else {}),
        _opt("snapshot_camera", h.get("snapshot_camera")): ent("camera"),
        **({_opt("vacuum", (h.get("vacuum") or {}).get("entity")): ent("vacuum")} if any(e.startswith("vacuum.") for e in st) else {}),
    }
    if details:
        t = effective_home(snap, h).get("tts") or {}   # nothing stored: the detected speakers (the same default the dashboard uses)
        f.update({
            vol.Optional("person_popups", default=h.get("person_popups", True)): BOOL,
            vol.Optional("place_lookup", default=h.get("place_lookup", False)): BOOL,   # the town of an away person looked up online (sensor.py PlaceSensor): off by default
            vol.Optional("snapshot_interval", default=h.get("snapshot_interval", 30)): num(5, 600),
            vol.Optional("snapshot_fit", default=h.get("snapshot_fit", "cover")): choice([("cover", "Fill the tile (crop the edges)"), ("contain", "Show the whole picture")]),
            _opt("outdoor_temperature", h.get("outdoor_temperature")): ent("sensor", device_class="temperature"),
            _opt("outdoor_humidity", h.get("outdoor_humidity")): ent("sensor", device_class="humidity"),
            **climate_fields(snap, h),
            _opt("tts_players", t.get("players")): ent("media_player", multiple=True), _opt("tts_hint", t.get("hint")): TEXT,
            _opt("tts_engine", t.get("engine")): ent("tts"), _opt("tts_language", t.get("language")): TEXT, _opt("tts_voice", t.get("voice")): TEXT,
            _opt("tts_script", t.get("script")): ent("script"),
            vol.Optional("tts_intercom", default=t.get("intercom", True)): BOOL,
            **{vol.Optional("tts_" + k, default=t.get(k, d)): num(lo, hi, st) for k, d, lo, hi, st in MIC_NUMBERS},
        })
    return f


NONE_KEYS = ("people", "weather", "alarm", "locks")   # Home keys where a stored empty value means none on purpose, not automatic


def _clean_home(h):
    keep = {k: h[k] for k in NONE_KEYS if h.get(k) in ("", [])}
    if "weather" in h and h["weather"] is None: keep["weather"] = ""   # the setup wizard uses None
    return {**_clean(h), **keep}


def home_apply(snap, h, u) -> dict:
    """Submitted Home form (the keys of the form shown, cleared = None) -> new home options."""
    st = snap["states"]; h = copy.deepcopy(h or {}); u = dict(u)
    people0 = sorted(e for e in st if e.startswith("person."))
    weather0 = default_weather(st)
    has_vac = "vacuum" in u; vac = u.pop("vacuum", None)
    has_al = "alerts" in u; al = u.pop("alerts", True); has_as = "assist" in u; asi = u.pop("assist", False)
    if "cameras" in u:
        cp = _store(h.get("cameras_popup") or {}, {"cameras": u.pop("cameras") or []})
        u["cameras_popup"] = cp or None
    none = {k: e for k, e, auto in (("people", [], people0), ("weather", "", weather0)) if k in u and u[k] in EMPTY and auto}   # cleared while something is found = none on purpose (stored empty), not automatic
    if "people" not in h and sorted(u.get("people") or []) == people0: u["people"] = None   # = discovery, not stored
    if "weather" not in h and u.get("weather") == weather0: u["weather"] = None
    if "tts_players" in u and "players" not in (h.get("tts") or {}) and sorted(u["tts_players"] or []) == default_tts_players(snap): u["tts_players"] = None   # the shown default stores nothing
    h = climate_apply(snap, h, {k: u.pop(k) for k in list(u) if k in CLIMATE_KEYS})
    if u.get("tts_intercom") is True: u["tts_intercom"] = None   # the shown default (microphone button on) stores nothing
    for k, d, *_ in MIC_NUMBERS:
        if u.get("tts_" + k) == d: u["tts_" + k] = None
    for pre, sec in (("tts_", "tts"),):
        part = {k[len(pre):]: u.pop(k) for k in list(u) if k.startswith(pre)}
        if part:
            h[sec] = _store(h.get(sec) or {}, part)
            if not h[sec]: h.pop(sec)
    h2 = _store(h, u, {"person_popups": True, "place_lookup": False, "snapshot_interval": 30, "snapshot_fit": "cover"})
    if has_vac: h2["vacuum"] = _store(h2.get("vacuum") or {}, {"entity": vac})
    if has_al: h2["alerts"] = _store(h2.get("alerts") or {}, {"enabled": al}, {"enabled": True})
    if has_as: h2["assistant"] = _store(h2.get("assistant") or {}, {"enabled": asi}, {"enabled": assistant_card_available(snap)})   # the default is on when HA has Assist: an explicit off is stored
    return {**_clean_home(h2), **none}


# ---- global settings: the edit-mode Settings dialog (ws.py); not tied to one room / section / pop-up ----

SETTINGS = [("general", "General"), ("style", "Style"), ("colors", "Colors"), ("behaviour", "Dashboard behaviour"), ("tabs", "Domain tabs")]


SAFETY_NETS = ("slider_guard", "lazy_load", "resume_blur", "warmup", "chip_placement")   # always on in edit mode; the switches are only in the integration settings (Configure)


def settings_fields(o, sec, themes=(), edit=False, users=()) -> dict:   # edit: the edit-mode Settings dialog (without the safety nets)
    g = (o or {}).get("general") or {}; G = {**GENERAL, **g}
    if sec == "general":
        return {
            _opt("title", G["title"]): TEXT, _opt("url_path", G["url_path"]): TEXT, _opt("icon", G["icon"]): ICON,
            vol.Optional("show_in_sidebar", default=G["show_in_sidebar"]): BOOL, vol.Optional("require_admin", default=G["require_admin"]): BOOL, vol.Optional("admin_edit", default=G["admin_edit"]): BOOL,
            _opt("room_lights_script", G["room_lights_script"]): ent("script"), vol.Optional("strip_area_names", default=G["strip_area_names"]): BOOL, vol.Optional("detect_appliances", default=G.get("detect_appliances", True)): BOOL, vol.Optional("home_items_in_rooms", default=bool(G["home_items_in_rooms"])): BOOL,
            vol.Optional("sensor_graph_hours", default=G["sensor_graph_hours"]): num(0, 168),
            _opt("currency", G["currency"]): TEXT,
            _opt("see_all_users", G["see_all_users"]): choice(list(users) or [(u, u) for u in G["see_all_users"]], multiple=True, custom=True),   # users (not administrators) who see every room and group; users = (id, name)
            vol.Optional("haptics", default=bool(G["haptics"])): BOOL,   # one switch, shown here (it is still a behaviour key read by frontend/yadash-behaviour.js, stored in general.haptics)
        }
    if sec == "style":
        preset = next((k for k, v in BG_CSS.items() if v == current(G.get("background"))), "custom" if G.get("background") not in ("", "none") else "none")
        bgs = BACKGROUNDS + ([("custom", "Custom")] if preset == "custom" else [])
        dk = G.get("background_dark") or ""
        dpreset = "same" if dk in ("", "same") else next((k for k, v in BG_CSS.items() if v == current(dk)), "none" if dk == "none" else "custom")
        return {
            _opt("theme", G["theme"]): choice([("none", "None (each user's own theme)")] + [(t, t) for t in themes], custom=True),
            vol.Optional("background_preset", default=preset): choice([b for b in bgs if b[0] not in DARK_ONLY or b[0] == preset]),   # each picker lists what suits its mode (the one in use always shows)
            vol.Optional("background_dark_preset", default=dpreset): choice([("same", "Same as light mode")] + [b for b in bgs if b[0] not in LIGHT_ONLY or b[0] == dpreset]),
            vol.Optional("autohide_header", default=G["autohide_header"]): BOOL,
            vol.Optional("max_columns", default=G["max_columns"]): num(1, 4), vol.Optional("tile_columns", default=G["tile_columns"]): num(3, 12, 3),   # Home-level; the pop-up width is per room
        }
    if sec == "colors":   # the "on" color per type: tile icon and glow (frontend: glass.js yadash-glow; engine: Bubble buttons); the default is marked
        opts = lambda k: [(c, c.replace("-", " ").capitalize() + (" (default)" if c == GENERAL[k] else "")) for c in UI_COLORS]
        return {vol.Optional(k, default=G.get(k) if G.get(k) in UI_COLORS else GENERAL[k]): choice(opts(k)) for k in ("color_switch", "color_fan", "color_lock", "color_cover", "color_vacuum", "color_motion", "color_opening", "color_binary")} | {
            vol.Optional("glow_strength", default=int(G.get("glow_strength", 25))): sel.NumberSelector(sel.NumberSelectorConfig(min=0, max=100, step=5, mode=sel.NumberSelectorMode.SLIDER))}   # one strength for all glows
    if sec == "behaviour":   # frontend/yadash-behaviour.js; the dial's players per room are in the room settings
        f = {vol.Optional(k, default=bool(G[k])): BOOL for k in BEHAVIOUR if k != "haptics" and not (edit and k in SAFETY_NETS)}   # haptics is in General
        f.update({_opt("dial_player", G["dial_player"] or None): ent("media_player"), vol.Optional("dial_turn", default=G["dial_turn"]): num(45, 720, 15)})
        if not edit: f.update({vol.Optional("side_channel", default=bool(G["side_channel"])): BOOL, vol.Optional("side_port", default=G["side_port"]): num(1, 65535)})   # needs a restart: integration settings only
        return f
    if sec == "tabs":   # engine/domain_tabs.py: on/off, and which domains get a tab, in this order
        from .engine.domain_tabs import DOMAINS
        return {vol.Optional("domain_tabs", default=bool(G["domain_tabs"])): BOOL,
                vol.Optional("tab_domains", default=[d for d in G["tab_domains"] if d in DOMAINS]): choice([(d, t) for d, (t, _i) in DOMAINS.items()], multiple=True)}
    return {}


def settings_apply(o, sec, u, themes=()) -> dict:
    """Submitted values of one settings section -> new options (only the keys of that section change)."""
    o = copy.deepcopy(o or {}); g = o.get("general") or {}; G = {**GENERAL, **g}; u = dict(u)
    keys = {k.schema for k in settings_fields(o, sec, themes)}
    u = {k: u.get(k) for k in keys if k in u}
    if "background_preset" in u:
        bg = u.pop("background_preset")
        u["background"] = G.get("background") if bg == "custom" else BG_CSS.get(bg or "", "none")   # "none" is stored: an empty value would bring back the default (Light beam)
    if "background_dark_preset" in u:
        bg = u.pop("background_dark_preset")
        u["background_dark"] = "same" if bg == "same" else G.get("background_dark") if bg == "custom" else BG_CSS.get(bg or "", "none")
    g = _store(g, u, GENERAL)
    if g: o["general"] = g
    else: o.pop("general", None)
    return o


# ---- Reset to defaults: clears the overrides made in the UI; stored legacy / personal keys are never touched ----

ROOM_KEEP = ("pet", "badge_first", "blinds", "always", "simple_covers", "camera_card", "popup_padding", "light_subgroups", "tile_motion", "popup_motion", "motion_group")
GENERAL_KEEP = ("title", "url_path", "icon", "first_header_margin", "device_location", "location_entity", "room_sensor",
                "alert_sensors", "autohide_users", "see_all_users", "color_presets")
VACUUM_PERSONAL = ("map_card", "mode_select", "map_select", "maps")
RESET_LIST = ["Rooms: devices, names, tile and layout settings, extra rooms", "Room groups (back to the floors of Home Assistant)", "Media players and carousels",
              "Main screen sections (shown or hidden, sensors, alerts, voice assistant, energy)", "Style, general settings and presets"]


def reset_room(r: dict, remove_cards: bool = False) -> dict:
    keep = list(ROOM_KEEP) + ([] if remove_cards else ["extra_cards"])
    if not remove_cards and r.get("appliance_cards"):
        keep.extend(("appliances", "appliance_cards"))
    return {k: v for k, v in (r or {}).items() if k in keep}


def reset_all(o: dict, remove_cards: bool = False) -> dict:
    """Everything made in the UI back to automatic; the name and address, stored legacy keys and (unless asked) own cards stay."""
    o = copy.deepcopy(o or {}); out: dict[str, Any] = {}
    g = {k: v for k, v in (o.get("general") or {}).items() if k in GENERAL_KEEP or k.startswith("text_")}
    if g: out["general"] = g
    rooms = {rid: reset_room(r, remove_cards) for rid, r in (o.get("rooms") or {}).items()}
    rooms = {k: v for k, v in rooms.items() if v}
    if rooms: out["rooms"] = rooms
    h = o.get("home") or {}; hk: dict[str, Any] = {}
    if h.get("lock"): hk["lock"] = h["lock"]
    v = h.get("vacuum") or {}
    if any(v.get(k) for k in VACUUM_PERSONAL): hk["vacuum"] = v
    if not remove_cards:
        pops = {k: {"cards": p["cards"]} for k, p in (h.get("popups") or {}).items() if p.get("cards")}
        if pops: hk["popups"] = pops
        if h.get("extra_cards"): hk["extra_cards"] = h["extra_cards"]
    if hk: out["home"] = hk
    for k, v in o.items():   # everything else (access, unknown keys) stays
        if k not in ("general", "rooms", "home", "floors", "media"): out[k] = v
    advanced = out.get("advanced") or {}
    if remove_cards and isinstance(advanced.get("custom_popups"), list):
        kept = [card for card in advanced["custom_popups"] if not popup_definition_hash(card)]
        if kept: advanced["custom_popups"] = kept
        else: advanced.pop("custom_popups")
        if not advanced: out.pop("advanced")
    return out


POWER_KEYS = ("home_power", "grid_import_power", "grid_export_power", "solar_power", "home_daily", "grid_import_daily", "grid_cost_daily", "solar_daily", "price", "tariff_level", "gas_daily", "gas_price", "battery_power", "battery_soc")


POWER_DEFAULTS = {"price_hours": 24, "graph_hours": 24, "show_water": False, "use_sem": True}


def power_fields(p, auto: dict | None = None) -> dict:
    """Energy: the sensors (the ones from the Energy dashboard are shown) and what the Energy pop-up shows."""
    auto = auto or {}
    fields = {_opt(k, p[k] if p.get(k) is not None else auto.get(k)): ent("sensor") for k in POWER_KEYS}   # "" = none on purpose
    fields[_opt("cost_entities", p.get("cost_entities"))] = ent("sensor", multiple=True)
    fields[_opt("cost_name", p.get("cost_name"))] = TEXT
    fields[_opt("price_title", p.get("price_title"))] = TEXT
    fields[vol.Optional("price_hours", default=p.get("price_hours", 24))] = num(6, 48)
    fields[vol.Optional("graph_hours", default=p.get("graph_hours", 24))] = num(6, 168)
    fields[vol.Optional("show_water", default=bool(p.get("show_water")))] = BOOL   # the energy flow: water off by default (gas stays)
    fields[vol.Optional("use_sem", default=p.get("use_sem", True) is not False)] = BOOL   # SEM installed: its flow diagram and the SEM tab link (off: Home Assistant's own flow)
    return fields


# Home column sections: key -> (title, the Home form's fields; "power" = the energy sensors). Edit mode opens one of
# them for the card tapped; wizard step 5 shows the Home form as a whole.
LOCK_KEYS = ("lock_entities",)
ALARM_KEYS = ("alarm_entity",)


def default_alarm(snap) -> str | None:
    hidden = {e["entity_id"] for e in snap.get("entities", []) if e.get("hidden_by") or e.get("disabled_by")}
    return next((e for e in sorted(snap.get("states", {})) if e.startswith("alarm_control_panel.") and e not in hidden), None)


def default_locks(snap) -> list[str]:
    hidden = {e["entity_id"] for e in snap.get("entities", []) if e.get("hidden_by") or e.get("disabled_by")}
    return sorted(e for e in snap.get("states", {}) if e.startswith("lock.") and e not in hidden)


def lock_fields(snap, h) -> dict:
    """Locks: every visible lock is shown (as chips); remove or add."""
    return {_opt("lock_entities", h["locks"] if h.get("locks") is not None else default_locks(snap)): ent("lock", multiple=True)}


def lock_apply(snap, h, u) -> dict:
    h = copy.deepcopy(h)
    if "lock_entities" in u:
        v = list(u["lock_entities"] or [])
        if sorted(v) == sorted(default_locks(snap)): h.pop("locks", None)   # the visible locks = automatic, not stored
        else: h["locks"] = v   # anything else, also an empty list (none)
    return h


EV_KEYS = ("ev_cars", "ev_chargers", "ev_names")
def ev_names_selector(setups, climates=()):
    """A row per car: its name, its device tracker, its climate control, and (with more than one way to control charging) which one to use."""
    fields = {"battery": {"label": "Car (its battery sensor)", "required": True, "selector": {"entity": {"domain": "sensor", "device_class": "battery"}}},
              "owners": {"label": "Belongs to", "selector": {"entity": {"domain": "person", "multiple": True}}},
              "name": {"label": "Name", "selector": {"text": {}}},
              "tracker": {"label": "Location (device tracker, empty: automatic)", "selector": {"entity": {"domain": "device_tracker"}}},
              "climate": {"label": "Climate control (empty: automatic)", "selector": {"select": {"mode": "dropdown", "options": [{"value": e, "label": n} for e, n in climates] + [{"value": "none", "label": "None"}]}}}}
    if len(setups) > 1:
        fields["control"] = {"label": "Charging control (empty: automatic)", "selector": {"select": {"mode": "dropdown", "options": [{"value": s["id"], "label": s["label"]} for s in setups] + [{"value": "none", "label": "None"}]}}}
    return sel.ObjectSelector(sel.ObjectSelectorConfig(multiple=True, label_field="battery", fields=fields))


def ev_fields(snap, h) -> dict:
    """Electric cars: the cars found (by device) and the chargers are shown as chips; name, device tracker, climate control and charging control can be set per car."""
    E = h.get("ev") or {}
    cars = E["cars"] if E.get("cars") is not None else [c["battery"] for c in detect_cars(snap)]
    chs = E["chargers"] if E.get("chargers") is not None else [c["power"] for c in detect_chargers(snap) if c.get("power")]
    stored = {"owners": E.get("owners") or {}, "name": E.get("names") or {}, "tracker": E.get("trackers") or {}, "control": E.get("control") or {}, "climate": E.get("climates") or {}}
    rows = [{"battery": b, **{f: v[b] for f, v in stored.items() if b in v}} for b in {b: None for v in stored.values() for b in v}]
    return {_opt("ev_cars", cars): ent("sensor", multiple=True, device_class="battery"), _opt("ev_chargers", chs): ent("sensor", multiple=True, device_class="power"),
            _opt("ev_names", rows): ev_names_selector(charge_setups(snap), [(e, (snap["states"][e].get("attributes") or {}).get("friendly_name") or e) for e in climate_found(snap)])}


def ev_apply(snap, h, u) -> dict:
    h = copy.deepcopy(h); E = dict(h.get("ev") or {})
    found = {"cars": [c["battery"] for c in detect_cars(snap)], "chargers": [c["power"] for c in detect_chargers(snap) if c.get("power")]}
    for key, k in (("ev_cars", "cars"), ("ev_chargers", "chargers")):
        if key not in u: continue
        v = list(u[key] or [])
        if sorted(v) == sorted(found[k]): E.pop(k, None)   # the found ones = automatic, not stored
        else: E[k] = v   # anything else, also an empty list (none)
    if "ev_names" in u:
        rows = [r for r in (u["ev_names"] or []) if isinstance(r, dict) and r.get("battery")]
        for field, k in (("owners", "owners"), ("name", "names"), ("tracker", "trackers"), ("control", "control"), ("climate", "climates")):
            if field == "control" and len(charge_setups(snap)) < 2: continue   # the field is not shown: a stored choice stays
            v = {r["battery"]: r[field] for r in rows if r.get(field)}
            if v: E[k] = v
            else: E.pop(k, None)
    if E: h["ev"] = E
    else: h.pop("ev", None)
    return h


ALERT_DEFAULTS = {"enabled": True, "doors_tile": True, "battery_threshold": 20}
ALERT_KEYS = ("exclude", "ignore_devices", "ignore_patterns", "battery_threshold", "safety_classes")
DOOR_KEYS = ("openings", "outside_group", "critical_group", "openings_show_closed", "openings_hidden", "opening_kind")   # stored in home.alerts too (the Doors and windows section)
OPENING_KINDS = ("red", "orange", "inside")   # an exception per sensor: red / orange when open, or an inside door (never an alert)
GROUP = sel.EntitySelector(sel.EntitySelectorConfig(domain="binary_sensor", integration="group"))


CLIMATE_KEYS = ("climate_main", "climate_acs", "climate_details")
CLIMATE_CARDS = [("thermostat", "Thermostat"), ("mhi", "Air conditioner card (MHI)"), ("none", "Only custom cards")]
CLIMATE_ROWS = sel.ObjectSelector(sel.ObjectSelectorConfig(multiple=True, label_field="entity", fields={
    "entity": {"label": "Climate device", "required": True, "selector": {"entity": {"domain": "climate"}}},
    "name": {"label": "Name (empty: its own name)", "selector": {"text": {}}},
    "card": {"label": "Pop-up card", "selector": {"select": {"options": [{"value": v, "label": n} for v, n in CLIMATE_CARDS], "custom_value": True}}}}))


def climate_fields(snap, h) -> dict:
    """Climate: the main thermostat, the other devices (air conditioners...) as chips (found = shown, nothing stored), a name and pop-up card per device."""
    C = h.get("climate") or {}
    main, acs = climate_resolve(snap, C, home_car_climates(snap, h))   # a car's climate is in its car pop-up, not here
    dc = lambda e: climate_default_card(snap, e)   # the detected choice (MHI unit + card available) is shown as the default
    rows = ([{"entity": main, **{k: v for k, v in (("name", C.get("main_name")), ("card", C.get("main_card") or (dc(main) if dc(main) != "thermostat" else None))) if v}}] if main and (C.get("main_name") or C.get("main_card") or dc(main) != "thermostat") else []) + [
        {k: v for k, v in {**a, "card": a.get("card") or (dc(a["entity"]) if dc(a["entity"]) != "thermostat" else None)}.items() if k in ("entity", "name", "card") and v} for a in acs if any(k in a for k in ("name", "card")) or dc(a["entity"]) != "thermostat"]
    return {_opt("climate_main", main): ent("climate"), _opt("climate_acs", [a["entity"] for a in acs]): ent("climate", multiple=True), _opt("climate_details", rows): CLIMATE_ROWS}


def climate_apply(snap, h, u) -> dict:
    """Submitted climate keys -> home.climate (the found main / other devices = automatic = nothing stored; names and cards per device)."""
    if not u: return h
    h = copy.deepcopy(h); C = dict(h.get("climate") or {})
    cars = home_car_climates(snap, h); every = [e for e in climate_found(snap) if e not in cars]
    old_main, old_acs = climate_resolve(snap, C, cars)
    main = u["climate_main"] if "climate_main" in u else old_main
    if "climate_main" in u:
        if not main and (climate_default_main(snap, every) or C.get("main") == ""): C["main"] = ""; main = None   # cleared while one is found = none on purpose
        elif not main or main == climate_default_main(snap, every): C.pop("main", None)
        else: C["main"] = main
    ents = [e for e in (u["climate_acs"] or [] if "climate_acs" in u else [a["entity"] for a in old_acs]) if e != main]
    rows = {r["entity"]: r for r in (u.get("climate_details") or []) if isinstance(r, dict) and r.get("entity")} if "climate_details" in u else None
    prev = {a["entity"]: a for a in old_acs}
    new = []
    for e in ents:
        a = dict(prev.get(e) or {"entity": e})
        if rows is not None:
            for k in ("name", "card"):
                v = (rows.get(e) or {}).get(k)
                if v and not (k == "card" and v == climate_default_card(snap, e)): a[k] = v
                else: a.pop(k, None)
        new.append(a)
    if "climate_acs" in u or rows is not None or "climate_main" in u:
        auto = climate_default_acs(snap, main or climate_default_main(snap, every), every)
        if [a["entity"] for a in new] == auto and all(set(a) == {"entity"} for a in new): C.pop("acs", None)   # the found ones, nothing set on them: automatic
        else: C["acs"] = new   # also an empty list (none)
    if rows is not None:
        for k, sk in (("name", "main_name"), ("card", "main_card")):
            v = (rows.get(main) or {}).get(k)
            if v and not (k == "card" and v == climate_default_card(snap, main)): C[sk] = v
            else: C.pop(sk, None)
    if C: h["climate"] = C
    else: h.pop("climate", None)
    return h


HOME_SECTIONS = {
    "people": ("People", ("people", "person_popups", "place_lookup")), "weather": ("Weather", ("weather",)),
    "cameras": ("Cameras", ("cameras", "snapshot_camera", "snapshot_interval", "snapshot_fit")), "vacuum": ("Robot vacuum", ("vacuum",)), "ev": ("Electric cars", EV_KEYS), "locks": ("Locks", LOCK_KEYS), "alarm": ("Alarm", ALARM_KEYS), "alerts": ("Alerts", ALERT_KEYS), "doors": ("Doors and windows", DOOR_KEYS), "assist": ("Voice assistant", ("assist_pipeline",)),
    "talk": ("Announce field", ("tts_players", "tts_hint", "tts_engine", "tts_language", "tts_voice", "tts_script", "tts_intercom", "tts_intercom_max", "tts_intercom_auto_send", "tts_intercom_wait")), "climate": ("Climate", CLIMATE_KEYS),
    "outside": ("Outside", ("outdoor_temperature", "outdoor_humidity")), "power": ("Energy", None),
    "media": ("Media players", ()),   # the media carousel of the main screen (and the players that take its place): hidden with its x, the players stay in the room pop-ups
}
SECTION_STORED = {   # what Reset to defaults removes per section (home.<key> or home.<key>.<sub>)
    "people": ("people", "person_popups", "place_lookup"), "weather": ("weather",), "cameras": ("cameras_popup.cameras", "snapshot_camera", "snapshot_interval", "snapshot_fit"),
    "vacuum": ("vacuum.entity",), "ev": ("ev",), "locks": ("locks", "lock"), "alarm": ("alarm",), "doors": ("alerts.doors_tile",) + tuple("alerts." + k for k in DOOR_KEYS), "alerts": ("alerts.enabled", "alerts.exclude", "alerts.ignore_devices", "alerts.ignore_patterns", "alerts.battery_threshold", "alerts.safety_classes"), "assist": ("assistant.enabled", "assistant.pipeline"), "talk": ("tts.players", "tts.hint", "tts.engine", "tts.language", "tts.voice", "tts.script", "tts.intercom", "tts.intercom_max", "tts.intercom_auto_send", "tts.intercom_wait"),
    "climate": ("climate.main", "climate.main_name", "climate.main_card", "climate.acs"), "outside": ("outdoor_temperature", "outdoor_humidity"), "power": ("power",), "media": ()}


def section_shown(h, sec) -> bool:   # h = effective_home(): the defaults filled in
    if sec == "talk": return "talk" not in (h.get("hidden") or []) and bool((h.get("tts") or {}).get("players"))
    if sec == "alerts": return (h.get("alerts") or {}).get("enabled", True)
    if sec == "doors": return (h.get("alerts") or {}).get("doors_tile", True)
    if sec == "assist": return (h.get("assistant") or {}).get("enabled", False)
    return sec not in (h.get("hidden") or [])


def hidden_home_sections(h) -> list:
    """The Home sections switched off with their x (or their Show switch), for Settings > Hidden items: stored h (home options), not effective_home.
    The voice assistant is off by default (opt-in): not listed."""
    h = h or {}; al = h.get("alerts") or {}; hid = h.get("hidden") or []
    return [s for s in HOME_SECTIONS if (al.get("enabled") is False if s == "alerts" else al.get("doors_tile") is False if s == "doors" else s != "assist" and s in hid)]


def home_section_show(h, sec) -> dict:
    """Show one Home section again (Hidden items > Show): only its on / off flag changes, its other settings stay."""
    h = copy.deepcopy(h or {})
    if sec in ("alerts", "doors"):
        al = dict(h.get("alerts") or {}); al.pop("enabled" if sec == "alerts" else "doors_tile", None)   # the default is shown
        if al: h["alerts"] = al
        else: h.pop("alerts", None)
    else:
        hid = [x for x in h.get("hidden") or [] if x != sec]
        if hid: h["hidden"] = hid
        else: h.pop("hidden", None)
    return h


TOP_TILES = {"people": "mdi:account-group", "cameras": "mdi:cctv", "doors": "mdi:door", "locks": "mdi:lock", "alarm": "mdi:shield-home",
             "weather": "mdi:weather-partly-cloudy", "ev": "mdi:car-electric"}   # the Home sections that make tiles in the main screen's top row


def top_tiles_view(h, stored, units) -> list:
    """Settings > Main screen sections > Top tiles: the top row sections in their live order, then the hidden ones (a hidden section has no tile
    to place). h = effective_home, stored = the stored home options. Each: key, title, icon, shown. A section with nothing to show is left out."""
    sec = ((units or {}).get("sections") or {}).get("tiles") or {}
    by_id = {i: k for k, v in sec.items() for i in v}
    keys = [k for k in dict.fromkeys(by_id[i] for i in (units or {}).get("tiles") or [] if i in by_id) if k in TOP_TILES]
    keys += [k for k in TOP_TILES if k not in keys and k in hidden_home_sections(stored)]
    return [{"key": k, "title": HOME_SECTIONS[k][0], "icon": TOP_TILES[k], "shown": section_shown(h, k) and k in sec} for k in keys]


def top_tiles_apply(stored, keys, offered, units) -> dict:
    """The Top tiles picker: the sections in keys show in that order, the other offered ones are hidden with the same flag as their x in edit
    mode (so Hidden items lists them). home.top_order gets their tile ids; a section that is hidden now has no ids yet: "sec:<key>" stands in
    for its tiles until the next build places them (generator)."""
    h = copy.deepcopy(stored or {})
    for k in offered:
        if k in keys: h = home_section_show(h, k)
        elif k == "doors": h.setdefault("alerts", {})["doors_tile"] = False
        elif k not in (h.get("hidden") or []): h["hidden"] = [*(h.get("hidden") or []), k]
    sec = ((units or {}).get("sections") or {}).get("tiles") or {}
    live = (units or {}).get("tiles") or []
    order = [i for k in keys for i in ([u for u in live if u in sec[k]] if sec.get(k) else ["sec:" + k])]
    if order: h["top_order"] = order
    else: h.pop("top_order", None)
    return h


def home_sections_view(h, units) -> list:
    """The Settings list of Home sections in the order they are on the dashboard (units = the generator's home_units): the voice assistant and
    talk field stay on top (fixed), then the top tiles and the Home column units in their live order, switched-off ones last (default order).
    Each: key, title, shown, kind ("tiles" / "items" = draggable among its own kind, else None)."""
    units = units or {}; sec = units.get("sections") or {}; out, seen = [], set()
    def add(k, kind):
        if k in seen or k not in HOME_SECTIONS: return
        seen.add(k); out.append({"key": k, "title": HOME_SECTIONS[k][0], "shown": section_shown(h, k), "kind": kind})
    for k in ("assist", "talk"):
        if section_shown(h, k): add(k, None)
    for kind in ("tiles", "items"):
        by_id = {i: k for k, v in (sec.get(kind) or {}).items() for i in v}
        for i in units.get(kind) or []:
            if i in by_id: add(by_id[i], kind)
    for k in HOME_SECTIONS: add(k, None)
    return out


def home_sections_move(units, key, ref, after) -> tuple[str, list] | None:
    """Section key goes before / after section ref (both on the dashboard, of the same kind): (kind, the new id sequence of that kind), else None.
    The ids of a section (several cards, several tiles) stay together in their order."""
    sec = (units or {}).get("sections") or {}
    for kind in ("tiles", "items"):
        mine, theirs = (sec.get(kind) or {}).get(key), (sec.get(kind) or {}).get(ref)
        cur = list(units.get(kind) or [])
        if not mine or not theirs or key == ref or any(i not in cur for i in mine + theirs): continue
        cur = [i for i in cur if i not in mine]
        at = max(cur.index(i) for i in theirs) + 1 if after else min(cur.index(i) for i in theirs)
        cur[at:at] = [i for i in (units.get(kind) or []) if i in mine]
        return kind, cur
    return None


def alerts_fields(h, auto: dict | None = None) -> dict:
    al = h.get("alerts") or {}; auto = auto or {}
    return {
        _opt("exclude", al.get("exclude")): ent(multiple=True),
        _opt("ignore_devices", al.get("ignore_devices")): sel.DeviceSelector({"multiple": True}),   # offline devices you tapped Ignore on
        _opt("ignore_patterns", al.get("ignore_patterns")): sel.TextSelector(sel.TextSelectorConfig(multiple=True)),   # globs on entity_id / names, e.g. *pool*
        vol.Optional("battery_threshold", default=al.get("battery_threshold", 20)): num(1, 100),
        _opt("safety_classes", al["safety_classes"] if al.get("safety_classes") is not None else auto.get("safety_classes")): choice([("smoke", "Smoke"), ("moisture", "Water leak"), ("gas", "Gas"), ("carbon_monoxide", "Carbon monoxide"), ("safety", "Safety"), ("problem", "Problem")], multiple=True),
    }


def doors_fields(h, auto: dict | None = None) -> dict:
    """The Doors and windows tile and its pop-up. The exceptions (opening_kind) are drawn by the edit dialog itself; Hidden is the chip picker."""
    al = h.get("alerts") or {}; auto = auto or {}
    return {
        _opt("openings", al.get("openings") if al.get("openings") is not None else auto.get("openings")): ent("binary_sensor", multiple=True),
        _opt("outside_group", al.get("outside_group")): GROUP,
        _opt("critical_group", al.get("critical_group")): GROUP,
        vol.Optional("openings_show_closed", default=bool(al.get("openings_show_closed"))): BOOL,
        _opt("opening_kind", al.get("opening_kind")): OBJECT,
        _opt("openings_hidden", al.get("openings_hidden") if al.get("openings_hidden") is not None else auto.get("openings_hidden")): ent("binary_sensor", multiple=True),
    }


def home_section_fields(snap, h, sec, auto: dict | None = None) -> dict:
    """One Home section's dialog: Show on the dashboard + that section's fields of the Home form (same keys)."""
    f = {vol.Optional("shown", default=section_shown(effective_home(snap, h), sec)): BOOL}
    f[_opt("owners", (h.get("section_owners") or {}).get(sec))] = ent("person", multiple=True)
    if sec == "people":
        fields = {"person": {"label": "Person", "required": True, "selector": {"entity": {"domain": "person"}}},
                  "owners": {"label": "Belongs to", "selector": {"entity": {"domain": "person", "multiple": True}}}}
        f[_opt("person_owners", h.get("person_owners"))] = sel.ObjectSelector(sel.ObjectSelectorConfig(multiple=True, label_field="person", fields=fields))
    keys = HOME_SECTIONS[sec][1]
    if sec == "locks": f.update(lock_fields(snap, h))
    elif sec == "alarm": f[_opt("alarm_entity", h["alarm"] if "alarm" in h else default_alarm(snap))] = ent("alarm_control_panel")   # "" = none on purpose
    elif sec == "ev": f.update(ev_fields(snap, h))
    elif sec == "alerts": f.update(alerts_fields(h, auto if auto is not None else picks(snap)["home"]))
    elif sec == "doors": f.update(doors_fields(h, auto if auto is not None else picks(snap)["home"]))
    elif sec == "assist": f[_opt("assist_pipeline", (h.get("assistant") or {}).get("pipeline"))] = sel.AssistPipelineSelector()
    elif keys is None: f.update(power_fields(h.get("power") or {}, auto))
    else: f.update({k: v for k, v in home_fields(snap, h, details=True).items() if k.schema in keys})
    return f


def home_section_customised(h, sec) -> bool:
    if (h.get("card_owners") or {}).get(sec) or (h.get("section_owners") or {}).get(sec) or (sec == "people" and h.get("person_owners")): return True
    for path in SECTION_STORED[sec]:
        k, _, sub = path.partition(".")
        if (sub and sub in (h.get(k) or {})) or (not sub and k in h): return True
    return sec in (h.get("hidden") or [])


def home_section_apply(snap, h, sec, u: dict | None, reset: bool = False, auto: dict | None = None) -> dict:
    h = copy.deepcopy(h or {})
    hidden = [x for x in h.get("hidden") or [] if x != sec]
    u = dict(u or {})
    if reset or "owners" in u:
        owners = _store(h.get("section_owners") or {}, {sec: None if reset else u.pop("owners")})
        h = _store(h, {"section_owners": owners})
    if sec == "people" and (reset or "person_owners" in u):
        rows = [] if reset else u.pop("person_owners") or []
        h = _store(h, {"person_owners": [r for r in rows if isinstance(r, dict) and r.get("person") and r.get("owners")]})
    if reset:
        keep_acs = [x for x in (h.get("climate") or {}).get("acs") or [] if x.get("card") == "mhi"] if sec == "climate" else []   # a stored custom AC card is personal: Reset never drops it
        for path in SECTION_STORED[sec]:
            k, _, sub = path.partition(".")
            if sub:
                if isinstance(h.get(k), dict):
                    h[k].pop(sub, None)
                    if not h[k]: h.pop(k)
            else: h.pop(k, None)
        h["hidden"] = hidden
        if keep_acs: h.setdefault("climate", {})["acs"] = keep_acs
        return _clean_home(h)
    u = dict(u or {}); shown = u.pop("shown", True) is not False   # missing = shown
    if sec == "alarm" and "alarm_entity" in u:
        v = u.pop("alarm_entity") or None; h = copy.deepcopy(h)
        if v and v != default_alarm(snap): h["alarm"] = v
        elif not v and default_alarm(snap): h["alarm"] = ""   # cleared while a panel is found = none on purpose
        else: h.pop("alarm", None)   # the first visible panel = automatic
    if sec == "locks":
        h = lock_apply(snap, h, {k: u.pop(k) for k in LOCK_KEYS if k in u}); none_on_purpose = h.get("locks") == []
    if sec == "ev":
        evu = {k: u.pop(k) for k in EV_KEYS if k in u}
        h = ev_apply(snap, h, evu)
    if sec == "alerts":
        extra = {k: u.pop(k) for k in ALERT_KEYS if k in u}
        pk = auto if auto is not None else picks(snap)["home"]
        cleared = [k for k in ("safety_classes",) if k in extra and extra[k] in EMPTY and (pk.get(k) or (h.get("alerts") or {}).get(k) == [])]   # cleared while something is found = none on purpose (an empty list is stored)
        for k in ("safety_classes",):   # the shown automatic value stores nothing
            if k in extra and (extra[k] == pk.get(k) or (isinstance(extra[k], list) and isinstance(pk.get(k), list) and sorted(extra[k]) == sorted(pk[k]))): extra[k] = None
        al = _store(h.get("alerts") or {}, extra, ALERT_DEFAULTS)
        al.update({k: [] for k in cleared})
        if al: h["alerts"] = al
        else: h.pop("alerts", None)
    if sec == "doors":
        extra = {k: u.pop(k) for k in DOOR_KEYS if k in u}
        pk = auto if auto is not None else picks(snap)["home"]
        cleared = [k for k in ("openings", "openings_hidden") if k in extra and extra[k] in EMPTY and (pk.get(k) or (h.get("alerts") or {}).get(k) == [])]   # cleared while something is found = none on purpose
        for k in ("openings", "openings_hidden"):   # the shown automatic value stores nothing
            if k in extra and isinstance(extra[k], list) and isinstance(pk.get(k), list) and sorted(extra[k]) == sorted(pk[k]): extra[k] = None
        if "opening_kind" in extra:   # only real exceptions: a known choice for an entity id
            ok = extra["opening_kind"] if isinstance(extra["opening_kind"], dict) else {}
            extra["opening_kind"] = {e: v for e, v in ok.items() if isinstance(e, str) and "." in e and v in OPENING_KINDS} or None
        if "openings_show_closed" in extra and not extra["openings_show_closed"]: extra["openings_show_closed"] = None
        extra["doors_tile"] = shown
        al = _store(h.get("alerts") or {}, extra, ALERT_DEFAULTS)
        al.update({k: [] for k in cleared})
        if al: h["alerts"] = al
        else: h.pop("alerts", None)
    if sec == "assist" and "assist_pipeline" in u:
        asi = _store(h.get("assistant") or {}, {"pipeline": u.pop("assist_pipeline")})
        if asi: h["assistant"] = asi
        else: h.pop("assistant", None)
    if sec == "alerts": u["alerts"] = shown
    elif sec == "doors": pass   # shown = alerts.doors_tile (stored above)
    elif sec == "assist": u["assist"] = shown
    elif not shown: hidden.append(sec)
    h["hidden"] = hidden
    if sec == "power":
        none = [k for k in POWER_KEYS if k in u and u[k] in EMPTY and ((auto or {}).get(k) or (h.get("power") or {}).get(k) == "")]   # cleared while a sensor is found = none on purpose ("")
        u = {k: (None if k in POWER_KEYS and v == (auto or {}).get(k) else v) for k, v in u.items()}   # the shown automatic sensor stores nothing
        h["power"] = _store(h.get("power") or {}, u, POWER_DEFAULTS)
        h["power"].update({k: "" for k in none})
        if u.get("use_sem") is False: h["power"]["use_sem"] = False   # off must be stored: an empty value means the default (on)
        if not h["power"]: h.pop("power")
        return _clean_home(h)
    res = home_apply(snap, h, u)
    if sec == "locks" and none_on_purpose: res["locks"] = []   # kept although empty: none is not automatic
    return res


PLAYER_CARD_DEFAULTS = {"card_show_source": True, "card_source_pos": "top", "fav_sonos": True, "fav_apple_direct": True, "fav_source_tags": True, "card_source": True, "card_equalizer": True, "card_noart": False, "card_queue": False}   # = what the cards do when the option is not set
REMOTE_DEFAULTS = {"live_tv": False, "tv_controls": "never", "pointer_speed": 1, "mute_button": True, "volume_row": "top", "power_position": "bottom", "nav_order": "home,back,play"}   # = what the remote pop-up does when the option is not set
PLAYER_DEFAULTS = {"tv": False, "remote": None, "takeover": False, **REMOTE_DEFAULTS, "popup_chips_right": False, "tts_presets": True, **PLAYER_CARD_DEFAULTS}


PLAYER_GONE = ("takeover", "twin", "input", "watermark", "tts_hint", "fav_sonos", "fav_source_tags", "card_source", "card_equalizer", "card_queue", "card_control")   # automatic now, no option


def player_fields(snap, o, entity) -> dict:
    """Player dialog in edit mode: kind, name, room, idle picture, TV + the extras. Shared by every carousel that shows
    the player (which carousel, the order and the main player are the carousel's own settings)."""
    m = o.get("media") or {}; pl = m.get("players") or []
    cur = next((p for p in pl if p["entity"] == entity), {"entity": entity, "type": guess_type(snap, entity)})
    plats = {e.get("platform") for e in snap["entities"]}
    types = [("music", "Music player"), ("homepod", "Speaker (compact card)"), ("tv", "TV")]
    if "apple_tv" in plats or cur.get("type") == "apple_tv": types.append(("apple_tv", "Apple TV (touchpad remote)"))
    f = {
        vol.Required("type", default=cur.get("type", "music")): choice(types),
        _opt("name", cur.get("name")): TEXT,
    }
    if not player_area(snap, entity): f[_opt("room", cur.get("room"))] = AREA   # the room is the player's area in Home Assistant: only a player without an area needs it here
    f[vol.Optional("idle_art", default=cur.get("idle_art") or "auto")] = choice([("auto", "Automatic (from the speaker model)"), ("soundbar", "Soundbar"), ("amp", "Amplifier"), ("one", "Sonos One / Play:1"), ("era100", "Sonos Era 100"), ("era300", "Sonos Era 300"), ("five", "Sonos Five / Play:5"), ("move", "Sonos Move"), ("roam", "Sonos Roam"), ("homepod", "HomePod"), ("homepodmini", "HomePod mini"), ("echodot", "Echo Dot"), ("echo", "Echo"), ("echoshow", "Echo Show"), ("echostudio", "Echo Studio"), ("nestmini", "Nest Mini"), ("nestaudio", "Nest Audio"), ("nesthub", "Nest Hub"), ("symshelf", "Symfonisk shelf"), ("symlamp", "Symfonisk lamp"), ("symframe", "Symfonisk frame"), ("receiver", "AV receiver"), ("streamer", "Streamer box"), ("appletv", "Apple TV"), ("sony", "Sony speaker"), ("generic", "Speaker"), ("none", "None")])
    f[vol.Optional("shown", default=not cur.get("hidden", False))] = BOOL
    f[vol.Optional("tv", default=cur.get("tv", False))] = BOOL
    mps = sorted((e for e in snap["states"] if e.startswith("media_player.") and e != entity), key=lambda e: str(snap["states"][e].get("attributes", {}).get("friendly_name") or e).lower())
    f[vol.Optional("volume_entity", default=cur.get("volume_entity") or "auto")] = choice([("auto", "Automatic"), ("self", "Self (this player)")] + [(e, str(snap["states"][e].get("attributes", {}).get("friendly_name") or e)) for e in mps], custom=True)   # Volume control: what the volume chip, the dial and the remote change (auto: stored as nothing)
    if cur.get("type", "music") == "music":   # the rooms of the viewing device in which Home shows this player
        f[_opt("location_areas", cur.get("location_areas"))] = sel.AreaSelector(sel.AreaSelectorConfig(multiple=True))
    webos = next((x.get("platform") for x in snap["entities"] if x["entity_id"] == entity), None) == "webostv"
    if cur.get("type") == "tv":
        f[vol.Optional("remote", default=cur.get("remote") or ("webos" if webos else "generic"))] = choice([("webos", "LG webOS touchpad"), ("generic", "Generic TV remote")])
    if cur.get("type") == "tv" and cur.get("remote", "webos" if webos else "generic") == "webos":   # the LG webOS touchpad (the Apple TV keeps the order installed on the Apple TV itself)
        apps = list(dict.fromkeys([*(snap["states"].get(entity, {}).get("attributes", {}).get("source_list") or []), *(cur.get("source_order") or []), *(cur.get("hide_sources") or [])]))
        pick = lambda: sel.SelectSelector(sel.SelectSelectorConfig(options=[{"value": a, "label": a} for a in apps], multiple=True, custom_value=True, mode=sel.SelectSelectorMode.DROPDOWN))
        f[_opt("source_order", cur.get("source_order"))] = pick(); f[_opt("hide_sources", cur.get("hide_sources"))] = pick()
        f[vol.Optional("live_tv", default=cur.get("live_tv", False))] = BOOL
        f[vol.Optional("tv_controls", default=cur.get("tv_controls", "never"))] = choice([("never", "Never"), ("auto", "Only while the TV is on Live TV"), ("always", "Always")])
        f[vol.Optional("pointer_speed", default=cur.get("pointer_speed", 1))] = num(0.2, 4, 0.1)
    if cur.get("type") == "apple_tv":
        if cur.get("mute_entity"):   # the mute button follows the volume player; only a remote that already has its own mute device keeps the field
            f[_opt("mute_entity", cur.get("mute_entity"))] = ent(["media_player", "remote", "button", "input_button", "script", "scene", "switch", "input_boolean"])
        f[vol.Optional("mute_button", default=cur.get("mute_button", True))] = BOOL
        f[vol.Optional("volume_row", default=cur.get("volume_row", "top"))] = choice([("top", "Above the touchpad"), ("bottom", "Below the buttons")])
        f[vol.Optional("power_position", default=cur.get("power_position", "bottom"))] = choice([("bottom", "Volume row"), ("top", "Top row")])
        f[vol.Optional("nav_order", default=cur.get("nav_order", "home,back,play"))] = choice([("home,back,play", "Home, back, play"), ("back,home,play", "Back, home, play"), ("back,play,home", "Back, play, home"), ("home,play,back", "Home, play, back"), ("play,back,home", "Play, back, home"), ("play,home,back", "Play, home, back")])
    if cur.get("type", "music") in ("music", "homepod"):   # the player card and its favourites pop-up (generated pop-ups cannot be edited by hand)
        use = ma_in_use(snap)   # the linked-speaker logic only exists with Music Assistant
        son = sonos_link(snap, entity, cur.get("fav_sonos_entity")) if use else None; mat = ma_twin(snap, entity, cur.get("fav_ma_entity")) if use else None   # what is linked: the Sonos fields only show with a Sonos, the Music Assistant one only with a Music Assistant player
        if snap.get("ma_apple") and son: f[vol.Optional("fav_apple_direct", default=cur.get("fav_apple_direct", True))] = BOOL   # playing directly on the speaker: only with Apple Music in Music Assistant and a linked Sonos (son is None for any other speaker)
        f[vol.Optional("card_art", default=not cur.get("card_noart", False))] = BOOL   # stored as the inverse (card_noart)
        f[vol.Optional("card_show_source", default=cur.get("card_show_source", True))] = BOOL; f[vol.Optional("card_source_pos", default=cur.get("card_source_pos", "top"))] = choice([("top", "Top left, above the title"), ("controls", "Next to the buttons")])
        f[_opt("card_hide", cur.get("card_hide"))] = choice([("prev", "Previous button"), ("play", "Play / pause button"), ("next", "Next button"), ("seek", "Progress bar"), ("title", "Song title"), ("artist", "Artist"), ("shuf", "Shuffle button"), ("rep", "Repeat button"), ("se", "Speech enhancement button")], multiple=True)
        if use: f[_opt("fav_ma_entity", cur.get("fav_ma_entity") if cur.get("fav_ma_entity") != "none" else None, mat)] = ent("media_player")   # shows the detected Music Assistant player; emptying it = automatic
        if son:
            f[_opt("fav_sonos_entity", cur.get("fav_sonos_entity") if cur.get("fav_sonos_entity") != "none" else None, son)] = ent("media_player")   # the linked Sonos, shown; emptying it = automatic
    if cur.get("type", "music") in ("music", "homepod") and input_source(snap, [entity, cur.get("fav_sonos_entity") or (sonos_link(snap, entity) if ma_in_use(snap) else None)]):   # only a player that has an input button
        f[_opt("input_icon", cur.get("input_icon"))] = choice([(k, l) for k, l, _i in INPUT_ICONS])   # empty: the automatic icon (TV / HDMI: an HDMI input, others: a plug)
    f[_opt("card_extra", cur.get("card_extra"))] = OBJECT
    return f


def players_detect(snap, o) -> tuple[dict, dict]:
    """Link every music / HomePod player to its Music Assistant player and speaker (any platform). Found links are stored per player
    (fav_ma_entity, fav_sonos_entity for a Sonos) unless set by hand. Returns (options, report): {links: {entity: {ma, speaker, platform, how}},
    linked, unclear, unlinked: [...], ma_has_sonos}; `how` = unique_id | airplay (the AirPlay player, matched through the MAC) | name | area."""
    o = copy.deepcopy(o); links = {}; unlinked = []; unclear = []
    if not ma_in_use(snap): return o, {"links": {}, "linked": 0, "unclear": 0, "unlinked": [], "ma": False, "ma_has_sonos": None}
    ents = [p["entity"] for p in resolve(snap, o)["media"]["players"] if p.get("type") in ("music", "homepod")]
    for e in ents:
        cur = next((p for p in ((o.get("media") or {}).get("players") or []) if p["entity"] == e), {})
        if cur.get("fav_ma_entity") == "none": continue   # set by hand: no linked speaker
        tw = ma_twin(snap, e, cur.get("fav_ma_entity"))
        if not tw: unlinked.append(e); continue
        sp = speaker_link(snap, e, tw)
        if not sp: unclear.append(e)
        how = (sp[2] if sp[2] != "self" else link_how(snap, e, tw)) if sp else link_how(snap, e, tw)
        if tw == e and sp and sp[2] != "self": how = sp[2]
        links[e] = {"ma": tw, "speaker": sp[0] if sp else None, "platform": sp[1] if sp else None, "how": how,
                    "how_text": {"unique_id": "linked through the same device id", "airplay": "linked through AirPlay", "name": "linked by name", "area": "linked by room"}.get(how, how)}
        u = {}
        if tw != e and not cur.get("fav_ma_entity"): u["fav_ma_entity"] = tw
        if sp and sp[1] == "sonos" and not cur.get("fav_sonos_entity") and sp[0] != e: u["fav_sonos_entity"] = sp[0]
        if u:
            m = o.setdefault("media", {}); pl = m.setdefault("players", found_players(snap, default_players(snap, o)) if m.get("players") is None else m["players"])
            i = next((k for k, p in enumerate(pl) if p["entity"] == e), None)
            if i is None: pl.append({"entity": e, "type": guess_type(snap, e)}); i = len(pl) - 1
            pl[i].update(u)
    return o, {"links": links, "linked": len(links) - len(unclear), "unclear": len(unclear), "unlinked": unlinked, "ma": True, "ma_has_sonos": snap.get("ma_has_sonos")}


def player_apply(snap, o, entity, u, move: int = 0) -> dict:
    o = copy.deepcopy(o); m = o.setdefault("media", {})
    pl = m.setdefault("players", found_players(snap, default_players(snap, o)) if m.get("players") is None else m["players"])
    i = next((k for k, p in enumerate(pl) if p["entity"] == entity), None)
    if i is None:
        pl.append({"entity": entity, "type": guess_type(snap, entity)}); i = len(pl) - 1
    if u:
        u = dict(u); cur = pl[i]
        u.pop("main", None)
        u.pop("no_link", None)
        for k, found in (("fav_ma_entity", lambda: ma_twin(snap, entity)), ("fav_sonos_entity", lambda: sonos_link(snap, entity))):   # a found link emptied by hand = no link ("none": Detect speakers leaves it alone, the buttons use this player)
            if k in u and not u[k] and cur.get(k) != "none" and found() not in (None, entity): u[k] = "none"
        if "card_art" in u: u["card_noart"] = True if u.pop("card_art") is False else None
        if u.get("idle_art") == "auto": u["idle_art"] = None
        if u.get("volume_entity") == "auto": u["volume_entity"] = None
        if "shown" in u: u["hidden"] = True if u.pop("shown") is False else None   # stored as the inverse; a shown player stores nothing
        if u.get("fav_ma_entity") == ma_twin(snap, entity): u["fav_ma_entity"] = None   # the detected one is not stored (stays automatic)
        if u.get("fav_sonos_entity") == sonos_link(snap, entity): u["fav_sonos_entity"] = None
        pl[i] = {"entity": entity, **{k: v for k, v in _store(cur, u, PLAYER_DEFAULTS).items() if k != "entity" and k not in PLAYER_GONE}}   # options that are automatic now: a stored value is dropped on save
        if pl[i].get("remote") == ("webos" if next((x.get("platform") for x in snap["entities"] if x["entity_id"] == entity), None) == "webostv" else "generic"):
            pl[i].pop("remote")   # the guessed default is not stored
    if move and 0 <= i + move < len(pl):
        pl[i], pl[i + move] = pl[i + move], pl[i]
    return o


NEW_URL, NEW_TITLE = "ya-dash", "Yadash"   # the address and name of a new install


class _Base(CardsFlowMixin):
    """Shared by the config flow and the options flow: working copy `o`, snapshot, form helpers, wizard steps."""
    o: dict[str, Any]
    snap: dict | None = None
    single: bool = False   # a wizard form opened on its own from the options menu (returns to the menu)
    named: bool = False   # the setup asked for the address and the user answered

    async def _try_generate(self):
        """Generate the dashboard of these options once, without saving it: (number of rooms, None) or (0, the reason it fails)."""
        import logging
        from .engine.generator import generate
        from .engine.options import resolve
        try:
            from . import energy_prefs
            energy = await energy_prefs(self.hass)
        except Exception:  # noqa: BLE001 - no energy settings: the power section is left out
            energy = None
        snap = copy.deepcopy(self._snap()); o = _clean(self.o)
        def run(): return generate(snap, resolve(snap, o, energy))
        try:
            res = await self.hass.async_add_executor_job(run)
        except Exception as e:  # noqa: BLE001
            logging.getLogger(__package__).exception("YADASH: the dashboard could not be created")
            return 0, (str(e) or type(e).__name__)[:300]   # shown as "Technical detail"; the full trace is in the log (above)
        return len(res.get("room_sensors") or {}), None

    async def _finish(self, done):
        """The last step of the wizard: try the dashboard first. Fails: say why and keep the current dashboard (no entry change); else done(description kwargs)."""
        n, why = (0, None) if getattr(self, "force", False) else await self._try_generate()
        if why is not None:
            self.to_summary = False
            return self.async_show_menu(step_id="wiz_failed", menu_options=["wiz_basics", "wiz_force"], description_placeholders={"reason": why})
        hint = "\n\n" + area_warning(self._snap()) if not n else ""   # no rooms: say why and what to do (else the page only says "0 rooms")
        return await done({"description": "created", "description_placeholders": {"rooms": str(n), "hint": hint, "open_link": f'<a href="/{self._sec("general").get("url_path") or GENERAL["url_path"]}" target="_blank">Open the dashboard in a new tab</a>'}} if not getattr(self, "force", False) else {})

    _sonos_offered: tuple = ()
    _sonos_chosen: tuple = ()

    def _media_setup_fields(self):
        from .cards.sonos_cards.connections import OWNER as SONOS_OWNER
        from .cards.sonos_cards.setup_discovery import (
            music_assistant_setup_description, sonos_player_name, sonos_setup_candidates,
        )

        installed = isinstance(self, OptionsFlow)
        entry = self.config_entry if installed else None
        if installed:
            owns_sonos = self.hass.data.get(SONOS_OWNER) is entry
        else:
            owns_sonos = ("sonos_cards" not in self.hass.config.components and not self.hass.data.get("sonos_cards")
                          and not self.hass.config_entries.async_entries("sonos_cards", include_disabled=False))
        self._sonos_offered = sonos_setup_candidates(self.hass, entry) if owns_sonos else []
        fields = {}
        if self._sonos_offered:
            choices = [{"value": player.entity_id, "label": sonos_player_name(self.hass, player)}
                       for player, _ in self._sonos_offered]
            fields[vol.Optional("sonos_speakers", default=[])] = sel.SelectSelector(sel.SelectSelectorConfig(
                options=choices, multiple=True, mode=sel.SelectSelectorMode.LIST,
            ))
        return fields, music_assistant_setup_description(self.hass, installed=installed)

    def _choose_sonos(self, user_input):
        selected = set(user_input.get("sonos_speakers") or ())
        self._sonos_chosen = tuple(candidate for candidate in self._sonos_offered if candidate[0].entity_id in selected)

    make_default: bool | None = None
    default_then_summary = False

    async def async_step_default_dashboard(self, user_input=None):   # the last question of the setup (new, and run again): never set without a yes
        if user_input is None:
            fields = {vol.Required("make_default", default=False): bool}
            ma_help = ""
            if isinstance(self, ConfigFlow) and not self.default_then_summary:
                speaker_fields, ma_help = self._media_setup_fields()
                fields.update(speaker_fields)
            return self.async_show_form(step_id="default_dashboard", data_schema=vol.Schema(fields),
                                        description_placeholders={"ma_setup": ma_help},
                                        last_step=False if self.default_then_summary else None)
        self.make_default = bool(user_input.get("make_default"))
        if isinstance(self, ConfigFlow) and not self.default_then_summary:
            self._choose_sonos(user_input)
        if self.default_then_summary:
            self.default_then_summary = False
            return await self.async_step_wiz_summary()
        return await self._wizard_done()


    async def async_step_wiz_force(self, user_input=None):   # save the settings although the dashboard cannot be made yet (it is tried again on every change)
        self.force = True; self.to_summary = False
        return await self._wizard_done()

    async def _prime(self) -> None:
        """Snapshot and generator picks of this Home Assistant, made off the event loop (the forms then read them without a generator run)."""
        if self.snap is None:
            from . import async_build_snapshot
            self.snap = await async_build_snapshot(self.hass)
        await self.hass.async_add_executor_job(picks, self.snap)

    def _snap(self):
        if self.snap is None:
            from . import build_snapshot
            self.snap = build_snapshot(self.hass)
        return self.snap

    def _sec(self, k): return self.o.setdefault(k, {})

    def _form(self, step_id, fields: dict, errors=None, placeholders=None, last_step=None):
        self._keys = [k.schema for k in fields]
        kw = {"errors": errors or None, "description_placeholders": placeholders}
        if last_step is not None: kw["last_step"] = last_step
        return self.async_show_form(step_id=step_id, data_schema=vol.Schema(fields), **kw)

    def _vals(self, user_input) -> dict:
        """Submitted values for every field of the shown form (a cleared field = None)."""
        return {k: user_input.get(k) for k in getattr(self, "_keys", user_input)}

    def _last(self):
        """Wizard forms are never the last step (the summary menu finishes): the button reads Next.
        A form opened on its own from the options menu keeps the default Submit."""
        return None if self.single else False

    def _step(self, num, **kw):
        return {"step": "", **kw}   # the wizard shows no step numbers: weather and media are asked only when there is a choice, so the count would be wrong

    def _profile(self, energy=None):
        return resolve(self._snap(), self.o, energy)

    async def _next(self, step):
        if self.single:
            self.single = False
            return await self.async_step_init()
        if getattr(self, "to_summary", False):   # came from the summary: back to it
            return await self.async_step_wiz_summary()
        return await getattr(self, "async_step_" + step)()

    # ---- wizard 1: dashboard ----
    async def async_step_wiz_basics(self, user_input=None):   # the only question: what to call it and where (everything else: edit mode)
        g = self._sec("general"); G = {**GENERAL, **g}
        if isinstance(self, ConfigFlow) and not self.named: G["url_path"], G["title"] = g.get("url_path") or NEW_URL, g.get("title") or NEW_TITLE
        errors = None
        if user_input is not None:
            v = self._vals(user_input); url = str(v.get("url_path") or "").strip()
            if url and "-" not in url:   # Home Assistant refuses a dashboard address without a dash
                errors = {"url_path": "invalid_url"}; G = {**G, **{k: x for k, x in v.items() if x}}
            else:
                self.o["general"] = _store(g, v, GENERAL); self.named = True
                return await self._next("wiz_weather")
        w = area_warning(self._snap())   # no areas / devices without one: said up front, the wizard still goes on
        return self._form("wiz_basics", {_opt("title", G["title"]): TEXT, _opt("url_path", G["url_path"]): TEXT, _opt("icon", G["icon"]): ICON},
                          errors=errors, placeholders=self._step(1, areas="\n\n**Areas are required.** " + w if w else ""), last_step=self._last())

    async def async_step_wiz_weather(self, user_input=None):   # only asked when the house has more than one weather entity
        snap = self._snap(); st = snap["states"]
        if len(weather_entities(st)) < 2:
            return await self._next("wiz_media")
        h = self.o.get("home") or {}
        if user_input is not None:
            self.o["home"] = {**h, "weather": self._vals(user_input).get("weather") or None}
            return await self._next("wiz_media")
        return self._form("wiz_weather", {_opt("weather", h.get("weather"), default_weather(st)): ent("weather")},
                          placeholders=self._step(2), last_step=self._last())

    async def async_step_wiz_media(self, user_input=None):   # the main page's media carousel: detected players, pre-selected by the automatic choice
        snap = self._snap()
        if user_input is not None:
            self.o = carousel_apply(snap, self.o, None, {"players": self._vals(user_input).get("players") or []})
            return await self._next("wiz_summary")
        return self._form("wiz_media", {_opt("players", carousel_view(snap, self.o)["players"]): ent("media_player", multiple=True, reorder=True)},
                          placeholders=self._step(2), last_step=self._last())

    # ---- wizard 4: media players ----
    def _default_players(self):
        return default_players(self._snap(), self.o)

    # ---- wizard 6: summary ----
    async def _summary(self) -> str:
        from . import energy_prefs
        snap = self._snap(); P = self._profile(await energy_prefs(self.hass)); G = P["general"]
        names = {a["area_id"]: a["name"] for a in snap["areas"]}
        lines = ["- Dashboard: %s at /%s" % (G["title"], G["url_path"])]
        for f in floors_view(snap, self.o):
            rs = [(P["rooms"].get(a) or {}).get("name") or names.get(a, a) for a in f["areas"] if candidates(snap, a) or (P["rooms"].get(a) or {}).get("always")]
            if rs: lines.append("- %s: %s" % (f["name"], ", ".join(rs)))
        lines.append("- Floors and rooms come from Home Assistant. Change them in <a href=\"/config/areas/dashboard\" target=\"_blank\">Settings > Areas, labels & zones</a>; the dashboard follows by itself.")
        w = area_warning(snap)
        if w: lines.append("- **Rooms: %s** %s" % ("none." if not snap.get("areas") else "some devices are not in a room.", w))
        lines.append("- People: %d, weather: %s, power: %s" % (len(P["home"]["people"]), "yes" if P["home"].get("weather") else "no",
                                                              "yes" if P["home"]["power"] else "no"))
        lines.append("- Power comes from the Energy dashboard. Set it up or change it in <a href=\"/config/energy\" target=\"_blank\">Settings > Dashboards > Energy</a>.")
        from . import missing_cards
        self.cards_missing = miss = await missing_cards(self.hass, P)
        if miss: lines.append("- Custom cards not installed yet: " + ", ".join(miss) + " (install them later: Configure, then Custom cards)")
        return "\n".join(lines)

    async def _needs_default_question(self) -> bool:
        return self.make_default is None

    cards_offered = False

    async def async_step_wiz_summary(self, user_input=None):   # the end of the wizard: no choices, Submit creates the dashboard
        if user_input is not None:
            self._choose_sonos(user_input)
            return await self.async_step_wiz_finish()
        if await self._needs_default_question():
            self.default_then_summary = True
            return await self.async_step_default_dashboard()
        self.single = False; self.to_summary = True; self.cards_from = None
        summary = await self._summary()
        if self.cards_missing and not self.cards_offered:   # a page of its own before the summary
            self.cards_offered = True
            return await self.async_step_cards_pick()
        fields, ma_help = self._media_setup_fields()
        return self._form("wiz_summary", fields, placeholders=self._step(3, summary=summary, ma_setup=ma_help), last_step=True)

    async def _cards_back(self):
        if getattr(self, "cards_from", None) == "init":
            self.cards_from = None
            return await self.async_step_init()
        if getattr(self, "cards_from", None) == "quick":   # quick setup: the list again (what is still missing), or make the dashboard
            return await self.async_step_quick_cards()
        return await self.async_step_wiz_summary()

    async def async_step_wiz_finish(self, user_input=None):
        self.to_summary = False
        return await self._wizard_done()


class YadashConfigFlow(_Base, ConfigFlow, domain=DOMAIN):
    VERSION = 5

    def __init__(self) -> None:
        self.o = {}

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")
        await self._prime()
        return self.async_show_menu(step_id="user", menu_options=["quick", "wiz_basics"])

    async def async_step_import(self, data: dict[str, Any]) -> ConfigFlowResult:
        """A Home Dashboard entry moved here (the integration was renamed to YADASH): its options (brought to this
        version) and the id of its dashboard, so the same dashboard (address and storage) is kept."""
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")
        opts = migrate_options(dict(data.get("options") or {}))
        if (data.get("version") or 1) < self.VERSION:
            await self._prime()
            from .engine.options import migrate_groups
            opts = migrate_groups(self._snap(), opts)
        keep = {"dashboard_id": "home_dashboard_" + data["old_entry_id"]} if data.get("old_entry_id") else {}
        return self.async_create_entry(title="YADASH", data={**(data.get("data") or {}), **keep}, options=opts)

    async def async_step_quick(self, user_input=None):
        """Quick setup: everything from discovery, only the media players are stored (they have no runtime default)."""
        pl = found_players(self._snap(), self._default_players())
        if pl: self.o = {"media": {"players": pl}}
        return await self.async_step_quick_cards()

    async def async_step_quick_cards(self, user_input=None):
        """Quick setup: the community cards the dashboard needs that are not installed yet (as the wizard summary lists them), before it is made."""
        from . import energy_prefs, missing_cards
        self.cards_missing = miss = await missing_cards(self.hass, self._profile(await energy_prefs(self.hass)))
        if not miss: return await self._wizard_done()
        self.cards_from = "quick"; self.to_summary = False
        return self.async_show_menu(step_id="quick_cards", menu_options=["cards_pick", "wiz_finish"], description_placeholders={"list": ", ".join(miss)})

    async def _wizard_done(self):
        if not self.named: self.o.setdefault("general", {}).setdefault("url_path", NEW_URL)   # quick setup: stored, so existing installs keep GENERAL's address
        if not self.named: self.o["general"].setdefault("title", NEW_TITLE)
        self.o.setdefault("general", {}).setdefault("resume_blur", False)   # new installs start without the loading cover; existing installs keep theirs
        if self.make_default is None: return await self.async_step_default_dashboard()
        data = {"make_default": True} if self.make_default else {}
        async def create(kw):
            from .cards.sonos_cards.setup_discovery import YADASH_SETTINGS, async_verify_sonos_candidates
            from .cards.sonos_cards.sonos_setup import SETUP_DATA, selected_setup_data

            verified = await async_verify_sonos_candidates(self.hass, self._sonos_chosen, None) if self._sonos_chosen else []
            data[SETUP_DATA] = selected_setup_data(self._sonos_chosen, verified)
            if placeholders := kw.get("description_placeholders"):
                placeholders["ma_setup_link"] = ""
                if self.hass.config_entries.async_entries("music_assistant", include_disabled=False):
                    placeholders["ma_setup_link"] = f"\n\nFor the optional Music Assistant connection, [open YADASH settings]({YADASH_SETTINGS})."
            return self.async_create_entry(title="YADASH", data=data, options=_clean(self.o), subentries=verified, **kw)

        return await self._finish(create)

    @classmethod
    @callback
    def async_get_supported_subentry_types(cls, config_entry: ConfigEntry):
        from .cards.sonos_cards.connection_flow import MusicAssistantConnectionFlow, SonosConnectionFlow
        from .cards.sonos_cards.connections import MA_SUBENTRY, SONOS_SUBENTRY

        return {
            MA_SUBENTRY: MusicAssistantConnectionFlow,
            SONOS_SUBENTRY: SonosConnectionFlow,
        }

    @staticmethod
    @callback
    def async_get_options_flow(entry: ConfigEntry) -> OptionsFlow:
        return YadashOptionsFlow()


class YadashOptionsFlow(_Base, OptionsFlow):
    def __init__(self) -> None:
        self.o = None

    async def _wizard_done(self):
        if await self._needs_default_question(): return await self.async_step_default_dashboard()
        return await self.async_step_save()

    async def _needs_default_question(self) -> bool:   # not asked when it already is the default
        url = (self.o.get("general") or {}).get("url_path") or GENERAL["url_path"]
        return self.make_default is None and await self._default_url() != url

    async def _default_url(self) -> str | None:
        from homeassistant.components.frontend.storage import async_system_store
        return ((await async_system_store(self.hass)).data.get("core") or {}).get("default_panel")

    async def async_step_init(self, user_input=None) -> ConfigFlowResult:
        if self.o is None:
            self.o = migrate_options(self.config_entry.options); self._base = self.config_entry.options   # what this window started from (see async_step_save)
        await self._prime()
        return self.async_show_menu(step_id="init", menu_options=["wizard", "behaviour", "community_cards", "save"])

    async def async_step_behaviour(self, user_input=None) -> ConfigFlowResult:   # the switches of Settings > Dashboard behaviour in edit mode, and the safety nets that only live here
        if user_input is not None:
            self.o = settings_apply(self.o, "behaviour", {k: user_input.get(k) for k in (str(f.schema) for f in settings_fields(self.o, "behaviour"))})
            return await self.async_step_save()   # saved right away: a closed window must not lose the change
        return self.async_show_form(step_id="behaviour", data_schema=vol.Schema(settings_fields(self.o, "behaviour")))

    async def async_step_save(self, user_input=None) -> ConfigFlowResult:
        def changed():
            return getattr(self, "_base", None) is not None and self.config_entry.options is not self._base

        if changed():
            return self.async_abort(reason="options_changed")

        async def save(kw):
            # Dashboard generation awaits. Check again before the flow can commit its snapshot.
            if changed():
                return self.async_abort(reason="options_changed")
            if self._sonos_chosen:
                from .cards.sonos_cards.sonos_setup import async_save_selected_sonos

                await async_save_selected_sonos(self.hass, self.config_entry, self._sonos_chosen, self._base)
                if changed():
                    return self.async_abort(reason="options_changed")
            if self.make_default:
                self.hass.config_entries.async_update_entry(self.config_entry, data={**self.config_entry.data, "make_default": True})
            return self.async_create_entry(data=_clean(self.o), **kw)

        return await self._finish(save)

    async def async_step_wizard(self, user_input=None):   # the setup questions again, pre-filled; answers merge into the current options (rooms, moved / hidden items and player settings stay)
        self.single = False
        self._sonos_chosen = ()
        return await self.async_step_wiz_basics()

    async def async_step_community_cards(self, user_input=None):
        if user_input is not None:   # the "all installed" page
            return await self.async_step_init()
        from . import missing_cards
        self.cards_from = "init"
        self.cards_missing = await missing_cards(self.hass, self._profile())
        if not self.cards_missing:
            return self._form("community_cards", {})
        return await self.async_step_cards_pick()
