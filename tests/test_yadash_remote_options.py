"""Player dialog remote options (Apple TV volume/mute/layout, webOS apps/Live TV/pointer): reach the remote pop-up cards, untouched defaults store nothing."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T
import test_yadash_flow as F

S = T.S


def _snap():
    s = T.snap()
    for eid, name, plat, attrs in (("media_player.lg", "Living LG", "webostv", {"source_list": ["HDMI 1", "Netflix", "YouTube"]}), ("media_player.atv", "Living Apple TV", "apple_tv", {})):
        s["states"][eid] = S("idle", friendly_name=name, **attrs)
        s["entities"].append({"entity_id": eid, "area_id": "living", "device_id": None, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": plat})
    return s


def _cards(o):
    out = T.generator.generate(_snap(), T.options.resolve(_snap(), o))
    cards = []
    def walk(x):
        if isinstance(x, dict):
            if x.get("type") in ("custom:yadash-webos-touchpad", "custom:atv-touchpad"): cards.append(x)
            for v in x.values(): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(out["config"]); walk(out.get("popups"))
    return {c["entity"]: c for c in cards}


def test_untouched_remote_options_change_nothing():
    c = _cards({})
    assert c["media_player.lg"]["live_tv"] is False and c["media_player.lg"]["tv_controls"] == "never" and "pointer_speed" not in c["media_player.lg"] and "hide_sources" not in c["media_player.lg"]
    a = c["media_player.atv"]   # the default look: the original remote (volume row on top, power at its end, home first, skip buttons on the pad)
    assert a["volume_row"] == "top" and a["power_position"] == "bottom" and a["nav_order"] == "home,back,play" and a["player_buttons"] is True and a["bottom_padding"] == 0
    assert not {"volume_entity", "mute_entity", "mute_button"} & set(a)


def test_player_options_reach_the_remote_cards():
    s = _snap(); base = T.options.resolve(s, {})
    o = {"media": {"players": [{**p, **({"live_tv": True, "tv_controls": "auto", "pointer_speed": 1.5, "source_order": ["Netflix"], "hide_sources": ["YouTube"]} if p["entity"] == "media_player.lg" else {}),
                               **({"volume_entity": "media_player.bar", "mute_button": False, "volume_row": "top"} if p["entity"] == "media_player.atv" else {})} for p in base["media"]["players"]]}}
    c = _cards(o)
    assert c["media_player.lg"]["live_tv"] is True and c["media_player.lg"]["tv_controls"] == "auto" and c["media_player.lg"]["pointer_speed"] == 1.5
    assert c["media_player.lg"]["source_order"] == ["Netflix"] and c["media_player.lg"]["hide_sources"] == ["YouTube"]
    a = c["media_player.atv"]
    assert a["volume_entity"] == "media_player.bar" and a["mute_button"] is False and a["volume_row"] == "top" and a["power_position"] == "bottom"


def test_dialog_stores_only_changes():
    cf = F._load(); s = _snap(); o = {"media": {"players": [{"entity": "media_player.lg", "type": "tv"}, {"entity": "media_player.atv", "type": "apple_tv"}]}}
    keys = {k.schema for k in cf.player_fields(s, o, "media_player.lg")}
    assert {"source_order", "hide_sources", "live_tv", "tv_controls", "pointer_speed", "volume_entity"} <= keys and "mute_button" not in keys
    keys = {k.schema for k in cf.player_fields(s, o, "media_player.atv")}
    assert "mute_entity" not in keys and {"volume_entity", "mute_button", "volume_row", "power_position", "nav_order"} <= keys and "live_tv" not in keys
    out = cf.player_apply(s, o, "media_player.lg", {"live_tv": False, "tv_controls": "never", "pointer_speed": 1, "source_order": []})
    assert out["media"]["players"][0] == {"entity": "media_player.lg", "type": "tv"}
    out = cf.player_apply(s, o, "media_player.atv", {"mute_button": True, "volume_row": "bottom", "nav_order": "back,home,play", "volume_entity": "media_player.bar", "power_position": "bottom"})
    assert out["media"]["players"][1] == {"entity": "media_player.atv", "type": "apple_tv", "volume_entity": "media_player.bar", "volume_row": "bottom", "nav_order": "back,home,play"}


def test_camera_tile_interval_and_fit():
    s = _snap(); s["states"]["camera.door"] = S("idle", friendly_name="Door")
    base = {"home": {"snapshot_camera": "camera.door"}}
    cf = F._load()
    sn = lambda o: T.generator.generate(s, T.options.resolve(s, o))
    t = []
    def walk(x):
        if isinstance(x, dict):
            if x.get("type") == "custom:camera-snapshot-card": t.append(x)
            for v in x.values(): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(sn(base)["config"]); assert t and "interval" not in t[0] and "fit" not in t[0]
    t.clear(); walk(sn({"home": {**base["home"], "snapshot_interval": 10, "snapshot_fit": "contain"}})["config"])
    assert t[0]["interval"] == 10 and t[0]["fit"] == "contain"
    assert cf.home_apply(s, {}, {"snapshot_interval": 30, "snapshot_fit": "cover"}) == {}


def test_player_card_source_badge_and_tap_to_seek():
    s = _snap(); base = T.options.resolve(s, {})
    def cards(o):
        out = T.generator.generate(s, T.options.resolve(s, o)); r = []
        def walk(x):
            if isinstance(x, dict):
                if x.get("type") == "custom:advanced-media-card": r.append(x)
                for v in x.values(): walk(v)
            elif isinstance(x, list):
                for v in x: walk(v)
        walk(out["config"]); walk(out.get("popups")); return r
    c = cards({}); assert c and all("show_source" not in x and "source_pos" not in x and "tap_to_seek" not in x for x in c)
    mu = next(p["entity"] for p in base["media"]["players"] if p["type"] == "music")
    o = {"media": {"tap_to_seek": True, "players": [{**p, **({"card_show_source": False, "card_source_pos": "controls"} if p["entity"] == mu else {})} for p in base["media"]["players"]]}}
    c = cards(o); assert c and all(x.get("tap_to_seek") is True for x in c) and any(x.get("show_source") is False and x.get("source_pos") == "controls" for x in c)
    cf = F._load()
    assert cf.player_apply(s, {"media": {"players": [{"entity": mu, "type": "music"}]}}, mu, {"card_show_source": True, "card_source_pos": "top"})["media"]["players"][0] == {"entity": mu, "type": "music"}
    assert "tap_to_seek" in {k.schema for k in cf.media_fields(s, {}, False, False)}
    assert cf.media_apply(s, {}, {"tap_to_seek": False}).get("media", {}).get("tap_to_seek") is None
