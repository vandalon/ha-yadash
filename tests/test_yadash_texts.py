"""YADASH user-visible texts: strings.json == translations/en.json, the decided glossary (docs/yadash/text-style-guide.md, Decisions),
label / title length limits, a label for every option key. Offline: only reads files."""
import json
import re
from pathlib import Path

D = Path(__file__).parent.parent / "custom_components" / "yadash"
STR = json.loads((D / "strings.json").read_text(encoding="utf-8"))

# decided-against terms (docs/yadash/text-style-guide.md, Decisions). Code, ids and option keys are not checked, only texts.
BANNED = [r"\b(?:the|a|its|tap|The) cogs?\b", r"\bcog (?:opens|icon|button)", r"[Qq]uick phrases?", r"Reset to defaults?", r"Back to (?:the )?defaults?", r"[Rr]egenerat\w*", r"colour", r"favourite", r"Talk field", r"talk field", r"Talk presets?",
          r"Home carousel", r"Your cards", r"Community cards", r"[Cc]ommunity cards", r"Home column", r"Home page", r"Home view", r"Home sections", r"Home screen", r"Top chips", r"Show on Home",
          r"Players on Home", r"main page", r"\b[Gg]enerate\b", r"\bgenerated\b", r"Added cards"]


def _walk(o, p=""):
    if isinstance(o, dict):
        for k, v in o.items(): yield from _walk(v, p + "/" + k)
    elif isinstance(o, str): yield p, o


def test_strings_json_equals_en_json():
    en = json.loads((D / "translations" / "en.json").read_text(encoding="utf-8"))
    assert STR == en
    assert (D / "strings.json").read_bytes() == (D / "translations" / "en.json").read_bytes()


def test_no_decided_against_terms_in_strings():
    bad = [(p, re.search(b, t)[0]) for p, t in _walk(STR) for b in BANNED if re.search(b, t)]
    assert not bad, bad


def _py_texts(f):
    """String constants of a Python file that are texts: no docstrings, no log messages."""
    import ast
    tree = ast.parse(f.read_text(encoding="utf-8")); skip = set()
    for n in ast.walk(tree):
        if isinstance(n, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)) and n.body and isinstance(n.body[0], ast.Expr) and isinstance(getattr(n.body[0], "value", None), ast.Constant):
            skip.add(id(n.body[0].value))
        if isinstance(n, ast.Call) and getattr(n.func, "attr", "") in ("debug", "info", "warning", "error", "exception", "critical"):
            for c in ast.walk(n): skip.add(id(c))
    for n in ast.walk(tree):
        if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in skip and " " in n.value: yield n.lineno, n.value


def test_no_decided_against_terms_in_python_and_js_texts():
    """Texts with a space in them (not ids) of the integration's Python and frontend files; docstrings, comments and logs are not checked."""
    lit = re.compile(r'"((?:[^"\\\n]|\\.)*\s(?:[^"\\\n]|\\.)*)"')
    bad = []
    for f in list(D.glob("*.py")) + list(D.glob("engine/*.py")):
        for n, t in _py_texts(f):
            for b in BANNED:
                if re.search(b, t): bad.append((f.name, n, re.search(b, t)[0]))
    for f in D.glob("frontend/yadash*.js"):
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            if "console." in line: continue
            code = re.split(r"\s//\s", line)[0]
            for m in lit.finditer(code):
                for b in BANNED:
                    if re.search(b, m[1]): bad.append((f.name, n, re.search(b, m[1])[0]))
    assert not bad, bad[:60]


def test_labels_titles_and_help_limits():
    """Style guide section 8: label 34 characters, screen title 28; help 110 (known long ones are a ratchet that only goes down)."""
    OWNER_FIXED = {"Show on the main screen while playing", "Users who can see all rooms and groups"}   # a label the owner chose in words
    lab = [(p, t) for p, t in _walk(STR) if "/data/" in p and len(t) > 34 and t not in OWNER_FIXED]
    assert not lab, lab
    tit = [(p, t) for p, t in _walk(STR) if p.endswith("/title") and len(t) > 28]
    assert not tit, tit
    long_help = [p for p, t in _walk(STR) if "/data_description/" in p and len(t) > 110]
    assert len(long_help) <= 33, len(long_help)


def test_every_option_key_has_a_label():
    src = (D / "config_flow.py").read_text(encoding="utf-8")
    keys = set(re.findall(r'(?:vol\.(?:Optional|Required)|_opt)\(\s*"([a-z_0-9]+)"', src)) - {"own", "presets", "tts_"}   # own / presets: the presets dialog (its own labels)
    labelled = set()
    for p, _t in _walk(STR):
        m = re.search(r"/data/([a-z_0-9]+)$", p)
        if m: labelled.add(m[1])
    assert not (keys - labelled), sorted(keys - labelled)


def test_help_does_not_quote_labels_that_do_not_exist():
    """Help that names a label in double quotes must name a real one (a few allowed names are menu items)."""
    labels = {t for p, t in _walk(STR) if re.search(r"/(data|menu_options)/[a-z_0-9]+$", p) or p.endswith("/title")}
    ok = {"hidden in HA", "The same player on every screen"}
    for p, t in _walk(STR):
        if "/data_description/" not in p and not p.endswith("/description"): continue
        for q in re.findall(r'"([^"]+)"', t):
            assert q in labels or q in ok or q.endswith("."), (p, q)
