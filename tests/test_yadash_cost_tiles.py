"""The cost tiles in the power pop-up (gas, electricity today, total today): text that fits.
The electricity tile has no word "Today", the gas tile drops "Gas · " when narrow, and every amount has 2 decimals in the language's decimal mark."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402
import test_yadash_energy_cost as TE  # noqa: E402

BB = T.generator.BB


def tiles(lang="en"):
    s = T.snap(); s.setdefault("locale", {}).update(language=lang, currency="EUR")
    out = T.generator.generate(s, T.options.resolve(s, {}, TE.PREFS))
    found = []
    def walk(n):
        if isinstance(n, dict):
            if n.get("type") == "horizontal-stack" and n.get("cards") and all(c.get("type") == BB.BUBBLE and c.get("entity") == "sensor.yadash_energy_today" for c in n["cards"]): found.append(n["cards"])
            for v in n.values(): walk(v)
        elif isinstance(n, list):
            for v in n: walk(v)
    walk(T.popups(out)["#power"])
    assert found
    return {c["icon"]: c for c in found[0]}


def test_today_word_removed():
    t = tiles()["mdi:cash"]
    assert "Today" not in json.dumps(t["state_content"]) and "kWh" in json.dumps(t["state_content"])


def test_gas_word_left_out_when_narrow():
    t = tiles()["mdi:fire"]
    assert "Gas" not in json.dumps(t["state_content"])   # the word is in the styles, not in the text
    assert BB.PREFIX_CSS % '"Gas \\u00b7 "' in t["styles"] and "@container yd-tile (max-width: 150px)" in t["styles"]


def test_total_has_two_decimals_and_its_label():
    t = tiles()["mdi:cash-multiple"]
    assert "'%.2f'|format(" in t["name"] and "replace" not in t["name"] and t["name"].startswith("€ ")
    assert t["state_content"] == "{% raw %}Total today{% endraw %}"   # a plain text: a template, or Bubble shows the entity's raw state
    nl = tiles("nl")["mdi:cash-multiple"]
    assert "|replace('.', ',')" in nl["name"]   # Dutch: 6,70


def test_plain_text_becomes_a_template():
    assert BB._text("Electricity") == "{% raw %}Electricity{% endraw %}"
    assert BB._text("Today · {{ x }}") == "Today · {{ x }}" and BB._text(None) is None
