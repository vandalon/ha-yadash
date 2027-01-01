"""Bubble Card builders (PLAN-bubble-card.md): the one community card YADASH needs. Bubble Card 3.4.3 (Jinja in name, icon,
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
        return ("{% set c %}" + c + "{% endset %}{% set c = c | trim %}{{ 'var(--secondary-text-color)' if c in ('disabled', '') else c if c[:1] == '#' or c[:4] in ('rgb(', 'rgba', 'hsl(', 'hsla', 'var(') else 'var(--' ~ c ~ '-color)' }}")
    if c == "disabled": return "var(--secondary-text-color)"   # an off icon: readable grey (--disabled-color was too dim on glass)
    return c if c.startswith(("#", "rgb(", "rgba(", "hsl(", "hsla(", "var(")) else "var(--%s-color)" % c   # a hex or CSS color as it is, a name as the theme variable


def icon_css(c) -> str:
    """The icon in a color, on a faint circle of the same color (the look of a Mushroom icon)."""
    x = color_expr(c)
    if not x: return ""
    return (".bubble-icon { color: %s !important; }\n.bubble-icon-container { background: color-mix(in srgb, %s 20%%, transparent) !important; }\n" % (x, x))


# an active motion sensor or switch tile: a glow in its on colour. The glass theme (glass.yaml: yadash-glow*) lights the tile from inside and keeps
# its rim and shadow; other themes get an outer glow and a tinted border. sel: the element with the card surface (ha-card; Bubble: its container)
def glow_css(c="var(--amber-color, #ff9800)", sel="ha-card", k=1.0, base="--yadash-glow-base") -> str:   # k: the strength (Settings > Colors > Glow strength / 25); base: the variable with the card's own shadow (and a comma)
    t = "color-mix(in srgb, %s calc(var(--yadash-glow-tint, 0%%) * %s), transparent)" % (c, k)
    return ("%s { box-shadow: var(%s,) var(--yadash-glow, 0 0 14px 0) color-mix(in srgb, %s calc(var(--yadash-glow-pct, 45%%) * %s), transparent) !important; "
            "background-image: linear-gradient(%s, %s) !important; border-color: color-mix(in srgb, %s calc(var(--yadash-glow-border, 55%%) * %s), var(--ha-card-border-color, var(--divider-color, transparent))) !important; }\n" % (sel, base, c, k, t, t, c, k))


def glow_bubble(c, k=1.0, base="--yadash-glow-base") -> str: return "${state === 'on' ? '" + glow_css(c, ".bubble-button-card-container.bubble-button-card-container", k, base).strip() + "' : ''}\n"   # a Bubble button: only while on (a native tile: glass.js, yadash-glow)


# ---------- lights: our slider look (on = white icon on a darker shade of the light color, off = the theme icon color on a faint circle) ----------
# The shade is 55% light color, a little darker than Bubble's fill (itself a darker light color, so 65% disappeared into it). The shadow sets the circle off the fill.
_LC = "'rgb(' + (hass.states[entity].attributes.rgb_color || [225, 225, 210]).join(',') + ')'"
_ON_BG = ("${state === 'on' ? 'color-mix(in srgb, ' + " + _LC + " + ' 55%, black)' : 'color-mix(in srgb, var(--state-icon-color, var(--secondary-text-color)) 20%, transparent)'}")
_ON_SH = "${state === 'on' ? '0 1px 4px rgba(0,0,0,.35)' : 'none'}"
_ON_FG = "${state === 'on' ? '#fff' : 'var(--state-icon-color, var(--secondary-text-color))'}"
LIGHT_CSS = (".bubble-sub-button { width: 36px !important; min-width: 36px !important; height: 36px !important; border-radius: 50% !important; background: " + _ON_BG + " !important; box-shadow: " + _ON_SH + " !important; color: " + _ON_FG + " !important; }\n"
             ".bubble-sub-button .bubble-sub-button-icon { color: " + _ON_FG + " !important; }\n"
             ".bubble-icon-container { border-radius: 50% !important; background: " + _ON_BG + " !important; box-shadow: " + _ON_SH + " !important; }\n.bubble-icon { color: " + _ON_FG + " !important; }\n"
             # a card drawn with tap_to_slide off keeps Bubble's "hold to slide" class after a live config change: it fades the name, state and icon on every slide
             ".slider-container.slider-hold-focus > :not(.bubble-range-slider):not(style) { opacity: 1 !important; pointer-events: auto !important; }\n.slider-hold-focus .bubble-range-value { display: none !important; }\n"
             # a light that is off: Bubble draws the slide in a pale off color (white text on it is hard to read) until the light reports on; a warm light color in its place
             "${state === 'on' ? '' : '.bubble-range-fill { background-color: rgb(214, 138, 69) !important; }'}\n"
             # the glass rim reflects the light colour, only along the part the slider fill covers (glass.js RIM_CSS; light mode only). the text has no ::before in one piece: glass.js (ownBefore) leaves out its rim on a card whose styles contain it
             "${(function(){var a=hass.states[entity].attributes,c=a.rgb_color||[];if(state!=='on'||c.length!==3)return '';var P=Math.max(0,Math.min(100,Math.round((a.brightness||0)/2.55))),t='rgba('+c.join(',')+',.25)',k=['faint','mid','edge','edge','mid','faint'],at=[0,7,20,80,93,100];var m=function(n){return 'color-mix(in srgb,'+t+' var(--glass-tint-rim-'+n+',0%),var(--glass-rim-'+n+'))'};var n=function(i){return 'var(--glass-rim-'+k[i]+') '+at[i]+'%'};var st=[],last=m(k[0]);for(var i=0;i<6;i++){if(at[i]<=P){last=m(k[i]);st.push(last+' '+at[i]+'%')}}st.push(last+' '+P+'%','transparent '+P+'%');return 'ha-card:not(#yd):'+':before{background:linear-gradient(90deg,'+st.join(',')+'),linear-gradient(90deg,transparent '+P+'%,'+[0,1,2,3,4,5].map(n).join(',')+') !important}'})()}\n")


ROUND_SUBS = (".bubble-sub-button { width: 36px !important; min-width: 36px !important; height: 36px !important; padding: 0 !important; justify-content: center !important; border-radius: 50% !important;"
              " background: color-mix(in srgb, var(--state-icon-color, var(--secondary-text-color)) 20%, transparent) !important; }\n"
              ".bubble-sub-button .bubble-sub-button-name-container, .bubble-sub-button .bubble-dropdown-arrow { display: none !important; }\n")   # round buttons, the size and circle of the light power button (off look)


NARROW_CSS = (":host([yadash-narrow]) .bubble-sub-button-container, :host([yadash-narrow]) .bubble-temperature-container, :host([yadash-narrow]) .bubble-range-value { display: none !important; }\n"
              ":host([yadash-narrow]) .bubble-name, :host([yadash-narrow]) .bubble-state { -webkit-line-clamp: 1 !important; }\n")   # a card that is narrow on the page (frontend/yadash-b-narrow.js): icon, name and state only
NARROW_SLIDER_CSS = NARROW_CSS + "${state === 'off' ? ':host([yadash-narrow]) .bubble-range-fill { opacity: 0 !important; }' : ':host([yadash-narrow]) .bubble-range-fill { transform: translateX(100%) !important; }'}\n"   # no slider: the fill shows on (full) or off (none), like a switch

def light_slider(e, name=None, tap=None, hold=None, color=None, power=True, slider_type=None, icon=None) -> dict:
    """A light as one slider pill: drag or tap = brightness (tap_to_slide: a tap sets the brightness at that place); power and palette buttons
    on the right (palette only while on). tap = tap on the icon, hold = hold on the icon, color = the palette action (None: no palette).
    Bubble starts no slide on the icon or a sub-button, so those keep their own taps."""
    tap = tap or {"action": "more-info"}
    subs = []
    if color: subs.append({"entity": e, "icon": "mdi:palette", "show_state": False, "show_background": True, "state_background": False, "tap_action": color,
                           "visibility": [{"condition": "state", "entity": e, "state": "on"}]})
    if power: subs.append({"entity": e, "icon": "mdi:power", "show_state": False, "show_background": True, "state_background": False, "tap_action": {"action": "toggle"}})
    c = {"type": BUBBLE, "card_type": "button", "button_type": "slider", "entity": e, "state_content": ["state", "brightness"], "scrolling_effect": False, "tap_to_slide": True,
         "tap_action": tap, "hold_action": hold or {"action": "more-info"}, "sub_button": subs, "styles": LIGHT_CSS + NARROW_SLIDER_CSS + ONE_LINE_CSS
         + "${state === 'on' ? '.bubble-range-fill { opacity: 0.8 !important; }' : ''}\n", "yadash_glide": True}   # owner 2026-12-13: the fill 80% opaque, the glass shows through a little
    if name: c["name"] = name
    if icon: c["icon"] = icon
    if slider_type: c["light_slider_type"] = slider_type
    return c


def _fan_css(c) -> str:   # the light slider look in a fixed color (a fan has no light color): the fill and the icon circle in c (Settings > Colors > Fans)
    css = LIGHT_CSS.replace(_LC, "'" + c + "'")
    off = "${state === 'on' ? '' : '.bubble-range-fill { background-color: rgb(214, 138, 69) !important; }'}\n"
    assert off in css
    # owner 2026-12-13: glass, not a solid block (it hid the speed glow): a soft band in c up to the speed, also on a narrow tile (there: no slide, the band only shows the speed)
    return css.replace(off, ".bubble-range-fill { background-color: color-mix(in srgb, %s 30%%, transparent) !important; }\n" % c)


FAN_NARROW_CSS = "${state === 'on' ? ':host([yadash-narrow]) .bubble-range-fill { transform: translateX(' + (hass.states[entity].attributes.percentage ?? 100) + '%) !important; }' : ''}\n"   # after NARROW_SLIDER_CSS: the speed, not full


def fan_slider(e, name=None, color="var(--cyan-color)", glow=None) -> dict:   # glow: the strength (Settings > Colors); the speed scales it, 50% = that strength
    c = {"type": BUBBLE, "card_type": "button", "button_type": "slider", "entity": e, "state_content": ["state", "percentage"], "scrolling_effect": False, "tap_to_slide": False,
         "tap_action": {"action": "toggle"}, "button_action": {"tap_action": {"action": "more-info"}, "hold_action": {"action": "more-info"}},
         "sub_button": [{"entity": e, "icon": "mdi:power", "show_state": False, "show_background": True, "state_background": False, "tap_action": {"action": "toggle"}}], "styles": _fan_css(color) + NARROW_SLIDER_CSS + FAN_NARROW_CSS + ONE_LINE_CSS + (glow_bubble(color, "' + (((hass.states[entity].attributes.percentage ?? 50) / 50) * %s) + '" % glow, "--yadash-glow-slider-base") if glow is not None else ""), "yadash_glide": True}   # the glow base: a slider keeps its own glass shadow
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
    c["styles"] = NARROW_CSS + ONE_LINE_CSS; c["yadash_glide"] = True
    c.update(extra)
    return c



# HA formats a vacuum's battery_level without its unit ("80"): a template part adds the % ("Docked • 80%"), nothing when there is no battery
BATTERY_PCT = "{% set b = state_attr(entity, 'battery_level') %}{{ (b | string) ~ '%' if b is not none else '' }}"


def vacuum(e, attrs=None, name=None) -> dict:
    """A vacuum button: one row of round buttons, only those that fit the state (start or pause, dock while away), and a fan button with the speed menu
    when the vacuum has speeds. The buttons have the circle of the light power button. Green icon while cleaning, red on an error."""
    T = {"entity_id": e}
    def when(**k): return [{"condition": "state", "entity": e, **k}]
    def btn(ic, svc, vis): return {"icon": ic, "show_background": True, "tap_action": {"action": "perform-action", "perform_action": svc, "target": T}, "visibility": vis}
    subs = [btn("mdi:play", "vacuum.start", when(state_not=["cleaning", "returning"])), btn("mdi:pause", "vacuum.pause", when(state=["cleaning", "returning"])),
            btn("mdi:home-import-outline", "vacuum.return_to_base", when(state_not=["docked", "returning"]))]
    if (attrs or {}).get("fan_speed_list"):
        subs.append({"entity": e, "sub_button_type": "select", "select_attribute": "fan_speed_list", "icon": "mdi:fan", "show_icon": True, "show_state": False, "show_arrow": False, "show_background": True})
    c = {"type": BUBBLE, "card_type": "button", "button_type": "state", "entity": e, "state_content": ["state", BATTERY_PCT], "scrolling_effect": False,
         "button_action": {"tap_action": {"action": "more-info"}, "hold_action": {"action": "more-info"}}, "sub_button": subs,
         "styles": ".bubble-icon { color: ${state === 'cleaning' ? 'var(--green-color)' : state === 'error' ? 'var(--red-color)' : ''} !important; }\n" + ROUND_SUBS + NARROW_CSS}
    c["styles"] += ONE_LINE_CSS; c["yadash_glide"] = True
    if name: c["name"] = name
    return c


def select(e, name=None, icon=None) -> dict:
    c = {"type": BUBBLE, "card_type": "select", "entity": e, "scrolling_effect": False, "yadash_glide": True}   # a cut name scrolls once when it comes into view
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
    css = icon_css(color) + extra_css + ("" if ONE_LINE_CSS in extra_css else ONE_LINE_CSS)   # every button: name and state on one line; a cut name scrolls once (yadash_glide)
    c["styles"] = css; c["yadash_glide"] = True
    return c


# one line for the name and the state, with an ellipsis (frontend/yadash-b-narrow.js scrolls a cut name once when it comes into view)
ONE_LINE_CSS = ".bubble-name, .bubble-state { -webkit-line-clamp: 1 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; display: block !important; }\n"


def _jinja_or_text(v) -> str:
    """A value for CSS content: always a CSS string. A template goes inside the quotes too: a bare 2 is not valid content, so CSS would use none."""
    v = str(v or "")
    return '"%s"' % (v if ("{{" in v or "{%" in v) else v.replace('"', ''))


BADGE_ICONS = {
    "mdi:lock-open-variant": "M18 1C15.24 1 13 3.24 13 6V8H4C2.9 8 2 8.89 2 10V20C2 21.11 2.9 22 4 22H16C17.11 22 18 21.11 18 20V10C18 8.9 17.11 8 16 8H15V6C15 4.34 16.34 3 18 3C19.66 3 21 4.34 21 6V8H23V6C23 3.24 20.76 1 18 1M10 13C11.1 13 12 13.89 12 15C12 16.11 11.11 17 10 17C8.9 17 8 16.11 8 15C8 13.9 8.9 13 10 13Z",
    "mdi:shield-check": "M10,17L6,13L7.41,11.59L10,14.17L16.59,7.58L18,9M12,1L3,5V11C3,16.55 6.84,21.74 12,23C17.16,21.74 21,16.55 21,11V5L12,1Z",
    "mdi:alarm-light": "M6,6.9L3.87,4.78L5.28,3.37L7.4,5.5L6,6.9M13,1V4H11V1H13M20.13,4.78L18,6.9L16.6,5.5L18.72,3.37L20.13,4.78M4.5,10.5V12.5H1.5V10.5H4.5M19.5,10.5H22.5V12.5H19.5V10.5M6,20H18A2,2 0 0,1 20,22H4A2,2 0 0,1 6,20M12,5A6,6 0 0,1 18,11V19H6V11A6,6 0 0,1 12,5Z",
    "mdi:alert": "M13 14H11V9H13M13 18H11V16H13M1 21H23L12 2L1 21Z",
    "mdi:lightning-bolt": "M11 15H6L13 1V9H18L11 23V15Z",
    "mdi:power-plug": "M16,7V3H14V7H10V3H8V7H8C7,7 6,8 6,9V14.5L9.5,18V21H14.5V18L18,14.5V9C18,8 17,7 16,7Z",
}   # the icons a badge can show (MDI paths, drawn in white on the badge colour); another icon: a plain dot


CLIMATE_MODE_PATHS = {   # the mode badge of a climate tile whose device reports no hvac_action (Home Assistant then draws no badge of its own)
    "cool": "M20.79,13.95L18.46,14.57L16.46,13.44V10.56L18.46,9.43L20.79,10.05L21.31,8.12L19.54,7.65L20,5.88L18.07,5.36L17.45,7.69L15.45,8.82L13,7.38V5.12L14.71,3.41L13.29,2L12,3.29L10.71,2L9.29,3.41L11,5.12V7.38L8.5,8.82L6.5,7.69L5.92,5.36L4,5.88L4.47,7.65L2.7,8.12L3.22,10.05L5.55,9.43L7.55,10.56V13.45L5.55,14.58L3.22,13.96L2.7,15.89L4.47,16.36L4,18.12L5.93,18.64L6.55,16.31L8.55,15.18L11,16.62V18.88L9.29,20.59L10.71,22L12,20.71L13.29,22L14.7,20.59L13,18.88V16.62L15.5,15.17L17.5,16.3L18.12,18.63L20,18.12L19.53,16.35L21.3,15.88L20.79,13.95M9.5,10.56L12,9.11L14.5,10.56V13.44L12,14.89L9.5,13.44V10.56Z",   # mdi:snowflake
    "heat": "M17.66 11.2C17.43 10.9 17.15 10.64 16.89 10.38C16.22 9.78 15.46 9.35 14.82 8.72C13.33 7.26 13 4.85 13.95 3C13 3.23 12.17 3.75 11.46 4.32C8.87 6.4 7.85 10.07 9.07 13.22C9.11 13.32 9.15 13.42 9.15 13.55C9.15 13.77 9 13.97 8.8 14.05C8.57 14.15 8.33 14.09 8.14 13.93C8.08 13.88 8.04 13.83 8 13.76C6.87 12.33 6.69 10.28 7.45 8.64C5.78 10 4.87 12.3 5 14.47C5.06 14.97 5.12 15.47 5.29 15.97C5.43 16.57 5.7 17.17 6 17.7C7.08 19.43 8.95 20.67 10.96 20.92C13.1 21.19 15.39 20.8 17.03 19.32C18.86 17.66 19.5 15 18.56 12.72L18.43 12.46C18.22 12 17.66 11.2 17.66 11.2M14.5 17.5C14.22 17.74 13.76 18 13.4 18.1C12.28 18.5 11.16 17.94 10.5 17.28C11.69 17 12.4 16.12 12.61 15.23C12.78 14.43 12.46 13.77 12.33 13C12.21 12.26 12.23 11.63 12.5 10.94C12.69 11.32 12.89 11.7 13.13 12C13.9 13 15.11 13.44 15.37 14.8C15.41 14.94 15.43 15.08 15.43 15.23C15.46 16.05 15.1 16.95 14.5 17.5H14.5Z",   # mdi:fire
    "heat_cool": "M12.92 1.58L11.18 2.58L12.39 4.67L11.8 6.85L9 7.6L7.38 6L7.42 3.59L5.43 3.59L5.43 5.42L3.59 5.42L3.6 7.42L6 7.42L7.65 9.03L6.9 11.82L4.68 12.4L2.59 11.2L1.59 12.93L3.17 13.84L2.26 15.42L4 16.42L5.19 14.33L7.42 13.75L7.92 14.26L9.32 12.86L8.78 12.32L9.53 9.54L12.32 8.78L12.85 9.32L14.26 7.91L13.73 7.37L14.32 5.19L16.41 4L15.41 2.25L13.83 3.16L12.92 1.58M20.72 4L4 20.72L5.27 22L10.16 17.11C10.63 17.43 11.15 17.68 11.71 17.83C14.38 18.55 17.12 16.96 17.83 14.29C18.22 12.86 17.93 11.36 17.11 10.16L22 5.27L20.72 4M18.74 9C19.18 9.63 19.53 10.38 19.75 11.19C19.97 12 20.03 12.81 19.96 13.61L22.65 10.41L18.74 9M19.32 15.95C19 16.67 18.5 17.35 17.93 17.94C17.34 18.53 16.66 19 15.96 19.34L20.05 20.06L19.32 15.95M9 18.71L10.41 22.66L13.59 19.95C12.81 20 12 19.97 11.19 19.76C10.36 19.54 9.62 19.17 9 18.71Z",   # mdi:sun-snowflake-variant
    "auto": "M12 2C6.5 2 2 6.5 2 12S6.5 22 12 22C12.4 22 12.7 22 13.1 21.9L15.4 15.3L14.8 14.7C15.5 14 16 13 16 11.9C16 11.2 15.8 10.5 15.4 9.9L17.6 7.7C18.5 9 19 10.4 19 12H20C20.3 12 20.6 12.1 20.8 12.2C20.8 12.2 20.9 12.2 20.9 12.3C21.3 12.5 21.7 12.9 21.9 13.4C22 12.9 22 12.5 22 12C22 6.5 17.5 2 12 2M14 8.6C13.4 8.2 12.7 8 12 8C9.8 8 8 9.8 8 12C8 13.1 8.4 14.1 9.2 14.8L7.1 16.9C5.8 15.7 5 13.9 5 12C5 8.1 8.1 5 12 5C13.6 5 15 5.5 16.2 6.4L14 8.6M20 14H18L14.8 23H16.7L17.4 21H20.6L21.3 23H23.2L20 14M17.8 19.7L19 16L20.2 19.7H17.8Z",   # mdi:thermostat-auto
    "dry": "M12,3.25C12,3.25 6,10 6,14C6,17.32 8.69,20 12,20A6,6 0 0,0 18,14C18,10 12,3.25 12,3.25M14.47,9.97L15.53,11.03L9.53,17.03L8.47,15.97M9.75,10A1.25,1.25 0 0,1 11,11.25A1.25,1.25 0 0,1 9.75,12.5A1.25,1.25 0 0,1 8.5,11.25A1.25,1.25 0 0,1 9.75,10M14.25,14.5A1.25,1.25 0 0,1 15.5,15.75A1.25,1.25 0 0,1 14.25,17A1.25,1.25 0 0,1 13,15.75A1.25,1.25 0 0,1 14.25,14.5Z",   # mdi:water-percent
    "fan_only": "M12,11A1,1 0 0,0 11,12A1,1 0 0,0 12,13A1,1 0 0,0 13,12A1,1 0 0,0 12,11M12.5,2C17,2 17.11,5.57 14.75,6.75C13.76,7.24 13.32,8.29 13.13,9.22C13.61,9.42 14.03,9.73 14.35,10.13C18.05,8.13 22.03,8.92 22.03,12.5C22.03,17 18.46,17.1 17.28,14.73C16.78,13.74 15.72,13.3 14.79,13.11C14.59,13.59 14.28,14 13.88,14.34C15.87,18.03 15.08,22 11.5,22C7,22 6.91,18.42 9.27,17.24C10.25,16.75 10.69,15.71 10.89,14.79C10.4,14.59 9.97,14.27 9.65,13.87C5.96,15.85 2,15.07 2,11.5C2,7 5.56,6.89 6.74,9.26C7.24,10.25 8.29,10.68 9.22,10.87C9.41,10.39 9.73,9.97 10.14,9.65C8.15,5.96 8.94,2 12.5,2Z",   # mdi:fan
}


def climate_mode_badge(e, est: str | None = None) -> tuple[dict, str]:
    """(style_vars, CSS) for a tile: a small round badge with the mode's icon and colour on the tile icon, on every width, only while the
    device has no hvac_action (else Home Assistant's own badge shows) and is in a known mode (off: none)."""
    src = est or e   # est: the YADASH action sensor (engine/climate_action.py): heat or cool in auto mode, else the mode
    sv = {"yadash-mode-icon": {"entity": src, "map": {m: _badge_uri(p) for m, p in CLIMATE_MODE_PATHS.items()} | {"*": "none"}, "default": "none"},
          "yadash-mode-color": {"entity": src, "map": {m: "var(--state-climate-%s-color, var(--%s-color))" % (m, {"cool": "blue", "heat": "deep-orange", "heat_cool": "amber", "auto": "green", "dry": "orange", "fan_only": "cyan"}[m]) for m in CLIMATE_MODE_PATHS} | {"*": "transparent"}, "default": "transparent"},
          "yadash-mode-show": {"entity": e, "attribute": "hvac_action", "map": {"*": "none"}, "default": "block"}}
    css = ("ha-tile-icon { position: relative; }\n"
           "ha-tile-icon::after { content: \"\"; display: var(--yadash-mode-show, none); position: absolute; top: -3px; right: -3px; width: 16px; height: 16px; border-radius: 50%; "
           "background: var(--yadash-mode-icon, none) center / 12px no-repeat, var(--yadash-mode-color, transparent); pointer-events: none; }\n")
    if est:   # the tile colour follows the estimate too (heat: orange, cool: blue), not Home Assistant's auto amber (glass.js hui-tile-card)
        sv["yadash-mode-tile"] = {**sv["yadash-mode-color"], "map": {**sv["yadash-mode-color"]["map"], "*": "var(--state-climate-off-color, var(--state-inactive-color))"}, "default": "var(--state-inactive-color)"}
    return sv, css

FILLED_CSS = (".bubble-icon-container { background: transparent !important; }\n")   # the icon colour only: no tint of the tile itself (owner 2026-12-09)


def _badge_uri(path: str) -> str:
    return "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='white' d='" + path + "'/%3E%3C/svg%3E\")"


def badge_css(icon, color, text=None) -> str:
    """Mushroom's badge -> a small badge on the icon, in the badge color, shown while the badge icon is not empty: the badge text (a count),
    or the badge icon in white when it is one of BADGE_ICONS (an open lock, a bolt ...), else a plain dot. A thin ring in the card colour keeps it apart from the icon."""
    ic = str(icon or ""); tpl = "{{" in ic or "{%" in ic
    show = ("{% set b %}" + ic + "{% endset %}{{ 'block' if b | trim else 'none' }}") if icon and tpl else ("block" if (icon or text) else "none")
    col = color_expr(color) or "var(--red-color)"
    names = [n for n in BADGE_ICONS if n in ic] if not text else []
    if not names: img, size = "none", "min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; top: -8px; right: -8px;"
    else:
        if tpl: img = "{% set b %}" + ic + "{% endset %}{% set b = b | trim %}" + "".join("{%% %s b == '%s' %%}%s" % ("if" if i == 0 else "elif", n, _badge_uri(BADGE_ICONS[n])) for i, n in enumerate(names)) + "{% else %}none{% endif %}"
        else: img = _badge_uri(BADGE_ICONS[names[0]])
        size = "width: 20px; height: 20px; border-radius: 50%; top: -10px; right: -10px;"
    return (".bubble-icon-container, .bubble-button-container { overflow: visible !important; } .bubble-icon-container { position: relative; }\n"   # the badge sits half over the tile edge
            ".bubble-icon-container::after { content: %s; display: %s; position: absolute; %s box-sizing: border-box;"
            " background: %s center / 13px 13px no-repeat, %s; box-shadow: 0 0 0 1.5px var(--ha-card-background, var(--card-background-color, #fff));"
            " color: #fff; font-size: 11px; font-weight: 700; line-height: 16px; text-align: center; }\n" % (_jinja_or_text(text or ""), show, size, img, col))


BADGE_CORNER_CSS = (".bubble-icon-container { position: static !important; }\n"   # the badge (::after of the icon box) then places itself on the tile
                    ".bubble-button-card-container, .bubble-container, .bubble-button-container { overflow: visible !important; }\n.bubble-button-card-container { position: relative !important; }\n"
                    ".bubble-icon-container::after { top: -6px !important; right: -6px !important; }\n")


ICON_ONLY_CSS = (".bubble-name-container { display: none !important; }\n"   # a small Home tile with only its icon: the icon in the middle
                 ".bubble-button-card-container, .bubble-container { justify-content: center !important; }\n.bubble-icon-container { margin: 0 auto !important; }\n")


def ring_css(bat: str, color: str) -> str:
    """A ring around the icon, filled clockwise from the top to a level (a Jinja number 0..100, e.g. the car battery), in the icon colour; the rest a faint grey."""
    pct = "{% set b = " + bat + " %}{{ ([[b | float(0), 0] | max, 100] | min) | round(0) }}"
    return (".bubble-icon { position: relative; overflow: visible !important; }\n"
            ".bubble-icon::before { content: ''; position: absolute; inset: -9px; border-radius: 50%; pointer-events: none;"
            " background: conic-gradient(" + (color or "var(--primary-color)") + " " + pct + "%, rgba(127, 127, 127, 0.3) 0);"
            " -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px)); mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px)); }\n")


PREFIX_CSS = (".bubble-container { container: yd-tile / inline-size; }\n"
              ".bubble-state::before { content: %s; }\n"
              "@container yd-tile (max-width: 150px) { .bubble-state::before { content: none; } }\n")   # a word before the state, left out when the tile is narrow (by its real width)


def _text(s):
    """A Mushroom text for Bubble's state_content: Bubble reads a text without {{ or {% as an attribute name (and then shows the entity state), so a plain text becomes a template."""
    if not isinstance(s, str) or "{{" in s or "{%" in s: return s
    return "{% raw %}" + s + "{% endraw %}"


def from_template(t: dict) -> dict:
    """A Mushroom template card config -> a Bubble button (keeps grid_options, visibility and YADASH keys that start with _ or yadash).
    Badge -> a dot on the icon. A vertical tile without text -> the icon alone, in the middle. A style that hid Mushroom's icon -> no icon."""
    css = ""
    if t.get("badge_icon") or t.get("badge_text"): css += badge_css(t.get("badge_icon"), t.get("badge_color"), t.get("badge_text"))
    text = t.get("primary") or t.get("secondary")
    if t.get("layout") == "vertical" and not text:
        css += ICON_ONLY_CSS
        x = color_expr(t.get("icon_color"))
        if x: css = FILLED_CSS % {"c": x} + css   # the whole tile in a tint of the icon colour (the glass kept), no circle behind the icon
        if x and (t.get("badge_icon") or t.get("badge_text")): css += BADGE_CORNER_CSS   # a filled tile: the badge on the tile's corner, wherever the icon sits
    if t.get("yadash_ring"): css += ring_css(t["yadash_ring"], color_expr(t.get("icon_color")))   # the car tile: a battery ring around the icon
    if t.get("yadash_one_line"): css += ".bubble-name, .bubble-state { -webkit-line-clamp: 1 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; display: block !important; }\n.bubble-container { container: yd-one / inline-size; }\n@container yd-one (max-width: 150px) { .bubble-name { font-size: 13px !important; } .bubble-state { font-size: 11px !important; } }\n"   # one line each, cut with … when too long; a smaller font on a narrow tile (three in a row)
    if t.get("yadash_state_prefix"): css += PREFIX_CSS % json.dumps(t["yadash_state_prefix"])
    old = json.dumps([t.get("card_mod"), t.get("styles")])
    c = button(t.get("entity"), t.get("primary") or ("" if t.get("layout") == "vertical" and not text else None), t.get("icon"), _text(t.get("secondary")) or None, t.get("icon_color"),
               t.get("tap_action"), t.get("hold_action") or {"action": "none"}, t.get("double_tap_action"), extra_css=css)   # a Mushroom template card has no hold unless it sets one
    if t.get("icon_tap_action"): c["tap_action"] = t["icon_tap_action"]
    if not str(t.get("primary") or "").strip(): c["show_name"] = False   # Mushroom shows only its primary: none -> no name (Bubble would show the entity's name)
    if "mushroom-shape-icon" in old and "display:none" in old.replace(" ", ""): c["show_icon"] = False
    if ":host{display:block}" in old.replace(" ", ""): c["styles"] = c.get("styles", "") + ":host { display: block; }\n"
    for k, v in t.items():
        if k in ("grid_options", "visibility") or k.startswith("_") or k.startswith("yadash"): c[k] = copy.deepcopy(v)
    return c



def _hide_infos(m: dict, c: dict) -> None:
    """A Mushroom person / entity card that hid its name, state or icon (primary_info / secondary_info / icon_type "none") hides them in Bubble too."""
    if m.get("primary_info") == "none": c["show_name"] = False
    if m.get("secondary_info") == "none": c["show_state"] = False; c.pop("state_content", None)
    if m.get("icon_type") == "none": c["show_icon"] = False



def place_css(sel: str, text: str) -> str:
    """The place in place of the state text (owner 2026-12-15: away is clear from the place): the state text stays hidden and keeps the line's font and
    height, the place lies over it (absolute); a long address ends in an ellipsis. (A grid with both in one cell: Safari 27 did not draw the place.)"""
    return (sel + " { visibility: hidden !important; display: block !important; position: relative !important; }"
            " " + sel + "::after { visibility: visible; position: absolute; left: 0; right: 0; top: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; content: \"" + text + "\"; }")


def geo_css(person: str, geo: dict) -> str:
    """Away (not in a zone): the full address in place of "Away" while the phone's activity is stationary, else the town, from the Companion app sensors; else a town or address attribute of any of the person's trackers (iCloud3, Life360...); else the town YADASH looked up online (sensor.yadash_places); else the distance from home."""
    sensor, act = geo.get("g"), geo.get("a")
    return ("${(() => { const s = hass.states['%s']; if (!s || s.state !== 'not_home') return ''; const g = %s, ac = %s; let t = g && (g.attributes.locality || g.attributes.Locality);"
            " if (g && ac && ['Stationary', 'still'].includes(ac.state) && !['unknown', 'unavailable', ''].includes(g.state)) t = g.state.replace(/\\n/g, ', ');"
            " if (!t) { const T = /^(locality|city|town)$/i, A = /geocod|address|^place$/i, pc = /^[0-9]{4,5} ?([A-Z]{2} )?/; for (const d of s.attributes.device_trackers || []) { const at = (hass.states[d] || {}).attributes || {}, ks = Object.keys(at).filter(k => typeof at[k] === 'string' && at[k].trim());"
            " const k1 = ks.find(k => T.test(k)); if (k1) { t = at[k1].trim(); break; } const k2 = ks.find(k => A.test(k) && at[k].includes(',')); if (k2) { const q = at[k2].split(',').map(x => x.trim()).filter(Boolean); t = (q.length > 2 ? q[q.length - 2] : q[q.length - 1]).replace(pc, ''); break; } } }"   # any tracker (iCloud3 geocoded_location, Life360 / Traccar address...): a town attribute, else the town of an address 'Street, [Postcode] Town[, Country]' (owner 2026-12-16)
            " if (!t) { const pl = hass.states['sensor.yadash_places']; t = pl && (pl.attributes.places || {})['%s']; }"   # looked up online by YADASH (People pop-up setting, sensor.py PlaceSensor)
            " if (t) t = String(t).replace(/[\\u0000-\\u001f\\u2028\\u2029]+/g, ', ').trim();"   # a line break in the address made the CSS string invalid: the line stayed empty
            " const a = s.attributes; if (!t && a.latitude != null && hass.config.latitude != null) { const r = x => x * Math.PI / 180, l1 = r(hass.config.latitude), l2 = r(a.latitude),"
            " q = Math.sin((l2 - l1) / 2) ** 2 + Math.cos(l1) * Math.cos(l2) * Math.sin(r(a.longitude - hass.config.longitude) / 2) ** 2; t = Math.round(12742 * Math.asin(Math.sqrt(q))) + ' km'; }"
            " return t ? %s : ''; })()}\n") % (person, "hass.states['%s']" % sensor if sensor else "null", "hass.states['%s']" % act if act else "null", person,
             json.dumps(place_css(".bubble-state", "@@")).replace("@@", '" + String(t).replace(/[\\\\"\\\\\\\\]/g, "") + "'))



# The map and its time use the active tracker. A state update is labelled separately from a fix.
PERSON_LOCATION_DETAILS = r"""
.bubble-name-container { min-width: 0; }
.yadash-person-location {
    display: flex; flex: 0 1 auto; flex-direction: column; align-items: flex-end; align-self: center;
    min-inline-size: 0; max-inline-size: 45%; margin-inline-end: 14px; white-space: nowrap;
    color: var(--secondary-text-color); font-size: 12px; line-height: 16px;
}
.yadash-person-location-heading { display: flex; max-inline-size: 100%; gap: 4px; }
.yadash-person-location-heading[hidden] { display: none; }
.yadash-person-location-tracker { flex: none; font-size: 11px; }
.yadash-person-location-source { min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; }
.yadash-person-location-unknown { display: flex; align-items: center; gap: 4px; }
.yadash-person-location-unknown[hidden] { display: none; }
.yadash-person-location-unknown ha-icon { --mdc-icon-size: 13px; }
${(() => {
    const person = hass.states[entity];
    const pos = person?.attributes;
    const id = pos?.source;
    const source = typeof id === 'string' && id.startsWith('device_tracker.') ? hass.states[id] : null;
    const fix = source?.attributes;
    const ready = s => s && !['unknown', 'unavailable', ''].includes(s.state);
    const coordinate = value => {
        if (typeof value === 'string' && /^[+-]?\d+(?:\.\d+)?$/.test(value.trim())) return Number(value);
        return Number.isFinite(value) ? value : NaN;
    };
    const lat = coordinate(pos?.latitude), lon = coordinate(pos?.longitude);
    const positioned = ready(person) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
    const matches = positioned && ready(source) &&
        coordinate(fix.latitude) === lat && coordinate(fix.longitude) === lon;
    const timestamp = raw => {
        const value = typeof raw === 'string' ? raw.trim() : raw;
        let time;
        if (typeof value === 'number' || (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value))) {
            const epoch = Number(value);
            time = epoch < 1e12 ? epoch * 1000 : epoch;
        } else if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
            time = Date.parse(value);
        }
        return time > 0 && time <= Date.now() ? time : null;
    };
    const owntracks = hass.entities?.[id]?.platform === 'owntracks';
    const fixTime = matches && ((fix.integration === 'icloud3' && timestamp(fix.last_timestamp)) ||
        timestamp(fix.location_timestamp) || (owntracks && timestamp(fix.update_timestamp)));
    const time = fixTime || (matches && timestamp(source.last_updated));
    const trackerTime = !!time && !fixTime;
    const trackers = pos?.device_trackers;
    const sourceName = matches && Array.isArray(trackers) && trackers.length > 1 &&
        typeof fix.friendly_name === 'string' ? fix.friendly_name.trim() : '';
    let details = card.querySelector('.yadash-person-location');
    if (!positioned) { details?.remove(); return ''; }
    if (!details) {
        const name = card.querySelector('.bubble-name-container');
        if (!name) return '';
        details = document.createElement('div');
        details.className = 'yadash-person-location';
        const heading = document.createElement('div');
        heading.className = 'yadash-person-location-heading';
        const tracker = document.createElement('span');
        tracker.className = 'yadash-person-location-tracker';
        tracker.textContent = 'Tracker';
        const device = document.createElement('span');
        device.className = 'yadash-person-location-source';
        heading.append(tracker, device);
        const unknown = document.createElement('span');
        unknown.className = 'yadash-person-location-unknown';
        const clock = document.createElement('ha-icon');
        clock.setAttribute('icon', 'mdi:clock-outline');
        clock.setAttribute('aria-hidden', 'true');
        unknown.append(clock, document.createElement('span'));
        details.append(heading, unknown);
        name.after(details);
        onTeardown(() => details.remove());
    }
    const heading = details.firstElementChild;
    heading.hidden = !trackerTime && !sourceName;
    const [tracker, device] = heading.children;
    tracker.hidden = !trackerTime;
    const trackerTitle = trackerTime ? 'Tracker · ' + (hass.localize?.('ui.dialogs.more_info_control.last_updated') || 'Last updated') : '';
    tracker.title = trackerTitle;
    device.hidden = !sourceName;
    if (device.textContent !== sourceName) device.title = device.textContent = sourceName;
    const unknown = details.children[1];
    unknown.hidden = !!time;
    let age = details.querySelector('.yadash-person-location-age');
    if (!time) {
        const text = hass.localize?.('state.default.unknown') || 'Unknown';
        if (unknown.lastElementChild.textContent !== text) unknown.lastElementChild.textContent = text;
        age?.remove();
        return '';
    }
    if (!age) {
        age = document.createElement('ha-relative-time');
        age.className = 'yadash-person-location-age';
        age.format = 'narrow';
        details.append(age);
    }
    age.title = trackerTitle;
    if (age.datetime?.getTime() !== time) age.datetime = new Date(time);
    return '';
})()}
"""

def from_person(p: dict, geo: dict | None = None) -> dict:
    """A Mushroom person card -> a Bubble button with the person's picture and state."""
    c = button(p.get("entity"), None, None, "state", None, p.get("tap_action"), p.get("hold_action"), p.get("double_tap_action"), picture=True)
    if geo and p.get("entity") in geo: c["styles"] += geo_css(p["entity"], geo[p["entity"]])   # owner 2026-12-15: where an away person is
    if p.get("location_details"):
        c["styles"] += PERSON_LOCATION_DETAILS
        if p["location_details"] == "map":
            c["styles"] += "\n@media (orientation: landscape) { .yadash-person-location { display: none; } }\n"
    _hide_infos(p, c)
    for k, v in p.items():
        if k in ("grid_options", "visibility") or k.startswith("_") or k.startswith("yadash"): c[k] = copy.deepcopy(v)
    return c


def from_entity(e: dict) -> dict:
    c = button(e.get("entity"), e.get("name"), e.get("icon"), "state", e.get("icon_color"), e.get("tap_action"), e.get("hold_action"), e.get("double_tap_action"))
    _hide_infos(e, c)
    for k, v in e.items():
        if k in ("grid_options", "visibility") or k.startswith("_") or k.startswith("yadash"): c[k] = copy.deepcopy(v)
    return c


CONVERT = {"custom:mushroom-template-card": from_template, "custom:mushroom-person-card": from_person, "custom:mushroom-entity-card": from_entity}


def _card(c, geo):
    if c["type"] == "custom:mushroom-person-card": return from_person(c, geo)
    return CONVERT[c["type"]](c)


def convert(node, geo=None):
    """The last step of the build: every Mushroom template, person and entity card in the tree becomes its Bubble button (in place)."""
    if isinstance(node, list):
        for i, x in enumerate(node):
            if isinstance(x, dict) and x.get("type") in CONVERT: node[i] = dict(_card(x, geo), yadash_type=x["type"])
            convert(node[i], geo)
    elif isinstance(node, dict):
        for k, v in list(node.items()):
            if isinstance(v, dict) and v.get("type") in CONVERT: node[k] = dict(_card(v, geo), yadash_type=v["type"])
            if isinstance(node[k], (list, dict)): convert(node[k], geo)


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
        if chip.get("content_info") == "name" and chip.get("name"): s["name"] = chip["name"]   # the name without the room
        if chip.get("content_info") == "none": s.update(show_state=False); s.pop("state_content", None)   # Mushroom: no text, only the icon
        if chip.get("icon"): s["icon"] = chip["icon"]   # the chip's own icon (else the entity's)
    else: return None
    if chip.get("hold_action"): s["hold_action"] = copy.deepcopy(chip["hold_action"])
    if vis: s["visibility"] = vis
    return s, chip.get("icon_color")


WRAP_CSS = (   # a chips row that wraps in the browser: the row is part of the card's height (Bubble puts it absolute, over a fixed height), so the card grows with each new line
    ".bubble-sub-button-bottom-container { position: relative !important; inset: auto !important; padding: 10px 0 !important; margin-bottom: 0 !important; box-sizing: border-box; }\n"
    ".bubble-sub-button-group { flex-wrap: wrap !important; row-gap: 8px; }\n"
    ".bubble-sub-button { flex-shrink: 0 !important; max-width: 100%; }\n"
    ".bubble-sub-buttons-container, .card-content, ha-card { height: auto !important; min-height: 0 !important; }\n")


def chips_row(chips, rows=None, align="end", sizes=None, wrap=False) -> dict:
    """A row of chips as a Bubble sub-buttons card. Bubble does not wrap: YADASH splits more than 4 chips in two rows of near-equal size,
    and the card asks for that many grid rows (else the second row overlaps the card above).
    wrap: one row that wraps where the screen ends (as many lines as the width needs); the card has no fixed rows and takes its own height."""
    subs = [x for x in (chip_sub(c) for c in chips) if x]
    group = [s for s, _c in subs]
    css = "".join(".bubble-sub-button-%d .bubble-sub-button-icon { color: %s !important; }\n" % (i + 1, color_expr(c)) for i, (_s, c) in enumerate(subs) if c and "{" not in str(c))
    if wrap:
        c = {"type": BUBBLE, "card_type": "sub-buttons", "hide_main_background": True,
             "sub_button": {"bottom_layout": "rows", "bottom": [{"group": group, "justify_content": align}]}, "grid_options": {}, "styles": WRAP_CSS + css}
        return c
    if sizes:   # rows of these sizes (e.g. the white presets on one row, the colour dots on the next)
        parts, i = [], 0
        for n_ in sizes:
            if n_ > 0: parts.append(group[i:i + n_])
            i += n_
    else:
        n = rows or (2 if len(group) > 4 else 1); h = (len(group) + n - 1) // n if group else 0
        parts = [group[i:i + h] for i in range(0, len(group), h)] if h else []
    c = {"type": BUBBLE, "card_type": "sub-buttons", "hide_main_background": True,
         "sub_button": {"bottom_layout": "rows", "bottom": [{"group": p, "justify_content": align} for p in parts]}, "grid_options": {"rows": max(1, len(parts))}}
    if css: c["styles"] = css
    return c
