"""The settings the LG / Apple TV remote cards saved survive a regenerate; owner options changed in YADASH still win."""
import copy
import importlib.util
from pathlib import Path

_spec = importlib.util.spec_from_file_location("remote_keep", Path(__file__).parent.parent / "custom_components" / "yadash" / "engine" / "remote_keep.py")
_m = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(_m)
merge_remote_cards, MARK = _m.merge_remote_cards, _m.MARK

LG, ATV = "custom:webos-touchpad", "custom:atv-touchpad"


def dash(*cards):
    return {"views": [{"cards": [{"type": "custom:bubble-card", "cards": [c]} for c in cards]}]}


def cards(d):
    return [p["cards"][0] for p in d["views"][0]["cards"]]


def lg(**k):
    return {"type": LG, "entity": "media_player.lg", "source_order": ["HDMI 1"], "tv_controls": "never", "source_rows": 1, **k}


def first_write(gen):
    return merge_remote_cards(None, dash(gen))


def test_first_run_and_marker():
    d = first_write(lg()); c = cards(d)[0]
    assert c["source_order"] == ["HDMI 1"] and c[MARK]["tv_controls"] == "never" and "type" not in c[MARK]


def test_card_saved_keys_are_kept():
    stored = first_write(lg()); c = cards(stored)[0]
    c.update(button_rows=[["a"]], volume_slider=True, haptics=False, card_mod={"style": "x"}, source_order=["Netflix", "HDMI 1"], hide_sources=["HDMI 2"])
    out = merge_remote_cards(copy.deepcopy(stored), dash(lg()))
    n = cards(out)[0]
    assert n["button_rows"] == [["a"]] and n["volume_slider"] is True and n["haptics"] is False and n["card_mod"] == {"style": "x"}
    assert n["source_order"] == ["Netflix", "HDMI 1"] and n["hide_sources"] == ["HDMI 2"]


def test_changed_option_wins_untouched_option_loses_to_card():
    stored = first_write(lg()); cards(stored)[0].update(source_order=["X"], tv_controls="always")
    out = merge_remote_cards(stored, dash(lg(tv_controls="auto")))   # owner changed tv_controls only
    n = cards(out)[0]
    assert n["tv_controls"] == "auto" and n["source_order"] == ["X"]


def test_cleared_option_goes_and_card_deleted_key_stays_deleted():
    stored = first_write(lg(volume_entity="media_player.bar")); c = cards(stored)[0]
    del c["source_rows"]
    n = cards(merge_remote_cards(stored, dash(lg())))[0]
    assert "volume_entity" not in n and "source_rows" not in n


def test_no_marker_card_wins_but_missing_key_stays_generated():
    stored = dash(lg()); cards(stored)[0].update(source_order=["Y"]); del cards(stored)[0]["tv_controls"]
    n = cards(merge_remote_cards(stored, dash(lg())))[0]
    assert n["source_order"] == ["Y"] and n["tv_controls"] == "never"


def test_new_removed_and_renamed_entities():
    stored = first_write(lg()); cards(stored)[0]["button_rows"] = [["a"]]
    other = lg(); other["entity"] = "media_player.lg2"
    n = cards(merge_remote_cards(stored, dash(other)))[0]
    assert "button_rows" not in n and n["entity"] == "media_player.lg2"
    assert merge_remote_cards(stored, {"views": []}) == {"views": []}


def test_duplicates_follow_their_popup_after_reordering_or_removal():
    def layout(*names):
        return {"views": [{"cards": [{"type": "custom:popup-card", "hash": "#" + n, "cards": [lg()]} for n in names]}]}
    stored = merge_remote_cards(None, layout("a", "b"))
    a, b = cards(stored)
    a["button_rows"] = [["a"]]
    b["button_rows"] = [["b"]]
    reordered = cards(merge_remote_cards(stored, layout("b", "a")))
    assert [c["button_rows"] for c in reordered] == [[["b"]], [["a"]]]
    removed = cards(merge_remote_cards(stored, layout("b")))
    assert removed[0]["button_rows"] == [["b"]]


def test_migrating_lg_to_the_managed_element_keeps_its_id_and_settings():
    stored = first_write(lg())
    old = cards(stored)[0]
    old.update(source_order=["Netflix", "HDMI 1"], hide_sources=["YouTube"])
    new = lg()
    new["type"] = _m.MANAGED_LG
    migrated = cards(merge_remote_cards(stored, dash(new)))[0]
    assert migrated["type"] == _m.MANAGED_LG
    assert migrated[_m.REMOTE_ID] == old[_m.REMOTE_ID]
    assert migrated["source_order"] == ["Netflix", "HDMI 1"]
    assert migrated["hide_sources"] == ["YouTube"]


def test_types_do_not_mix():
    stored = first_write(lg()); cards(stored)[0]["button_rows"] = [["a"]]
    atv = {"type": ATV, "entity": "media_player.lg", "volume_row": "top"}
    assert "button_rows" not in cards(merge_remote_cards(stored, dash(atv)))[0]


def test_empty_and_malformed_stored():
    for bad in (None, {}, [], "x", 5, {"views": "x"}, {"views": [None, {"cards": [{"type": LG}, {"type": LG, "entity": 3}]}]}, {"views": [{"cards": [{"type": LG, "entity": "media_player.lg", MARK: "junk", "source_order": 7}]}]}):
        d = merge_remote_cards(bad, dash(lg())); assert cards(d)[0]["entity"] == "media_player.lg"


def test_stable_second_run_does_not_change():
    stored = first_write(lg()); cards(stored)[0]["button_rows"] = [["a"]]
    once = merge_remote_cards(copy.deepcopy(stored), dash(lg()))
    assert merge_remote_cards(copy.deepcopy(once), dash(lg())) == once
