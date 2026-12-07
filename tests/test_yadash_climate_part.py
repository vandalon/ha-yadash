"""Room pop-up: temperature and humidity sensors are a part of their own (Climate), right above Sensors."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

SENS = {"sensor.study_temperature": "temperature", "sensor.study_humidity": "humidity", "sensor.study_co2": "carbon_dioxide"}


def snap():
    return {"areas": [{"area_id": "study", "name": "Study"}], "devices": [{"id": "d1", "area_id": "study", "name": "d1"}],
            "entities": [{"entity_id": e, "device_id": "d1", "area_id": None, "hidden_by": None} for e in [*SENS, "light.study"]],
            "states": {**{e: {"state": "20", "attributes": {"device_class": dc, "friendly_name": e}} for e, dc in SENS.items()},
                       "light.study": {"state": "on", "attributes": {"friendly_name": "Study light"}}}}


def parts(out):
    return {p["key"]: p for p in out["room_parts"]["study"]}


def headings(out):
    return [c["heading"] for c in T._walk(T.popups(out)["#room-study"]) if c.get("type") == "heading"]


def test_climate_part_above_sensors():
    out = T.gen({}, snap())
    keys = [p["key"] for p in out["room_parts"]["study"]]
    assert "climate" in keys and keys.index("climate") == keys.index("sensors") - 1
    h = headings(out)
    assert h.index("Climate") < h.index("Sensors")
    tiles = [c["entity"] for c in T._walk(T.popups(out)["#room-study"]) if c.get("type") == "tile" and c.get("entity", "").startswith("sensor.")]
    assert tiles == ["sensor.study_temperature", "sensor.study_humidity", "sensor.study_co2"]


def test_climate_part_hide_rename_and_old_order():
    assert "Climate" not in headings(T.gen({"rooms": {"study": {"hidden_parts": ["climate"]}}}, snap()))
    assert "Indoor" in headings(T.gen({"rooms": {"study": {"heading_names": {"climate": "Indoor"}}}}, snap()))
    old = ["header", "tts", "scenes", "media", "light", "other", "cameras", "motion", "curtains", "openings", "switches", "sensors"]   # stored before the Climate part
    keys = [p["key"] for p in T.gen({"rooms": {"study": {"section_order": old}}}, snap())["room_parts"]["study"]]
    assert keys.index("climate") == keys.index("sensors") - 1


def test_devices_keep_their_heading_after_climate():
    s = snap(); s["entities"].append({"entity_id": "vacuum.study", "device_id": "d1", "area_id": None, "hidden_by": None}); s["states"]["vacuum.study"] = {"state": "docked", "attributes": {"friendly_name": "Study robot"}}
    order = ["header", "tts", "scenes", "media", "light", "climate", "other", "cameras", "motion", "curtains", "openings", "sensors", "switches"]   # Climate dragged onto Devices
    h = headings(T.gen({"rooms": {"study": {"section_order": order}}}, s))
    assert h.index("Devices") == h.index("Climate") + 1
