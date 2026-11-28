"""The room tile's playing marker (assets.MEDIA_KIND): only real content counts, not a speaker's own TV input or a TV that is merely on."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

jinja2 = pytest.importorskip("jinja2")
MEDIA_KIND = T.generator.MEDIA_KIND


def kind(players):
    """players: entity -> (state, attributes). Rendered like the tile template, with states() and state_attr() mocked."""
    env = jinja2.Environment()
    st = lambda e: players.get(e, ("unknown", {}))[0]
    attr = lambda e, a: players.get(e, ("", {}))[1].get(a)
    ids = ",".join("'%s'" % e for e in players)
    return env.from_string("{% set P = [" + ids + "] %}" + MEDIA_KIND).render(states=st, state_attr=attr).strip()


SONOS_TV = ("playing", {"source": "TV", "media_content_id": "x-sonos-htastream:RINCON_1:spdif", "media_title": "TV", "media_content_type": "music"})
MA_TV = ("playing", {"source": "TV", "media_content_id": "homeTheater-input", "media_title": "TV Audio"})
WEBOS_ON = ("on", {"device_class": "tv", "source": "ATV"})


def test_speaker_tv_input_and_idle_tv_show_nothing():
    assert kind({"media_player.woonkamer": SONOS_TV}) == ""
    assert kind({"media_player.ma_woonkamer": MA_TV}) == ""
    assert kind({"media_player.woonkamer": SONOS_TV, "media_player.ma_woonkamer": MA_TV, "media_player.woonkamer_tv": WEBOS_ON,
                 "media_player.atv": ("idle", {"device_class": "tv"})}) == ""


def test_real_content_still_counts():
    assert kind({"media_player.tv": ("playing", {"device_class": "tv", "source": "HDMI 1"})}) == "video"
    assert kind({"media_player.tv": ("on", {"device_class": "tv", "media_title": "News"})}) == "video"
    assert kind({"media_player.atv": ("paused", {"device_class": "tv", "media_title": "Film", "media_content_type": "movie"})}) == "video"
    assert kind({"media_player.s": ("playing", {"device_class": "speaker", "media_content_type": "music", "media_title": "Song"})}) == "music"
    assert kind({"media_player.s": ("playing", {"media_content_type": "music", "media_content_id": "spotify:track:1", "media_title": "Song"}), "media_player.woonkamer": SONOS_TV}) == "music"
