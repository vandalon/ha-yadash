"""The fridge, dishwasher and TV plugs: off makes their power 0."""
from homeassistant.components.switch import SwitchDeviceClass, SwitchEntity

from . import DOMAIN, device


class Plug(SwitchEntity):
    _attr_has_entity_name = True
    _attr_name = None
    _attr_device_class = SwitchDeviceClass.OUTLET

    def __init__(self, key):
        self._key = key; self._attr_device_info = device(key); self._attr_unique_id = f"{key}_switch"

    @property
    def is_on(self):
        return self.hass.data[DOMAIN]["on"].get(self._key, True)

    async def _set(self, on):
        self.hass.data[DOMAIN]["on"][self._key] = on; self.async_write_ha_state()

    async def async_turn_on(self, **kw):
        await self._set(True)

    async def async_turn_off(self, **kw):
        await self._set(False)


async def async_setup_entry(hass, entry, add):
    add([Plug(k) for k in ("fridge", "dishwasher", "tv")])
