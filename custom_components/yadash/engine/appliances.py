"""Appliance detection per room (HA area), no brands: what is running, and the real timers the appliance integration provides.

The TYPE of a device comes from, in order: (a) the integration only says "this is a home appliance" (APPLIANCE_PLATFORMS), (b) type hints in the entity
names / select options of the device (TYPE_HINTS: rinse aid => dishwasher, laundrycare_dryer_* => dryer ...), (c) appliance words (EN / NL) in the device name,
model, manufacturer or entity name. A device counts as an appliance when its type is known and it offers a running signal:
a `running` binary sensor, an operation / program state sensor, or a power sensor (running above a threshold; plain plugs without
such a name are ignored). Timers are only taken from entities of the same device: a remaining-time sensor (duration) or a finish time
(timestamp); progress only when the integration has a progress sensor. Nothing is computed or estimated.
"""
from __future__ import annotations

import re
from typing import Any

from .appliance_words import APPLIANCE_NAMES, MICROWAVE_NAMES, VACUUM_NAMES
from .discovery import area_entities_cached, registry_map_cached

WORDS = APPLIANCE_NAMES   # icon -> appliance names in European languages (engine/appliance_words.py)
APPLIANCE_PLATFORMS = ("home_connect", "home_connect_alt", "homeconnect_ws", "miele", "lg_thinq", "whirlpool", "haier", "hon", "electrolux", "electrolux_status")   # integrations that only expose home appliances
TYPE_HINTS = (   # icon -> English substrings of translation keys, original names, entity names and select options (lower case; "_" and " " equal), first match wins: dishwasher before washer
    ("mdi:dishwasher", ("rinse aid", "salt lack", "salt nearly", "dishcare", "dishwasher")),
    ("mdi:tumble-dryer", ("laundrycare dryer", "laundrycare_dryer", "lint", "drying")),
    ("mdi:washing-machine", ("laundrycare washer", "laundrycare_washer", "drum", "spin", "rinse")),
    ("mdi:stove", ("cooking oven", "cooking_oven", "preheat", "cavity")),
)
GENERIC_ICON = "mdi:washing-machine"   # an appliance integration whose type is unknown
NOT_OVEN = MICROWAVE_NAMES   # a microwave oven is no oven (a combi magnetron is)
OVEN = "mdi:stove"
OVEN_RUN_STATES = ("preheating", "preheat", "heating")   # oven-only running states, on top of RUN_STATES
OVEN_POWER_W = 20.0   # a plain oven on a plug: above its clock (~2-5 W), below the lamp + fan between thermostat cycles
OVEN_COLOR = "#ff7043"
# English only from here: enum sensor states, translation keys and original names are English in every HA language
RUN_STATES = ("run", "running", "active", "in_use", "in use", "working", "washing", "drying")
STATE_NAMES = ("operation", "program", "programme", "status", "state", "phase")
REMAINING = ("remaining", "time left", "time remaining", "remain")
FINISH = ("finish", "end", "ready", "done", "completion")
PROGRESS = ("progress",)
POWER_ON_W = 5.0   # running above this many watts (plugs without an appliance word are ignored)


PRINTER_PLATFORMS = ("bambu_lab", "bambu_lab_x", "bambulab", "octoprint", "prusalink", "moonraker", "creality")   # 3D printers: they have their own card, never an appliance
VACUUM_RE = re.compile(r"\b(robot\w*|dust ?bin|mop(?:ping)?\b|(?:" + "|".join(map(re.escape, VACUUM_NAMES)) + r")\w*)")   # a robot vacuum (or its dock / charger plug): it has its own card, never an appliance
PRINTER_RE = re.compile(r"\b(ams(?: ?ht)?|3d[ -]?print\w*|filament|spool|bambu)\b")   # a printer, or its filament changer (AMS) / spool unit


def _printer_device(dev: dict, devs: dict, reg_platforms: set, texts: str, vac_devs: frozenset = frozenset()) -> bool:
    """A 3D printer or robot vacuum, or one of their sub-devices (AMS, dock, charger plug): by integration, by words, a vacuum entity on the device, or a printer / vacuum parent (via_device)."""
    t = texts.lower().replace("_", " ")
    if reg_platforms & set(PRINTER_PLATFORMS) or PRINTER_RE.search(t) or VACUUM_RE.search(t):
        return True
    seen = set()
    while dev and dev.get("via_device_id") and dev["via_device_id"] not in seen:   # follow the parents
        seen.add(dev["via_device_id"]); dev = devs.get(dev["via_device_id"])
        if dev and (dev["id"] in vac_devs or PRINTER_RE.search(((dev.get("name") or "") + " " + (dev.get("model") or "") + " " + (dev.get("manufacturer") or "")).lower())):
            return True
    return False


_RX: dict[tuple[str, ...], re.Pattern] = {}


def _rx(words: tuple[str, ...]) -> re.Pattern:
    """One compiled alternation per word list (built once, a generation asks thousands of times)."""
    r = _RX.get(words)
    if r is None:
        r = _RX[words] = re.compile(r"(?<![^\W\d_])(?:" + "|".join(re.escape(w) + (r"(?![^\W\d_])" if len(w) <= 4 else "") for w in words) + ")")
    return r


def _has(text: str, words: tuple[str, ...]) -> bool:
    """A word at the start of a word in text (no letter before it, in any script); a word of 4 letters or fewer must be whole."""
    return bool(words) and _rx(words).search(text) is not None


def _icon(text: str) -> str | None:
    for icon, ws in WORDS.items():
        if _has(text, ws) and not (icon == OVEN and _has(text, NOT_OVEN)):
            return icon
    return None


def _type_hint(texts: list[str]) -> str | None:
    blob = " ".join(texts).lower().replace("_", " ")
    for icon, ws in TYPE_HINTS:
        if any(w.replace("_", " ") in blob for w in ws):
            return icon
    return None


CONTROL_DOMAINS = ("switch.", "light.", "fan.", "climate.", "water_heater.")   # the device's own control: its icon is the one the user picked for the device
EV_RE = re.compile(r"(?<![^\W\d_])(ev|wallbox|laadpaal|laadpunt|ladestation|ladesäule|borne de recharge|car charger)(?![^\W\d_])")   # an EV charger, never a washing machine
EV_ICON = "mdi:ev-station"
COLOR = "#42a5f5"   # an appliance that runs
# type -> (label, icon, color while it runs, watts above which it runs). The type decides the icon, the color and the power threshold;
# "other" shows the entity's own icon (own_icon). The user can change the type in the room settings (Appliances > cog).
TYPES: dict[str, tuple[str, str | None, str, float]] = {
    "washing_machine": ("Washing machine", "mdi:washing-machine", COLOR, POWER_ON_W), "dryer": ("Dryer", "mdi:tumble-dryer", COLOR, POWER_ON_W),
    "dishwasher": ("Dishwasher", "mdi:dishwasher", COLOR, POWER_ON_W), "oven": ("Oven", OVEN, OVEN_COLOR, OVEN_POWER_W),
    "microwave": ("Microwave", "mdi:microwave", COLOR, POWER_ON_W), "ev_charger": ("EV charger", EV_ICON, "#66bb6a", 50.0),
    "heat_pump": ("Heat pump", "mdi:heat-pump", "#26a69a", 50.0), "boiler": ("Boiler", "mdi:water-boiler", "#ffa726", 50.0),
    "other": ("Other", None, COLOR, POWER_ON_W)}
ICON_TYPE = {v[1]: k for k, v in TYPES.items() if v[1]}


def type_of(a: dict[str, Any], name: str = "") -> str:
    """The type of a stored or detected appliance: its own, else the names say EV charger, else from its icon, else from its entity id (as before types existed)."""
    if a.get("type") in TYPES: return a["type"]
    if ev_charger(str(a.get("name") or "") + " " + name): return "ev_charger"
    if a.get("icon") in ICON_TYPE: return ICON_TYPE[a["icon"]]
    n = str(a.get("entity") or "").lower()
    return "dishwasher" if "dish" in n or "vaat" in n else "dryer" if "dry" in n or "droog" in n else "washing_machine"


def _type_and_icon(snap: dict[str, Any], a: dict[str, Any]) -> tuple[str, str | None]:
    """The type, and the icon the user set (None: the type decides). An entry stored before types existed holds a copy of the detected icon."""
    t = type_of(a, str(((snap.get("states", {}).get(a["entity"]) or {}).get("attributes") or {}).get("friendly_name") or ""))
    mine = a.get("icon") if "type" in a or a.get("icon") not in ICON_TYPE else None
    return t, (None if mine == TYPES[t][1] else mine)


def settings_view(snap: dict[str, Any], a: dict[str, Any]) -> dict[str, Any]:
    """An appliance as the settings show it: its type filled in, and only the icon and color the user set (so a new type brings its own icon, color and threshold)."""
    t, mine = _type_and_icon(snap, a)
    out = {k: v for k, v in a.items() if k not in ("icon", "color", "threshold")}
    out["type"] = t
    if mine: out["icon"] = mine
    if a.get("color") and a["color"] != TYPES[t][2]: out["color"] = a["color"]
    return out


def look(snap: dict[str, Any], a: dict[str, Any]) -> dict[str, Any]:
    """Icon, color and power threshold from the type; an icon or color the user set in the settings wins."""
    t, mine = _type_and_icon(snap, a); _, icon, color, watts = TYPES[t]
    out = {**a, "type": t, "icon": mine or icon or own_icon(snap, a["entity"]) or "mdi:power-plug", "color": a.get("color") or color}
    if out.get("mode") == "power": out["threshold"] = watts
    return out


def own_icon(snap: dict[str, Any], entity: str, ents: list[str] | None = None) -> str | None:
    """The icon the user (or the integration) gave the entity, else the one of its device's switch / light (the icon of a plug
    that was renamed from "washing machine" to "EV charger" is the user's choice, the old entity id is not)."""
    states = snap.get("states", {})
    ic = (states.get(entity, {}).get("attributes", {}) or {}).get("icon")
    if isinstance(ic, str) and ic.startswith("mdi:"): return ic
    if ents is None:
        reg = registry_map_cached(snap); dev = reg.get(entity, {}).get("device_id")
        ents = [e for e, r in reg.items() if dev and r.get("device_id") == dev]
    for e in ents:
        ic = (states.get(e, {}).get("attributes", {}) or {}).get("icon")
        if e.startswith(CONTROL_DOMAINS) and isinstance(ic, str) and ic.startswith("mdi:"): return ic
    return None


def ev_charger(text: str) -> bool:
    return bool(EV_RE.search(text.lower().replace("_", " ")))


def detect(snap: dict[str, Any], area_id: str) -> list[dict[str, Any]]:
    """The appliances found in one area: [{entity, name, icon, mode, ...timers}], stable order (registry order of the running signal)."""
    states = snap.get("states", {})
    reg = registry_map_cached(snap)
    ix = snap.get("_appl_idx")
    if ix is None:   # once per snapshot, not per room
        ix = snap["_appl_idx"] = (
            {d["id"]: (d.get("name_by_user") or d.get("name") or "") for d in snap.get("devices", [])},
            {d["id"]: ((d.get("manufacturer") or "") + " " + (d.get("model") or "")).strip() for d in snap.get("devices", [])},
            {d["id"]: d for d in snap.get("devices", [])},
            frozenset(r.get("device_id") for e, r in reg.items() if e.startswith("vacuum.") and r.get("device_id")))   # devices that hold a vacuum entity
    dev_name, dev_extra, devs, vac_devs = ix
    groups: dict[str, list[str]] = {}
    for eid in area_entities_cached(snap).get(area_id, []):
        r = reg.get(eid, {})
        key = r.get("device_id") or "entity:" + eid
        groups.setdefault(key, []).append(eid)
    out: list[dict[str, Any]] = []
    for key, ents in groups.items():
        dname = dev_name.get(key, "") if not key.startswith("entity:") else ""
        dextra = dev_extra.get(key, "") if not key.startswith("entity:") else ""
        if key in vac_devs or _printer_device(devs.get(key), devs, {reg.get(e, {}).get("platform") for e in ents}, dname + " " + dextra + " " + " ".join(e.split(".", 1)[1] + " " + str(states.get(e, {}).get("attributes", {}).get("friendly_name") or "") for e in ents), vac_devs):
            continue   # a 3D printer / its AMS: own layout, no appliance
        def en(e: str) -> str:   # English in any HA language: the integration's translation key and original name, and the entity id
            r = reg.get(e, {})
            return " ".join(str(x) for x in (r.get("translation_key"), r.get("original_name"), e.split(".", 1)[1]) if x).replace("_", " ")
        def text(e: str) -> str:
            return (dname + " " + dextra + " " + (states.get(e, {}).get("attributes", {}).get("friendly_name") or "") + " " + en(e)).lower()
        hints = [str(states.get(e, {}).get("attributes", {}).get("friendly_name") or "") + " " + en(e) + " " + " ".join(str(o) for o in (states.get(e, {}).get("attributes", {}).get("options") or [])) for e in ents]
        gicon = _type_hint(hints) or _icon((dname + " " + dextra).lower()) or (GENERIC_ICON if any(reg.get(e, {}).get("platform") in APPLIANCE_PLATFORMS for e in ents) else None)
        icons: dict[str, str | None] = {}
        def ic(e: str) -> str | None:   # the entity's own appliance word first (an oven plug), else the device's type
            if e not in icons: icons[e] = _icon(text(e)) or gicon
            return icons[e]
        def attrs(e: str) -> dict:
            return states.get(e, {}).get("attributes", {})
        def named(e: str, ws: tuple[str, ...]) -> bool:
            n = (str(attrs(e).get("friendly_name") or "") + " " + en(e)).lower().replace("_", " ")
            return _has(n, ws)
        run = None
        for e in ents:   # 1. a running binary sensor
            dc = attrs(e).get("device_class")
            if e.startswith("binary_sensor.") and e in states and (dc == "running" or dc in ("heat", "power") and ic(e) == OVEN) and ic(e):
                run = {"mode": "on", "entity": e}; break
        if not run:   # 2. an operation / program state sensor with running-like options
            for e in ents:
                a = attrs(e)
                if e.startswith("sensor.") and e in states and ic(e) and named(e, STATE_NAMES) and not a.get("device_class") in ("duration", "timestamp", "power", "energy"):
                    opts = [str(o).lower() for o in (a.get("options") or [])]
                    rs = RUN_STATES + OVEN_RUN_STATES if ic(e) == OVEN else RUN_STATES
                    ons = [o for o in opts if o in rs] or ([] if opts else list(rs))
                    if ons:
                        run = {"mode": "states", "entity": e, "on_states": ons}; break
        if not run:   # 3. a power sensor of a device that is named like an appliance
            for e in ents:
                if e.startswith("sensor.") and e in states and attrs(e).get("device_class") == "power" and ic(e):
                    run = {"mode": "power", "entity": e, "threshold": OVEN_POWER_W if ic(e) == OVEN else POWER_ON_W}; break
        if not run:
            continue
        t = ICON_TYPE.get(ic(run["entity"]) or GENERIC_ICON, "washing_machine")
        if ev_charger(dname + " " + str(attrs(run["entity"]).get("friendly_name") or "")): t = "ev_charger"   # the names the user sees beat an old entity id ("ev_charger_wasmachine_power")
        _, icon, color, watts = TYPES[t]
        a = {"entity": run["entity"], "name": dname or attrs(run["entity"]).get("friendly_name") or run["entity"], "type": t, "icon": icon or own_icon(snap, run["entity"], ents),
             **{k: v for k, v in run.items() if k != "entity"}}
        if run["mode"] == "power": a["threshold"] = watts
        if color != COLOR: a["color"] = color
        for e in ents:   # real timers only
            if not e.startswith("sensor.") or e not in states or e == run["entity"]:
                continue
            dc = attrs(e).get("device_class")
            if dc == "duration" and named(e, REMAINING) and "remaining" not in a:
                a["remaining"] = e
            elif dc == "timestamp" and named(e, FINISH) and "finish" not in a:
                a["finish"] = e
            elif attrs(e).get("unit_of_measurement") == "%" and named(e, PROGRESS) and "progress" not in a:
                a["progress"] = e
        out.append(a)
    return out
