"""One-way intercom for custom:tts-pill.

The card records a voice clip in the browser (WAV) and POSTs it to /api/tts_pill/intercom?players=a,b. The clip is kept in
memory for a few minutes, converted to a plain MP3 (ffmpeg, loudness-normalised: browser clips are often fragmented
MP4/WebM without a known duration, which speakers fetching a URL do not play) and announced on those media players (media_player.play_media with announce: true, so
Music Assistant / Sonos duck the music and restore it, like TTS). Players fetch it through a signed URL.
"""
from __future__ import annotations

import asyncio
import logging
import os
import secrets
import tempfile
import time
from datetime import timedelta

from aiohttp import web

from homeassistant.components.http import KEY_HASS, KEY_HASS_USER, HomeAssistantView
from homeassistant.components.http.auth import async_sign_path
from homeassistant.core import Context, HomeAssistant
from homeassistant.helpers.network import NoURLAvailableError, get_url

MAX_BYTES = 5_000_000  # ~5 min of compressed voice; the card stops at 60 s
MAX_CLIPS = 24
MAX_CLIP_BYTES = 32 * 1024 * 1024
KEEP_S = 600  # clips are dropped after 10 minutes
PLAY_TIMEOUT_S = 120
TYPES = {"audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/webm": "webm",
         "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav"}
INPUT_FORMATS = {"m4a": "mov", "aac": "aac", "webm": "matroska", "ogg": "ogg", "mp3": "mp3", "wav": "wav"}
_LOGGER = logging.getLogger(__name__)
CLIPS: dict[str, tuple[float, str, bytes]] = {}  # name -> (time, content type, data)


def _prune() -> None:
    old = time.monotonic() - KEEP_S
    for k in [k for k, v in CLIPS.items() if v[0] < old]:
        CLIPS.pop(k, None)


def _store_clip(name: str, ctype: str, data: bytes) -> None:
    _prune()
    total = sum(len(clip[2]) for clip in CLIPS.values()) + len(data)
    while CLIPS and (len(CLIPS) >= MAX_CLIPS or total > MAX_CLIP_BYTES):
        _, _, oldest = CLIPS.pop(next(iter(CLIPS)))
        total -= len(oldest)
    CLIPS[name] = (time.monotonic(), ctype, data)


def _base_url(hass: HomeAssistant) -> str:
    """Local URL first (HA's own default prefers the external/cloud URL when it serves https, so speakers in the
    house would fetch the clip through Nabu Casa). An http internal URL on an https-only HA is skipped."""
    ssl = bool(hass.config.api and hass.config.api.use_ssl)
    try:
        return get_url(hass, allow_external=False, allow_cloud=False, prefer_external=False, require_ssl=ssl)
    except NoURLAvailableError:
        _LOGGER.info("intercom: no usable internal URL (set an https internal URL in Settings > System > Network), using the default")
        return get_url(hass)


def _ffmpeg(hass: HomeAssistant) -> str:
    try:
        from homeassistant.components.ffmpeg import get_ffmpeg_manager
        return get_ffmpeg_manager(hass).binary
    except Exception:  # noqa: BLE001 - ffmpeg integration not set up: the binary is still in the HA image
        return "ffmpeg"


async def _to_mp3(hass: HomeAssistant, data: bytes, ext: str) -> bytes | None:
    """Browser clip -> mono MP3 at speech loudness; None when ffmpeg fails."""
    def write() -> str:
        with tempfile.NamedTemporaryFile(suffix=f".{ext}", delete=False) as f:
            f.write(data)
            return f.name
    src = await hass.async_add_executor_job(write)
    try:
        proc = await asyncio.create_subprocess_exec(
            _ffmpeg(hass), "-hide_banner", "-loglevel", "error", "-f", INPUT_FORMATS[ext],
            "-protocol_whitelist", "file", "-i", src, "-vn", "-ac", "1", "-ar", "44100",
            "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-b:a", "128k", "-f", "mp3", "pipe:1",
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        )
        try:
            out, err = await asyncio.wait_for(proc.communicate(), 60)
        except (TimeoutError, asyncio.CancelledError):
            if proc.returncode is None:
                try:
                    proc.kill()
                except ProcessLookupError:
                    pass
            await proc.communicate()
            raise
        if proc.returncode or not out:
            _LOGGER.warning("intercom: ffmpeg failed (%s): %s", proc.returncode, err.decode(errors="replace")[-500:])
            return None
        return out
    except (OSError, TimeoutError) as e:
        _LOGGER.warning("intercom: ffmpeg not usable: %s", e)
        return None
    finally:
        await hass.async_add_executor_job(os.remove, src)


class IntercomUploadView(HomeAssistantView):
    url = "/api/tts_pill/intercom"
    name = "api:tts_pill:intercom"

    async def post(self, request: web.Request) -> web.Response:
        hass: HomeAssistant = request.app[KEY_HASS]
        players = [p.strip() for p in request.query.get("players", "").split(",") if p.strip()]
        if not players:
            return self.json_message("No players set for the intercom", 400)
        known = set(hass.states.async_entity_ids("media_player"))
        unknown = [p for p in players if p not in known]
        if unknown:  # owner 2026-12-14: say which (a renamed player broke it with only "unknown media_player", and nothing in the log)
            _LOGGER.warning("intercom: these players do not exist: %s (choose them again in the talk players list)", ", ".join(unknown))
            return self.json_message("Unknown player: " + ", ".join(p.removeprefix("media_player.") for p in unknown), 400)
        ctype = (request.content_type or "").split(";")[0].strip().lower()
        ext = TYPES.get(ctype)
        if not ext:
            return self.json_message(f"unsupported audio type {ctype}", 415)
        if (request.content_length or 0) > MAX_BYTES:
            return self.json_message("too large", 413)
        data = bytearray()  # read the whole body: content.read(n) only returns what has arrived so far
        async for chunk in request.content.iter_chunked(65536):
            data += chunk
            if len(data) > MAX_BYTES:
                return self.json_message("too large", 413)
        data = bytes(data)
        if not data:
            return self.json_message("empty clip", 400)
        try:  # the card reports how long it recorded vs how much audio it got: a big gap = capture stopped early
            rec_ms, audio_ms = int(request.query.get("rec_ms", 0)), int(request.query.get("audio_ms", 0))
        except ValueError:
            rec_ms = audio_ms = 0
        if rec_ms > 1500 and audio_ms < rec_ms * 0.7:
            _LOGGER.warning("intercom: only %d ms of audio in a %d ms recording (rate %s, context %s Hz, state %s)", audio_ms, rec_ms,
                            request.query.get("rate"), request.query.get("ctx_rate"), request.query.get("ctx_state"))
        diag = {k: v for k, v in request.query.items() if k != "players"}
        try:
            short = int(diag.get("sent_ms", 99999)) < 1200
        except ValueError:
            short = False
        (_LOGGER.warning if short else _LOGGER.debug)("intercom: %s clip, %s", "short" if short else "", diag)
        mp3 = await _to_mp3(hass, data, ext)
        if mp3 and len(mp3) <= MAX_BYTES:
            data, ctype, ext = mp3, "audio/mpeg", "mp3"
        name = f"{secrets.token_urlsafe(16)}.{ext}"
        _LOGGER.debug("intercom: %s (%d bytes) -> %s", name, len(data), players)
        _store_clip(name, ctype, data)
        url = _base_url(hass) + async_sign_path(hass, f"{self.url}/{name}", timedelta(seconds=KEEP_S + 60))  # signed: players cannot log in
        user = request[KEY_HASS_USER]
        try:
            async with asyncio.timeout(PLAY_TIMEOUT_S):
                await hass.services.async_call(
                    "media_player", "play_media",
                    {"entity_id": players, "media_content_id": url, "media_content_type": "music", "announce": True},
                    blocking=True, context=Context(user_id=user.id),
                )
        except TimeoutError:
            return self.json_message("Playback unconfirmed. The clip may still play.", 504)
        except Exception as err:  # noqa: BLE001 - report to the card
            _LOGGER.warning("intercom: play on %s failed: %s", ", ".join(players), err)
            return self.json_message(f"Play failed: {err}", 500)
        return self.json({"ok": True})


class IntercomClipView(HomeAssistantView):
    url = "/api/tts_pill/intercom/{name}"
    name = "api:tts_pill:intercom:clip"

    async def get(self, request: web.Request, name: str) -> web.Response:
        _prune()
        clip = CLIPS.get(name)
        if not clip:
            _LOGGER.debug("intercom: %s not found (expired?)", name)
            return web.Response(status=404)
        _LOGGER.debug("intercom: serving %s", name)
        return web.Response(body=clip[2], content_type=clip[1], headers={"Cache-Control": "no-store"})


def async_setup_intercom(hass: HomeAssistant) -> None:
    """The card's server part: the intercom endpoints and the speak command (speak.py)."""
    hass.http.register_view(IntercomUploadView())
    hass.http.register_view(IntercomClipView())
    from .speak import async_setup_speak
    async_setup_speak(hass)
