"""Tests for the YADASH engine (pure Python, no Home Assistant needed)."""
import importlib.util
import json
import re
import sys
from pathlib import Path

PKG = Path(__file__).parent.parent / "custom_components" / "yadash" / "engine"
sys.modules.setdefault("hd_engine", type(sys)("hd_engine")).__path__ = [str(PKG)]
def _load(name):
    spec = importlib.util.spec_from_file_location("hd_engine." + name, PKG / (name + ".py"))
    m = importlib.util.module_from_spec(spec); sys.modules["hd_engine." + name] = m; spec.loader.exec_module(m); return m
for n in ("assets", "textwidth", "backgrounds", "discovery", "energy_today", "options", "generator"): globals()[n] = _load(n)


def S(state="off", **attrs): return {"state": state, "attributes": attrs}


def snap():
    st = {
        "light.living": S("on", friendly_name="Living Ceiling", brightness=200, rgb_color=[255, 200, 100]),
        "light.living_lamp": S("off", friendly_name="Living Lamp"),
        "light.living_all": S("on", friendly_name="Living All", entity_id=["light.living", "light.living_lamp"]),
        "binary_sensor.living_motion": S("off", device_class="motion", friendly_name="Living Motion"),
        "binary_sensor.living_door": S("off", device_class="door", friendly_name="Living Door"),
        "sensor.living_temperature": S("21.3", device_class="temperature", unit_of_measurement="°C", friendly_name="Living Temperature"),
        "sensor.living_humidity": S("50", device_class="humidity", unit_of_measurement="%", friendly_name="Living Humidity"),
        "switch.living_plug": S("off", friendly_name="Living Plug"),
        "switch.living_config": S("off", friendly_name="Living Config"),
        "media_player.living_speaker": S("idle", friendly_name="Living Speaker", device_class="speaker"),
        "light.bed": S("off", friendly_name="Bedroom Light"),
        "cover.bed_blind": S("open", friendly_name="Bedroom Blind", current_position=100, supported_features=15),
        "light.hidden": S("off", friendly_name="Hidden"),
        "cover.garden_blind": S("open", friendly_name="Garden Blind"),
        "person.alex": S("home", friendly_name="Alex"), "weather.home": S("sunny"),
        "binary_sensor.smoke": S("off", device_class="smoke", friendly_name="Smoke"),
        "tts.cloud": S("unknown", friendly_name="Cloud TTS"), "conversation.home_assistant": S("unknown", friendly_name="Home Assistant"),
    }
    ents = [{"entity_id": e, "area_id": None, "device_id": "d_" + e.split(".")[1].split("_")[0], "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"} for e in st]
    for e in ents:
        if e["entity_id"] == "switch.living_config": e["entity_category"] = "config"
        if e["entity_id"] == "light.hidden": e["hidden_by"] = "user"; e["area_id"] = "bedroom"
        if e["entity_id"] == "cover.garden_blind": e["device_id"] = None
    return {"states": st, "entities": ents,
            "devices": [{"id": "d_living", "area_id": "living"}, {"id": "d_bed", "area_id": "bedroom"}],
            "areas": [{"area_id": "living", "name": "Living", "icon": "mdi:sofa", "floor_id": "ground"}, {"area_id": "bedroom", "name": "Bedroom", "icon": None, "floor_id": "first"},
                      {"area_id": "attic", "name": "Attic", "icon": None, "floor_id": None}],
            "floors": [{"floor_id": "first", "name": "First", "icon": None, "level": 1}, {"floor_id": "ground", "name": "Ground", "icon": None, "level": 0}]}


def gen(opts=None, s=None):
    s = s or snap()
    return generator.generate(s, options.resolve(s, opts or {}))


def cards(out): return out["config"]["views"][0]["sections"]


def popups(out):
    res = {}
    for c in cards(out)[0]["cards"]:
        c = c.get("card", c)
        if c.get("type") == "custom:popup-card": res[c["hash"]] = c
    return res


SERVICES = {"toggle", "turn_on", "turn_off", "select_source", "media_play_pause", "set_fan_speed", "unlock", "press"}
def ids(x): return {e for e in _ids(x) if e.split(".")[1] not in SERVICES}
def _ids(x): return set(re.findall(r"\b(?:light|switch|sensor|binary_sensor|cover|media_player|person|weather|input_boolean|camera|lock|climate|vacuum)\.[a-z0-9_]+", json.dumps(x)))


def test_discovery_groups_area_entities():
    s = snap()
    r = discovery.room_entities(s, "living", {})
    assert r["light"] == ["light.living", "light.living_lamp"] and r["light_group"] == ["light.living_all"]
    assert r["motion"] == ["binary_sensor.living_motion"] and r["door"] == ["binary_sensor.living_door"]
    assert r["switch"] == ["switch.living_plug"]   # config entities left out
    assert discovery.room_entities(s, "bedroom", {})["light"] == ["light.bed"]   # registry-hidden light left out by default


def test_hidden_extra_order():
    s = snap()
    r = discovery.room_entities(s, "living", {"hidden": ["light.living_lamp"], "extra": ["cover.garden_blind"], "order": ["switch.living_plug"]})
    assert r["light"] == ["light.living"] and r["cover"] == ["cover.garden_blind"]


def test_fresh_install_defaults():
    out = gen()
    P = options.resolve(snap(), {})
    assert [f["name"] for f in P["floors"]] == ["Ground", "First", "Other"]   # floor registry order by level, unassigned areas last
    assert P["rooms"]["living"]["temperature"] == "sensor.living_temperature"
    p = popups(out)
    assert "#room-living" in p and "#room-bedroom" in p and "#room-attic" not in p   # empty area: no room
    tiles = [c["cards"][0] for c in cards(out)[1]["cards"] if c.get("type") == "vertical-stack"]   # a room tile sits in a collapse wrapper (CSS variable, no switch)   # hidden rooms/groups are left out at generation, no conditional on a switch
    assert [t["tap_action"]["navigation_path"] for t in tiles] == ["#room-living", "#room-bedroom"]
    assert out["room_sensors"]["living"]["state"].count("sensor.living_temperature") == 1
    assert set(out["room_sensors"]) == {"living", "bedroom"}
    j = json.dumps(out["config"])
    assert "switch.yadash_hide" not in j and "yadash-fold-f-ground" in j and "sensor.yadash_room" not in j   # collapse = CSS variable, no switch; room tiles have no entities


def test_no_foreign_entities():
    """Everything the dashboard references comes from the snapshot or the integration's own helpers."""
    out = gen()
    known = set(snap()["states"]) | {"sensor.this_device_area"}
    own = {e for e in ids(out["config"]) if e.startswith(("switch.yadash_", "sensor.yadash_"))}
    assert ids(out["config"]) - known - own == set()


def test_room_options():
    out = gen({"rooms": {"living": {"name": "Lounge", "icon": "mdi:tv", "hidden": ["switch.living_plug"], "popup_motion": ["binary_sensor.living_motion"]},
                         "bedroom": {"include": False}}})
    p = popups(out)
    assert p["#room-living"]["name"] == "Lounge" and "#room-bedroom" not in p
    assert "switch.living_plug" not in json.dumps(p["#room-living"])
    assert "#living-color" in p and "#living-lights" in p   # light group -> slider + colour + lights pop-ups


def test_old_use_existing_helpers_option_is_ignored():
    out = gen({"general": {"use_existing_helpers": True}}, snap())   # removed option: old saved options still load
    j = json.dumps(out["config"])
    assert "sensor.alerts_errors" not in j and "sensor.room_" not in j and "use_existing_helpers" not in j


def test_hidden_group_and_collapse_key():
    out = gen({"floors": [{"name": "Ground", "icon": "mdi:home", "floors": ["ground"], "hidden": True}, {"name": "First", "icon": "mdi:home", "floors": ["first"]}]})
    j = json.dumps({k: v for k, v in out["config"].items() if k != "yadash_behaviour"})   # (the dial's player map names rooms by design)
    assert "#room-living" not in j and '"yadash_fold": "f-first"' in j   # hidden group: no tiles, no heading; the others collapse on a heading tap


def test_room_popup_group_folds():   # a group of your own in a room pop-up collapses like a Home group (owner 2026-12-15)
    out = gen({"rooms": {"living": {"extra_cards": [{"type": "heading", "heading": "Mine"}, {"type": "tile", "entity": "switch.living_plug"}]}}})
    found = []
    def walk(o):
        if isinstance(o, dict):
            if o.get("type") == "heading" and o.get("heading") == "Mine": found.append(("head", o.get("tap_action", {}).get("yadash_fold")))
            elif o.get("yadash_fold") and o.get("type") != "heading": found.append(("card", o["yadash_fold"]))
            for v in o.values(): walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(popups(out)["#room-living"])
    assert ("head", "f-room-living-grp-mine") in found and ("card", "f-room-living-grp-mine") in found


def test_similar_group_names_fold_independently_on_home_and_in_rooms():
    def keys(names):
        extra = [c for name in names for c in ({"type": "heading", "heading": name}, {"type": "markdown", "content": name})]
        out = gen({"rooms": {"living": {"extra_cards": extra}}, "home": {"extra_cards": extra}})
        result = []
        for area in (popups(out)["#room-living"], cards(out)[0]["cards"]):
            headings, bodies = {}, {}
            def walk(o):
                if isinstance(o, dict):
                    if o.get("type") == "heading" and o.get("heading") in names:
                        headings[o["heading"]] = o["tap_action"]["yadash_fold"]
                    if o.get("type") == "markdown" and o.get("content") in names:
                        bodies[o["content"]] = o["yadash_fold"]
                    for v in o.values(): walk(v)
                elif isinstance(o, list):
                    for v in o: walk(v)
            walk(area)
            assert headings == bodies and len(set(bodies.values())) == len(names)
            result.append(headings)
        return result
    names = ["Coffee Bar", "Coffee-Bar"]
    assert keys(names) == keys(names[::-1])


def test_away_place_reads_any_tracker_town():   # an iCloud3 tracker has geocoded_location 'Street, Town' but no Companion app sensor: only the distance showed; any tracker's town / address attribute counts (owner 2026-12-16, Aaron)
    BB = sys.modules["hd_engine.bubble"]
    js = BB.geo_css("person.x", {})
    assert "geocod|address" in js and "locality|city|town" in js and js.index("geocod|address") < js.index("' km'")   # every tracker's attributes, before the distance
    assert js.index("geocod|address") < js.index("sensor.yadash_places") < js.index("' km'") and "places || {})['person.x']" in js   # then the town YADASH looked up online (People pop-up setting)
    assert "geocod|address" in json.dumps(gen({}))   # the person cards of a generated dashboard use it


def test_room_popup_group_fold_hides_every_card():   # a full-width group heading: its cards came in a tile grid that was put out card by card, and the fold mark on the grid was lost (owner 2026-12-16, garage "Wash")
    out = gen({"rooms": {"living": {"extra_cards": [{"type": "heading", "heading": "Wash"}, {"type": "custom:ha-appliance-card", "state_entity": "switch.a"}, {"type": "custom:ha-appliance-card", "state_entity": "switch.b"}]}}})
    marks = []
    def walk(o):
        if isinstance(o, dict):
            if o.get("type") == "custom:ha-appliance-card": marks.append(o.get("yadash_fold"))
            for v in o.values(): walk(v)
        elif isinstance(o, list):
            for v in o: walk(v)
    walk(popups(out)["#room-living"])
    assert marks == ["f-room-living-grp-wash"] * 2


def test_adjacent_empty_groups_have_distinct_heading_keys():
    headings = [{"type": "heading", "heading": name} for name in ("Wash", "Dry")]
    out = gen({"rooms": {"living": {"extra_cards": headings}}})
    cards = popups(out)["#room-living"]["cards"]
    assert [c["yadash_part"] for c in cards if c.get("heading") in ("Wash", "Dry")] == ["grp:Wash", "grp:Dry"]


def test_empty_groups_stay_separate_after_a_drag():
    import shutil
    import subprocess
    import pytest
    if not shutil.which("node"): pytest.skip("needs node")
    js = (PKG.parent / "frontend/yadash-edit.js").read_text()
    helpers = "\n".join(js.split(f"// <{k}>", 1)[1].split("\n", 1)[1].split(f"// </{k}>", 1)[0] for k in ("ids", "planParts", "sectionRanges"))
    subprocess.run(["node", "-e", helpers + """
        const PH = "placeholder";
        const parts = [{key:"a",ids:["heading|"]}, {key:"b",ids:["heading|#2"]}, {key:"devices",ids:["tile|switch.x"]}];
        const configs = [{type:"heading",yadash_part:"b"}, {type:"heading",yadash_part:"a"}, {type:"tile",entity:"switch.x"}];
        const ranges = planParts(configs, parts, {}).ranges.map(([start,end,p]) => [start,end,p.key]);
        require("node:assert/strict").deepEqual(ranges, [[0,1,"b"],[1,2,"a"],[2,3,"devices"]]);
    """], check=True)


def test_room_popup_group_heading_is_full_width():   # a heading of your own was a tile cell: an empty group stood next to the motion tiles (owner 2026-12-16, garage "Wash")
    out = gen({"rooms": {"living": {"extra_cards": [{"type": "heading", "heading": "Wash"}]}}})
    hs = []
    def walk(o, in_grid=False):
        if isinstance(o, dict):
            if o.get("type") == "heading" and o.get("heading") == "Wash": hs.append((in_grid, (o.get("grid_options") or {}).get("columns", 12)))
            for k, v in o.items(): walk(v, in_grid or o.get("type") == "grid")
        elif isinstance(o, list):
            for v in o: walk(v, in_grid)
    walk(popups(out)["#room-living"])
    assert hs and all(not g and c in (12, "full") for g, c in hs)


def test_room_popup_hidden_own_group_is_gone():   # the x on a group of your own stored grp:<name> in hidden_parts, but its cards (all your own) stayed (owner 2026-12-16)
    out = gen({"rooms": {"living": {"extra_cards": [{"type": "heading", "heading": "Wash"}, {"type": "tile", "entity": "switch.living_plug", "name": "Mine"}], "hidden_parts": ["grp:Wash"]}}})
    s = json.dumps(popups(out)["#room-living"])
    assert '"Wash"' not in s and '"Mine"' not in s


def test_media_players():
    o = {"media": {"players": [{"entity": "media_player.living_speaker", "type": "music", "room": "living", "hash": "music-living"}]}}
    out = gen(o)
    p = popups(out)
    assert "#music-living" in p
    room = json.dumps(p["#room-living"])
    assert "custom:advanced-media-card" in room and "custom:tts-pill" in room


def _two_players():
    s = snap()
    s["states"]["media_player.living_pod"] = S("playing", friendly_name="Living Pod")
    s["entities"].append({"entity_id": "media_player.living_pod", "area_id": "living", "device_id": None, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    o = {"media": {"players": [{"entity": "media_player.living_speaker", "type": "music", "room": "living"}, {"entity": "media_player.living_pod", "type": "homepod", "room": "living"}]}}
    return s, o


def test_room_carousel_default_and_off():
    """A room with two players gets its own carousel (main first, no select helper: the carousel's own state, the playing
    one shown on load); off = a card per player; one player = no carousel."""
    s, o = _two_players()
    room = popups(gen(o, s))["#room-living"]
    j = json.dumps(room)
    assert j.count('"custom:media-carousel"') == 1 and '"entity": "input_select' not in j
    mc = next(x for x in _walk(room) if x.get("type") == "custom:media-carousel")
    assert [sl["option"] for sl in mc["slides"]] == ["media_player.living_speaker", "media_player.living_pod"]
    assert mc["on_load"][-1] == {"option": "media_player.living_speaker"} and "entity" not in mc
    o2 = {**o, "rooms": {"living": {"carousel": {"enabled": False}}}}
    assert '"custom:media-carousel"' not in json.dumps(popups(gen(o2, s))["#room-living"])
    o3 = {**o, "rooms": {"living": {"carousel": {"players": ["media_player.living_pod", "media_player.living_speaker"], "main": "media_player.living_pod", "behaviour": "manual"}}}}
    mc = next(x for x in _walk(popups(gen(o3, s))["#room-living"]) if x.get("type") == "custom:media-carousel")
    assert [sl["option"] for sl in mc["slides"]] == ["media_player.living_pod", "media_player.living_speaker"] and mc["on_load"] == [{"option": "media_player.living_pod"}]
    one = {"media": {"players": [{"entity": "media_player.living_speaker", "type": "music", "room": "living"}]}}
    assert '"custom:media-carousel"' not in json.dumps(popups(gen(one))["#room-living"])
    out = gen(o, s)   # a slide's tap opens that player's favourites-only pop-up (no player card), never the pop-up that repeats the player
    mc = next(x for x in _walk(popups(out)["#room-living"]) if x.get("type") == "custom:media-carousel")
    taps = {c["tap_action"]["navigation_path"] for sl in mc["slides"] for c in _walk(sl["cards"]) if c.get("type") == "custom:advanced-media-card" and c["tap_action"].get("action") == "navigate"}
    assert taps and all(t.endswith("-remote") for t in taps)
    for t in taps:
        pop = popups(out)[t]
        assert not any(c.get("type") == "custom:advanced-media-card" for c in _walk(pop)) and any(c.get("type") == "custom:sonos-favorites" for c in _walk(pop))


def test_home_carousel_settings_and_migration():
    s, o = _two_players()
    n = lambda x: sum(1 for c in _walk(x) if c.get("type") == "custom:media-carousel")
    out = gen(o, s)   # default Home carousel: the main music player (+ TVs): one player = its card; the room has its own carousel
    assert n(cards(out)) == 1 and n(popups(out)["#room-living"]) == 1
    o2 = {**o, "media": {**o["media"], "carousel": {"players": ["media_player.living_speaker", "media_player.living_pod"]}}}
    out = gen(o2, s)
    mc = [x for x in _walk(cards(out)) if x.get("type") == "custom:media-carousel"]
    assert len(mc) == 2 and [sl["option"] for sl in mc[0]["slides"]] == ["media_player.living_speaker", "media_player.living_pod"]
    v3 = {"media": {"players": [{"entity": "m.a", "type": "music"}, {"entity": "m.tv", "type": "tv"}, {"entity": "m.atv", "type": "apple_tv"}],
                    "main_player": "m.a", "select_entity": "input_select.x", "slide_order": "players"}}
    m = options.migrate_options(v3)["media"]
    assert m["carousel"] == {"main": "m.a", "select_entity": "input_select.x", "players": ["m.a", "m.tv", "m.atv"]} and "main_player" not in m
    assert options.migrate_options(options.migrate_options(v3)) == options.migrate_options(v3)   # idempotent
    hc = options.home_carousel({"players": v3["media"]["players"]})
    assert hc == {"players": ["m.a", "m.atv", "m.tv"], "main": "m.a", "select_entity": None, "behaviour": "playing", "multi": True}
    hp = options.home_carousel({"players": [{"entity": "m.pod", "type": "homepod"}]})   # no music player, TV or Apple TV: the first player is the Main media player
    assert hp["main"] == "m.pod" and hp["players"] == ["m.pod"]


def _walk(x):
    if isinstance(x, dict):
        yield x
        for v in x.values(): yield from _walk(v)
    elif isinstance(x, list):
        for v in x: yield from _walk(v)


def test_top_row_fills_width():
    """The icon tiles at the top of the Home column: 6 = 2 columns each (as before); fewer share the width evenly."""
    def top(o, sn=None):
        cs = cards(gen(o, sn))[0]["cards"]
        return [c for c in cs if c.get("type") in ("custom:weather-icon", "custom:camera-snapshot-card", "horizontal-stack") or (c.get("type") == "custom:bubble-card" and c.get("icon") == "mdi:account-multiple")]
    row = top({})   # people, doors tile, weather: 3 tiles
    assert [c["grid_options"]["columns"] for c in row] == [4, 4]
    s = snap(); s["states"]["camera.door"] = S("idle")
    row = top({"home": {"snapshot_camera": "camera.door"}}, s)
    assert [c["grid_options"]["columns"] for c in row] == [3, 3, 3]   # + camera: 4 tiles


def test_home_popup_cards():
    """Home pop-ups: generated cards hidden / reordered by key (type|entity), own cards added; the Energy pop-up keeps
    its portrait / landscape layouts; untouched = as before."""
    s = snap()
    for e in ("sensor.home_power", "sensor.price"): s["states"][e] = S("1")
    o = {"home": {"power": {"home_power": "sensor.home_power", "price": "sensor.price"}}}
    pop = lambda out, h: next(x for x in _walk(out["config"]) if x.get("type") == "custom:popup-card" and x.get("hash") == h)
    base = pop(gen(o, s), "#power")
    port = base["cards"][0]["cards"]
    keys = [generator.pkey(c) for c in port]
    assert keys[0] == "custom:price-bars|sensor.price" and "energy-distribution|" in keys
    o2 = {"home": {**o["home"], "popups": {"#power": {"hidden": ["custom:price-bars|sensor.price"], "order": ["custom:apexcharts-card|", "custom:power-flow-card-plus|"], "cards": [{"type": "markdown", "content": "x"}]}}}}
    p2 = pop(gen(o2, s), "#power")
    k2 = [generator.pkey(c) for c in p2["cards"][0]["cards"]]
    assert k2 == ["custom:yadash-graph-card|", "energy-distribution|", "markdown|"]   # hidden, moved, own card at the end (stored ApexCharts and Power Flow keys = the graph and the energy card)
    land = p2["cards"][1]["cards"]
    assert [generator.pkey(c) for c in land[0]["cards"]] == ["custom:yadash-graph-card|"] and land[1]["cards"][-1]["type"] == "markdown"
    o3 = {"home": {"popups": {"#weather": {"cards": [{"type": "markdown", "content": "y"}]}}}}
    w = pop(gen(o3, s), "#weather")
    assert w["cards"][-1]["type"] == "markdown" and w["cards"][0]["type"] == "custom:weather-panel"
    o4 = {"home": {**o["home"], "power": {**o["home"]["power"], "price_hours": 12, "graph_hours": 48}}}
    p4 = pop(gen(o4, s), "#power")["cards"][0]["cards"]
    assert p4[0]["after"] == 12 and any(c.get("hours") == 48 and c["type"] == "custom:yadash-graph-card" for c in p4)


def test_tile_indicators():
    """Room tile options: sensors per indicator (empty = found in the room), badge order, alert badge off."""
    s = snap()
    s["states"]["binary_sensor.front_door"] = S("off", device_class="door"); s["states"]["binary_sensor.dog"] = S("off")
    rs = lambda out: out["room_sensors"]["living"]
    base = rs(gen({}, s))
    o = {"rooms": {"living": {"tile_doors": ["binary_sensor.front_door"], "tile_lights": ["light.living"], "pet": ["binary_sensor.dog"], "badge_first": "pet", "tile_alert": False,
                              "appliances": [{"entity": "binary_sensor.living_door", "icon": "mdi:stove", "color": "#ff0000"}]}}}
    out = gen(o, s); r = rs(out)
    assert "binary_sensor.front_door" in r["app_art"] and "mdi:stove" not in r["app_art"] and "ff0000" in r["app_art"].lower().replace("%23", "#")
    assert "['light.living']" in r["state"] and r["alert"] != "0" and "alert" in base and base["alert"] != "0"
    tile = next(x for x in _walk(cards(out)) if (x.get("tap_action") or {}).get("navigation_path") == "#room-living" and x.get("type") == "custom:yadash-room-tile")
    assert tile["pet"] is True and tile["badge_first"] == "pet" and tile["room"] == "living"   # static tile card; the values come over the yadash/rooms subscription


def test_name_width():
    assert abs(textwidth.text_px("Woonkamer") - 76.2) < 2 and abs(textwidth.text_px("Zolder Garage") - 89.7) < 2


def test_energy_defaults():
    e = {"energy_sources": [{"type": "grid", "power_config": {"stat_rate_from": "sensor.p_in", "stat_rate_to": "sensor.p_out"}, "entity_energy_price": "sensor.price"},
                            {"type": "solar", "stat_rate": "sensor.solar"}]}
    assert options.energy_power(e) == {"grid_import_power": "sensor.p_in", "grid_export_power": "sensor.p_out", "price": "sensor.price", "solar_power": "sensor.solar"}


def test_strings_have_no_angle_brackets():
    s = (PKG.parent / "strings.json").read_text()
    assert "<" not in s and ">" not in s
    assert json.loads(s) == json.loads((PKG.parent / "translations" / "en.json").read_text())


def test_autohide_header_flag():
    assert gen()["config"]["autohide_header"] is True   # on by default
    assert "autohide_header" not in gen({"general": {"autohide_header": False}})["config"]
    assert gen({"general": {"autohide_header": True}})["config"]["autohide_header"] is True
    assert gen({"general": {"autohide_header": True, "autohide_users": ["u1"]}})["config"]["autohide_header"] == {"users": ["u1"]}


def test_migrate_v1_to_access():
    v1 = {"general": {"kiosk_users": ["k"], "autohide_users": ["a"], "presence_chips": [{"user": "u", "person": "person.alex"}], "title": "T"},
          "media": {"switch_users": ["s"], "players": [{"entity": "media_player.living_speaker", "type": "music", "kiosk_player": True}]},
          "home": {"assistant": {"enabled": True, "listen_users": ["k"]}}}
    v2 = options.migrate_options(v1)
    assert v2["access"] == {"autohide_users": ["a"],   # presence_chips: the top bar of status chips is gone, the stored value drops quietly
                            "switch_users": ["s"], "assist_users": ["k"], "kiosk_player": "media_player.living_speaker"}
    assert v2["general"] == {"title": "T"} and "kiosk_player" not in v2["media"]["players"][0] and v2["home"]["assistant"] == {"enabled": True}
    assert options.migrate_options(v2) == v2   # idempotent
    a, b = gen(v1), gen(v2)
    assert json.dumps(a["config"], sort_keys=True) == json.dumps(b["config"], sort_keys=True)
    P = options.resolve(snap(), v2)
    assert "kiosk_users" not in P["general"] and P["media"]["switch_users"] == ["s"] and P["home"]["assistant"]["listen_users"] == ["k"]
    assert P["media"]["players"][0]["kiosk_player"] is True


def test_device_groups_and_wizard_devices():
    s = snap()
    g = {k: (l, e) for k, l, e in discovery.device_groups(s, "living")}
    assert set(g["d_living"][1]) >= {"light.living", "binary_sensor.living_motion"} and "light" in g["d_living"][0]
    assert options.device_ticked(s, "bedroom", {}) == ["d_bed"]   # d_hidden: its only entity is registry-hidden
    assert options.apply_devices(s, "bedroom", {}, ["d_bed"]) == {}   # unchanged = nothing stored
    r = options.apply_devices(s, "living", {}, [])
    assert r == {"hidden_devices": ["d_living"]}
    assert all(v == [] for v in discovery.room_entities(s, "living", r).values())
    r2 = options.apply_devices(s, "bedroom", {}, ["d_bed", "d_hidden"])   # ticking a hidden-only device shows its entities
    assert "light.hidden" in discovery.room_entities(s, "bedroom", r2)["light"]
    r3 = options.apply_devices(s, "bedroom", r2, ["d_bed"])   # and back: left out again (now per device)
    assert discovery.room_entities(s, "bedroom", r3)["light"] == ["light.bed"] and options.device_ticked(s, "bedroom", r3) == ["d_bed"]
    assert options.apply_devices(s, "living", r, ["d_living"]) == {}
    out = gen({"rooms": {"living": r}})
    assert "#room-living" not in popups(out)   # nothing left to show


def test_wizard_floors():
    """Room groups are rules: floors + extra rooms + room order. Default: one group per Home Assistant floor, Other last."""
    s = snap()
    s["areas"].append({"area_id": "hall", "name": "Hall", "icon": None, "floor_id": "ground"})
    v = options.floors_view(s, {})
    assert [(f["name"], f["areas"], f["floors"]) for f in v] == [("Ground", ["living", "hall"], ["ground"]), ("First", ["bedroom"], ["first"]), ("Other", ["attic"], [])]
    row = lambda f: {"name": f["name"], "icon": f["icon"], "floors": f["floors"], "extra": f["extra"], "areas": f["areas"]}
    assert options.apply_groups(s, {}, {i: row(f) for i, f in enumerate(v)}) == ({}, None)   # untouched = not stored (follows Home Assistant)
    # group "Down" = floors ground + first (2 items); attic as an extra room; living hidden
    o, e = options.apply_groups(s, {}, {0: {"name": "Down", "floors": ["ground", "first"], "extra": ["attic"], "areas": ["hall", "bedroom", "attic"]}})
    assert e is None and o["floors"] == [{"name": "Down", "icon": "mdi:home-floor-0", "floors": ["ground", "first"], "areas": ["attic"]},   # order = the default (floor level, area order): not stored
                                         {"name": "First", "icon": "mdi:home-floor-1", "floors": ["first"]}]
    assert o["rooms"] == {"living": {"include": False}} and options.shown_rooms(s, o) == ["hall", "bedroom", "attic"]
    s2 = snap(); s2["areas"] += [{"area_id": "hall", "name": "Hall", "icon": None, "floor_id": "ground"}, {"area_id": "loft", "name": "Loft", "icon": None, "floor_id": "first"}]
    assert "loft" in options.floors_view(s2, o)[0]["areas"]   # a new room on a floor of the group appears in it
    o2, _ = options.apply_groups(s, o, {2: {"name": "Outside", "icon": "mdi:tree", "extra": ["attic"]}})   # add a group; an explicit room beats a floor
    assert [(g["name"], g["areas"]) for g in options.floors_view(s, o2)][-1] == ("Outside", ["attic"])
    o3, _ = options.apply_groups(s, o2, {1: {"name": "Outside", "extra": ["attic"], "areas": ["attic"], "position": 1}})
    assert [g["name"] for g in o3["floors"]][0] == "Outside"
    o4, _ = options.apply_groups(s, o3, {0: {"name": "", "areas": []}})   # remove a group: its rooms go back by the rules (or Other)
    assert "Outside" not in [g["name"] for g in o4["floors"]]
    assert options.apply_groups(s, o, {0: {"name": "A", "areas": ["bedroom"]}, 1: {"name": "B", "areas": ["bedroom"]}})[1] == "duplicate_room"
    o5, _ = options.apply_groups(s, o, None, reset=True)
    assert "floors" not in o5 and o5["rooms"] == {"living": {"include": False}}   # reset: Home Assistant floors, hidden stays hidden


def test_merge_floor_shows_new_rooms():
    """Adding a floor to a group shows its rooms; a room hidden before stays hidden; an unpicked old room is hidden."""
    s = snap(); s["areas"].append({"area_id": "hall", "name": "Hall", "icon": None, "floor_id": "ground"})
    s["areas"].append({"area_id": "loft", "name": "Loft", "icon": None, "floor_id": "first"})
    f0 = {"name": "Ground", "icon": "mdi:home-floor-0", "floors": ["ground"], "extra": []}
    merged = lambda o, areas: options.apply_groups(s, o, {0: dict(f0, floors=["ground", "first"], areas=areas)})[0]
    o = merged({}, ["living", "hall"])   # the form only knew the old rooms
    assert options.shown_rooms(s, o)[:4] == ["living", "hall", "bedroom", "loft"] and "rooms" not in o
    o = merged({"rooms": {"loft": {"include": False}}}, ["living", "hall"])   # hidden before: stays hidden
    assert o["rooms"] == {"loft": {"include": False}} and "loft" not in options.shown_rooms(s, o) and "bedroom" in options.shown_rooms(s, o)
    o = merged({}, ["living"])   # an old room left out is hidden, new ones are not
    assert o["rooms"] == {"hall": {"include": False}} and options.shown_rooms(s, o)[:3] == ["living", "bedroom", "loft"]
    o, _ = options.apply_groups(s, {}, {3: {"name": "New", "floors": ["first"], "areas": []}})   # new group, no picks: all shown
    assert "rooms" not in o


def test_generic_fallbacks():
    s = snap(); s["states"]["vacuum.robot"] = S("docked", friendly_name="Robot")
    out = gen({"home": {"vacuum": {"entity": "vacuum.robot"}}}, s)
    j = json.dumps(out["config"])
    assert "xiaomi-vacuum-map-card" not in j and "custom:yadash-vacuum-card" in j   # no personal map layout: the generic vacuum card in a pop-up
    s["states"]["binary_sensor.dishwasher_running"] = S("off", friendly_name="Dishwasher")
    out = gen({"rooms": {"living": {"appliances": [{"entity": "binary_sensor.dishwasher_running"}]}}}, s)
    assert "binary_sensor.dishwasher_running" in json.dumps(out["room_sensors"]["living"])
    s = snap(); s["areas"][0]["icon"] = "hue:room-living"
    P = options.resolve(s, {}); P["general"]["hue_icons"] = False
    assert "hue:" not in json.dumps(generator.generate(s, P)["config"])
    P["general"]["hue_icons"] = True
    assert "hue:room-living" in json.dumps(generator.generate(s, P)["config"])


def test_home_card_accepts_full_width():
    card = {"type": "custom:external-vacuum-remote-card", "vacuum": "vacuum.robot",
            "native": True, "grid_options": {"columns": "full"}}
    out = gen({"home": {"extra_cards": [card]}})
    assert card in cards(out)[0]["cards"]


def test_external_popup_card_settings_survive_two_rebuilds():
    from hd_engine.remote_keep import merge_remote_cards

    vacuum = "vacuum.robot"
    camera = "camera.robot_live"
    popup_hash = "#custom-remote"
    remote = {"type": "custom:external-vacuum-remote-card", "entity": vacuum, "camera": camera, "native": True}
    gamepad = {"type": "button", "icon": "mdi:gamepad-variant", "tap_action": {"action": "navigate", "navigation_path": popup_hash}}
    patrol = {"type": "markdown", "content": "Patrol fixture"}
    own = {"type": "custom:popup-card", "hash": popup_hash, "width": "440px", "movable": False,
           "view_layout": {"yadash_id": "custom-remote-id"}, "cards": [remote]}
    heading = {"type": "heading", "heading": "Controls"}
    grouped = {"type": "markdown", "content": "Control card"}
    s = snap()
    s["states"].update({vacuum: S("docked"), camera: S("idle")})
    o = {"home": {"extra_cards": [heading, grouped, own], "vacuum": {"entity": vacuum},
                  "popups": {"#vacuum": {"cards": [gamepad, patrol]}}}}
    first = gen(o, s)
    merge_remote_cards(gen({}, s)["config"], first["config"])
    second = gen(o, s)
    merge_remote_cards(first["config"], second["config"])
    assert first["config"] == second["config"]
    for build in (first, second):
        pops = popups(build)
        assert pops[popup_hash]["cards"] == [remote]
        assert pops[popup_hash]["width"] == "440px" and pops[popup_hash]["movable"] is False
        assert pops[popup_hash]["yadash_popup_definition"] and "view_layout" not in pops[popup_hash]
        assert options.migrate_options(o)["advanced"]["custom_popups"] == [own]
        assert "yadash_fold" not in pops[popup_hash]
        assert any(c.get("content") == "Control card" and c.get("yadash_fold") for c in _walk(build["config"]))
        assert sum(c.get("hash") == popup_hash for c in _walk(build["config"])) == 1
        vac = pops["#vacuum"]["cards"]
        assert any(c.get("tap_action") == gamepad["tap_action"] for c in vac)
        assert any(c.get("content") == "Patrol fixture" for c in vac)
        assert not any(c.get("type") == remote["type"] for c in _walk(vac))


def test_popup_added_inside_vacuum_opens_beside_it():
    s = snap()
    s["states"]["vacuum.robot"] = S("docked")
    s["states"]["person.alex"]["attributes"]["user_id"] = "alex"
    control = {"type": "custom:external-vacuum-remote-card", "entity": "vacuum.robot", "camera": "camera.robot_live", "native": True}
    added = {"type": "custom:popup-card", "hash": "remote-control", "width": "440px", "cards": [control],
             "view_layout": {"yadash_id": "test-editor-id"}}
    gamepad = {"type": "button", "tap_action": {"action": "navigate", "navigation_path": "#remote-control"}}
    patrol = {"type": "markdown", "content": "Patrol"}
    custom = [gamepad, patrol, added]
    o = {"home": {"vacuum": {"entity": "vacuum.robot"}, "section_owners": {"vacuum": ["person.alex"]},
                  "popups": {"#vacuum": {"cards": custom}}}}
    first = gen(o, s)
    assert first["config"] == gen(o, s)["config"]
    pops = popups(first)
    assert pops["#remote-control"]["cards"] == [control]
    assert pops["#remote-control"]["width"] == "440px"
    assert pops["#remote-control"]["visibility"] == pops["#vacuum"]["visibility"] == [{"condition": "user", "users": ["alex"]}]
    assert "view_layout" not in pops["#remote-control"]
    assert [c["type"] for c in pops["#vacuum"]["cards"]] == [
        "custom:yadash-vacuum-card", "button", "markdown", "custom:popup-card",
    ]
    marker = pops["#vacuum"]["cards"][-1]
    assert marker["view_layout"]["yadash_id"] == "test-editor-id"
    assert marker["yadash_popup_ref"] == "#remote-control"
    assert "hash" not in marker and "cards" not in marker
    assert pops["#vacuum"]["cards"][1]["tap_action"] == gamepad["tap_action"]
    assert custom[-1] == added

    o["home"]["extra_cards"] = [{**added, "width": "500px"}]
    duplicate = gen(o, s)
    assert popups(duplicate)["#remote-control"]["width"] == "500px"
    assert sum(c.get("hash") == "#remote-control" for c in _walk(duplicate["config"])) == 1
    o["home"].pop("extra_cards")
    custom.remove(added)
    assert "#remote-control" not in popups(gen(o, s))

    conditions = [{"condition": "state", "entity": "binary_sensor.ready", "state": "on"}]
    custom.append({"type": "conditional", "conditions": conditions,
                   "card": {"type": "vertical-stack", "cards": [added]}})
    result = gen(o, s)
    assert not any(c.get("hash") == "#remote-control" for c in _walk(popups(result)["#vacuum"]))
    assert any(c.get("conditions") == conditions and c.get("card", {}).get("hash") == "#remote-control"
               for c in _walk(result["config"]))


def test_custom_popup_hashes_are_unique_and_saved_edits_win():
    from hd_engine.remote_keep import merge_remote_cards

    def own(h, text):
        return {"type": "custom:popup-card", "hash": h, "cards": [{"type": "markdown", "content": text}]}

    s = snap()
    s["states"]["vacuum.robot"] = S("docked")
    o = {"home": {"vacuum": {"entity": "vacuum.robot"}, "extra_cards": [own("#manual", "Old UI"),
                                                                      own("manual", "Edited"), own("vacuum", "Collision")]},
         "advanced": {"custom_popups": [own("#manual", "Old advanced"), own("#vacuum", "Another collision"),
                                        dict(own("#another", "Legacy"), type="custom:bubble-card", card_type="pop-up")]}}
    first = gen(o, s)
    pops = popups(first)
    assert pops["#manual"]["cards"][0]["content"] == "Edited"
    assert pops["#vacuum"]["cards"][0]["type"] == "custom:yadash-vacuum-card"
    assert pops["#another"]["cards"][0]["content"] == "Legacy"
    assert first["custom_popup_conflicts"] == ["#vacuum"]
    assert sum(c.get("hash") == "#manual" for c in _walk(first["config"])) == 1
    assert sum(c.get("hash") == "#vacuum" for c in _walk(first["config"])) == 1
    o["home"].pop("extra_cards")
    o["advanced"]["custom_popups"] = [own("#another", "Another edit")]
    second = gen(o, s)
    merge_remote_cards(first["config"], second["config"])
    assert "#manual" not in popups(second)
    assert popups(second)["#another"]["cards"][0]["content"] == "Another edit"


def test_trail_map_fallback():
    P = options.resolve(snap(), {}); P["general"]["trail_map"] = False
    j = json.dumps(generator.generate(snap(), P)["config"])
    assert "trail-map-card" not in j and '"type": "map"' in j


def test_bundle_list():
    src = (PKG.parent / "bundle.py").read_text()
    for card in ("popup_card", "media_carousel", "sonos_cards", "tts_pill", "camera_tools"):
        assert '"%s"' % card in src and ((PKG.parent.parent / card / "frontend").is_dir() or (PKG.parent / "cards" / card / "frontend").is_dir())
    assert '"tv_touchpad"' not in src.split("CARDS:")[1].split("}")[0]   # legacy, not bundled


def test_edit_mode_helpers():
    s = snap()
    assert options.card_shown(s, "living", {}, "switch.living_plug")
    r = options.set_card_shown(s, "living", {}, "switch.living_plug", False)
    assert r == {"hidden": ["switch.living_plug"]} and not options.card_shown(s, "living", r, "switch.living_plug")
    assert options.set_card_shown(s, "living", r, "switch.living_plug", True) == {}   # back to automatic: nothing stored
    r = options.set_card_shown(s, "living", {}, "cover.garden_blind", True)   # not in the area: extra entity
    assert r == {"extra": ["cover.garden_blind"]} and options.set_card_shown(s, "living", r, "cover.garden_blind", False) == {}
    assert options.set_card_shown(s, "bedroom", {}, "light.hidden", True) == {"show_hidden": ["light.hidden"]}   # hidden in Home Assistant: shown on purpose
    assert options.set_card_shown(s, "bedroom", {"show_hidden": ["light.hidden"]}, "light.hidden", False) == {}
    assert discovery.room_entities(s, "bedroom", {"hidden": []})["light"] == ["light.bed"]   # a hidden list never shows registry-hidden ones
    card = {"type": "markdown", "content": "Hi"}
    r = options.set_room_cards({"name": "X"}, [card, {"no": "type"}])
    assert r == {"name": "X", "extra_cards": [card]} and options.set_room_cards(r, []) == {"name": "X"}
    out = gen({"rooms": {"living": {"extra_cards": [card]}}})
    assert '"content": "Hi"' in json.dumps(popups(out)["#room-living"])   # added cards survive regeneration (generator inserts them)


def test_migrate_room_groups():
    """v5: stored room lists become rules (floors the group holds + explicit rooms + order); rooms in no group stay hidden."""
    s = snap()
    s["areas"].append({"area_id": "hall", "name": "Hall", "icon": None, "floor_id": "ground"})
    o = {"floors": [{"name": "Down", "icon": "mdi:x", "areas": ["hall", "living"]}, {"name": "Rest", "icon": "mdi:y", "areas": ["bedroom"]}], "rooms": {"living": {"name": "L"}}, "room_order": ["x"]}
    m = options.migrate_groups(s, o)
    assert m["floors"] == [{"name": "Down", "icon": "mdi:x", "floors": ["ground"], "order": ["hall", "living"]}, {"name": "Rest", "icon": "mdi:y", "floors": ["first"]}]
    assert m["rooms"] == {"living": {"name": "L"}, "attic": {"include": False}} and "room_order" not in m
    assert options.migrate_groups(s, m) == m   # idempotent
    assert options.shown_rooms(s, m) == ["hall", "living", "bedroom"]
    a, b = gen(m, s), gen({k: v for k, v in o.items() if k != "room_order"}, s)
    assert json.dumps(a["config"], sort_keys=True) == json.dumps(b["config"], sort_keys=True)
    assert options.migrate_groups(s, {"general": {"title": "x"}}) == {"general": {"title": "x"}}


def test_card_order():
    s = snap()
    r = options.set_card_order_to(s, "living", {}, "light.living_lamp", "light.living", False)
    assert discovery.room_entities(s, "living", r)["light"] == ["light.living_lamp", "light.living"]
    assert options.set_card_order_to(s, "living", r, "switch.living_plug", "light.living", True) == r   # another kind: unchanged


def test_cover_is_a_tile_with_buttons_only():
    out = json.dumps(gen({}, snap())["config"])   # no slider (owner): up / stop / down, the position in the text
    card = out.split('"entity": "cover.bed_blind"')[1].split('"grid_options"')[0]
    assert '"cover-open-close"' in card and '"cover-position"' not in card and '"current_position"' in card


def test_room_with_cards_of_its_own_is_shown():
    s = snap()   # the attic has nothing to control
    out = lambda o: json.dumps(gen(o, s)["config"]).count("Attic")
    assert out({"rooms": {"attic": {"extra_cards": [{"type": "markdown", "content": "x"}]}}}) > out({}) and out({"rooms": {"attic": {"always": True}}}) > out({})   # own cards show it; a stored always still works


def test_room_width_options_are_per_room():
    base = popups(gen({}))["#room-living"]["width"]
    assert popups(gen({"rooms": {"living": {"popup_width": "2 columns"}}}))["#room-living"]["width"] == "2 columns"
    assert popups(gen({"rooms": {"bedroom": {"popup_width": "2 columns"}}}))["#room-living"]["width"] == base   # only that room
    assert popups(gen({"general": {"room_popup_width": "1 column"}}))["#room-living"]["width"] == "1 column"   # a stored global value is still the default
    assert json.dumps(gen({"general": {"tile_columns": 12}})["config"]) != json.dumps(gen({})["config"])   # the tile width stays global


def test_hidden_in_ha_entities_are_separate_off_by_default_choices():
    s = snap()
    for e in s["entities"]:
        if e["entity_id"] == "light.hidden": e["device_id"] = "d_bed"   # a hidden entity on a device that also has a visible one
    g = {k: (l, e) for k, l, e in discovery.device_groups(s, "bedroom")}
    assert "light.hidden" not in g["d_bed"][1] and "light.bed" in g["d_bed"][1] and g["entity:light.hidden"][0].endswith(", hidden in HA")
    assert options.device_ticked(s, "bedroom", {}) == ["d_bed"]   # off by default
    r = options.apply_devices(s, "bedroom", {}, ["d_bed", "entity:light.hidden"])
    assert r["show_hidden"] == ["light.hidden"] and "light.hidden" in discovery.room_entities(s, "bedroom", {**options.ROOM, **r})["light"]   # ticked: shown
    r2 = options.apply_devices(s, "bedroom", r, ["d_bed"])
    assert "show_hidden" not in r2   # unticked: off again


def test_motion_list_feeds_badge_and_popup():
    on = json.dumps(popups(gen({}))["#room-living"]["cards"])
    off = json.dumps(popups(gen({"rooms": {"living": {"motion": []}}}))["#room-living"]["cards"])
    assert "binary_sensor.living_motion" in on and "binary_sensor.living_motion" not in off   # an explicit empty list: no motion in the pop-up
    tile = lambda o: json.dumps(gen(o)["config"])
    assert tile({"rooms": {"living": {"motion": []}}}) != tile({})


def _with_car(s):
    s["devices"].append({"id": "d_car", "area_id": None, "name": "Model Y"})
    for e, st in {"sensor.car_battery": S("80", device_class="battery", unit_of_measurement="%", friendly_name="Battery"), "sensor.car_range": S("300", device_class="distance", unit_of_measurement="km", friendly_name="Range"),
                  "binary_sensor.car_charging": S("off", device_class="battery_charging", friendly_name="Charging"), "number.car_limit": S("90", unit_of_measurement="%", friendly_name="Charge limit"),
                  "device_tracker.car": S("home", friendly_name="Car")}.items():
        s["states"][e] = st
        s["entities"].append({"entity_id": e, "area_id": None, "device_id": "d_car", "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    return s


def test_ev_tile_and_popup_for_a_found_car():
    s = _with_car(snap()); s["states"]["button.car_horn"] = S("unknown", friendly_name="Model Y Sound horn"); s["entities"].append({"entity_id": "button.car_horn", "area_id": None, "device_id": "d_car", "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    out = gen({}, s); j = json.dumps(out["config"])
    assert "button.car_horn" in j   # the other buttons of the car are tiles
    assert "custom:yadash-ev-card" in j and '"#ev-model-y"' in j and '"numeric-input"' in j and '"type": "map"' in j   # hero, tile navigates, charge limit slider, map
    assert "custom:yadash-ev-card" not in json.dumps(gen({"home": {"hidden": ["ev"]}}, s)["config"])   # the section can be switched off
    assert "custom:yadash-ev-card" not in json.dumps(gen({"home": {"car": {"battery": "sensor.car_battery"}}}, s)["config"])   # a personal car tile keeps its own
    assert "custom:yadash-ev-card" not in json.dumps(gen({}, snap())["config"])   # no car, no tile


def _with_locks(s, names, hidden=()):
    for n in names:
        e = "lock." + n
        s["states"][e] = S("locked", friendly_name=n.title())
        s["entities"].append({"entity_id": e, "area_id": None, "device_id": None, "hidden_by": "user" if n in hidden else None, "disabled_by": None, "entity_category": None, "platform": "x"})
    return s


def test_generic_locks_tile_and_popup():
    j = lambda o, s: json.dumps(gen(o, s)["config"])
    assert '"#locks"' not in j({}, snap())   # no lock, no tile
    one = j({}, _with_locks(snap(), ["door"]))
    assert one.count('"#locks"') >= 2 and "lock-commands" in one   # the tile navigates, the pop-up has a tile per lock
    three = json.dumps(popups(gen({}, _with_locks(snap(), ["a", "b", "c"])))["#locks"]["cards"])
    assert all(("lock." + n) in three for n in "abc")
    s = _with_locks(snap(), ["a", "b"], hidden=("b",))
    assert "lock.b" not in json.dumps(popups(gen({}, s))["#locks"]["cards"]) and "lock.a" in json.dumps(popups(gen({}, s))["#locks"]["cards"])   # a lock hidden in Home Assistant is not offered
    s = _with_locks(snap(), ["a", "b"])
    assert "lock.b" not in json.dumps(popups(gen({"home": {"locks": ["lock.a"]}}, s))["#locks"]["cards"])   # the chosen ones
    assert '"#locks"' not in j({"home": {"locks": []}}, s) and '"#locks"' not in j({"home": {"hidden": ["locks"]}}, s)   # none on purpose / switched off
    assert '"#locks"' not in j({"home": {"lock": "lock.a"}}, s)   # a stored single lock keeps its own tile


def test_ev_tile_is_in_the_top_row_and_several_cars_share_one_tile():
    def evtiles(o, sn):
        out = []
        for c in cards(gen(o, sn))[0]["cards"]:
            for x in ([c] + (c.get("cards") or [])):
                x = x.get("card", x)
                if x.get("type") == "custom:bubble-card" and (x.get("tap_action") or {}).get("navigation_path", "").startswith("#ev-"): out.append(x)
        return out
    s = _with_car(snap())
    t = evtiles({}, s)
    assert len(t) == 1 and t[0]["yadash_type"] == "custom:mushroom-template-card" and "mdi:lightning-bolt" in t[0]["styles"] and t[0]["grid_options"]["columns"] != 12   # a top-row tile in the look of the personal car tile (icon + charging badge)
    for n in ("a", "b"):   # two more cars: three in all = one Cars tile
        d = "d_" + n; s["devices"].append({"id": d, "area_id": None, "name": "Car " + n.upper()})
        for e, st in {"sensor.%s_bat" % n: S("50", device_class="battery", unit_of_measurement="%"), "sensor.%s_rng" % n: S("100", device_class="distance", unit_of_measurement="km"), "device_tracker.%s" % n: S("home")}.items():
            s["states"][e] = st; s["entities"].append({"entity_id": e, "area_id": None, "device_id": d, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    t = evtiles({}, s)
    assert len(t) == 1 and t[0]["tap_action"]["navigation_path"] == "#ev-cars" and '"#ev-cars"' in json.dumps(gen({}, s)["config"])   # one tile, a list pop-up


def test_two_cars_one_tile_and_a_car_switch_in_the_pop_up():
    s = _with_car(snap()); s["devices"].append({"id": "d_b", "area_id": None, "name": "Car B"})
    for e, st in {"sensor.b_bat": S("15", device_class="battery", unit_of_measurement="%"), "binary_sensor.b_chg": S("off", device_class="battery_charging"), "lock.b": S("locked"), "sensor.b_rng": S("100", device_class="distance", unit_of_measurement="km"), "device_tracker.b": S("home")}.items():
        s["states"][e] = st; s["entities"].append({"entity_id": e, "area_id": None, "device_id": "d_b", "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    out = gen({}, s); j = json.dumps(out["config"]); P = popups(out)
    assert "#ev-model-y" not in P and "#ev-car-b" not in P and "#ev-cars" in P   # one pop-up, no pop-up per car
    tiles = [x.get("card", x) for c in cards(out)[0]["cards"] for x in [c] + (c.get("cards") or []) if (x.get("card", x).get("tap_action") or {}).get("navigation_path") == "#ev-cars"]
    assert len(tiles) == 1 and tiles[0]["entity"] == "sensor.b_bat" and tiles[0]["icon"] == "mdi:car-electric"   # the first car's entity: a stored place of its tile stays
    t = tiles[0]
    assert "binary_sensor.car_charging" in t["styles"] and "binary_sensor.b_chg" in t["styles"] and "| min" in t["styles"]   # green if any car charges, else the lowest battery
    sw = P["#ev-cars"]["cards"][0]
    assert sw["type"] == "custom:yadash-ev-cars-card" and [c["name"] for c in sw["cars"]] == ["Car B", "Model Y"]   # first car first (chosen at start)
    assert "lock.b" in json.dumps(sw["cars"][0]["cards"]) and "lock.b" not in json.dumps(sw["cars"][1]["cards"]) and "custom:yadash-ev-card" in json.dumps(sw["cars"][1]["cards"])   # each car keeps its own cards
    kept = gen({"home": {"popups": {"#ev-car-b": {"cards": [{"type": "markdown", "content": "mine"}]}}}}, s)
    assert '"mine"' in json.dumps(popups(kept)["#ev-cars"]["cards"][0]["cars"][0])   # settings of a pop-up of one car, stored before, still apply to that car
    one = _with_car(snap())
    assert "custom:yadash-ev-cars-card" not in json.dumps(gen({}, one)["config"]) and '"#ev-model-y"' in json.dumps(gen({}, one)["config"])   # one car: as before


def test_car_tile_battery_ring():   # a ring around the car icon on the Home tile, filled to the battery level, in the icon colour (owner 2026-12-18)
    def ring(o, sn):
        t = [x for x in _walk(gen(o, sn)["config"]) if x.get("type") == "custom:bubble-card" and x.get("icon") == "mdi:car-electric" and x.get("card_type") != "pop-up"]
        assert len(t) == 1
        return t[0]["styles"] if ".bubble-icon::before" in t[0]["styles"] else None
    s = _with_car(snap())
    r = ring({}, s)
    assert r and "conic-gradient(" in r and "states('sensor.car_battery')" in r and "binary_sensor.car_charging" in r   # one found car: its own battery, the colour of the icon
    s.setdefault("devices", []).append({"id": "d_b", "area_id": None, "name": "Car B"})
    s["states"]["sensor.b_bat"] = S("15", device_class="battery", unit_of_measurement="%"); s["states"]["sensor.b_rng"] = S("100", device_class="distance", unit_of_measurement="km"); s["states"]["device_tracker.b"] = S("home")
    for e in ("sensor.b_bat", "sensor.b_rng", "device_tracker.b"): s["entities"].append({"entity_id": e, "area_id": None, "device_id": "d_b", "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    r = ring({}, s)
    assert r and "| min" in r.split(".bubble-icon::before")[1] and "sensor.b_bat" in r.split(".bubble-icon::before")[1]   # two cars: the ring shows the lowest battery
    one = snap(); one["states"]["sensor.my_bat"] = S("60", device_class="battery", unit_of_measurement="%"); one["states"]["device_tracker.my_car"] = S("home")
    assert "states('sensor.my_bat')" in (ring({"home": {"car": {"entity": "device_tracker.my_car", "battery": "sensor.my_bat"}}}, one) or "")   # the personal car tile
    assert ring({"home": {"car": {"entity": "device_tracker.my_car"}}}, one) is None   # no battery sensor: no ring


def test_room_parts_user_group():
    """A heading added to a room pop-up starts a part of its own (grp:<text>): heading + its cards move as one; no heading = the parts as before."""
    h = {"type": "heading", "heading": "Mine", "heading_style": "subtitle", "grid_options": {"columns": 12}}
    c1, c2 = {"type": "markdown", "content": "a"}, {"type": "markdown", "content": "b"}
    plain = gen({"rooms": {"living": {"extra_cards": [c1]}}})
    assert "grp:" not in json.dumps(plain["room_parts"]) and "_xg" not in json.dumps(plain)
    out = gen({"rooms": {"living": {"extra_cards": [c1, h, c2]}}})
    keys = [p["key"] for p in out["room_parts"]["living"]]
    assert "_xg" not in json.dumps(out) and keys.count("grp:Mine") == 1 and keys.index("grp:Mine") < keys.index("openings")
    assert len(next(p for p in out["room_parts"]["living"] if p["key"] == "grp:Mine")["ids"]) == 2   # the heading + the card below it
    so = ["grp:Mine", "media", "light", "other", "motion", "openings", "sensors", "switches"]
    keys = [p["key"] for p in gen({"rooms": {"living": {"extra_cards": [c1, h, c2], "section_order": so}}})["room_parts"]["living"]]
    assert keys.index("grp:Mine") < keys.index("media")   # a stored place is honoured
    keys = [p["key"] for p in gen({"rooms": {"living": {"extra_cards": [c1], "section_order": so}}})["room_parts"]["living"]]
    assert "grp:Mine" not in keys   # a group that is gone is dropped


def test_switch_power_in_button():
    s = snap()
    s["states"]["sensor.living_plug_power"] = S("12.4", device_class="power", unit_of_measurement="W", friendly_name="Living Plug Power")
    s["entities"].append({"entity_id": "sensor.living_plug_power", "area_id": None, "device_id": "d_living", "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    s["states"]["switch.living_other"] = S("off", friendly_name="Living Other")
    s["entities"].append({"entity_id": "switch.living_other", "area_id": None, "device_id": "d_other", "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    s["devices"].append({"id": "d_other", "area_id": "living"})
    pop = popups(gen(s=s))["#room-living"]
    byent = {x["entity"]: x for x in pop["cards"] if isinstance(x.get("entity"), str)}   # the cards sit in the pop-up's own grid
    assert byent["switch.living_other"]["type"] == "tile"
    w = byent["switch.living_plug"]
    assert w["type"] == "custom:yadash-graph-bg" and w["graph"] == "sensor.living_plug_power" and w["hours"] == 12   # a faint power graph behind the button (on by default)
    t = w["card"]
    assert t["type"] == "custom:bubble-card" and "states('sensor.living_plug_power')" in t["state_content"]
    assert t["hold_action"] == {"action": "toggle"} and t["tap_action"] == {"action": "more-info"}
    assert "state_attr(entity,'icon')" in t["icon"] and "mdi:toggle-switch-off" in t["icon"] and "mdi:power-plug" in t["icon"]   # a template card has no icon of its own: it needs one


def test_home_power_derived_from_energy():
    """No home_power: the power card + #power pop-up come from the Energy prefs (grid - export + solar + battery);
    a set home_power stays as it was."""
    e = {"energy_sources": [{"type": "grid", "power_config": {"stat_rate_from": "sensor.p_in", "stat_rate_to": "sensor.p_out"}, "entity_energy_price": "sensor.price"},
                            {"type": "solar", "stat_rate": "sensor.solar"},
                            {"type": "battery", "power_config": {"stat_rate_from": "sensor.b_out", "stat_rate_to": "sensor.b_in"}}]}
    assert options.energy_power(e)["battery_discharge_power"] == "sensor.b_out" and options.energy_power(e)["battery_charge_power"] == "sensor.b_in"
    s = snap()
    for x in ("sensor.p_in", "sensor.p_out", "sensor.solar", "sensor.b_out", "sensor.b_in", "sensor.price"): s["states"][x] = S("1")
    out = generator.generate(s, options.resolve(s, {}, e))
    txt = json.dumps(out["config"])
    assert '"energy-distribution"' in txt and '"#power"' in txt
    assert "states('sensor.p_in') | float(0) - states('sensor.p_out') | float(0) + states('sensor.solar') | float(0) + states('sensor.b_out') | float(0) - states('sensor.b_in') | float(0)" in txt
    s["states"]["sensor.home"] = S("1")
    out2 = generator.generate(s, options.resolve(s, {"home": {"power": {"home_power": "sensor.home"}}}, e))
    t2 = json.dumps(out2["config"])
    assert "states('sensor.home') | float(0) %}" in t2 and "sensor.p_in') | float(0) -" not in t2


def test_no_config_media_players_are_detected():
    """Nothing stored (e.g. after a reset): a speaker, a TV and a HomePod get their own cards and the Home carousel exists."""
    s = snap()
    for eid, name, plat, extra in (("media_player.living_tv", "Living TV", "webostv", {"device_class": "tv"}),
                                   ("media_player.living_pod", "Living HomePod", "apple_tv", {})):
        s["states"][eid] = S("idle", friendly_name=name, **extra)
        s["entities"].append({"entity_id": eid, "area_id": "living", "device_id": None, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": plat})
    P = options.resolve(s, {})["media"]["players"]
    assert {p["entity"]: p["type"] for p in P} == {"media_player.living_speaker": "music", "media_player.living_tv": "tv", "media_player.living_pod": "homepod"}
    assert options.resolve(s, {"media": {"players": []}})["media"]["players"] == []   # an explicit empty list stays empty
    txt = json.dumps(generator.generate(s, options.resolve(s, {})))
    assert "mushroom-media-player-card" not in txt and "custom:advanced-media-card" in txt and "custom:media-carousel" in txt


def test_every_media_player_is_detected_whatever_the_platform():
    s = snap()
    for eid, plat, area, hid, dis in (("media_player.cast_kitchen", "cast", None, None, None), ("media_player.satellite", "esphome", "bedroom", None, None),
                                      ("media_player.dlna_box", "dlna_dmr", None, None, None), ("media_player.old", "sonos", None, "user", None),
                                      ("media_player.off", "sonos", None, None, "user")):
        s["states"][eid] = S("idle", friendly_name=eid)
        s["entities"].append({"entity_id": eid, "area_id": area, "device_id": None, "hidden_by": hid, "disabled_by": dis, "entity_category": None, "platform": plat})
    P = {p["entity"]: p["type"] for p in options.resolve(s, {})["media"]["players"]}
    assert set(P) == {"media_player.living_speaker", "media_player.cast_kitchen", "media_player.satellite", "media_player.dlna_box"}
    assert set(P.values()) == {"music"}   # unknown platforms are the generic type: our advanced-media-card
    assert options.resolve(s, {})["media"]["carousel"]["main"] == "media_player.living_speaker"


def test_tvs_and_apple_tvs_are_detected_with_derived_settings():
    s = snap()
    for eid, name, plat, attrs in (("media_player.lg", "Living LG", "webostv", {"source_list": ["HDMI 1", "Apple TV 4K"]}),
                                   ("media_player.atv", "Living Apple TV", "apple_tv", {}), ("media_player.pod", "Kitchen HomePod", "apple_tv", {}),
                                   ("media_player.sam", "Samsung", "samsungtv", {}), ("media_player.bravia", "Bravia", "braviatv", {}),
                                   ("media_player.philips", "Philips", "philips_js", {}), ("media_player.shield", "Shield", "androidtv_remote", {}),
                                   ("media_player.vizio", "Vizio", "vizio", {})):
        s["states"][eid] = S("idle", friendly_name=name, **attrs)
        s["entities"].append({"entity_id": eid, "area_id": "living", "device_id": None, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": plat})
    out = options.resolve(s, {}); P = {p["entity"]: p for p in out["media"]["players"]}
    assert [P[e]["type"] for e in ("media_player.lg", "media_player.atv", "media_player.pod", "media_player.sam", "media_player.bravia", "media_player.philips", "media_player.shield", "media_player.vizio")] \
        == ["tv", "apple_tv", "homepod", "tv", "tv", "tv", "tv", "tv"]
    assert P["media_player.lg"]["atv_source"] == "Apple TV 4K" and P["media_player.living_speaker"]["tv"] is True and P["media_player.lg"]["room"] == "living"
    txt = json.dumps(generator.generate(s, out))
    assert "#remote-tv" in txt and "#remote-atv" in txt and "mushroom-media-player-card" not in txt
    for h, t in (("#remote-tv", "custom:yadash-webos-touchpad"), ("#remote-tv-home", "custom:yadash-webos-touchpad"), ("#remote-atv", "custom:atv-touchpad"), ("#remote-atv-home", "custom:atv-touchpad")):
        assert f'"hash": "{h}", "name"' in txt and t in txt   # the remote pop-ups come from the detected players
    assert '"navigation_path": "#remote-tv-home"' in txt and '"navigation_path": "#remote-atv-home"' in txt   # the media card tap opens them


def test_dashboard_behaviour_switches_in_the_config():
    c = gen()["config"]["yadash_behaviour"]
    assert c["haptics"] and c["slider_guard"] and c["lazy_load"] and c["two_finger_volume"] and "dial" in c   # defaults: everything on
    c = gen({"general": {"two_finger_volume": True, "dial_turn": 240, "slider_guard": False}})["config"]["yadash_behaviour"]
    assert c["two_finger_volume"] and not c["slider_guard"] and c["dial"]["turn"] == 240
    c = gen({"general": {"two_finger_volume": True}, "rooms": {"living": {"dial": False}}})["config"]["yadash_behaviour"]
    assert c["dial"]["rooms"].get("#room-living") is False   # a room can switch the dial off


def test_no_areas_gives_a_hint_not_an_empty_rooms_column():
    s = snap(); s["areas"] = []; s["floors"] = []
    for e in s["entities"]: e["area_id"] = None
    for d in s["devices"]: d["area_id"] = None
    out = gen(s=s); md = [c for c in cards(out)[-1]["cards"] if c.get("type") == "markdown"]
    assert md and "Areas are required" in md[0]["content"] and "Settings > Areas" in md[0]["content"]
    assert not [c for c in cards(gen())[-1]["cards"] if c.get("type") == "markdown" and "Areas are required" in c.get("content", "")]   # rooms found: no hint
    assert "no area" in discovery.area_warning({**snap(), "entities": snap()["entities"] + [{"entity_id": "light.loose", "area_id": None, "device_id": None, "platform": "x"}], "states": {**snap()["states"], "light.loose": S("on")}})


def test_room_alert_exclusions():
    al = lambda o: (gen(o)["room_sensors"]["living"]["alert"], json.dumps(gen(o)["offline_scan"]["loud"]))   # the players that count as offline (built-in scan)
    a, h = al({})
    assert "media_player.living_speaker" not in a   # an unavailable speaker is no alert by default: not in the list of players checked
    assert "media_player.living_speaker" not in h   # nor offline in the Home alerts
    a, h = al({"rooms": {"living": {"alert_exclude": ["binary_sensor.living_motion"]}}})
    assert "'media_player.living_speaker'] | select('is_state','unavailable')" in a
    assert "binary_sensor.living_motion" not in a and "media_player.living_speaker" in h
    a, h = al({"rooms": {"living": {"alert_exclude": ["media_player.living_speaker"]}}})
    assert "media_player.living_speaker" not in a   # an excluded entity is left out of the room's fixed alert lists


def test_units_and_currency_from_ha():
    s = snap(); s["locale"] = {"currency": "USD", "temperature_unit": "°F"}
    s["states"]["sensor.outside_t"] = S("75", unit_of_measurement="°F")
    j = json.dumps(gen({"home": {"outdoor_temperature": "sensor.outside_t"}}, s=s)["config"])
    assert "°C" not in j and "(v - 32) * 5 / 9" in j   # thresholds converted, unit from the sensor


def test_room_scene_row_wraps_and_has_no_fixed_rows():   # 6 scenes: one row that wraps in the browser and is part of the card's height (owner 2026-12-21). Before: 2 fixed rows, and without rows: 2 the top row covered the talk field (owner 2026-12-17, Aaron)
    s = snap()
    for k in range(6):
        e = f"scene.living_s{k}"; s["states"][e] = S("x", friendly_name=f"Scene {k}")
        s["entities"].append({"entity_id": e, "area_id": "living", "device_id": None, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    found = []
    def walk(n):
        if isinstance(n, dict):
            if n.get("card_type") == "sub-buttons" and "scene.living_s0" in json.dumps(n): found.append(n); return
            for v in n.values(): walk(v)
        elif isinstance(n, list):
            for x in n: walk(x)
    walk(gen(s=s)["config"])
    assert found and all("rows" not in (c.get("grid_options") or {}) for c in found)
    assert all(len(c["sub_button"]["bottom"]) == 1 and len(c["sub_button"]["bottom"][0]["group"]) == 6 for c in found)
    assert all("flex-wrap: wrap" in c.get("styles", "") and "position: relative" in c.get("styles", "") for c in found)   # in the flow: the card grows, nothing overlaps


def test_more_room_categories():
    s = snap()
    for e, st_ in {"scene.living_movie": S("x", friendly_name="Movie"), "binary_sensor.living_leak": S("off", device_class="moisture"),
                   "valve.living_water": S("open"), "sensor.living_co2": S("600", device_class="carbon_dioxide"), "humidifier.living": S("on")}.items():
        s["states"][e] = st_; s["entities"].append({"entity_id": e, "area_id": "living", "device_id": None, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    j = json.dumps(gen(s=s)["config"])
    assert '"perform_action": "scene.turn_on"' in j and "binary_sensor.living_leak" in j and "valve.living_water" in j and "sensor.living_co2" in j and '"card_type": "climate", "entity": "humidifier.' in j


def test_climate_main_is_the_thermostat_and_only_acs_get_home_tiles():
    cl = sys.modules[discovery.__name__.rsplit(".", 1)[0] + ".climate"]
    s = {"states": {"climate.ac": S("cool", hvac_modes=["off", "cool", "heat"]), "climate.bed_trv": S("heat", hvac_modes=["off", "heat"]), "climate.house": S("heat", hvac_modes=["off", "heat"])}, "entities": [{"entity_id": "climate.bed_trv", "area_id": "bedroom"}]}
    main, acs = cl.resolve(s, {})
    assert main == "climate.house" and [a["entity"] for a in acs] == ["climate.ac"]   # the valve of a room is no Home tile
    assert cl.resolve(s, {"main": "climate.ac"})[0] == "climate.ac" and [a["entity"] for a in cl.resolve(s, {"main": "climate.ac"})[1]] == []


def test_alarm_panel_tile_and_popup_only_when_there_is_one():
    assert "#alarm" not in json.dumps(gen()["config"])
    s = snap(); s["states"]["alarm_control_panel.house"] = S("disarmed", friendly_name="House alarm", supported_features=3, code_format="number")
    j = json.dumps(gen(s=s)["config"])
    assert '"hash": "#alarm"' in j and '"type": "alarm-panel"' in j and '["arm_home", "arm_away"]' in j and '"navigation_path": "#alarm"' in j
    assert "#alarm" not in json.dumps(gen({"home": {"hidden": ["alarm"]}}, s=s)["config"])


def test_no_top_bar_of_status_chips():
    """The top bar of status chips is gone (owner decision 2026-12-08): stored chips and presence chips of old installs build no bar and raise nothing."""
    old = {"general": {"chips": ["alerts", "updates", "presence", "openings", "weather", "media", {"type": "entity", "entity": "light.a"}, "location"]},
           "access": {"presence_chips": [{"user": "u", "person": "person.alex"}]}}
    out = gen(old)
    def walk(x):
        if isinstance(x, dict):
            yield x
            for v in x.values(): yield from walk(v)
        elif isinstance(x, list):
            for v in x: yield from walk(v)
    bars = [c for c in walk(out["config"]) if isinstance(c, dict) and "chips" in c and "position: fixed" in json.dumps([c.get("card_mod"), c.get("styles")])]
    assert bars == [] and "person.alex','home'" not in json.dumps(out["config"])   # no bar, no presence chip
    m = options.migrate_options(old)
    assert "chips" not in m.get("general", {}) and "presence_chips" not in m.get("access", {})
    assert not hasattr(options, "normalize_chips") and not hasattr(options, "CHIP_KINDS")


def test_single_group_heading_says_rooms():   # a one-floor house (no floors in Home Assistant): the only group shows as Rooms, its key stays Other
    def heads(out):
        found = []
        def walk(x):
            if isinstance(x, dict):
                if x.get("type") in ("custom:mushroom-chips-card", "custom:yadash-chips-card"):
                    ch = (x.get("chips") or [{}])[0]; ta = ch.get("tap_action") or {}
                    if "yadash_fold" in ta: found.append((ch.get("content"), ta.get("yadash_group"), ch.get("icon")))
                for v in x.values(): walk(v)
            elif isinstance(x, list):
                for v in x: walk(v)
        walk(out["config"]); return found
    s = snap(); s["floors"] = []
    for a in s["areas"]: a["floor_id"] = None
    P = options.resolve(s, {})
    assert [f["name"] for f in P["floors"]] == ["Other"]   # the internal name (moves, order, saved settings) does not change
    assert heads(generator.generate(s, P)) == [("Rooms", "Other", "mdi:floor-plan")]
    assert [h[0] for h in heads(gen())] == ["Ground", "First"]   # with floors there, no Rooms heading
    s2 = snap(); s2["floors"] = []
    for a in s2["areas"]: a["floor_id"] = None
    own = generator.generate(s2, options.resolve(s2, {"floors": [{"name": "Other", "icon": "mdi:star", "areas": ["living", "bedroom"]}]}))
    assert [h[:2] for h in heads(own)] == [("Other", None)]   # an own group named Other is not renamed


def test_belongs_to_shows_a_room_for_its_owner_admins_and_see_all_users():
    s = snap(); s["states"]["person.alex"]["attributes"]["user_id"] = "u_alex"; s["admins"] = ["u_admin"]
    def tiles(o):
        hv = gen(o, s)["config"]["views"][0]
        return [(x["cards"][0]["room"], x.get("visibility")) for x in _walk(hv) if x.get("type") == "vertical-stack" and (x.get("cards") or [{}])[0].get("type") == "custom:yadash-room-tile"]
    assert all(v is None for _, v in tiles({}))   # nobody set: everyone sees every room
    t = tiles({"rooms": {"living": {"owners": ["person.alex"]}}, "general": {"see_all_users": ["u_tablet"]}})
    U = lambda v: v[0]["users"]
    assert [U(v) for r, v in t if r == "living"] == [["u_alex"], ["u_admin", "u_tablet"]]   # Alex gets the room first (a copy), the others in its normal place
    assert dict(t)["bedroom"] is None   # a shared room
    t = tiles({"floors": [{"name": "Ground", "icon": "mdi:home", "floors": ["ground"], "owners": ["person.alex"]}, {"name": "First", "floors": ["first"]}]})
    assert [U(v) for r, v in t if r == "living"] == [["u_alex"], ["u_admin"]]   # the group's Belongs to counts for its rooms


def test_literal_heading_and_duplicate_heading_have_distinct_group_keys():
    heads = [{"type": "heading", "heading": title} for title in ("Koffie", "Koffie", "Koffie#2")]
    groups = options.group_keys(heads)
    keys = [key for key, _ in groups]
    assert len(set(keys)) == 3 and keys[-1] == "grp:Koffie#2"
    assert [title for _, title in groups] == ["Koffie", "Koffie", "Koffie#2"]
    room = {"extra_cards": heads, "hidden_parts": [keys[1]]}
    out = gen({"rooms": {"living": room}})
    assert keys[2] in {part["key"] for part in out["room_parts"]["living"]}


def test_export_only_power_is_a_binary_subtraction():
    s = snap()
    energy = {"energy_sources": [{"type": "grid", "power_config": {"stat_rate_inverted": "sensor.grid"}}]}
    s["states"]["sensor.grid"] = S("125", unit_of_measurement="W")
    out = generator.generate(s, options.resolve(s, {}, energy))
    assert "{% set w = 0 - states('sensor.grid') | float(0) %}" in json.dumps(out["config"])
    graph = next(c for c in _walk(popups(out)["#power"]) if c.get("type") == "custom:yadash-graph-card")
    assert any(series.get("entity") == "sensor.grid" and series.get("invert") for series in graph["series"])


def test_self_referencing_room_card_keeps_its_default_place():
    custom = {"type": "markdown", "content": "Note", "view_layout": {"yadash_id": "note"}}
    room = {"extra_cards": [custom], "own_place": {"note": {"ref": "note", "part": "other", "after": True}}}
    out = gen({"rooms": {"living": room}})
    assert sum(c.get("content") == "Note" for c in _walk(popups(out)["#room-living"])) == 1


def test_legacy_room_popup_keeps_owners_and_is_unique():
    s = snap()
    s['states']['person.alex']['attributes']['user_id'] = 'alex'
    popup = {'type': 'custom:bubble-card', 'card_type': 'pop-up', 'hash': '#manual-room',
             'name': 'Room remote', 'yadash_owners': ['person.alex'],
             'view_layout': {'yadash_id': 'legacy-popup'},
             'cards': [{'type': 'markdown', 'content': 'hello'}]}
    opts = {'rooms': {'living': {'extra_cards': [popup]}}}
    first = gen(opts, s)
    assert first['config'] == gen(opts, s)['config']
    found = [c for c in _walk(first['config']) if c.get('hash') == '#manual-room']
    assert len(found) == 1
    assert found[0]['visibility'] == [{'condition': 'user', 'users': ['alex']}]
    opts['home'] = {'extra_cards': [{'type': 'custom:popup-card', 'hash': '#manual-room', 'cards': []}]}
    assert len([c for c in _walk(gen(opts, s)['config']) if c.get('hash') == '#manual-room']) == 1
