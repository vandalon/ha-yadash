"""Car 2 air conditioning, an air conditioner with a long name, and one that is unavailable while
input_boolean.demo_airco_zolder_online is off (or missing)."""
from __future__ import annotations

from homeassistant.components.climate import ClimateEntity, ClimateEntityFeature, HVACMode
from homeassistant.const import UnitOfTemperature
from homeassistant.core import callback
from homeassistant.helpers.event import async_track_state_change_event

from . import device

ONLINE = "input_boolean.demo_airco_zolder_online"


class Clim(ClimateEntity):
    _attr_has_entity_name = True
    _attr_native_temperature_unit = UnitOfTemperature.CELSIUS
    _attr_supported_features = ClimateEntityFeature.TARGET_TEMPERATURE | ClimateEntityFeature.TURN_ON | ClimateEntityFeature.TURN_OFF

    def __init__(self, dev, name, modes, mode, cur, target):
        self._attr_device_info = device(dev); self._attr_unique_id = f"{dev}_climate"; self._attr_name = name
        self._attr_hvac_modes = modes; self._attr_hvac_mode = mode; self._attr_native_current_temperature = cur; self._attr_native_target_temperature = target

    async def async_set_hvac_mode(self, hvac_mode):
        self._attr_hvac_mode = hvac_mode; self.async_write_ha_state()

    async def async_set_temperature(self, **kw):
        if "temperature" in kw: self._attr_native_target_temperature = kw["temperature"]
        if kw.get("hvac_mode"): self._attr_hvac_mode = kw["hvac_mode"]
        self.async_write_ha_state()

    async def async_turn_on(self):
        await self.async_set_hvac_mode(self._attr_hvac_modes[-1])

    async def async_turn_off(self):
        await self.async_set_hvac_mode(HVACMode.OFF)


class Offline(Clim):
    @property
    def available(self):
        s = self.hass.states.get(ONLINE) if self.hass else None
        return bool(s and s.state == "on")

    async def async_added_to_hass(self):
        @callback
        def changed(_e):
            self.async_write_ha_state()
        self.async_on_remove(async_track_state_change_event(self.hass, [ONLINE], changed))


async def async_setup_entry(hass, entry, add):
    ac = [HVACMode.OFF, HVACMode.COOL, HVACMode.HEAT, HVACMode.HEAT_COOL]
    add([Clim("car_2", "Climatisation", [HVACMode.OFF, HVACMode.HEAT_COOL], HVACMode.OFF, 14, 21),
         Clim("airco_achter", None, ac, HVACMode.COOL, 24, 21),   # the entity takes the device name: "Airco Slaapkamer Achterkant"
         Offline("airco_zolder", None, ac, HVACMode.OFF, 27, 22)])
