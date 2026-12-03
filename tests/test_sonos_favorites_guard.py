"""Fixes in sonos-favorites.js that must not get lost."""
from pathlib import Path

JS = (Path(__file__).parent.parent / "custom_components/yadash/cards/sonos_cards/frontend/sonos-favorites.js").read_text()


def test_merged_favorite_tag():
    assert 'return "S + MA"' in JS and "x.ma_too = true" in JS


def test_long_press_does_not_lift_the_cover():
    assert ".t img{pointer-events:none;-webkit-touch-callout:none;-webkit-user-drag:none}" in JS
