"""Bubble Card builders (PLAN-bubble-card.md): the one community card YADASH needs. Bubble Card 3.4.3 or later (Jinja in name, icon,
state_content and sub-buttons). Styles keep to Bubble's documented variables and a few class names (.bubble-icon, .bubble-icon-container,
.bubble-sub-button): a big Bubble update can change those, re-check them then."""
from __future__ import annotations

import copy
import json

BUBBLE = "custom:bubble-card"


def is_bubble(c) -> bool:
    return isinstance(c, dict) and c.get("type") == BUBBLE


# ---------- colors ----------
def color_expr(c) -> str:
    """A Mushroom color name, or a template that gives one -> a CSS color (static, or a Jinja expression Bubble renders in styles)."""
    if not c: return ""
    c = str(c)
    if "{{" in c or "{%" in c:   # the template gives a name: turn that name into the theme color variable
        return ("{% set c %}" + c + "{% endset %}{% set c = c | trim %}{{ 'var(--disabled-color)' if c in ('disabled', '') else c if c[:1] == '#' or c[:4] in ('rgb(', 'rgba', 'hsl(', 'hsla', 'var(') else 'var(--' ~ c ~ '-color)' }}")
    if c == "disabled": return "var(--disabled-color)"
    return c if c.startswith(("#", "rgb(", "rgba(", "hsl(", "hsla(", "var(")) else "var(--%s-color)" % c   # a hex or CSS color as it is, a name as the theme variable


def icon_css(c) -> str:
    """The icon in a color, on a faint circle of the same color (the look of a Mushroom icon)."""
    x = color_expr(c)
    if not x: return ""
    return (".bubble-icon { color: %s !important; }\n.bubble-icon-container { background: color-mix(in srgb, %s 20%%, transparent) !important; }\n" % (x, x))


# ---------- lights: our slider look (on = white icon on a darker shade of the light color, off = the theme icon color on a faint circle) ----------
_LC = "'rgb(' + (hass.states[entity].attributes.rgb_color || [225, 225, 210]).join(',') + ')'"
_ON_BG = ("${state === 'on' ? 'color-mix(in srgb, ' + " + _LC + " + ' 65%, black)' : 'color-mix(in srgb, var(--state-icon-color, var(--secondary-text-color)) 20%, transparent)'}")
_ON_FG = "${state === 'on' ? '#fff' : 'var(--state-icon-color, var(--secondary-text-color))'}"
LIGHT_CSS = (".bubble-sub-button { width: 36px !important; min-width: 36px !important; height: 36px !important; border-radius: 50% !important; background: " + _ON_BG + " !important; color: " + _ON_FG + " !important; }\n"
             ".bubble-sub-button .bubble-sub-button-icon { color: " + _ON_FG + " !important; }\n"
             ".bubble-icon-container { border-radius: 50% !important; background: " + _ON_BG + " !important; }\n.bubble-icon { color: " + _ON_FG + " !important; }\n")


def light_slider(e, name=None, tap=None, hold=None, color=None, power=True, slider_type=None, icon=None) -> dict:
    """A light as one slider pill: drag = brightness; power and palette buttons on the right (palette only while on). tap = tap on the icon
    and on the pill, hold = hold on the pill, color = the palette action (None: no palette). tap_to_slide off: else the slider takes the tap
    on the power button (light.turn_off in place of a toggle)."""
    tap = tap or {"action": "more-info"}
    subs = []
    if color: subs.append({"entity": e, "icon": "mdi:palette", "show_state": False, "show_background": True, "state_background": False, "tap_action": color,
                           "visibility": [{"condition": "state", "entity": e, "state": "on"}]})
    if power: subs.append({"entity": e, "icon": "mdi:power", "show_state": False, "show_background": True, "state_background": False, "tap_action": {"action": "toggle"}})
    c = {"type": BUBBLE, "card_type": "button", "button_type": "slider", "entity": e, "state_content": ["state", "brightness"], "scrolling_effect": False, "tap_to_slide": False,
         "tap_action": tap, "button_action": {"tap_action": tap, "hold_action": hold or {"action": "more-info"}}, "sub_button": subs, "styles": LIGHT_CSS}
    if name: c["name"] = name
    if icon: c["icon"] = icon
    if slider_type: c["light_slider_type"] = slider_type
    return c


def fan_slider(e, name=None) -> dict:
    c = {"type": BUBBLE, "card_type": "button", "button_type": "slider", "entity": e, "state_content": ["state", "percentage"], "scrolling_effect": False, "tap_to_slide": False,
         "tap_action": {"action": "toggle"}, "button_action": {"tap_action": {"action": "more-info"}, "hold_action": {"action": "more-info"}},
         "sub_button": [{"entity": e, "icon": "mdi:power", "show_state": False, "show_background": True, "state_background": False, "tap_action": {"action": "toggle"}}], "styles": LIGHT_CSS}
    if name: c["name"] = name
    return c


# ---------- climate, humidifier, vacuum, select ----------
def climate(e, name=None, modes=True, **extra) -> dict:
    """Bubble's climate card (climate, humidifier, water_heater): plus and minus, the state with temperature and humidity, a mode menu."""
    dom = e.split(".")[0]
    c = {"type": BUBBLE, "card_type": "climate", "entity": e, "scrolling_effect": False,
         "state_content": ["state", "current_temperature", "current_humidity"] if dom == "climate" else ["state", "current_humidity"] if dom == "humidifier" else ["state", "current_temperature"]}
    if name: c["name"] = name
    attr = {"climate": "hvac_modes", "humidifier": "available_modes", "water_heater": "operation_list"}.get(dom)
    if modes and attr: c["sub_button"] = [{"entity": e, "sub_button_type": "select", "select_attribute": attr, "state_background": False, "show_arrow": False}]
    c.update(extra)
    return c


def vacuum(e, attrs=None, name=None) -> dict:
    """A vacuum button: start, pause, dock, and the fan speed menu when the vacuum has speeds. Green icon while cleaning, red on an error."""
    T = {"entity_id": e}
    def btn(ic, svc): return {"icon": ic, "show_background": True, "tap_action": {"action": "perform-action", "perform_action": svc, "target": T}}
    subs = [btn("mdi:play", "vacuum.start"), btn("mdi:pause", "vacuum.pause"), btn("mdi:home-import-outline", "vacuum.return_to_base")]
    if (attrs or {}).get("fan_speed_list"):
        subs.append({"entity": e, "sub_button_type": "select", "select_attribute": "fan_speed_list", "state_content": "fan_speed", "show_state": True, "show_arrow": False, "show_background": True})
    c = {"type": BUBBLE, "card_type": "button", "button_type": "state", "entity": e, "state_content": ["state", "battery_level"], "scrolling_effect": False, "card_layout": "large-2-rows",
         "button_action": {"tap_action": {"action": "more-info"}, "hold_action": {"action": "more-info"}}, "sub_button": subs,
         "styles": ".bubble-icon { color: ${state === 'cleaning' ? 'var(--green-color)' : state === 'error' ? 'var(--red-color)' : ''} !important; }\n"}
    if name: c["name"] = name
    return c


def select(e, name=None, icon=None) -> dict:
    c = {"type": BUBBLE, "card_type": "select", "entity": e, "scrolling_effect": False}
    if name: c["name"] = name
    if icon: c["icon"] = icon
    return c


# ---------- buttons (the Mushroom template, entity and person cards) ----------
def button(e=None, name=None, icon=None, state=None, color=None, tap=None, hold=None, double=None, picture=False, extra_css="") -> dict:
    """A state button: name, a state line (text, a list of Bubble state parts, or a Jinja template), the icon in a color (name or template)."""
    c = {"type": BUBBLE, "card_type": "button", "button_type": "state" if e else "name", "scrolling_effect": False}
    if e: c["entity"] = e
    if name is not None: c["name"] = name
    if icon: c["icon"] = icon
    if picture: c["force_icon"] = False   # an entity picture (a person) shows in place of the icon
    if state is not None: c["state_content"] = state
    else: c["show_state"] = False
    dflt = {"action": "more-info" if e else "none"}   # more-info without an entity opens an empty dialog
    acts = {"tap_action": tap or dflt, "hold_action": hold or dflt, "double_tap_action": double or {"action": "none"}}
    c["button_action"] = dict(acts); c.update(copy.deepcopy(acts))
    css = icon_css(color) + extra_css
    if css: c["styles"] = css
    return c


def _jinja_or_text(v) -> str:
    """A value for CSS: a template stays a template, a plain text becomes a CSS string."""
    v = str(v or "")
    return v if ("{{" in v or "{%" in v) else '"%s"' % v.replace('"', '')


def badge_css(icon, color, text=None) -> str:
    """Mushroom's badge -> a small dot (or the badge text) on the icon, in the badge color, shown while the badge icon is not empty."""
    show = ("{% set b %}" + str(icon) + "{% endset %}{{ 'block' if b | trim else 'none' }}") if icon and ("{{" in str(icon) or "{%" in str(icon)) else ("block" if (icon or text) else "none")
    col = color_expr(color) or "var(--red-color)"
    return (".bubble-icon-container { overflow: visible !important; position: relative; }\n"
            ".bubble-icon-container::after { content: %s; display: %s; position: absolute; top: -3px; right: -3px; min-width: 12px; height: 12px; padding: 0 3px; box-sizing: border-box;"
            " border-radius: 6px; background: %s; color: #fff; font-size: 9px; font-weight: 700; line-height: 12px; text-align: center; }\n" % (_jinja_or_text(text or ""), show, col))


ICON_ONLY_CSS = (".bubble-name-container { display: none !important; }\n"   # a small Home tile with only its icon: the icon in the middle
                 ".bubble-button-card-container, .bubble-container { justify-content: center !important; }\n.bubble-icon-container { margin: 0 auto !important; }\n")


def from_template(t: dict) -> dict:
    """A Mushroom template card config -> a Bubble button (keeps grid_options, visibility and YADASH keys that start with _ or yadash).
    Badge -> a dot on the icon. A vertical tile without text -> the icon alone, in the middle. A style that hid Mushroom's icon -> no icon."""
    css = ""
    if t.get("badge_icon") or t.get("badge_text"): css += badge_css(t.get("badge_icon"), t.get("badge_color"), t.get("badge_text"))
    text = t.get("primary") or t.get("secondary")
    if t.get("layout") == "vertical" and not text: css += ICON_ONLY_CSS
    old = json.dumps([t.get("card_mod"), t.get("styles")])
    c = button(t.get("entity"), t.get("primary") or ("" if t.get("layout") == "vertical" and not text else None), t.get("icon"), t.get("secondary") or None, t.get("icon_color"),
               t.get("tap_action"), t.get("hold_action") or {"action": "none"}, t.get("double_tap_action"), extra_css=css)   # a Mushroom template card has no hold unless it sets one
    if t.get("icon_tap_action"): c["tap_action"] = t["icon_tap_action"]
    if "mushroom-shape-icon" in old and "display:none" in old.replace(" ", ""): c["show_icon"] = False
    if ":host{display:block}" in old.replace(" ", ""): c["styles"] = c.get("styles", "") + ":host { display: block; }\n"
    for k, v in t.items():
        if k in ("grid_options", "visibility") or k.startswith("_") or k.startswith("yadash"): c[k] = copy.deepcopy(v)
    return c


def from_person(p: dict) -> dict:
    """A Mushroom person card -> a Bubble button with the person's picture and state."""
    c = button(p.get("entity"), None, None, "state", None, p.get("tap_action"), p.get("hold_action"), p.get("double_tap_action"), picture=True)
    for k, v in p.items():
        if k in ("grid_options", "visibility") or k.startswith("_") or k.startswith("yadash"): c[k] = copy.deepcopy(v)
    return c


def from_entity(e: dict) -> dict:
    c = button(e.get("entity"), e.get("name"), e.get("icon"), "state", e.get("icon_color"), e.get("tap_action"), e.get("hold_action"), e.get("double_tap_action"))
    for k, v in e.items():
        if k in ("grid_options", "visibility") or k.startswith("_") or k.startswith("yadash"): c[k] = copy.deepcopy(v)
    return c


CONVERT = {"custom:mushroom-template-card": from_template, "custom:mushroom-person-card": from_person, "custom:mushroom-entity-card": from_entity}


def convert(node):
    """The last step of the build: every Mushroom template, person and entity card in the tree becomes its Bubble button (in place)."""
    if isinstance(node, list):
        for i, x in enumerate(node):
            if isinstance(x, dict) and x.get("type") in CONVERT: node[i] = dict(CONVERT[x["type"]](x), yadash_type=x["type"])
            convert(node[i])
    elif isinstance(node, dict):
        for k, v in list(node.items()):
            if isinstance(v, dict) and v.get("type") in CONVERT: node[k] = dict(CONVERT[v["type"]](v), yadash_type=v["type"])
            if isinstance(node[k], (list, dict)): convert(node[k])


# ---------- chips row on sub-buttons ----------
def chip_sub(chip):
    """One Mushroom chip -> (Bubble sub-button, icon color) or None. A count chip (empty icon and text at 0) gets a visibility template."""
    vis = []
    if chip.get("type") == "conditional":
        vis = [dict(c) for c in chip.get("conditions") or []]; chip = chip.get("chip") or {}
    t = chip.get("type"); tap = copy.deepcopy(chip.get("tap_action") or {"action": "none"})
    if t == "template":
        ic = chip.get("icon") or ""
        s = {"icon": ic, "name": chip.get("content") or "", "show_name": bool(chip.get("content")), "show_icon": True, "show_background": True, "fill_width": False, "tap_action": tap}
        if ic.startswith("{{") and ic.endswith("}}") and "else ''" in ic:   # a count chip of the top bar (empty icon at 0): hidden while its count is 0
            vis.append({"condition": "template", "value_template": "{{ (" + ic[2:-2].strip() + ") != '' }}"})
    elif t in ("entity", "weather"):
        s = {"entity": chip["entity"], "show_state": True, "show_icon": True, "show_background": True, "fill_width": False, "tap_action": tap,
             "state_content": ["state", "temperature"] if t == "weather" else "state"}
        if chip.get("content_info") == "name": s.update(show_state=False, show_name=True); s.pop("state_content")   # a scene or script: its name
        if chip.get("hold_action"): s["hold_action"] = copy.deepcopy(chip["hold_action"])
    else: return None
    if vis: s["visibility"] = vis
    return s, chip.get("icon_color")


def chips_row(chips, rows=None, align="end") -> dict:
    """A row of chips as a Bubble sub-buttons card. Bubble does not wrap: YADASH splits more than 4 chips in two rows of near-equal size,
    and the card asks for that many grid rows (else the second row overlaps the card above)."""
    subs = [x for x in (chip_sub(c) for c in chips) if x]
    group = [s for s, _c in subs]
    css = "".join(".bubble-sub-button-%d .bubble-sub-button-icon { color: %s !important; }\n" % (i + 1, color_expr(c)) for i, (_s, c) in enumerate(subs) if c and "{" not in str(c))
    n = rows or (2 if len(group) > 4 else 1); h = (len(group) + n - 1) // n if group else 0
    parts = [group[i:i + h] for i in range(0, len(group), h)] if h else []
    c = {"type": BUBBLE, "card_type": "sub-buttons", "hide_main_background": True,
         "sub_button": {"bottom_layout": "rows", "bottom": [{"group": p, "justify_content": align} for p in parts]}, "grid_options": {"rows": max(1, len(parts))}}
    if css: c["styles"] = css
    return c
