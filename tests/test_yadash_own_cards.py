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


def test_entity_card_becomes_default_card():   # "Entity (default card)" in Add card: the switch gets the card a room gives it
    import json; import test_yadash as T
    out = T.gen({"home": {"popups": {"#weather": {"cards": [{"type": "custom:yadash-entity", "entity": "switch.living_plug"}]}}}})
    txt = json.dumps(out["config"]["views"])
    assert '"type": "custom:yadash-entity"' not in txt.replace('"yadash_from": {"type": "custom:yadash-entity"', "")   # only kept as yadash_from (edit mode finds the stored card by it)
    assert '"entity": "switch.living_plug", "name": "Living Plug"' in txt


def test_car_group_added_entity():   # a car pop-up group (edit mode): an added switch gets its default card in the car's tile grid
    import json; import test_yadash as T
    s = T._with_car(T.snap()); b = "sensor.car_battery"
    out = T.gen({"home": {"ev": {"groups": {b: {"car": ["switch.living_plug"]}}}}}, s)
    grid = next(c for c in T.popups(out)["#ev-model-y"]["cards"] if c.get("type") == "grid")
    assert grid["yadash_group"]["group"] == "car" and "switch.living_plug" in json.dumps(grid["cards"])
