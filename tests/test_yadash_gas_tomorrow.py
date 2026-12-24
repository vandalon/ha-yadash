"""Tomorrow's gas price on the gas price graph: when an integration with a market price action is set up (EnergyZero), the graph asks it for
today and tomorrow, and shows tomorrow = tomorrow's market price + today's extra (the all-in price now minus the market price now)."""
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash_energy_popup as TP  # noqa: E402

G = TP.generator
JS = Path(__file__).parent.parent / "custom_components/yadash/cards/price_bars/frontend/price-bars.js"


def gas_graph(entries=None):
    s = TP.snap()
    if entries is not None: s["price_entries"] = entries
    out = G.generate(s, TP.options.resolve(s, {}, TP.E))
    return next(c for c in TP.cards(out) if c.get("type") == "custom:price-bars" and c.get("history_days"))


def test_energyzero_gives_tomorrow():
    g = gas_graph({"energyzero": ["ez1"]})
    assert g["tomorrow"] == {"domain": "energyzero", "service": "get_gas_prices", "data": {"config_entry": "ez1", "incl_vat": True}}


def test_no_source_no_tomorrow():
    assert "tomorrow" not in gas_graph() and "tomorrow" not in gas_graph({})


def _tomorrow(prices, all_in, now):
    src = JS.read_text()
    fn = next(line for line in src.splitlines() if line.startswith("const pbValue =")) + "\n"
    fn += re.search(r"function pbTomorrow\(.*?\n}\n", src, re.S).group(0)
    js = fn + f"console.log(JSON.stringify(pbTomorrow({json.dumps(prices)}, {all_in}, new Date({json.dumps(now)}).getTime())));"
    return json.loads(subprocess.run([shutil.which("node"), "-e", js], capture_output=True, text=True, check=True, env={**os.environ, "TZ": "Europe/Amsterdam"}).stdout)


@pytest.mark.skipif(not shutil.which("node"), reason="needs node")
def test_tomorrow_price_from_a_fake_energyzero_response():
    # EnergyZero's answer: one price an hour, as "YYYY-MM-DD HH:MM:SS+00:00" (UTC); a gas day starts at 06:00 local time
    prices = [{"timestamp": "2026-12-08 %02d:00:00+00:00" % h, "price": 0.50} for h in range(5, 24)] + \
             [{"timestamp": "2026-12-09 %02d:00:00+00:00" % h, "price": 0.50 if h < 5 else 0.56} for h in range(0, 24)]
    v = _tomorrow(prices, 1.30, "2026-12-08T15:00:00+01:00")   # all-in now 1.30, market now 0.50: extra 0.80
    assert v == pytest.approx(1.36)
    # tomorrow not known yet (the list stops before tomorrow's gas day): no bar
    assert _tomorrow(prices[:24], 1.30, "2026-12-08T15:00:00+01:00") is None
    assert _tomorrow([], 1.30, "2026-12-08T15:00:00+01:00") is None
