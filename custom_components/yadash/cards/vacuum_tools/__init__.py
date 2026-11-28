"""Vacuum tools: synced default zoom for xiaomi-vacuum-map-card and the custom:vacuum-rooms room picker.

Websocket vacuum_tools/rooms (entity_id): the vacuum's rooms (segments) and the HA area each is mapped to, for any user who may
read that entity. Home Assistant's own vacuum/get_segments is admin-only, so non-admin users (a wall-panel login) saw no rooms.

Serves and auto-loads the scripts in frontend/ (no dashboard resources needed). Add the integration in
Settings > Devices & services (a legacy `vacuum_tools:` line in configuration.yaml is imported automatically).
A JS edit needs a restart: the file's mtime is the cache-buster in the URL.
"""
from __future__ import annotations

from pathlib import Path

import homeassistant.helpers.config_validation as cv
import voluptuous as vol

from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components import websocket_api
from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.typing import ConfigType

from .frontend_serve import async_serve

DOMAIN = "vacuum_tools"
CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)
LAZY: set[str] = set()  # served but not auto-loaded (something else imports them on demand)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Legacy YAML: turn `vacuum_tools:` into a config entry once."""
    if DOMAIN in config and not hass.config_entries.async_entries(DOMAIN):
        hass.async_create_task(
            hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_IMPORT}, data={})
        )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    if hass.data.get(DOMAIN):  # scripts are registered once per run
        return True
    hass.data[DOMAIN] = True
    websocket_api.async_register_command(hass, ws_rooms)
    files = await hass.async_add_executor_job(lambda: sorted((Path(__file__).parent / "frontend").glob("*.js")))
    await async_serve(hass, [(f"/{DOMAIN}/{f.name}", f) for f in files], LAZY)
    return True


def async_setup_backend(hass: HomeAssistant) -> None:
    """Used when YADASH bundles this card: the websocket command (the scripts are served by YADASH)."""
    websocket_api.async_register_command(hass, ws_rooms)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    # The scripts stay registered until the next restart (HA cannot unregister them).
    return True


@websocket_api.websocket_command({vol.Required("type"): "vacuum_tools/rooms", vol.Required("entity_id"): str})
@websocket_api.async_response
async def ws_rooms(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Rooms (segments) of a vacuum + their HA area mapping, for any user allowed to read the entity."""
    entity_id = msg["entity_id"]
    if not connection.user.permissions.check_entity(entity_id, POLICY_READ):
        raise Unauthorized(entity_id=entity_id)
    from homeassistant.components.vacuum.const import DATA_COMPONENT  # noqa: PLC0415 (vacuum is loaded by then)

    comp = hass.data.get(DATA_COMPONENT)
    entity = comp.get_entity(entity_id) if comp else None
    if entity is None or not hasattr(entity, "async_get_segments"):
        connection.send_error(msg["id"], websocket_api.ERR_NOT_FOUND, f"{entity_id}: no vacuum with rooms")
        return
    try:
        segments = await entity.async_get_segments()
    except Exception as err:  # noqa: BLE001 (integration-specific failures: report, do not crash)
        connection.send_error(msg["id"], websocket_api.ERR_UNKNOWN_ERROR, str(err))
        return
    entry = er.async_get(hass).async_get(entity_id)
    opts = dict(((entry.options or {}).get("vacuum") or {})) if entry else {}
    connection.send_result(msg["id"], {"segments": segments, "options": {"vacuum": opts}})

