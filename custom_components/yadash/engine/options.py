"""Option defaults and resolution: stored options (possibly empty) + snapshot -> the full profile the generator reads.

Stored options only hold what the user changed; everything else comes from here (discovery or a fixed default), so a
fresh install looks right without configuration and untouched defaults are never written.
"""
from __future__ import annotations

import copy
import re
from typing import Any

from .backgrounds import PRESETS
from .discovery import candidates, clear_build_memos, device_index, registry_map_cached, room_entities

TEXTS = {   # every visible string of the generated dashboard (English defaults; options can translate)
    "text_home": "Home", "text_climate": "Climate", "text_outside": "Outside", "text_layout": "Layout",
    "text_categories": "Categories", "text_whole_floor": "(whole floor)", "text_dashboard_layout": "Dashboard layout",
    "text_hidden": "Hidden", "text_shown": "Shown", "text_people": "People", "text_weather": "Weather",
    "text_cameras": "Cameras", "text_alerts": "Alerts",
    "text_motion": "Motion", "text_quiet": "No motion", "text_lights_off": "Lights off", "text_lights": "Lights", "text_lights_lower": "lights",
    "text_lights_fan": "Lights and fan", "text_fans": "Fans", "text_shutters": "Shutters", "text_devices": "Devices", "text_switches": "Switches",
    "text_doors_windows": "Doors and windows", "text_appliances": "Appliances", "text_running": "Running", "text_appliance_off": "Off", "text_sensors": "Sensors", "text_colour": "color", "text_blind": "Shutter",
    "text_outside_temperature": "Outside temperature", "text_outside_humidity": "Outside humidity",
    "text_idle": "Nothing playing", "text_say": "Say something…", "text_say_in": "Say something in the {room}…", "text_say_to": "Say something to {name}…",
    "text_tap_to_show": "tap to show", "text_nothing_in": "Nothing to show in {room}", "text_rooms": "Rooms", "text_openings": "Doors and windows", "text_all_closed": "All doors and windows are closed", "text_open_red": "Critical", "text_open_orange": "Warning", "text_open_inside": "Ignored", "text_open_closed": "Closed",
}

COLOR_PRESETS = [
    {"name": "Warm", "icon": "mdi:white-balance-incandescent", "color": "amber", "data": {"color_temp_kelvin": 2700}},
    {"name": "Neutral", "icon": "mdi:white-balance-sunny", "color": "yellow", "data": {"color_temp_kelvin": 4000}},
    {"name": "Cool", "icon": "mdi:snowflake", "color": "light-blue", "data": {"color_temp_kelvin": 6000}},
    *[{"name": "", "icon": "mdi:circle", "color": c, "data": {"rgb_color": rgb}} for c, rgb in
      (("red", [255, 0, 0]), ("orange", [255, 120, 0]), ("green", [0, 255, 60]), ("blue", [0, 60, 255]), ("purple", [160, 0, 255]), ("pink", [255, 0, 140]))],
]

GENERAL = {
    "title": "Home", "url_path": "home-dashboard", "icon": "yadash:logo", "show_in_sidebar": True, "require_admin": False, "admin_edit": True, "theme": "glass", "background": PRESETS["light_beam"][1], "background_dark": PRESETS["ocean_glow"][1], "max_columns": 2, "tile_columns": 6, "room_popup_width": "1.5 columns",
    "color_switch": "amber", "color_fan": "cyan", "color_lock": "red", "color_cover": "purple", "color_vacuum": "teal", "color_motion": "amber", "color_opening": "amber", "color_binary": "amber", "glow_strength": 25,   # Settings > Colors: the "on" color per type (tile icon and glow), the defaults are Home Assistant's own; glow_strength: one slider for every glowing tile, 25 = the theme's own: the "on" color per type (tile icon and glow); auto = the theme's own
    "detect_appliances": True, "autohide_header": True, "autohide_users": [], "see_all_users": [], "device_location": False, "location_entity": "sensor.this_device_area",
    "room_sensor": "sensor.yadash_room_{area}",
    "alert_sensors": ["sensor.yadash_alerts_errors", "sensor.yadash_alerts_warnings"],
    "room_lights_script": "", "strip_area_names": True, "home_items_in_rooms": False, "sensor_graph_hours": 12, "currency": "", "tts_presets": [], "color_presets": COLOR_PRESETS, **TEXTS,
    **{k: True for k in ("haptics", "slider_guard", "lazy_load", "resume_blur", "warmup", "esc_close", "chip_placement")}, "two_finger_volume": True, "dial_player": "", "dial_turn": 180,   # Dashboard behaviour
    "side_channel": False, "side_port": 8124,   # LG pointer side channel (bundled webos_pointer); read at start
    "domain_tabs": False, "tab_domains": ["light", "switch", "fan", "cover", "climate", "media_player", "lock", "vacuum", "sensor", "binary_sensor", "camera", "input_boolean"],   # extra tabs per domain (engine/domain_tabs.py)
}
COLOR_TYPES = (("switch", "Switches"), ("fan", "Fans"), ("lock", "Locks (unlocked)"), ("cover", "Shutters (open)"), ("vacuum", "Vacuums (cleaning)"),
               ("motion", "Motion sensors"), ("opening", "Doors and windows (open)"), ("binary", "Other binary sensors"))
UI_COLORS = ("red", "pink", "purple", "deep-purple", "indigo", "blue", "light-blue", "cyan", "teal", "green", "light-green", "lime", "yellow", "amber", "orange", "deep-orange", "brown", "grey", "blue-grey")


BEHAVIOUR = ("haptics", "slider_guard", "lazy_load", "resume_blur", "warmup", "esc_close", "chip_placement", "two_finger_volume")   # switches read by frontend/yadash-behaviour.js

ROOM = {"include": None, "name": "", "icon": "", "hidden": None, "extra": [], "order": [], "temperature": None, "humidity": None,
        "appliances": None, "motion": None, "tile_motion": [], "popup_motion": [], "pet": [], "light_group": None, "featured_lights": [], "light_subgroups": [],
        "hidden_devices": [], "hidden_parts": [], "heading_names": None, "color_popup": True, "motion_group": None, "section_order": None, "headers": None, "blinds": None,
        "camera_card": None, "extra_cards": [], "popup_padding": None, "popup_width": None, "popup_columns": None, "sizes": None, "actions": None, "card_owners": None, "own_place": None, "graphs": True, "graph_sensors": [], "switch_graph_off": [], "own_names": [], "power_total": False, "always": False,
        "show_hidden": [], "tile_doors": None, "tile_windows": None, "tile_lights": None, "tile_players": None, "badge_first": "motion", "tile_alert": True, "alert_players": False, "alert_exclude": None, "tile_columns": None, "owners": [],
        "show_tts": True, "tts_hint": "", "tts_players": [], "dial": True, "dial_player": None}


# Home column sections that can be switched off (home.hidden) -> the options they blank. Alerts and the voice assistant
# have their own on/off (alerts.enabled, assistant.enabled).
HOME_HIDE = {"people": {"people": []}, "weather": {"weather": None}, "cameras": {"snapshot_camera": None, "cameras_popup": None},
             "vacuum": {"vacuum": {}}, "talk": {"tts": {}}, "climate": {"climate": {}},
             "outside": {"outdoor_temperature": None, "outdoor_humidity": None}, "power": {"power": {}}, "ev": {"ev": {}}, "locks": {"locks": None}, "alarm": {"alarm": None}}


def popup_definition_hash(card):
    """The navigation hash of a popup definition, including a direct conditional wrapper."""
    if isinstance(card, dict) and card.get("type") == "conditional":
        card = card.get("card")
    if not isinstance(card, dict):
        return None
    h = card.get("hash")
    if not isinstance(h, str) or not h:
        return None
    if card.get("type") == "custom:popup-card" or (
        card.get("type") == "custom:bubble-card" and card.get("card_type") == "pop-up"
    ):
        return h if h.startswith("#") else "#" + h
    return None


def migrate_home_popups(o: dict) -> None:
    """Move saved Home popup definitions to Settings, preserving their order and wrappers."""
    home = o.get("home") or {}
    cards = home.get("extra_cards")
    if not isinstance(cards, list):
        return
    moved = [card for card in cards if popup_definition_hash(card)]
    if not moved:
        return
    kept = [card for card in cards if not popup_definition_hash(card)]
    advanced = o["advanced"] = o.get("advanced") or {}
    advanced["custom_popups"] = [*(advanced.get("custom_popups") or []), *moved]
    if kept:
        home["extra_cards"] = kept
    else:
        home.pop("extra_cards")

    # Older layouts can still have an order or size for the old tile. A Bubble
    # button can share its unit ID, so leave a key in place when a tile still uses it.
    from .generator import uid
    removed = {f"home:{uid(card)}" for card in moved}
    removed.difference_update(f"home:{uid(card)}" for card in kept if isinstance(card, dict))

    def stale(key):
        return isinstance(key, str) and (key in removed or re.sub(r"#[0-9]+$", "", key) in removed)

    for key in ("order", "top_order"):
        if isinstance(home.get(key), list):
            home[key] = [item for item in home[key] if not stale(item)]
            if not home[key]:
                home.pop(key)
    if isinstance(home.get("sizes"), dict):
        home["sizes"] = {key: value for key, value in home["sizes"].items() if not stale(key)}
        if not home["sizes"]:
            home.pop("sizes")
    if not home:
        o.pop("home")


def migrate_options(opts: dict[str, Any] | None) -> dict[str, Any]:
    """Bring stored settings up to date. Idempotent."""
    o = copy.deepcopy(dict(opts or {}))
    A = dict(o.get("access") or {})
    g = o.get("general") or {}; m = o.get("media") or {}; h = o.get("home") or {}
    g.pop("kiosk_users", None); A.pop("kiosk_users", None)   # the option is gone: stored values are dropped quietly
    g.pop("chips", None); g.pop("presence_chips", None); A.pop("presence_chips", None)   # the top bar of status chips is gone (2026-12-08): stored values are dropped quietly
    for r in (o.get("rooms") or {}).values():   # the special entrance layout is gone (2026-12-09): an entrance is a normal room
        if isinstance(r, dict): r.pop("entry", None); r.pop("entry_order", None)
    for k in ("autohide_users",):
        if k in g: A[k] = g.pop(k)
    if "switch_users" in m: A["switch_users"] = m.pop("switch_users")
    asi = h.get("assistant") or {}
    if "listen_users" in asi:
        A["assist_users"] = asi.pop("listen_users")
        if not asi: h.pop("assistant", None)
    if isinstance(m.get("players"), list):
        m["players"] = [p for p in m["players"] if isinstance(p, dict) and isinstance(p.get("entity"), str)
                        and "." in p["entity"]]
    for p in m.get("players") or []:
        if isinstance(p, dict) and p.pop("kiosk_player", False): A.setdefault("kiosk_player", p.get("entity"))   # a stored value that is no dict (restore takes free data) is skipped
    _migrate_carousel(m)
    al = h.get("alerts")
    if isinstance(al, dict) and ("outside_doors" in al or "doors_entity" in al):   # 0.4.x: "Outside doors" becomes a Red-when-open exception per sensor; "Sensor of the doors tile" is gone
        out = al.pop("outside_doors", None); al.pop("doors_entity", None)
        if isinstance(out, list) and out:
            ok = dict(al.get("opening_kind") or {})
            for e in out:
                if isinstance(e, str): ok.setdefault(e, "red")
            al["opening_kind"] = ok
        if not al: h.pop("alerts", None)
    for r in (o.get("rooms") or {}).values():   # rooms.<r>.camera_card becomes an ordinary card of the room pop-up: the editor moves, resizes and removes it
        cc = r.pop("camera_card", None) if isinstance(r, dict) else None
        if isinstance(cc, dict) and cc.get("type"):
            cc = copy.deepcopy(cc); cc.setdefault("grid_options", {"columns": 12})
            r["extra_cards"] = list(r.get("extra_cards") or []) + [cc]
    migrate_home_popups(o)
    _normalise_lists(o)
    for sec, d in (("general", g), ("media", m), ("home", h)):
        if sec in o and not d: o.pop(sec)
    A = {k: v for k, v in A.items() if v not in (None, "", [])}
    if A: o["access"] = A
    else: o.pop("access", None)
    return o



LIST_KEYS = ("hidden", "show_hidden", "hidden_devices", "hidden_parts", "order")   # stored as lists of ids / keys


def _list_or_none(v):
    """A stored list value: list / tuple / set become a list of strings; anything else (a bool, a number, a string, a dict) is no list and is dropped."""
    if isinstance(v, (list, tuple, set, frozenset)): return [x for x in v if isinstance(x, str)]
    return None


def _normalise_lists(o: dict) -> None:
    """One bad stored value (for example rooms.<r>.hidden = true) must never fail a regenerate: the list keys of rooms, Home and the Home pop-ups are made lists, or dropped."""
    def fix(d):
        if not isinstance(d, dict): return
        for k in LIST_KEYS:
            if k in d:
                v = _list_or_none(d[k])
                if v is None: d.pop(k)
                else: d[k] = v
    for r in (o.get("rooms") or {}).values(): fix(r)
    h = o.get("home")
    if isinstance(h, dict):
        fix(h)
        for p in (h.get("popups") or {}).values(): fix(p)


def _migrate_carousel(m: dict) -> None:
    """Version 3 -> 4: the Home carousel's settings (main player, select helper, slide order) move into media.carousel."""
    if not any(k in m for k in ("main_player", "select_entity", "slide_order")):
        return
    C = m.setdefault("carousel", {})
    if m.get("main_player"): C.setdefault("main", m["main_player"])
    if m.get("select_entity"): C.setdefault("select_entity", m["select_entity"])
    if m.get("slide_order") == "players" and "players" not in C:
        pl = [p for p in (m.get("players") or []) if isinstance(p, dict) and p.get("entity")]
        main = C.get("main") or next((p["entity"] for p in pl if p.get("type") == "music"), None)
        keep = {main} | {next((p["entity"] for p in pl if p.get("type") == t), None) for t in ("tv", "apple_tv")}
        C["players"] = [p["entity"] for p in pl if p["entity"] in keep and p["entity"]]
    for k in ("main_player", "select_entity", "slide_order"): m.pop(k, None)
    if not C: m.pop("carousel")


def home_eligible(snap, M: dict) -> list[str]:
    """Players on Home: the stored list (media.home_players), else automatic = the players of the ground floor (level 0, else the lowest level of 0 or more, a basement never; else the highest negative
    level, closest to 0; no floors, or none of the players on it: every player). Only shown players."""
    shown = [p["entity"] for p in M.get("players") or []]
    if M.get("home_players") is not None: return [e for e in M["home_players"] if e in shown]
    lv = lambda f: f.get("level")
    fl = sorted(snap.get("floors") or [], key=lambda f: (lv(f) is None, lv(f) is not None and lv(f) < 0, abs(lv(f) or 0)))   # ground floor: level 0, else the lowest level >= 0; a basement (negative level) only when nothing else has a level
    if not fl: return shown
    afl = {a["area_id"]: a.get("floor_id") for a in snap.get("areas") or []}
    ground = [p["entity"] for p in M.get("players") or [] if afl.get(p.get("room")) == fl[0]["floor_id"]]
    return ground or shown


def home_carousel(M: dict, live=None) -> dict:
    """The Home carousel with its defaults, always the players of ONE room (the default room): the first room with a TV and / or Apple TV,
    main = its music player, players = main + that room's Apple TV and TV. No such room: the first music player alone. A main picked
    by hand: its own room's Apple TV and TV. A stored player list is used as it is (it may mix rooms).
    behaviour = follow the select helper when one is set, else what is playing."""
    pl = M.get("players") or []; C = dict(M.get("carousel") or {})
    hid = set(M.get("hidden_players") or [])   # players hidden in their settings: never in a carousel, never the main one
    stored0 = {e for e in C.get("players") or [] if e}
    if live is not None:   # live = the entities that have a state: a stored player that is gone (no state) is dropped; none left = no Home player card
        pl = [p for p in pl if p["entity"] in live]
        if "players" in C: C["players"] = [e for e in C["players"] if e in live]
        if C.get("main") and C["main"] not in live: C.pop("main")
    if hid:
        if "players" in C: C["players"] = [e for e in C["players"] if e not in hid]
        if C.get("main") in hid: C.pop("main")
    by = {p["entity"]: p for p in pl}
    chosen = [e for e in C.get("players") or [] if e]
    allp = [p for p in (M.get("all_players") or pl) if live is None or p["entity"] in live]
    elig = set(M["home_eligible"]) if M.get("home_eligible") is not None else {p["entity"] for p in pl}   # Players on Home: the automatic choice stays among them
    def room_main(rm):   # the music player of a room (else its Apple TV, else its TV): a shown one that may be on Home
        return next((p["entity"] for t in ("music", "homepod", "apple_tv", "tv") for p in pl if p.get("room") == rm and p["type"] == t and p["entity"] in elig), None)
    auto_main = None
    if not C.get("main") and not chosen:   # nothing picked: the room with a screen
        rooms = list(dict.fromkeys(p.get("room") for p in allp if p["type"] in ("tv", "apple_tv") and p.get("room") and room_main(p.get("room"))))
        if rooms: auto_main = room_main(rooms[0])
    main = C.get("main") or (next((e for e in chosen if (by.get(e) or {}).get("type") == "music"), chosen[0]) if chosen else None) \
        or auto_main or next((p["entity"] for p in pl if p["type"] == "music" and p["entity"] in elig), None) or next((p["entity"] for p in pl if p["type"] == "music"), None)   # picked players: the main one is among them (a Music Assistant pick must not get its Sonos twin put in front)
    if "players" in C:
        ps = [e for e in C["players"] if e]
    else:
        room = (by.get(main) or {}).get("room")
        def first(t): return next((p["entity"] for p in allp if p["type"] == t and p.get("room") == room), None)   # only the main player's room: never a player of another room
        ps = [e for e in dict.fromkeys(e for e in (main, first("music") if (by.get(main) or {}).get("type") != "music" else None, first("apple_tv"), first("tv")) if e) if e not in hid]   # a main Apple TV / TV: no doubles, the music player stays
    if not main and not ps and "players" not in C and pl: main = pl[0]["entity"]   # no music player, TV or Apple TV: the first player found
    if main and main not in ps: ps.insert(0, main)
    if not main and ps: main = ps[0]
    sel = C.get("select_entity")
    multi = len(ps) > 1 or bool(hid & stored0 if "players" in C else hid)   # hidden players count: a carousel with several players keeps its carousel (one slide when only one is shown)
    return {"players": ps, "main": main, "select_entity": sel, "behaviour": C.get("behaviour") or ("select" if sel else "playing"), **({"loop": False} if C.get("loop") is False else {}), "multi": multi}


def room_carousel(M: dict, home: dict, room_players: list[str], cfg: dict | None, view: bool = False) -> dict | None:
    """A room pop-up's carousel: default = the room's media players (main first, then in the players' order); one player
    = no carousel. Main = the Home carousel's main player when it is in the room, else the first music player. The room
    shares the Home carousel's select helper when it has the Home main player; else it shows what is playing.
    view=True: the settings as the dialog shows them (also for one player or a carousel that is off), with `enabled`."""
    cfg = cfg or {}
    if cfg.get("enabled") is False and not view: return None
    pl = M.get("players") or []; rank = {p["entity"]: i for i, p in enumerate(pl)}; by = {p["entity"]: p for p in pl}
    hid = set(M.get("hidden_players") or [])   # hidden players are filtered out of every carousel
    ps = [e for e in cfg["players"] if e and e not in hid] if cfg.get("players") else sorted((e for e in room_players if e not in hid), key=lambda e: rank.get(e, 99))
    main = cfg.get("main") if cfg.get("main") in ps else None
    if not main:
        main = home["main"] if home.get("main") in ps else next((e for e in ps if (by.get(e) or {}).get("type") == "music"), ps[0] if ps else None)
    if not cfg.get("players") and main in ps: ps = [main] + [e for e in ps if e != main]
    total = len({e for e in (cfg.get("players") or room_players) if e})   # hidden players count: a room with several players keeps its carousel (one slide when only one is shown)
    if (total < 2 or not ps) and not view: return None
    shares = home.get("main") in ps and home.get("behaviour") == "select" and home.get("select_entity")
    sel = cfg.get("select_entity") or (home["select_entity"] if shares else None)
    beh = cfg.get("behaviour") or ("select" if sel else "playing")
    return {"players": ps, "main": main, "select_entity": sel, "behaviour": beh, **({"loop": False} if cfg.get("loop") is False else {}), "multi": len(ps) > 1 or total > 1, **({"enabled": cfg.get("enabled", True)} if view else {})}


def _merge(base: dict, over: dict | None) -> dict:
    out = copy.deepcopy(base)
    for k, v in (over or {}).items():
        out[k] = copy.deepcopy(v)
    return out


def first_of(snap, area_id, dc):
    for e in candidates(snap, area_id):
        if e.startswith("sensor.") and snap["states"][e].get("attributes", {}).get("device_class") == dc:
            return e
    return None


def _floors(snap):
    return sorted(snap.get("floors", []), key=lambda f: (f.get("level") is None, f.get("level") or 0))


def default_groups(snap) -> list[dict]:
    """The default room groups as rules: one per floor of Home Assistant's floor registry (by level)."""
    return [{"name": f["name"], "icon": f.get("icon") or "mdi:home-floor-%s" % (f.get("level") if f.get("level") in range(0, 4) else "a"),
             "floors": [f["floor_id"]]} for f in _floors(snap)]


def _members(snap, groups: list[dict]) -> tuple[list[list[str]], list[str]]:
    """Room group rules -> (the rooms of each group, in order, aligned with `groups`; rooms in no group). A room belongs
    to the first group that names it in `areas` (explicit beats floor), else to the first group with its floor in
    `floors`. Order: the group's `order`, then floor level, then Home Assistant's area order."""
    areas = snap.get("areas", []); idx = {a["area_id"]: i for i, a in enumerate(areas)}
    lvl = {f["floor_id"]: n for n, f in enumerate(_floors(snap))}
    afl = {a["area_id"]: a.get("floor_id") for a in areas}
    claim: dict[str, int] = {}
    for gi, g in enumerate(groups):
        for a in g.get("areas") or []:
            if a in idx: claim.setdefault(a, gi)
    for gi, g in enumerate(groups):
        fs = set(g.get("floors") or []); ex = set(g.get("exclude") or [])   # exclude: rooms of its floors moved to Other on purpose
        for a in areas:
            if a.get("floor_id") in fs and a["area_id"] not in ex: claim.setdefault(a["area_id"], gi)
    out: list[list[str]] = [[] for _ in groups]
    for a, gi in claim.items(): out[gi].append(a)
    key = lambda a: (lvl.get(afl.get(a), len(lvl)), idx[a])
    for gi, g in enumerate(groups):
        rank = {a: i for i, a in enumerate(g.get("order") or [])}
        out[gi].sort(key=lambda a: (rank.get(a, len(rank)), key(a)))
    return out, sorted([a["area_id"] for a in areas if a["area_id"] not in claim], key=key)


def expand_groups(snap, groups: list[dict]) -> list[dict]:
    """Room group rules -> [{name, icon, areas}]; rooms in no group go to Other (a group named Other, else one at the end)."""
    mem, rest = _members(snap, groups)
    out = [{"name": g["name"], "icon": g.get("icon"), "areas": m, **({"hidden": True} if g.get("hidden") else {}), **({"owners": list(g["owners"])} if g.get("owners") else {})} for g, m in zip(groups, mem)]
    if rest:
        other = next((g for g in out if g["name"] == "Other"), None)
        if other is None: other = {"name": "Other", "icon": "mdi:dots-grid", "areas": [], "rest": True}; out.append(other)   # rest: the catch-all group (no rules)
        other["areas"] = other["areas"] + rest
    return [g for g in out if g["areas"]]


def default_floors(snap) -> list[dict]:
    """The default room groups, expanded: one per floor, rooms without a floor in Other."""
    return expand_groups(snap, default_groups(snap))


def room_groups(snap, o) -> list[dict]:
    """The room groups (dashboard sections), expanded: the stored rules (`floors`) or one per Home Assistant floor."""
    return expand_groups(snap, o["floors"]) if o.get("floors") else default_floors(snap)


def energy_power(energy: dict | None) -> dict:
    """Power section defaults from the Energy dashboard preferences (energy/get_prefs). Home power is not here: the
    generator derives it from grid, solar and battery power when it is not set."""
    from .energy_today import ENTITY, grid_export_flows, has_sources

    out: dict[str, Any] = {}
    for s in (energy or {}).get("energy_sources") or []:
        t = s.get("type")
        if t == "grid":
            ff = (s.get("flow_from") or [s])[0] or {}
            ft = next(iter(grid_export_flows(s)), None) or {}
            for k, v in (("grid_import_total", ff.get("stat_energy_from")), ("grid_cost_total", ff.get("stat_cost")), ("price_fixed", ff.get("number_energy_price")),
                         ("grid_export_total", ft.get("stat_energy_to")), ("grid_comp_total", ft.get("stat_compensation")), ("export_price", ft.get("entity_energy_price")),
                         ("export_price_fixed", ft.get("number_energy_price"))):
                if v is not None and v != "": out.setdefault(k, v)
            if ff.get("entity_energy_price"): out.setdefault("price", ff["entity_energy_price"])
            pc = s.get("power_config") or {}
            inverted = pc.get("stat_rate_inverted") if not (pc.get("stat_rate_from") or pc.get("stat_rate_to") or pc.get("stat_rate")) else None
            grid_power = pc.get("stat_rate_from") or pc.get("stat_rate") or inverted or s.get("stat_rate")
            if grid_power and "grid_import_power" not in out:
                out["grid_import_power"] = grid_power
                if inverted: out["grid_power_inverted"] = inverted
            if pc.get("stat_rate_to"): out.setdefault("grid_export_power", pc["stat_rate_to"])
            if s.get("entity_energy_price"): out.setdefault("price", s["entity_energy_price"])
        elif t == "battery":
            pc = s.get("power_config") or {}
            if pc.get("stat_rate_from") or pc.get("stat_rate_to"):   # two sensors: from = discharge, to = charge
                if pc.get("stat_rate_from"): out.setdefault("battery_discharge_power", pc["stat_rate_from"])
                if pc.get("stat_rate_to"): out.setdefault("battery_charge_power", pc["stat_rate_to"])
            elif pc.get("stat_rate") or (s.get("stat_rate") and not pc.get("stat_rate_inverted")):   # one sensor: positive = discharge
                out.setdefault("battery_power", pc.get("stat_rate") or s["stat_rate"])
            elif pc.get("stat_rate_inverted"):   # one sensor, the other way round: positive = charge
                out.setdefault("battery_power_charge", pc["stat_rate_inverted"])
            if s.get("stat_soc"): out.setdefault("battery_soc", s["stat_soc"])
            for k in ("stat_energy_from", "stat_energy_to"):   # only kWh meters: daily_meters() looks for a power sensor of the same device
                if s.get(k): out.setdefault("battery_" + k[5:], s[k])
        elif t == "solar" and s.get("stat_rate"):
            out.setdefault("solar_power", s["stat_rate"])
        elif t == "gas":
            if s.get("entity_energy_price"): out.setdefault("gas_price", s["entity_energy_price"])
            if s.get("stat_energy_from") and s["stat_energy_from"] not in out.setdefault("usage_gas", []): out["usage_gas"].append(s["stat_energy_from"])   # the gas meter(s): the use per day on the gas price graph
    hs = has_sources(energy)
    if hs["grid"] or hs["gas"]: out["energy_today"] = ENTITY; out["energy_today_has"] = [k for k, v in hs.items() if v]   # today's cost of ALL sources: the one sensor the integration keeps (sensor.py)
    return out


def battery_power(snap: dict, pw: dict) -> dict:
    """A battery in the Energy dashboard with only kWh meters (no power sensor): the power sensor of the same device. Two sensors whose names say
    charge / discharge are used as such; else one sensor, positive = discharge (the Energy dashboard's rule). Nothing found: nothing (no guess)."""
    reg = registry_map_cached(snap); st = snap.get("states", {})
    devs = {reg.get(pw.get(k), {}).get("device_id") for k in ("battery_energy_from", "battery_energy_to", "battery_soc")} - {None}
    if not devs: return {}
    of = lambda dc: sorted(e for e, x in reg.items() if x.get("device_id") in devs and e.startswith("sensor.") and not x.get("disabled_by")
                           and st.get(e, {}).get("attributes", {}).get("device_class") == dc)
    out: dict = {}
    if not pw.get("battery_soc") and len(of("battery")) == 1: out["battery_soc"] = of("battery")[0]   # the charge level (%), when the device has one
    if any(pw.get(k) for k in ("battery_power", "battery_power_charge", "battery_charge_power", "battery_discharge_power")): return out
    pws = of("power")
    word = lambda e: (e + " " + str(st.get(e, {}).get("attributes", {}).get("friendly_name") or "")).lower()
    dis = [e for e in pws if "discharg" in word(e)]; ch = [e for e in pws if "charg" in word(e) and e not in dis]
    if dis and ch: return {**out, "battery_discharge_power": dis[0], "battery_charge_power": ch[0]}
    bat = [e for e in pws if "batter" in word(e)]
    one = bat[0] if len(bat) == 1 else pws[0] if len(pws) == 1 else None
    return {**out, "battery_power": one} if one else out


def daily_meters(st: dict, pw: dict) -> dict:
    """Today's values from the Energy dashboard sources: the daily utility meter that counts a source's total (state attributes `source` + `meter_period` daily).
    grid_import_total -> grid_import_daily, grid_cost_total -> grid_cost_daily, grid_export_total -> grid_export_daily, grid_comp_total -> grid_comp_daily.
    Only what exists; no helper is created."""
    by = {}
    for e, x in st.items():
        a = (x or {}).get("attributes") or {}
        if e.startswith("sensor.") and a.get("meter_period") == "daily" and a.get("source"): by.setdefault(a["source"], e)
    return {d: by[pw[t]] for t, d in (("grid_import_total", "grid_import_daily"), ("grid_cost_total", "grid_cost_daily"), ("grid_export_total", "grid_export_daily"), ("grid_comp_total", "grid_comp_daily")) if pw.get(t) in by}


def resolve(snap: dict[str, Any], opts: dict[str, Any] | None, energy: dict | None = None) -> dict[str, Any]:
    """The full profile (options + what is detected). Memoised on the snapshot per options: the edit calls of one dialog share a snapshot
    and resolve the same options several times (room form, media players, automatic values); each caller gets its own copy."""
    import copy, json
    try: key = json.dumps([opts, energy], sort_keys=True, default=str)
    except (TypeError, ValueError): return _resolve(snap, opts, energy)
    memo = snap.setdefault("_resolved", {})
    v = memo.get(key)   # a local copy: an executor job may clear the memo at the same time
    if v is None:
        if len(memo) > 16: memo.clear()
        v = memo[key] = _resolve(snap, opts, energy)
    return copy.deepcopy(v)


def general_options(opts: dict[str, Any] | None) -> dict[str, Any]:
    """The general section with its defaults (the dashboard's panel settings: known without the registries)."""
    return _merge(GENERAL, migrate_options(opts).get("general"))


def _resolve(snap: dict[str, Any], opts: dict[str, Any] | None, energy: dict | None = None) -> dict[str, Any]:
    clear_build_memos(snap)
    o = migrate_options(opts)   # room groups of version 4 are migrated once (async_migrate_entry, the import step): here an extra-rooms-only group looks the same and would hide every room in no group
    A = o.get("access") or {}
    G = _merge(GENERAL, o.get("general"))
    for k in ("autohide_users",):
        if A.get(k): G[k] = copy.deepcopy(A[k])
    G.pop("use_existing_helpers", None)   # removed option: old saved options may still have it
    st = snap["states"]
    rooms = {}
    for a in snap.get("areas", []):
        rid = a["area_id"]
        r = _merge(ROOM, (o.get("rooms") or {}).get(rid))
        r["temperature"] = r["temperature"] if r["temperature"] is not None else (a.get("temperature_entity_id") or first_of(snap, rid, "temperature"))
        r["humidity"] = r["humidity"] if r["humidity"] is not None else (a.get("humidity_entity_id") or first_of(snap, rid, "humidity"))
        if r["temperature"] == "": r["temperature"] = None
        if r["humidity"] == "": r["humidity"] = None
        rooms[rid] = r
    for rid, r in rooms.items():
        if r["include"] is None: r["include"] = True
    floors = room_groups(snap, o)
    H = copy.deepcopy(effective_home(snap, o.get("home")))
    if "people" not in H: H["people"] = sorted(e for e in st if e.startswith("person."))
    if "weather" not in H: H["weather"] = default_weather(st)
    pw = energy_power(energy)
    pw.update(daily_meters(st, pw))
    # An empty string clears an automatic default. Zero tariffs and false switches are explicit values.
    pw.update({k: v if isinstance(v, (bool, int, float)) else (v or None)
               for k, v in (H.get("power") or {}).items() if v is not None})
    pw.update({k: v for k, v in battery_power(snap, pw).items() if (H.get("power") or {}).get(k) != ""})   # a sensor cleared on purpose stays none
    H["power"] = pw
    for sec in H.get("hidden") or []:   # Home sections switched off in edit mode (Show on the dashboard)
        for k, v in HOME_HIDE.get(sec, {}).items(): H[k] = copy.deepcopy(v)
    H.setdefault("alerts", {})
    if A.get("assist_users"): H["assistant"] = {**(H.get("assistant") or {}), "listen_users": list(A["assist_users"])}
    H["printer"] = H.get("printer") or {}
    if H["printer"].get("room") in rooms: rooms[H["printer"]["room"]]["printer_layout"] = True
    M = copy.deepcopy(o.get("media") or {})
    found = detected_players(snap, default_players(snap, o, rooms))   # the players of the shown rooms, typed by guess_type (the forms show the same list)
    if M.get("players") is None: M["players"] = found
    elif M["players"]:   # stored players are the user's layer on top of detection: a player found since (new in an area, not excluded) joins at the end. An empty list = no players at all (the forms never store one: they hide players)
        have = {p["entity"] for p in M["players"]}
        M["players"] += [{**p, "new": True} for p in found if p["entity"] not in have]
    automatic = {p["entity"]: p for p in found}
    for p in M["players"]:
        if not p.get("type"): p["type"] = guess_type(snap, p["entity"])
        for key in ("tv", "atv_source"):
            if key in automatic.get(p["entity"], {}):
                p.setdefault(key, automatic[p["entity"]][key])
    if A.get("switch_users"): M["switch_users"] = list(A["switch_users"])
    for p in M["players"]:   # the room is the player's area in Home Assistant (stored only for a player without one)
        if not p.get("room"):
            a = player_area(snap, p["entity"])
            if a: p["room"] = a
    C0 = M.get("carousel") or {}; chosen = {e for e in [*(C0.get("players") or []), C0.get("main")] if e}   # a pair (speaker + its Music Assistant player) shows once: the half chosen for the Home carousel wins, the other is hidden as its twin
    if chosen:
        from .discovery import ma_twin
        for half in _ma_halves(snap) & chosen:
            t = ma_twin(snap, half)
            for p in M["players"]:
                if p["entity"] == half: p.pop("hidden", None)
                elif p["entity"] == t and t not in chosen: p["hidden"] = True
    M["hidden_players"] = [p["entity"] for p in M["players"] if p.get("hidden")]   # hidden in their settings: they keep all their options, but are not shown anywhere
    M["all_players"] = [dict(p) for p in M["players"] if not (p.get("hidden") and excluded_player(snap, p["entity"]) not in (None, "shown as its Music Assistant player"))]   # with the hidden ones: the automatic Home carousel picks from these, so a hidden Apple TV / TV is not replaced by one of another room
    M["players"] = [p for p in M["players"] if not p.get("hidden")]
    for p in M["players"]:
        if A.get("kiosk_player") and p["entity"] == A["kiosk_player"]: p["kiosk_player"] = True
    M["home_eligible"] = home_eligible(snap, M)
    M["carousel"] = home_carousel(M, set(snap.get("states") or {}) or None)
    M["main_player"] = M["carousel"]["main"]
    for p in M["players"]:
        p.setdefault("hash", ("hp-" if p["type"] == "homepod" else "player-") + p["entity"].split(".")[1].replace("_", "-"))
    ADV = copy.deepcopy(o.get("advanced") or {})
    return {"general": G, "rooms": rooms, "floors": floors, "home": H, "media": M, "advanced": ADV}


# ---- setup wizard helpers (pure, tested) ----

def group_rules(snap, o) -> list[dict]:
    return copy.deepcopy(o["floors"]) if o.get("floors") else default_groups(snap)


def floors_view(snap, o) -> list[dict]:
    """The room groups as the forms show them: name, icon, floors, extra areas, the shown rooms in order (`areas`) and
    all its rooms (`all`). Other (rooms in no group) is listed last when it has rooms; it has no rules."""
    rooms = o.get("rooms") or {}; rules = group_rules(snap, o); exp = expand_groups(snap, rules)
    out = []
    for g in exp:
        r = next((x for x in rules if x["name"] == g["name"]), None)
        out.append({"name": g["name"], "icon": g.get("icon"), "floors": list((r or {}).get("floors") or []), "extra": list((r or {}).get("areas") or []),
                    "hidden": bool((r or {}).get("hidden")), "owners": list((r or {}).get("owners") or []), "all": g["areas"], "areas": [a for a in g["areas"] if (rooms.get(a) or {}).get("include") is not False], "rule": r is not None})
    return out


def move_room(snap, o, area, group, ref=None, after=False) -> tuple[dict, str | None]:
    """Drag a room tile into another room group: the room goes to `group` (by name), before / after the shown room `ref` of it (no ref: first, or last when `after`).
    The extra rooms and the order are stored by apply_groups: an extra room of the group, or none when the group's floors already hold the room (back home).
    -> (options, error)."""
    view = floors_view(snap, o)
    if not any(area in g["areas"] for g in view): return o, "Only a room that is shown can be moved"
    if any(g["name"] == group and not g["rule"] for g in view) or not group:   # to Other (rooms in no group): the room leaves the group that holds it
        o = copy.deepcopy(o); rules = group_rules(snap, o); fl = next((a.get("floor_id") for a in snap.get("areas", []) if a["area_id"] == area), None)
        for g in rules:
            if area in (g.get("areas") or []): g["areas"].remove(area)
            if area in (g.get("order") or []): g["order"].remove(area)
            if fl and fl in (g.get("floors") or []) and area not in (g.get("exclude") or []): g.setdefault("exclude", []).append(area)
        o["floors"] = rules
        return o, None
    dst = next(((i, g) for i, g in enumerate(view) if g["name"] == group and g["rule"]), None)
    if not dst: return o, "This group cannot take a room. Pick one of your groups."
    i, g = dst
    areas = [a for a in g["areas"] if a != area]
    at = areas.index(ref) + (1 if after else 0) if ref in areas else (len(areas) if after else 0)
    areas.insert(at, area)
    return apply_groups(snap, o, {i: {"name": g["name"], "icon": g.get("icon"), "floors": list(g["floors"]), "extra": list(g["extra"]), "areas": areas}})


def groups_overview(snap, o) -> list[dict]:
    """Settings list: every room group (hidden ones too) with all its rooms (hidden ones too) and whether each is shown."""
    rooms = o.get("rooms") or {}; names = {a["area_id"]: a.get("name") or a["area_id"] for a in snap.get("areas") or []}
    return [{"name": g["name"], "icon": g.get("icon"), "hidden": g["hidden"], "rule": g["rule"],
             "rooms": [{"area_id": a, "name": (rooms.get(a) or {}).get("name") or names.get(a, a), "shown": (rooms.get(a) or {}).get("include") is not False} for a in g["all"]]}
            for g in floors_view(snap, o)]


def hide_group(snap, o, name, hidden=True) -> tuple[dict, str | None]:
    """The x on a group heading / the Settings switch: the group rule gets hidden: true (or loses it). The rooms' own include flags stay as they are.
    Only a group of your own can be hidden (not 'Other'). -> (options, error)."""
    view = floors_view(snap, o)
    i, g = next(((k, x) for k, x in enumerate(view) if x["name"] == name), (None, None))
    if g is None or not g["rule"]: return o, "The Other group cannot be hidden."
    return apply_groups(snap, o, {i: {"name": g["name"], "icon": g.get("icon"), "floors": list(g["floors"]), "extra": list(g["extra"]), "areas": list(g["areas"]), "hidden": bool(hidden)}})


def hidden_items(snap, o, part_names: dict | None = None, hid=(), total_rooms=()) -> list[dict]:
    """Settings > Hidden items: everything hidden with an x in edit mode, each with the call that shows it again (a ready websocket message).
    Groups, rooms, and per room: devices, cards (entities) and pop-up parts. Entities hidden in Home Assistant's own registry are not listed (not hidden by YADASH)."""
    from .discovery import default_hidden
    rooms = o.get("rooms") or {}; names = {a["area_id"]: a.get("name") or a["area_id"] for a in snap.get("areas") or []}
    states = snap.get("states") or {}; devs = {d["id"]: d.get("name") or d["id"] for d in snap.get("devices") or []}
    rname = lambda a: (rooms.get(a) if isinstance(rooms.get(a), dict) else {}).get("name") or names.get(a, a)
    out = [{"kind": "group", "name": g["name"], "call": {"type": "yadash/edit/group_hide", "name": g["name"], "hidden": False}} for g in floors_view(snap, o) if g["hidden"] and g["rule"]]
    for a in names:
        r = rooms.get(a) if isinstance(rooms.get(a), dict) else {}
        if r.get("include") is False: out.append({"kind": "room", "name": rname(a), "call": {"type": "yadash/edit/room_hide", "area_id": a, "hidden": False}})
        for d in _list_or_none(r.get("hidden_devices")) or []:
            out.append({"kind": "device", "name": devs.get(d, d), "room": rname(a), "call": {"type": "yadash/edit/device_hide", "area_id": a, "device_id": d, "hidden": False}})
        if _list_or_none(r.get("hidden")):
            cand = set(candidates(snap, a))
            for e in _list_or_none(r["hidden"]):
                if e in cand and not default_hidden(snap, e):
                    out.append({"kind": "card", "name": (states.get(e) or {}).get("attributes", {}).get("friendly_name") or e, "entity_id": e, "room": rname(a),
                                "call": {"type": "yadash/edit/card/set", "area_id": a, "entity_id": e, "shown": True}})
        from .discovery import default_off
        for e in sorted(default_off(snap, a, r) - set(r.get("show_hidden") or [])):   # power sensors hidden by default (a switch button shows their watts)
            out.append({"kind": "card", "name": (states.get(e) or {}).get("attributes", {}).get("friendly_name") or e, "entity_id": e, "room": rname(a),
                        "call": {"type": "yadash/edit/card/set", "area_id": a, "entity_id": e, "shown": True}})
        for k in _list_or_none(r.get("hidden_parts")) or []:
            out.append({"kind": "part", "name": (r.get("heading_names") or {}).get(k) or (part_names or {}).get(k) or (k[4:] if k.startswith("grp:") else k), "room": rname(a), "call": {"type": "yadash/edit/part_hide", "area_id": a, "key": k, "hidden": False}})
        if a in total_rooms and not r.get("power_total"):   # the room's Total power graph: off by default, listed where it can show (2+ power sensors)
            out.append({"kind": "card", "name": "Total power graph", "room": rname(a), "call": {"type": "yadash/edit/power_total", "area_id": a, "shown": True}})
    seen = set()
    for g in floors_view(snap, o):   # rooms YADASH leaves out by itself (nothing to show): Show keeps the tile (stored `always`)
        if g["hidden"]: continue
        for a in g["areas"]:
            if a in seen or a not in names: continue
            seen.add(a)
            if room_empty(snap, a, rooms.get(a) if isinstance(rooms.get(a), dict) else {}, hid):
                out.append({"kind": "empty", "name": rname(a), "call": {"type": "yadash/edit/room_always", "area_id": a, "always": True}})
    return out


ROOM_CONTENT = ("light", "light_group", "motion", "cover", "media_player", "climate", "camera", "lock", "fan", "vacuum")   # as the generator's has(): a room with none of these and no cards of its own gets no tile


def room_empty(snap, area, room, hid=()) -> bool:
    """True when YADASH leaves the room out by itself: no `always`, no cards of your own and no entity it shows.
    hid = the media players hidden in YADASH (resolved hidden_players); players hidden in Home Assistant are already left out by room_entities. As the generator's has()."""
    room = room or {}
    if room.get("always") or room.get("extra_cards"): return False
    ents = room_entities(snap, area, room)
    return not any([e for e in ents.get(k) or [] if not (k == "media_player" and e in hid)] for k in ROOM_CONTENT)


MAX_COLOR_DOTS = 12   # color dots in a color pop-up (two rows on a phone); the white presets do not count


def is_white_preset(p) -> bool:   # Warm, Neutral, Cool: a color temperature, not a color
    d = (p or {}).get("data") or {}
    return any(k in d for k in ("color_temp_kelvin", "color_temp", "kelvin"))


def color_dot(rgb) -> dict:
    r, g, b = (max(0, min(255, int(x))) for x in rgb)
    return {"name": "", "icon": "mdi:circle", "color": "#%02x%02x%02x" % (r, g, b), "data": {"rgb_color": [r, g, b]}}


def set_color_presets(o, op, index=None, rgb=None, presets=None, expected=None) -> tuple[dict, list]:
    """The color dots of the color pop-ups (General color presets, shared by every light): save = the light's color into dot `index`,
    add = a new dot at the end (at most MAX_COLOR_DOTS), undo = reverse only the previous addition or replacement. Returns the new options and the new list."""
    o = migrate_options(copy.deepcopy(dict(o or {})))
    g = o.setdefault("general", {})
    cur = copy.deepcopy(g.get("color_presets") if isinstance(g.get("color_presets"), list) else GENERAL["color_presets"])
    dots = [i for i, p in enumerate(cur) if not is_white_preset(p)]
    if op == "undo":
        if presets is None or expected is None or any(not isinstance(p.get("data"), dict) or not p.get("icon") for p in presets):
            raise ValueError("Invalid color undo.")
        if cur != expected:
            raise ValueError("The color list changed on another device. Nothing was undone.")
        if len(expected) == len(presets) + 1 and expected[:-1] == presets and not is_white_preset(expected[-1]):
            new = cur[:-1]
        elif len(expected) == len(presets) and sum(a != b for a, b in zip(expected, presets)) <= 1:
            new = presets
        else:
            raise ValueError("Invalid color undo.")
    elif op == "save":
        if index is None or not 0 <= index < len(dots): raise ValueError("no such color")
        new = cur; new[dots[index]] = color_dot(rgb)
    elif op == "add":
        if len(dots) >= MAX_COLOR_DOTS: raise ValueError("full")
        new = cur + [color_dot(rgb)]
    else: raise ValueError("unknown op")
    g["color_presets"] = new
    return o, new


def set_power_total(o, area, shown=True) -> dict:
    """The room's Total power graph: Hidden items > Show turns it on (rooms[area].power_total), the x in edit mode turns it off (the key is dropped)."""
    o = copy.deepcopy(o); rooms = o.setdefault("rooms", {})
    if shown: rooms.setdefault(area, {})["power_total"] = True
    elif area in rooms:
        rooms[area].pop("power_total", None)
        if not rooms[area]: del rooms[area]
    if not rooms: o.pop("rooms")
    return o


def set_room_always(o, area, always=True) -> dict:
    """Hidden items > Show on a room with nothing to show: keep its tile anyway (rooms[area].always). always false drops the key again."""
    o = copy.deepcopy(o); rooms = o.setdefault("rooms", {})
    if always: rooms.setdefault(area, {})["always"] = True
    elif area in rooms:
        rooms[area].pop("always", None)
        if not rooms[area]: del rooms[area]
    if not rooms: o.pop("rooms")
    return o


def hide_room(o, area, hidden=True, snap=None, hid=()) -> dict:
    """The x on a room tile: the room is hidden (rooms[area].include false) or shown again (the key is dropped). Same flag as the group dialog's rooms list
    and the room settings; it hides the room in every group that lists it (own floor or extra room). The group rules and the room's other options stay."""
    o = copy.deepcopy(o); rooms = o.setdefault("rooms", {})
    if hidden and (rooms.get(area) or {}).get("always"):   # a room shown with Show (nothing to show): the x takes that back; it is hidden with include false only when it has content now
        rooms[area].pop("always")
        if snap is None or not room_empty(snap, area, rooms[area], hid): rooms[area]["include"] = False
        if not rooms[area]: del rooms[area]
    elif hidden: rooms.setdefault(area, {})["include"] = False
    elif area in rooms:
        rooms[area].pop("include", None)
        if not rooms[area]: del rooms[area]
    if not rooms: o.pop("rooms")
    return o


def apply_groups(snap, o, rows: dict[int, dict] | None, reset: bool = False) -> tuple[dict, str | None]:
    """rows = group index (0-based, as floors_view lists them; one past the end = a new group) -> {name, icon, floors,
    extra (areas), areas (the rooms shown, in order), position (1-based, optional)}. Groups not in rows stay. A room of
    the group that is not picked is hidden (include: false; a new group with no rooms picked shows all of them); a room picked that the rules do not give the group becomes
    an extra room of it. A group whose name, floors, extra rooms and rooms are all cleared is removed. reset: back to
    one group per Home Assistant floor (hidden rooms stay hidden). -> (options, error)."""
    o = copy.deepcopy(o)
    if reset:
        o.pop("floors", None); return o, None
    rows = rows or {}
    picked = [a for r in rows.values() for a in r.get("areas") or []]
    if len(picked) != len(set(picked)): return o, "duplicate_room"
    view = floors_view(snap, o); cur = group_rules(snap, o)
    new, picks, pos, virtual, fresh, prev, ren = [], {}, {}, [], set(), {}, {}
    for i in range(max([len(view)] + [k + 1 for k in rows])):
        v = view[i] if i < len(view) else None
        base = next((x for x in cur if v and x["name"] == v["name"]), None)
        r = rows.get(i)
        if r is None:
            if base: new.append(copy.deepcopy(base))
            continue   # Other (no rules) comes back by itself
        if not any([(r.get("name") or "").strip(), r.get("floors"), r.get("extra"), r.get("areas")]): continue   # removed
        if v and not v["rule"] and (r.get("name") or "").strip() in ("", v["name"]) and not r.get("floors") and not r.get("extra") \
                and set(r.get("areas") or []) <= set(v["all"]):   # Other (no rules): only rooms shown / hidden
            virtual.append((v, list(r.get("areas") or []))); continue
        g = {"name": (r.get("name") or "").strip() or (v or {}).get("name") or "Group %d" % (i + 1),
             "icon": r.get("icon") or (v or {}).get("icon") or "mdi:home-outline"}
        if r.get("floors"): g["floors"] = list(r["floors"])
        ex = [a for a in (base or {}).get("exclude") or [] if a not in picked and a in (r.get("floors") and [x["area_id"] for x in snap.get("areas", []) if x.get("floor_id") in r["floors"]] or [])]   # a room moved to Other stays there, unless it is picked again
        if ex: g["exclude"] = ex
        if r["hidden"] if "hidden" in r else (base or {}).get("hidden"): g["hidden"] = True   # the whole group left off the dashboard
        ow = r["owners"] if "owners" in r else (base or {}).get("owners")
        if ow: g["owners"] = list(ow)   # Belongs to: the persons who see the group (with the administrators and the users who see everything)
        g["areas"] = list(r.get("extra") or [])
        picks[id(g)] = list(r.get("areas") or [])
        if v is None: fresh.add(id(g))
        elif v["rule"] and g["name"] != v["name"]: ren["group:" + v["name"]] = "group:" + g["name"]
        else: prev[id(g)] = set(v["all"])   # the rooms the group had before this change
        if r.get("position"): pos[id(g)] = int(r["position"])
        new.append(g)
    for g in new:   # a room picked (or named as extra) in a changed group leaves the extra rooms of every other group
        for a in (picks.get(id(g), []) + list(g.get("areas") or [])) if id(g) in picks else []:
            for h in new:
                if h is not g and a in (h.get("areas") or []): h["areas"].remove(a)
    mem, _ = _members(snap, new)
    for g, m in zip(new, mem):
        for a in picks.get(id(g), []):
            if a not in m and a not in g["areas"]: g["areas"].append(a)
    mem, _ = _members(snap, new)
    rooms = o.setdefault("rooms", {})
    for gi, (g, m) in enumerate(zip(new, mem)):
        if id(g) not in picks or (id(g) in fresh and not picks[id(g)]): continue   # a new group without rooms picked: all its rooms shown
        pick = picks[id(g)]
        for a in m:
            if a in pick:
                if (rooms.get(a) or {}).get("include") is False:
                    rooms[a].pop("include")
                    if not rooms[a]: rooms.pop(a)
            elif a not in picked and (id(g) not in prev or a in prev[id(g)]): rooms.setdefault(a, {})["include"] = False   # a room that joined with this change (added floor) stays as it was
        g.pop("order", None)
        dflt = _members(snap, new)[0][gi]
        if [a for a in dflt if a in pick] != pick: g["order"] = list(pick)
    for v, pick in virtual:
        for a in v["all"]:
            if a in pick:
                if (rooms.get(a) or {}).get("include") is False:
                    rooms[a].pop("include")
                    if not rooms[a]: rooms.pop(a)
            elif a not in picked: rooms.setdefault(a, {})["include"] = False
    names = {v["name"] for v in view}
    for k, x in enumerate(cur):   # a rule with no rooms at all is not in the view (expand_groups leaves it out): it stays, name and hidden flag included
        if x["name"] in names or any(g["name"] == x["name"] for g in new): continue
        before = [y["name"] for y in cur[:k]]; at = max([j + 1 for j, g in enumerate(new) if g["name"] in before] + [0])
        new.insert(at, copy.deepcopy(x))
    for g in [x for x in new if id(x) in pos]:
        new.remove(g); new.insert(max(0, min(len(new), pos[id(g)] - 1)), g)
    H = o.get("home") or {}
    if ren and H.get("order"):   # a renamed group keeps its place in the Home sequence (its id is "group:<name>")
        H["order"] = [ren.get(u, u) if isinstance(u, str) else u for u in H["order"]]
    for g in new:
        if not g.get("areas"): g.pop("areas", None)
    if not rooms: o.pop("rooms")
    if new == default_groups(snap): o.pop("floors", None)
    else: o["floors"] = new
    return o, None


# Media player kinds by integration (registry platform). A TV or set-top box gets a remote pop-up, never the speaker favourites / talk field.
# Extend here: platform -> "tv" (TVs, set-top boxes, media centre software). Cast and Apple TV decide per device model (below).
TV_PLATFORMS = {p: "tv" for p in (
    "webostv", "lg_netcast", "lg_thinq", "samsungtv", "samsungtv_smart", "samsungtv_tizen", "tizen", "braviatv", "philips_js", "panasonic_viera",
    "vizio", "hisense_tv", "hisense", "vidaa", "sharp_aquos", "tcl", "androidtv", "androidtv_remote", "firetv", "roku", "kodi", "plex", "jellyfin",
    "emby", "harmony", "hdmi_cec", "nvidia_shield", "xbox", "ps4", "playstation_network", "directv", "dish", "mediaroom", "horizon", "ziggo_mediabox_xl",
    "bouygues", "freebox", "orange", "magenta_tv")}
BOX_PLATFORMS = {"androidtv", "androidtv_remote", "firetv", "roku", "kodi", "plex", "jellyfin", "emby", "harmony", "hdmi_cec", "nvidia_shield", "xbox", "ps4",
                 "playstation_network", "directv", "dish", "mediaroom", "horizon", "ziggo_mediabox_xl", "bouygues", "freebox", "orange", "magenta_tv"}   # boxes, not screens
CAST_TV_MODELS = ("chromecast", "google tv", "android tv", "shield", "bravia", "tv")   # a Cast device with one of these in its model is a screen (else a speaker)
HOMEPOD_MODELS = ("homepod", "audioaccessory")


def _device(snap, eid: str) -> dict:
    d = registry_map_cached(snap).get(eid, {}).get("device_id")
    return device_index(snap).get(d, {}) if d else {}


def guess_type(snap, eid: str) -> str:
    """A media player's kind from the registry platform, the device model and the device class: apple_tv / homepod / tv (also set-top boxes
    and media centre software) / music (any speaker)."""
    reg = registry_map_cached(snap).get(eid, {})
    a = snap["states"].get(eid, {}).get("attributes", {})
    d = _device(snap, eid); plat = reg.get("platform"); model = (str(d.get("model") or "") + " " + str(d.get("model_id") or "")).strip().lower()
    if plat == "apple_tv":   # the model says HomePod even when it was renamed; no model: the name
        return "homepod" if any(m in model for m in HOMEPOD_MODELS) or (not model and "homepod" in (a.get("friendly_name") or "").lower()) else "apple_tv"
    if plat == "cast":
        return "tv" if a.get("device_class") == "tv" or any(m in model for m in CAST_TV_MODELS) else "music"
    if a.get("device_class") == "tv" or plat in TV_PLATFORMS:
        return TV_PLATFORMS.get(plat, "tv")
    return "music"


# Media players left out of the automatic player list (they start out hidden; the Media players dialog shows them again). platform -> why.
NOT_PLAYER_PLATFORMS = {
    "browser_mod": "a browser", "fully_kiosk": "a browser", "mobile_app": "a phone or tablet app", "kiosker": "a browser", "wallpanel": "a browser",
    "spotify": "a music account, not a speaker", "plex": "a media server session", "jellyfin": "a media server session", "emby": "a media server session",
    "group": "a group of other players", "universal": "a combination of other players", "media_player_template": "a combination of other players",
    "alexa_media": "a voice assistant", "unifiprotect": "a camera speaker", "ring": "a camera speaker", "reolink": "a camera speaker", "frigate": "a camera speaker", "scrypted": "a camera speaker",
}
PLAY_BITS = 1 | 512 | 2048 | 16384 | 128   # pause, play media, select source, play, turn on: without any of these it cannot play anything
DISPLAY_MODELS = ("nest hub", "home hub", "smart display", "echo show")


def excluded_player(snap, eid: str) -> str | None:
    """Why a media player is not a real speaker or screen (left out of the automatic player list, the talk field and room alerts), None = it is one.
    Browsers, accounts, server sessions, groups, camera speakers, voice assistant displays, players that cannot play, and the Music Assistant
    speaker of a linked pair (the speaker and its Music Assistant player are one player: the Music Assistant one, with the speaker as its linked device).
    Only automatic defaults: a player you picked or switched on stays (stored settings win)."""
    plat = registry_map_cached(snap).get(eid, {}).get("platform")
    if plat in NOT_PLAYER_PLATFORMS: return NOT_PLAYER_PLATFORMS[plat]
    if any(m in str(_device(snap, eid).get("model") or "").lower() for m in DISPLAY_MODELS): return "a voice assistant display"
    s = snap["states"].get(eid) or {}; a = s.get("attributes") or {}; f = a.get("supported_features")
    if f is not None and s.get("state") not in ("unavailable", "unknown") and not int(f) & PLAY_BITS: return "it cannot play anything"
    if plat != "music_assistant" and eid in _ma_halves(snap): return "shown as its Music Assistant player"
    if plat == "music_assistant" and eid in _atv_twins(snap): return "shown as its Apple TV"   # Music Assistant also offers an Apple TV as an AirPlay speaker: the Apple TV itself is the player (remote, apps), not twice
    return None


def _ma_halves(snap) -> set:
    """Speakers (not Music Assistant) that have a linked Music Assistant player; once per snapshot. Without Music Assistant: none."""
    got = snap.get("_mahalves")
    if got is None:
        from .discovery import ma_in_use, ma_twin
        m = set(); atv = set()
        if ma_in_use(snap):
            reg = registry_map_cached(snap)
            for e in snap["states"]:
                if e.startswith("media_player.") and reg.get(e, {}).get("platform") not in ("music_assistant", None) and reg.get(e, {}).get("platform") not in NOT_PLAYER_PLATFORMS:
                    t = ma_twin(snap, e)
                    if t and t != e and t in snap["states"]:
                        if guess_type(snap, e) == "apple_tv": atv.add(t)   # an Apple TV stays the player (it has the remote); its Music Assistant AirPlay twin is the one left out
                        else: m.add(e)
        got = snap["_mahalves"] = (m, atv)   # both in one assignment: an executor job and the event loop may read it at the same time
    return got[0]


def _atv_twins(snap) -> set:
    """Music Assistant players that are the AirPlay twin of an Apple TV (not a HomePod: that one stays shown as its Music Assistant player)."""
    _ma_halves(snap)
    return snap["_mahalves"][1]


def found_players(snap, ents: list[str]) -> list[dict]:
    """Player settings for automatically found players: the kind, and hidden for those that are not real players (excluded_player)."""
    return [{"entity": e, "type": guess_type(snap, e), **({"hidden": True} if excluded_player(snap, e) else {})} for e in ents]


def player_area(snap, e: str) -> str | None:
    """The area of a player in Home Assistant: its own, else its device's."""
    r = registry_map_cached(snap).get(e, {})
    return r.get("area_id") or next((d.get("area_id") for d in snap.get("devices", []) if d["id"] == r.get("device_id")), None)


def detected_players(snap, ents: list[str]) -> list[dict]:
    """Player settings derived from the registry and attributes (stored settings win, these are only the defaults): the kind,
    the room (area of the entity or its device), `tv` on a music player in the room of the first TV (its input shows in the
    subtitle) and, on that TV, `atv_source` = the input named like an Apple TV. What cannot be derived is left out."""
    reg = registry_map_cached(snap); dev = {d["id"]: d.get("area_id") for d in snap.get("devices", [])}
    pl = found_players(snap, ents)
    for p in pl:
        r = reg.get(p["entity"], {}); a = r.get("area_id") or dev.get(r.get("device_id"))
        if a: p["room"] = a
    tvs = [p for p in pl if p["type"] == "tv" and not p.get("hidden")]
    tv = next((p for p in tvs if registry_map_cached(snap).get(p["entity"], {}).get("platform") not in BOX_PLATFORMS), tvs[0] if tvs else None)   # a screen before a box
    if tv:
        src = next((x for x in snap["states"].get(tv["entity"], {}).get("attributes", {}).get("source_list") or [] if any(k in str(x).lower() for k in ("apple", "atv"))), None)
        if src: tv["atv_source"] = src
        for p in pl:
            if p["type"] == "music" and not p.get("hidden") and tv.get("room") and p.get("room") == tv["room"]: p["tv"] = True
    return pl


def tts_available(snap) -> bool:
    """Text-to-speech is set up in HA (any tts.* entity): the talk fields show by default only then."""
    return any(e.startswith("tts.") for e in snap["states"])


def assist_available(snap) -> bool:
    """HA has an Assist (conversation) agent: the Assist chip shows by default only then."""
    return any(e.startswith("conversation.") for e in snap["states"])


def assistant_card_available(snap) -> bool:
    """The Assistant card (custom:chat-assistant) is provided on this system (snap["cards"]) and HA has an Assist agent: only then it is on by default."""
    return assist_available(snap) and "chat-assistant" in (snap.get("cards") or [])


def tts_players_of(snap, ents: list[str]) -> list[str]:
    """The players a talk field can speak on: speakers and HomePods (not TVs / Apple TVs) that can play media and are not hidden, disabled or excluded (excluded_player)."""
    reg = registry_map_cached(snap); st = snap["states"]; out = []
    for e in ents:
        r = reg.get(e, {}); f = (st.get(e) or {}).get("attributes", {}).get("supported_features")
        if r.get("hidden_by") or r.get("disabled_by") or guess_type(snap, e) not in ("music", "homepod") or excluded_player(snap, e): continue
        if f is not None and not int(f) & 512: continue   # PLAY_MEDIA
        out.append(e)
    return out


def default_tts_players(snap) -> list[str]:
    """Home talk bar default: every compatible player (none, or no TTS set up = no bar)."""
    if not tts_available(snap): return []
    return tts_players_of(snap, sorted(e for e in snap["states"] if e.startswith("media_player.")))


def effective_home(snap, h: dict | None) -> dict:
    """The Home options with the defaults filled in where nothing is stored: talk bar players, Assist on. A stored value (also an explicit off / empty) wins."""
    h = dict(h or {})
    t = dict(h.get("tts") or {})
    if t.get("players") is None:
        pl = default_tts_players(snap)
        if pl: t["players"] = pl; h["tts"] = t
    a = dict(h.get("assistant") or {})
    if "enabled" not in a and assistant_card_available(snap): a["enabled"] = True; h["assistant"] = a
    return h


def weather_entities(st) -> list[str]:
    return sorted(e for e in st if e.startswith("weather."))


def default_weather(st) -> str | None:
    """The weather entity with the richest forecast support (daily / hourly / twice-daily bits of supported_features),
    then the most attributes; ties alphabetical."""
    def score(e):
        a = (st[e] or {}).get("attributes") or {}
        return (-bin(int(a.get("supported_features") or 0) & 7).count("1"), -len(a), e)
    return min(weather_entities(st), key=score, default=None)


def default_players(snap, o, rooms: dict) -> list[str]:
    """Every media player (any platform, no allow-list): those of the shown rooms first, in room order, then the rest.
    Left out: hidden or disabled in the registry, and those the user hid in a room."""
    from .discovery import default_hidden
    out = []
    for rid in shown_rooms(snap, o):
        if rid in rooms: out += [e for e in room_entities(snap, rid, rooms[rid])["media_player"] if e not in out]
    reg = registry_map_cached(snap)
    user_hidden = {e for r in rooms.values() for e in r.get("hidden") or []}
    out += [e for e in sorted(snap["states"]) if e.startswith("media_player.") and e not in out and e not in user_hidden
            and not default_hidden(snap, e) and not reg.get(e, {}).get("disabled_by")]
    return out


def shown_rooms(snap, o) -> list[str]:
    return [a for f in floors_view(snap, o) for a in f["areas"]]


def _shown(snap, room, e):
    from .discovery import default_hidden
    if default_hidden(snap, e): return e in (room.get("show_hidden") or [])   # hidden in Home Assistant: only when shown on purpose
    h = room.get("hidden")
    return e not in h if h is not None else True


def device_ticked(snap, area_id, room) -> list[str]:
    """Group keys (device id, or entity:<id> for an entity without device) that the room shows today."""
    from .discovery import device_groups
    hd = set(room.get("hidden_devices") or [])
    return [k for k, _, ents in device_groups(snap, area_id) if k not in hd and any(_shown(snap, room, e) for e in ents)]


def apply_devices(snap, area_id, room, ticked, before=None) -> dict:
    """Wizard answer -> room options. Unticked device = hidden_devices (also hides its future entities);
    ticking one whose entities were all hidden shows them again. Only the dashboard changes, never the registry."""
    from .discovery import default_hidden, device_groups
    room = copy.deepcopy(room or {}); ticked = set(ticked)
    before = set(device_ticked(snap, area_id, room) if before is None else before)   # before = what the form showed
    if before == ticked:
        return room
    cand = candidates(snap, area_id)
    defh = [e for e in cand if default_hidden(snap, e)]
    H = list(room["hidden"]) if room.get("hidden") is not None else list(defh)
    hd = list(room.get("hidden_devices") or [])
    for key, _, ents in device_groups(snap, area_id):
        was, now = key in before, key in ticked
        if was == now: continue
        if not now:
            if key.startswith("entity:"):
                if ents[0] not in H: H.append(ents[0])
                if ents[0] in (room.get("show_hidden") or []):   # a hidden-in-HA entity shown on purpose: untick = off again
                    room["show_hidden"] = [e for e in room["show_hidden"] if e != ents[0]]
                    if not room["show_hidden"]: room.pop("show_hidden")
            elif key not in hd: hd.append(key)
            continue
        if key in hd: hd.remove(key)
        if not any(e not in H for e in ents):
            H = [e for e in H if e not in ents]
        if all(default_hidden(snap, e) for e in ents):   # a device with only entities hidden in Home Assistant: ticked = show them on purpose
            sh = list(room.get("show_hidden") or []); room["show_hidden"] = sh + [e for e in ents if e not in sh]
    if hd: room["hidden_devices"] = hd
    else: room.pop("hidden_devices", None)
    if sorted(H) == sorted(defh): room.pop("hidden", None)
    else: room["hidden"] = H
    return room


# ---- dashboard edit mode helpers (pure, tested); same option keys as the options flow ----

def card_shown(snap, area_id, room, entity) -> bool:
    from .discovery import room_entities
    return any(entity in v for v in room_entities(snap, area_id, room or {}).values())


def set_card_shown(snap, area_id, room, entity, shown: bool) -> dict:
    """Show or hide the generated card(s) of one entity in a room: the room's hidden / extra lists (never the registry)."""
    from .discovery import default_hidden
    room = copy.deepcopy(room or {})
    if card_shown(snap, area_id, room, entity) == shown:
        return room
    cand = candidates(snap, area_id)
    defh = [e for e in cand if default_hidden(snap, e)]
    if entity in (room.get("extra") or []) and not shown:
        room["extra"] = [e for e in room["extra"] if e != entity]
        if not room["extra"]: room.pop("extra")
        return room
    if entity not in cand:   # not in this area: show it as an extra entity
        if shown: room["extra"] = (room.get("extra") or []) + [entity]
        return room
    from .discovery import default_off
    unhid = {**room, "hidden": [e for e in room["hidden"] if e != entity]} if room.get("hidden") is not None else room
    if not default_hidden(snap, entity) and entity in default_off(snap, area_id, unhid):   # hidden by default (a switch button shows its watts): the show_hidden list too
        if unhid is not room:
            room = unhid
            if sorted(room["hidden"]) == sorted(defh): room.pop("hidden")
    if default_hidden(snap, entity) or entity in default_off(snap, area_id, room):   # hidden in Home Assistant: the room's show_hidden list
        sh = [e for e in room.get("show_hidden") or [] if e != entity] + ([entity] if shown else [])
        if sh: room["show_hidden"] = sh
        else: room.pop("show_hidden", None)
        return room
    H = list(room["hidden"]) if room.get("hidden") is not None else list(defh)
    H = [e for e in H if e != entity] + ([] if shown else [entity])
    if sorted(H) == sorted(defh): room.pop("hidden", None)
    else: room["hidden"] = H
    return room


def group_keys(cards) -> list[tuple[str, str]]:
    """Each heading starts a group. Keep old keys unless a duplicate collides with a literal heading."""
    headings = [c for c in cards or [] if isinstance(c, dict) and c.get("type") == "heading"]
    titles = [str(c.get("heading") or "").strip() or "Group" for c in headings]
    reserved = {"grp:" + title for title in titles}
    seen: dict[str, int] = {}
    used: set[str] = set()
    out = []
    for c, title in zip(headings, titles):
        n = seen[title] = seen.get(title, 0) + 1
        stem = "grp:" + title
        key = stem if n == 1 else f"{stem}#{n}"
        if key in used or (n > 1 and key in reserved):
            layout = c.get("view_layout")
            card_id = layout.get("yadash_id") if isinstance(layout, dict) else None
            if card_id:
                key = f"grp:@{card_id}"
            while key in reserved or key in used:
                n += 1
                key = f"{stem}#{n}"
        used.add(key)
        out.append((key, title))
    return out

def set_room_cards(room, cards) -> dict:
    """The cards added to a room pop-up in edit mode (stored as the room's extra_cards, inserted by the generator)."""
    room = copy.deepcopy(room or {})
    cards = [c for c in cards or [] if isinstance(c, dict) and c.get("type")]
    if cards: room["extra_cards"] = cards
    else: room.pop("extra_cards", None)
    return room


def migrate_groups(snap, opts) -> dict:
    """Version 4 -> 5: room groups become rules. Stored groups of older versions list their rooms; a room in none of
    them was hidden, so it gets include: false. Each group then takes the Home Assistant floors whose rooms it holds
    (rooms of that floor elsewhere stay explicit there, hidden ones may follow), keeps the rest as extra rooms and its
    room order: the dashboard stays the same, and new rooms on those floors appear in the group. Idempotent."""
    o = copy.deepcopy(dict(opts or {}))
    o.pop("room_order", None)
    if not o.get("floors") or any("floors" in g or "order" in g for g in o["floors"]):
        return o
    old = o["floors"]
    have = {a for f in old for a in f.get("areas") or []}
    rooms = o.setdefault("rooms", {})
    for a in snap.get("areas", []):
        if a["area_id"] not in have: rooms.setdefault(a["area_id"], {})["include"] = False
    if not rooms: o.pop("rooms")
    where = {a: gi for gi, g in enumerate(old) for a in g.get("areas") or []}
    by_floor: dict[str, list[str]] = {}
    for a in snap.get("areas", []):
        if a.get("floor_id"): by_floor.setdefault(a["floor_id"], []).append(a["area_id"])
    afl = {a["area_id"]: a.get("floor_id") for a in snap.get("areas", [])}
    new, taken = [], set()
    for gi, g in enumerate(old):
        A = list(g.get("areas") or [])
        fl = [f["floor_id"] for f in _floors(snap) if f["floor_id"] not in taken and any(where.get(a) == gi for a in by_floor.get(f["floor_id"], []))]   # rooms of it in other groups stay explicit there
        taken |= set(fl)
        r = {k: v for k, v in g.items() if k != "areas"}
        if fl: r["floors"] = fl
        ex = [a for a in A if afl.get(a) not in fl]
        if ex: r["areas"] = ex
        r["_A"] = A
        new.append(r)
    mem, _ = _members(snap, new)
    for r, m in zip(new, mem):
        A = r.pop("_A")
        if [a for a in m if a in A] != A: r["order"] = A
    o["floors"] = new
    return o


def set_card_order_to(snap, area_id, room, entity, ref, after: bool) -> dict:
    """Drag and drop: put one entity's card before / after another card of the same kind (lights, sensors, ...): the room's order list."""
    from .discovery import categorise, room_entities
    room = copy.deepcopy(room or {})
    shown = [e for v in room_entities(snap, area_id, room).values() for e in v]
    if entity == ref or entity not in shown or ref not in shown or categorise(snap, entity) != categorise(snap, ref): return room
    shown.remove(entity)
    shown.insert(shown.index(ref) + (1 if after else 0), entity)
    room["order"] = shown
    return room


INPUT_RE = re.compile(r"^(tv|hdmi.*|line[- _]?in.*|optical.*|analog.*|aux.*|phono)$", re.I)
INPUT_ICONS = [("tv", "TV", "mdi:hdmi-port"), ("record", "Record player", "mdi:album"), ("cd", "CD player", "mdi:disc-player"), ("radio", "Radio", "mdi:radio"),
               ("game", "Game console", "mdi:controller"), ("computer", "Computer", "mdi:laptop"), ("phone", "Phone", "mdi:cellphone"), ("microphone", "Microphone", "mdi:microphone"), ("input", "Generic input", "mdi:import")]   # the short list for the media card's input button


def input_source(snap: dict, entities) -> str | None:
    """The physical input (TV, HDMI, line-in, optical, ...) in the source list of the player or its linked speaker, or None."""
    for x in entities:
        if not x or x == "none": continue
        src = next((v for v in snap["states"].get(x, {}).get("attributes", {}).get("source_list") or [] if INPUT_RE.match(str(v).strip())), None)
        if src: return src
    return None

