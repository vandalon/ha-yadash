"""App logos: the shipped files are valid SVG, and every default app in the generator has a name to show when its logo is missing."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

DIR = Path(__file__).parent.parent / "custom_components" / "yadash" / "cards" / "sonos_cards" / "frontend" / "app-logos"


def test_shipped_logos_are_svg_with_a_notice():
    files = sorted(DIR.glob("*.svg"))
    assert files and (DIR / "NOTICE.txt").exists()
    assert all(f.read_text().lstrip().startswith("<svg") and f.stat().st_size < 20000 for f in files)


def test_every_default_app_has_text_when_its_logo_is_missing():
    A = T._load("assets")
    for key, _bg, logo, text, _w, _h in A.APP_BG:
        assert text or not logo, key   # an app with a logo also has its name for the fallback


def test_missing_own_cards_are_reported_only_when_used():
    import importlib.util
    spec = importlib.util.spec_from_file_location("yd_const", Path(__file__).parent.parent / "custom_components" / "yadash" / "const.py")
    C = importlib.util.module_from_spec(spec); spec.loader.exec_module(C)
    cards = {"price_bars": "missing", "blind_dual_card": "missing", "front_door_tools": "missing", "camera_tools": "missing", "tts_pill": "bundle"}
    assert C.missing_own_cards(cards, {"mushroom-chips-card"}) == []   # nothing used: no issue
    assert C.missing_own_cards(cards, {"price-bars", "tts-pill"}) == ["price_bars"]   # only the used, missing one
