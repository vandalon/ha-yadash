"""apexcharts-card strict-checks its config: styles_pass must leave card_mod on it (a `styles` key = config error)."""
import importlib.util
import sys
from pathlib import Path

spec = importlib.util.spec_from_file_location("hd_assets", Path(__file__).parent.parent / "custom_components" / "yadash" / "engine" / "assets.py")
assets = importlib.util.module_from_spec(spec); sys.modules["hd_assets"] = assets; spec.loader.exec_module(assets)


def test_apexcharts_keeps_card_mod():
    apex = {"type": "custom:apexcharts-card", "card_mod": {"style": "ha-card{}"}}
    tile = {"type": "tile", "card_mod": {"style": "ha-card{}"}}
    tree = [{"type": "vertical-stack", "cards": [apex, tile]}]
    assets.styles_pass(tree)
    assert "styles" not in apex and apex["card_mod"] == {"style": "ha-card{}"}
    assert tile["styles"] == "ha-card{}" + assets.FIT_NAME_CSS and "card_mod" not in tile
