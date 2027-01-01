"""Verify and backfill Sonos connections when a pre-existing YADASH entry is loaded."""
from __future__ import annotations

import asyncio
from types import MappingProxyType

from homeassistant.config_entries import ConfigEntry, ConfigSubentry, ConfigSubentryData
from homeassistant.const import EVENT_STATE_CHANGED, STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.start import async_at_started

from .connections import OWNER, SONOS_SUBENTRY, TRANSFER_LOCK, connection_issue
from .setup_discovery import (
    SonosCandidate, async_verify_sonos_candidates, available_players, registered_sonos_address,
    sonos_setup_candidates,
)

SETUP_DATA = "sonos_setup"
AUTO_ISSUE = "sonos_automatic_setup"
_JOB = "yadash_sonos_setup_job"


def _policy(entry: ConfigEntry) -> tuple[str, dict[str, str | None]]:
    data = entry.data.get(SETUP_DATA) or {}
    return data.get("mode", "upgrade"), dict(data.get("history", {}))


def _upgrade_targets(entry: ConfigEntry) -> set[str]:
    return set((entry.data.get(SETUP_DATA) or {}).get("upgrade_uids", ()))


@callback
def _capture_upgrade_targets(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Keep the original registry scope even if players are unavailable at startup."""
    data = entry.data.get(SETUP_DATA) or {}
    if data.get("mode", "upgrade") != "upgrade" or "upgrade_uids" in data:
        return
    registry = er.async_get(hass)
    uids = {
        player.unique_id
        for sonos in hass.config_entries.async_entries("sonos", include_disabled=False)
        for player in er.async_entries_for_config_entry(registry, sonos.entry_id)
        if player.platform == "sonos" and player.domain == "media_player" and not player.disabled_by
    }
    hass.config_entries.async_update_entry(entry, data={
        **entry.data, SETUP_DATA: {**data, "mode": "upgrade", "upgrade_uids": sorted(uids)},
    })


def _remember_results(history, requested, verified):
    successful = {result["unique_id"] for result in verified}
    for _, binding in requested:
        history[binding.uid] = None if binding.uid in successful else binding.address


def selected_setup_data(requested, verified):
    """Keep the new installation's explicit selection across future updates."""
    history = {}
    _remember_results(history, requested, verified)
    return {"mode": "selected", "history": history}


@callback
def remember_sonos(hass: HomeAssistant, entry: ConfigEntry, uid: str) -> None:
    """Remember ever-bound UIDs so deleting a connection will not recreate it."""
    mode, history = _policy(entry)
    if uid not in history or history[uid] is not None:
        history[uid] = None
        _store(hass, entry, mode, history)


@callback
def _store(hass: HomeAssistant, entry: ConfigEntry, mode: str, history: dict) -> None:
    settings = {**(entry.data.get(SETUP_DATA) or {}), "mode": mode, "history": history}
    if entry.data.get(SETUP_DATA) != settings:
        hass.config_entries.async_update_entry(entry, data={**entry.data, SETUP_DATA: settings})


@callback
def _add_verified(hass: HomeAssistant, entry: ConfigEntry, verified: list[ConfigSubentryData]) -> None:
    for item in verified:
        hass.config_entries.async_add_subentry(
            entry, ConfigSubentry(**{**item, "data": MappingProxyType(dict(item["data"]))}),
        )


async def async_save_selected_sonos(hass: HomeAssistant, entry: ConfigEntry, requested, options) -> None:
    """Apply the repeat wizard's explicit selection to the current YADASH entry."""
    lock = hass.data.setdefault(TRANSFER_LOCK, asyncio.Lock())
    async with lock:
        verified = await async_verify_sonos_candidates(hass, requested, entry)
        if hass.data.get(OWNER) is not entry or entry.options is not options:
            return
        mode, history = _policy(entry)
        _remember_results(history, requested, verified)
        _store(hass, entry, mode, history)
        _add_verified(hass, entry, verified)


@callback
def _update_repair(hass: HomeAssistant, entry: ConfigEntry, mode: str, history: dict) -> None:
    bound = {sub.unique_id: sub for sub in entry.subentries.values() if sub.subentry_type == SONOS_SUBENTRY}
    available = {player.unique_id: registered_sonos_address(hass, player)
                 for _, players in available_players(hass, "sonos") for player in players}
    outdated = any(uid in available and available[uid] and available[uid] != sub.data.get("address")
                   for uid, sub in bound.items())
    failed = any(address and uid in available and uid not in bound for uid, address in history.items())
    unresolved = mode == "upgrade" and any(
        uid not in history and uid not in bound for uid in available.keys() & _upgrade_targets(entry)
    )
    reason = "failed" if outdated or failed else "missing" if unresolved else None
    connection_issue(hass, SONOS_SUBENTRY, reason, issue_id=AUTO_ISSUE)


class SonosSetup:
    """Coalesce startup and registry events into one, read-only discovery pass."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self.entry = entry
        self._timer = None
        self._task = None
        self._closed = False
        self._pending = False

    @callback
    def schedule(self, _event=None) -> None:
        self._pending = True
        if self._closed or self._timer or self._task:
            return
        self._timer = async_call_later(self.hass, 1, self._start_task)

    @callback
    def _start_task(self, _now) -> None:
        self._timer = None
        self._pending = False
        # A pass with nothing to verify can finish without yielding. Store the task first.
        self._task = self.hass.async_create_background_task(self._run(), "YADASH Sonos connections", eager_start=False)

    async def _run(self) -> None:
        hass, entry = self.hass, self.entry
        try:
            async with hass.data.setdefault(TRANSFER_LOCK, asyncio.Lock()):
                if self._closed or hass.data.get(OWNER) is not entry:
                    return
                mode, history = _policy(entry)
                requested = []
                if mode == "upgrade":
                    targets = _upgrade_targets(entry)
                    requested = [
                        (player, binding) for player, binding in sonos_setup_candidates(hass, entry)
                        if binding.uid in targets and (
                            binding.uid not in history or history[binding.uid] not in (None, binding.address)
                        )
                    ]
                verified = await async_verify_sonos_candidates(hass, requested, entry) if requested else []
                if self._closed or hass.data.get(OWNER) is not entry:
                    return
                mode, history = _policy(entry)
                _remember_results(history, requested, verified)
                _store(hass, entry, mode, history)
                _add_verified(hass, entry, verified)
                _update_repair(hass, entry, mode, history)
        finally:
            self._task = None
            if self._pending:
                self.schedule()

    @callback
    def state_changed(self, event: Event) -> None:
        old, new = event.data.get("old_state"), event.data.get("new_state")
        unavailable = (STATE_UNAVAILABLE, STATE_UNKNOWN)
        if new is None or new.state in unavailable or (old is not None and old.state not in unavailable):
            return
        player = er.async_get(self.hass).async_get(new.entity_id)
        if player and player.platform == "sonos":
            self.schedule()

    @callback
    def close(self) -> None:
        self._closed = True
        if self._timer:
            self._timer()
        if self._task:
            self._task.cancel()


@callback
def async_setup_sonos_backfill(hass: HomeAssistant, entry: ConfigEntry) -> None:
    job = hass.data[_JOB] = SonosSetup(hass, entry)
    _capture_upgrade_targets(hass, entry)
    for sub in entry.subentries.values():
        if sub.subentry_type == SONOS_SUBENTRY and sub.unique_id:
            remember_sonos(hass, entry, sub.unique_id)

    @callback
    def close() -> None:
        job.close()
        if hass.data.get(_JOB) is job:
            hass.data.pop(_JOB)

    @callback
    def media_player_event(data) -> bool:
        return data["entity_id"].startswith("media_player.")

    entry.async_on_unload(close)
    entry.async_on_unload(async_at_started(hass, job.schedule))
    for event_type in (dr.EVENT_DEVICE_REGISTRY_UPDATED, er.EVENT_ENTITY_REGISTRY_UPDATED):
        entry.async_on_unload(hass.bus.async_listen(event_type, job.schedule))
    entry.async_on_unload(hass.bus.async_listen(
        EVENT_STATE_CHANGED, job.state_changed, event_filter=media_player_event,
    ))


@callback
def async_sonos_connections_changed(hass: HomeAssistant, entry: ConfigEntry) -> None:
    for sub in entry.subentries.values():
        if sub.subentry_type == SONOS_SUBENTRY and sub.unique_id:
            remember_sonos(hass, entry, sub.unique_id)
    if job := hass.data.get(_JOB):
        job.schedule()
