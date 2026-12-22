"""Text-to-speech for custom:tts-pill, with nothing to set up: websocket command tts_pill/speak calls Home Assistant's own tts.speak.

Speech service: the one the card names, else the one of the preferred voice assistant (Assist pipeline), else the first tts.* entity.
Language: the card's, else the voice assistant's (same service), else the best match for Home Assistant's language, else the service's default.
Voice: the card's, else the voice assistant's (same service and language), else the service's default. tts.speak plays the clip as an
announcement, so players that support it lower the music and restore it afterwards.
"""
from __future__ import annotations

import asyncio
import logging
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)
SPEAK_TIMEOUT_S = 120


def _pipeline(hass: HomeAssistant):
    try:
        from homeassistant.components.assist_pipeline import async_get_pipeline
        return async_get_pipeline(hass)
    except Exception:  # noqa: BLE001 - no Assist set up
        return None


def _languages(hass: HomeAssistant, engine: str) -> list[str]:
    try:
        from homeassistant.components.tts import get_engine_instance
        inst = get_engine_instance(hass, engine)
        return list(getattr(inst, "supported_languages", None) or [])
    except Exception:  # noqa: BLE001 - older Home Assistant: the service picks its default
        return []


def resolve(hass: HomeAssistant, engine: str | None, language: str | None, voice: str | None) -> tuple[str | None, str | None, str | None]:
    """(speech service entity, language, voice) as described above; None = let the service decide (no service: engine None)."""
    tts = sorted(e for e in hass.states.async_entity_ids("tts"))
    p = _pipeline(hass)
    pe = getattr(p, "tts_engine", None) if p else None
    if not (engine and engine in tts):
        engine = pe if pe in tts else (tts[0] if tts else None)
    if not engine: return None, None, None
    same = pe == engine
    if not language:
        if same and getattr(p, "tts_language", None): language = p.tts_language
        else:
            sup = _languages(hass, engine)
            try:
                from homeassistant.util.language import matches
                hit = matches(hass.config.language, sup, getattr(hass.config, "country", None)) if sup else []
            except Exception:  # noqa: BLE001
                hit = [x for x in sup if x.lower().split("-")[0] == str(hass.config.language).lower().split("-")[0]]
            language = hit[0] if hit else None
    if not voice and same and getattr(p, "tts_voice", None) and language == getattr(p, "tts_language", None):
        voice = p.tts_voice
    return engine, language, voice


@websocket_api.websocket_command({
    vol.Required("type"): "tts_pill/speak", vol.Required("players"): [str], vol.Required("message"): str,
    vol.Optional("engine"): vol.Any(str, None), vol.Optional("language"): vol.Any(str, None), vol.Optional("voice"): vol.Any(str, None),
})
@websocket_api.async_response
async def ws_speak(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    players = [e for e in msg["players"] if e.startswith("media_player.") and hass.states.get(e)]
    message = msg["message"].strip()[:1000]
    if not players or not message:
        connection.send_error(msg["id"], "invalid", "No player or no text"); return
    engine, language, voice = resolve(hass, msg.get("engine"), msg.get("language"), msg.get("voice"))
    if not engine:
        connection.send_error(msg["id"], "no_tts", "No text-to-speech service is set up in Home Assistant"); return
    data: dict[str, Any] = {"media_player_entity_id": players, "message": message}
    if language: data["language"] = language
    if voice: data["options"] = {"voice": voice}
    try:
        async with asyncio.timeout(SPEAK_TIMEOUT_S):
            await hass.services.async_call("tts", "speak", data, target={"entity_id": engine}, blocking=True, context=connection.context(msg))
    except TimeoutError:
        connection.send_error(msg["id"], "timeout", "Could not confirm the announcement. It may still play.")
        return
    except Exception as err:  # noqa: BLE001 - reported to the card
        _LOGGER.debug("tts_pill speak failed", exc_info=True)
        connection.send_error(msg["id"], "failed", str(err)); return
    connection.send_result(msg["id"], {"ok": True, "engine": engine, "language": language})


def async_setup_speak(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_speak)
