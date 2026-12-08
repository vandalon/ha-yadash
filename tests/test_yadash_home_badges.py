"""Home top tiles: a small icon badge in the corner of the icon, only when it has something to say (in place of a plain dot).
People: the number at home (none at 0). Lock: an open lock while any lock is open. Alarm: a shield when armed, a siren when triggered.
Car: a bolt while charging, a plug when plugged in. Weather: a warning while a weather warning entity is on."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import test_yadash as T  # noqa: E402

G = T.generator
BB = G.BB


def tiles(o=None, s=None):
    out = {}
    def walk(n):
        if isinstance(n, dict):
            if n.get("type") in (BB.BUBBLE, "custom:weather-icon") and n.get("grid_options", {}).get("columns") != 12: out.setdefault(n.get("entity"), n)
            for v in n.values(): walk(v)
        elif isinstance(n, list):
            for v in n: walk(v)
    walk(T.cards(T.gen(o, s or T.snap()))[0])
    return out


def uri(icon): return BB._badge_uri(BB.BADGE_ICONS[icon])


def test_badge_css_icon_text_and_dot():
    css = BB.badge_css("{{ 'mdi:lightning-bolt' if x else '' }}", "green")
    assert uri("mdi:lightning-bolt") in css and "{{ 'block' if b | trim else 'none' }}" in css and "width: 16px" in css
    assert "url(" not in BB.badge_css("mdi:numeric-3", "red")   # an icon without a badge picture: a plain dot, as before
    assert 'content: "3"' in BB.badge_css("x", "blue", "3")


def test_locks_badge_is_an_open_lock():
    s = T._with_locks(T.snap(), ["a", "b"])
    t = tiles({}, s)["lock.a"]
    assert uri("mdi:lock-open-variant") in t["styles"] and "numeric" not in t["styles"]


def test_alarm_badges():
    s = T.snap(); s["states"]["alarm_control_panel.house"] = T.S("armed_away", friendly_name="House alarm", supported_features=3)
    t = tiles({}, s).get("alarm_control_panel.house")
    assert t and uri("mdi:shield-check") in t["styles"] and uri("mdi:alarm-light") in t["styles"]
    assert "s.startswith('armed')" in t["styles"]   # disarmed: no badge


def test_car_badges_bolt_and_plug():
    s = T._with_car(T.snap())
    t = [x for x in tiles({}, s).values() if "mdi:car-electric" in json.dumps(x)]
    assert t and uri("mdi:lightning-bolt") in t[0]["styles"] and "battery" not in t[0]["styles"].split("::after")[1]


def test_people_count_not_at_zero():
    s = T.snap()
    t = [x for x in tiles({}, s).values() if "#people" in json.dumps(x)]
    assert t and "> 0 else '' }}" in t[0]["styles"]


def test_weather_alert_entities_are_generic():
    s = T.snap()
    ent = lambda e, p: {"entity_id": e, "area_id": None, "device_id": None, "hidden_by": None, "disabled_by": None, "entity_category": None, "platform": p}
    s["states"].update({"binary_sensor.meteoalarm": T.S("off"), "binary_sensor.knmi_waarschuwing": T.S("on"), "binary_sensor.knmi_zon": T.S("on"), "sensor.dwd_warnings": T.S("0")})
    s["entities"] += [ent("binary_sensor.meteoalarm", "meteoalarm"), ent("binary_sensor.knmi_waarschuwing", "knmi"), ent("binary_sensor.knmi_zon", "knmi"), ent("sensor.dwd_warnings", "dwd_weather_warnings")]
    assert G.weather_alerts(s) == ["binary_sensor.knmi_waarschuwing", "binary_sensor.meteoalarm", "sensor.dwd_warnings"]   # not the knmi sun sensor
    assert G.weather_alerts(T.snap()) == []   # no warning integration: never a badge


def test_badge_text_is_a_quoted_css_string():
    # content: 2 is invalid CSS (the badge became a plain dot); content: "2" shows the number
    assert 'content: "{{ n }}";' in BB.badge_css("{{ 'home' if n > 0 else '' }}", "blue", "{{ n }}")
    t = [x for x in tiles({}, T.snap()).values() if "#people" in json.dumps(x)][0]
    assert 'content: "{{' in t["styles"]
    for e, x in tiles({}, T._with_car(T._with_locks(T.snap(), ["a"]))).items():   # the icon badges have no text: an empty string
        if "::after" in x.get("styles", "") and "#people" not in json.dumps(x): assert 'content: "";' in x["styles"], e
