"""rooms.<r>.actions[entity] = {tap, hold} (the card editor): the room pop-up card of that entity gets that tap_action / hold_action."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402
from test_yadash_room_sizes import pop  # noqa: E402


def find(cards, ent):
    for c in cards:
        if not isinstance(c, dict): continue
        if c.get("entity") == ent and c.get("type") not in ("heading", "grid"): return c
        x = find(c.get("cards") or [], ent) or (find([c["card"]], ent) if isinstance(c.get("card"), dict) else None)
        if x: return x
    return None


def test_tap_and_hold_follow_the_choice():
    c = find(pop({"actions": {"light.living_all": {"tap": "more-info", "hold": "toggle"}}}), "light.living_all")
    assert c["tap_action"] == {"action": "more-info"} and c["hold_action"] == {"action": "toggle"}


def test_no_choice_changes_nothing():
    assert pop({"actions": {}}) == pop({})


def test_names_follow_the_entity_name():   # 2026-12-10: a lock renamed "Slot" showed "Voordeur Slot Slot" (device + entity name)
    s = T.snap()
    for e in s["entities"]:
        if e["entity_id"] == "switch.living_plug": e["name"] = "Coffee"   # registry name, not yet in the state's friendly_name
    pop = str(T.popups(T.gen({}, s))["#room-living"])
    assert "'Coffee'" in pop and "'Plug'" not in pop


def test_entity_rename_rebuilds_the_dashboard():   # a rename showed only after a restart
    src = (Path(__file__).parent.parent / "custom_components/yadash/__init__.py").read_text()
    assert '"platform", "name"}' in src


CAM = {"type": "custom:scrypted-camera-card", "device": "D", "name": "Cam", "view_layout": {"yadash_id": "cam1"}}


def _parts(o):
    import json
    v = T.gen(o, T.snap())["config"]
    return next(x for x in json.loads(json.dumps(v))["views"][0]["sections"][0]["cards"] if x.get("hash") == "#room-living")["cards"]


def test_own_camera_gets_its_own_group():   # 2026-12-10: a half-width camera card joined the devices' grid and showed inside Devices
    T.gen({"rooms": {"living": {"extra_cards": [CAM]}}}, T.snap())
    rp = T.gen({"rooms": {"living": {"extra_cards": [CAM]}}}, T.snap())["room_parts"]["living"]
    assert any(p["key"] == "cameras" and "custom:scrypted-camera-card|" in p["ids"] for p in rp)


def test_own_card_shows_in_a_switched_off_group():   # Cameras switched off: the card you added still shows
    rp = T.gen({"rooms": {"living": {"extra_cards": [CAM], "hidden_parts": ["cameras"]}}}, T.snap())["room_parts"]["living"]
    assert any("custom:scrypted-camera-card|" in p["ids"] for p in rp)


def test_own_card_placed_next_to_a_device():   # edit mode: the camera dropped after the plug, in the Switches group
    o = {"rooms": {"living": {"extra_cards": [CAM], "own_place": {"cam1": {"part": "switches", "ref": "switch.living_plug", "after": True}}}}}
    rp = T.gen(o, T.snap())["room_parts"]["living"]
    sw = next(p for p in rp if p["key"] == "switches")
    assert "custom:scrypted-camera-card|" in sw["ids"] and not any(p["key"] == "cameras" for p in rp)
    cfg = str(T.gen(o, T.snap())["config"]); assert "'_place'" not in cfg and "'_own'" not in cfg
