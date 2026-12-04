"""A car's climate control is in the car pop-up, not in the Home climate list: same device, a car integration, or picked by hand."""
import json

from test_yadash import S, _with_car, gen, popups, snap


def _ent(s, e, st, device=None, platform="x"):
    s["states"][e] = st
    s["entities"].append({"entity_id": e, "area_id": None, "device_id": device, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": platform})
    return s


AC = lambda name: S("cool", hvac_modes=["off", "cool", "heat"], friendly_name=name)


def _home(out):
    """Every climate entity on the Home view (the pop-ups left out)."""
    def walk(x):
        if isinstance(x, dict):
            if x.get("type") == "custom:popup-card" and str(x.get("hash", "")).startswith("#ev"): return
            for y in x.values(): yield from walk(y)
        elif isinstance(x, list):
            for y in x: yield from walk(y)
        elif isinstance(x, str) and x.startswith("climate."): yield x
    return set(walk(out["config"]["views"][0]))


def _car_pop(out):
    return json.dumps(popups(out)["#ev-model-y"]["cards"])


def test_same_device_climate_goes_to_the_car():
    s = _ent(_with_car(snap()), "climate.car_cabin", AC("Model Y Climate"), device="d_car")
    s = _ent(s, "climate.living_ac", AC("Living AC"))
    out = gen({}, s)
    assert "climate.car_cabin" in _car_pop(out) and '"target-temperature"' in _car_pop(out)
    assert "climate.car_cabin" not in _home(out) and "climate.living_ac" in _home(out)   # a normal AC stays on Home


def test_car_integration_climate_goes_to_the_car():
    s = _ent(_with_car(snap()), "climate.audi_climatisation", AC("Audi Q4 Climatisation"), platform="audiconnect")   # on a device of its own
    out = gen({}, s)
    assert "climate.audi_climatisation" in _car_pop(out) and "climate.audi_climatisation" not in _home(out)


def test_a_normal_ac_stays_on_home():
    s = _ent(_with_car(snap()), "climate.living_ac", AC("Living AC"), platform="daikin")
    out = gen({}, s)
    assert "climate.living_ac" in _home(out) and "climate.living_ac" not in _car_pop(out)


def test_a_manual_pick_wins_and_stays_on_home():
    s = _ent(_with_car(snap()), "climate.car_cabin", AC("Model Y Climate"), device="d_car")
    s = _ent(s, "climate.garage_ac", AC("Garage AC"))
    out = gen({"home": {"ev": {"climates": {"sensor.car_battery": "climate.garage_ac"}}}}, s)
    assert "climate.garage_ac" in _car_pop(out) and "climate.car_cabin" not in _car_pop(out)
    assert "climate.garage_ac" in _home(out)   # picked by hand: only added to the car pop-up, it stays on Home
    assert "climate.car_cabin" in _home(out)   # the one not used for the car is a home device again


def test_none_stops_the_automatic_pick():
    s = _ent(_with_car(snap()), "climate.audi_climatisation", AC("Audi Q4 Climatisation"), platform="audiconnect")
    out = gen({"home": {"ev": {"climates": {"sensor.car_battery": "none"}}}}, s)
    assert "climate.audi_climatisation" not in _car_pop(out) and "climate.audi_climatisation" in _home(out)


def test_cars_switched_off_keep_the_climate_on_home():
    s = _ent(_with_car(snap()), "climate.car_cabin", AC("Model Y Climate"), device="d_car")
    out = gen({"home": {"hidden": ["ev"]}}, s)
    assert "climate.car_cabin" in _home(out)


def test_settings_store_the_climate_per_car():
    from test_yadash_flow import _load
    cf = _load()
    s = _ent(_with_car(snap()), "climate.garage_ac", AC("Garage AC"))
    h = cf.ev_apply(s, {}, {"ev_names": [{"battery": "sensor.car_battery", "climate": "none"}]})
    assert h["ev"]["climates"] == {"sensor.car_battery": "none"}
    assert "ev_names" in cf.ev_fields(s, h)   # the form with the climate field builds
    assert cf.ev_apply(s, h, {"ev_names": [{"battery": "sensor.car_battery"}]}).get("ev") is None   # empty again: automatic
