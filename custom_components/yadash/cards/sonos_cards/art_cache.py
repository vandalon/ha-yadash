"""Album art cache: covers fetched once by Home Assistant, kept on disk and shared by every browser and phone.

GET /api/yadash/art?u=<cover url>&s=<size in px>&k=<key>. The key comes from the websocket command yadash/art_key (signed-in users only),
expires, and is refreshed by signed-in clients, so the view needs no login header and works in a CSS background or an <img>. Only the art sources of the music cards are fetched
(ALLOWED_HOSTS, Music Assistant's image proxy, Home Assistant's own media player / image proxy): never any other address.
Files live in <config>/yadash_cache/art (not www: not public). Size limit: one value for the server, set in the music card's editor (websocket yadash/art_cache, kept in .storage/sonos_cards.art_cache; default 100 MB, 0 = off);
when it is full, the files used longest ago go first. All disk work runs in the executor.
"""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import io
import logging
import os
import re
import secrets
import time
import weakref
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit

import aiohttp
import voluptuous as vol
from aiohttp import web

from homeassistant.components import websocket_api
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

_LOGGER = logging.getLogger(__name__)

ART_KEY_TTL = 1800
ART_KEY_REFRESH = 120
DEFAULT_MB = 100
MAX_MB = 5000
STORE_KEY = "sonos_cards.art_cache"   # {"mb": n} in <config>/.storage
MAX_FILE = 8 * 1024 * 1024   # a cover bigger than this is not an album cover
SIZES = (100, 200, 300, 600, 1000)   # asked sizes snap to these, so the cards share files
FETCH_TIMEOUT = 15
# the cover hosts the music cards use: Apple Music / iTunes, Spotify, Tidal, Deezer, YouTube Music, Last.fm, TheAudioDB, fanart.tv, Cover Art Archive
ALLOWED_HOSTS = ("mzstatic.com", "scdn.co", "spotifycdn.com", "tidal.com", "dzcdn.net", "ytimg.com", "ggpht.com", "googleusercontent.com",
                 "lastfm.freetls.fastly.net", "theaudiodb.com", "fanart.tv", "coverartarchive.org", "archive.org")
LOCAL_PATHS = ("/api/media_player_proxy/", "/api/image_proxy/")   # Home Assistant's own proxies (the entity's access token is in the url)
_IMG = ((b"\xff\xd8\xff", "image/jpeg"), (b"\x89PNG", "image/png"), (b"GIF8", "image/gif"), (b"RIFF", "image/webp"))
DATA = "yadash_art_cache"


def cache_mb(hass: HomeAssistant) -> int:
    """The size limit: one value for the whole server, set in the music card's editor (stored by the Sonos cards part, STORE_KEY)."""
    v = (hass.data.get(DATA) or {}).get("mb")
    return DEFAULT_MB if v is None else v


def clean_mb(v: Any) -> int | None:
    """A size from the card editor: a whole number of MB, 0 .. MAX_MB; None if it is not one."""
    try: v = int(v)
    except (TypeError, ValueError): return None
    return v if 0 <= v <= MAX_MB else None


def snap_size(s: Any) -> int:
    """The asked size, rounded up to one of SIZES (0 or nonsense: the original size)."""
    try: s = int(s)
    except (TypeError, ValueError): return 0
    if s <= 0: return 0
    return next((x for x in SIZES if x >= s), SIZES[-1])


def ma_bases(hass: HomeAssistant) -> list[str]:
    """Music Assistant server addresses (its image proxy serves local files and provider art)."""
    return [str((e.data or {}).get("url") or "").rstrip("/") for e in hass.config_entries.async_entries("music_assistant") if (e.data or {}).get("url")]


def allowed(u: str, ma: list[str] | tuple = ()) -> str | None:
    """None if the url may be fetched, else why not. https on an art host, Music Assistant's /imageproxy, or Home Assistant's own proxy path."""
    if not isinstance(u, str) or len(u) > 2048: return "bad url"
    if "\\" in u or "@" in u or any(ord(c) < 33 or ord(c) > 126 for c in u): return "bad character in url"   # backslash, user info, spaces, control and non-ASCII characters: browsers and parsers disagree on those
    if u.startswith("/"):
        p = urlsplit(u)
        return None if not p.netloc and any(p.path.startswith(x) for x in LOCAL_PATHS) and ".." not in p.path else "not an art path"
    p = urlsplit(u)
    if p.username or p.password: return "credentials in url"
    if not re.fullmatch(r"[A-Za-z0-9.-]+(:\d{1,5})?", p.netloc or ""): return "bad host"
    try:   # the same parse as aiohttp (yarl) must give the same host, else the fetch could go somewhere else
        from yarl import URL
    except ImportError:   # only on a test machine without Home Assistant
        URL = None
    try:
        if isinstance(URL, type) and (URL(u).host or "").lower() != (p.hostname or "").lower(): return "host differs"
    except ValueError:
        return "bad url"
    for b in ma:
        q = urlsplit(b)
        if q.netloc and p.scheme == q.scheme and p.netloc == q.netloc and p.path.startswith("/imageproxy"): return None
    if p.scheme != "https" or not p.hostname: return "not https"
    h = p.hostname.lower().rstrip(".")
    return None if any(h == d or h.endswith("." + d) for d in ALLOWED_HOSTS) else "host not allowed"


def cache_key(u: str, size: int) -> str | None:
    """The file name for a cover at a size; None = not cacheable. Home Assistant's proxy: path + its image hash (cache=), without the token
    that changes every few minutes (no hash: the picture behind the url changes, so it is not kept)."""
    if u.startswith(LOCAL_PATHS):
        p = urlsplit(u); q = dict(parse_qsl(p.query))
        if not q.get("cache"): return None
        u = p.path + "?" + urlencode({"cache": q["cache"]})
    return hashlib.sha256(f"{u}|{size}".encode()).hexdigest()[:40]


def sniff(data: bytes) -> str | None:
    """The image type from the first bytes (the server's Content-Type is not trusted)."""
    for magic, t in _IMG:
        if data.startswith(magic) and (t != "image/webp" or data[8:12] == b"WEBP"): return t
    return None


def apple_size(u: str, size: int) -> str:
    """Apple covers are made at any size by the url: ask that size instead of resizing here."""
    return re.sub(r"(mzstatic\.com/image/thumb/.+/)\d+x\d+(bb\.\w+)$", rf"\g<1>{size}x{size}\g<2>", u) if size else u


def resize(data: bytes, size: int) -> bytes:
    """Smaller copy (longest side = size) when Pillow is there and the cover is bigger; else the original. Runs in the executor."""
    if not size: return data
    try:
        from PIL import Image
        im = Image.open(io.BytesIO(data))
        if max(im.size) <= size: return data
        im.thumbnail((size, size))
        out = io.BytesIO()
        if im.mode in ("RGBA", "LA", "P"): im.save(out, "PNG", optimize=True)
        else: im.convert("RGB").save(out, "JPEG", quality=85)
        return out.getvalue()
    except Exception:  # noqa: BLE001
        return data


def read_file(path: str) -> bytes | None:
    """The cached cover; marks it as used now (for the oldest-used-first clean-up)."""
    try:
        with open(path, "rb") as f: data = f.read()
        os.utime(path, None)
        return data
    except OSError:
        return None


def write_file(directory: str, name: str, data: bytes) -> None:
    os.makedirs(directory, exist_ok=True)
    tmp = os.path.join(directory, name + ".tmp")
    with open(tmp, "wb") as f: f.write(data)
    os.replace(tmp, os.path.join(directory, name))


def evict(directory: str, max_bytes: int) -> int:
    """Delete the files used longest ago until the folder is at most max_bytes (down to 90 %, so it does not run on every write). Returns the bytes left."""
    try:
        files = [(e.stat().st_mtime, e.stat().st_size, e.path) for e in os.scandir(directory) if e.is_file() and not e.name.startswith(".")]
    except OSError:
        return 0
    total = sum(s for _, s, _ in files)
    if total <= max_bytes: return total
    goal = max_bytes * 0.9
    for _, s, p in sorted(files):
        if total <= goal: break
        try: os.remove(p); total -= s
        except OSError: pass
    return total


def _away(u: str, ma: list[str] | tuple = ()) -> web.Response:
    """Send the browser to the cover itself: only a url that passes the allow list again (never an open redirect)."""
    if allowed(u, ma) is not None: return web.Response(status=404)
    return web.Response(status=302, headers={"Location": u, "Cache-Control": "no-store"})


class ArtKeys:
    def __init__(self, key: str | None = None) -> None:
        self._key = key or secrets.token_hex(16)
        self._expires = time.monotonic() + ART_KEY_TTL
        self._previous: tuple[str, float] | None = None

    def issue_key(self) -> tuple[str, int]:
        now = time.monotonic()
        if self._expires - now <= ART_KEY_REFRESH:
            self._previous = (self._key, self._expires)
            self._key = secrets.token_hex(16)
            self._expires = now + ART_KEY_TTL
        return self._key, int(self._expires - now)

    def valid_key(self, value: str) -> bool:
        now = time.monotonic()
        keys = [(self._key, self._expires), *([self._previous] if self._previous else [])]
        return any(now < end and hmac.compare_digest(value.encode(), key.encode()) for key, end in keys)

class ArtView(HomeAssistantView):
    url = "/api/yadash/art"
    name = "api:yadash:art"
    requires_auth = False   # the key (from a signed-in websocket) is the check: a CSS background cannot send a login header

    def __init__(self, hass: HomeAssistant, directory: str, key: str | None = None) -> None:
        self._hass, self._dir = hass, directory
        self.keys = ArtKeys(key)
        self._locks = weakref.WeakValueDictionary()
        self._writes = asyncio.Lock()
        self._generation = 0
        self._total: int | None = None

    async def get(self, request: web.Request) -> web.StreamResponse:
        hass, q = self._hass, request.query
        if not self.keys.valid_key(q.get("k", "")): return web.Response(status=403)
        u, size = q.get("u", ""), snap_size(q.get("s"))
        ma = ma_bases(hass); why = allowed(u, ma)
        if why: return web.Response(status=403, text=why)
        mb = cache_mb(hass)
        name = cache_key(u, size)
        if not mb or not name: return _away(u, ma)   # cache off / not cacheable: the browser loads the cover itself
        generation = self._generation
        path = os.path.join(self._dir, name)
        data = await hass.async_add_executor_job(read_file, path)
        if data is None:
            async with self._locks.setdefault(name, asyncio.Lock()):
                data = await hass.async_add_executor_job(read_file, path)   # another request may have fetched it meanwhile
                if data is None:
                    data = await self._fetch(apple_size(u, size))
                    if data is None: return _away(u, ma)
                    data = await hass.async_add_executor_job(resize, data, size)
                    await self._store(name, data, generation)
        return web.Response(body=data, content_type=sniff(data) or "application/octet-stream",
                            headers={"Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"})

    async def _store(self, name, data, generation):
        async with self._writes:
            mb = cache_mb(self._hass)
            if not mb or generation != self._generation: return
            try:
                await self._hass.async_add_executor_job(write_file, self._dir, name, data)
                if self._total is not None: self._total += len(data)
                if self._total is None or self._total > mb * 1024 * 1024:
                    self._total = await self._hass.async_add_executor_job(evict, self._dir, mb * 1024 * 1024)
            except OSError:
                _LOGGER.warning("Could not cache the album cover", exc_info=True)

    async def _fetch(self, u: str) -> bytes | None:
        """The cover from its source; None when it is not an image or too big."""
        local = u.startswith("/")
        if local:
            from homeassistant.helpers.network import NoURLAvailableError, get_url
            try: u = get_url(self._hass, allow_external=False, allow_cloud=False) + u
            except NoURLAvailableError: return None
        try:
            async with asyncio.timeout(FETCH_TIMEOUT):
                async with async_get_clientsession(self._hass, verify_ssl=not local).get(u, allow_redirects=False) as r:
                    if r.status != 200 or not str(r.headers.get("Content-Type", "")).startswith("image/"): return None
                    if int(r.headers.get("Content-Length") or 0) > MAX_FILE: return None
                    buf = bytearray()
                    async for chunk in r.content.iter_chunked(65536):
                        buf += chunk
                        if len(buf) > MAX_FILE: return None
            data = bytes(buf)
            return data if sniff(data) else None
        except (aiohttp.ClientError, TimeoutError, asyncio.TimeoutError, ValueError) as x:
            _LOGGER.debug("Album art fetch failed: %s", type(x).__name__)
            return None


@websocket_api.websocket_command({vol.Required("type"): "yadash/art_key"})
@websocket_api.async_response
async def ws_art_key(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    view = (hass.data.get(DATA) or {}).get("view")
    if view is None or cache_mb(hass) <= 0:
        connection.send_result(msg["id"], {"key": None, "on": False})
        return
    key, expires_in = view.keys.issue_key()
    connection.send_result(msg["id"], {"key": key, "on": True, "expires_in": expires_in})


def usage(directory: str) -> tuple[int, int]:
    """(bytes, covers) in the cache folder. Runs in the executor."""
    try:
        files = [e.stat().st_size for e in os.scandir(directory) if e.is_file() and not e.name.startswith(".") and not e.name.endswith(".tmp")]
    except OSError:
        return 0, 0
    return sum(files), len(files)


def clear(directory: str) -> None:
    """Delete every cached cover (the key file stays, so cover urls keep working). Runs in the executor."""
    evict(directory, 0)


@websocket_api.websocket_command({vol.Required("type"): "yadash/art_cache", vol.Optional("clear", default=False): bool, vol.Optional("mb"): vol.Coerce(int)})
@websocket_api.async_response
async def ws_art_cache(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The music card editor: how big the cache is now and its size limit. mb: a new limit, clear: true empties it (both admins only)."""
    d = (hass.data.get(DATA) or {}).get("dir")
    admin = bool(connection.user and connection.user.is_admin)
    if not d: connection.send_result(msg["id"], {"bytes": 0, "files": 0, "admin": admin, "on": False}); return
    if "mb" in msg:
        mb = clean_mb(msg["mb"])
        if not admin or mb is None: connection.send_error(msg["id"], "unauthorized" if not admin else "invalid_format", "Only an administrator can change the album art cache" if not admin else "Use a whole number from 0 to %d" % MAX_MB); return
        D = hass.data[DATA]; D["mb"] = mb; await D["store"].async_save({"mb": mb})
        v = D.get("view")
        if v is not None and mb:
            async with v._writes:
                v._total = await hass.async_add_executor_job(evict, d, mb * 1024 * 1024)
    if msg.get("clear"):
        if not admin: connection.send_error(msg["id"], "unauthorized", "Only an administrator can clear the album art cache"); return
        v = hass.data[DATA].get("view")
        if v is None:
            await hass.async_add_executor_job(clear, d)
        else:
            async with v._writes:
                v._generation += 1
                await hass.async_add_executor_job(clear, d)
                v._total = 0
    b, n = await hass.async_add_executor_job(usage, d)
    connection.send_result(msg["id"], {"bytes": b, "files": n, "admin": admin, "on": cache_mb(hass) > 0, "max_mb": cache_mb(hass)})


async def async_setup_art_cache(hass: HomeAssistant) -> None:
    """Once per run (the Sonos cards integration and the YADASH bundle both call it)."""
    if hass.data.get(DATA) is not None: return
    hass.data[DATA] = {}
    directory = hass.config.path("yadash_cache", "art")
    await hass.async_add_executor_job(os.makedirs, directory, 0o777, True)
    from homeassistant.helpers.storage import Store
    store = Store(hass, 1, STORE_KEY)
    mb = clean_mb(((await store.async_load()) or {}).get("mb"))
    if mb is None: mb = DEFAULT_MB
    view = ArtView(hass, directory)
    hass.http.register_view(view)
    websocket_api.async_register_command(hass, ws_art_key)
    websocket_api.async_register_command(hass, ws_art_cache)
    hass.data[DATA] = {"dir": directory, "view": view, "store": store, "mb": mb}
