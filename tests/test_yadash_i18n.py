"""i18n/<lang>.json: valid JSON, only keys that en.json has, short appliance words follow the whole-word rule."""
import json
import re
from pathlib import Path

D = Path(__file__).parent.parent / "custom_components" / "yadash" / "i18n"
EN = json.loads((D / "en.json").read_text(encoding="utf-8"))


def _keys(d, pre=""):
    return {pre + k for k in d} | {x for k, v in d.items() if isinstance(v, dict) for x in _keys(v, pre + k + ".")}


def test_language_files_are_valid_and_use_english_keys():
    files = sorted(D.glob("*.json"))
    assert len(files) > 1
    for p in files:
        assert re.fullmatch(r"[a-z]{2,3}(-[A-Z][A-Za-z]{1,3})?", p.stem), p.name
        d = json.loads(p.read_text(encoding="utf-8"))
        assert _keys(d) <= _keys(EN), (p.name, _keys(d) - _keys(EN))


def test_appliance_words_are_lower_case_lists():
    for p in sorted(D.glob("*.json")):
        for k, ws in json.loads(p.read_text(encoding="utf-8")).get("appliances", {}).items():
            assert isinstance(ws, list) and all(isinstance(w, str) and w and w == w.lower() and w == w.strip() for w in ws), (p.name, k)


def test_merged_words_and_fallback():
    import test_yadash as T
    I = T._load("i18n")
    w = I.all_words("appliances")
    assert w["washing_machine"][0] == "washing machine" and "wasmachine" in w["washing_machine"] and "pralka" in w["washing_machine"]
    assert I.load("pt-BR")["appliances"]["oven"] == ["forno"] and I.load("xx")["appliances"]["oven"][0] == "oven"
