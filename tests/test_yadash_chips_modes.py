"""The two mode chips (away/guest, night/do not disturb): found by whole words of an existing entity, none created."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

O = T.options


def snap(*ents):
    s = T.snap()
    for e, n in ents: s["states"][e] = T.S("off", friendly_name=n)
    return s


def test_mode_entity_found_and_ranked():
    s = snap(("binary_sensor.guest_present", "Guest present"), ("input_boolean.guest_mode", "Guest mode"), ("switch.night_light", "Night light"), ("input_boolean.do_not_disturb", "DND"), ("light.guest_room", "Guest room"))
    assert O.mode_entity(s, "away") == "input_boolean.guest_mode"
    assert O.mode_entity(s, "night") == "input_boolean.do_not_disturb"
    d = snap(("switch.panel_night_mode", "Panel night mode"), ("input_boolean.thermostat_away", "Thermostat away"), ("switch.speaker_night_sound", "x"))
    assert O.mode_entity(d, "night") is None and O.mode_entity(d, "away") is None   # one device's setting is no home mode
    d["entities"] = [e for e in d["entities"] if e["entity_id"] != "switch.panel_night_mode"] + [{"entity_id": "switch.night_mode", "device_id": None, "hidden_by": None, "disabled_by": None}]
    d["states"]["switch.night_mode"] = T.S("off", friendly_name="Night mode")
    assert O.mode_entity(d, "night") == "switch.night_mode"
    assert O.mode_entity(snap(("switch.nightstand", "x")), "night") is None and O.mode_entity(T.snap(), "away") is None


def test_kinds_suggest_and_chip():
    assert {"away", "night"} <= {k for k, _l, _i in O.CHIP_KINDS}
    s = snap(("input_boolean.vacation", "Vacation"))
    assert "away" in O.suggest_chips(s) and "night" not in O.suggest_chips(s)
    j = json.dumps(T.generator.generate(s, O.resolve(s, {"general": {"chips": ["away", "night"]}}))["config"])
    assert "input_boolean.vacation" in j and '"action": "toggle"' in j
    assert "away" not in O.suggest_chips(T.snap())


def _bar(s, chips=None):
    """The chips of the fixed top bar the generator renders (the card whose style pins it at the top)."""
    g = {"chips": chips} if chips is not None else {}
    cfg = T.generator.generate(s, O.resolve(s, {"general": g} if g else {}))["config"]
    def walk(x):
        if isinstance(x, dict):
            if x.get("type") in ("custom:mushroom-chips-card", "custom:yadash-chips-card") and "position: fixed" in json.dumps([x.get("card_mod"), x.get("styles")]): yield x
            for v in x.values(): yield from walk(v)
        elif isinstance(x, list):
            for v in x: yield from walk(v)
    return [c for b in walk(cfg) for c in b["chips"]]


def test_picker_equals_bar():
    import sys as _s
    from test_yadash_edit import _load_ws
    _load_ws(); cf = _s.modules["hdflow.config_flow"]
    sel = lambda o: next(k for k in cf.settings_fields(o, "general", ()) if k.schema == "chips").default()
    assert len(O.CHIP_KINDS) == 11 and len({k for k, _l, _i in O.CHIP_KINDS}) == 11 and not {"assistant", "location"} & {k for k, _l, _i in O.CHIP_KINDS}
    # default: no chips (the bar is empty until the user adds some)
    assert sel({}) == []
    # a stored list: the picker shows it as is, and the bar renders one entry per kind that has something to show
    stored = ["weather", "lights", "away", "night"]
    assert sel({"general": {"chips": stored}}) == stored
    s = snap(("light.kitchen", "Kitchen"), ("input_boolean.guest_mode", "Guest mode"))
    s["states"]["weather.home"] = T.S("sunny")
    bar = _bar(s, stored); icons = json.dumps(bar)
    assert "weather.home" in icons and "light.turn_off" in icons and "input_boolean.guest_mode" in icons and len(bar) == 3   # night: no entity, no chip (it stays selected in the picker)
    # entity-less away and night: both stay selected in the picker, neither renders
    s2 = T.snap()
    assert sel({"general": {"chips": ["away", "night"]}}) == ["away", "night"] and _bar(s2, ["away", "night"]) == []
