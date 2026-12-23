"""Cache-safe serving of an integration's frontend scripts (identical copy in every integration here, so each stays self-contained).

Every file is auto-loaded as `<url>?v=<sha1 of its content>` (the URL changes whenever the file does). A request whose `v` is the hash of
the file as it is now gets `Cache-Control: public, max-age=31536000, immutable` (no revalidation on later page loads). Any other request
(no `v`, or the hash of an older version) gets `no-cache` (the browser revalidates with ETag, so a changed file is never stale).
"""
from __future__ import annotations

import asyncio
import hashlib
from pathlib import Path

from aiohttp import web
from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant


_IMMUTABLE = "public, max-age=31536000, immutable"


def _view(url: str, path: Path) -> HomeAssistantView:
    seen: list = [None, ""]   # [(mtime_ns, size), hash]: the hash is worked out again only when the file changed

    def current() -> str:
        st = path.stat()
        key = (st.st_mtime_ns, st.st_size)
        if seen[0] != key:
            seen[:] = [key, _hash(path)]
        return seen[1]

    class _File(HomeAssistantView):
        requires_auth = False

        async def get(self, request: web.Request) -> web.StreamResponse:
            v = request.query.get("v") if request is not None else None
            if v:
                try:
                    current_version = await asyncio.get_running_loop().run_in_executor(None, current)
                except FileNotFoundError:
                    return web.Response(status=404, headers={"Cache-Control": "no-store"})
                if v == current_version:
                    return web.FileResponse(path, headers={"Cache-Control": _IMMUTABLE})
            return web.FileResponse(path, headers={"Cache-Control": "no-cache"})

    _File.url = url
    _File.name = "frontend_serve:" + url.strip("/").replace("/", ":")
    return _File()


def _hash(path: Path) -> str:
    return hashlib.sha1(path.read_bytes()).hexdigest()[:8]


async def async_serve(hass: HomeAssistant, files: list[tuple[str, Path]], lazy: set[str] | frozenset[str] = frozenset()) -> None:
    """Serve (url, path) pairs; each is also auto-loaded as an extra JS URL with its content hash, except the file names in `lazy`."""
    for url, path in files:
        hass.http.register_view(_view(url, path))
        if path.name not in lazy:
            add_extra_js_url(hass, f"{url}?v={await hass.async_add_executor_job(_hash, path)}")
