"""The Assistant card (custom:chat-assistant) is only on / drawn where the card is provided (snap["cards"])."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402


def _cfg(opts, cards):
    s = T.snap(); s["cards"] = cards
    return T.gen(opts, s), s


def test_assistant_default_off_without_the_card():
    out, s = _cfg({}, [])   # a conversation.* entity exists (snap), the card is not provided
    assert "chat-assistant" not in json.dumps(out["config"])
    assert (T.options.resolve(s, {}).get("home", {}).get("assistant") or {}).get("enabled") is not True


def test_assistant_default_on_with_the_card():
    out, s = _cfg({}, ["chat-assistant"])
    assert (T.options.resolve(s, {})["home"]["assistant"] or {}).get("enabled") is True
    assert "custom:chat-assistant" in json.dumps(out["config"])


def test_stored_on_without_the_card_draws_nothing():
    out, _ = _cfg({"home": {"assistant": {"enabled": True}}}, [])
    assert "chat-assistant" not in json.dumps(out["config"])


def _fav_popups(features):
    s, o = T._two_players()
    for e, v in s["states"].items():
        if e.startswith("media_player."): v["attributes"]["supported_features"] = features
    return [h for h, c in T.popups(T.gen(o, s)).items() if "custom:sonos-favorites" in json.dumps(c) and not h.startswith("#hp-")]   # (a HomePod pop-up keeps its own favourites)


def test_player_without_browse_media_gets_no_favourites_block():
    assert _fav_popups(131072) != []   # BROWSE_MEDIA: the favourites block stays
    assert _fav_popups(0) == []   # a Cast / HEOS / DLNA speaker: the plain player pop-up, no favourites card
