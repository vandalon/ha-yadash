"""The Apple TV gets its own drawing when nothing plays (not the Apple logo), unless the player dialog picked another picture or None."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402
import test_yadash_ma_pair_with_tv as P  # noqa: E402
options, generator = T.options, T.generator

ATV = "media_player.atv_woonkamer"


def _atv_cards(opts=None):
    s = P._snap()
    o = options.resolve(s, opts or {})
    out = generator.generate(s, o)
    found = []
    def walk(x):
        if isinstance(x, dict):
            if x.get("type") == "custom:advanced-media-card" and x.get("entity") == ATV: found.append(x)
            for v in x.values(): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(out["config"])
    return found, o


def test_speaker_art_knows_the_apple_tv():
    assert generator.speaker_art("apple", "apple tv 4k (gen 3)") == "appletv"
    for m in ("appletv6,2", "4k (gen 2)", "gen4k", "apple tv hd", "4k"):
        assert generator.speaker_art("apple", m) == "appletv", m
    assert generator.speaker_art("apple", "macbookair10,1") is None   # other Apple devices keep the Apple logo
    assert generator.speaker_art("apple", "homepod mini") == "homepodmini"
    assert "appletv" in generator.IDLE_ARTS


def test_apple_tv_card_shows_the_apple_tv_drawing():
    cards, _ = _atv_cards()
    assert cards, "no Apple TV card"
    assert all(c.get("idle_art") == "appletv" for c in cards), [c.get("idle_art") for c in cards]


def _with_art(o, art):
    o = json.loads(json.dumps(o))
    for p in o["media"]["players"]:
        if p["entity"] == ATV: p["idle_art"] = art
    return o


def test_own_choice_in_the_player_dialog_wins():
    _, o = _atv_cards()
    cards, _ = _atv_cards(_with_art(o, "streamer"))
    assert cards and all(c.get("idle_art") == "streamer" for c in cards)
    cards, _ = _atv_cards(_with_art(o, "none"))
    assert cards and all("idle_art" not in c for c in cards)
