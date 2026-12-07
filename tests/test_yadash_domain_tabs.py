"""Domain tabs: the Cameras tab shows pictures (stills that refresh), grouped by room, not buttons."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

D = T._load("domain_tabs")


def cam_snap(cards=()):
    s = {"areas": [{"area_id": "garden", "name": "Garden"}], "devices": [], "cards": list(cards),
         "entities": [{"entity_id": e, "device_id": None, "area_id": a, "hidden_by": h, "platform": "x"}
                      for e, a, h in (("camera.front", "garden", None), ("camera.back", "garden", "user"), ("camera.shed", None, None))],
         "states": {e: T.S("idle", friendly_name=n) for e, n in (("camera.front", "Front"), ("camera.back", "Back"), ("camera.shed", "Shed"))}}
    return s


def test_camera_tab_shows_pictures():
    P = {"general": {"domain_tabs": True, "tab_domains": ["camera"], "max_columns": 4}, "rooms": {}}
    v = D.domain_views(cam_snap(), P)[0]
    assert v["path"] == "d-camera" and [s["column_span"] for s in v["sections"]] == [3, 3]   # up to 3 per row on a wide screen
    garden, rest = v["sections"]
    assert garden["cards"][0] == {"type": "heading", "heading": "Garden"} and rest["cards"][0]["heading"] == "No room"
    back, front = garden["cards"][1:]
    assert front == {"type": "picture-entity", "entity": "camera.front", "camera_view": "auto", "show_state": False, "show_name": True,
                     "tap_action": {"action": "more-info"}, "grid_options": {"columns": 12}}
    assert back["styles"] == D.HIDDEN_STYLE   # hidden: still there, dimmed
    snapcard = D.domain_views(cam_snap(["camera-snapshot-card"]), P)[0]["sections"][0]["cards"][2]
    assert snapcard["type"] == "custom:camera-snapshot-card" and snapcard["name"] == "Front" and snapcard["interval"] == D.CAM_REFRESH
