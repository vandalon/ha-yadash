"""Keep the music going: add songs similar to the playing one to the Sonos's own queue (like Music Assistant's "don't stop the music").

Switch: YADASH option media.keep_playing (Home > Media players, default off). Service yadash.sonos_top_up {entity_id: <Sonos player>, seed?,
count?} -> {"added": n}. Without a seed it only adds when the Sonos plays natively (Apple Music on the Sonos itself) and its queue is nearly
done; with a seed (a single song just started from the favourites card) it adds right away. A listener in the integration calls it when the
song of a natively playing Sonos changes. Nothing to set up: Music Assistant is reached through Home Assistant's own integration.
"""
from __future__ import annotations

import asyncio
import logging
import re
from typing import Any

from homeassistant.const import EVENT_STATE_CHANGED
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er

import voluptuous as vol
from homeassistant.components import websocket_api

from .ma_api import ma_call, ma_stream, stream_port
from .takeover import APPLE_URL, is_native

_LOGGER = logging.getLogger(__name__)
LOCKS = "sonos_cards_topup_locks"


def keep_playing_on(hass: HomeAssistant) -> bool:
    """The YADASH switch (stored in its options; not an entity). Off when YADASH is not installed."""
    return any(bool(((e.options or {}).get("media") or {}).get("keep_playing")) for e in hass.config_entries.async_entries("yadash") if not e.disabled_by)


def song_id(attrs: dict) -> str:
    m = re.search(r"song%(?:25)?3a(\d+)", str(attrs.get("media_content_id") or ""), re.I)
    return m.group(1) if m else ""


def songs_left(attrs: dict) -> int:
    try: return int(attrs.get("queue_size") or 0) - int(attrs.get("queue_position") or 0)
    except (TypeError, ValueError): return 0


def similar_ids(tracks: Any, have: str, seed: str, n: int) -> list[str]:
    """Apple Music ids of similar tracks, in order, without the seed, duplicates or songs already in the queue (`have` = their ids joined)."""
    queued = set(re.findall(r"song%(?:25)?3a(\d+)", have, re.I))
    out: list[str] = []
    for t in tracks if isinstance(tracks, list) else []:
        ids = [str(m.get("item_id")) for m in (t.get("provider_mappings") or []) if m.get("provider_domain") == "apple_music" and re.fullmatch(r"\d+", str(m.get("item_id") or ""))] if isinstance(t, dict) else []
        if ids and ids[0] not in queued and ids[0] != seed and ids[0] not in out and len(out) < n: out.append(ids[0])
    return out


def _playback(hass: HomeAssistant, sonos: str):
    st = hass.states.get(sonos)
    if st is None:
        return None
    members = tuple(st.attributes.get("group_members") or [sonos])
    coord = members[0]
    cs = hass.states.get(coord)
    if cs is None:
        return None
    a = cs.attributes
    key = (members, tuple(a.get("group_members") or [coord]), cs.state,
           a.get("media_content_id"), a.get("media_title"), a.get("queue_position"))
    return coord, cs, key


async def async_top_up(hass: HomeAssistant, sonos: str, seed: str = "", count: int = 10) -> int:
    """Add similar songs while the playback and Sonos group still match the request."""
    playback = _playback(hass, sonos)
    if not playback or not keep_playing_on(hass):
        return 0
    coord, cs, key = playback

    def current():
        now = _playback(hass, sonos)
        return bool(now and now[2] == key and keep_playing_on(hass)
                    and (seed or coord not in hass.data.get("sonos_cards_filling", ())))

    lock = hass.data.setdefault(LOCKS, {}).setdefault(coord, asyncio.Lock())
    async with lock:
        if not current():
            return 0
        a = cs.attributes
        sid = seed or song_id(a)
        if not seed:
            await ma_stream(hass)
        if not current() or not sid or not (seed or (is_native(cs.state, a, stream_port(hass)) and songs_left(a) < 2)):
            return 0
        n = max(1, min(int(count or 10), 25))
        try:
            q = await hass.services.async_call("sonos", "get_queue", {"entity_id": coord}, blocking=True, return_response=True)
            if not current():
                return 0
            have = " ".join(str(i.get("media_content_id") or "") for i in ((q or {}).get(coord) or []))
            tracks = await ma_call(hass, "music/tracks/similar_tracks", {"item_id": sid, "provider_instance_id_or_domain": "apple_music", "limit": n * 2})
        except Exception as x:  # noqa: BLE001
            _LOGGER.debug("top-up: lookup failed: %s", type(x).__name__)
            return 0
        added = 0
        for i in similar_ids(tracks, have, sid, n):
            if not current():
                break
            try:
                await hass.services.async_call("media_player", "play_media", {"entity_id": coord, "media_content_id": APPLE_URL.format(i), "media_content_type": "music", "enqueue": "add"}, blocking=True)
                added += 1
            except Exception as x:  # noqa: BLE001
                _LOGGER.debug("top-up: add failed: %s", type(x).__name__)
        return added


def async_setup_listener(hass: HomeAssistant) -> None:
    """When the song of a natively playing Sonos changes (the first speaker of its group), top up if the switch is on."""
    @callback
    def _filter(d: dict) -> bool:   # HA requires a @callback filter (it runs in the event loop)
        o, n = d.get("old_state"), d.get("new_state")
        return bool(o and n and str(d.get("entity_id", "")).startswith("media_player.") and o.attributes.get("media_title") != n.attributes.get("media_title"))

    @callback
    def _on_change(ev: Event) -> None:
        eid = ev.data["entity_id"]; n = ev.data["new_state"]
        if not keep_playing_on(hass): return
        ent = er.async_get(hass).async_get(eid)
        if not ent or ent.platform != "sonos": return
        if (n.attributes.get("group_members") or [eid])[0] != eid: return
        if not is_native(n.state, n.attributes, stream_port(hass)) or songs_left(n.attributes) >= 2: return
        hass.async_create_task(async_top_up(hass, eid))
    hass.bus.async_listen(EVENT_STATE_CHANGED, _on_change, event_filter=_filter)


@websocket_api.websocket_command({vol.Required("type"): "sonos_cards/keep_playing", vol.Optional("enabled"): bool, vol.Optional("entity_id"): str})
@websocket_api.async_response
async def ws_keep_playing(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The YADASH switch "Keep the music going" for the card: {} -> {available, enabled}; {enabled: bool} sets it (admins only).
    entity_id: also `works` = the switch does something for that Sonos now (it plays Apple Music on its own); the card hides the button otherwise."""
    entries = [e for e in hass.config_entries.async_entries("yadash") if not e.disabled_by]
    if not entries:
        connection.send_result(msg["id"], {"available": False, "enabled": False}); return
    if "enabled" in msg:
        if not connection.user.is_admin:
            connection.send_error(msg["id"], "unauthorized", "Only an administrator can change this"); return
        for e in entries:
            o = dict(e.options); m = dict(o.get("media") or {}); m["keep_playing"] = bool(msg["enabled"]); o["media"] = m
            hass.config_entries.async_update_entry(e, options=o)
    res = {"available": True, "enabled": keep_playing_on(hass)}
    if msg.get("entity_id"):
        st = hass.states.get(msg["entity_id"]); cs = st and hass.states.get((st.attributes.get("group_members") or [msg["entity_id"]])[0]) or st
        if cs is not None: await ma_stream(hass)   # the real stream port, read once
        res["works"] = bool(cs is not None and song_id(cs.attributes) and is_native(cs.state, cs.attributes, stream_port(hass)))
    connection.send_result(msg["id"], res)
