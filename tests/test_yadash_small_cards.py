"""Small Bubble cards: below 12 columns a climate card, light or fan slider or vacuum has no controls (only icon, name and state); at 12 columns it keeps them."""
import copy
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402
import test_yadash_climate as TC  # noqa: E402

G = T.generator
BB = G.BB

CARDS = {
    "climate": lambda: BB.climate("climate.a"),
    "humidifier": lambda: BB.climate("humidifier.a"),
    "water heater": lambda: BB.climate("water_heater.a"),
    "light slider": lambda: BB.light_slider("light.a", color={"action": "navigate", "navigation_path": "#x-color"}),
    "fan slider": lambda: BB.fan_slider("fan.a"),
    "vacuum": lambda: BB.vacuum("vacuum.a", {"fan_speed_list": ["low", "high"]}),
}


def controls(c):
    """The controls a card shows: its buttons and menus, and the plus / minus of a climate card."""
    return bool(c.get("sub_button")) or (c.get("card_type") == "climate" and not c.get("hide_temperature"))


def strip(card, cols, wrap=False):
    node = dict(copy.deepcopy(card), grid_options={"columns": cols}) if not wrap else {"type": "vertical-stack", "cards": [copy.deepcopy(card)], "grid_options": {"columns": cols}}
    secs = [{"type": "grid", "cards": [node]}]
    G.strip_short_tile_features(secs)
    n = secs[0]["cards"][0]
    return n["cards"][0] if wrap else n


@pytest.mark.parametrize("kind", CARDS)
def test_full_width_keeps_controls(kind):
    c = strip(CARDS[kind](), 12)
    assert controls(c) and G.SHORT_NAME_CSS not in (c.get("styles") or "")


@pytest.mark.parametrize("kind", CARDS)
@pytest.mark.parametrize("cols", [3, 4, 6, 8, 11])
def test_short_has_no_controls(kind, cols):
    c = strip(CARDS[kind](), cols)
    assert not controls(c)
    assert c["styles"].endswith(G.SHORT_NAME_CSS)   # name and state one line each


@pytest.mark.parametrize("kind", CARDS)
def test_short_stack_counts(kind):   # a resized pop-up card can be a stack: the card inside follows its width
    assert not controls(strip(CARDS[kind](), 6, wrap=True))
    assert controls(strip(CARDS[kind](), 12, wrap=True))


def test_mhi_air_conditioner_on_home():   # the owner's case: an air conditioner with the MHI card is a half-width Bubble climate card on Home
    s = TC.with_climate("climate.a", "climate.airco_x_mhi_air_conditioner")
    o = {"home": {"climate": {"main": "climate.a", "acs": [{"entity": "climate.airco_x_mhi_air_conditioner", "card": "mhi", "name": "Bedroom"}]}}}
    cs = [c for c in TC.climate_cards(T.gen(o, s)) if c["entity"] == "climate.airco_x_mhi_air_conditioner" and c.get("type") == BB.BUBBLE]
    assert cs and all(c["grid_options"]["columns"] < 12 and not controls(c) for c in cs)


def test_main_light_color_popup_has_light_name():   # like the other colour pop-ups: the light's name (room word removed), not "<room> color"
    p = T.popups(T.gen())
    assert p["#living-color"]["name"] == "All"   # light.living_all "Living All"
