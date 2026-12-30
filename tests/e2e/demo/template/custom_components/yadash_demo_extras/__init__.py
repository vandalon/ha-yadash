"""YADASH demo extras: demo-only devices for situations the core demo integration does not have.

Two cars (one with car air conditioning), an air conditioner with a long name, an air conditioner that is unavailable
until input_boolean.demo_airco_zolder_online is on, a light in each extra room (Dutch room names without an area icon),
grid, solar and plug power with energy totals and an hourly energy price (model.py), and 7 days of past
history and statistics for them (backfill.py), and two fake speakers for play, volume and group tests
(media_player.py), and doors and windows for the doors tile (binary_sensor.py: each follows an input_boolean.demo_open_<key>
that scripts/demo_extras.py makes, so you can open and close them; one window has a tilt sensor, and a 3D printer has a door and a camera image). Used only by tests/e2e/demo."""
from __future__ import annotations

import time
from importlib import import_module
from pathlib import Path

from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.device_registry import DeviceInfo

DOMAIN = "yadash_demo_extras"
PLATFORMS = ["sensor", "binary_sensor", "climate", "light", "switch", "media_player", "image"]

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
# doors and windows: key: (name, area, device class, open at the start, inside door); each follows input_boolean.demo_open_<key>
OPENINGS = {
    "front_door": ("Front door", "Entrance", "door", False, False), "back_door": ("Back door", "Kitchen", "door", True, False),
    "sliding_door": ("Sliding door", "Living Room", "door", False, False), "kitchen_window": ("Kitchen window", "Kitchen", "window", True, False),
    "bedroom_window": ("Bedroom window", "Bedroom", "window", False, False), "office_window": ("Office window", "Office", "window", True, False),
    "hal_door": ("Hal door", "Hal", "door", True, True), "bedroom_door": ("Bedroom door", "Bedroom", "door", False, True),
    "printer": ("3D printer", "Hobbykamer", "door", True, True),
}
TILTED = {"kitchen_window": True}   # a tilt sensor on the same device (binary_sensor.<name>_tilt), tilted at the start
DEVICES.update({k: (v[0], v[1]) for k, v in OPENINGS.items()})
# light key: (name, area)
LIGHTS = {"tuin": ("Tuinverlichting", "Tuin"), "hal": ("Hal lamp", "Hal"), "hobby": ("Hobbylamp", "Hobbykamer"),
          "kinder": ("Nachtlampje", "Kinderkamer"), "speel": ("Speelkamer lamp", "Speelkamer"),
          "achter": ("Leeslamp", "Slaapkamer Achter"),
          "kelder": ("Kelderlamp", "Kelder"), "zolder": ("Zolderlamp", "Zolder")}


from . import backfill, model  # noqa: E402


def device(key: str) -> DeviceInfo:
    name, area = DEVICES[key]
    return DeviceInfo(identifiers={(DOMAIN, key)}, name=name, manufacturer="YADASH demo", model="Demo",
                      **({"suggested_area": area} if area else {}))


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    """Expose the real touchpad frontends for the demo TVs without connecting to hardware."""
    registry = er.async_get(hass)
    cards = Path(hass.config.path("custom_components/yadash/cards"))
    if not await hass.async_add_executor_job(cards.is_dir):  # older demos used standalone cards
        return True
    frontend = await hass.async_add_executor_job(import_module, "custom_components.yadash.frontend_serve")
    for platform, card, script in (("apple_tv", "apple_tv_remote", "atv-touchpad.js"),
                                   ("webostv", "webos_pointer", "webos-touchpad.js")):
        if hass.config_entries.async_entries(platform):
            continue
        # The generator discovers remote support in the registry. The normal bundle
        # loader requires a paired TV, so serve the frontend assets without the backend.
        remote = registry.async_get_or_create("remote", platform, f"yadash_demo_{platform}",
                                              suggested_object_id=f"demo_{platform}")
        hass.states.async_set(remote.entity_id, "on", {"friendly_name": f"Demo {platform} remote"})
        assets = (
            [(f"/yadash/{name}", cards / card / "frontend" / name) for name in (script, "webos-touchpad-host.js")]
            if platform == "webostv" else [(f"/{card}/{script}", cards / card / "frontend" / script)]
        )
        await frontend.async_serve(hass, assets)
        if platform == "apple_tv":
            stock = cards / card / "frontend" / "stock"
            await hass.http.async_register_static_paths([StaticPathConfig(f"/{card}/stock", str(stock), cache_headers=True)])
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    model.set_tz(hass.config.time_zone)
    hass.data.setdefault(DOMAIN, {}).setdefault("on", {})
    await hass.async_add_executor_job(model.energy, "import", time.time())   # fills the day totals cache (about a second)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    backfill.schedule(hass, entry)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
