"""Electric cars and chargers, found by device (no brand or entity id is hardcoded).

A car is a device with a battery sensor (device class battery, %) and a range (distance), plus at least one of: charging state or
plug (binary sensors), a charge limit (number in %), a device tracker, a climate or a lock; a device that also reports power and energy without a tracker, climate or lock is an energy manager, not a car. A charger is a device with power
and energy sensors and a charging / plug state (or a name that says so) but no battery.
"""
from __future__ import annotations

import re
from typing import Any

CHARGER_WORDS = re.compile(r"charger|wallbox|evse|laad|charge ?point|charging station", re.I)


def _device_entities(snap: dict[str, Any]) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for e in snap.get("entities", []):
        if e.get("device_id") and not e.get("disabled_by") and e["entity_id"] in snap.get("states", {}):
            out.setdefault(e["device_id"], []).append(e["entity_id"])
    return out


def role(snap: dict[str, Any], eid: str) -> str | None:
    """What an entity is for a car or a charger."""
    st = snap["states"].get(eid) or {}; a = st.get("attributes", {}); dom = eid.split(".")[0]; dc = a.get("device_class"); unit = a.get("unit_of_measurement")
    name = ((a.get("friendly_name") or "") + " " + eid).lower()
    if dom == "sensor":
        if dc == "battery" and unit == "%": return "battery"
        if dc == "distance" and unit in ("km", "mi") and not re.search(r"mileage|odometer|total|trip", name): return "range"
        if dc == "power": return "power"
        if dc == "energy": return "energy"
        if dc == "duration" and re.search(r"remaining|full|until|left|time to", name): return "time_to_full"
    elif dom == "binary_sensor":
        if dc == "battery_charging": return "charging"
        if dc == "plug": return "plug"
    elif dom == "number" and unit == "%" and re.search(r"target|limit|max|charge level|charge limit", name) and not re.search(r"minimum|min ", name): return "limit"
    elif dom == "device_tracker": return "tracker"
    elif dom == "climate": return "climate"
    elif dom == "lock": return "lock"
    elif dom == "switch" and re.search(r"charg", name): return "charge_switch"
    elif dom == "button" and re.search(r"start.*charg|charg.*start", name): return "charge_button"
    return None


def car_of(snap: dict[str, Any], device_id: str, ents: list[str] | None = None) -> dict[str, Any] | None:
    ents = ents if ents is not None else _device_entities(snap).get(device_id, [])
    car: dict[str, Any] = {"device_id": device_id}
    for e in sorted(ents):
        r = role(snap, e)
        if r and r not in car: car[r] = e
    car["buttons"] = [e for e in sorted(ents) if e.startswith("button.") and e != car.get("charge_button")]   # the other buttons of the device (air conditioning, lights, horn ...)
    if "battery" not in car or "range" not in car: return None   # a battery alone (phone, vacuum, sensor) is not a car; neither is a range alone
    if not any(k in car for k in ("charging", "plug", "limit", "tracker", "climate", "lock")): return None
    if "power" in car and "energy" in car and not any(k in car for k in ("tracker", "climate", "lock")): return None   # an energy manager (home battery) reports power and energy, a car has a position, a climate or a lock
    d = next((x for x in snap.get("devices", []) if x["id"] == device_id), {})
    car["name"] = d.get("name") or (snap["states"].get(car["battery"], {}).get("attributes", {}).get("friendly_name") or car["battery"]).rsplit(" Battery", 1)[0]
    ents_area = {e["entity_id"]: e.get("area_id") for e in snap.get("entities", [])}
    car["area_id"] = d.get("area_id") or ents_area.get(car["battery"])
    return car


def detect_cars(snap: dict[str, Any]) -> list[dict[str, Any]]:
    devs = _device_entities(snap)
    cars = [c for d, ents in devs.items() if (c := car_of(snap, d, ents))]
    return sorted(cars, key=lambda c: c["name"].lower())


def detect_chargers(snap: dict[str, Any]) -> list[dict[str, Any]]:
    out = []
    names = {d["id"]: d.get("name") or "" for d in snap.get("devices", [])}
    for d, ents in _device_entities(snap).items():
        roles = {}
        for e in sorted(ents):
            r = role(snap, e)
            if r and r not in roles: roles[r] = e
        if "battery" in roles or "power" not in roles: continue
        if not ({"charging", "plug"} & set(roles) or CHARGER_WORDS.search(names.get(d, ""))): continue
        area = next((e.get("area_id") for e in snap.get("entities", []) if e["entity_id"] == roles["power"]), None)
        out.append({"device_id": d, "name": names.get(d) or roles["power"], "area_id": area, **roles})
    return sorted(out, key=lambda c: c["name"].lower())


def car_for_battery(snap: dict[str, Any], battery: str) -> dict[str, Any] | None:
    """A car from its battery sensor (the entity the options store)."""
    dev = next((e.get("device_id") for e in snap.get("entities", []) if e["entity_id"] == battery), None)
    if dev: return car_of(snap, dev)
    a = snap["states"].get(battery, {}).get("attributes", {})
    return {"device_id": None, "battery": battery, "name": (a.get("friendly_name") or battery)}


EVSC, SEM = "ev_smart_charging", "solar_energy_management"
# entity per role: (domain, end of the unique id)
EVSC_ROLES = {"charging": ("sensor", ".sensor"), "status": ("sensor", ".sensor.status"), "start": ("button", ".button.manuallystartcharging"), "stop": ("button", ".button.manuallystopcharging"),
              "connected": ("switch", ".switch.evconnected"), "continuous": ("switch", ".switch.continuouschargingpreferred"), "keep_on": ("switch", ".switch.keepchargeron"),
              "low_price": ("number", ".number.lowpricecharginglevel")}
SEM_ROLES = {"mode": ("select", "charge_mode"), "target_type": ("select", "ev_target_type"), "min_kwh": ("number", "daily_ev_target"), "min_soc": ("number", "target_soc"),
             "max_kwh": ("number", "daily_ev_target_max"), "max_soc": ("number", "target_soc_max"), "charge_by": ("time", "target_time"), "pause": ("button", "pause_charging"),
             "power": ("sensor", "power"), "session": ("sensor", "session_energy"), "solar_share": ("sensor", "session_solar_share")}


def charge_setups(snap: dict[str, Any]) -> list[dict[str, Any]]:
    """What can control charging: one setup per EV Smart Charging entry and per SEM charger, found by platform and unique id (renamed entities stay found)."""
    reg = [e for e in snap.get("entities", []) if e.get("platform") in (EVSC, SEM) and e.get("unique_id") and not e.get("disabled_by") and e["entity_id"] in snap.get("states", {})]
    conf = snap.get("ev_entries") or {}
    out = []
    evsc: dict[str, dict[str, str]] = {}
    for e in reg:
        if e["platform"] != EVSC: continue
        entry = e["unique_id"].split(".")[0]
        for r, (dom, end) in EVSC_ROLES.items():
            if e["entity_id"].startswith(dom + ".") and e["unique_id"] == entry + end: evsc.setdefault(entry, {})[r] = e["entity_id"]
    for entry, ents in sorted(evsc.items()):
        if "charging" not in ents: continue
        c = conf.get(entry) or {}
        if c.get("charger_entity") in snap["states"]: ents["charger_switch"] = c["charger_entity"]
        out.append({"id": "evsc:" + entry, "system": "evsc", "label": "EV Smart Charging" + (f" ({c['title']})" if c.get("title") else ""), "battery": c.get("ev_soc_sensor"), "entities": ents})
    sem = [e for e in reg if e["platform"] == SEM]
    chargers = {x.get("id"): x for c in conf.values() for x in c.get("ev_chargers") or []}
    state = next((e["entity_id"] for e in sem if e["unique_id"].endswith("sem_charging_state")), None)
    cids = sorted({m.group(1) for e in sem if e["entity_id"].startswith("select.") and (m := re.search(r"charger_(.+)_charge_mode$", e["unique_id"]))})
    for cid in cids:
        ents = {r: e["entity_id"] for r, (dom, key) in SEM_ROLES.items() for e in sem if e["entity_id"].startswith(dom + ".") and e["unique_id"].endswith(f"charger_{cid}_{key}")}
        if state: ents["status"] = state
        plan = next((e["entity_id"] for e in sem if e["unique_id"].endswith("sem_energy_plan")), None)   # one plan for the whole home
        if plan: ents["plan"] = plan
        c = chargers.get(cid) or {}
        out.append({"id": "sem:" + cid, "system": "sem", "label": f"SEM ({c.get('name') or cid})", "battery": c.get("vehicle_soc_entity"), "entities": ents})
    return out


def setup_for(setups: list[dict[str, Any]], battery: str, cars: int, choice: str | None) -> dict[str, Any] | None:
    """The setup that controls this car: the chosen one, else the one that reads this car's battery, else (one car) the only one of a system, EV Smart Charging first."""
    if choice == "none": return None
    chosen = next((s for s in setups if s["id"] == choice), None)
    if chosen: return chosen
    mine = next((s for s in setups if s["battery"] == battery), None)
    if mine or cars != 1: return mine
    for system in ("evsc", "sem"):
        of = [s for s in setups if s["system"] == system and not s["battery"]]
        if len(of) == 1: return of[0]
    return None


def car_setups(setups: list[dict], battery: str, cars: int) -> dict[str, dict]:
    """The setup of each system that can serve this car: the one that reads its battery sensor, else (one car) one with no battery sensor."""
    out = {}
    for system in ("evsc", "sem"):
        mine = [s for s in setups if s["system"] == system]
        hit = next((s for s in mine if s.get("battery") == battery), None) or (next((s for s in mine if not s.get("battery")), None) if cars == 1 else None)
        if hit: out[system] = hit
    return out
