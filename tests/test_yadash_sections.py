"""Settings > Home sections: the list follows the dashboard order (generator home_units.sections) and a drop writes the same stored order as a Home drag."""
import sys

sys.modules["voluptuous_serialize"] = None
import test_yadash_flow as flow   # noqa: E402  (stubs + loader)
import test_yadash as T   # noqa: E402

OPTS = {"home": {"snapshot_camera": "camera.door", "outdoor_temperature": "sensor.living_temperature"}}


def _cf(): return flow._load()


def _keys(h, units): return [s["key"] for s in _cf().home_sections_view(h, units)]


def test_other_home_changes_keep_explicitly_empty_sections():
    cf = _cf()
    empty = {"people": [], "weather": "", "locks": [], "alarm": ""}
    for section, data, reset in (("power", {"price": "sensor.price"}, False), ("media", None, True)):
        saved = cf.home_section_apply(T.snap(), empty.copy(), section, data, reset=reset, auto={})
        assert empty.items() <= saved.items()


def test_folded_climate_tile_and_its_popup_follow_the_selected_owner():
    s = T.snap()
    s["states"]["person.alex"]["attributes"]["user_id"] = "alex"
    s["states"]["climate.main"] = T.S("heat", hvac_modes=["heat", "off"])
    s["admins"] = ["admin"]
    unit = "vertical-stack|climate.main"
    out = T.gen({"home": {"climate": {"main": "climate.main"}, "card_owners": {"climate": {unit: ["person.alex"]}}}}, s)
    assert unit in out["home_units"]["sections"]["items"]["climate"]
    tile = next(c for c in T.cards(out)[0]["cards"] if T.generator.uid(c) == unit)
    for c in (tile, T.popups(out)["#main"]):
        assert c["visibility"] == [{"condition": "user", "users": ["admin", "alex"]}]


def test_list_follows_the_dashboard_order():
    cf = _cf(); out = T.gen(OPTS); u = out["home_units"]
    assert {"people", "cameras", "doors", "weather"} <= set(u["sections"]["tiles"]) and "outside" in u["sections"]["items"]
    keys = _keys(OPTS["home"], u); assert set(keys) == set(cf.HOME_SECTIONS)   # every section is listed once
    shown = [k for k in keys if k in u["sections"]["tiles"]]
    by_id = {i: k for k, v in u["sections"]["tiles"].items() for i in v}
    assert shown == list(dict.fromkeys(by_id[i] for i in u["tiles"]))   # tiles in their live order
    # the stored tile order changes the list
    rev = list(reversed(u["tiles"])); u2 = T.gen({"home": {**OPTS["home"], "top_order": rev}})["home_units"]
    assert _keys(OPTS["home"], u2) != keys
    # a section moved before another one in the Home sequence moves in the list too
    assert keys.index("outside") > max(keys.index(k) for k in u["sections"]["tiles"])


def test_switched_off_sections_stay_listed_after_the_shown_ones():
    h = {**OPTS["home"], "hidden": ["weather"]}; out = T.gen({"home": h}); keys = _keys(h, out["home_units"])
    assert "weather" in keys and keys.index("weather") > keys.index("people")
    row = next(s for s in _cf().home_sections_view(h, out["home_units"]) if s["key"] == "weather")
    assert row["shown"] is False and row["kind"] is None   # not draggable while off


def test_move_writes_the_order_the_dashboard_drag_does():
    cf = _cf(); u = T.gen(OPTS)["home_units"]
    kind, cur = cf.home_sections_move(u, "weather", "people", False)
    assert kind == "tiles" and cur.index("custom:weather-icon|weather.home") < cur.index("custom:mushroom-template-card|person.alex")
    assert sorted(cur) == sorted(u["tiles"])
    o = T.gen({"home": {**OPTS["home"], "top_order": cur}})["home_units"]   # stored -> the dashboard (and the list) now shows it
    assert o["tiles"] == cur and _keys(OPTS["home"], o).index("weather") < _keys(OPTS["home"], o).index("people")
    k2, cur2 = cf.home_sections_move(u, "people", "weather", True)
    assert cur2[-1] == "custom:mushroom-template-card|person.alex"
    # other kind, off, unknown or itself: nothing
    assert cf.home_sections_move(u, "weather", "outside", True) is None
    assert cf.home_sections_move(u, "weather", "weather", True) is None
    assert cf.home_sections_move(u, "weather", "nope", True) is None
