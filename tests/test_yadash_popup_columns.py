"""rooms.<r>.popup_columns: the tile grids of a room pop-up get that many columns; unset = automatic as before."""
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402


def cols(opts):
    pop = T.popups(T.gen(opts))["#room-living"]
    got = {m for c in pop["cards"] if c.get("type") == "grid" and c.get("styles") for m in re.findall(r"repeat\(auto-fill, minmax\(max\(150px, calc\(\(100% - \d+ \* 8px\) / (\d+)\)", c["styles"])}
    auto = any("auto-fit" in c["styles"] for c in pop["cards"] if c.get("type") == "grid" and c.get("styles"))
    return got, auto


def test_popup_columns_1_and_3():
    for n in (1, 3):
        got, auto = cols({"rooms": {"living": {"popup_columns": n}}})
        assert got == {str(n)} and not auto


def test_unset_stays_automatic():
    got, auto = cols({})
    assert auto


def test_room_cameras_are_one_tile_column():
    s = T.snap(); s["states"]["camera.living_cam"] = T.S("idle")
    s["entities"].append(dict(s["entities"][0], entity_id="camera.living_cam", device_id="d_living"))
    pop = T.popups(T.gen({"rooms": {"living": {"popup_columns": 2}}}, s))["#room-living"]
    g = [c for c in pop["cards"] if c.get("type") == "grid" and any(x.get("type") == "picture-entity" for x in c["cards"])]
    assert len(g) == 1 and "/ 2)), 1fr))" in g[0]["styles"] and "'_cam'" not in str(pop)
    assert not [c for c in pop["cards"] if c.get("type") == "picture-entity"]   # none spans the full width
