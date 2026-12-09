"""When the other speakers leave (cards/sonos_cards/autonative.py): when the server moves the music to the Sonos itself."""
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parent.parent)]
import pytest  # noqa: E402
import ha_stub  # noqa: E402

pytest.importorskip("voluptuous")   # the CI runner has no Home Assistant deps

A = ha_stub.load("custom_components.yadash.cards.sonos_cards.autonative")


def test_last_non_sonos_speaker_left():
    assert A.left_speakers(["media_player.homepod"], ["media_player.ma_living", "media_player.ma_kitchen"], []) == ["media_player.homepod"]


def test_no_change_means_no_move():
    assert A.left_speakers([], ["media_player.ma_living"], []) == []                                   # was Sonos-only already
    assert A.left_speakers(["media_player.a", "media_player.b"], ["media_player.ma_living", "media_player.b"], ["media_player.b"]) == []   # one non-Sonos speaker is still there
    assert A.left_speakers(["media_player.homepod"], [], []) == []                                     # the group is gone


def test_a_speaker_that_only_dropped_out():
    states = {"media_player.homepod": "unavailable", "media_player.airplay": "idle"}
    assert A.only_dropped(["media_player.homepod"], states.get) is True
    assert A.only_dropped(["media_player.gone"], states.get) is True          # no longer known at all
    assert A.only_dropped(["media_player.airplay"], states.get) is False      # taken out on purpose: still there
    assert A.only_dropped(["media_player.homepod", "media_player.airplay"], states.get) is False
    assert A.only_dropped([], states.get) is False


def test_modes():
    assert A.MODES == ("ask", "auto", "off")
