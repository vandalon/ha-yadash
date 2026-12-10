"""rooms.<r>.popup_columns: the tile grids of a room pop-up get that many columns; unset = automatic as before."""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402


def cols(opts):   # the switch tile's columns (of 12) and phone columns
    pop = T.popups(T.gen(opts))["#room-living"]
    g = next(c for c in pop["cards"] if c.get("entity") == "switch.living_plug")["grid_options"]
    assert not any(c.get("type") == "grid" for c in pop["cards"])   # one grid: the pop-up's own
    return g["columns"], g.get("phone_columns", g["columns"])


def test_popup_columns_1_and_3():
    assert cols({"rooms": {"living": {"popup_columns": 1}}}) == (12, 12)
    assert cols({"rooms": {"living": {"popup_columns": 3}}}) == (4, 6)


def test_unset_stays_automatic():   # 3 a row, a phone 2 (switches) or 1 (devices)
    assert cols({}) == (4, 6)


def test_room_cameras_are_one_tile_column():
    s = T.snap(); s["states"]["camera.living_cam"] = T.S("idle")
    s["entities"].append(dict(s["entities"][0], entity_id="camera.living_cam", device_id="d_living"))
    pop = T.popups(T.gen({"rooms": {"living": {"popup_columns": 2}}}, s))["#room-living"]
    cam = [c for c in pop["cards"] if c.get("type") == "picture-entity"]
    assert len(cam) == 1 and cam[0]["grid_options"] == {"columns": 6} and "'_cam'" not in str(pop)   # one cell, not the full width
