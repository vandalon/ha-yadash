"""Music Assistant API for the Sonos cards.

Calls use the Music Assistant account explicitly authorized in YADASH.
"""
from __future__ import annotations

import asyncio
import json
import re
from typing import Any

import aiohttp

import voluptuous as vol

from homeassistant.auth.permissions.const import POLICY_CONTROL, POLICY_READ
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .connections import MA_SUBENTRY, MaConnection, connection_issue, own_subentries

TIMEOUT_S = 20
SETUP_MESSAGE = "Set up the Music Assistant connection in Settings → Devices & services → YADASH"


# Which commands a signed-in NON-admin user may send through the websocket command (the cards need exactly these). Anything else needs an
# administrator: Music Assistant configuration, providers, players, users and tokens must not be reachable from a kiosk or guest user.
READ_COMMANDS = frozenset({
    "providers", "providers/manifests", "music/browse", "music/search", "music/recommendations", "music/recently_played_items",
    "music/item_by_uri", "music/artists/artist_albums", "music/albums/album_tracks", "music/playlists/playlist_tracks",
    "music/artists/artist_tracks", "music/artists/top_tracks",
    "music/artists/library_items", "music/albums/library_items", "music/tracks/library_items", "music/playlists/library_items",
    "music/radios/library_items", "player_queues/all", "player_queues/get", "player_queues/items",
})
PLAY_COMMANDS = frozenset({   # playback and queue edits: what any user of the player card can do
    "player_queues/play_media", "player_queues/play_index", "player_queues/next",
    "player_queues/play", "player_queues/pause", "player_queues/seek",
    "player_queues/delete_item", "player_queues/move_item",
    "music/library/add_item", "music/favorites/add_item",   # adding is harmless; removing from the library and editing metadata stay admin-only
    "music/favorites/remove_item",   # un-favouriting (the star on the media card): the item stays in the library
})
USER_COMMANDS = READ_COMMANDS | PLAY_COMMANDS
ADMIN_COMMANDS = frozenset({
    "music/library/remove_item", "player_queues/crossfade", "player_queues/dont_stop_the_music",
})
PRIVATE_FIELDS = {"token", "access_token", "refresh_token", "password", "credentials", "api_key",
                  "authorization", "headers", "provider_config"}
MAX_ARGS_BYTES = 20000
_CMD_RE = re.compile(r"^[a-z_]+(/[a-z_]+){0,3}$")


def check_request(command: str, args: dict | None, is_admin: bool) -> str | None:
    """None when the request may go ahead, else a plain reason. Pure, so it is easy to test."""
    if not isinstance(command, str) or not _CMD_RE.match(command): return "Not a valid command"
    if len(json.dumps(args or {}, default=str)) > MAX_ARGS_BYTES: return "Arguments are too large"
    if command not in USER_COMMANDS:
        if not is_admin: return "This command needs an administrator"
        if command not in ADMIN_COMMANDS: return "This command is not available in YADASH"
    return None


class MaUnavailable(HomeAssistantError):
    """The owned Music Assistant connection is missing, invalid or unavailable."""


class MaCommandError(HomeAssistantError):
    """The authorized server refused this particular command."""


def ma_entry(hass: HomeAssistant):
    entries = hass.config_entries.async_entries("music_assistant", include_disabled=False)
    return entries[0] if len(entries) == 1 and entries[0].unique_id else None


def own_ma_connection(hass: HomeAssistant) -> MaConnection | None:
    entries = own_subentries(hass, MA_SUBENTRY)
    if len(entries) != 1:
        return None
    try:
        connection = MaConnection(**entries[0].data)
    except (TypeError, ValueError):
        return None
    return connection if connection.user_id else None


def _validate_own_server(hass: HomeAssistant, connection: MaConnection, entry_id: str | None = None) -> None:
    entry = ma_entry(hass)
    if (entry is None or entry.entry_id != connection.entry_id or entry.unique_id != connection.server_id
            or entry_id and entry_id != connection.entry_id):
        raise MaUnavailable("The selected Music Assistant server no longer matches the YADASH connection")


async def _check_server(hass: HomeAssistant, connection: MaConnection) -> None:
    async with async_get_clientsession(hass).get(connection.url + "/info", allow_redirects=False) as response:
        if response.status != 200:
            raise MaUnavailable("Music Assistant server identity is unavailable")
        info = await response.json()
        if not isinstance(info, dict) or info.get("server_id") != connection.server_id:
            raise MaUnavailable("The address belongs to a different Music Assistant server")


async def _authenticated_call(hass, connection, command, args):
    async with async_get_clientsession(hass).post(
        connection.url + "/api", json={"command": command, "args": args},
        headers={"Authorization": "Bearer " + connection.token}, allow_redirects=False,
    ) as response:
        if response.status in (401, 403):
            raise MaUnavailable("Music Assistant refused the YADASH account or permission")
        if not 200 <= response.status < 300:
            raise MaCommandError(f"Music Assistant refused the YADASH request (HTTP {response.status})")
        result = await response.json()
        if isinstance(result, dict) and "result" in result and result.keys() <= {"result", "message_id"}:
            return result["result"]
        return result


async def async_probe_ma(hass: HomeAssistant, connection: MaConnection) -> str:
    """Verify server and token identity, and make authenticated, read-only capability checks."""
    async def reject_redirect(session, context, params):
        raise MaUnavailable("Music Assistant redirected the authentication request")

    _validate_own_server(hass, connection)
    trace = aiohttp.TraceConfig()
    trace.on_request_redirect.append(reject_redirect)
    async with asyncio.timeout(TIMEOUT_S):
        await _check_server(hass, connection)
        async with aiohttp.ClientSession(trace_configs=[trace]) as session:
            async with session.ws_connect(connection.url + "/ws") as ws:
                await ws.send_json({"message_id": "yadash-auth", "command": "auth", "args": {"token": connection.token}})
                while True:
                    message = await ws.receive_json()
                    if message.get("message_id") == "yadash-auth":
                        break
                result = message.get("result") or {}
                user = result.get("user") or {}
                user_id = user.get("user_id")
                if (result.get("authenticated") is not True or user.get("username") != connection.username
                        or not isinstance(user_id, str) or not user_id):
                    raise MaUnavailable("The token does not belong to the selected Music Assistant account")
        players = await _authenticated_call(hass, connection, "players/all", {})
        registered = _registered_queues(hass, connection.entry_id)
        if not isinstance(players, list) or not registered.intersection(
            p.get("player_id") for p in players if isinstance(p, dict) and isinstance(p.get("player_id"), str)
        ):
            raise MaUnavailable("The Music Assistant account cannot see an enabled Home Assistant player")
        providers = await _authenticated_call(hass, connection, "providers", {})
        if not isinstance(providers, list) or not any(
            isinstance(p, dict) and p.get("type") == "music" and p.get("available", True)
            and (not connection.provider or p.get("instance_id") == connection.provider) for p in providers
        ):
            raise MaUnavailable("The Music Assistant account cannot see the selected music provider")
    _validate_own_server(hass, connection)
    return user_id


async def ma_call(hass: HomeAssistant, command: str, args: dict | None = None, entry_id: str | None = None) -> Any:
    """Use only the configured server. Never replay a command after a failed reply."""
    connection = own_ma_connection(hass)
    if connection is None:
        connection_issue(hass, MA_SUBENTRY, "missing")
        raise MaUnavailable(SETUP_MESSAGE)
    try:
        _validate_own_server(hass, connection, entry_id)
        async with asyncio.timeout(TIMEOUT_S):
            await _check_server(hass, connection)
            if own_ma_connection(hass) != connection:
                raise MaUnavailable("The YADASH Music Assistant connection changed during the request")
            _validate_own_server(hass, connection, entry_id)
            result = await _authenticated_call(hass, connection, command, args or {})
    except MaUnavailable:
        connection_issue(hass, MA_SUBENTRY, "failed")
        raise
    except (aiohttp.ClientError, TimeoutError, ValueError, OSError):
        connection_issue(hass, MA_SUBENTRY, "failed")
        raise MaUnavailable("Music Assistant is unreachable. Check the YADASH connection in Devices & services") from None
    connection_issue(hass, MA_SUBENTRY)
    return result


def _browser_result(value, token: str | None = None):
    """Keep credentials private and include only the stream identity used by the cards."""
    if isinstance(value, dict):
        result = {key: _browser_result(item, token) for key, item in value.items()
                  if key.lower() not in PRIVATE_FIELDS and key != "streamdetails"}
        if isinstance(details := value.get("streamdetails"), dict):
            result["streamdetails"] = {key: _browser_result(details[key], token)
                                       for key in ("provider", "item_id") if key in details}
        return result
    if isinstance(value, list):
        return [_browser_result(item, token) for item in value]
    if token and isinstance(value, str) and token in value:
        return None
    return value


def _registered_queues(hass: HomeAssistant, entry_id: str, user=None, policy: str = POLICY_READ) -> set[str]:
    """Resolve queue owners through the selected server's publicly registered MA players."""
    devices = dr.async_get(hass)
    queue_ids = set()
    for entry in er.async_get(hass).entities.values():
        if (entry.platform != "music_assistant" or entry.domain != "media_player"
                or entry.config_entry_id != entry_id or entry.disabled_by
                or user is not None and not user.permissions.check_entity(entry.entity_id, policy)):
            continue
        device = devices.async_get(entry.device_id) if entry.device_id else None
        queue_ids.update(uid for provider, uid in (device.identifiers if device else ()) if provider == "music_assistant")
        queue_ids.add(entry.unique_id)
    return queue_ids


@websocket_api.websocket_command({vol.Required("type"): "yadash/ma_api", vol.Required("command"): str,
                                  vol.Optional("args"): dict, vol.Optional("entry_id"): vol.Any(str, None)})
@websocket_api.async_response
async def ws_ma_api(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    command, args = msg["command"], msg.get("args") or {}
    user = connection.user
    admin = bool(user and user.is_admin)
    why = check_request(command, args, admin)
    if why:
        connection.send_error(msg["id"], "unauthorized" if "admin" in why else "invalid_format", why); return
    visible_queues = None
    if {"username", "user", "user_id"} & args.keys():
        connection.send_error(msg["id"], "unauthorized", "Use the account selected in YADASH")
        return
    if (authorized := own_ma_connection(hass)) and not admin:
        if command.startswith("player_queues/"):
            policy = POLICY_READ if command in READ_COMMANDS else POLICY_CONTROL
            visible_queues = _registered_queues(hass, authorized.entry_id, user, policy)
            queue_id = args.get("queue_id")
            if command != "player_queues/all" and (not isinstance(queue_id, str) or queue_id not in visible_queues):
                connection.send_error(msg["id"], "unauthorized", "This Music Assistant queue is unavailable")
                return
    try:
        res = await ma_call(hass, command, args, msg.get("entry_id"))
    except MaUnavailable as x:
        connection.send_error(msg["id"], "ma_unavailable", str(x)); return
    except Exception as x:  # noqa: BLE001 - the command itself failed (wrong id, ...)
        connection.send_error(msg["id"], "failed", "Music Assistant: " + type(x).__name__); return
    if visible_queues is not None and command == "player_queues/all":
        res = [q for q in (res if isinstance(res, list) else [])
               if isinstance(q, dict) and isinstance(q.get("queue_id"), str) and q["queue_id"] in visible_queues]
    connection.send_result(msg["id"], {"content": _browser_result(res, authorized.token if authorized else None)})


DEFAULT_STREAM_PORT = 8097


def stream_port(hass: HomeAssistant) -> int:
    connection = own_ma_connection(hass)
    return connection.stream_port if connection else DEFAULT_STREAM_PORT


async def ma_stream(hass: HomeAssistant) -> dict[str, Any]:
    """The explicitly configured stream port. The account is private."""
    connection = own_ma_connection(hass)
    return {"port": connection.stream_port if connection else None, "host": None}


@websocket_api.websocket_command({vol.Required("type"): "yadash/ma_stream"})
@websocket_api.async_response
async def ws_ma_stream(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Any signed-in user: only the stream port and address, so a card can tell a Music Assistant stream on a speaker."""
    connection.send_result(msg["id"], await ma_stream(hass))


@websocket_api.websocket_command({
    vol.Required("type"): "sonos_cards/save_preferences",
    vol.Required("before"): dict,
    vol.Required("value"): dict,
})
@websocket_api.async_response
async def ws_save_preferences(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Compare and save the signed-in user's favorites preferences under one lock."""
    from homeassistant.components.frontend.storage import async_user_store

    key = "sonos_favorites"
    user_id = connection.user.id
    locks = hass.data.setdefault("sonos_cards_preference_locks", {})
    async with locks.setdefault(user_id, asyncio.Lock()):
        store = await async_user_store(hass, user_id)
        current = store.data.get(key)
        if not isinstance(current, dict):
            current = {}
        if current != msg["before"]:
            connection.send_result(msg["id"], {"saved": False, "value": current})
            return
        await store.async_set_item(key, msg["value"])
    connection.send_result(msg["id"], {"saved": True})


def async_setup_ma_api(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_ma_api)
    websocket_api.async_register_command(hass, ws_ma_stream)
    websocket_api.async_register_command(hass, ws_save_preferences)
