"""Album art cache (cards/sonos_cards/art_cache.py): the url allow list (no open proxy) and the size limit (oldest-used files go first)."""
import os
import re
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parent.parent)]
import pytest  # noqa: E402
import ha_stub  # noqa: E402

pytest.importorskip("voluptuous")   # the CI runner has no Home Assistant deps

A = ha_stub.load("custom_components.yadash.cards.sonos_cards.art_cache")
ROOT = Path(__file__).parent.parent / "custom_components/yadash/cards/sonos_cards"


def test_allowed_art_sources():
    ok = ["https://is1-ssl.mzstatic.com/image/thumb/Music/v4/a/cover.jpg/1000x1000bb.jpg", "https://i.scdn.co/image/ab67616d0000b273",
          "https://resources.tidal.com/images/a/b/640x640.jpg", "https://e-cdns-images.dzcdn.net/images/cover/x/500x500.jpg",
          "/api/media_player_proxy/media_player.woonkamer?token=abc&cache=123", "/api/image_proxy/image.x?token=1"]
    for u in ok: assert A.allowed(u) is None, u
    assert A.allowed("http://192.168.1.5:8095/imageproxy?path=x", ["http://192.168.1.5:8095"]) is None   # Music Assistant's own image proxy


def test_no_open_proxy():
    bad = ["https://evil.example.com/a.jpg", "http://is1-ssl.mzstatic.com/a.jpg", "https://mzstatic.com.evil.com/a.jpg", "https://evilmzstatic.com/a.jpg",
           "https://user:pw@is1-ssl.mzstatic.com/a.jpg", "/api/states", "/api/media_player_proxy/../states", "//evil.com/api/media_player_proxy/x",
           "javascript:alert(1)", "file:///etc/passwd", "http://192.168.1.5:8095/api", "http://192.168.1.6:8095/imageproxy?x", "https://x.mzstatic.com/" + "a" * 3000, None]
    for u in bad: assert A.allowed(u, ["http://192.168.1.5:8095"]) is not None, u


def test_cache_key_ignores_the_rotating_token():
    a = A.cache_key("/api/media_player_proxy/media_player.x?token=one&cache=abc", 300)
    assert a == A.cache_key("/api/media_player_proxy/media_player.x?token=two&cache=abc", 300)
    assert a != A.cache_key("/api/media_player_proxy/media_player.x?token=two&cache=def", 300)
    assert a != A.cache_key("/api/media_player_proxy/media_player.x?token=one&cache=abc", 600)
    assert A.cache_key("/api/media_player_proxy/media_player.x?token=one", 300) is None   # no image hash: the picture behind it changes


def test_sizes_and_types():
    assert [A.snap_size(x) for x in (0, None, "x", 44, 100, 101, 640, 5000)] == [0, 0, 0, 100, 100, 200, 1000, 1000]
    assert A.apple_size("https://a.mzstatic.com/image/thumb/M/v4/c.jpg/1000x1000bb.jpg", 200).endswith("/200x200bb.jpg")
    assert A.sniff(b"\xff\xd8\xff\xe0rest") == "image/jpeg" and A.sniff(b"\x89PNG\r\n") == "image/png"
    assert A.sniff(b"<html>") is None and A.sniff(b"RIFF1234WAVE") is None


def test_size_limit_removes_the_oldest_used_first(tmp_path):
    d = str(tmp_path)
    for i in range(10):
        p = os.path.join(d, f"f{i}"); Path(p).write_bytes(b"x" * 1000); os.utime(p, (1000 + i, 1000 + i))
    Path(d, ".key").write_text("k" * 32)
    os.utime(os.path.join(d, "f0"), (5000, 5000))   # used just now: stays
    left = A.evict(d, 5000)
    names = sorted(os.listdir(d))
    assert left <= 4500 and ".key" in names and "f0" in names
    assert "f1" not in names and "f9" in names
    assert A.evict(d, 100000) == left   # under the limit: nothing goes


def test_view_checks_the_key_and_js_hosts_match():
    src = (ROOT / "art_cache.py").read_text()
    assert "requires_auth = False" in src and "hmac.compare_digest" in src and "async_add_executor_job(write_file" in src
    js = (ROOT / "frontend/advanced-media-card.js").read_text()
    hosts = re.search(r"https:\\/\\/\(\[\\w-\]\+\\.\)\*\((.+?)\)\\/\)/i", js).group(1).replace("\\.", ".").split("|")
    assert sorted(hosts) == sorted(A.ALLOWED_HOSTS)
    assert js.count("window.yadashArt = window.yadashArt ||") == 1 and "window.yadashArt = window.yadashArt ||" in (ROOT / "frontend/sonos-favorites.js").read_text()


def test_tricky_urls_are_refused():   # round 25: a backslash made the host check and the browser read different hosts (open redirect)
    bad = ["https://example.com\\.mzstatic.com/x.jpg", "https://example.com%5C.mzstatic.com/x.jpg", "https://a.mzstatic.com@evil.com/x.jpg",
           "https://evil.com#@a.mzstatic.com/x.jpg", "https://a.mzstatic.com/x.jpg\n", "https://a.mzstatic.com/x y.jpg", "https://\u0430.mzstatic.com/x.jpg",
           "https://xn--80a.mzstatic.com\t/x.jpg", "/api/media_player_proxy\\..\\states", "http://192.168.1.5:8095@evil.com/imageproxy"]
    for u in bad: assert A.allowed(u, ["http://192.168.1.5:8095"]) is not None, u


def test_redirect_only_to_allowed_urls():
    src = (ROOT / "art_cache.py").read_text()
    assert "if allowed(u, ma) is not None: return web.Response(status=404)" in src and "return _away(u)" not in src


def test_ma_image_proxy_goes_through_the_cache():
    js = (ROOT / "frontend/sonos-favorites.js").read_text()
    assert "https?:\\/\\/[\\w.-]+(:\\d+)?\\/imageproxy" in js


def test_usage_and_clear(tmp_path):   # Settings > General: "Album art cache now: x MB, n covers" and Clear
    d = str(tmp_path)
    for i in range(3): Path(d, f"c{i}").write_bytes(b"x" * 100)
    Path(d, ".key").write_text("k" * 32); Path(d, "c9.tmp").write_bytes(b"x" * 50)
    assert A.usage(d) == (300, 3)
    A.clear(d)
    assert A.usage(d) == (0, 0) and Path(d, ".key").exists()
    assert A.usage(str(tmp_path / "missing")) == (0, 0)
    js = (ROOT / "frontend/advanced-media-card.js").read_text()   # the music card's editor, not YADASH General
    assert "ws({ clear: true })" in js and '"Now: "' in js and 'type: "yadash/art_cache"' in js
    assert "art_cache" not in (ROOT.parent.parent / "frontend/yadash-b-edit-dialogs.js").read_text() and "art_cache_mb" not in (ROOT.parent.parent / "config_flow.py").read_text()


def test_size_limit_values():
    assert [A.clean_mb(x) for x in (0, 1, "100", 5000, 5001, -1, "x", None)] == [0, 1, 100, 5000, None, None, None, None]
    assert A.DEFAULT_MB == 100


def test_limit_is_sent_only_on_leaving_the_field():   # round 27: typing 150 with a pause after the 1 set 1 MB and deleted the covers
    js = (ROOT / "frontend/advanced-media-card.js").read_text()
    a = js.index("window.__amcArtCache = h => {"); b = js.index("class AdvancedMediaCardEditor", a); ed = js[a:b]   # shared by the card editor and YADASH edit mode's player dialog
    assert 'f.addEventListener("focusout", send)' in ed and 'e.key === "Enter"' in ed and "setTimeout" not in ed
    assert "Saved for all music cards." in ed and "Cancel does not undo it" in ed


def test_yadash_player_dialog_shows_the_cache_part():   # YADASH edit mode opens its own dialog, not the card editor
    js = (ROOT.parent.parent / "frontend/yadash-b-edit-dialogs.js").read_text()
    assert "window.__amcArtCache(hass())" in js
    assert "this._ab = window.__amcArtCache(this._hass)" in (ROOT / "frontend/advanced-media-card.js").read_text()


def test_art_access_keys_expire_and_refresh(monkeypatch):
    now = [100.0]
    monkeypatch.setattr(A.time, "monotonic", lambda: now[0])
    keys = A.ArtKeys()
    first, ttl = keys.issue_key()
    assert keys.valid_key(first) and ttl == A.ART_KEY_TTL
    assert not keys.valid_key("é")
    now[0] += ttl - 30
    second, _ = keys.issue_key()
    assert first != second and keys.valid_key(first) and keys.valid_key(second)
    now[0] += 31
    assert not keys.valid_key(first) and keys.valid_key(second)


def test_failed_cache_write_still_serves_cover_and_releases_lock(monkeypatch, tmp_path):
    import asyncio
    from types import SimpleNamespace as NS
    from unittest.mock import AsyncMock, Mock

    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.art_cache", websocket_handlers=True)
    async def execute(fn, *args):
        return fn(*args)
    hass = NS(data={}, config_entries=NS(async_entries=lambda _: []), async_add_executor_job=execute)
    view = mod.ArtView(hass, str(tmp_path), "fixture")
    view._fetch = AsyncMock(return_value=b"cover")
    monkeypatch.setattr(mod, "write_file", Mock(side_effect=OSError("disk full")))
    request = NS(query={"k": "fixture", "u": "https://i.scdn.co/image/ab67616d0000b273"})
    response = asyncio.run(view.get(request))
    assert response.body == b"cover"
    assert not view._locks and view._total is None


def test_clear_while_fetching_does_not_restore_the_deleted_cover(tmp_path):
    import asyncio
    from types import SimpleNamespace as NS
    from unittest.mock import Mock
    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.art_cache", websocket_handlers=True)
    async def execute(fn, *args):
        return fn(*args)
    hass = NS(data={}, config_entries=NS(async_entries=lambda _: []), async_add_executor_job=execute)
    view = mod.ArtView(hass, str(tmp_path), "fixture")
    hass.data[mod.DATA] = {"dir": str(tmp_path), "view": view}
    async def fetch(url):
        await mod.ws_art_cache(hass, Mock(), {"clear": True, "id": 1})
        return b"cover"
    view._fetch = fetch
    request = NS(query={"k": "fixture", "u": "https://i.scdn.co/image/ab67616d0000b273"})
    assert asyncio.run(view.get(request)).body == b"cover"
    assert mod.usage(str(tmp_path)) == (0, 0)
