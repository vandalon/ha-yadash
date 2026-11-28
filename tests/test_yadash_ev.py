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
