"""The markers yadash-edit.js needs in the generated dashboard: Home pop-up cards found by their key (type|entity, ws._popup_cards),
a room's own cards found by their stored config (or as the only own card of their type), and one camera per room."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

pkey = T.generator.pkey
CAM = {"type": "custom:scrypted-camera-card", "device": "Cam", "name": "Cam"}
MD = {"type": "markdown", "content": "hi"}


def gen():
    s = T.snap(); s["states"]["camera.living_cam"] = T.S("idle")
    s["entities"].append(dict(s["entities"][0], entity_id="camera.living_cam", device_id="d_living"))
    for e in ("sensor.home_power", "sensor.price"): s["states"][e] = T.S("1")
    opts = T.options.migrate_options({"home": {"power": {"home_power": "sensor.home_power", "price": "sensor.price"}},
                                      "rooms": {"living": {"camera_card": CAM, "extra_cards": [MD]}}})
    pops = {}
    def find(x):
        if isinstance(x, dict):
            if x.get("type") == "custom:popup-card" and isinstance(x.get("hash"), str): pops[x["hash"]] = x
            for v in x.values(): find(v)
        elif isinstance(x, list):
            for v in x: find(v)
    find(T.gen(opts, s)["config"])
    return pops, opts["rooms"]["living"]["extra_cards"]


def kids(c): return ([c["card"]] if isinstance(c.get("card"), dict) else []) + [k for k in c.get("cards") or [] if isinstance(k, dict)]


def test_home_popup_cards_are_found_by_key():   # as classify() in a Home pop-up: each listed key is a card on the page (gets an outline and a resize grip)
    pop = gen()[0]["#power"]; cards = pop["cards"]
    if cards and cards[0].get("type") == "vertical-stack": cards = cards[0]["cards"]
    keys = {pkey(c) for c in cards}; got = set()
    def walk(c):
        holds = lambda x: isinstance(x, dict) and ((x is not c and pkey(x) in keys) or any(holds(y) for y in x.get("cards") or []) or holds(x.get("card")))
        if pkey(c) in keys and not any(holds(y) for y in c.get("cards") or []): got.add(pkey(c)); return
        for y in kids(c): walk(y)
    for c in pop["cards"]: walk(c)
    assert keys and got == keys


def test_room_own_cards_are_found_and_camera_shown_once():   # as classify() in a room pop-up: the own cards (camera card too) by their stored config
    pops, own = gen(); pop = pops["#room-living"]; found = []
    same = lambda a, b: json.dumps(a, sort_keys=True) == json.dumps(b, sort_keys=True)
    def walk(c):
        if c.get("type") in ("conditional", "vertical-stack", "horizontal-stack", "grid"): [walk(y) for y in kids(c)]; return
        i = next((j for j, a in enumerate(own) if same(a, c)), -1)
        if i < 0 and [a.get("type") for a in own].count(c.get("type")) == 1: i = [a.get("type") for a in own].index(c.get("type"))
        if i >= 0: found.append(i)
    for c in pop["cards"]: walk(c)
    assert sorted(found) == list(range(len(own)))
    assert "picture-entity" not in json.dumps(pop)   # the own camera card replaces the auto-detected camera (no camera twice)
