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

from .discovery import area_entities_cached, registry_map_cached

WORDS = {   # icon -> appliance words (lower case)
    "mdi:dishwasher": ("dishwasher", "dish washer", "vaatwasser", "afwasmachine", "vaatwasmachine"),
    "mdi:tumble-dryer": ("tumble dryer", "tumble", "dryer", "droger", "wasdroger", "droogkast"),
    "mdi:washing-machine": ("washing machine", "washer", "wasmachine", "wasautomaat"),
    "mdi:stove": ("oven", "bakoven", "combi oven", "combi-oven", "combimagnetron", "stoomoven", "steam oven", "fornuis"),
}
APPLIANCE_PLATFORMS = ("home_connect", "home_connect_alt", "homeconnect_ws", "miele", "lg_thinq", "whirlpool", "haier", "hon", "electrolux", "electrolux_status")   # integrations that only expose home appliances
TYPE_HINTS = (   # icon -> substrings of entity names / select options (lower case; "_" and " " equal), first match wins: dishwasher before washer
    ("mdi:dishwasher", ("rinse aid", "salt lack", "salt nearly", "dishcare", "spoelmiddel", "vaatwas")),
    ("mdi:tumble-dryer", ("laundrycare dryer", "laundrycare_dryer", "lint", "drying", "droog")),
    ("mdi:washing-machine", ("laundrycare washer", "laundrycare_washer", "drum", "spin", "rinse", "centrifug", "toeren")),
    ("mdi:stove", ("cooking oven", "cooking_oven", "preheat", "cavity", "voorverwarm")),
)
GENERIC_ICON = "mdi:washing-machine"   # an appliance integration whose type is unknown
NOT_OVEN = ("microwave", "magnetron", "mikrowelle")   # a microwave oven is no oven (a combi magnetron is)
OVEN = "mdi:stove"
OVEN_RUN_STATES = ("preheating", "preheat", "heating", "voorverwarmen", "opwarmen")   # oven-only running states, on top of RUN_STATES
OVEN_POWER_W = 20.0   # a plain oven on a plug: above its clock (~2-5 W), below the lamp + fan between thermostat cycles
OVEN_COLOR = "#ff7043"
RUN_STATES = ("run", "running", "active", "in_use", "in use", "working", "washing", "drying", "bezig", "aan het draaien")
STATE_NAMES = ("operation", "program", "programme", "programma", "status", "state", "phase")
REMAINING = ("remaining", "time left", "resttijd", "rest", "time remaining", "remain")
FINISH = ("finish", "end", "ready", "klaar", "einde", "done", "completion")
PROGRESS = ("progress", "voortgang")
POWER_ON_W = 5.0   # running above this many watts (plugs without an appliance word are ignored)


PRINTER_PLATFORMS = ("bambu_lab", "bambu_lab_x", "bambulab", "octoprint", "prusalink", "moonraker", "creality")   # 3D printers: they have their own card, never an appliance
VACUUM_RE = re.compile(r"\b(vacuum\w*|robot\w*|hoover|stofzuiger\w*|dust ?bin|mop(?:ping)?)\b")   # a robot vacuum (or its dock / charger plug): it has its own card, never an appliance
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


def _has(text: str, words: tuple[str, ...]) -> bool:
    return any(re.search(r"(?<![a-z])" + re.escape(w), text) for w in words)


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


def detect(snap: dict[str, Any], area_id: str) -> list[dict[str, Any]]:
    """The appliances found in one area: [{entity, name, icon, mode, ...timers}], stable order (registry order of the running signal)."""
    states = snap.get("states", {})
    reg = registry_map_cached(snap)
    dev_name = {d["id"]: (d.get("name_by_user") or d.get("name") or "") for d in snap.get("devices", [])}
    dev_extra = {d["id"]: ((d.get("manufacturer") or "") + " " + (d.get("model") or "")).strip() for d in snap.get("devices", [])}
    devs = {d["id"]: d for d in snap.get("devices", [])}
    vac_devs = frozenset(r.get("device_id") for e, r in reg.items() if e.startswith("vacuum.") and r.get("device_id"))   # devices that hold a vacuum entity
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
        def text(e: str) -> str:
            return (dname + " " + dextra + " " + (states.get(e, {}).get("attributes", {}).get("friendly_name") or "")).lower()
        hints = [str(states.get(e, {}).get("attributes", {}).get("friendly_name") or "") + " " + " ".join(str(o) for o in (states.get(e, {}).get("attributes", {}).get("options") or [])) for e in ents]
        gicon = _type_hint(hints) or _icon((dname + " " + dextra).lower()) or (GENERIC_ICON if any(reg.get(e, {}).get("platform") in APPLIANCE_PLATFORMS for e in ents) else None)
        def ic(e: str) -> str | None:   # the entity's own appliance word first (an oven plug), else the device's type
            return _icon(text(e)) or gicon
        def attrs(e: str) -> dict:
            return states.get(e, {}).get("attributes", {})
        def named(e: str, ws: tuple[str, ...]) -> bool:
            n = (attrs(e).get("friendly_name") or e.split(".", 1)[1]).lower().replace("_", " ")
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
        a = {"entity": run["entity"], "name": dname or attrs(run["entity"]).get("friendly_name") or run["entity"], "icon": ic(run["entity"]) or GENERIC_ICON, **{k: v for k, v in run.items() if k != "entity"}}
        if a["icon"] == OVEN:
            a["color"] = OVEN_COLOR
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
