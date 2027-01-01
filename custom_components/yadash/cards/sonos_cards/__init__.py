"""Sonos cards: custom:advanced-media-card (media card) and custom:sonos-favorites (favorites, search, radio banner, loading spinner).

Serves and auto-loads the scripts in frontend/ (no dashboard resources needed). Add the integration in
Settings > Devices & services (a legacy `sonos_cards:` line in configuration.yaml is imported automatically).
Scripts are served with no-cache and loaded as ?v=<content hash>. Server part: the Music Assistant API proxy (ma_api.py).
"""
from __future__ import annotations

import logging
from pathlib import Path

import voluptuous as vol

import homeassistant.helpers.config_validation as cv
from aiohttp import web
from homeassistant.components.http import HomeAssistantView, StaticPathConfig
from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse
from homeassistant.helpers.typing import ConfigType

from .frontend_serve import async_serve
from .art_cache import async_setup_art_cache
from .connections import MA_SUBENTRY, OWNER, SONOS_SUBENTRY, clear_connection_issues, connection_issue, own_subentries
from .autonative import async_setup_auto_native
from .ma_api import async_setup_ma_api
from homeassistant.components import websocket_api

from .takeover import async_takeover
from .handback import async_handback
from .topup import async_setup_listener, async_top_up, ws_keep_playing

_LOGGER = logging.getLogger(__name__)
DOMAIN = "sonos_cards"
CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)
LAZY: set[str] = set()  # served but not auto-loaded (something else imports them on demand)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Legacy YAML: turn `sonos_cards:` into a config entry once."""
    if DOMAIN in config and not hass.config_entries.async_entries(DOMAIN):
        hass.async_create_task(
            hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_IMPORT}, data={})
        )
    return True


class _LogoIndex(HomeAssistantView):
    """/sonos_cards/app-logos-index.json: which app logos exist, shipped here or in the user's www/app-logos (served as /local/app-logos), so a card never requests a missing file."""
    url = f"/{DOMAIN}/app-logos-index.json"
    name = f"{DOMAIN}:app-logos-index"
    requires_auth = False

    def __init__(self, hass: HomeAssistant, logos: Path) -> None:
        self._hass, self._logos = hass, logos

    async def get(self, request):
        def names(d: Path) -> list[str]:
            try: return sorted(p.stem for p in d.glob("*.svg"))
            except OSError: return []
        shipped, local = await self._hass.async_add_executor_job(lambda: (names(self._logos), names(Path(self._hass.config.path("www", "app-logos")))))
        return web.json_response({"shipped": shipped, "local": local}, headers={"Cache-Control": "no-cache"})


def async_setup_backend(hass: HomeAssistant) -> None:
    """The server part of the cards: the Music Assistant API proxy, Play on Sonos (takeover) and Keep the music going (top_up).
    Also called by the YADASH bundle, which serves the card scripts itself."""
    async_setup_ma_api(hass)

    try:   # a failure in these extras must never stop the integration or the card scripts from loading
        async def _takeover(call: ServiceCall) -> dict:   # Play on Sonos: the card calls it, the answer is how many songs moved
            return {"moved": await async_takeover(hass, call.data["entity_id"], context=call.context)}
        hass.services.async_register("yadash", "sonos_takeover", _takeover,   # under yadash: HA reads the descriptions from custom_components/<domain>/services.yaml
                                     schema=vol.Schema({vol.Required("entity_id"): cv.entity_id}),
                                     supports_response=SupportsResponse.ONLY)

        async def _handback(call: ServiceCall) -> dict:
            return {"moved": await async_handback(
                hass, call.data["entity_id"], call.data["media_player_entity_id"], context=call.context,
            )}
        hass.services.async_register("yadash", "sonos_handback", _handback, schema=vol.Schema({
            vol.Required("entity_id"): cv.entity_id, vol.Required("media_player_entity_id"): cv.entity_id,
        }), supports_response=SupportsResponse.ONLY)

        async def _top_up(call: ServiceCall) -> dict:   # keep the music going: similar songs onto the Sonos queue (only with the YADASH switch on)
            d = call.data
            return {"added": await async_top_up(hass, d["entity_id"], d.get("seed", ""), d["count"])}
        hass.services.async_register("yadash", "sonos_top_up", _top_up, supports_response=SupportsResponse.ONLY, schema=vol.Schema({
            vol.Required("entity_id"): cv.entity_id, vol.Optional("seed", default=""): cv.string, vol.Optional("count", default=10): vol.All(vol.Coerce(int), vol.Range(min=1, max=25))}))
        async_setup_listener(hass)
        websocket_api.async_register_command(hass, ws_keep_playing)
    except Exception:  # noqa: BLE001
        _LOGGER.exception("Sonos cards: Play on Sonos / Keep the music going could not be set up")


async def async_setup_server(hass: HomeAssistant) -> None:
    """The server part plus the shipped app logos and their index. The YADASH bundle calls this too, so the cards find the logos there as well."""
    async_setup_backend(hass)
    logos = Path(__file__).parent / "frontend" / "app-logos"
    await hass.http.async_register_static_paths([StaticPathConfig(f"/{DOMAIN}/app-logos", str(logos), True)])   # the shipped app logos (the cards ask app-logos-index.json which exist)
    hass.http.register_view(_LogoIndex(hass, logos))
    try: await async_setup_art_cache(hass)   # album art cache shared by every browser (/api/yadash/art)
    except Exception:  # noqa: BLE001
        _LOGGER.exception("Sonos cards: the album art cache could not be set up")
    try: await async_setup_auto_native(hass)   # "When the other speakers leave": per Music Assistant player, the move runs here (also with no screen open)
    except Exception:  # noqa: BLE001
        _LOGGER.exception("Sonos cards: When the other speakers leave could not be set up")


def async_attach_connections(hass: HomeAssistant, entry: ConfigEntry) -> None:
    from .sonos_setup import async_setup_sonos_backfill

    hass.data[OWNER] = entry
    _update_issues(hass)
    async_setup_sonos_backfill(hass, entry)


def _update_issues(hass: HomeAssistant) -> None:
    has_ma = bool(hass.config_entries.async_entries("music_assistant", include_disabled=False))
    if has_ma and not own_subentries(hass, MA_SUBENTRY):
        connection_issue(hass, MA_SUBENTRY, "missing")


async def async_connections_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    if hass.data.get(OWNER) is entry:
        from ... import MA_APPLE_KEY
        from .sonos_setup import async_sonos_connections_changed

        hass.data.pop(MA_APPLE_KEY, None)
        _update_issues(hass)
        async_sonos_connections_changed(hass, entry)


def async_detach_connections(hass: HomeAssistant, entry: ConfigEntry) -> None:
    if hass.data.get(OWNER) is entry:
        from ... import MA_APPLE_KEY
        from .sonos_setup import AUTO_ISSUE

        clear_connection_issues(hass)
        connection_issue(hass, SONOS_SUBENTRY, issue_id=AUTO_ISSUE)
        hass.data.pop(OWNER)
        hass.data.pop(MA_APPLE_KEY, None)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    if hass.data.get(DOMAIN):  # scripts are registered once per run
        return True
    hass.data[DOMAIN] = True
    await async_setup_server(hass)
    files = await hass.async_add_executor_job(lambda: sorted((Path(__file__).parent / "frontend").glob("*.js")))
    await async_serve(hass, [(f"/{DOMAIN}/{f.name}", f) for f in files], LAZY)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    # The scripts stay registered until the next restart (HA cannot unregister them).
    return True
