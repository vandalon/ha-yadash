"""Find connection candidates from Home Assistant's config entries and entity registry."""
from __future__ import annotations

import asyncio
from collections import Counter
from dataclasses import asdict
from urllib.parse import unquote, urlsplit, urlunsplit

from homeassistant.config_entries import ConfigEntry, ConfigEntryState, ConfigSubentryData
from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er

from .connections import SONOS_SUBENTRY, SonosBinding, SonosConnection, valid_sonos_uid

YADASH_SETTINGS = "/config/integrations/integration/yadash"
CONNECTION_GUIDE = "https://github.com/vandalon/ha-yadash/blob/v0.5.3-beta02/docs/SONOS-CONNECTIONS.md"
type SonosCandidate = tuple[er.RegistryEntry, SonosBinding]


def available_players(
    hass: HomeAssistant, domain: str,
) -> list[tuple[ConfigEntry, list[er.RegistryEntry]]]:
    """Return loaded entries with at least one enabled, available native media player."""
    registry = er.async_get(hass)
    found = []
    for entry in hass.config_entries.async_entries(domain, include_disabled=False):
        if entry.state is not ConfigEntryState.LOADED or (domain == "music_assistant" and not entry.unique_id):
            continue
        players = []
        for player in er.async_entries_for_config_entry(registry, entry.entry_id):
            if (player.platform != domain or player.domain != "media_player" or player.disabled_by
                    or (domain == "sonos" and not valid_sonos_uid(player.unique_id))):
                continue
            state = hass.states.get(player.entity_id)
            if state is not None and state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                players.append(player)
        if players:
            found.append((entry, sorted(players, key=lambda player: player.entity_id)))
    return found


def registered_sonos_address(hass: HomeAssistant, player: er.RegistryEntry) -> str | None:
    """Read the exact Sonos device's native configuration URL from the registry."""
    if player.platform != "sonos" or not player.device_id or not valid_sonos_uid(player.unique_id):
        return None
    device = dr.async_get(hass).async_get(player.device_id)
    if (device is None or ("sonos", player.unique_id) not in device.identifiers
            or not _device_matches_entry(device, player.config_entry_id) or not device.configuration_url):
        return None
    try:
        url = urlsplit(device.configuration_url)
        if (url.scheme == "http" and url.hostname and url.port == 1400 and url.path == "/support/review"
                and url.username is None and url.password is None and not url.query and not url.fragment):
            return SonosBinding(url.hostname, player.unique_id).address
    except ValueError:
        return None
    return None


def sonos_player_name(hass: HomeAssistant, player: er.RegistryEntry) -> str:
    """Use the device name for Sonos media entities that have no separate name."""
    device = dr.async_get(hass).async_get(player.device_id) if player.device_id else None
    return (player.name or player.original_name
            or (device.name_by_user or device.name if device else None) or player.entity_id)


def _device_matches_entry(device: dr.DeviceEntry, entry_id: str | None) -> bool:
    if hasattr(device, "config_entry_id"):
        return device.config_entry_id == entry_id
    return entry_id in device.config_entries


def registered_ma_url(hass: HomeAssistant, entry: ConfigEntry, players: list[er.RegistryEntry]) -> str | None:
    """Return one consistent Music Assistant server URL from the Core player device links."""
    devices = dr.async_get(hass)
    addresses = set()
    prefix = "/settings/editplayer/"
    for player in players:
        device = devices.async_get(player.device_id) if player.device_id else None
        url = device.configuration_url if device and _device_matches_entry(device, entry.entry_id) else None
        if not url or any(char.isspace() or char == "\\" or ord(char) < 33 for char in url):
            continue
        try:
            parts = urlsplit(url)
            uid = unquote(parts.fragment.removeprefix(prefix))
            if (parts.scheme in ("http", "https") and parts.hostname and parts.port != 0
                    and parts.username is None and parts.password is None and not parts.query
                    and parts.fragment.startswith(prefix) and ("music_assistant", uid) in device.identifiers):
                addresses.add(urlunsplit((parts.scheme, parts.netloc, parts.path.rstrip("/"), "", "")))
        except ValueError:
            continue
    return next(iter(addresses)) if len(addresses) == 1 else None


def sonos_setup_candidates(hass: HomeAssistant, entry: ConfigEntry | None) -> list[SonosCandidate]:
    """Offer unbound speakers with unambiguous addresses to the administrator."""
    bound = [sub for sub in entry.subentries.values() if sub.subentry_type == SONOS_SUBENTRY] if entry else []
    bound_uids = {sub.unique_id for sub in bound}
    bound_addresses = {sub.data.get("address") for sub in bound}
    candidates = []
    for _, players in available_players(hass, "sonos"):
        for player in players:
            if address := registered_sonos_address(hass, player):
                candidates.append((player, SonosBinding(address, player.unique_id)))
    counts = Counter(binding.address for _, binding in candidates)
    return [(player, binding) for player, binding in candidates
            if counts[binding.address] == 1 and binding.address not in bound_addresses and binding.uid not in bound_uids]


async def async_verify_sonos_candidates(
    hass: HomeAssistant, candidates: list[SonosCandidate], entry: ConfigEntry | None,
) -> list[ConfigSubentryData]:
    """Verify only offered addresses and skip speakers that no longer match their registry entry."""
    slots = asyncio.Semaphore(4)
    current = {player.entity_id: binding for player, binding in sonos_setup_candidates(hass, entry)}

    async def verify(player: er.RegistryEntry, binding: SonosBinding) -> ConfigSubentryData | None:
        if current.get(player.entity_id) != binding:
            return None
        async with slots:
            try:
                speaker = SonosConnection(binding, {binding.uid})
                await hass.async_add_executor_job(speaker.verify_identity)
            except Exception:
                return None
        return {
            "subentry_type": SONOS_SUBENTRY,
            "unique_id": binding.uid,
            "title": sonos_player_name(hass, player),
            "data": asdict(binding),
        }

    results = await asyncio.gather(*(verify(player, binding) for player, binding in candidates))
    current = {binding.uid: asdict(binding) for _, binding in sonos_setup_candidates(hass, entry)}
    return [result for result in results if result and current.get(result["unique_id"]) == result["data"]]


def music_assistant_setup_description(hass: HomeAssistant, *, installed: bool) -> str:
    """Describe optional audio setup without reading addresses or credentials."""
    if not hass.config_entries.async_entries("music_assistant", include_disabled=False):
        return ""
    players = sorted(player.entity_id for _, players in available_players(hass, "music_assistant") for player in players)
    listed = ", ".join(f"`{entity_id}`" for entity_id in players[:5])
    if len(players) > 5:
        listed += f" and {len(players) - 5} more"
    settings = (
        f"[Open YADASH settings]({YADASH_SETTINGS})"
        if installed else "After setup, open **Settings → Devices & services → YADASH**"
    )
    return (
        f"\n\n**Music Assistant players:** {listed or 'none available'}. "
        f"{settings} and add a **Music Assistant connection** with the server URL, username and a dedicated "
        f"token from Music Assistant. [Setup guide]({CONNECTION_GUIDE}#music-assistant)"
    )
