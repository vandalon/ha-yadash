"""Built-in offline detection in Python (engine/offline.py, sensor.py OfflineDevicesSensor) instead of a live template, and a guard that
no generated template loops over the registry or over every state at runtime: such a template re-renders on every change in the house,
in every alert / room sensor (and in every open dashboard for a card template)."""
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

OFF = T._load("offline")
NOW = datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc)
OLD, NEW = NOW - timedelta(minutes=30), NOW - timedelta(minutes=2)


def run(states, ent_dev, devices, ign_e=(), ign_d=(), loud=()):
    dev_ents = {}
    for e, d in ent_dev.items(): dev_ents.setdefault(d, []).append(e)
    return [x["d"] for x in OFF.scan(states, ent_dev, dev_ents, devices, set(ign_e), set(ign_d), set(loud), NOW)]


def test_all_relevant_entities_unavailable_for_10_minutes():
    dv = {"d1": {"name": "Plug", "area": "Kitchen"}, "d2": {"name": "Lamp"}, "d3": {"name": "Recent"}}
    st = {"switch.plug": ("unavailable", {}, OLD), "sensor.plug_power": ("unavailable", {}, OLD), "button.plug_identify": ("unknown", {}, OLD),
          "light.lamp": ("unavailable", {}, OLD), "sensor.lamp_rssi": ("-60", {}, OLD),
          "light.recent": ("unavailable", {}, NEW)}
    ed = {"switch.plug": "d1", "sensor.plug_power": "d1", "button.plug_identify": "d1", "light.lamp": "d2", "sensor.lamp_rssi": "d2", "light.recent": "d3"}
    assert run(st, ed, dv) == ["d1"]   # d2 has a live sensor, d3 is unavailable for less than 10 minutes, a button is not relevant
    assert OFF.scan(st, ed, {"d1": list(ed)[:3]}, dv, set(), set(), set(), NOW) == [{"n": "Plug", "d": "d1", "a": "Kitchen"}]


def test_one_connectivity_sensor_decides():
    dv = {"d1": {"name": "Hub"}, "d2": {"name": "Cam"}}
    st = {"binary_sensor.hub_conn": ("off", {"device_class": "connectivity"}, OLD), "sensor.hub_temp": ("21", {}, OLD),
          "binary_sensor.cam_conn": ("on", {"device_class": "connectivity"}, OLD), "camera.cam": ("unavailable", {}, OLD)}
    ed = {"binary_sensor.hub_conn": "d1", "sensor.hub_temp": "d1", "binary_sensor.cam_conn": "d2", "camera.cam": "d2"}
    assert run(st, ed, dv) == ["d1"]


def test_ignored_disabled_restored_and_quiet_players():
    dv = {"d1": {"name": "Ignored"}, "d2": {"name": "Off", "disabled": True}, "d3": {"name": "Ghost"}, "d4": {"name": "Speaker"}, "d5": {"name": "TV"}, "d6": {"name": "Phone"}}
    st = {"light.a": ("unavailable", {}, OLD), "light.b": ("unavailable", {}, OLD), "light.c": ("unavailable", {"restored": True}, OLD),
          "media_player.speaker": ("unavailable", {}, OLD), "media_player.tv": ("unavailable", {}, OLD), "sensor.phone": ("unavailable", {}, OLD)}
    ed = {"light.a": "d1", "light.b": "d2", "light.c": "d3", "media_player.speaker": "d4", "media_player.tv": "d5", "sensor.phone": "d6"}
    assert run(st, ed, dv, ign_d=["d1"], ign_e=["sensor.phone"], loud=["media_player.tv"]) == ["d5"]


def test_alerts_read_the_offline_sensor_not_every_state():
    out = T.gen()
    off = out["alerts"]["errors"]["items_offline"]
    assert T.generator.OFFLINE_SENSOR in off and out["offline_scan"] is not None
    out = T.gen({"home": {"offline_devices_entity": "sensor.offline_devices"}})
    assert "sensor.offline_devices" in out["alerts"]["errors"]["items_offline"] and out["offline_scan"] is None   # the owner's own sensor: no built-in scan


LIVE_LOOP = re.compile(r"(area_entities|integration_entities|label_entities|label_devices|floor_entities|device_entities)\(|\(states \||\{% for \w+ in states\b|states\.\w+ \|")


def test_no_template_loops_at_runtime():
    s = T.snap()
    s["entities"] = [{**e, "area_id": "living"} if e["entity_id"] == "binary_sensor.smoke" else e for e in s["entities"]]
    for opts in ({}, {"home": {"offline_devices_entity": "sensor.offline_devices"}}):
        out = T.gen(opts, s)
        for part in ("config", "room_sensors", "alerts"):
            hits = LIVE_LOOP.findall(json.dumps(out[part]))
            assert not hits, (part, hits)


def test_failed_integration_stays_listed_during_a_retry():   # 0.4.9 beta11 on the real HA: WLED retrying went 1 -> 0 -> 1 at every retry
    E = [("a", "Tuya", "tuya", "setup_error", "Auth failed", None), ("b", "", "wled", "setup_retry", None, None),
         ("c", "Off", "hue", "setup_error", None, "user"), ("d", "Ok", "mqtt", "loaded", None, None)]
    first = OFF.failed_integrations(E, {})
    assert first == {"a": {"k": "integration", "n": "Tuya", "m": "Auth failed", "i": "tuya", "s": "failed"},
                     "b": {"k": "integration", "n": "wled", "m": "Retrying setup", "i": "wled", "s": "retry"}}   # disabled and loaded entries not listed
    retry = [("b", "", "wled", "setup_in_progress", None, None), ("e", "New", "zha", "setup_in_progress", None, None)]
    assert OFF.failed_integrations(retry, first) == {"b": first["b"]}   # stays during the retry; an entry that was never listed is not added
    assert OFF.failed_integrations([("b", "", "wled", "loaded", None, None)], first) == {}   # the retry worked
