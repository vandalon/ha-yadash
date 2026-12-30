"""Public webostv commands and the TV's pointer input protocol."""

from __future__ import annotations

import asyncio

from aiohttp import ClientError, ClientSession, ClientWebSocketResponse

from homeassistant.auth.models import User
from homeassistant.auth.permissions.const import POLICY_CONTROL
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError, Unauthorized
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.aiohttp_client import async_get_clientsession

GET_POINTER_SOCKET = "com.webos.service.networkinput/getPointerInputSocket"
GET_CHANNEL_LIST = "tv/getChannelList"
GET_CURRENT_CHANNEL = "tv/getCurrentChannel"
CLICK_FRAME = "type:click\n\n"


def resolve_tv(hass: HomeAssistant, entity_id: str | None) -> str:
    """Use the requested webOS media player, or the first loaded one."""
    registry = er.async_get(hass)
    if entity_id is not None:
        entry = registry.async_get(entity_id)
        if entry and entry.platform == "webostv" and entry.domain == "media_player":
            return entry.entity_id
        raise HomeAssistantError(f"{entity_id} is not a known LG webOS TV entity")

    for entry in hass.config_entries.async_entries("webostv"):
        if entry.state is not ConfigEntryState.LOADED:
            continue
        for entity in er.async_entries_for_config_entry(registry, entry.entry_id):
            if (
                entity.domain == "media_player"
                and not entity.disabled
                and hass.states.get(entity.entity_id)
            ):
                return entity.entity_id
    raise HomeAssistantError("LG webOS TV is not loaded")


def check_control(user: User, entity_id: str) -> None:
    """Apply the same control permission to an already open pointer socket."""
    if not user.permissions.check_entity(entity_id, POLICY_CONTROL):
        raise Unauthorized(user_id=user.id, entity_id=entity_id, permission=POLICY_CONTROL)


async def query(
    hass: HomeAssistant, entity_id: str, command: str, context: Context | None = None
) -> dict:
    response = await hass.services.async_call(
        "webostv", "command", {"entity_id": entity_id, "command": command},
        blocking=True, return_response=True, context=context,
    )
    payload = (response or {}).get(entity_id)
    if not isinstance(payload, dict) or payload.get("returnValue") is False:
        raise HomeAssistantError(f"LG webOS TV {entity_id} did not answer {command}")
    return payload


async def pointer_url(hass: HomeAssistant, entity_id: str, context: Context | None) -> str:
    payload = await query(hass, entity_id, GET_POINTER_SOCKET, context)
    url = payload.get("socketPath")
    if not isinstance(url, str) or not url.startswith(("ws://", "wss://")):
        raise HomeAssistantError(f"LG webOS TV {entity_id} did not return a pointer socket")
    return url


async def connect_pointer(session: ClientSession, url: str) -> ClientWebSocketResponse:
    # LG TVs can use a self-signed certificate for their pointer socket.
    async with asyncio.timeout(10):
        return await session.ws_connect(url, ssl=False)


def move_frame(dx: int, dy: int) -> str:
    return f"type:move\ndx:{dx}\ndy:{dy}\ndown:0\n\n"


def scroll_frame(dx: int, dy: int) -> str:
    return f"type:scroll\ndx:{dx}\ndy:{dy}\n\n"


class PointerSocket:
    """Keep one pointer socket per TV on the Home Assistant event loop."""

    def __init__(self, hass: HomeAssistant, entity_id: str) -> None:
        self.hass = hass
        self.entity_id = entity_id
        self.lock = asyncio.Lock()
        self.socket: ClientWebSocketResponse | None = None

    async def watch(self, socket: ClientWebSocketResponse) -> None:
        try:
            async for _ in socket:
                pass
        finally:
            if self.socket is socket:
                self.socket = None
            await socket.close()

    async def send(self, frame: str, context: Context | None = None) -> None:
        async with self.lock:
            socket = self.socket
            try:
                if socket is None or socket.closed:
                    session = async_get_clientsession(self.hass)
                    socket = await connect_pointer(
                        session, await pointer_url(self.hass, self.entity_id, context)
                    )
                    self.socket = socket
                    self.hass.async_create_background_task(
                        self.watch(socket), f"webos_pointer socket {self.entity_id}"
                    )
                await socket.send_str(frame)
            except (ClientError, OSError, TimeoutError) as err:
                self.socket = None
                if socket is not None:
                    await socket.close()
                raise HomeAssistantError(f"Pointer connection to {self.entity_id} failed") from err
