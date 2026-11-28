"""A room with a Sonos + its Music Assistant player (same unique_id), an Apple TV and a TV: the music player keeps its own card.
The Apple TV is named like the room ("Woonkamer"), the Music Assistant device "MA Woonkamer": a name match must not pair the
Apple TV with the Sonos's Music Assistant player."""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402
options, generator = T.options, T.generator

UID = "RINCON_38420B41C21501400"


def _snap():
    s = T.snap()
    s["states"].pop("media_player.living_speaker"); s["entities"] = [e for e in s["entities"] if e["entity_id"] != "media_player.living_speaker"]   # only the living room's real players
    add = [("media_player.woonkamer", "sonos", UID, None, "d_arc", T.S("idle", friendly_name="Sonos Woonkamer", source_list=["TV"], supported_features=0x3FFFF)),
           ("media_player.ma_woonkamer", "music_assistant", UID, None, "d_ma", T.S("idle", friendly_name="MA Woonkamer", mass_player_type="player", active_queue="q1", supported_features=0x3FFFF)),
           ("media_player.atv_woonkamer", "apple_tv", "AA:BB:CC:DD:EE:01", None, "d_atv", T.S("off", friendly_name="Woonkamer", supported_features=0x3FFFF)),   # real shape: a MAC id, area from the device
           ("media_player.woonkamer_tv", "webostv", "tv1", "living", "d_tv", T.S("on", friendly_name="Televisie", source_list=["HDMI 1"], supported_features=0x3FFFF))]
    add.append(("media_player.woonkamer_2", "music_assistant", "apaabbccddee01", None, "d_atvma", None))   # Music Assistant's AirPlay player of the Apple TV: in the registry, no state
    for eid, plat, uid, area, dev, st in add:
        if st: s["states"][eid] = st
        s["entities"].append({"entity_id": eid, "area_id": area, "device_id": dev, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": plat, "unique_id": uid})
    s["devices"] += [{"id": "d_arc", "area_id": "living", "model": "Arc", "manufacturer": "Sonos", "name": "Woonkamer"},
                     {"id": "d_ma", "area_id": "living", "model": "Arc", "manufacturer": "SONOS", "name": "MA Woonkamer"},
                     {"id": "d_atv", "area_id": "living", "model": "Apple TV 4K", "manufacturer": "Apple", "name": "Woonkamer", "macs": ["523cac72739a"]},
                     {"id": "d_atvma", "area_id": None, "model": "Apple TV 4K Gen3", "manufacturer": "Apple", "name": "Woonkamer"},
                     {"id": "d_tv", "area_id": "living", "model": "OLED55C8PLA", "manufacturer": "LG", "name": "Televisie"}]
    s["ma_entries"] = ["e1"]
    return s


def test_apple_tv_is_not_paired_with_the_sonos_music_assistant_player():
    s = _snap()
    ma_twin = generator.ma_twin   # engine/discovery.py, as the generator uses it
    assert ma_twin(s, "media_player.woonkamer") == "media_player.ma_woonkamer"
    assert ma_twin(s, "media_player.atv_woonkamer") is None
    assert options.excluded_player(s, "media_player.ma_woonkamer") is None   # not hidden "as its Apple TV"


def test_music_player_keeps_its_card_on_home_and_in_the_room():
    s = _snap()
    out = generator.generate(s, options.resolve(s, {}))
    txt = json.dumps(out["config"])
    assert options.resolve(s, {})["media"]["carousel"]["main"] == "media_player.ma_woonkamer"   # the Home carousel's music slide
    assert "media_player.ma_woonkamer" in txt
    pops = T.popups(out)
    room = json.dumps(pops["#room-living"])
    music = [c for c in room.split('"type": "custom:advanced-media-card"')[1:] if '"entity": "media_player.ma_woonkamer"' in c[:200] or '"entity": "media_player.woonkamer"' in c[:200]]
    assert music, "the room pop-up has no card for the Sonos / Music Assistant player"
    assert '"ma_entity": "media_player.ma_woonkamer"' not in json.dumps(out["config"]).split('"entity": "media_player.atv_woonkamer"', 1)[-1][:400], "the Apple TV card must not use the Sonos's Music Assistant player"


def _carousels(x, out):
    if isinstance(x, dict):
        if x.get("type") == "custom:media-carousel": out.append(x)
        for v in x.values(): _carousels(v, out)
    elif isinstance(x, list):
        for v in x: _carousels(v, out)
    return out


def test_every_slide_has_chips_to_the_other_players_without_a_select_helper():
    s = _snap()
    out = generator.generate(s, options.resolve(s, {}))
    home = _carousels(T.cards(out), [])
    room = _carousels(T.popups(out)["#room-living"], [])
    assert home and room
    for car in (home[0], room[0]):
        assert "entity" not in car   # no select helper
        opts = [str(sl["option"]) for sl in car["slides"]]
        assert {"media_player.ma_woonkamer", "media_player.atv_woonkamer", "media_player.woonkamer_tv"} <= set(opts)
        for sl in car["slides"]:
            chips = [c for card in sl["cards"] if card.get("type") == "custom:mushroom-chips-card" for c in card["chips"]
                     if (c.get("tap_action") or {}).get("action") == "fire-dom-event" and "media_carousel" in c["tap_action"]]
            assert sorted(c["tap_action"]["media_carousel"] for c in chips) == sorted(o for o in opts if o != str(sl["option"]))
            icons = {c["tap_action"]["media_carousel"]: c["icon"] for c in chips}
            assert icons.get("media_player.atv_woonkamer", "mdi:apple") == "mdi:apple" and icons.get("media_player.woonkamer_tv", "mdi:television") == "mdi:television"


def _right(card):   # (top, right) of an absolute overlay chip card
    st = card.get("styles") or (card.get("card_mod") or {}).get("style", "")   # the generator turns card_mod into styles
    t = re.search(r"top:(\d+)px", st); r = re.search(r"right:(\d+)px", st)
    return (int(t.group(1)) if t else None, int(r.group(1)) if r else None)


def test_switch_chips_sit_at_the_right_end_of_the_button_row():
    s = _snap()
    out = generator.generate(s, options.resolve(s, {}))
    for car in (_carousels(T.cards(out), [])[0], _carousels(T.popups(out)["#room-living"], [])[0]):
        for sl in car["slides"]:
            sw = [c for c in sl["cards"] if c.get("type") == "custom:mushroom-chips-card" and any((x.get("tap_action") or {}).get("action") == "fire-dom-event" for x in c["chips"])]
            assert len(sw) == 1 and _right(sw[0]) == (86, 8)   # bottom row, outermost right
            icons = [x["icon"] for x in sw[0]["chips"]]
            assert icons == sorted(icons, key=["mdi:music-box-multiple-outline", "mdi:speaker", "mdi:television", "mdi:apple"].index)   # music, TV, Apple TV from left to right
            if sl["option"] != "media_player.ma_woonkamer": continue
            k = len(sw[0]["chips"]); stack = sl["cards"][0]["card"]["cards"]
            chips = [c for c in stack if c.get("type") == "custom:mushroom-chips-card"]
            vol = [c for c in chips if c["chips"][0].get("icon") == "mdi:volume-medium"]
            assert vol and _right(vol[0])[0] == 6   # the volume chip moves to the top right
            row = sorted(_right(c)[1] for c in chips if c not in vol and _right(c)[0] == 86)
            assert row and min(row) >= 8 + 46 * k   # group and input chips sit left of the switch chips, no overlap
            assert len(set(row)) == len(row)


def _with_dining(s, tv=False, playing=False, area="bedroom"):   # a second room (default the base snapshot's bedroom, upstairs) with its own Sonos + Music Assistant pair, listed first
    uid = "RINCON_38420B2241A401400"
    if area not in {a["area_id"] for a in s["areas"]}: s["areas"].append({"area_id": area, "name": area.title(), "icon": None, "floor_id": "ground"})
    rows = [("media_player.eetkamer", "sonos", uid, "d_amp", T.S("playing" if playing else "idle", friendly_name="Sonos Eetkamer", supported_features=0x3FFFF)),
            ("media_player.ma_eetkamer", "music_assistant", uid, "d_ma2", T.S("idle", friendly_name="Eetkamer", mass_player_type="player", active_queue=uid, supported_features=0x3FFFF))]
    if tv: rows.append(("media_player.eetkamer_tv", "webostv", "tv2", "d_tv2", T.S("off", friendly_name="Eetkamer TV", supported_features=0x3FFFF)))
    for eid, plat, u, dev, st in rows:
        s["states"] = {eid: st, **s["states"]}
        s["entities"].insert(0, {"entity_id": eid, "area_id": None, "device_id": dev, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": plat, "unique_id": u})
    s["devices"] += [{"id": "d_amp", "area_id": area, "model": "Amp", "manufacturer": "Sonos", "name": "Eetkamer"}, {"id": "d_ma2", "area_id": area, "model": "Amp", "manufacturer": "SONOS", "name": "Eetkamer"},
                     {"id": "d_tv2", "area_id": area, "model": "OLED", "manufacturer": "LG", "name": "Eetkamer TV"}]
    return s


TRIO = ["media_player.ma_woonkamer", "media_player.atv_woonkamer", "media_player.woonkamer_tv"]


def test_default_home_carousel_is_the_room_with_the_screens():
    s = _with_dining(_snap())
    c = options.resolve(s, {})["media"]["carousel"]
    assert c["main"] == "media_player.ma_woonkamer" and c["players"] == TRIO   # never the dining room's music with the living room's screens


def test_several_rooms_with_a_screen_the_first_one_and_never_mixed():
    s = _with_dining(_snap(), tv=True, area="dining")
    c = options.resolve(s, {})["media"]["carousel"]
    assert c["players"] in (["media_player.ma_eetkamer", "media_player.eetkamer_tv"], TRIO)   # the first room with a screen, only its players


def test_a_stored_list_may_mix_rooms_and_a_picked_main_takes_its_own_room():
    s = _with_dining(_snap())
    mixed = ["media_player.ma_eetkamer", "media_player.atv_woonkamer"]
    assert options.resolve(s, {"media": {"carousel": {"players": mixed}}})["media"]["carousel"]["players"] == mixed
    c = options.resolve(s, {"media": {"carousel": {"main": "media_player.ma_eetkamer"}}})["media"]["carousel"]
    assert c["players"] == ["media_player.ma_eetkamer"]   # the dining room has no screen: no Apple TV / TV of another room


def _met(c, st):
    k = c.get("condition", "state")
    if k == "and": return all(_met(x, st) for x in c["conditions"])
    if k == "or": return any(_met(x, st) for x in c["conditions"])
    if k == "not": return not any(_met(x, st) for x in c["conditions"])
    if k != "state" or c.get("attribute"): return True
    v = (st.get(c["entity"]) or {}).get("state")
    if "state" in c: return v in (c["state"] if isinstance(c["state"], list) else [c["state"]])
    if "state_not" in c: return v not in (c["state_not"] if isinstance(c["state_not"], list) else [c["state_not"]])
    return True


def _home_shows(s, opts=None, **states):   # what the Home column shows for these player states: "carousel" and / or the entities of single player cards
    states = {"woonkamer_tv": "off", **states}   # the living room TV is on in the snapshot: idle unless a case says otherwise
    st = {**s["states"], **{"media_player." + k: {"state": v, "attributes": {}} for k, v in states.items()}}
    out = generator.generate(s, options.resolve(s, opts or {})); seen = set()
    def walk(x):
        if isinstance(x, list): [walk(y) for y in x]; return
        if not isinstance(x, dict): return
        if not all(_met(c, st) for c in (x.get("visibility") or []) + (x.get("conditions") or [] if x.get("type") == "conditional" else [])): return
        if x.get("type") == "custom:media-carousel": seen.add("carousel"); return
        if x.get("type") == "custom:advanced-media-card" and x.get("entity"): seen.add(x["entity"].split(".")[1])
        if x.get("type") == "custom:popup-card": return
        for v in x.values(): walk(v)
    walk(T.cards(out)); return seen


def test_home_falls_back_to_another_ground_floor_room_only_while_the_default_room_is_idle():
    s = _with_dining(_snap(), area="dining")
    assert options.resolve(s, {})["media"]["carousel"]["players"] == TRIO
    assert "ma_eetkamer" in _home_shows(s, eetkamer="playing", ma_eetkamer="playing") or "eetkamer" in _home_shows(s, eetkamer="playing", ma_eetkamer="playing")
    assert "carousel" not in _home_shows(s, eetkamer="playing", ma_eetkamer="playing")
    assert _home_shows(s) & {"carousel"} and not _home_shows(s) & {"eetkamer", "ma_eetkamer"}   # both idle: the default room
    both = _home_shows(s, eetkamer="playing", ma_eetkamer="playing", atv_woonkamer="playing")
    assert "carousel" in both and not both & {"eetkamer", "ma_eetkamer"}   # the default room plays: always the default room
    tv_on = _home_shows(s, eetkamer="playing", ma_eetkamer="playing", woonkamer_tv="on")
    assert "carousel" in tv_on and not tv_on & {"eetkamer", "ma_eetkamer"}   # the TV is on: the default room is in use


def test_upstairs_rooms_never_take_over_unless_ticked():
    s = _with_dining(_snap())   # the dining pair upstairs (bedroom floor)
    up = _home_shows(s, eetkamer="playing", ma_eetkamer="playing")
    assert "carousel" in up and not up & {"eetkamer", "ma_eetkamer"}
    ticked = {"media": {"home_players": TRIO + ["media_player.ma_eetkamer"]}}
    assert _home_shows(s, ticked, eetkamer="playing", ma_eetkamer="playing") & {"eetkamer", "ma_eetkamer"}   # a manual list overrides the automatic one


def test_without_floors_every_room_may_be_on_home():
    s = _with_dining(_snap()); s["floors"] = []
    assert "media_player.ma_eetkamer" in options.resolve(s, {})["media"]["home_eligible"]


def test_a_basement_is_never_the_ground_floor():
    s = _with_dining(_snap(), area="dining")   # living + dining on "ground", the bedroom on "first"
    s["floors"] = [{"floor_id": "cellar", "name": "Cellar", "icon": None, "level": -1}, {"floor_id": "ground", "name": "Ground", "icon": None, "level": 0},
                   {"floor_id": "first", "name": "First", "icon": None, "level": 1}]
    s["areas"].append({"area_id": "cellar_room", "name": "Cellar room", "icon": None, "floor_id": "cellar"})
    s["states"]["media_player.cellar"] = T.S("idle", friendly_name="Cellar speaker", supported_features=0x3FFFF)
    s["entities"].append({"entity_id": "media_player.cellar", "area_id": "cellar_room", "device_id": None, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x", "unique_id": "c1"})
    el = options.resolve(s, {})["media"]["home_eligible"]
    assert "media_player.ma_woonkamer" in el and "media_player.cellar" not in el   # level 0 wins over -1
    s["floors"] = [f for f in s["floors"] if f["floor_id"] != "ground"]
    for a in s["areas"]:
        if a.get("floor_id") == "ground": a["floor_id"] = "first"
    el = options.resolve(s, {})["media"]["home_eligible"]
    assert "media_player.ma_woonkamer" in el and "media_player.cellar" not in el   # no level 0: the lowest level of 0 or more, not the basement



def test_only_negative_levels_the_one_closest_to_zero_is_the_ground_floor():
    s = _with_dining(_snap())   # living (ground) and the dining pair upstairs (first)
    s["floors"] = [{"floor_id": "ground", "name": "Living", "icon": None, "level": -1}, {"floor_id": "first", "name": "Sleeping", "icon": None, "level": -2}]
    el = options.resolve(s, {})["media"]["home_eligible"]
    assert "media_player.ma_woonkamer" in el and "media_player.ma_eetkamer" not in el   # -1 wins over -2
