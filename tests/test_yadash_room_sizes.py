"""rooms.<r>.sizes[entity | 'carousel'] (the editor's grip on a room pop-up card): every card sits in the pop-up's own 12 columns; a size is its grid_options.columns (a tile: whole cells of the row), a phone gets phone_columns (at most 2 a row)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402


def pop(opts):
    return T.popups(T.gen({"rooms": {"living": opts}}, T.snap()))["#room-living"]["cards"]


def card(cards, ent):
    return next(c for c in cards if c.get("entity") == ent)


def go(opts, ent):
    return card(pop(opts), ent).get("grid_options") or {}


def cam_snap():
    s = T.snap(); e = "camera.living_cam"
    s["states"][e] = {"entity_id": e, "state": "idle", "attributes": {"friendly_name": "Living Cam"}}
    s["entities"].append({**{k: None for k in s["entities"][0]}, "entity_id": e, "area_id": "living", "platform": "demo"})
    return s


def test_no_sizes_changes_nothing():
    assert pop({"sizes": {}}) == pop({})


def test_one_grid_no_tile_grids():   # no tile grid card (sizes as #root > :nth-child spans) is left: every card is a child of the pop-up's grid
    for cards in (pop({}), pop({"sizes": {"switch.living_plug": 8}}), pop({"popup_columns": 2})):
        assert not any(c.get("type") == "grid" for c in cards)
        assert "nth-child" not in str(cards)


def test_tile_default_is_one_cell():   # 3 a row (4 of 12), a phone 2 a row
    assert go({}, "switch.living_plug") == {"columns": 4, "phone_columns": 6}
    assert go({}, "binary_sensor.living_door") == {"columns": 4, "phone_columns": 6}


def test_tile_size_is_its_columns():
    assert go({"sizes": {"switch.living_plug": 8}}, "switch.living_plug") == {"columns": 8, "phone_columns": 6}
    assert go({"sizes": {"sensor.living_humidity": {"columns": 8}}}, "sensor.living_humidity")["columns"] == 8
    assert go({"sizes": {"switch.living_plug": 8}}, "sensor.living_humidity")["columns"] == 4   # the other tiles keep their cell
    assert go({"sizes": {"switch.living_plug": 6}}, "switch.living_plug") == {"columns": 6}   # a half is a half (it was 2 of the 3 cells), also on a phone


def test_columns_option_changes_the_cells():
    assert go({"popup_columns": 2}, "switch.living_plug") == {"columns": 6}
    assert go({"popup_columns": 2, "sizes": {"switch.living_plug": 6}}, "switch.living_plug") == {"columns": 6}
    assert go({"popup_columns": 4}, "switch.living_plug") == {"columns": 3, "phone_columns": 6}
    assert go({"popup_columns": 4, "sizes": {"switch.living_plug": 6}}, "switch.living_plug") == {"columns": 6}   # half of the row on a phone too
    assert go({"popup_columns": 1}, "switch.living_plug") == {"columns": 12}


def test_full_width_card_gets_a_width():   # 6 of the 12 pop-up columns, so two halves sit next to each other
    c = card(pop({"sizes": {"light.living_all": 6}}), "light.living_all")
    assert c["grid_options"] == {"columns": 6} and "width: calc" not in str(c.get("styles") or "")
    assert go({"sizes": {"light.living_all": 4}}, "light.living_all") == {"columns": 4, "phone_columns": 6}   # a phone: at most 2 a row


def test_two_halves_side_by_side():   # a tile and a full-width card, both half: the same grid, 6 + 6 columns
    cards = pop({"sizes": {"light.living_all": 6, "switch.living_plug": 6}})
    assert card(cards, "light.living_all")["grid_options"]["columns"] + card(cards, "switch.living_plug")["grid_options"]["columns"] == 12


def test_full_width_of_a_tile_is_the_whole_row():   # also on a phone
    assert go({"sizes": {"switch.living_plug": 12}}, "switch.living_plug") == {"columns": 12}


def test_full_width_is_the_default_of_a_full_width_card():
    assert pop({"sizes": {"light.living_all": 12}}) == pop({})


def test_parts_name_each_card():   # the editor's parts: one id per card of the pop-up (no tile grid ids)
    r = T.gen({"rooms": {"living": {}}}, T.snap())
    ids = [i for p in r["room_parts"]["living"] for i in p["ids"]]
    assert "tile|switch.living_plug" in ids and "tile|sensor.living_humidity" in ids and not any(i.startswith("grid|") for i in ids)


def test_found_camera_keeps_its_height():   # a camera of the room: one cell (a phone: the whole row), its stored height on the card
    e = "camera.living_cam"
    cam = card(T.popups(T.gen({"rooms": {"living": {"sizes": {e: {"rows": 6}}}}}, cam_snap()))["#room-living"]["cards"], e)
    assert "height: 376px" in str(cam["styles"]) and cam["grid_options"]["columns"] == 4 and cam["grid_options"]["phone_columns"] == 12
    cam = card(T.popups(T.gen({"rooms": {"living": {}}}, cam_snap()))["#room-living"]["cards"], e)
    assert "_cell" not in cam and "rows" not in cam.get("grid_options", {})
