"""Transfer the current verified Sonos queue back to its Music Assistant player."""
from __future__ import annotations

import asyncio
import logging
import math
import time

from homeassistant.auth.permissions.const import POLICY_CONTROL
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from .connections import SONOS_SUBENTRY, TRANSFER_LOCK, connection_issue
from .ma_api import ma_call, own_ma_connection, stream_port
from .takeover import _native_track, _sonos_speaker, _track_on_sonos, is_native, position, queue_id

_LOGGER = logging.getLogger(__name__)
CONFIRM_TIMEOUT = 6
POLL_S = 0.25


async def async_handback(hass, sonos: str, ma: str, *, context=None) -> int:
    lock = hass.data.setdefault(TRANSFER_LOCK, asyncio.Lock())
    if lock.locked():
        return 0
    async with lock:
        return await _handback(hass, sonos, ma, context)


def _track(uri):
    return _track_on_sonos({"media_content_id": uri})


def _snapshot(speaker):
    speaker.require_native_queue()
    playing = speaker.get_current_track_info()
    queue = speaker.get_queue(max_items=0)
    uris = [item.get_uri() for item in queue]
    current = int(playing["playlist_position"]) - 1
    if not 0 <= current < len(uris) or _track(playing["uri"]) != _track(uris[current]):
        raise HomeAssistantError("Sonos did not confirm the currently playing queue item")
    return queue.update_id, current, uris


async def _handback(hass, sonos, ma, context):
    registry = er.async_get(hass)
    target, native = registry.async_get(ma), registry.async_get(sonos)
    connection = own_ma_connection(hass)
    if connection is None:
        # Raise the same setup action as the cards and report it in Repairs.
        await ma_call(hass, "providers")
        return 0
    if (not target or target.platform != "music_assistant" or target.disabled_by
            or target.config_entry_id != connection.entry_id or not native
            or native.platform != "sonos" or native.disabled_by or native.unique_id != target.unique_id):
        raise HomeAssistantError("The selected Music Assistant player does not match the authorized Sonos speaker")
    source, destination = hass.states.get(sonos), hass.states.get(ma)
    if not source or not destination or not is_native(source.state, source.attributes, stream_port(hass)):
        return 0
    if context and context.user_id:
        user = await hass.auth.async_get_user(context.user_id)
        players = set(source.attributes.get("group_members") or (sonos,))
        players.update(destination.attributes.get("group_members") or (ma,))
        players.update((sonos, ma))
        if user is None or any(not user.permissions.check_entity(entity, POLICY_CONTROL) for entity in players):
            raise HomeAssistantError("You do not have permission to control every player in the transfer")
    if destination.state not in ("idle", "off", "paused"):
        raise HomeAssistantError("Music Assistant is already playing on the destination queue")
    qid = queue_id(hass, ma, destination.attributes) or target.unique_id
    if qid != target.unique_id:
        raise HomeAssistantError("The Music Assistant player is using a different queue")
    speaker = _sonos_speaker(hass, sonos)
    try:
        snapshot = await hass.async_add_executor_job(_snapshot, speaker)
    except HomeAssistantError:
        raise
    except Exception:
        connection_issue(hass, SONOS_SUBENTRY, "failed")
        raise HomeAssistantError("Sonos could not verify the native queue") from None
    connection_issue(hass, SONOS_SUBENTRY)

    _, index, uris = snapshot
    tracks = [_track(uri) for uri in uris[index:]]
    if not tracks or any(track is None for track in tracks):
        raise HomeAssistantError("The Sonos queue contains items Music Assistant cannot transfer")
    if _track(source.attributes.get("media_content_id")) != tracks[0]:
        raise HomeAssistantError("The Sonos playback changed while reading its queue")

    async def call(command, args=None):
        if own_ma_connection(hass) != connection:
            raise HomeAssistantError("The YADASH Music Assistant connection changed during the transfer")
        return await ma_call(hass, command, args, connection.entry_id)

    providers = await call("providers")
    active = {p["domain"] for p in providers if isinstance(p, dict) and p.get("domain") and p.get("available", True)}
    if any(provider not in active for provider, _ in tracks):
        raise HomeAssistantError("The authorized Music Assistant account cannot play every provider in the Sonos queue")
    queue = await call("player_queues/get", {"queue_id": qid})
    if not isinstance(queue, dict) or queue.get("queue_id") != qid or queue.get("state") not in ("idle", "paused"):
        raise HomeAssistantError("Music Assistant did not confirm an idle or paused destination queue")
    if queue.get("shuffle_enabled") is True:
        raise HomeAssistantError("Turn off shuffle on the Music Assistant destination to keep the Sonos queue in order")

    media = [f"{provider}://track/{item_id}" for provider, item_id in tracks]
    # Resolve exact identifiers before interrupting playback or replacing either queue.
    for uri in dict.fromkeys(media):
        item = await call("music/item_by_uri", {"uri": uri})
        if not isinstance(item, dict) or not item.get("available", True) or (
            item.get("uri") != uri and not any(
                f"{entry.get('provider_domain')}://track/{entry.get('item_id')}" == uri and entry.get("available", True)
                for entry in item.get("provider_mappings", ()) if isinstance(entry, dict)
            )
        ):
            raise HomeAssistantError("Music Assistant could not verify every Sonos track by its provider ID")

    def playback_key(state):
        if state is None:
            return None
        a = state.attributes
        return state.state, a.get("media_content_id"), a.get("queue_position"), a.get("active_queue"), a.get("group_members")

    if (await hass.async_add_executor_job(_snapshot, speaker) != snapshot
            or playback_key(hass.states.get(sonos)) != playback_key(source)
            or playback_key(hass.states.get(ma)) != playback_key(destination)):
        raise HomeAssistantError("Playback changed before the transfer")
    latest = await call("player_queues/get", {"queue_id": qid})
    keys = ("state", "current_index", "items", "current_item", "next_item", "shuffle_enabled")
    if (not isinstance(latest, dict) or any(latest.get(k) != queue.get(k) for k in keys)
            or playback_key(hass.states.get(sonos)) != playback_key(source)
            or playback_key(hass.states.get(ma)) != playback_key(destination)):
        raise HomeAssistantError("A queue changed before the transfer")

    attrs = source.attributes
    updated = attrs.get("media_position_updated_at")
    spot = position({"elapsed_time": attrs.get("media_position"), "elapsed_time_last_updated": (
        updated.timestamp() if hasattr(updated, "timestamp") else None
    )}, time.time(), source.state == "playing")
    duration = attrs.get("media_duration")
    if not math.isfinite(spot) or isinstance(duration, (int, float)) and spot >= duration - 2:
        raise HomeAssistantError("The current Sonos track is about to end")
    spot = round(spot)
    args = {"queue_id": qid}
    paused = muted = replacing = False

    async def expected_queue(expected_ids=None, *, state=None, elapsed=None):
        deadline = time.monotonic() + CONFIRM_TIMEOUT
        while True:
            result = await call("player_queues/get", args)
            if (isinstance(result, dict) and result.get("queue_id") == qid and result.get("items") == len(tracks)
                    and result.get("current_index") == 0 and isinstance(current := result.get("current_item"), dict)
                    and _native_track(current, tracks[0][0]) == tracks[0]):
                entries = []
                while len(entries) < len(tracks):
                    page = await call("player_queues/items", args | {"offset": len(entries),
                                                                   "limit": min(100, len(tracks) - len(entries))})
                    if not isinstance(page, list) or not page or len(page) > len(tracks) - len(entries):
                        break
                    entries.extend(page)
                if (len(entries) == len(tracks) and all(isinstance(item, dict) for item in entries)
                        and [_native_track(item, track[0]) for item, track in zip(entries, tracks)] == tracks):
                    ids = [item.get("queue_item_id") for item in entries]
                    if (ids[0] and current.get("queue_item_id") == ids[0]
                            and (expected_ids is None or ids == expected_ids)):
                        if (state is None or result.get("state") == state) and (
                            elapsed is None or isinstance(result.get("elapsed_time"), (int, float))
                            and abs(position(result, time.time(), state == "playing") - elapsed) <= 3
                        ):
                            return ids
            if time.monotonic() >= deadline:
                raise HomeAssistantError("Music Assistant did not confirm the intended tracks, playback state and position")
            await asyncio.sleep(POLL_S)

    async def service(action, entity, **data):
        async with asyncio.timeout(15):
            await hass.services.async_call("media_player", action, {"entity_id": entity, **data},
                                           blocking=True, context=context)

    try:
        if source.state == "playing":
            await service("media_pause", sonos)
            paused = True
        if attrs.get("is_volume_muted") is False:
            await service("volume_mute", sonos, is_volume_muted=True)
            muted = True
        replacing = True
        await call("player_queues/play_media", args | {"media": media, "option": "replace"})
        ids = await expected_queue()
        await call("player_queues/pause", args)
        await expected_queue(ids, state="paused")
        if spot:
            await call("player_queues/seek", args | {"position": spot})
            await expected_queue(ids, state="paused", elapsed=spot)
        if source.state == "playing":
            await call("player_queues/play", args)
            await expected_queue(ids, state="playing", elapsed=spot)
        elif not spot:
            await expected_queue(ids, state="paused", elapsed=0)
    except Exception as error:
        if replacing:
            message = str(error) if isinstance(error, HomeAssistantError) else "Music Assistant could not confirm the transfer"
            raise HomeAssistantError(f"{message}. Music Assistant may have replaced its queue. Check both players before retrying.") from None
        current = hass.states.get(sonos)
        if (paused and current and current.state == "paused"
                and playback_key(current)[1:] == playback_key(source)[1:]):
            try:
                await service("media_play", sonos)
            except Exception:
                _LOGGER.warning("Could not resume unchanged Sonos playback after handback stopped")
        raise
    finally:
        if muted:
            try:
                await service("volume_mute", sonos, is_volume_muted=False)
            except Exception:
                _LOGGER.warning("Could not restore Sonos mute state after handback")
    return len(media)
