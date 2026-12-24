"""Play on Sonos: move what Music Assistant plays on Sonos speakers to the Sonos itself.

Service yadash.sonos_takeover {entity_id: <Music Assistant player>} -> {"moved": n}. The same song at the same spot, then the rest of the
Music Assistant queue, as Apple Music songs on the Sonos queue (so skipping and scrubbing are native and fast). Songs without an Apple Music
version are skipped; when the current one has none, nothing changes. Everything is derived from the Music Assistant player and its Sonos
twin: no helper, script or rest_command to set up.
"""
from __future__ import annotations

import asyncio
import logging
import math
import re
import time
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er

from .ma_api import DEFAULT_STREAM_PORT, ma_call, ma_stream, stream_port

_LOGGER = logging.getLogger(__name__)
APPLE_URL = "https://music.apple.com/us/song/x/{}"
MUTE_ON_MOVE = True   # muted while the Sonos starts the song at 0:00 and seeks; unmuted at the spot, 2 s after the seek at most
POLL_S = 0.25   # state polling while a speaker settles (tests make it tiny)
_LOCK_KEY = "sonos_cards_takeover_lock"
_NOT_NATIVE = ("x-sonos-htastream:", "x-sonos-vli:")


def is_native(state: str | None, attrs: dict, port: int = DEFAULT_STREAM_PORT) -> bool:
    """The Sonos plays on its own (Apple Music on the speaker), not a Music Assistant stream (a URL on the stream port), TV input or AirPlay sync."""
    cid = str(attrs.get("media_content_id") or "")
    return (state in ("playing", "paused") and cid != "" and attrs.get("media_playlist") != "Music Assistant"
            and not re.match(r"https?://[^/]+:%d/" % port, cid) and not cid.startswith(_NOT_NATIVE))


def song_id(attrs: dict) -> str:
    m = re.search(r"song%(?:25)?3a(\d+)", str(attrs.get("media_content_id") or ""), re.I)
    return m.group(1) if m else ""


def apple_ids(items: Any) -> list[str]:
    """Apple Music song ids of the queue items, in order. Items without one are skipped; if the FIRST has none the list is empty."""
    out: list[str] = []
    for n, it in enumerate(items if isinstance(items, list) else []):
        mi = it.get("media_item") if isinstance(it, dict) and isinstance(it.get("media_item"), dict) else {}
        apple = [m for m in mi.get("provider_mappings") or [] if m.get("provider_domain") == "apple_music"]
        found = [str(m.get("item_id")) for m in apple
                 if m.get("available", True) and re.fullmatch(r"\d+", str(m.get("item_id") or ""))]
        if not apple and mi.get("available", True) and mi.get("provider_domain") == "apple_music" and re.fullmatch(r"\d+", str(mi.get("item_id") or "")):
            found = [str(mi["item_id"])]
        if found: out.append(found[0])
        elif n == 0: return []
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


def _queue_size(hass: HomeAssistant, entity: str) -> int:
    state = hass.states.get(entity)
    return int((state.attributes.get("queue_size") if state else 0) or 0)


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
    ids = apple_ids(await ma_call(hass, "player_queues/items", {"queue_id": qid, "limit": 100, "offset": ci}))
    if not ids or not same_source(): return 0
    # The lookups can outlive a regrouping or a switch to native playback.
    if groups != [members_of(t) for t in twins]: return 0
    current = hass.states.get(coord)
    if current and str(current.attributes.get("media_content_id") or "") != cid: return 0

    def target_group():
        group = members_of(coord)
        return bool(group) and group[0] == coord and set(group) == targets

    if not target_group():
        await _svc(hass, "media_player", "join", {
            "entity_id": coord, "group_members": [t for t in twins if t != coord],
        })
        if not await _wait(hass, target_group, 10):
            raise RuntimeError("Sonos did not confirm the requested group. The queue was not changed")

    def require_target_group():
        if not target_group():
            raise RuntimeError("The Sonos group changed during the transfer")

    staged = set()

    def require_transfer():
        require_target_group()
        state = hass.states.get(coord)
        if staged and (not state or state.state not in ("playing", "paused")
                       or song_id(state.attributes) not in staged):
            raise RuntimeError("Sonos playback changed during the transfer")

    async def add(track: str) -> None:
        require_transfer()
        size = _queue_size(hass, coord)
        await _svc(hass, "media_player", "play_media", {
            "entity_id": coord, "media_content_id": APPLE_URL.format(track),
            "media_content_type": "music", "enqueue": "add",
        })
        if not await _wait(hass, lambda: _queue_size(hass, coord) > size, 10):
            raise RuntimeError("Sonos did not confirm the track was queued")
        staged.add(track)

    # Stage the first track in the existing queue. The original items stay until playback is confirmed.
    if not same_source(): return 0
    old_size = _queue_size(hass, coord)
    await add(ids[0])
    if not same_source(): return 0
    to_mute = [t for t in twins if MUTE_ON_MOVE and pos > 3 and (hass.states.get(t) and hass.states.get(t).attributes.get("is_volume_muted") is not True)]
    spot = int(round(pos + ((time.time() - t0) if was_playing else 0)))

    def started() -> bool:
        state = hass.states.get(coord)
        return bool(state and state.state == "playing" and song_id(state.attributes) == ids[0])

    try:
        if to_mute:
            await _svc(hass, "media_player", "volume_mute", {"entity_id": to_mute, "is_volume_muted": True})
        require_target_group()
        await _svc(hass, "sonos", "play_queue", {"entity_id": coord, "queue_position": old_size})
        if not await _wait(hass, started, 10):
            raise RuntimeError("Sonos did not confirm playback. The original queue was kept")
        if pos > 3:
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

    for _ in range(old_size):
        require_transfer()
        await _svc(hass, "sonos", "remove_from_queue", {"entity_id": coord, "queue_position": 0})

    busy = hass.data.setdefault("sonos_cards_filling", set())
    busy.add(coord)
    first, rest = ids[1:6], ids[6:]

    async def fill_tail() -> None:
        try:
            for track in rest:
                await add(track)
        except Exception:
            _LOGGER.warning("Sonos started playback but could not finish filling its queue", exc_info=True)
        finally:
            busy.discard(coord)

    filling_tail = False
    try:
        for track in first:
            await add(track)
        if rest:
            hass.async_create_background_task(fill_tail(), "sonos_cards_takeover_rest")
            filling_tail = True
    finally:
        if not filling_tail:
            busy.discard(coord)
    return 1 + len(first)

def _at(hass: HomeAssistant, coord: str, want: float) -> bool:
    s = hass.states.get(coord)
    if not s: return False
    p = float(s.attributes.get("media_position") or 0)
    upd = s.attributes.get("media_position_updated_at")
    if upd and s.state == "playing":
        try: p += time.time() - upd.timestamp()
        except AttributeError: pass
    return p >= want
