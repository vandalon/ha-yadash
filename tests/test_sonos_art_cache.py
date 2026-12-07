"""Album art cache (cards/sonos_cards/art_cache.py): the url allow list (no open proxy) and the size limit (oldest-used files go first)."""
import os
import re
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parent.parent)]
import ha_stub  # noqa: E402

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
