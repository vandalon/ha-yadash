"""The fixed top bar on Home: chips in full-width rows of near-equal size (frontend/yadash-b-chip-rows.js), at most one presence chip per user."""
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

O = T.options
JS = Path(__file__).parent.parent / "custom_components/yadash/frontend/yadash-b-chip-rows.js"


@pytest.mark.skipif(not shutil.which("node"), reason="needs node")
def test_split_rule_fewest_rows_bigger_first():
    cases = [(5, 4), (7, 4), (8, 4), (6, 4), (9, 4), (3, 4), (1, 4), (7, 3), (6, 6), (4, 1), (0, 4), (5, 0)]
    src = "import { rows } from %s; console.log(JSON.stringify(%s.map(([n, p]) => rows(n, p))));" % (json.dumps(JS.as_uri()), json.dumps(cases))
    out = json.loads(subprocess.run(["node", "--input-type=module", "-e", src], capture_output=True, text=True, check=True).stdout)
    assert out == [[3, 2], [4, 3], [4, 4], [3, 3], [3, 3, 3], [3], [1], [3, 2, 2], [6], [1, 1, 1, 1], [], [1, 1, 1, 1, 1]]


def test_bar_marks_itself_for_the_rows_and_has_no_lone_centred_chip():
    s = T.snap()
    cfg = T.generator.generate(s, O.resolve(s, {"general": {"chips": ["weather", "lights", "alerts"]}}))["config"]
    style = json.dumps([_top(cfg).get("card_mod"), _top(cfg).get("styles")])
    assert "--yadash-chip-rows" in style and "last-child" not in style and "flex: 1 1 auto" in style


def test_one_presence_chip_per_user():
    s = T.snap()
    pc = [{"user": "u1", "person": "person.a"}, {"user": "u1", "person": "person.b"}, {"user": "u2", "person": "person.b"}]
    cfg = T.generator.generate(s, O.resolve(s, {"general": {"chips": ["presence"]}, "access": {"presence_chips": pc}}))["config"]
    chips = _top(cfg)["chips"]
    assert [c["conditions"][0]["users"] for c in chips] == [["u1"], ["u2"]]


def _top(cfg):
    return next(c for c in _walk(cfg) if c.get("type") in ("custom:mushroom-chips-card", "custom:yadash-chips-card") and "position: fixed" in json.dumps([c.get("card_mod"), c.get("styles")]))


def _walk(x):
    if isinstance(x, dict):
        yield x
        for v in x.values(): yield from _walk(v)
    elif isinstance(x, list):
        for v in x: yield from _walk(v)
