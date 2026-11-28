"""TTS pill: custom:tts-pill text-to-speech input.

Serves and auto-loads the scripts in frontend/ and the intercom endpoint (intercom.py) (no dashboard resources needed). Add the integration in
Settings > Devices & services (a legacy `tts_pill:` line in configuration.yaml is imported automatically).
Scripts are served with no-cache and loaded as ?v=<content hash>.
"""
from __future__ import annotations

from pathlib import Path

import homeassistant.helpers.config_validation as cv
from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.typing import ConfigType

from .intercom import async_setup_intercom

from .frontend_serve import async_serve

DOMAIN = "tts_pill"
CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)
LAZY: set[str] = set()  # served but not auto-loaded (something else imports them on demand)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Legacy YAML: turn `tts_pill:` into a config entry once."""
    if DOMAIN in config and not hass.config_entries.async_entries(DOMAIN):
        hass.async_create_task(
            hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_IMPORT}, data={})
        )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    if hass.data.get(DOMAIN):  # scripts are registered once per run
        return True
    hass.data[DOMAIN] = True
    async_setup_intercom(hass)
    files = await hass.async_add_executor_job(lambda: sorted((Path(__file__).parent / "frontend").glob("*.js")))
    await async_serve(hass, [(f"/{DOMAIN}/{f.name}", f) for f in files], LAZY)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    # The scripts stay registered until the next restart (HA cannot unregister them).
    return True
