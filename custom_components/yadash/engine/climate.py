"""Climate devices found in the registry: the main thermostat (the first one, unless chosen) and the others (air conditioners...)."""
from __future__ import annotations

from typing import Any


def found(snap: dict[str, Any]) -> list[str]:
    """Every climate entity that is not hidden or disabled in Home Assistant."""
    hid = {e["entity_id"] for e in snap.get("entities", []) if e.get("hidden_by") or e.get("disabled_by")}
    return sorted(e for e in snap.get("states", {}) if e.startswith("climate.") and e not in hid)


def _modes(snap: dict[str, Any], e: str) -> set[str]:
    return set((snap.get("states", {}).get(e) or {}).get("attributes", {}).get("hvac_modes") or [])


def is_ac(snap: dict[str, Any], e: str) -> bool:
    """An air conditioner (or heat pump unit): it can cool, dry or only fan. A heating thermostat or radiator valve cannot."""
    return bool(_modes(snap, e) & {"cool", "dry", "fan_only", "heat_cool"})


def default_main(snap: dict[str, Any], every: list[str] | None = None) -> str | None:
    """The main thermostat when none is chosen: the first heating-only thermostat (one without a room first: a house thermostat, not a radiator valve),
    else the first climate device."""
    every = found(snap) if every is None else every
    dev = {d["id"]: d.get("area_id") for d in snap.get("devices", [])}
    area = {r["entity_id"]: r.get("area_id") or dev.get(r.get("device_id")) for r in snap.get("entities", [])}
    heat = [e for e in every if not is_ac(snap, e)]
    return next((e for e in heat if not area.get(e)), heat[0] if heat else every[0] if every else None)


def default_acs(snap: dict[str, Any], main: str | None, every: list[str] | None = None) -> list[str]:
    """The other Home climate tiles when none are chosen: the air conditioners only (radiator valves stay in their rooms)."""
    every = found(snap) if every is None else every
    return [e for e in every if e != main and is_ac(snap, e)]


def resolve(snap: dict[str, Any], C: dict[str, Any], skip: Any = ()) -> tuple[str | None, list[dict[str, Any]]]:
    """(main entity, the other devices as dicts {entity, name?, card?...}) from the stored options `home.climate` (nothing stored = found).
    `skip`: the climate entities of cars (they are in the car pop-up, never on Home)."""
    skip = set(skip); every = [e for e in found(snap) if e not in skip]
    main = C["main"] if C.get("main") and C["main"] not in skip else default_main(snap, every)
    acs = C["acs"] if C.get("acs") is not None else [{"entity": e} for e in default_acs(snap, main, every)]
    if C.get("main") == "": main = None   # cleared on purpose: no main thermostat (the found one does not become an air conditioner)
    return main, [a for a in acs if a.get("entity") != main and a.get("entity") not in skip]


# the entities the MHI AC card reads, next to the climate entity on the same device (object id = <prefix>_<suffix>)
MHI_SIBLINGS = (("select", "fan_speed"), ("select", "fan_control_up_down"), ("select", "fan_control_left_right"), ("switch", "3d_auto"))


def mhi_prefix(snap: dict[str, Any], entity: str) -> str | None:
    """Prefix of an MHI air conditioner (ESPHome MHI firmware), found from the registry: the climate entity's device also has the
    fan speed / vane selects and the 3D auto switch the card needs. None for any other climate device."""
    rows = snap.get("entities", [])
    dev = next((r.get("device_id") for r in rows if r["entity_id"] == entity), None)
    if not dev: return None
    mine = {r["entity_id"] for r in rows if r.get("device_id") == dev}
    for e in sorted(mine):
        dom, _, oid = e.partition(".")
        if dom == "select" and oid.endswith("_fan_speed"):
            pre = oid[: -len("_fan_speed")]
            if pre and all(f"{d}.{pre}_{s}" in mine for d, s in MHI_SIBLINGS): return pre
    return None


def default_card(snap: dict[str, Any], entity: str) -> str:
    """The pop-up / tile card used when none is stored: "mhi" for a detected MHI unit while the card is available (snap["cards"]), else "thermostat"."""
    return "mhi" if "mhi-ac-card" in (snap.get("cards") or []) and mhi_prefix(snap, entity) else "thermostat"
