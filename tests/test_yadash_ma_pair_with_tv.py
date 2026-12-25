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
            chips = [c for card in sl["cards"] if card.get("type") in ("custom:mushroom-chips-card", "custom:yadash-chips-card") for c in card["chips"]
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
            sw = [c for c in sl["cards"] if c.get("type") in ("custom:mushroom-chips-card", "custom:yadash-chips-card") and any((x.get("tap_action") or {}).get("action") == "fire-dom-event" for x in c["chips"])]
            assert len(sw) == 1 and _right(sw[0]) == (86, 8)   # bottom row, outermost right
            icons = [x["icon"] for x in sw[0]["chips"]]
            assert icons == sorted(icons, key=["mdi:music-box-multiple-outline", "mdi:speaker", "mdi:television", "mdi:apple"].index)   # music, TV, Apple TV from left to right
            if sl["option"] != "media_player.ma_woonkamer": continue
            k = len(sw[0]["chips"]); stack = sl["cards"][0]["card"]["cards"]
            chips = [c for c in stack if c.get("type") in ("custom:mushroom-chips-card", "custom:yadash-chips-card")]
            vol = [c for c in chips if "vol_slider" in (c["chips"][0].get("tap_action") or {})]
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


def test_select_carousel_visibility_only_tracks_home_takeover():
    s = _with_dining(_snap(), area="dining")
    entity = "input_select.player"
    s["states"][entity] = T.S("Sonos", options=["Auto", "Sonos", "TV", "Apple TV"])
    cfg = {"media": {"carousel": {"main": TRIO[0], "players": TRIO, "select_entity": entity}},
           "rooms": {"living": {"carousel": {"players": [TRIO[0], TRIO[2], TRIO[1]]}}}}
    out = T.gen(cfg, s)
    [home] = [c for section in T.cards(out) for c in section["cards"] if c.get("type") == "custom:media-carousel"]
    [room] = _carousels(T.popups(out)["#room-living"], [])
    assert room["entity"] == entity and "visibility" not in room
    assert all(c.get("entity") != entity for c in T._walk(home["visibility"]))
    assert [sl["option"] for sl in home["slides"]] == ["Sonos", "Apple TV", "TV"]
    assert [sl["option"] for sl in room["slides"]] == ["Sonos", "TV", "Apple TV"]
    for choice in ("Sonos", "TV", "Apple TV"):
        s["states"][entity]["state"] = choice
        for car in (home, room):
            assert [sl["option"] for sl in car["slides"] if all(_met(c, s["states"]) for c in sl["when"])] == [choice]
    assert "carousel" not in _home_shows(s, cfg, eetkamer="playing", ma_eetkamer="playing")
    assert "carousel" in _home_shows(s, cfg, eetkamer="playing", ma_eetkamer="playing", atv_woonkamer="playing")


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



def _dial(s, players=None):
    o = {"general": {"two_finger_volume": True}, **({"media": {"players": players}} if players else {})}
    out = generator.generate(s, options.resolve(s, o))
    return out, out["config"]["yadash_behaviour"]["dial"]


def _ma(o):
    return next(p for p in o["media"]["players"] if p["entity"] == "media_player.ma_woonkamer")


def test_volume_automatic_music_assistant_player_uses_its_sonos():
    for ma_state in ("idle", "playing"):   # the Sonos plays TV audio; its Music Assistant player is idle (or also says playing)
        s = _snap()
        s["states"]["media_player.woonkamer"] = T.S("playing", friendly_name="Sonos Woonkamer", source="TV", source_list=["TV"], supported_features=0x3FFFF)
        s["states"]["media_player.ma_woonkamer"]["state"] = ma_state
        out, dial = _dial(s)
        assert dial["home"] == "media_player.ma_woonkamer" and dial["rooms"]["#room-living"] == "media_player.ma_woonkamer"   # the player; its volume target below
        assert dial["volume"]["media_player.ma_woonkamer"] == "media_player.woonkamer"
        txt = json.dumps(out["config"])
        assert '"vol_slider": "media_player.woonkamer"' in txt and "{% set v = 'media_player.woonkamer' %}" in txt   # the volume chip too
        assert '"vol_slider": "media_player.ma_woonkamer"' not in txt
    for f in ("yadash-b-two-finger.js",):
        assert "D.volume" in (Path(generator.__file__).parent.parent / "frontend" / f).read_text()


def test_volume_self_uses_the_player_itself():
    s = _snap()
    out, dial = _dial(s, [{"entity": "media_player.ma_woonkamer", "type": "music", "volume_entity": "self"}])
    assert "media_player.ma_woonkamer" not in dial["volume"]
    txt = json.dumps(out["config"])
    assert '"vol_slider": "media_player.ma_woonkamer"' in txt and "{% set v = 'media_player.ma_woonkamer' %}" in txt


def test_volume_explicit_pick_drives_the_chip_and_the_dial():
    s = _snap()
    out, dial = _dial(s, [{"entity": "media_player.ma_woonkamer", "type": "music", "volume_entity": "media_player.woonkamer_tv"}])
    assert dial["volume"]["media_player.ma_woonkamer"] == "media_player.woonkamer_tv"
    txt = json.dumps(out["config"])
    assert '"vol_slider": "media_player.woonkamer_tv"' in txt and "{% set v = 'media_player.woonkamer_tv' %}" in txt


def _rx_snap():   # a receiver in the TV's room and one in another room
    s = _snap()
    for eid, area, dev in (("media_player.receiver", "living", "d_rx"), ("media_player.other_receiver", "kitchen", "d_rx2")):
        s["states"][eid] = T.S("on", friendly_name=eid, source="HDMI ARC", supported_features=0x3FFFF)
        s["entities"].append({"entity_id": eid, "area_id": area, "device_id": dev, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "denonavr", "unique_id": eid})
        s["devices"].append({"id": dev, "area_id": area, "model": "AVR", "manufacturer": "Denon", "name": eid})
    return s


def _pick(auto, states, own):   # runs the dial's live rule (frontend/yadash-b-two-finger.js autoVol) in node
    import shutil, subprocess
    import pytest
    if not shutil.which("node"): pytest.skip("node not installed")
    js = (Path(generator.__file__).parent.parent / "frontend" / "yadash-b-two-finger.js").read_text()
    fn = re.search(r"const autoVol = (.*?);   //", js).group(1)
    return subprocess.run(["node", "-e", "const f = %s; console.log(f(%s, %s, %s))" % (fn, json.dumps(states), json.dumps(auto), json.dumps(own))], capture_output=True, text=True, check=True).stdout.strip()


def test_volume_automatic_tv_uses_the_receiver_only_while_it_plays_the_tv():
    s = _rx_snap()
    out, dial = _dial(s)
    a = dial["auto"]["media_player.woonkamer_tv"]
    assert "media_player.receiver" in a["rx"]
    assert "media_player.other_receiver" not in a["rx"]   # another room: never a match
    assert "media_player.atv_woonkamer" not in a["rx"] and "media_player.ma_woonkamer" not in a["rx"]   # no Apple TV ("TV" app) or Music Assistant player
    tv = "media_player.woonkamer_tv"
    on = lambda src, state="on": {"media_player.receiver": {"state": state, "attributes": {"source": src}}}
    rx_only = {**a, "rx": ["media_player.receiver"]}
    assert _pick(rx_only, on("HDMI ARC"), tv) == "media_player.receiver"
    assert _pick(rx_only, on("eARC"), tv) == "media_player.receiver"
    assert _pick(rx_only, on("Spotify"), tv) == tv   # another source: the TV itself
    assert _pick(rx_only, on("HDMI ARC", "off"), tv) == tv   # off: the TV itself
    two = {"media_player.receiver": {"state": "on", "attributes": {"source": "TV"}}, "media_player.woonkamer": {"state": "playing", "attributes": {"source": "TV"}}}
    assert _pick({**a, "rx": ["media_player.receiver", "media_player.woonkamer"]}, two, tv) == tv   # two matches: not clear, the TV itself


def test_volume_tv_with_a_setting_has_no_live_guess():
    s = _rx_snap()
    for v in ("self", "media_player.receiver"):
        out, dial = _dial(s, [{"entity": "media_player.woonkamer_tv", "type": "tv", "volume_entity": v}])
        assert "media_player.woonkamer_tv" not in dial["auto"]


def test_volume_control_field_in_the_player_dialog_and_saved():
    import test_yadash_flow as TF   # noqa: E402
    F = TF._load()   # config_flow with a stub selector module
    s = _snap()
    for e in ("media_player.ma_woonkamer", "media_player.woonkamer_tv", "media_player.atv_woonkamer"):   # every kind of player
        assert "volume_entity" in [str(k) for k in F.player_fields(s, {}, e)]
    o = F.player_apply(s, {}, "media_player.ma_woonkamer", {"volume_entity": "self"})
    assert _ma(o)["volume_entity"] == "self"
    o = F.player_apply(s, o, "media_player.ma_woonkamer", {"volume_entity": "media_player.woonkamer"})
    assert _ma(o)["volume_entity"] == "media_player.woonkamer"
    o = F.player_apply(s, o, "media_player.ma_woonkamer", {"volume_entity": "auto"})   # automatic: nothing stored
    assert "volume_entity" not in _ma(o)


def _vol_chips(out, target):
    found = []
    def walk(x):
        if isinstance(x, dict):
            if x.get("type") in ("custom:mushroom-chips-card", "custom:yadash-chips-card") and any((c.get("tap_action") or {}).get("vol_slider") == target for c in x.get("chips") or []): found.append(x)
            for v in x.values(): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(out["config"])
    return found


def test_volume_chip_without_a_volume_level_becomes_minus_mute_plus():
    def chips(f):   # the Sonos (the Music Assistant player's volume target) with these supported_features
        s = _snap()
        s["states"]["media_player.woonkamer"]["attributes"]["supported_features"] = f
        out, _d = _dial(s)
        return [(c["tap_action"].get("vol_btn"), c["icon"][-40:]) for card in _vol_chips(out, "media_player.woonkamer")[:1] for c in card["chips"]]
    assert [b for b, _i in chips(4 | 8 | 1024)] == [None]   # a volume level (VOLUME_SET): the slider chip as before
    assert [b for b, _i in chips(8 | 1024)] == ["down", "mute", "up"]   # no level: - mute +
    assert [b for b, _i in chips(1024)] == ["down", "up"]   # only what the player supports
    assert [b for b, _i in chips(8)] == ["mute"]
    assert chips(0) == []   # no volume control at all: no chip
    assert "volume_up" in (Path(generator.__file__).parent.parent / "frontend" / "yadash-b-player-menus.js").read_text()
    assert "& 4" in (Path(generator.__file__).parent.parent / "frontend" / "yadash-b-two-finger.js").read_text()   # the dial: off without a volume level (checked live)


def test_tv_and_apple_tv_cards_get_the_volume_chip():
    s = _rx_snap()
    s["states"]["media_player.other_receiver"]["attributes"]["supported_features"] = 8 | 1024   # an IR receiver: no volume level, - mute +
    out, _d = _dial(s, [{"entity": "media_player.atv_woonkamer", "type": "apple_tv", "volume_entity": "media_player.other_receiver"}])
    tv = _vol_chips(out, "media_player.woonkamer_tv")
    assert tv and [c["tap_action"].get("vol_btn") for c in tv[0]["chips"]] == [None]   # the TV reports a level: the slider chip
    assert "media_player.receiver" in tv[0]["chips"][0]["tap_action"]["vol_auto"]["rx"]   # automatic: its receiver while that plays the TV's sound
    atv = _vol_chips(out, "media_player.other_receiver")   # the Apple TV card's chip, on its Volume control
    assert atv and [c["tap_action"].get("vol_btn") for c in atv[0]["chips"]] == ["down", "mute", "up"]
