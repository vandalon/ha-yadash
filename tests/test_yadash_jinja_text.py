"""Texts the owner types into the options (apostrophes, quotes, braces, backslashes) must not break the generated Jinja templates."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

jinja2 = pytest.importorskip("jinja2")

NASTY = ["auto's", 'say "hi"', "a {{ b }} c", "x {% if %}", "back\\slash", "it's 'quoted' \"both\""]


def _strings(x):
    if isinstance(x, str): yield x
    elif isinstance(x, dict):
        for v in x.values(): yield from _strings(v)
    elif isinstance(x, list):
        for v in x: yield from _strings(v)


def _templates(out):
    return [s for s in _strings([out["config"], out.get("room_sensors"), out.get("alerts")]) if "{{" in s or "{%" in s]


@pytest.mark.parametrize("text", NASTY)
def test_text_options_keep_every_template_valid(text):
    keys = ("text_appliance_off", "text_motion", "text_quiet", "text_lights_off", "text_at_home", "text_running")
    out = T.gen({"general": {k: text for k in keys}})
    env = jinja2.Environment()
    for t in _templates(out):
        if t != text: env.parse(t)   # a syntax error raises (a heading that is only the text is no template)
