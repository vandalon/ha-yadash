"""rooms.<r>.sizes[entity | 'carousel'] (the editor's grip on a room pop-up card): real generator output gets a column span in its tile grid, a width on a full-width card."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402


def pop(opts):
    return T.popups(T.gen({"rooms": {"living": opts}}, T.snap()))["#room-living"]["cards"]


def grid_with(cards, ent):
    return next(c for c in cards if c.get("type") == "grid" and any(x.get("entity") == ent for x in c["cards"]))


def test_no_sizes_changes_nothing():
    assert pop({"sizes": {}}) == pop({})


def test_grid_cell_spans_its_share():
    base = grid_with(pop({}), "switch.living_plug")["styles"]
    g = grid_with(pop({"sizes": {"switch.living_plug": 8, "sensor.living_humidity": 4}}), "switch.living_plug")
    assert g["styles"] != base and "#root > :nth-child(1) { grid-column: span 2; }" in g["styles"]
    t = grid_with(pop({"sizes": {"sensor.living_humidity": {"columns": 8}}}), "sensor.living_humidity")["styles"]
    assert "#root > :nth-child(2) { grid-column: span 2; }" in t and ":nth-child(1)" not in t.split("min-width: 601px")[1]


def test_columns_option_changes_the_span():
    g = grid_with(pop({"popup_columns": 2, "sizes": {"switch.living_plug": 6}}), "switch.living_plug")
    assert "span 1;" in g["styles"]


def test_full_width_card_gets_a_width():   # 6 of the 12 pop-up columns, so two halves sit next to each other
    c = next(c for c in pop({"sizes": {"light.living_all": 6}}) if c.get("entity") == "light.living_all")
    assert c["grid_options"]["columns"] == 6 and "width: calc" not in str(c.get("styles") or "")


def test_full_width_of_a_grid_cell_is_the_whole_row():   # it dropped back to half on a phone
    st = grid_with(pop({"sizes": {"switch.living_plug": 12}}), "switch.living_plug")["styles"]
    assert "grid-column: 1 / -1;" in st.split("@media (max-width: 600px)")[-1]


def test_full_width_is_the_default_of_a_full_width_card():
    assert pop({"sizes": {"light.living_all": 12}}) == pop({})


def test_saved_size_also_drawn_on_a_phone():
    st = grid_with(pop({"sizes": {"switch.living_plug": 8}}), "switch.living_plug")["styles"]
    ph = st.split("@media (max-width: 600px) {")[-1]
    assert "#root > :nth-child(1) { grid-column: span 1; }" in ph and "span 2" in st.split("@media (min-width: 601px) {")[1].split("}\n@media")[0]
    st2 = grid_with(pop({"popup_columns": 4, "sizes": {"switch.living_plug": 6}}), "switch.living_plug")["styles"]
    assert "span 1;" in st2.split("@media (max-width: 600px) {")[-1]   # half of the row on a phone too (a phone shows at most 2 columns)


def test_found_camera_keeps_its_height():   # it sits in a grid, where the stored height was dropped
    s = T.snap(); e = "camera.living_cam"
    s["states"][e] = {"entity_id": e, "state": "idle", "attributes": {"friendly_name": "Living Cam"}}
    s["entities"].append({**{k: None for k in s["entities"][0]}, "entity_id": e, "area_id": "living", "platform": "demo"})
    cards = T.popups(T.gen({"rooms": {"living": {"sizes": {e: {"rows": 6}}}}}, s))["#room-living"]["cards"]
    cam = next(x for x in grid_with(cards, e)["cards"] if x.get("entity") == e)
    assert "height: 376px" in str(cam["styles"])
