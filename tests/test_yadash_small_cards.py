"""Narrow Bubble cards: a climate card, light or fan slider or vacuum that is narrow on the page shows no controls.
The width is measured on the page (frontend/yadash-b-narrow.js sets the attribute yadash-narrow), and the card's own styles
(bubble.NARROW_CSS) hide the controls then. So the generated card always has its controls, and always carries those styles."""
import copy
import re
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402
import test_yadash_climate as TC  # noqa: E402

G = T.generator
BB = G.BB
FRONT = Path(__file__).parent.parent / "custom_components/yadash/frontend"

CARDS = {
    "climate": lambda: BB.climate("climate.a"),
    "humidifier": lambda: BB.climate("humidifier.a"),
    "water heater": lambda: BB.climate("water_heater.a"),
    "light slider": lambda: BB.light_slider("light.a", color={"action": "navigate", "navigation_path": "#x-color"}),
    "fan slider": lambda: BB.fan_slider("fan.a"),
    "vacuum": lambda: BB.vacuum("vacuum.a", {"fan_speed_list": ["low", "high"]}),
}
SLIDERS = ("light slider", "fan slider")


def controls(c):
    """The controls a card has in its config: its buttons and menus, its slider, and the plus / minus of a climate card."""
    return bool(c.get("sub_button")) or c.get("button_type") == "slider" or (c.get("card_type") == "climate" and not c.get("hide_temperature"))


def strip(card, cols):
    secs = [{"type": "grid", "cards": [{"type": "grid", "columns": 2, "cards": [dict(copy.deepcopy(card), grid_options={"columns": cols})]}]}]
    G.strip_short_tile_features(secs)
    return secs[0]["cards"][0]["cards"][0]


@pytest.mark.parametrize("kind", CARDS)
def test_card_carries_the_narrow_styles(kind):
    c = CARDS[kind]()
    assert controls(c)
    assert BB.NARROW_CSS in c["styles"]
    if kind in SLIDERS: assert BB.NARROW_SLIDER_CSS in c["styles"]   # a narrow slider: on / off look, no slide


def test_narrow_css_hides_the_controls():
    for sel in (".bubble-sub-button-container", ".bubble-temperature-container", ".bubble-range-value"):
        assert ":host([yadash-narrow]) " + sel in BB.NARROW_CSS


@pytest.mark.parametrize("kind", CARDS)
@pytest.mark.parametrize("cols", [3, 4, 6, 12])
def test_generator_keeps_controls(kind, cols):   # the page decides by the real width: a grid shows one column on a phone, so the config keeps everything
    assert controls(strip(CARDS[kind](), cols))


def test_mhi_air_conditioner_on_home():   # the owner's case: an air conditioner with the MHI card is a half-width Bubble climate card on Home
    s = TC.with_climate("climate.a", "climate.airco_x_mhi_air_conditioner")
    o = {"home": {"climate": {"main": "climate.a", "acs": [{"entity": "climate.airco_x_mhi_air_conditioner", "card": "mhi", "name": "Bedroom"}]}}}
    cs = [c for c in TC.climate_cards(T.gen(o, s)) if c["entity"] == "climate.airco_x_mhi_air_conditioner" and c.get("type") == BB.BUBBLE]
    assert cs and all(BB.NARROW_CSS in c.get("styles", "") for c in cs)


def test_narrow_behaviour_is_always_on():
    src = (FRONT / "yadash-behaviour.js").read_text()
    assert 'narrow: "narrow"' in src and re.search(r'CORE = \[[^\]]*"narrow"', src)
    js = (FRONT / "yadash-b-narrow.js").read_text()
    assert 'toggleAttribute("yadash-narrow"' in js and "ResizeObserver" in js


def test_main_light_color_popup_has_light_name():   # like the other colour pop-ups: the light's name (room word removed), not "<room> color"
    p = T.popups(T.gen())
    assert p["#living-color"]["name"] == "All"   # light.living_all "Living All"


def test_color_dots_show_the_exact_color():   # a dot stands for a light colour: never the theme's (light mode: softened) named colour
    p = T.popups(T.gen())["#living-color"]
    chips = next(c for c in p["cards"] if c.get("card_type") == "sub-buttons")
    for name, rgb in (("red", [255, 0, 0]), ("orange", [255, 120, 0]), ("blue", [0, 60, 255])):
        hx = "#%02x%02x%02x" % tuple(rgb)
        assert "color: %s !important" % hx in chips["styles"]
        assert "var(--%s-color)" % name not in chips["styles"]
