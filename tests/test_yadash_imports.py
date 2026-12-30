"""Every module of the YADASH integration (and the card integrations it bundles) imports only what Home Assistant
itself provides: the standard library, homeassistant, voluptuous and Home Assistant's own core dependencies.
(23 Nov: ws.py imported voluptuous_serialize, which HA 2026.11 no longer ships; the integration failed to load.)"""
import ast
import json
import re
import sys
from pathlib import Path

CC = Path(__file__).parent.parent / "custom_components"
HA_CORE = {"homeassistant", "voluptuous", "aiohttp", "yarl", "PIL", "multidict", "attr", "jinja2", "orjson", "awesomeversion", "yaml", "hass_frontend"}   # hass_frontend: the frontend integration's own package (home-assistant-frontend), always there
# Remotes load pyatv through Core Apple TV. The opt-in Sonos transport uses
# codecs supplied by the already configured Core Sonos integration.
FROM_CORE = {"apple_tv_remote": {"pyatv"}, "sonos_cards": {"soco"}}


def _imports(path):
    tree = ast.parse(path.read_text())
    for n in ast.walk(tree):   # also imports inside functions
        if isinstance(n, ast.Import):
            for a in n.names: yield a.name.split(".")[0]
        elif isinstance(n, ast.ImportFrom) and n.level == 0 and n.module:
            yield n.module.split(".")[0]


def _bundled():
    block = (CC / "yadash" / "bundle.py").read_text().split("CARDS:", 1)[1].split("\n}", 1)[0]
    return re.findall(r'^    "(\w+)": \(', block, re.M)


def _card_dir(c):   # next to yadash in the source repository, inside yadash/cards in the exported ha-yadash package
    return CC / c if (CC / c).is_dir() else CC / "yadash" / "cards" / c


def test_only_home_assistant_provided_imports():
    files = list((CC / "yadash").rglob("*.py")) + [f for c in _bundled() if _card_dir(c).is_dir() for f in _card_dir(c).glob("*.py")]
    bad = {}
    for f in files:
        for m in _imports(f):
            if m in sys.stdlib_module_names or m in HA_CORE or m == "custom_components" or m in FROM_CORE.get(f.parent.name if "cards" in f.parts else f.relative_to(CC).parts[0], ()): continue
            bad.setdefault(str(f.relative_to(CC)), []).append(m)
    assert not bad, "imports Home Assistant does not provide: %s" % bad


def test_no_extra_requirements():
    for c in ["yadash"] + _bundled():
        if (_card_dir(c) / "manifest.json").exists():   # the exported package has no manifest of the bundled cards
            assert json.loads((_card_dir(c) / "manifest.json").read_text()).get("requirements", []) == [], c
