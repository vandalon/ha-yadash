"""Electric cars: found by device, no brand or entity id hardcoded (fixtures: Tesla-like, VW / Kia-like, a charger only, a battery only, a phone)."""
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("ev", Path(__file__).parent.parent / "custom_components/yadash/engine/ev.py")
ev = importlib.util.module_from_spec(spec); spec.loader.exec_module(ev)


def S(state, **a): return {"state": state, "attributes": a}


def build(devs):
    """devs: {device_id: (name, {entity_id: (state, attrs)})}"""
    states, ents, devices = {}, [], []
    for d, (name, es) in devs.items():
        devices.append({"id": d, "name": name, "area_id": None})
        for e, (st, at) in es.items():
            states[e] = S(st, **at); ents.append({"entity_id": e, "device_id": d, "area_id": None, "disabled_by": None, "hidden_by": None})
    return {"states": states, "entities": ents, "devices": devices}


TESLA = ("Model Y", {"sensor.my_battery_level": ("80", dict(device_class="battery", unit_of_measurement="%", friendly_name="Battery level")),
                     "sensor.my_range": ("350", dict(device_class="distance", unit_of_measurement="km", friendly_name="Range")),
                     "binary_sensor.my_charger": ("off", dict(device_class="battery_charging", friendly_name="Charging")),
                     "climate.my_cabin": ("off", {}), "lock.my_doors": ("locked", {}), "device_tracker.my_location": ("home", {})})
VW = ("ID.3", {"sensor.id3_soc": ("55", dict(device_class="battery", unit_of_measurement="%", friendly_name="State of charge")),
               "sensor.id3_electric_range": ("210", dict(device_class="distance", unit_of_measurement="km", friendly_name="Electric range")),
               "sensor.id3_mileage": ("9000", dict(device_class="distance", unit_of_measurement="km", friendly_name="Odometer")),
               "binary_sensor.id3_plug": ("on", dict(device_class="plug", friendly_name="Plug connected")),
               "number.id3_target_soc": ("80", dict(unit_of_measurement="%", friendly_name="Target state of charge")),
               "number.id3_minimum_soc": ("20", dict(unit_of_measurement="%", friendly_name="Minimum charge level")),
               "sensor.id3_time_to_full": ("45", dict(device_class="duration", unit_of_measurement="min", friendly_name="Charging remaining time"))})
CHARGER = ("Wall charger", {"sensor.wc_power": ("0", dict(device_class="power", unit_of_measurement="W", friendly_name="Power")),
                            "sensor.wc_energy": ("100", dict(device_class="energy", unit_of_measurement="kWh", friendly_name="Energy")),
                            "switch.wc_charging": ("off", dict(friendly_name="Charging"))})
BATTERY_ONLY = ("Phone", {"sensor.phone_battery": ("90", dict(device_class="battery", unit_of_measurement="%", friendly_name="Battery"))})
PLUG = ("Smart plug", {"sensor.plug_power": ("5", dict(device_class="power", unit_of_measurement="W")), "sensor.plug_energy": ("1", dict(device_class="energy", unit_of_measurement="kWh")),
                       "switch.plug": ("on", {})})


def test_a_tesla_like_car_is_found_by_its_device():
    cars = ev.detect_cars(build({"d1": TESLA}))
    assert len(cars) == 1 and cars[0]["name"] == "Model Y"
    c = cars[0]
    assert c["battery"] == "sensor.my_battery_level" and c["range"] == "sensor.my_range" and c["charging"] == "binary_sensor.my_charger"
    assert c["climate"] == "climate.my_cabin" and c["lock"] == "lock.my_doors" and c["tracker"] == "device_tracker.my_location"


def test_a_vw_kia_like_car_with_a_charge_limit_and_no_tracker():
    c = ev.detect_cars(build({"d2": VW}))[0]
    assert c["battery"] == "sensor.id3_soc" and c["range"] == "sensor.id3_electric_range" and c["plug"] == "binary_sensor.id3_plug"   # the odometer is not the range
    assert c["limit"] == "number.id3_target_soc" and c["time_to_full"] == "sensor.id3_time_to_full" and "tracker" not in c   # the minimum level is not the limit


def test_chargers_and_look_alikes():
    snap = build({"c": CHARGER, "p": PLUG, "d1": TESLA})
    assert [c["name"] for c in ev.detect_chargers(snap)] == ["Wall charger"]   # a smart plug is not a charger; a car is not a charger
    assert [c["name"] for c in ev.detect_cars(snap)] == ["Model Y"]


SEM = ("Solar manager", {"sensor.sem_soc": ("36", dict(device_class="battery", unit_of_measurement="%", friendly_name="Vehicle SOC")),
                          "sensor.sem_range": ("63", dict(device_class="distance", unit_of_measurement="km", friendly_name="EV range")),
                          "binary_sensor.sem_charging": ("off", dict(device_class="battery_charging", friendly_name="EV charging")),
                          "number.sem_target": ("90", dict(unit_of_measurement="%", friendly_name="Target SOC")),
                          "sensor.sem_load": ("0", dict(device_class="power", unit_of_measurement="W", friendly_name="Load")), "sensor.sem_session": ("1", dict(device_class="energy", unit_of_measurement="kWh", friendly_name="Session energy"))})
VACUUM = ("Robot", {"sensor.rv_battery": ("80", dict(device_class="battery", unit_of_measurement="%", friendly_name="Battery")), "binary_sensor.rv_charging": ("on", dict(device_class="battery_charging", friendly_name="Charging"))})
PHONE = ("iPhone", {"sensor.ip_battery": ("70", dict(device_class="battery", unit_of_measurement="%", friendly_name="Battery level")), "device_tracker.ip": ("home", {})})


def test_look_alikes_are_not_cars():
    snap = build({"s": SEM, "v": VACUUM, "p": PHONE, "d1": TESLA})
    assert [c["name"] for c in ev.detect_cars(snap)] == ["Model Y"]   # a solar manager with a battery, range, plug and limit; a vacuum that charges; a phone with a tracker


def test_a_device_with_only_a_battery_is_not_a_car():
    assert ev.detect_cars(build({"ph": BATTERY_ONLY})) == []


def test_two_cars_and_a_battery_sensor_lookup():
    snap = build({"d1": TESLA, "d2": VW, "ph": BATTERY_ONLY})
    assert [c["name"] for c in ev.detect_cars(snap)] == ["ID.3", "Model Y"]
    assert ev.car_for_battery(snap, "sensor.id3_soc")["range"] == "sensor.id3_electric_range"
    assert ev.car_for_battery(snap, "sensor.unknown_battery")["battery"] == "sensor.unknown_battery"   # a stored battery sensor that is not found still works


def charging_snap():
    """EV Smart Charging (one entry) and a SEM charger, as their registry entries look; one entity renamed."""
    rows = [("sensor.ev_smart_charging_charging", "ev_smart_charging", "abc.sensor"), ("sensor.my_status", "ev_smart_charging", "abc.sensor.status"),
            ("button.start", "ev_smart_charging", "abc.button.manuallystartcharging"), ("select.sem_charger_ev_charger_charge_mode", "solar_energy_management", "xyz_charger_ev_charger_charge_mode"),
            ("sensor.sem_charger_ev_charger_power", "solar_energy_management", "sem_charger_ev_charger_power"), ("sensor.sem_charger_ev_charger_flow_solar_to_ev_power", "solar_energy_management", "sem_charger_ev_charger_flow_solar_to_ev_power")]
    snap = build({"d1": TESLA})
    for e, platform, uid in rows:
        snap["states"][e] = S("on"); snap["entities"].append({"entity_id": e, "platform": platform, "unique_id": uid, "disabled_by": None})
    snap["ev_entries"] = {"abc": {"title": "Car", "ev_soc_sensor": "sensor.my_battery_level"}}
    return snap


def test_the_charging_setups_and_which_one_a_car_gets():
    setups = ev.charge_setups(charging_snap())
    assert [s["id"] for s in setups] == ["evsc:abc", "sem:ev_charger"]
    assert setups[0]["entities"]["status"] == "sensor.my_status"
    assert setups[1]["entities"] == {"mode": "select.sem_charger_ev_charger_charge_mode", "power": "sensor.sem_charger_ev_charger_power"}   # not the flow sensor that also ends in power
    pick = lambda choice, battery="sensor.my_battery_level", cars=1: (ev.setup_for(setups, battery, cars, choice) or {}).get("id")
    assert pick(None) == "evsc:abc" and pick("sem:ev_charger") == "sem:ev_charger" and pick("none") is None
    assert pick(None, "sensor.other", 2) is None and pick(None, "sensor.other", 1) == "sem:ev_charger"   # a setup that reads another battery is not used


def test_sem_gives_the_battery_size_for_the_kwh_choices():
    """Min. and Max. charge in kWh are lists in steps of 5 % of the battery size: the setup carries SEM's battery capacity number."""
    snap = charging_snap(); e = "number.sem_charger_ev_charger_ev_battery_capacity_kwh"
    snap["states"][e] = S("24.5"); snap["entities"].append({"entity_id": e, "platform": "solar_energy_management", "unique_id": "sem_charger_ev_charger_ev_battery_capacity_kwh", "disabled_by": None})
    assert ev.charge_setups(snap)[1]["entities"]["capacity"] == e


def test_the_switch_offers_one_setup_of_each_system_that_serves_the_car():
    setups = [{"id": "evsc:a", "system": "evsc", "battery": "sensor.a"}, {"id": "evsc:b", "system": "evsc", "battery": "sensor.b"},
              {"id": "sem:c", "system": "sem", "battery": None}]
    ids = lambda battery, cars: {k: v["id"] for k, v in ev.car_setups(setups, battery, cars).items()}
    assert ids("sensor.a", 1) == {"evsc": "evsc:a", "sem": "sem:c"}
    assert ids("sensor.b", 2) == {"evsc": "evsc:b"}   # with two cars a setup with no battery sensor belongs to neither
    assert ids("sensor.x", 2) == {}


def test_sem_gets_the_home_energy_plan_when_it_has_one():
    snap = charging_snap()
    snap["states"]["sensor.sem_energy_plan"] = S("idle"); snap["entities"].append({"entity_id": "sensor.sem_energy_plan", "platform": "solar_energy_management", "unique_id": "sem_energy_plan", "disabled_by": None})
    assert ev.charge_setups(snap)[1]["entities"]["plan"] == "sensor.sem_energy_plan"


def test_charger_meters_before_powercalc_estimates():
    """A charger device with a Powercalc estimate next to its real meters (owner 2026-12-11: the charge cost counted the estimate, 0 kWh)."""
    snap = build({"c": ("EV Charger", {"sensor.ev_charger_device_energy": ("1.2", dict(device_class="energy", unit_of_measurement="kWh")),
                                       "sensor.ev_charger_device_power": ("2", dict(device_class="power", unit_of_measurement="W")),
                                       "sensor.ev_charger_energy": ("1165", dict(device_class="energy", unit_of_measurement="kWh")),
                                       "sensor.ev_charger_power": ("2280", dict(device_class="power", unit_of_measurement="W"))})})
    for e in snap["entities"]:
        if "device_" in e["entity_id"]: e["platform"] = "powercalc"
    c = ev.detect_chargers(snap)[0]
    assert (c["energy"], c["power"]) == ("sensor.ev_charger_energy", "sensor.ev_charger_power")


def test_selected_battery_works_without_automatic_car_detection():
    snapshot = build({"car": ("Manual car", {"sensor.car_soc": ("70", {"device_class": "battery"})})})
    assert not ev.detect_cars(snapshot)
    [car] = ev.cars_of(snapshot, {"cars": ["sensor.car_soc"]})
    assert car["battery"] == "sensor.car_soc" and car["device_id"] == "car" and car["name"] == "Manual car"


def test_charger_uses_device_area():
    snapshot = build({"charger": CHARGER})
    snapshot["devices"][0]["area_id"] = "garage"
    [charger] = ev.detect_chargers(snapshot)
    assert charger["area_id"] == "garage"


def test_unassigned_chargers_are_not_interchangeable():
    systems = [{"id": "evsc:a", "system": "evsc", "battery": "sensor.a"},
               {"id": "sem:b", "system": "sem", "battery": None},
               {"id": "sem:c", "system": "sem", "battery": None}]
    assert ev.car_setups(systems, "sensor.a", 1) == {"evsc": systems[0]}
    assert ev.setup_for(systems, "sensor.a", 1, "sem:c") is systems[2]


def test_two_cars_with_the_same_name_keep_independent_popup_edits():
    import json
    from test_yadash import _with_car, gen, popups, snap

    s = _with_car(snap())
    other = build({"other": ("Model Y", {
        "sensor.other_battery": ("70", {"device_class": "battery", "unit_of_measurement": "%"}),
        "sensor.other_range": ("100", {"device_class": "distance", "unit_of_measurement": "km"}),
        "binary_sensor.other_charging": ("off", {"device_class": "battery_charging"}),
        "device_tracker.other": ("home", {}),
    })})
    s["states"].update(other["states"])
    for key in ("entities", "devices"):
        s[key].extend(other[key])

    def cars(edits, names=None):
        return popups(gen({"home": {"popups": edits, "ev": {"names": names or {}}}}, s))["#ev-cars"]["cards"][0]["cars"]

    pair = cars({})
    assert len({c["hash"] for c in pair}) == 2
    edited = cars({pair[0]["hash"]: {"cards": [{"type": "markdown", "content": "first only"}]}})
    assert ["first only" in json.dumps(c) for c in edited] == [True, False]

    renamed = cars({pair[0]["hash"]: {"cards": [{"type": "markdown", "content": "first only"}]}},
                   {"sensor.other_battery": "Different"})
    assert ["first only" in json.dumps(c) for c in renamed] == [True, False]


def test_saved_legacy_car_cards_without_entity_do_not_break_dashboard():
    from test_yadash import gen, popups, snap, _with_car
    car = {"cards": [{"type": "markdown", "content": "Legacy"}]}
    assert "#ev-model-y" in popups(gen({"home": {"car": car}}, _with_car(snap())))
    legacy = dict(car, battery="sensor.car_battery")
    personal = popups(gen({"home": {"car": legacy}}, _with_car(snap())))
    assert personal["#cars"]["cards"] == legacy["cards"] and "#ev-model-y" not in personal
    car["entity"] = "sensor.car_battery"
    assert "#cars" in popups(gen({"home": {"car": car}}, _with_car(snap())))
