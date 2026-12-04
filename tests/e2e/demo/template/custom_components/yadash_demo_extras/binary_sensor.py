"""Car 1 is charging; Car 2 is plugged in."""
from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity

from . import device


class Car(BinarySensorEntity):
    _attr_has_entity_name = True

    def __init__(self, dev, key, name, dc, on):
        self._attr_device_info = device(dev); self._attr_unique_id = f"{dev}_{key}"; self._attr_name = name
        self._attr_device_class = dc; self._attr_is_on = on


async def async_setup_entry(hass, entry, add):
    add([Car("car_1", "charging", "Charging", BinarySensorDeviceClass.BATTERY_CHARGING, True),
         Car("car_2", "plug", "Plug", BinarySensorDeviceClass.PLUG, True)])
