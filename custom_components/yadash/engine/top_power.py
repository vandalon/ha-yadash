"""Power pop-up, Top consumers list (yadash-top-power): which power sensors are devices. Whole-home flows, sums and groups are left out by
themselves (auto-hidden); Ignore on a row and Show in the card settings (Hidden devices) change that per sensor."""
from __future__ import annotations

import re
from typing import Any

from .discovery import device_index, registry_map_cached

# helpers that combine or derive other sensors
COMBINE_PLATFORMS = {"group", "min_max", "integration", "utility_meter", "statistics", "derivative", "filter", "threshold", "combine", "sum"}
# integrations that measure the whole home: grid meters (P1, DSMR), inverters, home batteries, energy managers
WHOLE_HOME_PLATFORMS = {"dsmr", "dsmr_reader", "p1_monitor", "slimmelezer", "youless", "tibber", "enphase_envoy", "solaredge", "solaredge_modbus",
                        "fronius", "sma", "solax", "goodwe", "huawei_solar", "growatt_server", "solarman", "sungrow", "solis", "kostal_plenticore",
                        "powerwall", "tesla_powerwall", "victron", "victron_ble", "sems", "saj", "foxess", "deye", "sunsynk", "solar_energy_management", "sem"}
WORDS = re.compile(r"(?:^|[\s_.\-])(total|sum|grid|net|import|export|house|home|whole|consumption|production|solar|pv|inverter)(?:$|[\s_.\-])", re.I)
ID_PREFIX = ("sensor.sem_",)   # Solar Energy Management: its sensors are flows of the whole home
CONTROL = ("switch.", "light.", "fan.", "climate.", "media_player.", "vacuum.", "water_heater.", "humidifier.", "cover.", "lock.", "valve.")


def _switchable(snap: dict[str, Any]) -> set:
    """The devices with an entity you can switch (CONTROL), once per snapshot: a scan of every entity per power sensor is slow."""
    m = snap.get("_switchable")
    if m is None:
        m = snap["_switchable"] = {x.get("device_id") for x in snap.get("entities") or [] if x["entity_id"].startswith(CONTROL)}
    return m


def auto_reason(snap: dict[str, Any], e: str, skip: set[str]) -> str | None:
    """Why a power sensor is no device for Top consumers (None = it is one). Data first: the Energy dashboard, the platform,
    attributes that list other sensors; then the name, but only for a sensor whose device has nothing to switch."""
    a = (snap["states"].get(e) or {}).get("attributes") or {}; reg = registry_map_cached(snap); r = reg.get(e) or {}
    if e in skip: return "Energy dashboard"
    if "entity_id" in a or "entities" in a: return "sum of other sensors"   # a group (also Powercalc groups: `entities`)
    p = r.get("platform") or ""
    if p in COMBINE_PLATFORMS: return "sum of other sensors"
    if p in WHOLE_HOME_PLATFORMS or e.startswith(ID_PREFIX): return "whole home"
    dev = r.get("device_id")
    if dev:
        d = device_index(snap).get(dev) or {}
        if re.search(r"\bP1\b", str(d.get("model") or ""), re.I): return "whole home"   # a P1 meter (HomeWizard and others)
        if dev in _switchable(snap): return None   # a device you can switch: a real device, whatever its name
    if WORDS.search(e.split(".", 1)[-1]) or WORDS.search(str(a.get("friendly_name") or "")): return "name"
    return None


def top_power(snap: dict[str, Any], skip: set[str], cfg: dict | None) -> tuple[list[str], list[dict]]:
    """(the sensors of Top consumers, the hidden ones: [{entity, reason}] for the card settings (Hidden devices)). cfg: {ignored: [...], shown: [...]}."""
    cfg = cfg or {}; ign = set(cfg.get("ignored") or []); shown = set(cfg.get("shown") or [])
    keep, hid = [], []
    for e, s in snap["states"].items():
        a = s.get("attributes") or {}
        if not e.startswith("sensor.") or a.get("device_class") != "power" or a.get("unit_of_measurement") not in ("W", "kW"): continue
        if e in ign: hid.append({"entity": e, "reason": "ignored"}); continue
        why = auto_reason(snap, e, skip)
        if why and e not in shown: hid.append({"entity": e, "reason": why}); continue
        keep.append(e)
    return keep, hid


def set_top_power(o: dict, entity: str, ignored: bool, auto: bool) -> dict:
    """Ignore (the x on a row) or Show (the card settings (Hidden devices)) one sensor of Top consumers. auto: it is hidden by itself (Show keeps it in `shown`)."""
    import copy
    o = copy.deepcopy(o); h = o.setdefault("home", {}); t = dict(h.get("top_power") or {})
    ign = [x for x in t.get("ignored") or [] if x != entity]; sh = [x for x in t.get("shown") or [] if x != entity]
    if ignored: ign.append(entity)
    elif auto: sh.append(entity)
    t = {k: v for k, v in (("ignored", ign), ("shown", sh)) if v}
    if t: h["top_power"] = t
    else: h.pop("top_power", None)
    if not h: o.pop("home")
    return o
