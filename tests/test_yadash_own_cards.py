"""Edit mode: "Edit card" only for third-party custom cards. YADASH's own card types come from the customElements.define calls in its own JS."""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash_edit as E  # noqa: E402

ROOT = Path(__file__).parent.parent / "custom_components" / "yadash"
THIRD = {"sem-system-diagram-card", "mushroom-chips-card", "mushroom-entity-card", "mushroom-light-card", "mushroom-person-card", "mushroom-template-card",
         "trail-map-card", "xiaomi-vacuum-map-card", "ha-bambulab-ams-card", "popup-swipe"}   # HACS cards the generator uses (popup-swipe: an old type, no card)


def test_own_card_types_come_from_our_js():
    own = set(E._load_ws().own_card_types())
    assert {"weather-panel", "price-bars", "alert-glance", "alert-list", "popup-card", "camera-snapshot-card", "sonos-favorites",
            "advanced-media-card", "yadash-room-tile", "yadash-top-power"} <= own
    assert not own & THIRD
    made = set(re.findall(r'"type": "custom:([a-z0-9-]+)"', "".join(p.read_text() for p in (ROOT / "engine").glob("*.py"))))
    missing = {t for t in made - THIRD if t not in own and not t.startswith("yadash-")}   # a generated own card must be in the list (yadash-*: the editor matches the prefix)
    assert not missing, missing


def test_the_dialog_uses_the_list():
    js = (ROOT / "frontend" / "yadash-b-edit-dialogs.js").read_text()
    assert "thirdParty(own.type)" in js and "own_cards" in js and 'startsWith("custom:yadash-")' in js
