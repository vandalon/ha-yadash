"""When the other speakers leave: what happens when the last non-Sonos speaker leaves a Music Assistant group that keeps playing.

One value per Music Assistant player, stored on this server (not in a card), so it works with no screen open:
  ask (the default): the card asks "Play on Sonos again?" on the screen someone looks at;
  auto: this server moves the music to the Sonos itself (yadash.sonos_takeover), 3 s after the change;
  off: nothing.
The card editor and the player dialog of YADASH edit mode read and set it with the websocket command sonos_cards/auto_native
({entity_id} -> {available, mode, admin}; {entity_id, mode} sets it, administrators only). mode None = never set: the card then
copies its old card option auto_native here once.
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.const import EVENT_STATE_CHANGED
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.storage import Store

from .takeover import async_takeover, sonos_twins

_LOGGER = logging.getLogger(__name__)
STORE_KEY = "sonos_cards.auto_native"
DATA = "sonos_cards_auto_native"
MODES = ("ask", "auto", "off")
GRACE = 15.0    # s after start: the speaker data and the groups are not complete yet, so a "left" speaker is not real
SETTLE = 3.0    # s: the group must still be Sonos-only then (not a group that is rebuilt)
GONE = ("unavailable", "unknown", "off")
RADIO = re.compile(r"^library://radio|/radio/")


def left_speakers(old_non: list[str], new_members: list[str], new_non: list[str]) -> list[str]:
    """The non-Sonos speakers that left, when the group went from 'with non-Sonos speakers' to 'Sonos only'; [] = no such change."""
    if not old_non or new_non or not new_members: return []
    return [m for m in old_non if m not in new_members]


def only_dropped(left: list[str], state_of) -> bool:
    """True when every speaker that left is asleep / unavailable: it dropped out, nobody took it out of the group."""
    return bool(left) and all((state_of(m) or "unavailable") in GONE for m in left)


async def async_setup_auto_native(hass: HomeAssistant) -> None:
    store = Store(hass, 1, STORE_KEY)
    saved = await store.async_load() or {}
    d: dict[str, Any] = {"store": store, "modes": {k: v for k, v in (saved.get("modes") or {}).items() if v in MODES}, "t0": time.monotonic(), "tasks": {}}
    hass.data[DATA] = d
    websocket_api.async_register_command(hass, ws_auto_native)

    def non_sonos(members: list[str]) -> list[str]:
        return [m for m, t in zip(members, sonos_twins(hass, members)) if t is None] if members else []

    async def settle(eid: str) -> None:   # still Sonos-only and playing music from Music Assistant 3 s later: move
        await asyncio.sleep(SETTLE)
        # A newer group transition invalidates only the waiting task, never an active transfer.
        if d["tasks"].get(eid) is not asyncio.current_task(): return
        d["tasks"].pop(eid)
        st = hass.states.get(eid)
        if st is None or d["modes"].get(eid) != "auto" or st.state not in ("playing", "paused"): return
        a = st.attributes; members = list(a.get("group_members") or [eid])
        if (a.get("mass_player_type") or "player") != "player" or RADIO.search(str(a.get("media_content_id") or "")) or non_sonos(members): return
        try:
            moved = await async_takeover(hass, eid)
            _LOGGER.debug("auto native: %s moved %s songs to the Sonos", eid, moved)
        except Exception:  # noqa: BLE001 - a failed move must not stop the listener
            _LOGGER.exception("auto native: moving %s to the Sonos failed", eid)

    @callback
    def _filter(ev: dict) -> bool:   # HA requires a @callback filter: only a change of the group of a media player
        o, n = ev.get("old_state"), ev.get("new_state")
        return bool(o and n and str(ev.get("entity_id", "")).startswith("media_player.") and o.attributes.get("group_members") != n.attributes.get("group_members"))

    @callback
    def _on_change(ev: Event) -> None:
        eid = ev.data["entity_id"]
        d["tasks"].pop(eid, None)
        if d["modes"].get(eid) != "auto" or time.monotonic() - d["t0"] < GRACE: return
        ent = er.async_get(hass).async_get(eid)
        if not ent or ent.platform != "music_assistant": return
        old_m = list(ev.data["old_state"].attributes.get("group_members") or []); new_m = list(ev.data["new_state"].attributes.get("group_members") or [])
        left = left_speakers(non_sonos(old_m), new_m, non_sonos(new_m))
        if not left or only_dropped(left, lambda m: getattr(hass.states.get(m), "state", None)): return
        d["tasks"][eid] = hass.async_create_task(settle(eid))
    hass.bus.async_listen(EVENT_STATE_CHANGED, _on_change, event_filter=_filter)


@websocket_api.websocket_command({vol.Required("type"): "sonos_cards/auto_native", vol.Required("entity_id"): str, vol.Optional("mode"): vol.In(MODES)})
@websocket_api.async_response
async def ws_auto_native(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    d = hass.data.get(DATA)
    if d is None:
        connection.send_result(msg["id"], {"available": False, "mode": None, "admin": False}); return
    eid = msg["entity_id"]
    if "mode" in msg:
        if not connection.user.is_admin:
            connection.send_error(msg["id"], "unauthorized", "Only an administrator can change this"); return
        d["modes"][eid] = msg["mode"]
        await d["store"].async_save({"modes": d["modes"]})
    connection.send_result(msg["id"], {"available": True, "mode": d["modes"].get(eid), "admin": bool(connection.user.is_admin)})
