"""Play on Sonos: move what Music Assistant plays on Sonos speakers to the Sonos itself.

Service yadash.sonos_takeover {entity_id: <Music Assistant player>} -> {"moved": n}. The same song at the same spot, then the rest of the
Music Assistant queue, as Apple Music songs on the Sonos queue (so skipping and scrubbing are native and fast). Songs without an Apple Music
version are skipped; when the current one has none, nothing changes. Everything is derived from the Music Assistant player and its Sonos
twin: no helper, script or rest_command to set up.
"""
from __future__ import annotations

import asyncio
import logging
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


def apple_ids(items: Any) -> list[str]:
    """Apple Music song ids of the queue items, in order. Items without one are skipped; if the FIRST has none the list is empty."""
    out: list[str] = []
    for n, it in enumerate(items if isinstance(items, list) else []):
        mi = it.get("media_item") if isinstance(it, dict) and isinstance(it.get("media_item"), dict) else {}
        found = [str(m.get("item_id")) for m in (mi.get("provider_mappings") or [])
                 if m.get("provider_domain") == "apple_music" and m.get("available", True) and re.fullmatch(r"\d+", str(m.get("item_id") or ""))]
        if not found and mi.get("provider_domain") == "apple_music" and re.fullmatch(r"\d+", str(mi.get("item_id") or "")):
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
    return el + ((now - upd) if was_playing else 0.0)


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
    try: await hass.services.async_call(domain, service, data, blocking=True)
    except Exception as x:  # noqa: BLE001 - a step that fails must not strand the rest (the old script used continue_on_error too)
        _LOGGER.debug("takeover: %s.%s failed: %s", domain, service, type(x).__name__)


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
    first = hass.states.get(twins[0]); coord = (first.attributes.get("group_members") or [twins[0]])[0] if first else twins[0]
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
    if not ids: return 0

    if len(twins) > 1:   # the same speakers as a Sonos group (MA may have grouped them its own way)
        await _svc(hass, "media_player", "join", {"entity_id": coord, "group_members": twins[1:]})
    await _svc(hass, "media_player", "clear_playlist", {"entity_id": coord})
    await _svc(hass, "media_player", "play_media", {"entity_id": coord, "media_content_id": APPLE_URL.format(ids[0]), "media_content_type": "music", "enqueue": "add"})
    # muted while the song starts at 0:00 and seeks (only speakers that were not muted already; restored after)
    to_mute = [t for t in twins if MUTE_ON_MOVE and pos > 3 and (hass.states.get(t) and hass.states.get(t).attributes.get("is_volume_muted") is not True)]
    if to_mute: await _svc(hass, "media_player", "volume_mute", {"entity_id": to_mute, "is_volume_muted": True})
    spot = int(round(pos + ((time.time() - t0) if was_playing else 0)))   # MA's sound stops here: only the time until now was heard
    await _svc(hass, "sonos", "play_queue", {"entity_id": coord, "queue_position": 0})

    def started() -> bool:
        s = hass.states.get(coord)
        return bool(s and s.state == "playing" and ("song%3a" + ids[0]).lower() in str(s.attributes.get("media_content_id") or "").lower())
    await _wait(hass, started, 10)
    if pos > 3:
        seek = hass.async_create_task(_svc(hass, "media_player", "media_seek", {"entity_id": coord, "seek_position": spot}))   # one seek only: a second one pauses the Sonos audibly (a failed seek plays from the start instead)
        if to_mute: await seek   # muted: unmute when the seek call returns (the Sonos does not report its new position in time)
    for t, v in vols.items():   # volumes back where they were
        s = hass.states.get(t)
        cur = s.attributes.get("volume_level") if s else None
        if cur is None or abs(float(cur) - v) > 0.005: await _svc(hass, "media_player", "volume_set", {"entity_id": t, "volume_level": v})
    if to_mute: await _svc(hass, "media_player", "volume_mute", {"entity_id": to_mute, "is_volume_muted": False})
    if not was_playing: await _svc(hass, "media_player", "media_pause", {"entity_id": coord})
    busy = hass.data.setdefault("sonos_cards_filling", set())   # keep-the-music-going waits while the queue fills
    busy.add(coord)
    async def _rest(rest):
        try:
            for i in rest: await _add(i)
        finally: busy.discard(coord)
    async def _add(i):   # an add right after the seek can be dropped by the Sonos: look at the queue size and try again
        for _ in range(3):
            s0 = hass.states.get(coord); n0 = int((s0.attributes.get("queue_size") if s0 else 0) or 0)
            await _svc(hass, "media_player", "play_media", {"entity_id": coord, "media_content_id": APPLE_URL.format(i), "media_content_type": "music", "enqueue": "add"})
            if await _wait(hass, lambda: int((hass.states.get(coord).attributes.get("queue_size") or 0)) > n0, 3): return
    for i in ids[1:6]:   # the next few at once, so Up next is not empty; the rest follows in the background (one add takes a second or more)
        await _add(i)
    if len(ids) > 6: hass.async_create_background_task(_rest(ids[6:]), "sonos_cards_takeover_rest")
    else: busy.discard(coord)
    return len(ids)


def _at(hass: HomeAssistant, coord: str, want: float) -> bool:
    s = hass.states.get(coord)
    if not s: return False
    p = float(s.attributes.get("media_position") or 0)
    upd = s.attributes.get("media_position_updated_at")
    if upd and s.state == "playing":
        try: p += time.time() - upd.timestamp()
        except AttributeError: pass
    return p >= want
