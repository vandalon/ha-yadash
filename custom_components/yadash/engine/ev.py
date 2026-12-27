"""Electric cars and chargers, found by device (no brand or entity id is hardcoded; only a car's climate also knows the car integrations).

A car is a device with a battery sensor (device class battery, %) and a range (distance), plus at least one of: charging state or
plug (binary sensors), a charge limit (number in %), a device tracker, a climate or a lock; a device that also reports power and energy without a tracker, climate or lock is an energy manager, not a car. A charger is a device with power
and energy sensors and a charging / plug state (or a name that says so) but no battery.
"""
from __future__ import annotations

import copy
import math
import re
from typing import Any

CHARGER_WORDS = re.compile(r"charger|wallbox|evse|laad|charge ?point|charging station", re.I)
POWER_TO_WATTS = {"mW": 0.001, "W": 1, "kW": 1000, "MW": 1_000_000}
CHARGING_POWER_W = 100
CHARGER_POWER_MAX_AGE_S = 300


def charger_watts(state) -> float | None:
    if state is None: return None
    scale = POWER_TO_WATTS.get(state.attributes.get("unit_of_measurement"))
    if scale is None: return None
    try: watts = float(state.state) * scale
    except (ValueError, TypeError): return None
    return watts if math.isfinite(watts) else None


def _device(snap: dict[str, Any], device_id: str) -> dict[str, Any]:
    """A device by id, from an index made once per snapshot (the same one as discovery.device_index; this module imports nothing of the engine)."""
    m = snap.get("_devix")
    if m is None:
        m = {}
        for d in snap.get("devices") or []: m.setdefault(d.get("id"), d)
        snap["_devix"] = m
    return m.get(device_id, {})


def _device_entities(snap: dict[str, Any]) -> dict[str, list[str]]:
    """The enabled entities with a state per device, once per snapshot (read only)."""
    out = snap.get("_devents")
    if out is None:
        out = {}
        for e in snap.get("entities", []):
            if e.get("device_id") and not e.get("disabled_by") and e["entity_id"] in snap.get("states", {}):
                out.setdefault(e["device_id"], []).append(e["entity_id"])
        snap["_devents"] = out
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
    d = _device(snap, device_id)
    car["name"] = d.get("name") or (snap["states"].get(car["battery"], {}).get("attributes", {}).get("friendly_name") or car["battery"]).rsplit(" Battery", 1)[0]
    car["area_id"] = d.get("area_id") or next((e.get("area_id") for e in reversed(snap.get("entities", [])) if e["entity_id"] == car["battery"]), None)   # the last row, as a dict of all rows gives
    return car


def detect_cars(snap: dict[str, Any]) -> list[dict[str, Any]]:
    """The cars found, once per snapshot (a build asks three times); each call gets its own copy."""
    got = snap.get("_cars")
    if got is None:
        devs = _device_entities(snap)
        cars = [c for d, ents in devs.items() if (c := car_of(snap, d, ents))]
        got = snap["_cars"] = sorted(cars, key=lambda c: c["name"].lower())
    return copy.deepcopy(got)


def detect_chargers(snap: dict[str, Any], *, include_switch_only: bool = False) -> list[dict[str, Any]]:
    out = []
    devices = {d["id"]: d for d in snap.get("devices", [])}
    calc = {e["entity_id"] for e in snap.get("entities", []) if e.get("platform") == "powercalc"}   # Powercalc estimates (e.g. the own use of the charger's switch): the device's real meters go first (owner 2026-12-11: the cost counted the estimate, 0 kWh)
    for d, ents in _device_entities(snap).items():
        roles = {}
        for e in sorted(ents, key=lambda x: (x in calc, x)):
            r = role(snap, e)
            if r and r not in roles: roles[r] = e
        device = devices.get(d, {})
        name = device.get("name") or ""
        if "battery" in roles: continue
        if "power" not in roles and not (include_switch_only and "charge_switch" in roles and CHARGER_WORDS.search(name)): continue
        if not ({"charging", "plug"} & set(roles) or CHARGER_WORDS.search(name)): continue
        entity = roles.get("power") or roles["charge_switch"]
        area = device.get("area_id") or next((e.get("area_id") for e in snap.get("entities", []) if e["entity_id"] == entity), None)
        out.append({"device_id": d, "name": name or entity, "area_id": area, **roles})
    return sorted(out, key=lambda c: c["name"].lower())


def charger_evidence(snap, linked, listed, setup_switch, allow_linked, area) -> tuple[str | None, str | None]:
    """Find the real power meter and relay of one charger linked to this car."""
    rows = {e["entity_id"]: e for e in snap.get("entities", [])}

    def usable_power(e):
        row = rows.get(e, {})
        return (isinstance(e, str) and re.fullmatch(r"sensor\.[a-z0-9_]+", e) and not row.get("disabled_by")
                and row.get("platform") != "powercalc")

    if not (setup_switch and setup_switch.startswith("switch.") and not rows.get(setup_switch, {}).get("disabled_by")):
        setup_switch = None
    setup_device = rows.get(setup_switch, {}).get("device_id")

    def charger_switch(device):
        if setup_switch and device and setup_device == device:
            return setup_switch
        switches = [e for e in _device_entities(snap).get(device, []) if role(snap, e) == "charge_switch"]
        return switches[0] if len(switches) == 1 else None

    selected_device = setup_device and any(e == setup_device or rows.get(e, {}).get("device_id") == setup_device for e in listed or ())
    if setup_switch and (not listed or selected_device):
        meters = [e for e in _device_entities(snap).get(setup_device, [])
                  if (listed is None or e in listed or setup_device in listed) and usable_power(e) and role(snap, e) == "power"]
        return (meters[0] if len(meters) == 1 else None), setup_switch

    if not allow_linked:
        return None, None
    sources = set()
    for ch in linked:
        if area and ch.get("area_id") != area:
            continue
        power = ch.get("power")
        sources.add((power if usable_power(power) else None, charger_switch(ch["device_id"])))
    for e in listed or ():
        if not usable_power(e) or any(power == e for power, _ in sources):
            continue
        row = rows.get(e, {})
        device = row.get("device_id")
        if area and (_device(snap, device).get("area_id") or row.get("area_id")) != area:
            continue
        sources.add((e, charger_switch(device)))
    return next(iter(sources)) if len(sources) == 1 else (None, None)


def car_for_battery(snap: dict[str, Any], battery: str) -> dict[str, Any] | None:
    """A car from its battery sensor (the entity the options store)."""
    row = next((e for e in snap.get("entities", []) if e["entity_id"] == battery), {})
    dev = row.get("device_id")
    car = car_of(snap, dev) if dev else None
    if car:
        return {**car, "battery": battery}
    a = snap["states"].get(battery, {}).get("attributes", {})
    device = _device(snap, dev) if dev else {}
    return {"device_id": dev, "battery": battery, "name": device.get("name") or a.get("friendly_name") or battery,
            "area_id": device.get("area_id") or row.get("area_id")}


EVSC, SEM = "ev_smart_charging", "solar_energy_management"
# entity per role: (domain, end of the unique id)
EVSC_ROLES = {"charging": ("sensor", ".sensor"), "status": ("sensor", ".sensor.status"), "start": ("button", ".button.manuallystartcharging"), "stop": ("button", ".button.manuallystopcharging"),
              "connected": ("switch", ".switch.evconnected"), "continuous": ("switch", ".switch.continuouschargingpreferred"), "keep_on": ("switch", ".switch.keepchargeron"),
              "low_price": ("number", ".number.lowpricecharginglevel")}
SEM_ROLES = {"mode": ("select", "charge_mode"), "target_type": ("select", "ev_target_type"), "min_kwh": ("number", "daily_ev_target"), "min_soc": ("number", "target_soc"),
             "max_kwh": ("number", "daily_ev_target_max"), "max_soc": ("number", "target_soc_max"), "charge_by": ("time", "target_time"), "pause": ("button", "pause_charging"),
             "power": ("sensor", "power"), "session": ("sensor", "session_energy"), "solar_share": ("sensor", "session_solar_share"), "connected": ("binary_sensor", "connected"),
             "capacity": ("number", "ev_battery_capacity_kwh")}   # the size of the car battery: the kWh choices of Min. and Max. charge are 5 % steps of it


def sem_installed(snap: dict[str, Any]) -> bool:
    """SEM (Solar Energy Management) runs here: its power entities exist (its cards read sensor.sem_*)."""
    return any(e.get("platform") == SEM and not e.get("disabled_by") for e in snap.get("entities", [])) and "sensor.sem_home_consumption_power" in snap.get("states", {})


SEM_TAB = "sem"   # the path of the SEM tab, right after Home


def sem_view(G: dict[str, Any]) -> dict[str, Any]:
    """The SEM tab: SEM's own cards to control it and see its data (Now, Plan, Devices, Insights; its System card is setup, left out)."""
    # masonry: as many columns as the screen fits, each card in the shortest column (no gaps like a sections view's rows)
    return {"title": "SEM", "path": SEM_TAB, "icon": "mdi:solar-power-variant", "cards": [{"type": "custom:sem-next-%s-card" % c} for c in ("now", "plan", "insights", "devices")]}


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
        sw = next((v for k, v in c.items() if "connect" in k and isinstance(v, str) and v.split(".")[0] in ("input_boolean", "switch") and v in snap["states"]), None)   # the helper SEM reads as "car connected": a toggle next to the sensor
        if sw: ents["connected_switch"] = sw
        if c.get("ev_start_stop_entity") in snap["states"]: ents["start_stop"] = c["ev_start_stop_entity"]   # the charger switch SEM drives: Charge now switches it on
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
        hit = next((s for s in mine if s.get("battery") == battery), None)
        if not hit and cars == 1:
            unassigned = [s for s in mine if not s.get("battery")]
            if len(unassigned) == 1:
                hit = unassigned[0]
        if hit: out[system] = hit
    return out


# car integrations (Home Assistant domains, core and HACS): a climate entity of one of these is a car's air conditioning, not a home one
CAR_PLATFORMS = frozenset({
    "audiconnect", "audi_connect", "tesla", "tesla_custom", "tesla_fleet", "teslemetry", "tessie", "volkswagen_we_connect_id", "volkswagencarnet",
    "bmw_connected_drive", "kia_uvo", "hyundai_kia_connect", "renault", "mercedes_me", "mbapi2020", "polestar_api", "skodaconnect", "myskoda",
    "smartcar", "nissan_leaf", "toyota", "volvo", "volvooncall", "fordpass", "subaru", "stellantis_vehicles", "jlrincontrol", "porscheconnect"})


def cars_of(snap: dict[str, Any], E: dict[str, Any]) -> list[dict[str, Any]]:
    """The cars of the options `home.ev` (the chosen ones, else the ones found)."""
    cars = [car_for_battery(snap, b) for b in E["cars"]] if E.get("cars") is not None else detect_cars(snap)
    return [c for c in cars if c]


def car_climates(snap: dict[str, Any], E: dict[str, Any]) -> dict[str, str]:
    """{battery: climate entity} per car: the one chosen in the options (`home.ev.climates`, "none" = no climate), else a climate entity on the
    device of an entity YADASH uses for the car (battery, range, charging, location), else one of a car integration (with one car, or the car of
    the same integration). A climate entity that matches no car stays a home device."""
    cars = cars_of(snap, E); pick = E.get("climates") or {}
    rows = {r["entity_id"]: r for r in snap.get("entities", [])}
    every = sorted(e for e in snap.get("states", {}) if e.startswith("climate.") and not (rows.get(e) or {}).get("disabled_by"))
    taken = {v for v in pick.values() if v and v != "none"}
    out: dict[str, str] = {}
    for c in cars:   # 1. chosen, 2. same device
        b = c["battery"]; ch = pick.get(b)
        if ch == "none": continue
        if ch: out[b] = ch; continue
        tr = (E.get("trackers") or {}).get(b)
        devs = {c.get("device_id")} | {(rows.get(x) or {}).get("device_id") for x in (b, c.get("range"), c.get("charging"), tr or c.get("tracker"))}
        devs.discard(None)
        e = next((x for x in every if (rows.get(x) or {}).get("device_id") in devs and x not in taken), None)
        if e: out[b] = e; taken.add(e)
    free = [x for x in every if x not in taken and (rows.get(x) or {}).get("platform") in CAR_PLATFORMS]
    for c in cars:   # 3. a car integration
        b = c["battery"]
        if b in out or pick.get(b) == "none" or not free: continue
        same = [x for x in free if (rows.get(x) or {}).get("platform") == (rows.get(b) or {}).get("platform")]
        nm = c.get("name", "").lower()
        named = [x for x in same if nm and nm in ((snap["states"].get(x) or {}).get("attributes", {}).get("friendly_name") or "").lower()]
        e = named[0] if named else same[0] if len(same) == 1 or (same and len(cars) == 1) else free[0] if len(cars) == 1 else None
        if e: out[b] = e; free.remove(e)
    return out


def home_car_climates(snap: dict[str, Any], H: dict[str, Any]) -> set[str]:
    """The climate entities found for a car (options `home`): they leave the Home climate list. A climate picked by hand is only added
    to the car pop-up and stays on Home. None while the cars are off."""
    E = H.get("ev") or {}
    if "ev" in (H.get("hidden") or []) or (H.get("car") and not E.get("cars")): return set()
    hand = {b for b, v in (E.get("climates") or {}).items() if v and v != "none"}
    return {v for b, v in car_climates(snap, E).items() if b not in hand}
