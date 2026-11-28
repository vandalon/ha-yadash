"""Hiding / showing players in the Home carousel dialog: a Home save never touches a room's carousel and keeps hidden players in the lists."""
import sys

sys.modules["voluptuous_serialize"] = None
import test_yadash_flow as flow   # noqa: E402
from test_yadash import snap   # noqa: E402

SP, TV, POD = "media_player.living_speaker", "media_player.kitchen_tv", "media_player.living_pod"


def _o():
    return {"media": {"players": [{"entity": SP, "type": "music", "room": "living"}, {"entity": POD, "type": "homepod", "room": "living"}, {"entity": TV, "type": "tv"}],
                      "carousel": {"players": [SP, POD, TV], "behaviour": "manual"}},
            "rooms": {"living": {"carousel": {"players": [SP, POD, TV], "main": SP, "behaviour": "manual"}}}}


def test_home_save_hide_keeps_rooms_and_lists():
    cf = flow._load(); S = snap(); o = _o(); room0 = o["rooms"]["living"]["carousel"].copy()
    o2 = cf.carousel_apply(S, o, None, {"players": [SP, TV], "hidden_players": [POD]})   # the dialog posts the shown players and the hidden ones
    pl = {p["entity"]: p for p in o2["media"]["players"]}
    assert pl[POD].get("hidden") is True and pl[SP].get("hidden") is None and len(pl) == 3   # the hidden flag persists, nobody is dropped
    assert o2["rooms"]["living"]["carousel"] == room0   # a Home save never touches a room
    assert POD in o2["media"]["carousel"]["players"]   # a hidden player stays in the stored list (unhiding brings it back in place)
    o3 = cf.carousel_apply(S, o2, None, {"players": [SP, POD, TV], "hidden_players": []})   # show it again
    assert not any(p.get("hidden") for p in o3["media"]["players"]) and o3["rooms"]["living"]["carousel"] == room0


def test_partial_save_leaves_the_rest():
    cf = flow._load(); S = snap(); o = cf.carousel_apply(S, _o(), None, {"hidden_players": [POD]})
    assert o["media"]["carousel"]["players"] == [SP, POD, TV] and o["rooms"]["living"]["carousel"] == _o()["rooms"]["living"]["carousel"]
    o = cf.carousel_apply(S, o, None, {"behaviour": "playing"})   # a key that is not sent keeps its value: hidden players stay hidden
    assert [p["entity"] for p in o["media"]["players"] if p.get("hidden")] == [POD]


def test_room_save_keeps_hidden_players_in_its_list():   # the room dialog posts only the shown players: the hidden ones keep their place in the stored list
    cf = flow._load(); S = snap(); o = cf.carousel_apply(S, _o(), "living", {"players": [TV], "hidden_players": [SP, POD]})
    assert o["rooms"]["living"]["carousel"]["players"] == [SP, POD, TV]
    o = cf.carousel_apply(S, o, "living", {"players": [SP, POD, TV], "hidden_players": []})
    assert not any(p.get("hidden") for p in o["media"]["players"]) and o["rooms"]["living"]["carousel"]["players"] == [SP, POD, TV]


def test_home_carousel_with_one_shown_player_stays_a_carousel():
    S = snap(); o = _o(); o["media"]["players"][1]["hidden"] = o["media"]["players"][2]["hidden"] = True
    cf = flow._load(); M = cf.resolve(S, o)["media"]
    hc = M["carousel"]
    assert hc["players"] == [SP] and hc["multi"] is True   # one shown out of three: a one-slide carousel
    o["media"]["players"] = o["media"]["players"][:1]; o["media"].pop("carousel")
    assert cf.resolve(S, o)["media"]["carousel"]["multi"] is False   # a single player: a plain card


def test_loop_switch_is_stored_only_when_off_and_reaches_every_carousel():
    import test_yadash as T
    cf = flow._load(); S = snap()
    assert "loop" in {k.schema for k in cf.carousel_fields(S, _o(), None)}
    assert cf.carousel_apply(S, _o(), None, {"loop": True}) == _o()   # the default stores nothing
    o = cf.carousel_apply(S, _o(), None, {"loop": False}); assert o["media"]["carousel"]["loop"] is False
    o = cf.carousel_apply(S, o, "living", {"loop": False}); assert o["rooms"]["living"]["carousel"]["loop"] is False
    cars = []
    def walk(x):
        if isinstance(x, dict):
            if x.get("type") == "custom:media-carousel": cars.append(x)
            for v in x.values(): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(T.generator.generate(S, T.options.resolve(S, o)))
    assert cars and all(c.get("loop") is False for c in cars)
    cars.clear(); walk(T.generator.generate(S, T.options.resolve(S, _o())))
    assert cars and all("loop" not in c for c in cars)
