"""The energy flow (Home Assistant's energy-distribution card) in the power pop-up: no water by default.
The card has no option for it, so the generator gives it NO_WATER_CSS (YADASH card-styles). The setting "show_water" is in the
power form, the form that opens when you tap the flow card in edit mode."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

G = T.generator


def flows(out):
    found = []
    def walk(n):
        if isinstance(n, dict):
            if n.get("type") == "energy-distribution": found.append(n)
            for v in n.values(): walk(v)
        elif isinstance(n, list):
            for v in n: walk(v)
    walk(out)
    return found


def gen(power=None):
    s = T.snap(); s["states"]["sensor.home_power"] = T.S("1")
    return T.gen({"home": {"power": {"home_power": "sensor.home_power", **(power or {})}}}, s)


def test_water_hidden_by_default():
    fs = flows(gen())
    assert fs and all(f.get("styles") == G.NO_WATER_CSS for f in fs)


def test_show_water_brings_it_back():
    fs = flows(gen({"show_water": True}))
    assert fs and all("styles" not in f for f in fs)


def test_css_hides_only_water():
    css = G.NO_WATER_CSS
    assert ".circle-container.water { visibility: hidden" in css   # the slot stays: the other circles keep their place
    assert "gas" not in css   # gas stays as it is


def test_power_form_has_the_setting():
    import test_yadash_flow as TF
    pytest.importorskip("voluptuous")
    cf = TF._load()
    S = {"states": {}, "entities": []}
    f = {str(k.schema): k for k in cf.home_section_fields(S, {}, "power")}
    assert "show_water" in f and f["show_water"].default() is False
    out = cf.home_section_apply(S, {}, "power", {"shown": True, "show_water": True})
    assert out["power"]["show_water"] is True
    out = cf.home_section_apply(S, out, "power", {"shown": True, "show_water": False})
    assert "show_water" not in (out.get("power") or {})   # off = the default: nothing stored
