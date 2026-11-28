"""Camera tools: extras for scrypted-camera-card (auto-unmute, PTZ buttons/swipe, full screen, door button), an MJPEG
live-view watchdog (restarts frozen streams) and a snapshot tile card with a server-side picture cache (custom:camera-snapshot-card).

Serves and auto-loads the scripts in frontend/ (no dashboard resources needed). Add the integration in
Settings > Devices & services (a legacy `camera_tools:` line in configuration.yaml is imported automatically).
Scripts are served with no-cache and loaded as ?v=<content hash>.
"""
from __future__ import annotations

from pathlib import Path

import homeassistant.helpers.config_validation as cv
from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.typing import ConfigType

from .views import SnapshotView

from .frontend_serve import async_serve

DOMAIN = "camera_tools"
CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)
LAZY: set[str] = set()  # served but not auto-loaded (something else imports them on demand)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Legacy YAML: turn `camera_tools:` into a config entry once."""
    if DOMAIN in config and not hass.config_entries.async_entries(DOMAIN):
        hass.async_create_task(
            hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_IMPORT}, data={})
        )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    if hass.data.get(DOMAIN):  # scripts are registered once per run
        return True
    hass.data[DOMAIN] = True
    hass.http.register_view(SnapshotView(hass, hass.config.path("camera_tools_cache")))
    files = await hass.async_add_executor_job(lambda: sorted((Path(__file__).parent / "frontend").glob("*.js")))
    await async_serve(hass, [(f"/{DOMAIN}/{f.name}", f) for f in files], LAZY)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    # The scripts stay registered until the next restart (HA cannot unregister them).
    return True
