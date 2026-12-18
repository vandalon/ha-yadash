"""Player kinds by platform / device model, and players that are not real speakers or screens (excluded by default)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402
options = T.options

PL = "media_player.living_speaker"


def _add(s, eid, platform, model=None, state="idle", **attrs):
    s["states"][eid] = T.S(state, friendly_name=eid.split(".")[1], **attrs)
    dev = "dev_" + eid.split(".")[1]
    s["entities"].append({"entity_id": eid, "area_id": "living", "device_id": dev, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": platform, "unique_id": eid})
    s["devices"].append({"id": dev, "area_id": "living", "model": model})
    return s


def test_kinds():
    s = T.snap()
    _add(s, "media_player.kitchen", "apple_tv", "HomePod mini")   # renamed HomePod: the model decides
    _add(s, "media_player.lounge", "apple_tv", "Apple TV 4K")
    _add(s, "media_player.stick", "roku", "Roku Express")
    _add(s, "media_player.chromecast", "cast", "Chromecast with Google TV")
    _add(s, "media_player.nest", "cast", "Google Nest Audio")
    _add(s, "media_player.kodi", "kodi")
    k = {e: options.guess_type(s, e) for e in ("media_player.kitchen", "media_player.lounge", "media_player.stick", "media_player.chromecast", "media_player.nest", "media_player.kodi")}
    assert k == {"media_player.kitchen": "homepod", "media_player.lounge": "apple_tv", "media_player.stick": "tv", "media_player.chromecast": "tv",
                 "media_player.nest": "music", "media_player.kodi": "tv"}


def test_excluded_players_start_hidden_and_get_no_talk_field_or_alert():
    s = T.snap()
    _add(s, "media_player.tablet", "browser_mod", state="unavailable")
    _add(s, "media_player.spotify_me", "spotify")
    _add(s, "media_player.doorbell", "x", supported_features=4)   # volume only: cannot play
    assert options.excluded_player(s, "media_player.tablet") and options.excluded_player(s, "media_player.spotify_me") and options.excluded_player(s, "media_player.doorbell")
    assert not options.excluded_player(s, PL)
    P = options.resolve(s, {})
    assert {"media_player.tablet", "media_player.spotify_me", "media_player.doorbell"} <= set(P["media"]["hidden_players"])
    assert PL in [p["entity"] for p in P["media"]["players"]]
    out = T.generator.generate(s, P)
    assert all(c["players"] == [PL] for c in T._walk(out) if c.get("type") == "custom:tts-pill")
    alert = out["room_sensors"]["living"]["alert"]
    assert "media_player.tablet" not in alert   # the unavailable browser never raises the room alert: not in the list of players checked


def test_linked_pair_shows_the_music_assistant_player():
    assert not options.excluded_player(T.snap(), PL)   # no Music Assistant: the speaker itself
    s = T.snap()
    _add(s, "media_player.ma_living_speaker", "music_assistant", active_queue="q")
    assert options.excluded_player(s, PL) and not options.excluded_player(s, "media_player.ma_living_speaker")
    M = options.resolve(s, {})["media"]
    assert [p["entity"] for p in M["players"]] == ["media_player.ma_living_speaker"] and PL in M["hidden_players"]   # one player: the Music Assistant one
    M = options.resolve(s, {"media": {"players": [{"entity": PL, "type": "music"}]}})["media"]
    assert PL in [p["entity"] for p in M["players"]]   # picked by the user: stays


def test_apple_tv_stays_the_player_next_to_music_assistant():
    s = T.snap()
    _add(s, "media_player.lounge", "apple_tv", "Apple TV 4K")
    _add(s, "media_player.ma_lounge", "music_assistant", active_queue="q")   # Music Assistant lists the Apple TV as an AirPlay speaker
    _add(s, "media_player.ma_kitchen", "music_assistant", active_queue="q"); _add(s, "media_player.kitchen", "apple_tv", "HomePod mini")
    _add(s, "media_player.hp", "apple_tv", None); s["devices"][-1]["model_id"] = "AudioAccessory5,1"   # only a model id: still a HomePod
    _add(s, "media_player.denon", "denonavr", "AVR-X1700H")   # not Apple: never an Apple TV or HomePod
    assert options.guess_type(s, "media_player.hp") == "homepod" and options.guess_type(s, "media_player.denon") == "music"
    assert not options.excluded_player(s, "media_player.lounge") and options.excluded_player(s, "media_player.ma_lounge") == "shown as its Apple TV"
    assert options.excluded_player(s, "media_player.kitchen") and not options.excluded_player(s, "media_player.ma_kitchen")   # a HomePod: still the Music Assistant one
    M = options.resolve(s, {})["media"]
    assert "media_player.lounge" in [p["entity"] for p in M["players"]] and "media_player.ma_lounge" not in [p["entity"] for p in M["players"]]
    assert {p["entity"]: p["type"] for p in M["players"]}["media_player.lounge"] == "apple_tv"


def test_apple_tv_chip_on_the_carousel_with_music_assistant():
    import json
    s = T.snap()
    _add(s, "media_player.ma_living", "music_assistant", active_queue="q"); _add(s, "media_player.tv", "webostv", "OLED")
    _add(s, "media_player.atv", "apple_tv", "Apple TV 4K"); _add(s, "media_player.ma_atv", "music_assistant", active_queue="q")
    s["states"]["input_select.car"] = T.S("Sonos", options=["Auto", "Sonos", "TV", "Apple TV"])
    P = options.resolve(s, {"media": {"carousel": {"main": "media_player.ma_living", "select_entity": "input_select.car",
                                                    "players": ["media_player.ma_living", "media_player.tv", "media_player.atv"]}}})
    assert '"icon": "mdi:set-top-box"' in json.dumps(T.generator.generate(s, P)["config"])   # the switch chip to the Apple TV slide


def test_new_player_joins_a_stored_list():
    s = T.snap()
    o = {"media": {"players": [{"entity": PL, "type": "music", "name": "Mine"}]}}
    _add(s, "media_player.kitchen_speaker", "sonos")
    _add(s, "media_player.tablet", "browser_mod")
    M = options.resolve(s, o)["media"]
    assert [(p["entity"], p.get("new")) for p in M["players"]] == [(PL, None), ("media_player.kitchen_speaker", True)]   # the user's player keeps its settings and place
    assert M["players"][0]["name"] == "Mine" and "media_player.tablet" in M["hidden_players"]


def test_chosen_half_of_a_pair_wins_in_the_home_carousel():
    s = T.snap()
    _add(s, "media_player.woonkamer", "sonos", "Beam"); _add(s, "media_player.ma_woonkamer", "music_assistant", active_queue="q")
    M = options.resolve(s, {})["media"]
    assert "media_player.ma_woonkamer" in [p["entity"] for p in M["players"]] and "media_player.woonkamer" in M["hidden_players"]   # default: the Music Assistant half
    M = options.resolve(s, {"media": {"carousel": {"main": "media_player.woonkamer"}}})["media"]   # the Sonos half chosen: it shows, its twin goes
    assert M["carousel"]["main"] == "media_player.woonkamer" and "media_player.ma_woonkamer" in M["hidden_players"]
    M = options.resolve(s, {"media": {"carousel": {"main": "media_player.ma_woonkamer"}}})["media"]
    assert M["carousel"]["main"] == "media_player.ma_woonkamer" and "media_player.woonkamer" in M["hidden_players"]
