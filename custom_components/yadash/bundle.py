"""The own cards the generated dashboard uses, bundled: one install of YADASH gives the whole dashboard.

Source of truth: the card integrations next to this one (custom_components/<card>/frontend/*.js, in this repository).
The HACS export (scripts/hacs_export.py yadash) copies them into cards/<card>/, so the exported package is
self-contained; nothing is duplicated in the repository.

No double registration: a card whose standalone integration is configured (or already registered its scripts in this
run) is left to that integration. When the bundle registers a card it sets hass.data[<card domain>] = True, which is
the same "registered once per run" flag the standalone integrations check, so a standalone one set up later skips too.
URLs are the standalone ones (/<card domain>/<file>), so lazy imports between scripts keep working.
"""
from __future__ import annotations

import importlib
import inspect
import logging
from pathlib import Path

from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir

from .const import DOMAIN
from .frontend_serve import async_serve

_LOGGER = logging.getLogger(__name__)
HERE = Path(__file__).parent

# card integration -> (files served but not auto-loaded, files left out of the bundle, backend hook "module:function")
CARDS: dict[str, tuple[tuple[str, ...], tuple[str, ...], str | None]] = {
    "popup_card": ((), (), None),
    "media_carousel": ((), (), None),
    "card_styles": ((), (), None),
    "sonos_cards": ((), (), "__init__:async_setup_server"),   # advanced-media-card + favourites (any media player; Sonos extras only on Sonos); server part: Music Assistant API proxy, Play on Sonos, Keep the music going, app logos
    "weather_cards": (("weather-chart-card.js",), (), None),
    "alert_glance": ((), (), None),
    "price_bars": ((), (), None),
    "blind_dual_card": ((), (), None),
    "front_door_tools": ((), (), None),   # the exported package has no owner default door
    "glass_theme": ((), (), "__init__:async_setup_backend"),   # glass theme (registers its themes) + the glass.js engine
    "chat_assistant": ((), (), "jobs:async_register_commands"),   # chat card for conversation agents (server-side jobs)
    "vacuum_tools": ((), (), "__init__:async_setup_backend"),   # vacuum-rooms room picker, websocket vacuum_tools/rooms
    "mhi_ac_card": ((), (), None),   # air conditioner card
    "tts_pill": ((), (), "intercom:async_setup_intercom"),
    "camera_tools": ((), (), "views:SnapshotView"),
    "tv_remote": ((), (), None),              # generic TV remote card (pure frontend)
    "webos_pointer": ((), ("webos-touchpad.js", "webos-touchpad-host.js", "webos-touchpad-legacy.js"), "__init__:async_setup_backend"),   # LG TV pointer / touchpad (its backend serves the card)
    "apple_tv_remote": ((), ("atv-touchpad.js",), "__init__:async_setup_backend"),   # Apple TV touchpad remote (its backend serves the card)
}
# Bundled only when the TV integration they drive has a config entry (else nothing is loaded): card -> core integration
NEEDS = {"webos_pointer": "webostv", "apple_tv_remote": "apple_tv"}
# Not bundled: tv_touchpad (legacy, wired to one house's pop-ups; the generic TV, LG and Apple TV remotes replace it).


def _source(card: str) -> Path | None:
    for p in (HERE / "cards" / card, HERE.parent / card):   # exported package, then the sibling in this repository
        if (p / "frontend").is_dir():
            return p
    return None


def _module(card: str, name: str):
    base = f"{__package__}.cards.{card}" if (HERE / "cards" / card).is_dir() else f"custom_components.{card}"
    return importlib.import_module(base if name == "__init__" else f"{base}.{name}")



async def async_load_cards(hass: HomeAssistant, conf: dict[str, dict] | None = None) -> dict[str, str]:
    """Register the bundled cards that no standalone integration provides. Returns card -> 'bundle' | 'standalone' | 'missing'."""
    out: dict[str, str] = {}
    stale = []
    for card, (lazy, skip, backend) in CARDS.items():
        if card == "webos_pointer" and hass.config_entries.async_entries("webostv"):
            # The managed remote owns its element even when standalone provides the shared backend.
            source = await hass.async_add_executor_job(_source, card)
            if source is not None:
                files = ("webos-touchpad.js", "webos-touchpad-host.js")
                await async_serve(hass, [(f"/yadash/{name}", source / "frontend" / name) for name in files])
        if hass.data.get(card) or card in hass.config.components:
            out[card] = "standalone"; continue
        entries = hass.config_entries.async_entries(card)
        if entries:
            # An old config entry can outlive the standalone integration's files.
            manifest = Path(hass.config.path("custom_components", card, "manifest.json"))
            if await hass.async_add_executor_job(manifest.is_file):
                if any(not e.disabled_by for e in entries):
                    out[card] = "standalone"; continue
            else:
                stale.append(card)
        if card in NEEDS and not hass.config_entries.async_entries(NEEDS[card]):
            out[card] = "unused"; continue   # no LG / Apple TV: nothing to load
        src = await hass.async_add_executor_job(_source, card)
        if src is None:
            out[card] = "missing"; continue
        hass.data[card] = True   # the standalone integration's "registered once" flag
        if backend:
            try:
                mod, fn = backend.split(":")
                obj = getattr(await hass.async_add_executor_job(_module, card, mod), fn)
                if fn == "SnapshotView": hass.http.register_view(obj(hass, hass.config.path("camera_tools_cache")))
                else:
                    r = obj(hass, conf[card]) if conf and card in conf else obj(hass)
                    if inspect.isawaitable(r): await r
            except Exception:  # noqa: BLE001 - the card still loads, only its server part is missing
                _LOGGER.exception("YADASH: server part of %s not loaded", card)
        files = [f for f in await hass.async_add_executor_job(lambda: sorted((src / "frontend").glob("*.js"))) if f.name not in skip]
        await async_serve(hass, [(f"/{card}/{f.name}", f) for f in files], lazy)
        out[card] = "bundle"
    if stale:
        ir.async_create_issue(
            hass, DOMAIN, "stale_card_entries", is_fixable=False, severity=ir.IssueSeverity.WARNING,
            translation_key="stale_card_entries",
            translation_placeholders={"entries": "\n".join(f"- `{card}`" for card in sorted(stale))},
        )
    else:
        ir.async_delete_issue(hass, DOMAIN, "stale_card_entries")
    _LOGGER.debug("YADASH cards: %s", out)
    return out
