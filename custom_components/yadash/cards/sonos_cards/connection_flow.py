"""Admin settings for the connections owned by the bundled Sonos cards."""
from __future__ import annotations

import asyncio
from dataclasses import asdict, replace

import voluptuous as vol

from homeassistant.config_entries import SOURCE_RECONFIGURE, ConfigSubentryFlow
from homeassistant.helpers import entity_registry as er, selector as sel

from .connections import (
    MA_SUBENTRY, OWNER, SONOS_SUBENTRY, TRANSFER_LOCK, MaConnection, SonosBinding,
    SonosConnection, SonosIdentityError, connection_issue, valid_sonos_uid,
)
from .ma_api import DEFAULT_STREAM_PORT, MaUnavailable, async_probe_ma
from .setup_discovery import available_players, registered_ma_url, registered_sonos_address, sonos_player_name
from .sonos_setup import remember_sonos


class _ConnectionFlow(ConfigSubentryFlow):
    async def async_step_reconfigure(self, user_input=None):
        return await self.async_step_user(user_input)

    def _active(self):
        return self.hass.data.get(OWNER) is self._get_entry()

    def _form(self, fields, error=None, *, last_step=None):
        return self.async_show_form(
            step_id="reconfigure" if self.source == SOURCE_RECONFIGURE else "user",
            data_schema=vol.Schema(fields), errors={"base": error} if error else {},
            last_step=last_step,
        )

    def _save(self, title, data, unique_id, previous=None):
        entry = self._get_entry()
        if not self._active():
            return self.async_abort(reason="unavailable")
        if previous is not None:
            subentry_id, before = previous
            sub = entry.subentries.get(subentry_id)
            if sub is None or sub.data != before or sub.subentry_type != self.handler[1]:
                return self.async_abort(reason="changed")
            result = self.async_update_and_abort(entry, sub, title=title, data=data, unique_id=unique_id)
        else:
            if any(sub.subentry_type == self.handler[1] and (
                sub.unique_id == unique_id or self.handler[1] == MA_SUBENTRY
            ) for sub in entry.subentries.values()):
                return self.async_abort(reason="already_configured")
            result = self.async_create_entry(title=title, data=data, unique_id=unique_id)
        connection_issue(self.hass, self.handler[1])
        return result

    def _existing(self):
        if self.source != SOURCE_RECONFIGURE:
            return None, {}
        sub = self._get_reconfigure_subentry()
        if sub.subentry_type != self.handler[1]:
            return None, {}
        return sub.subentry_id, dict(sub.data)


class MusicAssistantConnectionFlow(_ConnectionFlow):
    """Authorize a dedicated MA token and verify its server and account."""

    async def async_step_user(self, user_input=None):
        if not self._active():
            return self.async_abort(reason="unavailable")
        subentry_id, old = self._existing()
        if self.source == SOURCE_RECONFIGURE and not subentry_id:
            return self.async_abort(reason="changed")
        sources = {entry.entry_id: (entry, players) for entry, players in available_players(self.hass, "music_assistant")}
        if not sources:
            return self._form({}, "no_server")
        selected = getattr(self, "_selected_server", None)
        if selected not in sources:
            if len(sources) == 1 and not old.get("entry_id"):
                selected = next(iter(sources))
            else:
                options = [
                    {"value": entry.entry_id, "label": f"{entry.title} ({players[0].entity_id})"}
                    for entry, players in sources.values()
                ]
                saved = old.get("entry_id")
                key = vol.Required("server", default=saved) if saved in sources else vol.Required("server")
                fields = {key: sel.SelectSelector(sel.SelectSelectorConfig(
                    options=options, mode=sel.SelectSelectorMode.DROPDOWN,
                ))}
                if user_input is None:
                    return self._form(fields, last_step=False)
                selected = user_input.get("server")
                if selected not in sources:
                    return self._form(fields, "invalid_server", last_step=False)
                self._selected_server = selected
                user_input = None

        core, players = sources[selected]
        self._selected_server = selected
        # A saved account belongs to its own server. Changing servers starts with fresh account fields.
        old = old if old.get("entry_id") == selected else {}
        url = old.get("url") or registered_ma_url(self.hass, core, players)
        fields = {
            vol.Required("url", description={"suggested_value": url}) if url else vol.Required("url"): str,
            vol.Required("username", default=old.get("username", "")): str,
            vol.Required("token"): sel.TextSelector(sel.TextSelectorConfig(type=sel.TextSelectorType.PASSWORD)),
            vol.Required("stream_port", default=old.get("stream_port", DEFAULT_STREAM_PORT)): vol.All(int, vol.Range(min=1, max=65535)),
            vol.Optional("provider", default=old.get("provider", "")): str,
        }
        if user_input is None:
            return self._form(fields)
        try:
            candidate = MaConnection(
                url=user_input["url"].strip().rstrip("/"), token=user_input["token"],
                entry_id=core.entry_id, server_id=core.unique_id, username=user_input["username"].strip(),
                stream_port=user_input["stream_port"], provider=user_input.get("provider", "").strip(),
            )
        except (TypeError, ValueError):
            return self._form(fields, "invalid_settings")
        lock = self.hass.data.setdefault(TRANSFER_LOCK, asyncio.Lock())
        if lock.locked():
            return self._form(fields, "transfer_active")
        async with lock:
            try:
                user_id = await async_probe_ma(self.hass, candidate)
            except MaUnavailable:
                return self._form(fields, "identity_or_access")
            except Exception:
                return self._form(fields, "cannot_connect")
            return self._save(
                "Music Assistant", asdict(replace(candidate, user_id=user_id)), candidate.server_id,
                (subentry_id, old) if subentry_id else None,
            )


class SonosConnectionFlow(_ConnectionFlow):
    """Bind the selected registry speaker to its verified LAN endpoint."""

    async def async_step_user(self, user_input=None):
        if not self._active():
            return self.async_abort(reason="unavailable")
        subentry_id, old = self._existing()
        if self.source == SOURCE_RECONFIGURE and not subentry_id:
            return self.async_abort(reason="changed")
        registry = er.async_get(self.hass)
        entity_id = registry.async_get_entity_id("media_player", "sonos", old["uid"]) if subentry_id else None
        fields = {}
        if not subentry_id:
            speakers = {player.entity_id: player
                        for _, players in available_players(self.hass, "sonos") for player in players}
            used = {sub.unique_id for sub in self._get_entry().subentries.values() if sub.subentry_type == SONOS_SUBENTRY}
            unbound = [player for player in speakers.values() if player.unique_id not in used]
            if len(unbound) == 1:
                entity_id = unbound[0].entity_id
            key = vol.Required("entity_id", default=entity_id) if entity_id else vol.Required("entity_id")
            fields[key] = sel.EntitySelector(sel.EntitySelectorConfig(
                filter=[sel.EntityFilterSelectorConfig(integration="sonos", domain="media_player")],
            ))
        target = (er.async_resolve_entity_id(registry, user_input["entity_id"])
                  if user_input is not None and not subentry_id else entity_id)
        speaker = registry.async_get(target) if target else None
        found = registered_sonos_address(self.hass, speaker) if speaker else None
        suggestion = old.get("address") or found
        key = vol.Optional("address", description={"suggested_value": suggestion}) if suggestion else vol.Optional("address")
        fields[key] = str
        if user_input is None:
            return self._form(fields)
        if not speaker or speaker.platform != "sonos" or speaker.domain != "media_player" or speaker.disabled_by:
            return self._form(fields, "invalid_speaker")
        if not valid_sonos_uid(speaker.unique_id):
            return self._form(fields, "invalid_uid")
        address = user_input.get("address", "").strip() or found
        if not address:
            return self._form(fields, "address_not_found")
        try:
            binding = SonosBinding(address, speaker.unique_id)
        except (TypeError, ValueError):
            return self._form(fields, "invalid_address")
        lock = self.hass.data.setdefault(TRANSFER_LOCK, asyncio.Lock())
        if lock.locked():
            return self._form(fields, "transfer_active")
        async with lock:
            for sub in self._get_entry().subentries.values():
                if sub.subentry_type != SONOS_SUBENTRY or sub.subentry_id == subentry_id:
                    continue
                if sub.unique_id == binding.uid:
                    return self.async_abort(reason="already_configured")
                if sub.data.get("address") == binding.address:
                    return self._form(fields, "duplicate_address")
            try:
                client = SonosConnection(binding, {binding.uid})
                await self.hass.async_add_executor_job(client.verify_identity)
            except SonosIdentityError:
                return self._form(fields, "identity_mismatch")
            except Exception:
                return self._form(fields, "cannot_connect")
            current = registry.async_get(target)
            if (not current or current.platform != "sonos" or current.unique_id != binding.uid
                    or current.disabled_by):
                return self._form(fields, "invalid_speaker")
            result = self._save(sonos_player_name(self.hass, current), asdict(binding), binding.uid,
                                (subentry_id, old) if subentry_id else None)
            if result["type"] == "create_entry":
                remember_sonos(self.hass, self._get_entry(), binding.uid)
            return result
