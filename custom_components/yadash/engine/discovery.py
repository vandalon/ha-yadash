"""What a fresh install shows: per area, the entities grouped by what the dashboard does with them."""
from __future__ import annotations

import re
from typing import Any

CATEGORIES = ("light", "light_group", "motion", "cover", "media_player", "climate", "camera", "lock", "fan", "vacuum",
              "door", "window", "switch", "sensor", "scene", "water_heater", "humidifier", "valve", "safety")
MOTION_CLASSES = ("motion", "occupancy", "presence")
DOOR_CLASSES = ("door", "garage_door", "opening")   # opening: a contact sensor without an override (the Home doors tile counts it too)
WINDOW_CLASSES = ("window",)
SENSOR_CLASSES = ("temperature", "humidity", "illuminance", "power", "carbon_dioxide", "pm25", "pm10", "pm1", "aqi", "volatile_organic_compounds", "volatile_organic_compounds_parts")
SAFETY_CLASSES = ("moisture", "smoke", "gas", "carbon_monoxide")   # leak, smoke, gas, CO: a tile in the room (and the room's alert badge)


def area_entities(snap: dict[str, Any]) -> dict[str, list[str]]:
    """area_id -> entity ids in that area (own area, else the device's), registry order; disabled entities left out."""
    dev_area = {d["id"]: d.get("area_id") for d in snap.get("devices", [])}
    out: dict[str, list[str]] = {a["area_id"]: [] for a in snap.get("areas", [])}
    for e in snap.get("entities", []):
        if e.get("disabled_by"):
            continue
        area = e.get("area_id") or dev_area.get(e.get("device_id"))
        if area in out:
            out[area].append(e["entity_id"])
    return out


AREA_HINT = ("YADASH builds rooms from the areas and floors you set up in Home Assistant. {what} To fix this, open Settings > Areas, labels & zones "
             "in Home Assistant, add your rooms as areas (and your floors, if you like), then give each device its area (open the device and choose its area). "
             "The dashboard picks up the changes by itself.")
AREA_NONE = "No areas were found, so the dashboard has no rooms yet."


def unassigned(snap: dict[str, Any]) -> list[str]:
    """Names of the devices (and device-less entities) with something a room would show but no area: they appear in no room."""
    dev = {d["id"]: d for d in snap.get("devices", [])}
    areas = {a["area_id"] for a in snap.get("areas", [])}
    out: dict[str, str] = {}
    for e in snap.get("entities", []):
        if e.get("disabled_by") or e.get("hidden_by") or e.get("entity_category"): continue
        d = dev.get(e.get("device_id"))
        if (e.get("area_id") or (d or {}).get("area_id")) in areas or categorise(snap, e["entity_id"]) is None: continue
        key = e.get("device_id") or e["entity_id"]
        if key not in out:
            out[key] = (d or {}).get("name_by_user") or (d or {}).get("name") or (snap["states"].get(e["entity_id"], {}).get("attributes", {}).get("friendly_name")) or e["entity_id"]
    return sorted(out.values(), key=str.lower)


def area_warning(snap: dict[str, Any]) -> str:
    """Plain-English warning for the wizard and the dashboard: no areas, or devices without one. Empty = all fine."""
    if not snap.get("areas"): return AREA_HINT.format(what=AREA_NONE)
    n = len(unassigned(snap))
    if not n: return ""
    return AREA_HINT.format(what="%d device%s ha%s no area, so %s in no room." % (n, "" if n == 1 else "s", "s" if n == 1 else "ve", "it appears" if n == 1 else "they appear"))


def registry_map(snap: dict[str, Any]) -> dict[str, dict]:
    return {e["entity_id"]: e for e in snap.get("entities", [])}


def light_group_members(group, members):
    """Count each light once, even in overlapping or circular groups."""
    seen, lights, todo = set(), set(), [group]
    while todo:
        entity = todo.pop()
        if entity in seen: continue
        seen.add(entity)
        children = members(entity)
        if isinstance(children, (list, tuple, set)):
            todo.extend(c for c in children if isinstance(c, str))
        elif entity != group:
            lights.add(entity)
    return lights


def device_class(snap: dict[str, Any], eid: str) -> str | None:
    s = snap["states"].get(eid)
    return (s or {}).get("attributes", {}).get("device_class")


def categorise(snap: dict[str, Any], eid: str) -> str | None:
    """The room category of one entity, None when the dashboard does not show it in a room."""
    st = snap["states"].get(eid)
    if st is None:
        return None
    reg = registry_map_cached(snap).get(eid, {})
    if reg.get("entity_category"):
        return None
    dom = eid.split(".", 1)[0]
    dc = st.get("attributes", {}).get("device_class")
    if dom == "light":
        return "light_group" if "entity_id" in st.get("attributes", {}) else "light"
    if dom == "binary_sensor":
        if dc in MOTION_CLASSES:
            return "motion"
        if dc in DOOR_CLASSES:
            return "door"
        if dc in WINDOW_CLASSES:
            return "window"
        if dc in SAFETY_CLASSES:
            return "safety"
        return None
    if dom == "sensor":
        return "sensor" if dc in SENSOR_CLASSES else None
    if dom in ("cover", "media_player", "climate", "camera", "lock", "fan", "vacuum", "switch", "water_heater", "humidifier", "valve"):
        return dom
    if dom in ("scene", "script"):
        return "scene"
    return None


def registry_map_cached(snap: dict[str, Any]) -> dict[str, dict]:
    m = snap.get("_regmap")
    if m is None:
        m = snap["_regmap"] = registry_map(snap)
    return m


BUILD_MEMOS = ("_devix", "_mprows", "_switchable", "_devents", "_cars")   # lookup memos on the snapshot (here, top_power.py, ev.py)


def clear_build_memos(snap: dict[str, Any]) -> None:
    """Made again by each resolve and build: a snapshot changed between two builds (the tests do that) gets no stale lookups."""
    for k in BUILD_MEMOS: snap.pop(k, None)


def _media_rows(snap: dict[str, Any]) -> list[tuple[str, dict]]:
    """The registry rows of media players, in registry order, once per snapshot: a scan of every entity per speaker lookup is slow."""
    m = snap.get("_mprows")
    if m is None:
        m = snap["_mprows"] = [(e, x) for e, x in registry_map_cached(snap).items() if e.startswith("media_player.")]
    return m


def device_index(snap: dict[str, Any]) -> dict[str, dict]:
    """Devices by id (the first one of an id, as a scan with next() finds it), once per snapshot: a scan per lookup is slow with many devices."""
    m = snap.get("_devix")
    if m is None:
        m = {}
        for d in snap.get("devices") or []: m.setdefault(d.get("id"), d)
        snap["_devix"] = m
    return m


def default_hidden(snap: dict[str, Any], eid: str) -> bool:
    """Shown by default unless hidden in the entity registry."""
    return bool(registry_map_cached(snap).get(eid, {}).get("hidden_by"))


def switch_power_map(snap: dict[str, Any]) -> dict[str, list[str]]:
    """Power sensor -> the switches whose button shows its watts (as the generator's switch_power: a power sensor on the
    switch's own device, the load before the plug's own use, when the switch has no power attribute of its own)."""
    m = snap.get("_swpow")
    if m is None:
        st = snap["states"]; dev: dict[str, Any] = {}; ps: dict[str, list[str]] = {}
        for x in snap.get("entities", []):
            e, d = x["entity_id"], x.get("device_id"); dev[e] = d
            if d and e.startswith("sensor.") and e in st and st[e]["attributes"].get("device_class") == "power": ps.setdefault(d, []).append(e)
        m = {}
        for e, d in dev.items():
            if not d or d not in ps or e not in st or categorise(snap, e) != "switch": continue
            a = st[e]["attributes"]
            if any(isinstance(a.get(k), (int, float)) and not isinstance(a.get(k), bool) for k in ("current_power_w", "power")): continue
            m.setdefault(sorted(ps[d], key=lambda p: (p.endswith("_device_power"), p))[0], []).append(e)
        snap["_swpow"] = m
    return m


def _default_off(snap: dict[str, Any], shown: list[str]) -> set[str]:
    """Of the shown entities: the power sensors whose watts a shown switch button already shows (hidden by default, `show_hidden` shows them)."""
    tw = switch_power_map(snap)
    if not tw: return set()
    on = set(shown)
    return {e for e in shown if e in tw and not default_hidden(snap, e) and any(s in on for s in tw[e])}


def default_off(snap: dict[str, Any], area_id: str, room: dict[str, Any]) -> set[str]:
    """The power sensors of a room that are hidden by default because a switch button in it already shows their watts."""
    return _default_off(snap, [e for v in room_entities(snap, area_id, {**room, "show_hidden": list(set(room.get("show_hidden") or []) | set(switch_power_map(snap)))}).values() for e in v])


def candidates(snap: dict[str, Any], area_id: str) -> list[str]:
    """Every entity of the area the room pop-up can show (the list the options flow offers)."""
    return [e for e in area_entities_cached(snap).get(area_id, []) if categorise(snap, e)]


def area_entities_cached(snap: dict[str, Any]) -> dict[str, list[str]]:
    m = snap.get("_areaents")
    if m is None:
        m = snap["_areaents"] = area_entities(snap)
    return m


def room_entities(snap: dict[str, Any], area_id: str, room: dict[str, Any]) -> dict[str, list[str]]:
    """Category -> shown entity ids of a room: the area's entities minus `hidden`, plus `extra`. Entities hidden in Home
    Assistant's entity registry are left out unless named in `show_hidden` (or `extra`),
    sorted by the optional `order` list (entity ids; others keep their place after)."""
    hidden = room.get("hidden")
    hd = set(room.get("hidden_devices") or [])
    reg = registry_map_cached(snap)
    show_hidden = set(room.get("show_hidden") or [])   # hidden in Home Assistant (or hidden by default, below), shown on the dashboard on purpose
    shown = [e for e in candidates(snap, area_id)
             if reg.get(e, {}).get("device_id") not in hd and (e in show_hidden if default_hidden(snap, e) else (e not in hidden if hidden is not None else True))]
    off = _default_off(snap, shown)
    if off: shown = [e for e in shown if e not in off or e in show_hidden]
    for e in room.get("extra", []) or []:
        if e not in shown and e in snap["states"]:
            shown.append(e)
    order = room.get("order") or []
    if order:
        rank = {e: i for i, e in enumerate(order)}
        shown = sorted(shown, key=lambda e: rank.get(e, len(order)))
    out: dict[str, list[str]] = {c: [] for c in CATEGORIES}
    for e in shown:
        c = room.get("category", {}).get(e) or categorise(snap, e)
        if c in out:
            out[c].append(e)
    return out


CATEGORY_NAMES = {"light": "light", "light_group": "light group", "motion": "motion", "cover": "cover", "media_player": "media",
                  "climate": "climate", "camera": "camera", "lock": "lock", "fan": "fan", "vacuum": "vacuum", "door": "door",
                  "window": "window", "switch": "switch", "sensor": "sensor"}


HIDDEN_NOTE = ", hidden in HA"   # marks a choice that is hidden in Home Assistant (off by default, sorted last)


def device_groups(snap: dict[str, Any], area_id: str) -> list[tuple[str, str, list[str]]]:
    """The area's dashboard candidates grouped per device: (key, label, entity ids). key = device id, or
    entity:<entity_id> for an entity without a device."""
    reg = registry_map_cached(snap)
    names = {d["id"]: d.get("name") for d in snap.get("devices", [])}
    groups: dict[str, list[str]] = {}
    for e in candidates(snap, area_id):
        d = reg.get(e, {}).get("device_id")
        groups.setdefault(d if d else "entity:" + e, []).append(e)
    out = []
    split: dict[str, list[str]] = {}
    for k, ents in groups.items():   # an entity hidden in Home Assistant is its own choice, off by default
        vis = [e for e in ents if not default_hidden(snap, e)]
        if vis and len(vis) != len(ents) and not k.startswith("entity:"):
            split[k] = vis
            for e in ents:
                if e not in vis: split["entity:" + e] = [e]
        else: split[k] = ents
    for k, ents in split.items():
        fn = snap["states"].get(ents[0], {}).get("attributes", {}).get("friendly_name") or ents[0]
        name = (names.get(k) if not k.startswith("entity:") else None) or fn
        cats = []
        for e in ents:
            c = CATEGORY_NAMES.get(categorise(snap, e) or "")
            if c and c not in cats: cats.append(c)
        hid = all(default_hidden(snap, e) for e in ents)
        out.append((k, ("%s (%s)" % (name, ", ".join(cats)) if cats else name) + (HIDDEN_NOTE if hid else ""), ents))
    return out


_NOT_ALNUM = re.compile(r"[^0-9a-z]")


def _norm_uid(x) -> str:
    return _NOT_ALNUM.sub("", str(x or "").lower())


def same_device(a, b) -> bool:
    """Two unique_ids of one physical speaker: equal, or one is the other with Music Assistant's AirPlay prefix ("ap" + the MAC without colons, e.g.
    apaabbccddee02 for the Apple entity AA:BB:CC:DD:EE:02). A Sonos shares its RINCON_... id as is."""
    a, b = _norm_uid(a), _norm_uid(b)
    return bool(a and b and (a == b or a == "ap" + b or b == "ap" + a))


def _same_device_keys(uid) -> tuple[str, ...]:
    """The normalised unique_ids that same_device() matches with uid (lookup keys for _ma_index)."""
    u = _norm_uid(uid)
    if not u: return ()
    return (u, "ap" + u) + ((u[2:],) if u.startswith("ap") and u[2:] else ())


def _ma_index(snap: dict[str, Any]) -> dict[str, Any]:
    """Lookups for the speaker matching, once per snapshot: devices by id, Music Assistant media players by normalised unique_id and
    by the MAC in their AirPlay id, other media players by normalised unique_id. Replaces a scan of every entity per speaker."""
    ix = snap.get("_maindex")
    if ix is None:
        ma_uid: dict[str, list] = {}; ma_mac: dict[str, list] = {}; other_uid: dict[str, list] = {}
        for e in snap.get("entities") or []:
            eid = e["entity_id"]
            if not eid.startswith("media_player."): continue
            if e.get("platform") == "music_assistant":
                ma_uid.setdefault(_norm_uid(e.get("unique_id")), []).append(eid)
                u = str(e.get("unique_id") or "").lower()
                if u.startswith("ap"): ma_mac.setdefault(u[2:], []).append(eid)
            else:
                other_uid.setdefault(_norm_uid(e.get("unique_id")), []).append(eid)
        ix = snap["_maindex"] = {"devs": {d.get("id"): d for d in snap.get("devices") or []}, "ma_uid": ma_uid, "ma_mac": ma_mac, "other_uid": other_uid}
    return ix


def macs_of(snap, entity: str) -> set[str]:
    """MAC addresses (lower case, no colons) of an entity's device, from the device registry connections."""
    dev = _ma_index(snap)["devs"].get(registry_map_cached(snap).get(entity, {}).get("device_id"))
    return set((dev or {}).get("macs") or [])


def airplay_match(snap, entity: str, ma_entity: str) -> bool:
    """The Music Assistant player is the AirPlay one of this speaker: its id is "ap" + the MAC of the speaker's device."""
    uid = str(registry_map_cached(snap).get(ma_entity, {}).get("unique_id") or "").lower()
    return uid.startswith("ap") and uid[2:] in macs_of(snap, entity)


def link_how(snap, a: str, b: str) -> str:
    """How two linked entities were matched: unique_id | name | area."""
    reg = {e["entity_id"]: e for e in snap.get("entities") or []}
    if airplay_match(snap, a, b) or airplay_match(snap, b, a) or str((reg.get(b) or {}).get("unique_id") or "").lower().startswith("ap") and same_device((reg.get(a) or {}).get("unique_id"), (reg.get(b) or {}).get("unique_id")): return "airplay"
    if same_device((reg.get(a) or {}).get("unique_id"), (reg.get(b) or {}).get("unique_id")): return "unique_id"
    ar = (reg.get(a) or {}).get("area_id")
    return "area" if ar and ar == (reg.get(b) or {}).get("area_id") and a.split(".", 1)[1].removeprefix("ma_") != b.split(".", 1)[1].removeprefix("ma_") else "name"


def ma_twin(snap: dict[str, Any], entity: str, hint: str | None = None) -> str | None:
    """The Music Assistant player of a speaker, kept on the snapshot (as _regmap): each lookup scans every entity, and a generation asks
    the same speakers many times (seconds on a home with thousands of entities)."""
    m = snap.setdefault("_matwins", {}); k = (entity, hint)
    if k not in m: m[k] = _ma_twin(snap, entity, hint)
    return m[k]


def _ma_peers(snap: dict[str, Any]) -> dict[str, set]:
    """Per Music Assistant entity: the other media players (not Music Assistant) of the same speaker by unique_id. Once per snapshot."""
    m = snap.get("_mapeers")
    if m is None:
        other = _ma_index(snap)["other_uid"]
        m = snap["_mapeers"] = {x["entity_id"]: {y for k in _same_device_keys(x.get("unique_id")) for y in other.get(k, ())}
                                for x in snap.get("entities") or [] if x.get("platform") == "music_assistant"}
    return m


def _ma_twin(snap: dict[str, Any], entity: str, hint: str | None = None) -> str | None:
    """The Music Assistant player of a speaker: the override `hint`, the entity itself when it is one, media_player.ma_<name>, else None."""
    reg = registry_map_cached(snap)
    st = snap.get("states") or {}
    def is_ma(e):
        a = (st.get(e) or {}).get("attributes") or {}
        return bool(e and e in st and ((reg.get(e) or {}).get("platform") == "music_assistant" or "active_queue" in a or a.get("mass_player_type")))
    if hint == "none": return None   # set by hand: no linked speaker
    if is_ma(hint): return hint
    if is_ma(entity): return entity
    # the same physical speaker: Music Assistant's player id (a Sonos RINCON_... uid) is the unique_id of both entities; an id match beats any name guess
    ix = _ma_index(snap)
    same_id = [e for k in _same_device_keys((reg.get(entity) or {}).get("unique_id")) for e in ix["ma_uid"].get(k, ()) if e != entity and is_ma(e)]
    if len(same_id) == 1: return same_id[0]
    air = list(dict.fromkeys(e for mac in macs_of(snap, entity) for e in ix["ma_mac"].get(mac, ()) if e != entity and is_ma(e)))   # no Sonos-provider player: the AirPlay one, found by the speaker's MAC
    if len(air) == 1: return air[0]
    if is_ma("media_player.ma_" + entity.split(".", 1)[1]): return "media_player.ma_" + entity.split(".", 1)[1]
    # not called ma_<name>: the one Music Assistant player with the same name, else the only one in the same area
    nm = lambda e: re.sub(r"^ma[\s_-]+|[\s_-]+ma$", "", str((st.get(e) or {}).get("attributes", {}).get("friendly_name") or e.split(".", 1)[1]).strip().lower())
    taken = {e for e, ys in _ma_peers(snap).items() if ys - {e, entity}}   # already the twin of another speaker by id (a Sonos and its Music Assistant player)
    mine = [e for e, x in _media_rows(snap) if x.get("platform") == "music_assistant" and e != entity and is_ma(e) and e not in taken]
    same = [e for e in mine if nm(e) == nm(entity)]
    if len(same) == 1: return same[0]
    ar = (reg.get(entity) or {}).get("area_id")
    near = [e for e in mine if ar and (reg[e].get("area_id") == ar)]
    return near[0] if len(near) == 1 and not same else None


def ma_in_use(snap: dict[str, Any]) -> bool:
    """Music Assistant is in use: it has a config entry or an entity (the speaker-linking logic only exists then)."""
    return bool(snap.get("ma_entries")) or any(e.get("platform") == "music_assistant" for e in snap.get("entities") or [])


def speaker_link(snap: dict[str, Any], entity: str, twin: str | None) -> tuple[str, str, str] | None:
    """The real speaker behind a Music Assistant player, of any platform: (entity, platform, how) with how = unique_id | name | area.
    `twin` is the Music Assistant player. None = none found or unclear."""
    reg = {e["entity_id"]: e for e in snap.get("entities") or []}
    if (reg.get(entity) or {}).get("platform") != "music_assistant": return entity, (reg.get(entity) or {}).get("platform") or "", "self"
    mp = [e for e, x in reg.items() if e.startswith("media_player.") and x.get("platform") not in ("music_assistant", None) and e in (snap.get("states") or {})]
    me = twin or entity
    uid = (reg.get(me) or {}).get("unique_id")
    for how, ok in (("unique_id", lambda e: same_device(uid, reg[e].get("unique_id"))),
                    ("name", lambda e: e == "media_player." + me.split(".", 1)[1].removeprefix("ma_")),
                    ("area", lambda e: (reg.get(me) or {}).get("area_id") and reg[e].get("area_id") == (reg.get(me) or {}).get("area_id"))):
        hit = [e for e in mp if ok(e)]
        if len(hit) == 1: return hit[0], reg[hit[0]].get("platform") or "", how
    return None


def sonos_link(snap: dict[str, Any], entity: str, hint: str | None = None) -> str | None:
    """sonos_link, kept on the snapshot (as ma_twin): asked many times per generation."""
    m = snap.setdefault("_sonoslinks", {}); k = (entity, hint)
    if k not in m: m[k] = _sonos_link(snap, entity, hint)
    return m[k]


def _sonos_link(snap: dict[str, Any], entity: str, hint: str | None = None) -> str | None:
    """The Sonos player linked to a player: the override `hint`, the entity itself when it is a Sonos, else the Sonos entity with the same
    unique_id (the pair of a Music Assistant player), else media_player.<name> without the ma_ prefix when that is a Sonos. None = no Sonos."""
    reg = registry_map_cached(snap)
    son = lambda e: bool(e and e in (snap.get("states") or {}) and (reg.get(e) or {}).get("platform") == "sonos")
    if hint == "none": return None
    if hint and hint in (snap.get("states") or {}): return hint
    if son(entity): return entity
    uid = (reg.get(entity) or {}).get("unique_id")
    same = [e for e, x in _media_rows(snap) if uid and x.get("unique_id") == uid and e != entity and son(e)]
    if len(same) == 1: return same[0]
    t = "media_player." + entity.split(".", 1)[1].removeprefix("ma_")
    return t if t != entity and son(t) else None
