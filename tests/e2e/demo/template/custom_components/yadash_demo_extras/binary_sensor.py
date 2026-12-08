"""Car 1 is charging; Car 2 is plugged in. The demo doors and windows (OPENINGS in __init__.py)."""
from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.core import callback

from . import device


class Car(BinarySensorEntity):
    _attr_has_entity_name = True

    def __init__(self, dev, key, name, dc, on):
        self._attr_device_info = device(dev); self._attr_unique_id = f"{dev}_{key}"; self._attr_name = name
        self._attr_device_class = dc; self._attr_is_on = on


async def async_setup_entry(hass, entry, add):
    add([Car("car_1", "charging", "Charging", BinarySensorDeviceClass.BATTERY_CHARGING, True),
         Car("car_2", "plug", "Plug", BinarySensorDeviceClass.PLUG, True)])
    await _openings(hass, entry, add)


class Opening(BinarySensorEntity):
    """A demo door or window: on while input_boolean.demo_open_<key> (or demo_tilt_<key> for the tilt sensor) is on."""
    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, key, name, dc, flag):
        self._attr_device_info = device(key); self._attr_unique_id = f"{key}_{flag}"; self._attr_name = name
        self._attr_device_class = dc; self._flag = f"input_boolean.demo_{flag}_{key}"

    @property
    def is_on(self):
        s = self.hass.states.get(self._flag)
        return bool(s and s.state == "on")

    async def async_added_to_hass(self):
        from homeassistant.helpers.event import async_track_state_change_event
        self.async_on_remove(async_track_state_change_event(self.hass, [self._flag], self._changed))

    @callback
    def _changed(self, _event):   # a callback: written on the event loop (a plain lambda would run in a worker thread)
        self.async_write_ha_state()


async def _openings(hass, entry, add):
    from . import OPENINGS, TILTED
    add([Opening(k, "Door" if k == "printer" else None, v[2], "open") for k, v in OPENINGS.items()] + [Opening(k, "Tilt", None, "tilt") for k in TILTED])
