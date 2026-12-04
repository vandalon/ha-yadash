"""YADASH's own text, one file per language: custom_components/yadash/i18n/<lang>.json (sections such as "appliances").

Home Assistant's text (config flow, options, entity names, issues) stays in strings.json and translations/<lang>.json: hassfest allows
only Home Assistant's own keys there. en.json is the full file; another language may leave keys out, and English fills them in.
The files are read once, when this module is imported (Home Assistant imports the integration outside the event loop).
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

DIR = Path(__file__).parent.parent / "i18n"
FALLBACK = "en"
_FILES: dict[str, dict[str, Any]] = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(DIR.glob("*.json"))}


def languages() -> list[str]:
    return sorted(_FILES)


def _fill(base: dict, over: dict) -> dict:
    out = dict(base)
    for k, v in over.items():
        out[k] = _fill(base[k], v) if isinstance(v, dict) and isinstance(base.get(k), dict) else v
    return out


def load(lang: str | None) -> dict[str, Any]:
    """The text of one language ("pt-BR" falls back to "pt"), every missing key taken from English."""
    out = _FILES.get(FALLBACK, {})
    lang = (lang or "").replace("_", "-")
    for code in (lang.split("-")[0], lang):
        if code and code != FALLBACK and code in _FILES: out = _fill(out, _FILES[code])
    return out


def all_words(section: str) -> dict[str, tuple[str, ...]]:
    """Every language merged: {key: words}, English first, no duplicates (names can be typed in any language)."""
    out: dict[str, list[str]] = {}
    for lang in [FALLBACK] + [x for x in languages() if x != FALLBACK]:
        for k, ws in (_FILES[lang].get(section) or {}).items():
            lst = out.setdefault(k, [])
            lst.extend(w for w in ws if w not in lst)
    return {k: tuple(v) for k, v in out.items()}
