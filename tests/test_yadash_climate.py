"""Climate: the main thermostat and the other devices are found (no ids or brands), shown as core tiles, with a pop-up each; stored choices win."""
import importlib.util
import re
import json
import sys
from pathlib import Path

ROOT = Path(__file__).parent.parent / "custom_components/yadash/engine"
sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

spec = importlib.util.spec_from_file_location("yclimate", ROOT / "climate.py"); climate = importlib.util.module_from_spec(spec); spec.loader.exec_module(climate)


def with_climate(*ents, hidden=()):
    s = T.snap()
    for e in ents:
        s["states"][e] = T.S("off", friendly_name=e.split(".")[1].replace("_", " ").title(), hvac_modes=["off", "cool"])
        s["entities"].append({"entity_id": e, "area_id": None, "device_id": None, "hidden_by": "user" if e in hidden else None, "disabled_by": None, "entity_category": None, "platform": "x"})
    return s


def tops(out):
    return json.dumps(out["config"])


def climate_cards(out):
    res = []
    def walk(x):
        if isinstance(x, dict):
            if x.get("type") in ("tile", "custom:mushroom-climate-card") and str(x.get("entity", "")).startswith("climate."): res.append(x)
            for v in x.values(): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(out["config"]); return res


def pops(out, hashes=()):
    res = {}
    def walk(x):
        if isinstance(x, dict):
            if x.get("type") in ("custom:popup-card", "custom:bubble-card") and x.get("hash") and (x["hash"] in hashes or re.search(r'"(entity|climate)": "climate\.', json.dumps(x.get("cards")))): res[x["hash"]] = x
            for v in x.values(): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(out["config"]); return res


def test_resolve():
    s = with_climate("climate.hall", "climate.ac_one", "climate.ac_two", "climate.old", hidden=("climate.old",))
    main, acs = climate.resolve(s, {})
    assert main == "climate.ac_one" and [a["entity"] for a in acs] == ["climate.ac_two", "climate.hall"]   # the first found; hidden ones left out
    assert climate.resolve(s, {"main": "climate.hall"})[0] == "climate.hall"
    assert climate.resolve(s, {"acs": []})[1] == [] and climate.resolve(T.snap(), {}) == (None, [])


def test_none_found_no_climate():
    out = T.gen({}, T.snap())
    assert not climate_cards(out) and not pops(out)


def test_one_thermostat():
    out = T.gen({}, with_climate("climate.living_thermostat"))
    cs = climate_cards(out)
    assert [c["entity"] for c in cs] == ["climate.living_thermostat"] and cs[0]["tap_action"]["navigation_path"] == "#living-thermostat"
    assert list(pops(out)) == ["#living-thermostat"] and pops(out)["#living-thermostat"]["cards"][0]["type"] == "thermostat"


def test_thermostat_and_two_acs_are_core_tiles():
    out = T.gen({}, with_climate("climate.a_main", "climate.b_ac", "climate.c_ac"))
    cs = climate_cards(out)
    assert [c["entity"] for c in cs] == ["climate.a_main", "climate.b_ac", "climate.c_ac"]
    assert all(c["type"] == "tile" for c in cs)
    assert all(":host(:not([data-full-row]))" in c["styles"] and "hui-card-features" in c["styles"] for c in cs[1:])   # AC buttons only when wide
    assert not any(c.get("features") for c in cs[1:])   # half-width AC tiles have no mode buttons in the config (not only hidden by CSS)
    assert set(pops(out)) == {"#a-main", "#b-ac", "#c-ac"}
    assert "custom:mushroom-climate-card" not in tops(out)   # no community card for a fresh install


def test_hidden_climate_left_out():
    out = T.gen({}, with_climate("climate.a", "climate.b", hidden=("climate.b",)))
    assert [c["entity"] for c in climate_cards(out)] == ["climate.a"]


def test_stored_choices_win():
    s = with_climate("climate.a", "climate.b", "climate.c")
    o = {"home": {"climate": {"main": "climate.c", "main_name": "Hall", "acs": [{"entity": "climate.a", "name": "Bedroom"}]}}}
    out = T.gen(o, s); cs = {c["entity"]: c for c in climate_cards(out)}
    assert set(cs) == {"climate.c", "climate.a"} and cs["climate.c"]["name"] == "Hall" and cs["climate.a"]["name"] == "Bedroom"
    assert pops(out)["#c"]["name"] == "Hall" and pops(out)["#a"]["name"] == "Bedroom"
    out = T.gen({"home": {"climate": {"acs": []}}}, s)
    assert [c["entity"] for c in climate_cards(out)] == ["climate.a"]   # an explicit empty list = no other devices
    out = T.gen({"home": {"climate": {"acs": [{"entity": "climate.b", "card": "none"}]}}}, s)
    assert pops(out, ["#b"])["#b"]["cards"] == []
    assert not climate_cards(T.gen({"home": {"hidden": ["climate"]}}, s))   # the section is switched off


def test_personal_card_kept():
    s = with_climate("climate.a", "climate.airco_x_mhi_air_conditioner")
    o = {"home": {"climate": {"main": "climate.a", "acs": [{"entity": "climate.airco_x_mhi_air_conditioner", "card": "mhi", "name": "Bedroom"}]}}}
    out = T.gen(o, s)
    cs = {c["entity"]: c for c in climate_cards(out)}
    assert cs["climate.airco_x_mhi_air_conditioner"]["type"] == "custom:mushroom-climate-card"   # the personal tile stays
    p = pops(out)["#airco-x-mhi-air-conditioner"]; assert p["cards"][0]["type"] == "custom:mhi-ac-card" and p["name"] == "Airco X Mhi Air Conditioner"


def test_popup_added_cards():
    s = with_climate("climate.a")
    out = T.gen({"home": {"popups": {"#a": {"cards": [{"type": "markdown", "content": "hi"}]}}}}, s)
    assert [c["type"] for c in pops(out)["#a"]["cards"]] == ["thermostat", "markdown"]


def test_form_apply():
    import test_yadash_flow as F
    cf = F._load()
    s = with_climate("climate.a", "climate.b", "climate.c")
    f = cf.climate_fields(s, {})
    d = {str(k.schema): (k.description or {}).get("suggested_value") for k in f}
    assert d["climate_main"] == "climate.a" and d["climate_acs"] == ["climate.b", "climate.c"] and d.get("climate_details") is None
    assert cf.climate_apply(s, {}, {"climate_main": "climate.a", "climate_acs": ["climate.b", "climate.c"], "climate_details": []}) == {}   # found = automatic: nothing stored
    h = cf.climate_apply(s, {}, {"climate_acs": ["climate.b"]})
    assert h == {"climate": {"acs": [{"entity": "climate.b"}]}}
    h = cf.climate_apply(s, {}, {"climate_acs": []}); assert h["climate"]["acs"] == []
    h = cf.climate_apply(s, {}, {"climate_details": [{"entity": "climate.a", "name": "Hall", "card": "thermostat"}, {"entity": "climate.b", "name": "Bed", "card": "none"}]})
    assert h["climate"] == {"main_name": "Hall", "acs": [{"entity": "climate.b", "name": "Bed", "card": "none"}, {"entity": "climate.c"}]}
    r = cf.home_section_apply(s, h, "climate", None, reset=True); assert r.get("climate") is None
    keep = {"climate": {"acs": [{"entity": "climate.b", "card": "mhi"}], "main": "climate.c"}}
    assert cf.home_section_apply(s, keep, "climate", None, reset=True) == {"climate": {"acs": [{"entity": "climate.b", "card": "mhi"}]}}   # the personal card is never dropped by Reset


def with_mhi(cards=True):
    """Two ESPHome MHI units (climate + the entities the card reads, one device each) and a plain AC; the core tile stays for the plain one."""
    s = with_climate("climate.hall_ac", "climate.zz_plain")
    for dev, pre in (("d1", "bed"), ("d2", "attic")):
        for e in (f"climate.{pre}_mhi_air_conditioner", f"select.{pre}_fan_speed", f"select.{pre}_fan_control_up_down", f"select.{pre}_fan_control_left_right", f"switch.{pre}_3d_auto"):
            s["entities"].append({"entity_id": e, "area_id": None, "device_id": dev, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "esphome"})
        s["states"][f"climate.{pre}_mhi_air_conditioner"] = T.S("off", friendly_name=pre.title(), hvac_modes=["off", "cool"])
    if cards: s["cards"] = ["mhi-ac-card"]
    return s


def test_mhi_detected_from_the_registry():
    s = with_mhi()
    assert climate.mhi_prefix(s, "climate.bed_mhi_air_conditioner") == "bed" and climate.mhi_prefix(s, "climate.zz_plain") is None
    assert climate.default_card(s, "climate.attic_mhi_air_conditioner") == "mhi" and climate.default_card(s, "climate.zz_plain") == "thermostat"
    assert climate.default_card(with_mhi(cards=False), "climate.bed_mhi_air_conditioner") == "thermostat"   # card not provided: core tile


def test_mhi_default_tile_and_popup():
    out = T.gen({"home": {"climate": {"main": "climate.hall_ac"}}}, with_mhi())
    pops_ = pops(out); txt = tops(out)
    assert '"prefix": "bed"' in txt
    tiles = {c["entity"]: c for c in climate_cards(out)}
    assert tiles["climate.bed_mhi_air_conditioner"]["type"] == "custom:mushroom-climate-card" and tiles["climate.zz_plain"]["type"] == "tile"
    assert '"prefix": "attic"' in txt and "thermostat" in json.dumps(pops_["#zz-plain"])
    out = T.gen({"home": {"climate": {"main": "climate.hall_ac"}}}, with_mhi(cards=False))   # card unavailable: core tiles + thermostat pop-ups
    assert "custom:mhi-ac-card" not in tops(out) and all(c["type"] == "tile" for c in climate_cards(out))


def test_mhi_stored_choice_wins_and_form_default():
    import test_yadash_flow as F
    cf = F._load(); s = with_mhi()
    o = {"home": {"climate": {"main": "climate.hall_ac", "acs": [{"entity": "climate.bed_mhi_air_conditioner", "card": "thermostat"}]}}}
    out = T.gen(o, s); assert '"prefix": "bed"' not in tops(out) and {c["entity"]: c["type"] for c in climate_cards(out)}["climate.bed_mhi_air_conditioner"] == "tile"
    f = cf.climate_fields(s, {"climate": {"main": "climate.hall_ac"}})
    rows = next((k.description or {}).get("suggested_value") for k in f if str(k.schema) == "climate_details")
    assert {"entity": "climate.bed_mhi_air_conditioner", "card": "mhi"} in rows and not any(r["entity"] == "climate.zz_plain" for r in rows)   # the detected choice is the default
    h = cf.climate_apply(s, {}, {"climate_details": [{"entity": "climate.bed_mhi_air_conditioner", "card": "mhi"}]})
    assert "card" not in json.dumps(h)   # the default is not stored
    h = cf.climate_apply(s, {}, {"climate_details": [{"entity": "climate.bed_mhi_air_conditioner", "card": "thermostat"}]})
    assert {"entity": "climate.bed_mhi_air_conditioner", "card": "thermostat"} in h["climate"]["acs"]   # switching to the core tile is stored


def test_short_tile_features_are_stripped_but_full_row_keeps_them():
    strip = T.generator.strip_short_tile_features
    half = {"type": "tile", "features": [{"type": "climate-hvac-modes"}], "features_position": "inline", "grid_options": {"columns": 6}}
    full = {"type": "tile", "features": [{"type": "climate-hvac-modes"}], "grid_options": {"columns": 12}}
    other = {"type": "tile", "features": [{"type": "target-temperature"}], "grid_options": {"columns": 6}}
    cfg = [{"cards": [half, full, other]}]; strip(cfg)
    assert "features" not in half and "features_position" not in half and full["features"] and other["features"]
