"""Admin settings for the connections owned by the bundled Sonos cards."""
from __future__ import annotations

import asyncio
from dataclasses import asdict, replace

import voluptuous as vol

from homeassistant.config_entries import SOURCE_RECONFIGURE, ConfigSubentryFlow
from homeassistant.helpers import entity_registry as er, selector as sel

from .connections import (
    MA_SUBENTRY, OWNER, SONOS_SUBENTRY, TRANSFER_LOCK, MaConnection, SonosBinding,
    SonosConnection, connection_issue,
)
from .ma_api import DEFAULT_STREAM_PORT, MaUnavailable, async_probe_ma, ma_entry


class _ConnectionFlow(ConfigSubentryFlow):
    async def async_step_reconfigure(self, user_input=None):
        return await self.async_step_user(user_input)

    def _active(self):
        return self.hass.data.get(OWNER) is self._get_entry()

    def _form(self, fields, error=None):
        return self.async_show_form(
            step_id="reconfigure" if self.source == SOURCE_RECONFIGURE else "user",
            data_schema=vol.Schema(fields), errors={"base": error} if error else {},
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
        fields = {
            vol.Required("url", default=old.get("url", "")): str,
            vol.Required("username", default=old.get("username", "")): str,
            vol.Required("token"): sel.TextSelector(sel.TextSelectorConfig(type=sel.TextSelectorType.PASSWORD)),
            vol.Required("stream_port", default=old.get("stream_port", DEFAULT_STREAM_PORT)): vol.All(int, vol.Range(min=1, max=65535)),
            vol.Optional("provider", default=old.get("provider", "")): str,
        }
        if user_input is None:
            return self._form(fields)
        if (core := ma_entry(self.hass)) is None:
            return self._form(fields, "no_server")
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
        fields = {vol.Required("address", default=old.get("address", "")): str}
        if not subentry_id:
            fields[vol.Required("entity_id")] = sel.EntitySelector(sel.EntitySelectorConfig(
                filter=[sel.EntityFilterSelectorConfig(integration="sonos", domain="media_player")],
            ))
        if user_input is None:
            return self._form(fields)
        registry = er.async_get(self.hass)
        target = (registry.async_get_entity_id("media_player", "sonos", old["uid"])
                  if subentry_id else user_input["entity_id"])
        speaker = registry.async_get(target) if target else None
        if not speaker or speaker.platform != "sonos" or speaker.domain != "media_player" or speaker.disabled_by:
            return self._form(fields, "invalid_target")
        try:
            binding = SonosBinding(user_input["address"].strip(), speaker.unique_id)
        except (TypeError, ValueError):
            return self._form(fields, "invalid_target")
        lock = self.hass.data.setdefault(TRANSFER_LOCK, asyncio.Lock())
        if lock.locked():
            return self._form(fields, "transfer_active")
        async with lock:
            try:
                client = SonosConnection(binding, {binding.uid})
                await self.hass.async_add_executor_job(client.verify_identity)
            except Exception:
                return self._form(fields, "cannot_connect")
            if registry.async_get_entity_id("media_player", "sonos", binding.uid) != target:
                return self._form(fields, "invalid_target")
            if any(s.subentry_type == SONOS_SUBENTRY and s.subentry_id != subentry_id
                   and s.data.get("address") == binding.address for s in self._get_entry().subentries.values()):
                return self._form(fields, "invalid_target")
            return self._save(speaker.name or speaker.original_name or target, asdict(binding), binding.uid,
                              (subentry_id, old) if subentry_id else None)
