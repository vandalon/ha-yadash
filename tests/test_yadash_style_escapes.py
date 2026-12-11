"""Bubble Card reads a card's `styles` as a JavaScript template literal. A CSS escape such as '\\25BE' is a syntax error there,
and Bubble Card then drops the WHOLE style block (2026-12-10: the car choice tiles lost their 2 lines, small pull-down and icon look)."""
import json
import re
from pathlib import Path

ENGINE = Path(__file__).parent.parent / "custom_components/yadash/engine"
BAD = re.compile(r"\\(?:[0-9]|x(?![0-9a-fA-F]{2})|u(?![0-9a-fA-F]{4}|\{))")   # what a template literal refuses: \1.. octal / bad \x / bad \u


def test_no_css_escape_in_the_engine_sources():
    """A CSS escape written in Python source (as '\\\\25BE') ends up in the styles as \\25BE: write the character itself."""
    hits = []
    for f in ENGINE.glob("*.py"):
        for n, line in enumerate(f.read_text().splitlines(), 1):
            if re.search(r"content:\s*['\"][^'\"]*\\\\[0-9a-fA-F]", line): hits.append(f"{f.name}:{n}")
    assert not hits, "CSS escape in a style string (Bubble Card drops the whole block): " + ", ".join(hits)


def test_the_car_choice_tiles_have_styles_that_bubble_card_can_read():
    src = (ENGINE / "generator.py").read_text()
    m = re.search(r"\.bubble-state::after \{ content: '([^']*)'", src)
    assert m, "the car choice tiles lost their arrow after the state"
    assert not BAD.search(m.group(1).encode().decode("unicode_escape")), m.group(1)


def test_no_generated_styles_break_a_template_literal():
    import test_yadash as T   # the full sample dashboard
    out = T.gen()
    bad = []
    def walk(x):
        if isinstance(x, dict):
            s = x.get("styles")
            if isinstance(s, str) and BAD.search(s): bad.append((x.get("type"), BAD.search(s).group(0)))
            for v in x.values(): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(out["config"])
    assert not bad, json.dumps(bad[:5])
