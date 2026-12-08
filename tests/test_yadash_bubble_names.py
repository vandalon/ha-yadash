"""Bubble conversion: a Mushroom card that showed no name (no primary, or primary_info "none") shows no name as a Bubble button either.
Without show_name: false, Bubble shows the entity's friendly name (the word "contacts" over the alert glance on Home)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

BB = T.generator.BB


def test_template_without_primary_hides_name():
    for t in ({"entity": "binary_sensor.contacts"}, {"entity": "binary_sensor.contacts", "primary": ""}, {"entity": "binary_sensor.contacts", "primary": "  ", "secondary": "2 open"},
              {"entity": "person.a", "layout": "vertical", "icon": "mdi:account"}):
        c = BB.from_template({"type": "custom:mushroom-template-card", **t})
        assert c["show_name"] is False, t


def test_template_with_primary_keeps_name():
    c = BB.from_template({"type": "custom:mushroom-template-card", "entity": "light.a", "primary": "Lamp"})
    assert c.get("show_name") is not False and c["name"] == "Lamp"


def test_entity_and_person_infos_none():
    c = BB.from_entity({"type": "custom:mushroom-entity-card", "entity": "sensor.a", "primary_info": "none", "secondary_info": "none", "icon_type": "none"})
    assert c["show_name"] is False and c["show_state"] is False and "state_content" not in c and c["show_icon"] is False
    c = BB.from_person({"type": "custom:mushroom-person-card", "entity": "person.a", "primary_info": "name", "secondary_info": "state"})
    assert c.get("show_name") is not False and c.get("show_state") is not False


def test_alert_glance_backing_card_has_no_name():   # Home: the card behind the alert glance has no text of its own
    found = []
    def walk(n):
        if isinstance(n, dict):
            if n.get("type") == "vertical-stack" and any(isinstance(k, dict) and k.get("type") == "custom:alert-glance" for k in n.get("cards", [])): found.append(n["cards"][0])
            for v in n.values(): walk(v)
        elif isinstance(n, list):
            for v in n: walk(v)
    walk(T.gen()["config"])
    assert found and all(c.get("type") == BB.BUBBLE and c.get("show_name") is False for c in found)


def test_color_popup_sliders_have_no_name_or_state():   # the Mushroom sliders of a colour pop-up showed neither
    p = T.popups(T.gen())["#living-color"]
    sl = [c for c in p["cards"] if c.get("button_type") == "slider"]
    assert len(sl) == 3 and all(c["show_name"] is False and c["show_state"] is False and "state_content" not in c for c in sl)   # Bubble shows state_content even with show_state false


def test_entity_chip_keeps_its_icon_and_hidden_text():
    s, _ = BB.chip_sub({"type": "entity", "entity": "sensor.power", "icon": "mdi:flash", "content_info": "state"})
    assert s["icon"] == "mdi:flash" and s["show_state"] is True
    s, _ = BB.chip_sub({"type": "entity", "entity": "sensor.power", "content_info": "none"})
    assert s["show_state"] is False and "state_content" not in s and "icon" not in s


def test_vacuum_battery_has_its_unit():
    # HA formats a vacuum's battery_level as "80" without %: the state line uses a template part that adds it ("Docked • 80%")
    sc = BB.vacuum("vacuum.robot")["state_content"]
    assert sc[0] == "state" and "battery_level" not in sc and sc[1] == BB.BATTERY_PCT
    assert "{{" in sc[1] and "~ '%'" in sc[1] and "is not none else ''" in sc[1]   # a template (Bubble renders it); no battery: empty
