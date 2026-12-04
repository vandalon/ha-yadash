"""One on/off light in each extra room, so the room shows as a room tile."""
from homeassistant.components.light import ColorMode, LightEntity
from homeassistant.helpers.device_registry import DeviceInfo

from . import DOMAIN, LIGHTS


class Lamp(LightEntity):
    _attr_color_mode = ColorMode.ONOFF
    _attr_supported_color_modes = {ColorMode.ONOFF}

    def __init__(self, key, name, area):
        self._attr_unique_id = f"light_{key}"; self._attr_name = name; self._attr_is_on = key in ("hal", "tuin")
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, f"light_{key}")}, name=name, manufacturer="YADASH demo", model="Demo light", suggested_area=area)

    async def async_turn_on(self, **kw):
        self._attr_is_on = True; self.async_write_ha_state()

    async def async_turn_off(self, **kw):
        self._attr_is_on = False; self.async_write_ha_state()


async def async_setup_entry(hass, entry, add):
    add([Lamp(k, n, a) for k, (n, a) in LIGHTS.items()])
