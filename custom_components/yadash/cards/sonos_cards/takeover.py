"""Play on Sonos: move what Music Assistant plays on Sonos speakers to the Sonos itself.

Service yadash.sonos_takeover {entity_id: <Music Assistant player>} -> {"moved": n}.
Move the current song, position and remaining queue to Sonos using native Apple Music or Spotify share links.
The current song needs a playable version. Later songs without a compatible version are skipped.
"""
from __future__ import annotations

import asyncio
import logging
import math
import re
import time
from typing import Any
from urllib.parse import unquote

from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er

from .ma_api import DEFAULT_STREAM_PORT, ma_call, ma_stream, stream_port

_LOGGER = logging.getLogger(__name__)
APPLE_URL = "https://music.apple.com/us/song/x/{}"
_TRACK_LINKS = {"apple_music": APPLE_URL, "spotify": "https://open.spotify.com/track/{}"}
_TRACK_IDS = {"apple_music": re.compile(r"\d+"), "spotify": re.compile(r"[A-Za-z0-9]{22}")}
MUTE_ON_MOVE = True   # muted while the Sonos starts the song at 0:00 and seeks; unmuted at the spot, 2 s after the seek at most
POLL_S = 0.25   # state polling while a speaker settles (tests make it tiny)
NATIVE_SETTLE_S = 2
_LOCK_KEY = "sonos_cards_takeover_lock"
_NOT_NATIVE = ("x-sonos-htastream:", "x-sonos-vli:")


def is_native(state: str | None, attrs: dict, port: int = DEFAULT_STREAM_PORT) -> bool:
    """The Sonos plays on its own, without a Music Assistant stream, TV input or AirPlay sync."""
    cid = str(attrs.get("media_content_id") or "")
    return (state in ("playing", "paused") and cid != "" and attrs.get("media_playlist") != "Music Assistant"
            and not re.match(r"https?://[^/]+:%d/" % port, cid) and not cid.startswith(_NOT_NATIVE))


def song_id(attrs: dict) -> str:
    m = re.search(r"song%(?:25)?3a(\d+)", str(attrs.get("media_content_id") or ""), re.I)
    return m.group(1) if m else ""


def _track_on_sonos(attrs: dict) -> tuple[str, str] | None:
    if apple := song_id(attrs):
        return "apple_music", apple
    cid = str(attrs.get("media_content_id") or "")
    # SoCo escapes the colons in Spotify's track URI. Sonos can escape them a second time.
    spotify = re.search(r"(?:^|:)spotify:track:([A-Za-z0-9]{22})(?=$|[?&#])", unquote(unquote(cid)), re.I)
    if spotify:
        return "spotify", spotify.group(1)
    return None


def _domain(provider: Any) -> str:
    return str(provider or "").partition("--")[0]


def _native_candidates(media: Any) -> list[tuple[str, str]]:
    if not isinstance(media, dict) or media.get("media_type") not in (None, "track"):
        return []
    provider = _domain(media.get("provider") or media.get("provider_domain"))
    candidates = []
    mapped = set()
    for mapping in media.get("provider_mappings") or []:
        domain = _domain(mapping.get("provider_domain") or mapping.get("provider_instance"))
        mapped.add(domain)
        item_id = str(mapping.get("item_id") or "")
        if mapping.get("available", True) and domain in _TRACK_IDS and _TRACK_IDS[domain].fullmatch(item_id):
            candidates.append((domain, item_id))
    direct = str(media.get("item_id") or "")
    if provider not in mapped and provider in _TRACK_IDS and media.get("available", True) and _TRACK_IDS[provider].fullmatch(direct):
        candidates.append((provider, direct))
    return candidates


def _native_track(item: dict, preferred: str) -> tuple[str, str] | None:
    media = item.get("media_item")
    candidates = _native_candidates(media)
    if not candidates:
        return None
    provider = _domain(media.get("provider") or media.get("provider_domain"))
    details = item.get("streamdetails") or {}
    source = _domain(details.get("provider")) or provider
    active = (source, str(details.get("item_id") or ""))
    if active in candidates:
        return active
    if source in _TRACK_IDS:
        return next((c for c in candidates if c[0] == source), None)
    return next((c for c in candidates if c[0] == preferred), candidates[0])


def _native_tracks(items: Any) -> list[tuple[str, str]]:
    """Choose compatible queue tracks in order, preserving the reported streaming service when available."""
    out: list[tuple[str, str]] = []
    preferred = "apple_music"
    for n, it in enumerate(items if isinstance(items, list) else []):
        track = _native_track(it, preferred) if isinstance(it, dict) else None
        if track:
            out.append(track)
            if n == 0:
                preferred = track[0]
        elif n == 0:
            return []
    return out


def position(queue: Any, now: float, was_playing: bool) -> float:
    """Seconds into the current song, counted up to `now` while Music Assistant was playing."""
    c = queue if isinstance(queue, dict) else {}
    try: el = float(c.get("elapsed_time") or 0)
    except (TypeError, ValueError): el = 0.0
    try: upd = float(c.get("elapsed_time_last_updated") or now)
    except (TypeError, ValueError): upd = now
    if not math.isfinite(el) or el < 0: return 0.0
    # MA and HA can have slightly different clocks. Never seek backwards on a future timestamp.
    return el + (now - upd if was_playing and 0 < upd < now else 0.0)


def _plain_id(x: str) -> str:
    return re.sub(r"^(ma_|media_player\.)+", "", x.lower())


def sonos_twins(hass: HomeAssistant, ma_ids: list[str]) -> list[str | None]:
    """The Sonos-integration media player behind each Music Assistant player (None when it is not a Sonos).
    First by the speaker id both integrations share (RINCON_...), then by the entity name (media_player.ma_x -> media_player.x)."""
    reg = er.async_get(hass); devs = dr.async_get(hass)
    sonos = {e.entity_id: e for e in reg.entities.values() if e.platform == "sonos" and e.domain == "media_player" and not e.disabled_by}
    by_uid = {str(e.unique_id): eid for eid, e in sonos.items()}
    out: list[str | None] = []
    for m in ma_ids:
        t = None
        me = reg.async_get(m); dev = devs.async_get(me.device_id) if me and me.device_id else None
        for dom, ident in (dev.identifiers if dev else ()):
            if dom == "music_assistant" and str(ident) in by_uid: t = by_uid[str(ident)]; break
        if t is None and me and me.unique_id:
            t = next((by_uid[u] for u in by_uid if u in str(me.unique_id)), None)
        if t is None:
            t = next((eid for eid in sonos if eid == "media_player." + _plain_id(m)), None)
        out.append(t)
    return out


def queue_id(hass: HomeAssistant, ma: str, attrs: dict) -> str:
    q = attrs.get("active_queue")
    if q: return str(q)
    reg = er.async_get(hass); me = reg.async_get(ma)
    dev = dr.async_get(hass).async_get(me.device_id) if me and me.device_id else None
    return next((str(i) for d, i in (dev.identifiers if dev else ()) if d == "music_assistant"), "")


async def _wait(hass: HomeAssistant, pred, timeout: float) -> bool:
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if pred(): return True
        await asyncio.sleep(POLL_S)
    return pred()


async def _svc(hass: HomeAssistant, domain: str, service: str, data: dict) -> None:
    async with asyncio.timeout(15):
        await hass.services.async_call(domain, service, data, blocking=True)


async def _sonos_queue(hass: HomeAssistant, entity: str) -> list[dict]:
    # queue_size comes from transport events and can describe the active MA stream.
    response = await hass.services.async_call(
        "sonos", "get_queue", {"entity_id": entity}, blocking=True, return_response=True,
    )
    queue = response.get(entity) if isinstance(response, dict) else None
    if not isinstance(queue, list) or not all(isinstance(item, dict) for item in queue):
        raise RuntimeError("Sonos did not return its queue")
    return queue


def _sonos_speaker(hass: HomeAssistant, entity: str):
    """Get the Sonos integration's registered speaker, when available."""
    registry = er.async_get(hass).async_get(entity)
    if registry is None or registry.platform != "sonos" or not registry.config_entry_id:
        return None
    entry = hass.config_entries.async_get_entry(registry.config_entry_id)
    data = getattr(entry, "runtime_data", None)
    speakers = getattr(data, "unique_id_speaker_mappings", {})
    return speakers.get(registry.unique_id)


def _require_sonos_coordinator(speaker) -> None:
    if not speaker.available or (speaker.coordinator or speaker) is not speaker:
        raise RuntimeError("The Sonos coordinator changed during the transfer")


def _positioned_sonos_add(speaker, link: str, position: int) -> int:
    _require_sonos_coordinator(speaker)
    return speaker.share_link.add_share_link_to_queue(link, position=position, timeout=10)


def _remove_sonos_suffix(speaker, expected: list[dict], prepared: int) -> None:
    """Remove the old entries after the active tracks without moving the playhead."""
    _require_sonos_coordinator(speaker)
    soco = speaker.soco
    playing = soco.get_current_track_info()
    position = int(playing.get("playlist_position") or 0)
    track = _track_on_sonos({"media_content_id": playing.get("uri")})
    if not track or not 1 <= position <= prepared or track != _track_on_sonos(expected[position - 1]):
        raise RuntimeError("Sonos did not confirm playback in the prepared queue")
    snapshot = soco.get_queue(max_items=0)
    uris = [item["media_content_id"] for item in expected]
    if [track.get_uri() for track in snapshot] != uris:
        raise RuntimeError("The Sonos queue changed during the transfer")
    response = soco.avTransport.RemoveTrackRangeFromQueue(
        [("InstanceID", 0), ("UpdateID", snapshot.update_id),
         ("StartingIndex", prepared + 1), ("NumberOfTracks", len(uris) - prepared)],
        timeout=10,
    )
    remaining = soco.get_queue(max_items=0)
    if (remaining.update_id != int(response["NewUpdateID"])
            or [track.get_uri() for track in remaining] != uris[:prepared]):
        raise RuntimeError("Sonos did not confirm removal of the previous queue entries")


def _queue_keys(queue: list[dict]) -> list[str | dict]:
    # Sonos can fill in titles and other metadata without changing a queue entry.
    return [item.get("media_content_id") or item for item in queue]


def _insertion_index(before: list[dict], after: list[dict], tracks: list[tuple[str, str]]) -> int | None:
    count = len(tracks)
    if not count or len(after) != len(before) + count:
        return None
    old, new = _queue_keys(before), _queue_keys(after)
    prefix = next((i for i, (a, b) in enumerate(zip(old, new)) if a != b), len(old))
    suffix = next((i for i, (a, b) in enumerate(zip(reversed(old), reversed(new))) if a != b), len(old))
    # Only positions leaving the entire previous queue in order are candidates.
    found = None
    for index in range(len(old) - suffix, prefix + 1):
        if [_track_on_sonos(row) for row in after[index:index + count]] != tracks:
            continue
        if found is not None:
            return None
        found = index
    return found


def _ma_queue_keys(items: list) -> list:
    keys = []
    for item in items:
        if not isinstance(item, dict):
            keys.append(None)
            continue
        media = item.get("media_item")
        media = media if isinstance(media, dict) else {}
        keys.append(item.get("queue_item_id") or media.get("uri")
                    or (media.get("provider") or media.get("provider_domain"), media.get("media_type"), media.get("item_id")))
    return keys


def _spotify_source(queue: Any) -> tuple[str, str, str] | None:
    if not isinstance(queue, dict) or queue.get("shuffle_enabled") is not False:
        return None
    sources = queue.get("sources")
    if not isinstance(sources, list) or len(sources) != 1 or not isinstance(sources[0], dict):
        return None
    source = sources[0]
    kind, provider, item_id = source.get("media_type"), source.get("provider"), source.get("item_id")
    if (source.get("available") is not False and kind in ("album", "playlist") and _domain(provider) == "spotify"
            and _TRACK_IDS["spotify"].fullmatch(str(item_id or ""))):
        return kind, provider, str(item_id)
    return None


def _spotify_sequence(media_items: list) -> list[tuple[str, str]]:
    tracks = []
    for media in media_items:
        candidates = {t for t in _native_candidates(media) if t[0] == "spotify"}
        if len(candidates) != 1:
            return []
        tracks.append(candidates.pop())
    return tracks


async def _spotify_collection(
    hass: HomeAssistant, queue: Any, args: dict, items: list, tracks: list[tuple[str, str]],
) -> tuple[tuple[str, str, str], list[tuple[str, str]], list] | None:
    """Verify the unshuffled Spotify collection at the start of the MA queue."""
    source = _spotify_source(queue)
    if not source or len(tracks) < 2:
        return None
    total, offset = queue.get("items"), args["offset"]
    if not isinstance(total, int) or not offset < total <= args["limit"]:
        return None
    kind, provider, item_id = source
    try:
        full = items
        if offset:
            full = await ma_call(hass, "player_queues/items", args | {"offset": 0, "limit": args["limit"] + 1})
        catalog = await ma_call(hass, f"music/{kind}s/{kind}_tracks", {
            "item_id": item_id, "provider_instance_id_or_domain": provider,
        })
    except Exception:
        return None
    if (not isinstance(full, list) or not isinstance(catalog, list) or len(full) != total
            or not offset < len(catalog) <= total
            or _ma_queue_keys(full[offset:]) != _ma_queue_keys(items)):
        return None
    sequence = _spotify_sequence(catalog)
    spotify_queue = _spotify_sequence([item.get("media_item") if isinstance(item, dict) else None for item in full])
    if not sequence or sequence != spotify_queue[:len(sequence)] or spotify_queue[offset:] != tracks:
        return None
    return source, sequence, _ma_queue_keys(full)


async def async_takeover(hass: HomeAssistant, ma: str) -> int:
    """Move the Music Assistant player `ma` to its Sonos speakers; returns the number of songs queued (0 = nothing done)."""
    lock = hass.data.setdefault(_LOCK_KEY, asyncio.Lock())
    if lock.locked(): return 0   # one move at a time (a second tap or card)
    async with lock:
        return await _takeover(hass, ma)


async def _takeover(hass: HomeAssistant, ma: str) -> int:
    st = hass.states.get(ma)
    if st is None or st.state not in ("playing", "paused"): return 0
    a = st.attributes
    if (a.get("mass_player_type") or "player") != "player": return 0
    members = list(a.get("group_members") or [ma])
    if ma not in members: members = [ma] + members
    twins = sonos_twins(hass, members)
    if not twins or any(t is None for t in twins): return 0   # not Sonos speakers only
    qid = queue_id(hass, ma, a)
    if not qid: return 0
    targets = set(twins)

    def source_key(state):
        attrs = state.attributes
        return (state.state, tuple(attrs.get("group_members") or [ma]), attrs.get("active_queue"),
                attrs.get("media_content_id"), attrs.get("media_title"))

    original = source_key(st)
    def same_source():
        current = hass.states.get(ma)
        return current is not None and source_key(current) == original

    def members_of(entity):
        state = hass.states.get(entity)
        return list(state.attributes.get("group_members") or [entity]) if state else []

    # A queue belongs to the Sonos group, including speakers outside this transfer.
    groups = [members_of(t) for t in twins]
    if any(not group or not set(group) <= targets for group in groups):
        raise RuntimeError("The target Sonos speakers are unavailable or share a group with other speakers")
    coord = groups[0][0]
    cs = hass.states.get(coord); cid = str((cs.attributes.get("media_content_id") if cs else "") or "")
    ma_context, sonos_context = getattr(st, "context", None), getattr(cs, "context", None)

    def same_sonos_source():
        current = hass.states.get(coord)
        return current is not None and str(current.attributes.get("media_content_id") or "") == cid

    await ma_stream(hass)   # the real stream port, read once
    if cs and is_native(cs.state, cs.attributes, stream_port(hass)): return 0   # already playing on the Sonos itself
    vli = cid.startswith("x-sonos-vli:")
    vols: dict[str, float] = {}   # the Sonos's own volume, but MA's for a speaker MA was syncing over AirPlay (the Sonos then reads 0)
    for m, t in zip(members, twins):
        ts, ms = hass.states.get(t), hass.states.get(m)
        v = ts.attributes.get("volume_level") if ts else None; mv = ms.attributes.get("volume_level") if ms else None
        if (vli or v is None or v == 0) and mv is not None: v = mv
        if v is not None: vols[t] = float(v)

    t0 = time.time(); was_playing = st.state == "playing"
    qg = await ma_call(hass, "player_queues/get", {"queue_id": qid})
    ci = int((qg or {}).get("current_index") or 0) if isinstance(qg, dict) else 0
    pos = position(qg, t0, was_playing)
    items_args = {"queue_id": qid, "limit": 100, "offset": ci}
    items = await ma_call(hass, "player_queues/items", items_args)
    tracks = _native_tracks(items)
    if not tracks or not same_source(): return 0
    item_keys = _ma_queue_keys(items)
    speaker = _sonos_speaker(hass, coord) if any(domain == "spotify" for domain, _ in tracks) else None
    # Sonos can expand a Spotify album in a different order from Music Assistant.
    # When exact positions are available, stage the planned tracks themselves.
    collection = await _spotify_collection(hass, qg, items_args, items, tracks) if speaker is None else None
    # The lookups can outlive a regrouping or a switch to native playback.
    if groups != [members_of(t) for t in twins]: return 0
    if not same_sonos_source(): return 0

    def target_group():
        group = members_of(coord)
        return bool(group) and group[0] == coord and set(group) == targets

    def require_target_group():
        if not target_group():
            raise RuntimeError("The Sonos group changed during the transfer")

    def require_original_groups():
        if groups != [members_of(t) for t in twins]:
            raise RuntimeError("The Sonos group changed during the transfer")

    staged = set()

    def require_transfer():
        require_target_group()
        state = hass.states.get(coord)
        if staged and (not state or state.state not in ("playing", "paused")
                       or _track_on_sonos(state.attributes) not in staged):
            raise RuntimeError("Sonos playback changed during the transfer")

    async def require_queue(expected: list[dict]) -> None:
        if _queue_keys(await _sonos_queue(hass, coord)) != _queue_keys(expected):
            raise RuntimeError("The Sonos queue changed during the transfer")

    def require_staging() -> None:
        require_original_groups()
        if not same_source() or not same_sonos_source():
            raise RuntimeError("Playback changed while preparing the Sonos queue")

    async def same_ma_queue(*, check_tracks: bool = True, stopped: bool = False) -> bool:
        latest = await ma_call(hass, "player_queues/get", {"queue_id": qid})
        if not isinstance(latest, dict) or int(latest.get("current_index") or 0) != ci:
            return False
        if stopped and latest.get("state") != "idle":
            return False
        if collection and check_tracks:
            source, _, full_keys = collection
            if _spotify_source(latest) != source or latest.get("items") != len(full_keys):
                return False
            full = await ma_call(hass, "player_queues/items", items_args | {"offset": 0, "limit": items_args["limit"] + 1})
            return (isinstance(full, list) and _ma_queue_keys(full) == full_keys
                    and _native_tracks(full[ci:]) == tracks)
        upcoming = await ma_call(hass, "player_queues/items", items_args)
        return (isinstance(upcoming, list) and _ma_queue_keys(upcoming) == item_keys
                and (not check_tracks or _native_tracks(upcoming) == tracks))

    async def add_items(link: str, expected: list[tuple[str, str]], check, position: int | None = None) -> int:
        nonlocal queue
        await require_queue(queue)
        check()
        size = len(queue)
        desired = size if position is None else position
        reported_position = None
        if speaker is not None:
            # HA's enqueue:add leaves SoCo's position at zero, which can insert at
            # different positions during an MA stream. Pass the exact editable queue index.
            reported_position = await hass.async_add_executor_job(_positioned_sonos_add, speaker, link, desired + 1)
        else:
            await _svc(hass, "media_player", "play_media", {
                "entity_id": coord, "media_content_id": link,
                "media_content_type": "music", "enqueue": "add",
            })
        observed = await _sonos_queue(hass, coord)
        end = desired + len(expected)
        exact_insert = (reported_position == desired + 1
                        and [_track_on_sonos(row) for row in observed[desired:end]] == expected
                        and _queue_keys(observed[:desired] + observed[end:]) == _queue_keys(queue))
        index = desired if exact_insert else _insertion_index(queue, observed, expected)
        if index is None:
            raise RuntimeError(
                f"Sonos did not confirm the {expected[0][0]} queue append ({len(queue)} to {len(observed)} entries)"
            )
        queue = observed
        owned[index:index] = [True] * len(expected)
        if speaker is not None and not exact_insert:
            raise RuntimeError(f"Sonos did not honor the requested queue position ({size} to {len(queue)} entries)")
        return index

    async def add(track: tuple[str, str], check, position: int | None = None) -> int:
        provider, item_id = track
        return await add_items(_TRACK_LINKS[provider].format(item_id), [track], check, position)

    async def remove(index: int, check, *, native: bool = False) -> None:
        await require_queue(queue)
        check()
        try:
            await _svc(hass, "sonos", "remove_from_queue", {"entity_id": coord, "queue_position": index})
        except Exception:
            if native:
                await resume_ma_if_idle()
            raise
        queue.pop(index)
        owned.pop(index)
        if native and ready_to_resume():
            await resume_ma_if_idle()
            raise RuntimeError("Sonos stopped while updating its queue")

    def check_rollback() -> None:
        require_original_groups()
        if not same_sonos_source():
            raise RuntimeError("Sonos playback changed while preparing the queue")

    async def discard_staged() -> None:
        for index in reversed(range(len(queue))):
            if owned[index]:
                await remove(index, check_rollback)

    staging_failures: list[str] = []

    async def stage(order: range, start: int | None, count: int) -> int | None:
        reverse = order.step < 0
        for n in order:
            index = await add(tracks[n], require_staging)
            if start is None:
                start = index
            else:
                expected = start if reverse else start + count
                if index != expected:
                    state = hass.states.get(coord)
                    reported = state.attributes.get("queue_position") if state else None
                    transport_position = reported if isinstance(reported, int) else None
                    direction = "reverse" if reverse else "forward"
                    gap = index < expected if reverse else index > expected
                    outcome = "gap" if gap else "out of order"
                    staging_failures.append(
                        f"{direction} add {outcome} (queue {len(queue) - 1} to {len(queue)}, "
                        f"index {index}, expected {expected}, transport position {transport_position})"
                    )
                    return None
            count += 1
        return start

    # Stage a contiguous sequence before joining speakers or interrupting playback.
    if not same_source() or not same_sonos_source(): return 0
    queue = await _sonos_queue(hass, coord)
    if not same_source() or not same_sonos_source(): return 0
    owned = [False] * len(queue)

    async def stage_tracks() -> tuple[int, int]:
        matching = [i for i, row in enumerate(queue) if _track_on_sonos(row) == tracks[0]]
        if len(matching) > 1:
            raise RuntimeError("Sonos already has multiple copies of the track in its queue")
        start = matching[0] if matching else None
        count = min(6, len(tracks))
        prefix = 0
        if start is not None:
            for row, track in zip(queue[start:], tracks[:count]):
                if _track_on_sonos(row) != track:
                    break
                prefix += 1
        start = await stage(range(prefix, count), start, prefix)
        if (start is not None and count < len(tracks)
                and (prefix == count or start + count != len(queue))):
            # A reused block or a block before original entries has not demonstrated tail appends.
            previous, count = count, len(tracks)
            start = await stage(range(previous, count), start, previous)
        if start is None:
            # Undo only our verified additions before trying the reverse order.
            await discard_staged()
            count = len(tracks)
            start = await stage(range(count - 1, -1, -1), None, 0)
        if start is None:
            details = " | ".join(staging_failures)
            raise RuntimeError(f"Sonos could not stage the queue in Music Assistant order ({details})")
        return start, count

    def ready_to_resume() -> bool:
        current = hass.states.get(ma)
        sonos = hass.states.get(coord)
        for state, previous in ((current, ma_context), (sonos, sonos_context)):
            context = getattr(state, "context", None)
            if getattr(context, "user_id", None) and context != previous:
                return False
        return (was_playing and current is not None and current.state == "idle"
                and tuple(current.attributes.get("group_members") or [ma]) == original[1]
                and current.attributes.get("active_queue") in (None, qid)
                and current.attributes.get("media_content_id") in (None, "", original[3])
                and sonos is not None and sonos.state == "idle"
                and target_group())

    async def resume_ma_if_idle() -> None:
        if not ready_to_resume():
            return
        try:
            if await same_ma_queue(check_tracks=False) and ready_to_resume():
                await ma_call(hass, "player_queues/play", {"queue_id": qid})
        except Exception:
            _LOGGER.warning("Could not resume Music Assistant after Sonos handoff failed", exc_info=True)

    def started() -> bool:
        state = hass.states.get(coord)
        return bool(state and state.state == "playing" and _track_on_sonos(state.attributes) == tracks[0])

    def seek_position() -> int:
        elapsed = max(0.0, time.time() - t0) if was_playing else 0.0
        return int(round(pos + elapsed))

    busy = hass.data.setdefault("sonos_cards_filling", set())
    busy.add(coord)
    attempted = confirmed = filling_tail = False

    async def fill_tail() -> None:
        try:
            for track in tracks[prepared:]:
                size = len(queue)
                index = await add(track, require_transfer)
                if ready_to_resume():
                    await resume_ma_if_idle()
                    raise RuntimeError("Sonos stopped while adding to its queue")
                if index != size:
                    await remove(index, require_transfer, native=True)
                    raise RuntimeError("Sonos queued a later track out of order")
                staged.add(track)
        except Exception:
            _LOGGER.warning("Sonos started playback but could not finish filling its queue", exc_info=True)
        finally:
            busy.discard(coord)

    try:
        if speaker is not None:
            start_index, prepared = 0, len(tracks)
            for index, track in enumerate(tracks):
                await add(track, require_staging, index)
        elif collection:
            (kind, _, item_id), sequence, _ = collection
            queued = [_track_on_sonos(row) for row in queue]
            matches = [i for i in range(len(queued) - len(sequence) + 1) if queued[i:i + len(sequence)] == sequence]
            if len(matches) > 1:
                raise RuntimeError("Sonos already has multiple copies of the Spotify collection in its queue")
            index = matches[0] if matches else await add_items(
                f"https://open.spotify.com/{kind}/{item_id}", sequence, require_staging,
            )
            start_index = index + ci
            prepared = len(tracks)
            # Music Assistant can extend the album with autoplay or enqueued tracks.
            # Keep the entire remainder in order before interrupting playback.
            prefix = len(sequence) - ci
            for row, track in zip(queue[index + len(sequence):], tracks[prefix:]):
                if _track_on_sonos(row) != track:
                    break
                prefix += 1
            if prefix < prepared and await stage(range(prefix, prepared), start_index, prefix) is None:
                details = " | ".join(staging_failures)
                raise RuntimeError(f"Sonos could not stage the tracks after the Spotify {kind} in order ({details})")
        else:
            start_index, prepared = await stage_tracks()
        require_staging()
        if not await same_ma_queue():
            raise RuntimeError("The Music Assistant queue changed while preparing the transfer")
        require_staging()
        staged.update(tracks[:prepared])
        if not target_group():
            await _svc(hass, "media_player", "join", {
                "entity_id": coord, "group_members": [t for t in twins if t != coord],
            })
            if not await _wait(hass, target_group, 10):
                raise RuntimeError("Sonos did not confirm the requested group")
        if not same_source(): return 0
        to_mute = [t for t in twins if MUTE_ON_MOVE and seek_position() > 3
                   and hass.states.get(t) and hass.states.get(t).attributes.get("is_volume_muted") is not True]
        try:
            if to_mute:
                await _svc(hass, "media_player", "volume_mute", {"entity_id": to_mute, "is_volume_muted": True})
            await require_queue(queue)
            if not same_source(): return 0
            require_target_group()
            spot = seek_position()
            duration = a.get("media_duration")
            if isinstance(duration, (int, float)) and 0 < duration <= spot:
                raise RuntimeError("The track ended while preparing the Sonos queue")
            attempted = True
            if speaker is not None and was_playing:
                # End the old MA stream session first. Otherwise its asynchronous
                # teardown can stop the new native Spotify playback.
                await ma_call(hass, "player_queues/stop", {"queue_id": qid})
                if not await _wait(hass, ready_to_resume, 5):
                    raise RuntimeError("Music Assistant did not confirm the stopped stream")
                deadline = time.monotonic() + 4
                while not await same_ma_queue(check_tracks=False, stopped=True):
                    if not ready_to_resume() or time.monotonic() >= deadline:
                        raise RuntimeError("Music Assistant did not confirm the stopped queue")
                    await asyncio.sleep(POLL_S)
                await require_queue(queue)
                if not ready_to_resume():
                    raise RuntimeError("Playback changed before starting Sonos")
            await _svc(hass, "sonos", "play_queue", {"entity_id": coord, "queue_position": start_index})
            confirmed = await _wait(hass, started, 10)
            if not confirmed:
                raise RuntimeError("Sonos did not confirm playback. The original queue was kept")
            if spot > 3:
                try: await _svc(hass, "media_player", "media_seek", {"entity_id": coord, "seek_position": spot})
                except Exception: _LOGGER.warning("Sonos started the track but could not seek", exc_info=True)
            for t, v in vols.items():
                require_transfer()
                state = hass.states.get(t)
                cur = state.attributes.get("volume_level") if state else None
                if cur is None or abs(float(cur) - v) > 0.005:
                    await _svc(hass, "media_player", "volume_set", {"entity_id": t, "volume_level": v})
            if not was_playing:
                require_transfer()
                await _svc(hass, "media_player", "media_pause", {"entity_id": coord})
        finally:
            if to_mute:
                try: await _svc(hass, "media_player", "volume_mute", {"entity_id": to_mute, "is_volume_muted": False})
                except Exception: _LOGGER.warning("Could not restore Sonos mute state", exc_info=True)
        if speaker is not None:
            if prepared < len(queue):
                require_transfer()
                await hass.async_add_executor_job(_remove_sonos_suffix, speaker, queue, prepared)
            await asyncio.sleep(NATIVE_SETTLE_S)
            require_transfer()
            if was_playing and hass.states.get(coord).state != "playing":
                raise RuntimeError("Sonos paused during the transfer")
        else:
            for index in reversed(range(len(queue))):
                if not start_index <= index < start_index + prepared:
                    await remove(index, require_transfer, native=True)
        if prepared < len(tracks):
            hass.async_create_background_task(fill_tail(), "sonos_cards_takeover_rest")
            filling_tail = True
        return prepared
    except Exception:
        if attempted:
            await resume_ma_if_idle()
        raise
    finally:
        if not attempted and any(owned):
            try:
                await discard_staged()
            except Exception:
                _LOGGER.warning("Left staged Sonos entries in place because the queue or playback could not be verified", exc_info=True)
        if not filling_tail:
            busy.discard(coord)

def _at(hass: HomeAssistant, coord: str, want: float) -> bool:
    s = hass.states.get(coord)
    if not s: return False
    p = float(s.attributes.get("media_position") or 0)
    upd = s.attributes.get("media_position_updated_at")
    if upd and s.state == "playing":
        try: p += time.time() - upd.timestamp()
        except AttributeError: pass
    return p >= want
