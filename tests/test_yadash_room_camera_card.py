"""A room's camera_card is an ordinary extra card: the editor can move, resize and remove it; a stored size wins over 12 columns."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402
migrate_options = T.options.migrate_options

CAM = {"type": "custom:scrypted-camera-card", "camera": "camera.living_cam"}


def pop(opts):
    return T.popups(T.gen({"rooms": {"living": opts}}, T.snap()))["#room-living"]


def test_migrates_into_extra_cards_once():
    o = migrate_options({"rooms": {"living": {"camera_card": CAM}}})
    r = o["rooms"]["living"]
    assert "camera_card" not in r and r["extra_cards"] == [dict(CAM, grid_options={"columns": 12})]
    assert migrate_options(o) == o


def test_stored_size_is_kept():
    c = [x for x in pop({"extra_cards": [dict(CAM, grid_options={"columns": 4, "rows": 3})]})["cards"] if x.get("type") == CAM["type"]]
    assert c and c[0]["grid_options"] == {"columns": 4, "rows": 3}


def test_old_camera_card_is_full_width():
    c = [x for x in pop({"camera_card": CAM})["cards"] if x.get("type") == CAM["type"]]
    assert c and c[0]["grid_options"] == {"columns": 12}


def test_printer_without_camera_keeps_room_cards_without_an_entity():
    import json
    s = T.snap()
    s["devices"][0]["name"] = "Living"
    opts = {"home": {"printer": {"room": "living", "printer": "demo"}},
            "rooms": {"living": {"own_names": ["switch.living_plug"], "extra_cards": [
                {"type": "tile", "entity": "switch.living_plug"},
                {"type": "markdown", "content": "Printer note"}]}}}
    room = json.dumps(T.popups(T.gen(opts, s))["#room-living"])
    assert "Printer note" in room and '"name": "Plug"' in room
    assert "ha-bambulab-print_status-card" in room
