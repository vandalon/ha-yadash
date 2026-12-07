"""Appliance detection fixtures: no brands, only appliance words + real running signals and timers."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

A = T._load("appliances")


def snap(devs, ents):
    """devs: {device_id: name}; ents: [(entity_id, device_id, friendly_name, attrs)] all in area 'kitchen'."""
    return {"areas": [{"area_id": "kitchen"}], "devices": [{"id": d, "area_id": "kitchen", "name": n} for d, n in devs.items()],
            "entities": [{"entity_id": e, "device_id": d, "area_id": None} for e, d, _, _ in ents],
            "states": {e: {"state": "x", "attributes": {"friendly_name": f, **a}} for e, _, f, a in ents}}


def test_home_connect_like():
    s = snap({"d1": "Dishwasher"}, [
        ("binary_sensor.dw_running", "d1", "Dishwasher Running", {"device_class": "running"}),
        ("sensor.dw_finish", "d1", "Dishwasher Program finish time", {"device_class": "timestamp"}),
        ("sensor.dw_progress", "d1", "Dishwasher Program progress", {"unit_of_measurement": "%"}),
        ("sensor.dw_remaining", "d1", "Dishwasher Remaining program time", {"device_class": "duration"})])
    (a,) = A.detect(s, "kitchen")
    assert a["entity"] == "binary_sensor.dw_running" and a["mode"] == "on" and a["icon"] == "mdi:dishwasher"
    assert a["finish"] == "sensor.dw_finish" and a["progress"] == "sensor.dw_progress" and a["remaining"] == "sensor.dw_remaining"


def test_miele_like_state_sensor_with_remaining():
    s = snap({"d2": "Wasmachine"}, [
        ("sensor.wm_state", "d2", "Wasmachine Operation state", {"device_class": "enum", "options": ["off", "running", "pause", "end"]}),
        ("sensor.wm_left", "d2", "Wasmachine Time remaining", {"device_class": "duration", "unit_of_measurement": "min"})])
    (a,) = A.detect(s, "kitchen")
    assert a["mode"] == "states" and a["on_states"] == ["running"] and a["remaining"] == "sensor.wm_left" and a["icon"] == "mdi:washing-machine"
    assert "finish" not in a and "progress" not in a


def test_plug_based_washing_machine_runs_only():
    s = snap({"d3": "Droger plug"}, [("sensor.droger_power", "d3", "Droger plug Power", {"device_class": "power", "unit_of_measurement": "W"})])
    (a,) = A.detect(s, "kitchen")
    assert a["mode"] == "power" and a["threshold"] == 5.0 and a["icon"] == "mdi:tumble-dryer"
    assert not any(k in a for k in ("finish", "remaining", "progress"))


def test_plain_plug_and_vacuum_ignored():
    s = snap({"d4": "Smart plug", "d5": "Vacuum"}, [
        ("sensor.plug_power", "d4", "Smart plug Power", {"device_class": "power"}),
        ("binary_sensor.vac_running", "d5", "Vacuum Running", {"device_class": "running"})])
    assert A.detect(s, "kitchen") == []


def test_only_elapsed_time_shows_just_running():
    s = snap({"d6": "Washer"}, [
        ("binary_sensor.w_running", "d6", "Washer Running", {"device_class": "running"}),
        ("sensor.w_elapsed", "d6", "Washer Elapsed time", {"device_class": "duration"})])
    (a,) = A.detect(s, "kitchen")
    assert not any(k in a for k in ("finish", "remaining", "progress"))


# ---------- generator ----------
import json  # noqa: E402


def house(extra_states):
    s = T.snap()
    s["devices"].append({"id": "d_wm", "area_id": "living", "name": "Wasmachine"})
    for e, st, a in extra_states:
        s["states"][e] = T.S(st, **a)
        s["entities"].append({"entity_id": e, "area_id": None, "device_id": "d_wm", "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": "x"})
    return s


MIELE = [("sensor.wm_state", "running", {"friendly_name": "Wasmachine Operation state", "device_class": "enum", "options": ["off", "running", "end"]}),
         ("sensor.wm_left", "42", {"friendly_name": "Wasmachine Time remaining", "device_class": "duration", "unit_of_measurement": "min"})]


def sens(out):
    return json.dumps(out["config"]) + json.dumps(out.get("helpers", out.get("sensors", {})))


def test_detection_is_on_by_default_and_never_overrides_stored():
    s = house(MIELE)
    base = json.dumps(T.gen({"general": {"detect_appliances": False}}, s), sort_keys=True)
    assert "sensor.wm_state" not in base
    on = json.dumps(T.gen({}, s), sort_keys=True)   # default: on
    assert "sensor.wm_state" in on and "sensor.wm_left" in on and "'running'" in on   # state mode + remaining time template
    stored = json.dumps(T.gen({"general": {"detect_appliances": True}, "rooms": {"living": {"appliances": []}}}, s), sort_keys=True)
    assert stored == base   # an empty stored list is a choice: nothing detected
    own = json.dumps(T.gen({"general": {"detect_appliances": True}, "rooms": {"living": {"appliances": [{"entity": "binary_sensor.x"}]}}}, s), sort_keys=True)
    assert "sensor.wm_state" not in own and "binary_sensor.x" in own


def test_plain_stored_appliances_keep_their_templates():
    s = T.snap()
    out = json.dumps(T.gen({"rooms": {"living": {"appliances": [{"entity": "binary_sensor.washer_running", "finish": "sensor.f"}]}}}, s))
    assert "select('is_state','on')" in out and "as_datetime(None)" in out and "unit_of_measurement" not in out


# ---------- Appliances section of the room dialog + compact pop-up rows ----------
def popup_cards(out, rid="living"):
    return [x for x in T._walk(T.popups(out)["#room-" + rid])]


def test_popup_rows_only_with_detection_on_and_hidden_ones_left_out():
    s = house(MIELE)
    off = popup_cards(T.gen({"general": {"detect_appliances": False}}, s))
    assert not any(c.get("heading") == "Appliances" for c in off)   # detection off: the pop-up as before
    on = popup_cards(T.gen({"general": {"detect_appliances": True}}, s))
    row = [c for c in on if c.get("entity") == "sensor.wm_state" and c.get("type") == "custom:bubble-card"]
    assert any(c.get("heading") == "Appliances" for c in on) and row and row[0]["card_type"] == "button" and row[0]["tap_action"] == {"action": "more-info"}
    assert "sensor.wm_left" in row[0]["state_content"] and "Running" in row[0]["state_content"]
    hid = T.gen({"general": {"detect_appliances": True}, "rooms": {"living": {"appliances": [{"entity": "sensor.wm_state", "mode": "states", "on_states": ["running"], "hidden": True}]}}}, s)
    assert "sensor.wm_state" not in json.dumps(hid["config"])   # hidden: not on the tile, not in the pop-up
    tile = popup_cards(T.gen({"general": {"detect_appliances": True}, "rooms": {"living": {"appliances": [{"entity": "sensor.wm_state", "name": "Washer", "card": "tile"}]}}}, s))
    assert [c for c in tile if c.get("type") == "tile" and c.get("entity") == "sensor.wm_state" and c.get("name") == "Washer"]


def test_appliances_view_and_apply():
    import test_yadash_flow as flow
    cf = flow._load()
    det = [{"entity": "sensor.a", "name": "Washer", "icon": "mdi:washing-machine"}, {"entity": "binary_sensor.b", "name": "Dryer", "icon": "mdi:tumble-dryer"}]
    v = cf.appliances_view({}, det)
    assert [(a["entity"], a["shown"], a["detected"]) for a in v] == [("sensor.a", True, True), ("binary_sensor.b", True, True)]
    r = cf.appliances_apply({"name": "X"}, [{**v[0], "shown": False}, {**v[1], "name": "Tumble", "card": "compact"}])
    assert r == {"name": "X", "appliances": [{"entity": "sensor.a", "name": "Washer", "icon": "mdi:washing-machine", "hidden": True}, {"entity": "binary_sensor.b", "name": "Tumble", "icon": "mdi:tumble-dryer"}]}
    v2 = cf.appliances_view(r, det + [{"entity": "sensor.c", "name": "Oven"}])
    assert [(a["entity"], a["shown"]) for a in v2] == [("sensor.a", False), ("binary_sensor.b", True), ("sensor.c", False)] and "hidden" not in v2[0]
    assert cf.appliances_apply(r, None) == {"name": "X"}   # Back to detected
    assert cf.appliances_apply({}, []) == {"appliances": []}   # none: a choice


def test_ws_appliances_round_trip():
    import asyncio, copy, sys, types
    import test_yadash_edit as E
    ws = E._load_ws()
    S = house(MIELE); sys.modules["hdflow"].build_snapshot = lambda h: copy.deepcopy(S)
    entry = types.SimpleNamespace(options={"general": {"detect_appliances": True}, "rooms": {"living": {"tile_alert": False}}})
    mgr = types.SimpleNamespace(entry=entry, url="home-b", result={"profile": {}})
    def update(e, options): e.options = options
    hass = types.SimpleNamespace(data={"yadash": {"x": mgr}}, config_entries=types.SimpleNamespace(async_update_entry=update, async_entries=lambda d: []))
    c = E.Conn()
    asyncio.run(ws.ws_appliances_get(hass, c, {"id": 1, "area_id": "living"}))
    d = c.results[-1]
    assert d["detect"] and not d["customised"] and [a["entity"] for a in d["items"]] == ["sensor.wm_state"] and d["items"][0]["shown"]
    asyncio.run(ws.ws_appliances_set(hass, c, {"id": 2, "area_id": "living", "items": [{**d["items"][0], "shown": False}], "reset": False}))
    assert entry.options["rooms"]["living"]["appliances"][0]["hidden"] is True and c.results[-1]["undo"]
    asyncio.run(ws.ws_room_set(hass, c, {"id": 3, "area_id": "living", "tile": {"tile_alert": True}, "reset": False}))
    assert entry.options["rooms"]["living"]["appliances"][0]["hidden"] is True   # a tile save without appliances keeps them
    asyncio.run(ws.ws_appliances_set(hass, c, {"id": 4, "area_id": "living", "reset": True}))
    assert "appliances" not in entry.options["rooms"].get("living", {})


# ---------- oven ----------
def test_oven_plain_plug_power():   # a plain oven on a measuring plug: power only, oven threshold, no timers
    s = snap({"d7": "Oven"}, [
        ("switch.plug_4", "d7", "Oven", {}),
        ("sensor.plug_power_4", "d7", "Oven Power", {"device_class": "power", "unit_of_measurement": "W"}),
        ("sensor.plug_current_4", "d7", "Oven Current", {"device_class": "current", "unit_of_measurement": "A"})])
    (a,) = A.detect(s, "kitchen")
    assert a["entity"] == "sensor.plug_power_4" and a["mode"] == "power" and a["threshold"] == 20.0
    assert a["icon"] == "mdi:stove" and a["color"] == "#ff7043"
    assert not any(k in a for k in ("finish", "remaining", "progress"))


def test_oven_nl_names():
    for n in ("Bakoven", "Stoomoven", "Fornuis", "Combi oven"):
        s = snap({"d8": n}, [("sensor.p", "d8", n + " Vermogen", {"device_class": "power"})])
        (a,) = A.detect(s, "kitchen")
        assert a["icon"] == "mdi:stove", n


def test_oven_home_connect_like():
    s = snap({"d9": "Oven"}, [
        ("sensor.ov_state", "d9", "Oven Operation state", {"device_class": "enum", "options": ["inactive", "ready", "preheating", "run", "pause", "finished"]}),
        ("binary_sensor.ov_door", "d9", "Oven Door", {"device_class": "door"}),
        ("sensor.ov_finish", "d9", "Oven Program finish time", {"device_class": "timestamp"})])
    (a,) = A.detect(s, "kitchen")
    assert a["mode"] == "states" and a["on_states"] == ["preheating", "run"] and a["finish"] == "sensor.ov_finish"


def test_oven_heat_binary_sensor():
    s = snap({"d10": "Steam oven"}, [("binary_sensor.so_heat", "d10", "Steam oven Heating", {"device_class": "heat"})])
    (a,) = A.detect(s, "kitchen")
    assert a["mode"] == "on" and a["icon"] == "mdi:stove"


def test_oven_false_positives():
    s = snap({"d11": "Microwave oven", "d12": "Magnetron", "d13": "Overloop plug", "d14": "Smart plug"}, [
        ("sensor.mw_power", "d11", "Microwave oven Power", {"device_class": "power"}),
        ("sensor.mg_power", "d12", "Magnetron Power", {"device_class": "power"}),
        ("sensor.ol_power", "d13", "Overloop plug Power", {"device_class": "power"}),
        ("binary_sensor.heat", "d14", "Smart plug Heat", {"device_class": "heat"})])
    assert [(a["entity"], a["icon"]) for a in A.detect(s, "kitchen")] == [("sensor.mw_power", "mdi:microwave"), ("sensor.mg_power", "mdi:microwave")]   # a microwave is its own appliance, never an oven


def test_nickname_device_found_by_integration_and_entity_type():   # Home Connect dishwasher named 'Vaatima': no appliance word anywhere
    s = snap({"d20": "Vaatima"}, [
        ("sensor.v_op", "d20", "Vaatima Operation state", {"device_class": "enum", "options": ["inactive", "ready", "delayedstart", "run", "pause", "finished"]}),
        ("sensor.v_prog", "d20", "Vaatima Program progress", {"unit_of_measurement": "%"}),
        ("sensor.v_fin", "d20", "Vaatima Program finish time", {"device_class": "timestamp"}),
        ("select.v_active", "d20", "Vaatima Active program", {"options": ["dishcare_dishwasher_program_eco_50", "dishcare_dishwasher_program_quick_45"]}),
        ("sensor.v_rinse", "d20", "Vaatima Rinse aid lack", {}), ("sensor.v_salt", "d20", "Vaatima Salt lack", {})])
    s["entities"] = [dict(e, platform="home_connect") for e in s["entities"]]
    s["devices"][0].update(manufacturer="Siemens", model="SN63HX36VE")
    (a,) = A.detect(s, "kitchen")
    assert a["entity"] == "sensor.v_op" and a["mode"] == "states" and a["on_states"] == ["run"] and a["icon"] == "mdi:dishwasher"
    assert a["finish"] == "sensor.v_fin" and a["progress"] == "sensor.v_prog" and a["name"] == "Vaatima"
    s["entities"] = [dict(e, platform="x") for e in s["entities"]]   # the entity names alone (rinse aid, program options) still give the type
    assert A.detect(s, "kitchen")[0]["icon"] == "mdi:dishwasher"


def test_type_from_model_text_and_unknown_type_on_appliance_platform():
    s = snap({"d21": "Alfred"}, [("binary_sensor.a_run", "d21", "Alfred Running", {"device_class": "running"})])
    s["devices"][0]["model"] = "Washing machine WM14"
    assert A.detect(s, "kitchen")[0]["icon"] == "mdi:washing-machine"
    s["devices"][0]["model"] = "X1"; s.pop("_appl_idx")   # a snapshot never changes in use: drop its device memo after changing it here
    assert A.detect(s, "kitchen") == []   # no type, no appliance integration
    s["entities"][0]["platform"] = "miele"
    assert A.detect(s, "kitchen")[0]["icon"] == "mdi:washing-machine"   # appliance integration, type unknown: generic icon


def test_filament_dryer_without_running_signal_ignored():
    s = snap({"d22": "Creality Dryer"}, [
        ("sensor.cd_temp", "d22", "Creality Dryer Temperature", {"device_class": "temperature"}),
        ("sensor.cd_hum", "d22", "Creality Dryer Humidity", {"device_class": "humidity"}),
        ("sensor.cd_bat", "d22", "Creality Dryer Battery", {"device_class": "battery"})])
    assert A.detect(s, "kitchen") == []


def test_3d_printer_and_ams_are_no_appliance_but_washer_is():
    s = snap({"p": "zolder garage", "a": "AMS 1", "w": "Washing machine"}, [
        ("sensor.zolder_garage_ams_status", "p", "zolder garage AMS status", {"device_class": "enum", "options": ["idle", "drying"]}),
        ("sensor.x2d_ams_1_remaining_drying_time", "a", "X2D AMS 1 Remaining drying time", {"device_class": "duration"}),
        ("binary_sensor.x2d_ams_1_drying", "a", "X2D AMS 1 Drying", {"device_class": "running"}),
        ("sensor.x2d_ams_1_tray_1", "a", "X2D AMS 1 Tray 1", {}),
        ("binary_sensor.wm_running", "w", "Washing machine Running", {"device_class": "running"})])
    s["entities"][0]["platform"] = "bambu_lab"
    s["devices"][1]["via_device_id"] = "p"   # the AMS is a sub-device of the printer
    s["devices"][0]["manufacturer"] = "Bambu Lab"; s["devices"][0]["model"] = "X2D"
    assert [a["entity"] for a in A.detect(s, "kitchen")] == ["binary_sensor.wm_running"]


def test_robot_vacuum_dock_and_charger_plug_are_no_appliance():
    s = snap({"v": "Roborock", "p": "Vacuum charger plug", "w": "Washing machine"}, [
        ("vacuum.roborock", "v", "Roborock", {}),
        ("sensor.roborock_mop_drying", "v", "Roborock Mop drying", {"device_class": "enum", "options": ["idle", "drying"]}),
        ("sensor.plug_power", "p", "Vacuum charger plug Power", {"device_class": "power"}),
        ("binary_sensor.wm_running", "w", "Washing machine Running", {"device_class": "running"})])
    assert [a["entity"] for a in A.detect(s, "kitchen")] == ["binary_sensor.wm_running"]


def test_appliance_type_decides_icon_color_and_threshold():
    """A plug that once powered the washing machine, now the EV charger: its entity ids still say "wasmachine"."""
    ents = [("sensor.ev_charger_wasmachine_power", "d9", "EV Charger Power", {"device_class": "power", "unit_of_measurement": "W"}),
            ("switch.ev_charger_wasmachine", "d9", "EV Charger", {"icon": "mdi:ev-plug-type2"})]
    (a,) = A.detect(snap({"d9": "EV Charger"}, ents), "kitchen")
    assert (a["type"], a["icon"], a["color"], a["threshold"]) == ("ev_charger", "mdi:ev-station", "#66bb6a", 50.0)   # the names beat the old entity id
    s9 = snap({"d9": "EV Charger"}, ents)
    assert A.look(s9, {"entity": "sensor.ev_charger_wasmachine_power", "type": "other", "mode": "power"})["icon"] == "mdi:ev-plug-type2"   # Other: the device's own icon
    assert A.look(s9, {"entity": "sensor.ev_charger_wasmachine_power", "icon": "mdi:washing-machine"})["icon"] == "mdi:ev-station"   # stored before types: a copied icon
    assert A.look(s9, {"entity": "sensor.ev_charger_wasmachine_power", "type": "oven", "mode": "power", "threshold": 5.0})["threshold"] == 20.0
    assert A.look(s9, {"entity": "sensor.ev_charger_wasmachine_power", "type": "oven", "icon": "mdi:pizza"})["icon"] == "mdi:pizza"   # an icon set in the settings wins
    AS = T._load("assets")
    assert AS.mdi_path("mdi:ev-station") == AS.MDI_PATH["mdi:ev-station"] and AS.mdi_path("mdi:no-such-icon") == AS.MDI_PATH["mdi:power-plug"]
    s = house([("sensor.ev_charger_wasmachine_power", "3000", {"friendly_name": "EV Charger Power", "device_class": "power", "unit_of_measurement": "W"}),
               ("switch.ev_charger_wasmachine", "on", {"friendly_name": "EV Charger", "icon": "mdi:ev-plug-type2"})])
    out = json.dumps(T.gen({}, s))   # the room tile sensor carries the icon paths
    assert AS.MDI_PATH["mdi:ev-station"] in out and AS.MDI_PATH["mdi:washing-machine"] not in out
    out = json.dumps(T.gen({"rooms": {"living": {"appliances": [{"entity": "sensor.ev_charger_wasmachine_power", "type": "other", "mode": "power"}]}}}, s))
    assert AS.MDI_PATH["mdi:ev-plug-type2"] in out   # a stored entry of type Other


def test_settings_view_keeps_only_what_the_user_set():
    s = snap({"d9": "EV Charger"}, [("sensor.ev_charger_wasmachine_power", "d9", "EV Charger Power", {"device_class": "power", "unit_of_measurement": "W"})])
    e = "sensor.ev_charger_wasmachine_power"
    v = A.settings_view(s, {"entity": e, "type": "ev_charger", "icon": "mdi:ev-station", "color": "#66bb6a", "threshold": 50.0, "mode": "power"})
    assert v == {"entity": e, "type": "ev_charger", "mode": "power"}   # the type's own icon, color and threshold: not shown as the user's
    v = A.settings_view(s, {"entity": e, "type": "other", "icon": "mdi:pizza", "color": "#123456"})
    assert v["icon"] == "mdi:pizza" and v["color"] == "#123456"
    assert A.look(s, {**A.settings_view(s, {"entity": e, "type": "ev_charger", "threshold": 50.0, "mode": "power"}), "type": "other"})["threshold"] == 5.0   # a new type: its own threshold
