"""Chat Assistant: a persistent chat card for Home Assistant's conversation agents.

Serves and auto-loads the `custom:chat-assistant` dashboard card. Chats are stored
per user in Home Assistant's frontend user data, so they continue on every device.
Each turn runs as a server-side job, so it keeps running when the window closes.

Enable by adding the integration in the UI (Settings > Devices & services) or with
`chat_assistant:` in configuration.yaml. No dashboard resource is needed.
"""
from __future__ import annotations

from pathlib import Path

import homeassistant.helpers.config_validation as cv
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.typing import ConfigType

from .frontend_serve import async_serve
from .const import DOMAIN, JS_FILE, JS_URL
from .jobs import async_register_commands

CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)


async def _async_register_frontend(hass: HomeAssistant) -> None:
    """Serve the card script and load it on every dashboard (once)."""
    if hass.data.get(DOMAIN):
        return
    hass.data[DOMAIN] = True
    async_register_commands(hass)
    js = Path(__file__).parent / "frontend" / JS_FILE
    await async_serve(hass, [(JS_URL, js)])


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    if DOMAIN in config:
        await _async_register_frontend(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    await _async_register_frontend(hass)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    # The script stays registered until the next restart (HA cannot unregister it).
    return True
