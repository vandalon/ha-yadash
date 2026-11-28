"""Talk bar (Home + rooms) and Assist chip are on by default when HA can do them; a stored value always wins."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

PL = "media_player.living_speaker"


def _snap(tts=True, assist=True, players=None):
    s = T.snap(); s["cards"] = ["chat-assistant"]   # the Assistant card is provided here (without it the default is off)
    if not tts: s["states"].pop("tts.cloud"); s["entities"] = [e for e in s["entities"] if not e["entity_id"].startswith("tts.")]
    if not assist: s["states"].pop("conversation.home_assistant"); s["entities"] = [e for e in s["entities"] if not e["entity_id"].startswith("conversation.")]
    for e, a in (players or {}).items(): s["states"][e] = T.S("idle", friendly_name=e, **a)
    return s


def _pills(x): return [c for c in T._walk(x) if c.get("type") == "custom:tts-pill"]
def _home(out): return [c for c in T.cards(out)[0]["cards"] if c.get("type") == "custom:tts-pill"]
def _room(out, rid="living"): return _pills(T.popups(out)[f"#room-{rid}"])
def _assist(out): return "#assistant" in T.popups(out)


def test_defaults_on_when_tts_and_assist_exist():
    out = T.gen({}, _snap())
    assert _home(out) and _home(out)[0]["players"] == [PL]
    assert _room(out) and _assist(out)


def test_no_tts_no_bars_no_pipeline_no_assist():
    out = T.gen({}, _snap(tts=False, assist=False))
    assert not _home(out) and not _room(out) and not _assist(out)


def test_only_compatible_players_are_defaults():
    s = _snap(players={"media_player.tv": {"device_class": "tv"}, "media_player.nofeat": {"supported_features": 0}})
    assert _home(T.gen({}, s))[0]["players"] == [PL]
    assert "media_player.tv" not in _home(T.gen({}, s))[0]["players"] and "media_player.nofeat" not in _home(T.gen({}, s))[0]["players"]


def test_no_compatible_player_no_home_bar():
    s = _snap(); s["states"].pop(PL); s["entities"] = [e for e in s["entities"] if e["entity_id"] != PL]
    s["states"]["media_player.tv"] = T.S("off", friendly_name="TV", device_class="tv")
    assert not _home(T.gen({}, s))


def test_room_without_player_has_no_field():
    assert not _room(T.gen({}, _snap()), "bedroom")


def test_stored_off_wins():
    assert not _home(T.gen({"home": {"hidden": ["talk"]}}, _snap()))
    assert not _assist(T.gen({"home": {"assistant": {"enabled": False}}}, _snap()))
    assert not _room(T.gen({"rooms": {"living": {"show_tts": False}}}, _snap()))
    assert _home(T.gen({"home": {"tts": {"players": [PL]}}}, _snap(tts=False)))   # stored players show even without a tts entity at the home level


def test_effective_home_is_what_forms_show():
    o = T.options
    h = o.effective_home(_snap(), {})
    assert h["tts"]["players"] == [PL] and h["assistant"]["enabled"] is True
    h = o.effective_home(_snap(tts=False, assist=False), {})
    assert "tts" not in h and "assistant" not in h
    h = o.effective_home(_snap(), {"assistant": {"enabled": False}, "tts": {"players": ["media_player.x"]}})
    assert h["assistant"]["enabled"] is False and h["tts"]["players"] == ["media_player.x"]


def test_tts_script_option_reaches_every_talk_field():
    """home.tts.script: every generated tts-pill (Home bar and room pop-ups) calls that script; untouched = no `script` key."""
    base = T.gen({}, _snap())
    assert all("script" not in p for p in _pills(base["config"]) + _room(base) + _home(base))
    out = T.gen({"home": {"tts": {"script": "script.say_it"}}}, _snap())
    assert _home(out) and _room(out) and all(p.get("script") == "script.say_it" for p in _home(out) + _room(out))
    assert all(p.get("script") == "script.say_it" for p in _pills(out["config"]))


def test_microphone_option_hides_the_intercom_everywhere():
    """home.tts.intercom false: every generated tts-pill gets intercom false; untouched = no key."""
    base = T.gen({}, _snap())
    assert all("intercom" not in p for p in _pills(base["config"]) + _room(base) + _home(base))
    out = T.gen({"home": {"tts": {"intercom": False}}}, _snap())
    assert _home(out) and all(p.get("intercom") is False for p in _pills(out["config"]) + _room(out) + _home(out))


def test_microphone_limits_reach_the_talk_fields_only_when_changed():
    import test_yadash_flow as F
    cf = F._load()
    assert cf.home_apply(T.snap(), {}, {"tts_intercom_max": 60, "tts_intercom_auto_send": 1.5, "tts_intercom_wait": 5}) == {}
    h = cf.home_apply(T.snap(), {}, {"tts_intercom_max": 30, "tts_intercom_wait": 5})
    assert h == {"tts": {"intercom_max": 30}}
    out = T.gen({"home": {"tts": {"intercom_max": 30, "intercom_auto_send": 0}}}, _snap())
    assert all(p.get("intercom_max") == 30 and p.get("intercom_auto_send") == 0 and "intercom_wait" not in p for p in _pills(out["config"]) + _room(out) + _home(out))
