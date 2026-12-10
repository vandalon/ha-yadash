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
