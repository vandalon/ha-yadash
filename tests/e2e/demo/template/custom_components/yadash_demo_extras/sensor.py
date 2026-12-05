"""Car battery and range (fixed); grid, solar and plug power, energy totals and the energy price from model.py,
updated every 30 seconds."""
from __future__ import annotations

import time
from datetime import timedelta

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.core import callback
from homeassistant.helpers.event import async_track_time_interval

from . import DOMAIN, device, model

M, TI = SensorStateClass.MEASUREMENT, SensorStateClass.TOTAL_INCREASING
P, E = SensorDeviceClass.POWER, SensorDeviceClass.ENERGY


class Fixed(SensorEntity):
    _attr_has_entity_name = True

    def __init__(self, dev, key, name, value, unit, dc):
        self._attr_device_info = device(dev); self._attr_unique_id = f"{dev}_{key}"; self._attr_name = name
        self._attr_native_value = value; self._attr_native_unit_of_measurement = unit; self._attr_device_class = dc
        self._attr_state_class = M


class Live(SensorEntity):
    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, dev, key, name, unit, dc, sc, fn, plug=None):
        self._attr_device_info = device(dev); self._attr_unique_id = f"{dev}_{key}"; self._attr_name = name
        self._attr_native_unit_of_measurement = unit; self._attr_device_class = dc; self._attr_state_class = sc
        self.fn = fn; self._plug = plug

    def _update(self):
        on = self.hass.data.get(DOMAIN, {}).get("on", {}).get(self._plug, True) if self._plug else True
        self._attr_native_value = self.fn(time.time()) if on else 0.0
        if self.unique_id == "meter_price":
            today = model.local(time.time()).date()
            self._attr_extra_state_attributes = {"prices_today": model.prices_of(today), "prices_tomorrow": model.prices_of(today + timedelta(days=1))}

    async def async_added_to_hass(self):
        @callback
        def tick(_now):
            self._update(); self.async_write_ha_state()
        self._update()
        self.async_on_remove(async_track_time_interval(self.hass, tick, timedelta(seconds=30)))


# the sensors with a past (backfill.py): (device, key, name, unit, device class, state class, function, plug)
LIVE = [
    ("meter", "power", "Grid power", "W", P, M, model.grid, None),
    ("meter", "energy", "Grid energy", "kWh", E, TI, lambda t: model.energy("import", t), None),
    ("meter", "export", "Grid export", "kWh", E, TI, lambda t: model.energy("export", t), None),
    ("meter", "price", "Energy price", "EUR/kWh", None, M, model.price, None),
    ("solar", "power", "Power", "W", P, M, model.solar, None),
    ("solar", "energy", "Energy", "kWh", E, TI, lambda t: model.energy("solar", t), None),
    ("battery", "power", "Battery power", "W", P, M, model.battery, None),   # not in the Energy dashboard (only the kWh below): as on some real homes
    ("battery", "discharged", "Energy discharged", "kWh", E, TI, lambda t: model.energy("bat_out", t), None),
    ("battery", "charged", "Energy charged", "kWh", E, TI, lambda t: model.energy("bat_in", t), None),
    ("battery", "soc", "Charge", "%", SensorDeviceClass.BATTERY, M, model.battery_soc, None),
    ("fridge", "power", "Power", "W", P, M, model.fridge, "fridge"),
    ("dishwasher", "power", "Power", "W", P, M, model.dishwasher, "dishwasher"),
    ("tv", "power", "Power", "W", P, M, model.tv, "tv"),
]
for _r in model.ROOMS:   # a temperature and a humidity sensor per room
    LIVE += [(_r, "temperature", "Temperature", "°C", SensorDeviceClass.TEMPERATURE, M, lambda t, r=_r: model.temperature(r, t), None),
             (_r, "humidity", "Humidity", "%", SensorDeviceClass.HUMIDITY, M, lambda t, r=_r: model.humidity(r, t), None)]


async def async_setup_entry(hass, entry, add):
    add([
        Fixed("car_1", "battery", "Battery", 64, "%", SensorDeviceClass.BATTERY),
        Fixed("car_1", "range", "Range", 248, "km", SensorDeviceClass.DISTANCE),
        Fixed("car_2", "battery", "Battery", 38, "%", SensorDeviceClass.BATTERY),
        Fixed("car_2", "range", "Range", 142, "km", SensorDeviceClass.DISTANCE),
    ] + [Live(*x) for x in LIVE])
