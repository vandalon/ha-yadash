"""ma_twin: the Music Assistant player of a speaker is found by the shared unique_id first, names / areas only as a fallback."""
import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location("yd_discovery", Path(__file__).parent.parent / "custom_components" / "yadash" / "engine" / "discovery.py")
D = importlib.util.module_from_spec(spec); spec.loader.exec_module(D)


def _snap():
    ent = lambda e, p, u, a="lr": {"entity_id": e, "platform": p, "unique_id": u, "area_id": a}
    st = lambda n, ma=False: {"attributes": {"friendly_name": n, **({"active_queue": "q"} if ma else {})}}
    return {"entities": [ent("media_player.woonkamer", "sonos", "RINCON_1"), ent("media_player.ma_woonkamer", "music_assistant", "RINCON_9"),
                         ent("media_player.arc_speaker", "music_assistant", "RINCON_1")],
            "states": {"media_player.woonkamer": st("Woonkamer"), "media_player.ma_woonkamer": st("Woonkamer", True), "media_player.arc_speaker": st("Arc", True)}}


def test_unique_id_beats_name():
    assert D.ma_twin(_snap(), "media_player.woonkamer") == "media_player.arc_speaker"   # same RINCON uid, although another MA player has the matching name


def test_name_when_no_id_link_and_itself():
    s = _snap(); s["entities"][2]["unique_id"] = "RINCON_2"
    assert D.ma_twin(s, "media_player.woonkamer") == "media_player.ma_woonkamer"
    assert D.ma_twin(s, "media_player.ma_woonkamer") == "media_player.ma_woonkamer"
    assert D.ma_twin(s, "media_player.nope") is None


def test_homepod_airplay_id_and_explicit_none():
    ent = lambda e, p, u: {"entity_id": e, "platform": p, "unique_id": u, "area_id": "a"}
    s = {"entities": [ent("media_player.kid", "apple_tv", "AA:BB:CC:DD:EE:02"), ent("media_player.kid_2", "music_assistant", "apaabbccddee02")],
         "states": {"media_player.kid": {"attributes": {}}, "media_player.kid_2": {"attributes": {"active_queue": "q"}}}}
    assert D.ma_twin(s, "media_player.kid") == "media_player.kid_2" and D.link_how(s, "media_player.kid", "media_player.kid_2") == "airplay"
    assert D.ma_twin(s, "media_player.kid", "none") is None


def test_airplay_player_found_through_the_device_mac():
    ent = lambda e, p, u, d=None: {"entity_id": e, "platform": p, "unique_id": u, "device_id": d, "area_id": None}
    s = {"entities": [ent("media_player.arc", "sonos", "RINCON_1", "d1"), ent("media_player.arc_2", "music_assistant", "ap5caaabbccdd")],
         "devices": [{"id": "d1", "macs": ["5caaabbccdd"]}],
         "states": {"media_player.arc": {"attributes": {}}, "media_player.arc_2": {"attributes": {"active_queue": "q"}}}}
    assert D.ma_twin(s, "media_player.arc") == "media_player.arc_2" and D.link_how(s, "media_player.arc", "media_player.arc_2") == "airplay"
