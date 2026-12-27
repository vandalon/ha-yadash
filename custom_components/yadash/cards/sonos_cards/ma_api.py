"""Music Assistant server API for the cards (Up next, skip prefetch, Recent / Top picks, providers), with nothing to set up.

Websocket command sonos_cards/ma_api {command, args, entry_id?} -> {"content": result}. It uses the connection Home Assistant's own
Music Assistant integration already has to the server (signed in, so no address or token is needed). Fallbacks, in this order: the server
address stored in that integration's config entry (HTTP /api, its token when it stores one), then a rest_command.ma_api service when one
exists (older setups). Tokens are never logged or returned.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from typing import Any

import aiohttp

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.aiohttp_client import async_get_clientsession

_LOGGER = logging.getLogger(__name__)
TIMEOUT_S = 20
KEY = "sonos_cards_ma_call"   # hass.data: the call below, for other integrations (YADASH asks the providers with it)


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
MAX_ARGS_BYTES = 20000
_CMD_RE = re.compile(r"^[a-z_]+(/[a-z_]+){0,3}$")


def check_request(command: str, args: dict | None, is_admin: bool) -> str | None:
    """None when the request may go ahead, else a plain reason. Pure, so it is easy to test."""
    if not isinstance(command, str) or not _CMD_RE.match(command): return "Not a valid command"
    if len(json.dumps(args or {}, default=str)) > MAX_ARGS_BYTES: return "Arguments are too large"
    if command not in USER_COMMANDS and not is_admin: return "This command needs an administrator"
    return None


def _may_retry(command: str, x: Exception) -> bool:
    """After a failed try, may the same command go out again another way? Only when it surely was not run: no connection, or a read."""
    # A reset or lost reply can come after the queue was already changed.
    if isinstance(x, (aiohttp.ClientConnectorError, ConnectionRefusedError)): return True
    if any(c.__name__ in ("ConnectionFailed", "NotConnected", "CannotConnect") for c in type(x).__mro__): return True
    return command in READ_COMMANDS   # a read can safely run twice (a timeout included)


class MaUnavailable(HomeAssistantError):
    """Music Assistant cannot be reached; the message is plain English for the card."""


def _entries(hass: HomeAssistant, entry_id: str | None):
    es = [e for e in hass.config_entries.async_entries("music_assistant") if not e.disabled_by]
    if entry_id: es = [e for e in es if e.entry_id == entry_id]
    return es


async def ma_call(hass: HomeAssistant, command: str, args: dict | None = None, entry_id: str | None = None) -> Any:
    """One Music Assistant API command; raises MaUnavailable with a plain message when it cannot be done."""
    args = args or {}
    err = None
    entries = _entries(hass, entry_id)
    for e in entries:
        mass = getattr(getattr(e, "runtime_data", None), "mass", None)   # the integration's signed-in client
        if mass is not None and hasattr(mass, "send_command"):
            try:
                async with asyncio.timeout(TIMEOUT_S):
                    return await mass.send_command(command, **args)
            except Exception as x:  # noqa: BLE001
                err = x; _LOGGER.debug("Music Assistant command %s via the integration failed: %s", command, type(x).__name__)
                if not _may_retry(command, x): raise   # the server may have run it (timeout, command error): never send it again
        url = str((e.data or {}).get("url") or "").rstrip("/")
        if url:
            tok = (e.data or {}).get("token") or (e.data or {}).get("access_token")
            try:
                async with asyncio.timeout(TIMEOUT_S):
                    async with async_get_clientsession(hass).post(url + "/api", json={"command": command, "args": args},
                                                                  headers={"Authorization": "Bearer " + tok} if tok else None) as r:   # released on every path
                        if r.status < 400: return await r.json(content_type=None)
                        err = MaUnavailable("Music Assistant refused the request (HTTP %d)" % r.status)
                        if r.status >= 500 and command not in READ_COMMANDS: raise err   # may have run
            except MaUnavailable: raise
            except Exception as x:  # noqa: BLE001
                err = x; _LOGGER.debug("Music Assistant command %s over HTTP failed: %s", command, type(x).__name__)
                if not _may_retry(command, x): raise
    if not entry_id and hass.services.has_service("rest_command", "ma_api"):
        r = await hass.services.async_call("rest_command", "ma_api", {"command": command, "args": args}, blocking=True, return_response=True)
        return (r or {}).get("content")
    if not entries:
        raise MaUnavailable("The selected Music Assistant server is unavailable" if entry_id else "Music Assistant is not set up in Home Assistant")
    raise MaUnavailable("Music Assistant could not be reached" + (": " + str(err) if isinstance(err, MaUnavailable) else ""))


@websocket_api.websocket_command({vol.Required("type"): "sonos_cards/ma_api", vol.Required("command"): str,
                                  vol.Optional("args"): dict, vol.Optional("entry_id"): vol.Any(str, None)})
@websocket_api.async_response
async def ws_ma_api(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    why = check_request(msg["command"], msg.get("args"), bool(connection.user and connection.user.is_admin))
    if why:
        connection.send_error(msg["id"], "unauthorized" if "admin" in why else "invalid_format", why); return
    try:
        res = await ma_call(hass, msg["command"], msg.get("args"), msg.get("entry_id"))
    except MaUnavailable as x:
        connection.send_error(msg["id"], "ma_unavailable", str(x)); return
    except Exception as x:  # noqa: BLE001 - the command itself failed (wrong id, ...)
        connection.send_error(msg["id"], "failed", "Music Assistant: " + type(x).__name__); return
    connection.send_result(msg["id"], {"content": res})


STREAM_KEY = "sonos_cards_ma_stream"   # hass.data: {"port", "host"} of the Music Assistant stream server, once known
DEFAULT_STREAM_PORT = 8097   # Music Assistant's default, used until the real port is read or when it cannot be read
RETRY_S = 600   # after a failed read, ask again only after this long


def stream_port(hass: HomeAssistant) -> int:
    """The stream port read before (ma_stream), else Music Assistant's default."""
    return (hass.data.get(STREAM_KEY) or {}).get("port") or DEFAULT_STREAM_PORT


async def ma_stream(hass: HomeAssistant) -> dict[str, Any]:
    """Port and address of the Music Assistant stream server (core settings of "streams"). Empty values when they cannot be read."""
    cached = hass.data.get(STREAM_KEY)
    retry = hass.data.get(STREAM_KEY + "_retry")
    if cached and retry is None: return cached
    if retry is not None and time.monotonic() < retry: return cached or {"port": None, "host": None}
    out: dict[str, Any] = {"port": None, "host": None}
    complete = False
    try:
        port = await ma_call(hass, "config/core/get_value", {"domain": "streams", "key": "bind_port"})
        if isinstance(port, int) or (isinstance(port, str) and port.isdigit()): out["port"] = int(port)
        host = await ma_call(hass, "config/core/get_value", {"domain": "streams", "key": "publish_ip"})
        complete = bool(out["port"])
        if isinstance(host, str) and host and host != "auto": out["host"] = host   # "auto": Music Assistant picks it, not an address
    except Exception as x:  # noqa: BLE001 - not set up, not reachable or not allowed: the cards use their fallback
        _LOGGER.debug("Music Assistant stream settings not read: %s", type(x).__name__)
    if out["port"]: hass.data[STREAM_KEY] = out
    if complete: hass.data.pop(STREAM_KEY + "_retry", None)
    else: hass.data[STREAM_KEY + "_retry"] = time.monotonic() + RETRY_S
    return hass.data.get(STREAM_KEY) or out


@websocket_api.websocket_command({vol.Required("type"): "sonos_cards/ma_stream"})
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
    if hass.data.get(KEY): return
    hass.data[KEY] = ma_call
    websocket_api.async_register_command(hass, ws_ma_api)
    websocket_api.async_register_command(hass, ws_ma_stream)
    websocket_api.async_register_command(hass, ws_save_preferences)
