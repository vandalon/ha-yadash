"""HTTP view: /api/camera_tools/snapshot/<camera entity>: the latest good snapshot, with a cache on the HA server.

A fresh picture is fetched from the camera. When that fails, times out or returns a half / black picture, the last
good one (stored in <config>/camera_tools_cache) is served instead, so the dashboard never shows a broken frame.
Query: cached=1 serves the stored picture at once (when there is one) without asking the camera.
Headers: X-Snapshot-Source (fresh | cached), X-Snapshot-Time (epoch seconds of the picture).
"""
from __future__ import annotations

import asyncio
import logging
import time

from aiohttp import web
from homeassistant.components.camera import async_get_image
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.auth.permissions.const import POLICY_READ

from .snapshot import cache_file, check_image, read_cache, write_cache

_LOGGER = logging.getLogger(__name__)
FETCH_TIMEOUT = 10     # s to wait for the camera
MIN_INTERVAL = 3       # s: requests closer together share the stored picture (several clients, one camera)


class SnapshotView(HomeAssistantView):
    url = "/api/camera_tools/snapshot/{entity_id}"
    name = "api:camera_tools:snapshot"
    requires_auth = True

    def __init__(self, hass: HomeAssistant, directory: str) -> None:
        self._hass, self._dir = hass, directory
        self._locks: dict[str, asyncio.Lock] = {}
        self._last: dict[str, float] = {}

    def _reply(self, data: bytes, ts: float, source: str) -> web.Response:
        ctype = "image/png" if data[:4] == b"\x89PNG" else "image/jpeg"
        if data[:4] == b"RIFF" and data[8:12] == b"WEBP": ctype = "image/webp"
        elif data.startswith((b"GIF87a", b"GIF89a")): ctype = "image/gif"
        return web.Response(body=data, content_type=ctype, headers={
            "Cache-Control": "no-store", "X-Snapshot-Source": source, "X-Snapshot-Time": str(int(ts)),
            "Access-Control-Expose-Headers": "X-Snapshot-Source, X-Snapshot-Time"})

    async def get(self, request: web.Request, entity_id: str) -> web.Response:
        hass = self._hass
        user = request.get("hass_user")
        if not entity_id.startswith("camera.") or hass.states.get(entity_id) is None:
            return web.Response(status=404)
        if user is not None and not user.is_admin and not user.permissions.check_entity(entity_id, POLICY_READ):
            return web.Response(status=403)
        path = cache_file(self._dir, entity_id)
        cached = await hass.async_add_executor_job(read_cache, path)
        if cached and (request.query.get("cached") == "1" or time.time() - self._last.get(entity_id, 0) < MIN_INTERVAL):
            return self._reply(*cached, "cached")
        async with self._locks.setdefault(entity_id, asyncio.Lock()):
            cached = await hass.async_add_executor_job(read_cache, path)   # another request may have just refreshed it
            if cached and time.time() - self._last.get(entity_id, 0) < MIN_INTERVAL:
                return self._reply(*cached, "cached")
            self._last[entity_id] = time.time()
            try:
                image = await async_get_image(hass, entity_id, timeout=FETCH_TIMEOUT)
                reason = await hass.async_add_executor_job(check_image, image.content)
            except (HomeAssistantError, TimeoutError, asyncio.TimeoutError) as err:
                image, reason = None, f"camera error: {err}"
            if image is not None and reason is None:
                try:
                    await hass.async_add_executor_job(write_cache, path, image.content)
                except OSError:
                    _LOGGER.warning("Could not cache the snapshot for %s", entity_id, exc_info=True)
                return self._reply(image.content, time.time(), "fresh")
            _LOGGER.debug("%s: no usable snapshot (%s), serving the stored one", entity_id, reason)
            if cached:
                return self._reply(*cached, "cached")
            return web.Response(status=503, text=f"no snapshot available ({reason})")
