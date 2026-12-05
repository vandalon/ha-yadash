"""YADASH demo extras: demo-only devices for situations the core demo integration does not have.

Two cars (one with car air conditioning), an air conditioner with a long name, an air conditioner that is unavailable
until input_boolean.demo_airco_zolder_online is on, a light in each extra room (Dutch room names without an area icon),
grid, solar and plug power with energy totals and an hourly energy price (model.py), and 7 days of past
history and statistics for them (backfill.py), and two fake speakers for play, volume and group tests
(media_player.py). Used only by tests/e2e/demo."""
from __future__ import annotations

import time

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import DeviceInfo

DOMAIN = "yadash_demo_extras"
PLATFORMS = ["sensor", "binary_sensor", "climate", "light", "switch", "media_player"]

# device key: (device name, suggested area or None)
DEVICES = {
    "car_1": ("Car 1", "Garage"),
    "car_2": ("Car 2", "Garage"),
    "airco_achter": ("Airco Slaapkamer Achterkant", "Slaapkamer Achter"),
    "airco_zolder": ("Airco Zolder", "Zolder"),
    "meter": ("Energy meter", None),
    "solar": ("Solar inverter", None),
    "battery": ("Home battery", None),
    "fridge": ("Fridge plug", "Kitchen"),
    "dishwasher": ("Dishwasher plug", "Kitchen"),
    "tv": ("TV plug", "Living Room"),
    "living": ("Living Room climate sensor", "Living Room"),
    "bedroom": ("Bedroom climate sensor", "Bedroom"),
    "kelder": ("Kelder climate sensor", "Kelder"),
    "hobby": ("Hobbykamer climate sensor", "Hobbykamer"),
    "garage": ("Garage climate sensor", "Garage"),
    "speaker_1": ("Test speaker", "Office"),
    "speaker_2": ("Test speaker 2", "Hobbykamer"),
}
# light key: (name, area)
LIGHTS = {"tuin": ("Tuinverlichting", "Tuin"), "hal": ("Hal lamp", "Hal"), "hobby": ("Hobbylamp", "Hobbykamer"),
          "kinder": ("Nachtlampje", "Kinderkamer"), "speel": ("Speelkamer lamp", "Speelkamer"),
          "kelder": ("Kelderlamp", "Kelder"), "zolder": ("Zolderlamp", "Zolder")}


from . import backfill, model  # noqa: E402


def device(key: str) -> DeviceInfo:
    name, area = DEVICES[key]
    return DeviceInfo(identifiers={(DOMAIN, key)}, name=name, manufacturer="YADASH demo", model="Demo",
                      **({"suggested_area": area} if area else {}))


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    model.set_tz(hass.config.time_zone)
    hass.data.setdefault(DOMAIN, {}).setdefault("on", {})
    await hass.async_add_executor_job(model.energy, "import", time.time())   # fills the day totals cache (about a second)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    backfill.schedule(hass, entry)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
