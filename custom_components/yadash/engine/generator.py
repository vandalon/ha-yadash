"""Dashboard generator: snapshot + resolved options (see options.resolve) -> Lovelace config + the helper entities it needs.

Ported from scripts/gen_dash.py (the hand-made "Home A" generator). Everything that was hardcoded there is an option here;
house-specific values only come in through the options. Pure Python: unit tested offline (tests/test_yadash.py).
"""
from __future__ import annotations

import copy
import re
import json
from typing import Any

from .climate_action import action_sensor_id, needs_estimate
from .backgrounds import current, view_background
from .assets import (APPLIANCE_CSS, mdi_path, APP_BG, ATV_BG, ATV_BG_LIGHT, ATV_PATH, CHEV, MDI_PATH, MEDIA_KIND, NOGAP,
                     PERSON_MAP_LAND, PERSON_PIC_LAND, PET_TPL, POPUP_PERSON_LAND,
                     TV_BG, TV_BG_LIGHT, styles_pass, ASSIST_CHIP_CSS, VACUUM_POPUP_CSS)
from .alert_ignore import ignored as alert_ignored
from .appliances import detect as detect_appliances, look as appliance_look
from .discovery import light_group_members, AREA_HINT, area_warning, area_entities_cached, candidates, clear_build_memos, default_hidden, ma_twin, registry_map_cached, room_entities, sonos_link
from .top_power import top_power
from . import bubble as BB


CHIPS = "custom:yadash-chips-card"   # our own chips card (frontend/yadash-chips.js): Mushroom's chips with yadash- names
def own_chips(card):
    """A Mushroom chips row on our own chips card: the type, and the inner names in its CSS (styles and card_mod, keys too).
    yadash_type keeps the old type, so stored sizes, order and hide keys still find the card."""
    import re
    ren = lambda t: re.sub(r"mushroom-chip(?!s)", "yadash-chip", t.replace("mushroom-template-chip", "yadash-template-chip"))
    def walk(v):
        if isinstance(v, str): return ren(v)
        if isinstance(v, dict): return {ren(k): walk(x) for k, x in v.items()}
        if isinstance(v, list): return [walk(x) for x in v]
        return v
    out = {k: (walk(v) if k in ("styles", "card_mod") else v) for k, v in card.items()}
    out["type"] = CHIPS; out.setdefault("yadash_type", "custom:mushroom-chips-card")
    return out


def own_chips_pass(node):
    """Every Mushroom chips row left (the music card chips) on our own chips card, in place: the last step of generate()."""
    if isinstance(node, list):
        for i, x in enumerate(node):
            if isinstance(x, dict) and x.get("type") == "custom:mushroom-chips-card": node[i] = x = own_chips(x)
            own_chips_pass(x)
    elif isinstance(node, dict):
        for k, x in list(node.items()):
            if isinstance(x, dict) and x.get("type") == "custom:mushroom-chips-card": node[k] = x = own_chips(x)
            own_chips_pass(x)
from .climate import resolve as climate_resolve, default_card as climate_default_card, mhi_prefix
from .ev import SEM_TAB, car_climates, car_setups, cars_of, charge_setups, charger_evidence, detect_chargers, home_car_climates, sem_installed, sem_view, setup_for
from .room_icons import guess as room_icon_guess
from .options import BEHAVIOUR, COLOR_TYPES, GENERAL as GENERAL_DEFAULTS, INPUT_ICONS, MAX_COLOR_DOTS, is_white_preset, group_keys, input_source, popup_definition_hash, room_carousel, tts_available, tts_players_of
from .textwidth import text_px
from .timing import Laps


SHORT_FEATURES = ("climate-hvac-modes",)   # mode buttons: only on a tile that spans the whole row


IDLE_ARTS = ("soundbar", "amp", "one", "era100", "era300", "five", "move", "roam", "homepod", "homepodmini", "echodot", "echo", "echoshow", "echostudio",
             "nestmini", "nestaudio", "nesthub", "symshelf", "symlamp", "symframe", "receiver", "streamer", "appletv", "sony", "generic")


def speaker_art(maker: str, mdl: str) -> str | None:
    """The idle drawing for a device (manufacturer and model, both lower case), or None."""
    def has(rx): return re.search(rx, mdl) is not None
    if "symfonisk" in mdl: return "symlamp" if "lamp" in mdl else "symframe" if has("frame|picture") else "symshelf"
    if has(r"sound ?bar") or has(r"\b(arc|beam|ray|playbar|playbase)\b") or (maker.startswith("sony") and has(r"^ht-")) or (maker.startswith("samsung") and has(r"^hw-")): return "soundbar"
    if has(r"\bamp\b"): return "amp"
    if "homepod" in mdl: return "homepodmini" if "mini" in mdl else "homepod"
    if maker.startswith("apple") and has(r"apple ?tv|appletv|\b4k\b|gen ?4k|^tv ?hd$|^hd$"): return "appletv"   # HA apple_tv models: "Apple TV 4K (gen 3)", "4K (gen 2)", "Gen4K", "AppleTV6,2", "Apple TV HD"
    if (maker.startswith(("denon", "marantz")) and has(r"\b(avr|avc|sr|nr|cinema)")) or (maker.startswith("yamaha") and has(r"^(rx|tsr)")) or (maker.startswith("onkyo") and has(r"^tx")) or (maker.startswith("sony") and has(r"^str")): return "receiver"
    if maker.startswith("sony") and has(r"^srs"): return "sony"
    if "wiim" in mdl or "wiim" in maker or (maker.startswith("sonos") and has(r"\b(port|connect)\b")): return "streamer"
    if maker.startswith("sonos"):
        for rx, name in ((r"era ?100", "era100"), (r"era ?300", "era300"), (r"\b(five|play:5)", "five"), (r"\bmove\b", "move"), (r"\broam\b", "roam"), (r"\b(one( sl)?|play:1)\b", "one")):
            if has(rx): return name
    if maker.startswith("amazon") and "echo" in mdl:
        return "echodot" if "dot" in mdl else "echoshow" if "show" in mdl else "echostudio" if "studio" in mdl else "echo"
    if maker.startswith("google"):
        for rx, name in ((r"(nest|home) mini", "nestmini"), (r"hub", "nesthub"), (r"nest audio|^google home$", "nestaudio")):
            if has(rx): return name
    return None


def entity_names_pass(node, own) -> None:
    """Card setting "Name without the device name": a tile or a Bubble entry that has no name of its own gets the entity's own name, in place.
    own(entity) gives that name, or None when it is the same as the Home Assistant name."""
    if isinstance(node, list):
        for x in node: entity_names_pass(x, own)
    elif isinstance(node, dict):
        e = node.get("entity")
        if isinstance(e, str) and "name" not in node and (node.get("type") in ("tile", BB.BUBBLE) or node.get("show_name") is True):
            n = own(e)
            if n: node["name"] = n
        for v in node.values(): entity_names_pass(v, own)


def strip_short_tile_features(node, inherit=None) -> None:
    """A tile narrower than the full row has no feature controls (a short tile squeezes them into its corner). Done in the generated config itself, so it does not depend on the
    CSS guard (:host(:not([data-full-row]))) that needs card_mod / card_styles on the page. A tile resized to the full row (12 columns) keeps them.
    (Bubble climate cards, sliders and vacuums: decided on the page by their real width, frontend/yadash-b-narrow.js and bubble.NARROW_CSS.)
    A card inside a vertical stack is as wide as the stack, whatever its own grid_options say: inherit is the stack's columns (the fold wrapper
    of a Home tile gets the width you set in edit mode, the tile inside keeps the generated 6)."""
    if isinstance(node, list):
        for x in node: strip_short_tile_features(x, inherit)
        return
    if not isinstance(node, dict): return
    own = (node.get("grid_options") or {}).get("columns")
    cols = inherit if isinstance(inherit, int) else own
    if node.get("type") == "tile" and isinstance(cols, int) and cols < 12 and node.get("features"):
        keep = [] if node.get("yadash_short") else [f for f in node["features"] if not (isinstance(f, dict) and f.get("type") in SHORT_FEATURES)]   # yadash_short: every control only on the full row (the AC tile)
        if keep: node["features"] = keep
        else: node.pop("features", None); node.pop("features_position", None)
    for k, v in node.items():
        if node.get("type") == "vertical-stack" and k == "cards": strip_short_tile_features(v, cols if isinstance(cols, int) else None)
        else: strip_short_tile_features(v)


def vac_mode_kind(o):   # an option of a vacuum's cleaning mode select: "vac", "both", "mop" or None (frontend/yadash-vacuum-feature.js has the same words)
    t = str(o).lower(); m = bool(re.search(r"mop|wet|water|scrub", t)); v = bool(re.search(r"vac|sweep|suction|dust", t))
    return "both" if (m and v) or "both" in t else "mop" if m else "vac" if v else None


def jstr(s) -> str:
    """A text as a Jinja string literal (quotes, backslashes and braces in it are safe)."""
    return json.dumps(str(s), ensure_ascii=False)

APP_KEYS = ("app_display", "app_art", "app_w", "app_pad", "app_text", "app_anim", "app_need")
DOOR_GREY = "#8e939b"   # open-door icon colour: neutral grey that reads on light and dark tiles
CAT_COLOURS = ("#4d9fff", "#35c7e8", "#5fd068")   # Home, Climate, Outside headers
FLOORC = ["#a78bfa", "#fb923c", "#facc15", "#f472b6", "#2dd4bf"]
NOT_ON = ["off", "standby", "unavailable", "unknown"]
TV_PATH = "M21,17H3V5H21M21,3H3A2,2 0 0,0 1,5V17A2,2 0 0,0 3,19H8V21H16V19H21A2,2 0 0,0 23,17V5A2,2 0 0,0 21,3Z"
CHIP_POS_CSS = (";width:auto;z-index:3;display:block} ha-card{background:transparent !important;border:none !important;box-shadow:none !important;"
                "--chip-background:rgba(var(--rgb-card-background-color, 28, 28, 28), .72)}")


WEATHER_ALERT_PLATFORMS = ("meteoalarm", "knmi", "dwd_weather_warnings", "nws_alerts", "weatheralerts", "meteoalert", "met_alerts")   # integrations with weather warnings
WEATHER_ALERT_WORDS = re.compile(r"warn|waarschuw|alert|alarm|vigilan", re.I)


def weather_alerts(snap) -> list:
    """The weather warning entities of this setup: a binary sensor (on = a warning) or a sensor (a number above 0 = warnings) of a weather warning integration.
    Meteoalarm has only that sensor; the others also have other sensors, so their name must say warning / alert."""
    st = snap.get("states") or {}; out = []
    for e in snap.get("entities") or []:
        x, p = e.get("entity_id") or "", e.get("platform")
        if p not in WEATHER_ALERT_PLATFORMS or x.split(".")[0] not in ("binary_sensor", "sensor") or e.get("hidden_by") or e.get("disabled_by") or x not in st: continue
        if p == "meteoalarm" or WEATHER_ALERT_WORDS.search(x + " " + str(e.get("original_name") or "")): out.append(x)
    return sorted(out)


PRICE_ACTIONS = {"energyzero": ("get_gas_prices", {"incl_vat": True})}   # integration -> its action that returns gas market prices for a date range (tomorrow's gas price)
DOT_DECIMAL_LANGS = {"en", "ja", "zh", "ko", "he", "th", "hi", "ga", "mt", "cy", "ms", "fil", "ta", "te", "bn", "ur", "my", "km", "lo", "sw"}   # languages that write 6.70 (the others: 6,70)
CURRENCY = {"EUR": "€", "USD": "$", "GBP": "£", "JPY": "¥", "CNY": "¥", "INR": "₹", "KRW": "₩", "RUB": "₽", "TRY": "₺", "PLN": "zł", "BRL": "R$", "AUD": "A$", "CAD": "C$", "NZD": "NZ$", "ZAR": "R", "ILS": "₪", "UAH": "₴"}


def lst(x): return "[" + ",".join("'" + str(i).replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n").replace("\r", "\\r") + "'" for i in x) + "]"


# An air conditioner tile: its mode buttons only when the tile spans the full row. card-styles.js sets [data-full-row] on the card while it is >= 90% of its row's width
# (live, so grid_options edits in the editor and any device width are followed); otherwise the buttons are hidden.
NO_WATER_CSS = (".circle-container.water { visibility: hidden !important; }\n"   # energy-distribution without water: the slot stays (HA's own spacer has the same width)
                ".row:has(> .circle-container.water:not(.bottom)):not(:has(> .circle-container.solar)) { display: none !important; }\n"   # water was the only top circle: no empty top row
                ".row:has(> .circle-container.water.bottom):not(:has(> .circle-container.battery)) { display: none !important; }\n"   # water was the only bottom circle (with gas): no empty bottom row
                ".card-content:not(:has(.circle-container.battery)) .lines.high { bottom: 0 !important; height: 146px !important; }\n")   # HA raises the lines for gas + water; with that bottom row hidden they go back down
AC_CONTROLS_CSS = ":host(:not([data-full-row])) hui-card-features { display: none; }\n"
FAILED_INT_SENSOR = "sensor.yadash_failed_integrations"   # integrations that failed to start or keep retrying (sensor.py FailedIntegrationsSensor), attribute items
OFFLINE_SENSOR = "sensor.yadash_offline_devices"   # the built-in offline scan (sensor.py OfflineDevicesSensor), attribute devices
OFFLINE_RATE = 30   # s: the offline-devices part of the errors alert sensor renders at most this often
FOLD_CSS = ":host { display: var(--yadash-fold-%s, block) !important; }\n"   # (the browser also hides the card's grid cell, yadash-fold.js)
# a group heading that collapses: a chevron at the end of its line (up = open, down = collapsed), and while collapsed the number of cards in it
FOLD_CHEV = ("ha-card::before { content: '' !important; display: block !important; order: 3; flex: none; position: static !important; inset: auto !important; width: 22px; height: 22px; margin: 0 2px 0 0;"
             " opacity: .6; background: center / 22px no-repeat url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23999' d='M7.41,15.41L12,10.83L16.59,15.41L18,14L12,8L6,14L7.41,15.41Z'/%3E%3C/svg%3E\") !important;"
             " border: none !important; transition: transform .2s; transform: rotate(var(--yadash-rot-KEY, 0deg)); }\n")
FOLD_COUNT = ("span::after { content: 'NUM'; display: var(--yadash-on-KEY, none); align-items: center; margin-left: 8px; padding: 0 8px; height: 18px; border-radius: 9px;"
              " font-size: 12px; font-weight: 500; background: rgba(var(--rgb-primary-text-color, 255,255,255), .12); vertical-align: middle; }\n")   # a collapsed group: yadash-fold.js sets the variable to none on the document

def fold_head(key, ic, color, text, n=None, group=None):
    """A group heading like the floors on the home page: icon chip, name, a line, the fold arrow; a tap folds the group (key), n = the count shown while folded."""
    return own_chips({"type": "custom:mushroom-chips-card", "alignment": "start", "chips": [{"type": "template", "icon": ic, "icon_color": color, "content": text, "tap_action": {"action": "fire-dom-event", "yadash_fold": key, **({"yadash_group": group} if group else {})}}], "grid_options": {"columns": 12}, "card_mod": {"style": {".": ":host { display: block; margin-top: 12px; --mush-chip-height: 26px; --mush-chip-font-size: 15px; --mush-chip-font-weight: 600; --mush-chip-padding: 0 0 0 2px; --chip-padding: 0 0 0 2px; --mush-chip-icon-size: 16px; --mush-icon-size: 16px; }\nmushroom-template-chip { flex: 1; }\n", "mushroom-template-chip$": {**({".": FOLD_COUNT.replace("KEY", key).replace("NUM", str(n))} if n else {}), "mushroom-chip$": "ha-card { background: none !important; border: none !important; box-shadow: none !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; display: flex !important; align-items: center !important; justify-content: flex-start !important; }\nha-card::before { display: none !important; }\n" + FOLD_CHEV.replace("KEY", key) + "ha-card::after { content: \"\"; flex: 1 1 auto; min-width: 0; height: 1px; margin: 0 4px 0 10px; background: linear-gradient(90deg, rgba(var(--rgb-primary-text-color), .22), transparent); }\n"}}}})





def slug(rid): return "room-" + rid.replace("_", "-")


def uid(c):
    """Stable id of a Home column card for the stored order (home.order / home.top_order): type|first entity found inside (a conditional is looked through)."""
    if (c or {}).get("_uid"): return c["_uid"]
    c = (c or {}).get("card", c) if (c or {}).get("type") == "conditional" else (c or {})
    def first(x):
        if isinstance(x, dict):
            e = x.get("yadash_appliance") or x.get("entity")
            if isinstance(e, str) and e: return e
            for k in ("entities", "cards", "card"):
                v = x.get(k)
                for y in (v if isinstance(v, list) else [v] if v else []):
                    r = first(y) if isinstance(y, dict) else (y if isinstance(y, str) and "." in y else "")
                    if r: return r
        return ""
    return "%s|%s" % (c.get("type", ""), first(c))


def _editor_card_id(card):
    layout = card.get("view_layout") if isinstance(card, dict) else None
    return layout.get("yadash_id") if isinstance(layout, dict) else None


def _desc(x, u, out):
    """Every card inside a Home column unit -> the unit's id (the edit mode finds the unit of any card it is shown on)."""
    if isinstance(x, dict):
        if x.get("type"): out.setdefault(uid(x), u)
        for v in x.values(): _desc(v, u, out)
    elif isinstance(x, list):
        for y in x: _desc(y, u, out)


def _ordered(items, order):
    """items = [(id, thing)] in the default order; order = stored ids: those first in that order, the others after them in the default order (nothing stored: unchanged)."""
    if not order: return items
    rank = {u: i for i, u in enumerate(order)}
    return [t for _, t in sorted(enumerate(items), key=lambda p: rank.get(p[1][0], 1000 + p[0]))]


def _merge(units, groups, order):
    """The combined Home sequence (home.order holds a "group:" id): the stored ids in that order; a unit or group that is not stored
    goes right after the one before it in its own default list (none: before the first of its kind; none of its kind: units first, groups last)."""
    m = dict(units + groups); out = [u for u in dict.fromkeys(order) if u in m]
    for lst in (units, groups):
        ids = [u for u, _ in lst]
        for k, u in enumerate(ids):
            if u in out: continue
            prev = [v for v in ids[:k] if v in out]
            if prev:
                at = out.index(prev[-1]) + 1
                if lst is units: at = min(at, next((i for i, v in enumerate(out) if v.startswith("group:")), at))   # a unit that is not stored never ends up after the room groups (that would empty the rooms column)
                out.insert(at, u); continue
            nxt = [i for i, v in enumerate(out) if v in ids]
            out.insert(nxt[0] if nxt else (0 if lst is units else len(out)), u)
    return [(u, m[u]) for u in out]


def _unique(ids):
    seen, out = {}, []
    for u in ids:
        n = seen.get(u, 0); seen[u] = n + 1; out.append(u if n == 0 else "%s#%d" % (u, n + 1))
    return out


def pkey(c):
    """A generated card in a Home pop-up, as the edit mode names it: type|entity (of the card inside a conditional)."""
    c = (c or {}).get("card", c) if (c or {}).get("type") == "conditional" else (c or {})
    e = c.get("entity")
    if not isinstance(e, str):
        es = c.get("entities")
        e = (es[0].get("entity") if isinstance(es[0], dict) else es[0]) if isinstance(es, list) and es else ""
    return "%s|%s" % (c.get("yadash_type") or c.get("type", ""), e if isinstance(e, str) else "")   # yadash_type: the type a Bubble card replaced (saved sizes keep their key)


def generate(snap: dict[str, Any], P: dict[str, Any]) -> dict[str, Any]:
    """Returns {"config": lovelace config, "room_sensors": {area: {"state": tpl, attr: tpl}}, "alerts": {...} | None,
    "folds": [(key, name)], "warnings": [str]}."""
    _T = Laps("dashboard parts")   # debug timing, off unless debug logging is on
    clear_build_memos(snap)
    st = snap["states"]
    areas = {a["area_id"]: a for a in snap.get("areas", [])}
    ROOM_LISTS: dict[str, dict] = {}   # per room: the lists that mix kinds and move as one in edit mode (light sliders, doors and windows), in their shown order
    G = P["general"]; H = P["home"]; M = P["media"]; ADV = P["advanced"]
    car = H.get("car") or {}
    if car.get("battery") and not car.get("entity"):  # legacy personal tile
        H = {**H, "car": {**car, "entity": car["battery"]}}
    warnings: list[str] = []
    LOC = snap.get("locale") or {}
    CUR = G.get("currency") or CURRENCY.get(LOC.get("currency") or "", LOC.get("currency") or "")   # the HA currency unless set in the options
    COMMA = str(LOC.get("language") or "en").split("-")[0].lower() not in DOT_DECIMAL_LANGS   # the decimal mark of Home Assistant's language (a template is rendered on the server: no per-user format)
    def money(x): return (CUR + "\u00a0" if CUR else "") + "{{ '%.2f'|format(" + x + ")" + ("|replace('.', ',')" if COMMA else "") + " }}"   # an amount: the currency, always 2 decimals, the language's decimal mark
    R = P["rooms"]   # area_id -> resolved room options
    HID = set(M.get("hidden_players") or [])   # players hidden in their settings
    MP_ALL = {}   # area_id -> its media players with the hidden ones: a room with two or more players keeps its carousel (room_carousel filters the hidden ones)
    rooms = {rid: {**v, "media_player": [e for e in v["media_player"] if e not in HID]} for rid, v in ((rid, MP_ALL.setdefault(rid, room_entities(snap, rid, R[rid]))) for rid in R)}
    MP_ALL = {rid: v["media_player"] for rid, v in MP_ALL.items()}
    AREA_MP = {rid: [e for e in v if e.startswith("media_player.")] for rid, v in area_entities_cached(snap).items()}   # every media player of an area (also those not shown)
    # Alert exclusions: a room's alert_exclude entities (and their devices) never alert, on the tile or in the Home alerts. Not set = the room's
    # players (a TV, box or speaker that is unavailable is often just switched off); a player left out of a set list does alert (after 10 minutes).
    # The legacy switch alert_players (on) still makes every player of its room alert.
    EDEV = {e["entity_id"]: e.get("device_id") for e in snap.get("entities", [])}
    LOUD = {e for rid, v in AREA_MP.items() for e in v if (R.get(rid) or {}).get("alert_players") or ((R.get(rid) or {}).get("alert_exclude") is not None and e not in (R.get(rid) or {})["alert_exclude"])}
    LOUD_DEV = {EDEV.get(e) for e in LOUD} - {None}
    X_ENT = {rid: list((R.get(rid) or {}).get("alert_exclude") or []) for rid in R}
    X_DEV = {rid: sorted({EDEV.get(e) for e in v} - {None}) for rid, v in X_ENT.items()}
    LOUD_ALL = sorted(LOUD | {e for e in st if e.startswith("remote.") and EDEV.get(e) in LOUD_DEV})   # the players (and their devices' remotes) that may count as offline
    IGN_E, IGN_D = alert_ignored(snap, H.get("alerts") or {})   # ignored in the alerts (Ignore button, Never alert for, ignore patterns): nowhere an alert, also not on a room tile
    NO_ALERT = sorted({e for v in X_ENT.values() for e in v} | IGN_E)
    NO_ALERT_DEV = sorted({d for v in X_DEV.values() for d in v} | IGN_D)
    floors = [(f["name"], f["icon"], [a for a in f["areas"] if a in R and R[a]["include"]]) for f in P["floors"] if not f.get("hidden")]   # a hidden group is left out
    floors = [f for f in floors if f[2]]   # a floor with every room hidden (or Other without rooms) is left out
    PU = {p: (v.get("attributes") or {}).get("user_id") for p, v in st.items() if p.startswith("person.")}   # person -> its Home Assistant user
    SEE_ALL = set(snap.get("admins") or []) | set(G.get("see_all_users") or [])   # Belongs to: these users see every room and group
    def vis(users): return [{"condition": "user", "users": sorted(users)}]
    def audience(owners):
        return sorted(SEE_ALL | {PU[p] for p in owners if PU.get(p)}) if owners else None

    def restrict(card, users):
        if users is not None:
            card["visibility"] = (card.get("visibility") or []) + vis(users)
        return card

    ROOM_USERS = {rid: audience(r.get("owners")) for rid, r in R.items()}
    for f in P["floors"]:
        for rid in f["areas"]:
            if rid in R and not R[rid].get("owners"): ROOM_USERS[rid] = audience(f.get("owners"))
    SECTION_USERS = {k: audience(v) for k, v in (H.get("section_owners") or {}).items()}
    PERSON_USERS = {r["person"]: audience(r["owners"]) for r in H.get("person_owners") or [] if r.get("owners")}
    CAR_USERS = {b: audience(v) for b, v in ((H.get("ev") or {}).get("owners") or {}).items() if v}
    ENTITY_USERS = {e: audience(v) for r in R.values() for e, v in (r.get("card_owners") or {}).items() if v}
    AREA_USERS = {areas[rid]["name"]: u for rid, u in ROOM_USERS.items() if u is not None and rid in areas}
    ALERT_USERS = {k: v for k, v in {"areas": AREA_USERS, "entities": ENTITY_USERS | CAR_USERS,
                   "devices": {EDEV[b]: u for b, u in CAR_USERS.items() if EDEV.get(b)}}.items() if v}

    def subsets(items, access):
        """One summary per distinct visible set. Unknown users see the shared items."""
        users = sorted({u for item in items for u in access.get(item, [])})
        groups = {}
        for user in [None, *users]:
            keys = tuple(k for k in items if k not in access or user in access[k])
            groups.setdefault(keys, []).append(user)
        for keys, members in groups.items():
            if not keys: continue
            if None in members:
                others = set(users) - set(members)
                cond = [{"condition": "not", "conditions": vis(others)}] if others else []
            else: cond = vis(members)
            yield keys, cond

    # Expand only affected summary tiles after computing their stable edit/order ids.
    summaries = {}
    def summary(tile, variants):
        summaries[id(tile)] = variants

    ONLY_REST = len(floors) == 1 and any(f["name"] == floors[0][0] and f.get("rest") for f in P["floors"])   # no floors or own groups (a one-floor house): the catch-all group is shown as Rooms
    DEV_AREA = G["location_entity"] if G["device_location"] else None
    NO_AREA = ["none", "unavailable", "unknown"]
    players = {p["entity"]: p for p in M["players"]}   # media players with their options
    _devs = {d["id"]: d for d in snap.get("devices", [])}
    def _dev(e): return _devs.get(registry_map_cached(snap).get(e, {}).get("device_id")) or {}
    for _e, _p in players.items():   # the input button is automatic: a physical input in the player's (or its linked speaker's) source list; its icon is automatic or one of a short list
        _p.pop("input", None)
        if _p.get("type") not in ("music", "homepod"): continue
        _src = input_source(snap, [_e, _p.get("fav_sonos_entity")])
        if _src: _p["input"] = {"source": _src, "icon": next((i for k, _l, i in INPUT_ICONS if k == _p.get("input_icon")), None) or ("mdi:hdmi-port" if re.match(r"^(tv|hdmi)", str(_src), re.I) else "mdi:album" if re.match(r"^phono", str(_src), re.I) else "mdi:import")}
    TTS_SET = H.get("tts") or {}
    MA_ENTRY = M.get("music_assistant_entry") or ((snap.get("ma_entries") or [None])[0] if len(snap.get("ma_entries") or []) == 1 else None)   # one Music Assistant entry = that one

    def opt(d, k, default=None):
        v = d.get(k)
        return default if v in (None, "", []) else v

    def rname(rid): return R[rid]["name"] or areas.get(rid, {}).get("name", rid)
    def icon(rid): return R[rid]["icon"] or areas.get(rid, {}).get("icon") or room_icon_guess(rname(rid)) or "mdi:door"   # YADASH icon, then HA area icon, then a guess from the room name
    def own_name(e, n):   # the entity's own name: Home Assistant puts the device name before it ("Hall sensor Occupancy" -> "Occupancy"); the main entity of a device has only the device name and keeps it
        d = (_devs.get(EDEV.get(e)) or {}).get("name")
        return (n[len(d) + 1:].strip() or n) if d and n.startswith(d + " ") else n
    OWN_NAMES = {e for r in R.values() for e in ((r or {}).get("own_names") or [])}   # the entities with "Name without the device name" on (a switch per card in a room pop-up); it counts wherever YADASH shows the entity
    def fname(e):   # the name you gave the entity ("Slot") first, not device + entity ("Voordeur Slot Slot"); with "Name without the device name" on, the device name goes for that entity too
        n = (registry_map_cached(snap).get(e) or {}).get("name")
        if n: return n
        n = st.get(e, {}).get("attributes", {}).get("friendly_name") or e
        return own_name(e, n) if e in OWN_NAMES else n
    def vac_mode_entity(v):   # a vacuum's cleaning mode select on its device, when its options name at least two of the three modes
        dv = EDEV.get(v)
        return next((e for e, d in EDEV.items() if dv and d == dv and e.startswith("select.") and e in st
                     and len({vac_mode_kind(o) for o in st[e].get("attributes", {}).get("options") or []} - {None}) >= 2), None)

    def leafs(g):
        return light_group_members(g, lambda e: st.get(e, {}).get("attributes", {}).get("entity_id"))

    def master_of(rid, auto=False):   # auto: the group picked when nothing is stored (what Reset to automatic gives)
        r = rooms[rid]; Gs = r["light_group"]
        if R[rid].get("light_group") == "" and not auto: return None   # cleared on purpose: no main light group
        if R[rid].get("light_group") and R[rid]["light_group"] in st: return R[rid]["light_group"]
        return max(Gs, key=lambda g: len(leafs(g))) if Gs else None

    def lights(r, rid=None):   # visible lights; plus light groups whose members are all hidden, except the room master group
        L = list(r["light"])
        if not L: return r["light_group"]
        Gs = r["light_group"]
        if Gs:
            master = master_of(rid) if rid else max(Gs, key=lambda g: len(leafs(g)))
            L += [g for g in Gs if g != master and not any(m in L for m in leafs(g))]
        return L

    _hp_idx: dict[str, list] = {}
    def _hidden_power_by_area():   # once per generation: hidden power sensors with a device, per area (own, else the device's)
        if not _hp_idx:
            _hp_idx[""] = []
            for x in snap.get("entities", []):
                e, d = x["entity_id"], x.get("device_id")
                if not (d and x.get("hidden_by") and not x.get("disabled_by") and not x.get("entity_category") and e.startswith("sensor.")): continue
                if st.get(e, {}).get("attributes", {}).get("device_class") != "power": continue
                _hp_idx.setdefault(x.get("area_id") or _devs.get(d, {}).get("area_id") or "", []).append((e, d))
        return _hp_idx

    def hidden_power(rid, shown):
        """Power sensors hidden in Home Assistant that still count in the room total: the plug's own use, and the load of a device that shows
        no load sensor. Hidden in the room settings too: every power sensor counts. The sensor needs a device (groups without one would count twice)."""
        reg = registry_map_cached(snap)
        metered = {reg.get(e, {}).get("device_id") for e in shown if not e.endswith("_device_power")}
        own: list[str] = []; load: dict[str, list[str]] = {}
        for e, d in _hidden_power_by_area().get(rid or "", []) if rid else []:
            if e.endswith("_device_power"): own.append(e)
            elif d not in metered: load.setdefault(d, []).append(e)
        for es in load.values():   # Z-Wave gives the same reading twice
            own += [e for e in es if not e.endswith("_electric_consumption_w")] or es
        return sorted(e for e in own if e not in shown)

    def room_power(rid, shown):
        """The power sensors of a room's total and tile watts: every one, hidden or not (in the room settings, by default, or in Home Assistant)."""
        pw = list(shown) + ([e for e in candidates(snap, rid) if e not in shown and e in st and st[e]["attributes"].get("device_class") == "power" and not default_hidden(snap, e)] if rid else [])
        return pw + hidden_power(rid, pw)

    def has(rid):
        r = rooms[rid]
        return R[rid].get("always") or R[rid].get("extra_cards") or any(r[k] for k in ("light", "light_group", "motion", "cover", "media_player", "climate", "camera", "lock", "fan", "vacuum"))   # something to show: entities or cards of your own (a stored `always` is honoured)

    def doors(rid): return R[rid]["tile_doors"] if R[rid].get("tile_doors") is not None else rooms[rid]["door"]   # tile options, else found in the room
    def windows(rid): return R[rid]["tile_windows"] if R[rid].get("tile_windows") is not None else rooms[rid]["window"]
    detected_cache: dict = {}
    def appliances(rid):   # entries picked in the options only have an entity: colour + icon from its name
        out = []
        stored = R[rid].get("appliances")
        if stored is None and G.get("detect_appliances"):   # detection only where nothing is stored (an empty list is a choice)
            if rid not in detected_cache: detected_cache[rid] = detect_appliances(snap, rid)
            stored = detected_cache[rid]
        for a in stored or []:
            if a.get("hidden"): continue   # hidden in the room dialog's Appliances chips (the entry stays stored so its chip can be shown again)
            out.append(appliance_look(snap, a))   # the type decides icon, color and power threshold; an icon or color set in the settings wins
        return out
    def name_icons(rid): return bool(appliances(rid)) or bool(doors(rid)) or bool(windows(rid))
    def run_cond(a):   # when an appliance counts as running: its sensor is on / in a running state / above its power threshold
        e = a["entity"]; m = a.get("mode", "on")
        if m == "states": return "states('%s') | lower in %s" % (e, lst(a.get("on_states") or []))
        if m == "power":
            unit = str(st.get(e, {}).get("attributes", {}).get("unit_of_measurement") or "")
            scale = {"mW": 0.001, "kW": 1000, "MW": 1_000_000, "GW": 1_000_000_000}.get(unit, 1)
            return "states('%s') | float(0) * %s > %s" % (e, scale, a.get("threshold", 5))
        return "is_state('%s','on')" % e
    def running_list(AP):   # template: the running appliance entities (the plain on/off form is kept as it was)
        if all(a.get("mode", "on") == "on" for a in AP): return lst([a["entity"] for a in AP]) + " | select('is_state','on') | list"
        return "(" + " + ".join("(['%s'] if %s else [])" % (a["entity"], run_cond(a)) for a in AP) + ")"

    # ---------- room tiles + room sensors ----------
    def minutes_left(a):   # template: m = the minutes left of one appliance (its remaining time first, else its finish time)
        b = "{% set m = 0 %}"
        if a.get("remaining"):
            r = a["remaining"]
            b += ("{% set v = states('" + r + "') | float(0) %}{% set u = state_attr('" + r + "','unit_of_measurement') %}"
                  "{% set m = (v / 60 if u == 's' else v * 60 if u in ['h','hr'] else v * 1440 if u == 'd' else v) | round(0,'ceil') | int %}")
        if a.get("finish"):
            b += ("{% if m <= 0 %}{% set ft = states('" + a["finish"] + "') | as_datetime(None) %}{% if ft %}"
                  "{% set m = ((ft - now()).total_seconds() / 60) | round(0,'ceil') | int %}{% endif %}{% endif %}")
        return b

    def appliance_tile(rid, a):   # one compact row in the room pop-up: icon, name, running state / progress / time left; tap = more-info
        e = a["entity"]; nm = a.get("name") or strip_room(rid, fname(e)) or e
        custom = (R[rid].get("appliance_cards") or {}).get(e)
        if a.get("card") == "custom" and custom:
            return dict(copy.deepcopy(custom), yadash_appliance=e)
        if a.get("card") == "tile": return {"type": "tile", "entity": e, "name": nm, "icon": a["icon"], "tap_action": {"action": "more-info"}, "hold_action": {"action": "more-info"}}
        sec = ("{% if " + run_cond(a) + " %}" + minutes_left(a) + "{% set t = [" + jstr(G["text_running"]) + "] %}"
               + ("{% set p = states('" + a["progress"] + "') | float(-1) %}{% if p >= 0 %}{% set t = t + [p | round(0) | int ~ '%'] %}{% endif %}" if a.get("progress") else "")
               + "{% if m > 0 %}{% set t = t + [(m // 60) ~ 'h' ~ '%02d' | format(m % 60) if m >= 60 else m ~ 'm'] %}{% endif %}{{ t | join(' · ') }}"
               "{% else %}{{ " + jstr(G["text_appliance_off"]) + " }}{% endif %}")
        return {"type": "custom:mushroom-template-card", "entity": e, "primary": nm, "secondary": sec, "icon": a["icon"],
                "icon_color": "{{ '" + a["color"] + "' if " + run_cond(a) + " else 'disabled' }}", "layout": "horizontal", "fill_container": True,
                "tap_action": {"action": "more-info"}, "hold_action": {"action": "more-info"}}

    power_idx: dict = {}
    def switch_power(e):   # a switch's power draw: (value template, unit template) from its own attribute, else a power sensor on the same device; None = no power info
        for k in ("current_power_w", "power"):
            v = st[e]["attributes"].get(k)
            if isinstance(v, (int, float)) and not isinstance(v, bool): return "state_attr(entity,'%s')" % k, "'W'"
        if not power_idx:   # once: entity -> device, device -> its power sensors
            for x in snap.get("entities", []):
                power_idx.setdefault("dev", {})[x["entity_id"]] = x.get("device_id")
                if x.get("device_id") and x["entity_id"].startswith("sensor.") and x["entity_id"] in st and st[x["entity_id"]]["attributes"].get("device_class") == "power":
                    power_idx.setdefault("ps", {}).setdefault(x["device_id"], []).append(x["entity_id"])
            power_idx.setdefault("dev", {})
        dev = power_idx["dev"].get(e)
        ps = sorted(power_idx.get("ps", {}).get(dev, []), key=lambda p: (p.endswith("_device_power"), p)) if dev else []   # the load, not the plug's own use
        return ("states('%s')" % ps[0], "state_attr('%s','unit_of_measurement')" % ps[0], ps[0]) if ps else None   # [2]: the sensor itself (for its graph)

    def entity_card(e, nm=None):   # the default card of one entity (a room's switch card; a card added "by entity"): a switch with power info shows the draw in its button (a tile cannot show another entity); the rest stay native tiles
        nm = nm or fname(e) or e; src = switch_power(e) if e.startswith(("switch.", "input_boolean.")) else None
        if not src: return {"type": "tile", "entity": e, "name": nm, "tap_action": {"action": "more-info"}, "icon_tap_action": {"action": "more-info"}, "hold_action": {"action": "toggle"}}
        card = BB.button(e, nm,   # the entity's icon, else a plug / switch by state; the state line with the watts
                         "{{ state_attr(entity,'icon') or ('mdi:power-plug' if state_attr(entity,'device_class') == 'outlet' and is_state(entity,'on') else 'mdi:power-plug-off' if state_attr(entity,'device_class') == 'outlet' else 'mdi:toggle-switch' if is_state(entity,'on') else 'mdi:toggle-switch-off') }}",
                         "{% set v = " + src[0] + " | float(none) %}{% set u = " + src[1] + " %}{% set w = (v * 1000 if u == 'kW' else v) if v is not none else none %}{{ state_translated(entity) }}"
                         "{% if w is not none %} · {{ (w/1000) | round(2) ~ ' kW' if w >= 1000 else (w | round(0) | int) ~ ' W' }}{% endif %}",
                         "{{ '%s' if is_state(entity,'on') else 'disabled' }}" % oncol("switch"), {"action": "more-info"}, {"action": "toggle"}, extra_css=BB.glow_bubble(BB.color_expr(oncol("switch")), glow_k()))   # glows while on (Settings > Colors)
        SGH_ = int(G.get("sensor_graph_hours", 12) or 0)
        if len(src) > 2 and SGH_ and e not in ((R.get(next((r_ for r_ in rooms if e in (rooms[r_].get("switch") or [])), None)) or {}).get("switch_graph_off") or []):   # a faint graph of its power sensor behind the button (Settings: per switch)
            return {"type": "custom:yadash-graph-bg", "entity": e, "graph": src[2], "hours": SGH_, "card": card}
        return card
    def oncol(t): return G.get("color_" + t) or GENERAL_DEFAULTS["color_" + t]   # Settings > Colors for a Bubble button
    def glow_k(): return round(float(G.get("glow_strength", 25) or 0) / 25, 2)   # Settings > Colors > Glow strength: 25 (default) = the theme's own (glass: 6% glow), 100 = 4 times
    def _cap(n): return n[:1].upper() + n[1:]   # "Hal lamp" without the room: "Lamp", not "lamp"
    def strip_room(rid, n): return _cap(n.removeprefix(rname(rid) + " ").strip()) if G.get("strip_area_names", True) else n
    def scene_name(rid, n):   # a scene or script in its room: the room name goes, at any place ("Slaapkamer Relax" and "Relax slaapkamer" -> "Relax"); None = keep the entity's own name
        if not G.get("strip_area_names", True) or not rname(rid): return None
        m = _cap(" ".join(re.sub(r"(?i)(?<!\w)" + re.escape(rname(rid)) + r"(?!\w)", " ", n).split()).strip(" -:"))
        return m if m and m != n else None

    def appliance_left_tpl(rid):
        AP = [a for a in appliances(rid) if a.get("finish") or a.get("remaining")]
        if any(a.get("remaining") or a.get("mode", "on") != "on" for a in AP):   # real timers of the appliance integration: remaining time first, else the finish time
            FMT = "(m // 60) ~ 'h' ~ '%02d' | format(m % 60) if m >= 60 else m ~ 'm'"
            blocks = []
            for a in AP:
                b = minutes_left(a)
                blocks.append("{% if " + run_cond(a) + " %}" + b + "{% if m > 0 %}{% set ns.t = ns.t + [" + FMT + "] %}{% endif %}{% endif %}")
            return "{% set ns = namespace(t=[]) %}" + "".join(blocks) + "{{ ns.t | join(' ') }}"
        F = "{" + ",".join("'" + a["entity"] + "':'" + a["finish"] + "'" for a in appliances(rid) if a.get("finish")) + "}"
        return ("{% set F = " + F + " %}{% set ns = namespace(t=[]) %}{% for e, f in F.items() if is_state(e,'on') %}{% set ft = states(f) | as_datetime(None) %}"
                "{% if ft %}{% set m = ((ft - now()).total_seconds() / 60) | round(0,'ceil') | int %}{% if m > 0 %}"
                "{% set ns.t = ns.t + [(m // 60) ~ 'h' ~ '%02d' | format(m % 60) if m >= 60 else m ~ 'm'] %}{% endif %}{% endif %}{% endfor %}{{ ns.t | join(' ') }}")

    def appliance_attrs(rid):
        AP = appliances(rid); DR = doors(rid); WI = windows(rid)
        g = DOOR_GREY.replace("#", "%23")
        D = "{" + ",".join(["'" + a["entity"] + "':\"%3Cpath fill='" + a["color"].replace("#", "%23") + "' d='" + mdi_path(a["icon"]) + "'/%3E\"" for a in AP]
                           + ["'door':\"%3Cpath fill='" + g + "' d='" + MDI_PATH["mdi:door-open"] + "'/%3E\"", "'window':\"%3Cpath transform='translate(1.714 1.286) scale(0.857)' fill='" + g + "' d='" + MDI_PATH["mdi:window-open-variant"] + "'/%3E\""]) + "}"
        left = any(a.get("finish") or a.get("remaining") for a in AP)
        Pt = ("{% set P = " + lst(rooms[rid]["media_player"] if R[rid].get("tile_players") is None else R[rid]["tile_players"]) + " %}{% set pk %}" + MEDIA_KIND + "{% endset %}{% set pk = pk | trim %}"   # the playing marker widens the name
              "{% set A = " + running_list(AP) + " %}"
              "{% set DO = " + lst(DR) + " | select('is_state','on') | list | count %}{% set WO = " + lst(WI) + " | select('is_state','on') | list | count %}{% set D = " + D + " %}"
              "{% set I = A + (['door'] if DO else []) + (['window'] if WO else []) %}{% set n = I | count %}"
              "{% set g = namespace(x=0, s='') %}{% for e in I %}{% set c = DO if e == 'door' else WO if e == 'window' else 0 %}"
              "{% set g.s = g.s ~ \"%3Cg transform='translate(\" ~ g.x ~ \" 0)'%3E\" ~ D.get(e,'') ~ (\"%3Ctext x='25' y='19' font-size='16' font-family='sans-serif' font-weight='600' fill='" + g + "'%3E\" ~ c ~ \"%3C/text%3E\" if c > 1 else '') ~ '%3C/g%3E' %}"
              "{% set g.x = g.x + 28 + (11 if c > 1 else 0) %}{% endfor %}{% set W = ((g.x - 4) * 3 / 4) | round(1) if n else 0 %}"
              + ("{% set L %}" + appliance_left_tpl(rid) + "{% endset %}{% set L = L | trim %}" if left else "{% set L = '' %}"))
        return {"app_display": Pt + "{{ 'block' if n else 'none' }}",
                "app_art": Pt + "{% if n %}url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {{ g.x - 4 }} 24'%3E{{ g.s }}%3C/svg%3E\"){% else %}none{% endif %}",
                "app_w": Pt + "{{ W }}px", "app_pad": Pt + "{{ (W + 5) if L else 0 }}px", "app_text": Pt + "\"{{ L }}\"",
                "app_anim": Pt + "{{ 'none' if L or not A else 'appliance-pulse 2.4s ease-in-out infinite' }}",
                "app_need": Pt + "{{ (55 + " + str(text_px(rname(rid))) + " + (18 if pk else 0) + 8 + W + ((5 + (L | length) * 6.7) if L else 0) + 12) | round(0) | int }}px"}


    def color_tpl(L, mode):
        head = ("{% set L = " + lst(L) + " %}{% set ns = namespace(r=0,g=0,b=0,w=0,n=0) %}"
                "{% for l in L if is_state(l,'on') %}{% set br = state_attr(l,'brightness') | float(255) %}"
                "{% set rgb = state_attr(l,'rgb_color') or [255,190,110] %}"
                "{% set ns.r = ns.r + rgb[0]*br %}{% set ns.g = ns.g + rgb[1]*br %}{% set ns.b = ns.b + rgb[2]*br %}"
                "{% set ns.w = ns.w + br %}{% set ns.n = ns.n + 1 %}{% endfor %}")
        if mode == "hex":
            return head + ("{% if ns.n and ns.w > 0 %}"
                           "{{ '#{:02x}{:02x}{:02x}'.format((ns.r/ns.w)|int, (ns.g/ns.w)|int, (ns.b/ns.w)|int) }}"
                           "{% else %}disabled{% endif %}")
        return head + ("{% if ns.n and ns.w > 0 %}"
                       "rgba({{ ((ns.r/ns.w))|int }}, {{ ((ns.g/ns.w))|int }}, {{ ((ns.b/ns.w))|int }}, 0.25)"
                       "{% else %}var(--ha-card-background, var(--card-background-color)){% endif %}")

    def room_alert_tpl(rid):
        off = H.get("offline_devices_entity")
        quiet = [e for e in MP_ALL.get(rid, []) + AREA_MP.get(rid, []) if e not in rooms.get(rid, {}).get("media_player", [])] + [e for e in AREA_MP.get(rid, []) if e not in LOUD]   # players not shown in the room (excluded, hidden), or quiet: no alert
        # the alert entities of the area, listed at generation time (a new one comes with the regeneration after its registry change): the room sensor
        # then listens to these only, not to the 150-500 entities of the area (power, energy, CPU sensors re-rendered it hundreds of times a minute)
        skip_e = set(X_ENT.get(rid, [])) | IGN_E
        AE = [e for e in sorted(area_entities_cached(snap).get(rid, [])) if e not in skip_e]
        ALM = [e for e in AE if e.startswith("binary_sensor.") and (st.get(e) or {}).get("attributes", {}).get("device_class") in ("smoke", "moisture", "gas", "carbon_monoxide")]   # alarms: on = alert
        MPA = [e for e in AE if e.startswith("media_player.") and e not in quiet]   # players: unavailable = alert
        # one list per check, sorted out here: the template reads no device class and tests no domain per entity at each render (and Spook-type checks see no 'on' test on a number sensor)
        cnt = [x for x in ((lst(ALM) + " | select('is_state','on') | list | count") if ALM else "", (lst(MPA) + " | select('is_state','unavailable') | list | count") if MPA else "") if x]
        return ("{% set al = namespace(a=" + (" + ".join("(" + x + ")" for x in cnt) or "0") + ") %}"
                + ("{% set offd = (state_attr('" + off + "','devices') or []) | map(attribute='d') | list %}{% for d in area_devices('" + rid + "') | reject('in', " + lst(sorted(IGN_D) + X_DEV.get(rid, []) + [d for d in {EDEV.get(e) for e in AREA_MP.get(rid, []) if e not in LOUD} - {None} if d not in LOUD_DEV]) + ") %}"
                   "{% if d in offd %}{% set al.a = al.a + 1 %}{% endif %}{% endfor %}" if off else ""))

    def room_battery_tpl(rid):
        """The number of devices in the room with a low battery (orange dot on the room tile). One fixed list per check, grouped by device
        at generation time: a device with several battery entities counts once. Same threshold and ignore lists as the Home alerts."""
        thr = (H.get("alerts") or {}).get("battery_threshold", 20)
        skip_e = set(X_ENT.get(rid, [])) | IGN_E
        grp: dict[str, list[list[str]]] = {}
        for e in sorted(area_entities_cached(snap).get(rid, [])):
            dc = (st.get(e) or {}).get("attributes", {}).get("device_class")
            if e in skip_e or dc != "battery" or EDEV.get(e) in IGN_D or not e.startswith(("sensor.", "binary_sensor.")): continue
            grp.setdefault(EDEV.get(e) or e, [[], []])[0 if e.startswith("sensor.") else 1].append(e)
        if not grp: return None
        return ("{% set b = namespace(n=0) %}{% for s, bb in " + json.dumps(list(grp.values())) + " %}{% set lo = namespace(x=bb | select('is_state','on') | list | count > 0) %}"
                "{% for e in s %}{% if states(e)|float(100) < " + str(thr) + " %}{% set lo.x = true %}{% endif %}{% endfor %}{% if lo.x %}{% set b.n = b.n + 1 %}{% endif %}{% endfor %}{{ b.n }}")

    ROOM_SENS: dict[str, dict[str, str]] = {}

    def tile(rid, cols=6):
        r = rooms[rid]; RO = R[rid]; L = RO["tile_lights"] if RO.get("tile_lights") is not None else lights(r, rid); Mo = list(RO["motion"]) if RO.get("motion") is not None else [m for m in r["motion"] if m not in (RO.get("popup_motion") or [])] + RO.get("tile_motion", []);   # one list (motion) feeds badge and pop-up; the legacy tile / pop-up split is honoured when it is not set
        Pl = RO["tile_players"] if RO.get("tile_players") is not None else r["media_player"]
        T = RO.get("temperature"); Hu = RO.get("humidity")
        tpl = ("{% set L = " + lst(L) + " %}{% set M = " + lst(Mo) + " %}{% set P = " + lst(Pl) + " %}"
               "{% set on = L | select('is_state','on') | list | count %}"
               "{% set mo = M | select('is_state','on') | list | count %}"
               "{% set ns = namespace(p=[]) %}"
               "{% if L %}{% if on %}{% set ns.p = ns.p + ['💡 ' ~ on ~ '/' ~ L|count] %}{% endif %}{% else %}{% set ns.p = ns.p + [" + jstr(G["text_motion"]) + " if mo else " + jstr(G["text_quiet"]) + "] %}{% endif %}"
               + (("{% set F = " + lst(r["fan"]) + " %}{% if F | select('is_state','on') | list | count %}{% set ns.p = ns.p + ['mdi:fan'] %}{% endif %}") if r["fan"] else "")
               + (("{% set t = states('" + T + "') %}{% if t|is_number %}{% set ns.p = ns.p + [(t|float|round(1)) ~ '°'] %}{% endif %}") if T else "")
               + (("{% set h = states('" + Hu + "') %}{% if h|is_number %}{% set ns.p = ns.p + [(h|float|round(0)|int) ~ '%'] %}{% endif %}") if Hu else "")
               + "{{ ns.p | join(' · ') if ns.p else " + jstr(G["text_lights_off"]) + " }}")
        ROOM_SENS[rid] = {"name": "Room " + rid, "icon": icon(rid), "state": tpl, "color": color_tpl(L, "hex"), "bg": color_tpl(L, "bg"),
                          "motion": "{% set M = " + lst(Mo) + " %}{{ (M | select('is_state','on') | list | count) > 0 }}",
                          "playing": "{% set P = " + lst(Pl) + " %}" + MEDIA_KIND, "alert": room_alert_tpl(rid) + "{{ al.a }}"}
        if (bt_ := room_battery_tpl(rid)): ROOM_SENS[rid]["battery"] = bt_
        if name_icons(rid): ROOM_SENS[rid].update(appliance_attrs(rid))
        PW_ = [e for e in r["sensor"] if e in st and st[e]["attributes"].get("device_class") == "power"]   # the room's power sensors as shown in its pop-up (hidden ones are out)
        PW_ = room_power(rid, PW_)   # hidden ones count too
        if PW_: ROOM_SENS[rid]["power"] = ("{% set w = 0 %}{% set ns = namespace(w=0) %}{% for e in " + lst(PW_) + " %}{% if states(e)|is_number %}"
                                           "{% set ns.w = ns.w + states(e)|float * (1000 if state_attr(e,'unit_of_measurement') == 'kW' else 1) %}{% endif %}{% endfor %}"
                                           "{{ '' if ns.w < 1 else ((ns.w/1000)|round(1) ~ ' kW' if ns.w >= 1000 else (ns.w|round(0)|int) ~ ' W') }}")
        PET = RO.get("pet") or []
        if PET: ROOM_SENS[rid]["pet"] = "{% set A = " + lst(PET) + " %}" + PET_TPL
        if appliances(rid):
            AP0 = appliances(rid)
            ROOM_SENS[rid]["appliances"] = ("{% set A = " + lst([a["entity"] for a in AP0]) + " %}{{ A | select('is_state','on') | list }}") if all(a.get("mode", "on") == "on" for a in AP0) else "{{ " + running_list(AP0) + " }}"
            if any(a.get("finish") or a.get("remaining") for a in AP0): ROOM_SENS[rid]["appliance_left"] = appliance_left_tpl(rid)
        c = {"type": "custom:yadash-room-tile", "room": rid, "name": rname(rid), "icon": icon(rid), "subtitle": G["text_lights_off"], "columns": cols,   # static at first; the values arrive over the yadash/rooms subscription
             "tap_action": {"action": "navigate", "navigation_path": "#" + slug(rid)},
             "icon_tap_action": {"action": "navigate", "navigation_path": "#" + slug(rid)},
             "grid_options": {"columns": cols, "rows": 1}}
        if PET: c["pet"] = True
        if RO.get("badge_first") == "pet": c["badge_first"] = "pet"
        if L and G.get("room_lights_script"): c["hold_action"] = {"action": "perform-action", "perform_action": G["room_lights_script"], "data": {"lights": L}}
        elif L: c["hold_action"] = {"action": "perform-action", "perform_action": "light.toggle", "target": {"entity_id": L}}
        if name_icons(rid): c["styles"] = APPLIANCE_CSS
        return c

    # ---------- Home: people, status tiles, weather, climate ----------
    PEOPLE = H["people"]

    def person_cards(people):   # front door camera snapshot tile + one people icon with the number of people at home
        out = []
        if H.get("snapshot_camera"):
            destination = "#cameras" if H.get("cameras_popup") else "#" + slug(H["camera_room"]) if H.get("camera_room") else None
            tap = {"action": "navigate", "navigation_path": destination} if destination else {"action": "more-info"}
            out.append({"type": "custom:camera-snapshot-card", "entity": H["snapshot_camera"], "tap_action": tap, **{k: H[o] for k, o in (("interval", "snapshot_interval"), ("fit", "snapshot_fit")) if H.get(o)}, "grid_options": {"columns": 2, "rows": 1}})
        if people:
            n = "{{ " + lst(people) + " | select('is_state','home') | list | count }}"
            out.append({"type": "custom:mushroom-template-card", "entity": people[0], "layout": "vertical", "fill_container": True, "icon": "mdi:account-multiple", "icon_color": "{{ 'green' if " + n[3:-3] + " > 0 else 'grey' }}",
                        "badge_icon": "{{ 'home' if " + n[3:-3] + " > 0 else '' }}", "badge_text": n, "badge_color": "blue", "tap_action": {"action": "navigate", "navigation_path": "#people"}, "hold_action": {"action": "none"}, "grid_options": {"columns": 2, "rows": 1}})   # badge: the number at home; none at 0 (the grey icon says it)
        return out

    def geo_sensors(p):   # on the phones of all the person's trackers: the Companion app geocoded location sensor (address, city) and the activity sensor; iCloud and others have none
        devs = {EDEV.get(t) for t in (st.get(p, {}).get("attributes", {}).get("device_trackers") or [])} - {None}
        out = {}
        for e in snap.get("entities", []):   # by unique id too: an entity id the user renamed still counts
            x, u = e.get("entity_id") or "", str(e.get("unique_id") or "")
            if e.get("device_id") not in devs or not x.startswith("sensor.") or x not in st: continue
            for k, end in (("g", "_geocoded_location"), ("a", "_activity"), ("a", "_detected_activity")):   # activity: iOS _activity, Android _detected_activity
                if (x.endswith(end) or u.endswith(end)) and k not in out: out[k] = x
        return out
    geo = {p: geo_sensors(p) for p in PEOPLE}

    def people_popup():
        return {"type": "custom:popup-card", "card_type": "pop-up", "hash": "#people", "name": G["text_people"], "icon": "mdi:account-multiple", "full_width_on_mobile": True,
                "cards": [{"type": "custom:mushroom-person-card", "entity": p, "layout": "horizontal", "primary_info": "name", "secondary_info": "state", "icon_type": "entity-picture", "fill_container": True, "location_details": "overview", "tap_action": {"action": "navigate", "navigation_path": "#person-" + p.split(".")[1]}, "hold_action": {"action": "more-info"}, "grid_options": {"columns": 12}} for p in PEOPLE], "grid_options": {"columns": 12}}

    def person_popups():   # where they are now + location trail (trail-map-card)
        out = []
        for p in PEOPLE:
            n = p.split(".")[1]
            out.append({"type": "custom:popup-card", "card_type": "pop-up", "hash": "#person-" + n, "name": n.capitalize(), "icon": "mdi:account", "full_width_on_mobile": True,
                        "cards": [{"type": "custom:mushroom-person-card", "entity": p, "layout": "horizontal", "primary_info": "name", "secondary_info": "state", "icon_type": "entity-picture", "fill_container": True, "location_details": "map", "tap_action": {"action": "more-info"}, "hold_action": {"action": "more-info"}, "grid_options": {"columns": 12}, "card_mod": {"style": {".": PERSON_PIC_LAND}}},
                                  ({"type": "custom:trail-map-card", "entities": [{"entity": p}], "hours_to_show": 6, "hours_options": [1, 3, 6, 12, 24, 36], "hours_position": "top-right", "default_zoom": 14, "theme_mode": "auto", "aspect_ratio": "1", "grid_options": {"columns": 12}, "card_mod": {"style": PERSON_MAP_LAND}}
                                   if G.get("trail_map", True) else {"type": "map", "entities": [{"entity": p}], "hours_to_show": 6, "default_zoom": 14, "theme_mode": "auto", "aspect_ratio": "1", "grid_options": {"columns": 12}})], "grid_options": {"columns": 12}})
        return out

    WEATHER = H.get("weather")

    def weather_popup():
        return {"type": "custom:popup-card", "card_type": "pop-up", "hash": "#weather", "name": G["text_weather"], "icon": "mdi:weather-partly-cloudy", "full_width_on_mobile": True,
                "cards": [{"type": "custom:weather-panel", "entity": WEATHER, "grid_options": {"columns": 12}}, {"type": "custom:popup-swipe", "hash": "#weather", "swap": False, "pull": True, "grid_options": {"columns": 12}}], "grid_options": {"columns": 12}}

    _hid = {e["entity_id"] for e in snap.get("entities", []) if e.get("hidden_by") or e.get("disabled_by")}
    LOCKS = [e for e in H["locks"]] if H.get("locks") is not None else sorted(e for e in st if e.startswith("lock.") and e not in _hid)   # every visible lock unless chosen
    if "locks" in (H.get("hidden") or []) or H.get("lock"): LOCKS = []   # switched off, or the stored single lock keeps its own tile
    ALARM = H["alarm"] if H.get("alarm") is not None else next((e for e in sorted(st) if e.startswith("alarm_control_panel.") and e not in _hid), None)   # the chosen alarm panel, else the first visible one
    if "alarm" in (H.get("hidden") or []) or ALARM not in st: ALARM = None

    def alarm_popup():   # HA's own alarm panel card: the arm buttons the panel supports, a keypad only when the panel needs a code (never stored)
        sf = int(st[ALARM]["attributes"].get("supported_features") or 0)
        modes = [m for b, m in ((1, "arm_home"), (2, "arm_away"), (4, "arm_night"), (32, "arm_vacation"), (16, "arm_custom_bypass")) if sf & b]
        return {"type": "custom:popup-card", "card_type": "pop-up", "hash": "#alarm", "name": fname(ALARM) or "Alarm", "icon": "mdi:shield-home", "full_width_on_mobile": True,
                "cards": [{"type": "alarm-panel", "entity": ALARM, "states": modes or ["arm_home", "arm_away"], "grid_options": {"columns": 12}}], "grid_options": {"columns": 12}}

    def area_label(e):   # the area of an entity (its own, else its device's) for the openings list
        reg = registry_map_cached(snap).get(e) or {} if e else {}
        a = reg.get("area_id") or _devs.get(reg.get("device_id"), {}).get("area_id")
        return (R.get(a) or {}).get("name") or areas.get(a, {}).get("name") or ""

    def openings_popup(openings):   # the open doors and windows by level (red, orange, inside), each level under its heading; closed ones only with Show closed
        def nm(e):   # "Area · name" without the area repeated in the name; a name that is only the area says what it is
            a = area_label(e); n = fname(e).strip()
            if a and n.lower().startswith(a.lower()): n = n[len(a):].strip(" -·:")
            if not n: n = {"window": "Window", "garage_door": "Garage door", "opening": "Door or window"}.get(st.get(e, {}).get("attributes", {}).get("device_class"), "Door")
            return (a + " · " if a else "") + n[:1].upper() + n[1:]
        COL = {"red": "red", "orange": "orange", "inside": "grey"}
        def card(e, on, k):
            t = {"type": "tile", "entity": e, "name": nm(e), "color": COL[k] if on else "green", "tap_action": {"action": "more-info"}, "grid_options": {"columns": 12},
                 "features": [{"type": "custom:yadash-hide-opening"}], "features_position": "inline"}   # a hide icon at its right (alert-glance.js), as Ignore in the alerts list
            return {"type": "conditional", "conditions": [{"condition": "state", "entity": e, "state": "on" if on else "off"}], "card": t, "grid_options": {"columns": 6, "min_width": 200}}   # two per row while each gets 200 px (the names fit), else one per row (popup-card.js)
        def head(text, ents):   # a level's heading: only while one of its sensors is open
            h = {"type": "heading", "heading": text, "heading_style": "subtitle", "grid_options": {"columns": 12}}
            return {"type": "conditional", "conditions": [{"condition": "or", "conditions": [{"condition": "state", "entity": e, "state": "on"} for e in ents]}], "card": h, "grid_options": {"columns": 12}}
        by_area = sorted(openings, key=lambda e: (area_label(e) == "", area_label(e).lower(), fname(e).lower()))
        alarm = [e for e in by_area if OPEN_KIND.get(e) != "inside"]
        cards = []
        if alarm:
            cards.append({"type": "conditional", "conditions": [{"condition": "state", "entity": e, "state_not": "on"} for e in alarm],
                          "card": {"type": "custom:mushroom-template-card", "icon": "mdi:check-circle", "icon_color": "green", "primary": G["text_all_closed"], "tap_action": {"action": "none"}},
                          "grid_options": {"columns": 12}})
        for k in ("red", "orange", "inside"):
            ents = [e for e in by_area if OPEN_KIND.get(e) == k]
            if ents: cards += [head(G["text_open_" + k], ents)] + [card(e, True, k) for e in ents]
        if AL.get("openings_show_closed") and by_area:
            cards += [{"type": "heading", "heading": G["text_open_closed"], "heading_style": "subtitle", "grid_options": {"columns": 12}}] + [card(e, False, OPEN_KIND.get(e, "orange")) for e in by_area]
        return {"type": "custom:popup-card", "card_type": "pop-up", "hash": "#openings", "name": G["text_openings"], "icon": "mdi:door-open", "full_width_on_mobile": True, "cards": cards, "grid_options": {"columns": 12}}

    def locks_popup():
        cards = [{"type": "tile", "entity": e, "name": fname(e), "features": [{"type": "lock-commands"}], "features_position": "inline", "tap_action": {"action": "more-info"}, "grid_options": {"columns": 12}} for e in LOCKS]
        return {"type": "custom:popup-card", "card_type": "pop-up", "hash": "#locks", "name": "Locks", "icon": "mdi:lock", "full_width_on_mobile": True, "cards": cards, "grid_options": {"columns": 12}}

    WALERTS = weather_alerts(snap)
    def car_badge(ch, plug): return "{{ 'mdi:lightning-bolt' if " + ch + " else 'mdi:power-plug' if " + plug + " else '' }}"   # a bolt while charging, a plug when plugged in, else none
    def car_badge_color(ch): return "{{ 'green' if " + ch + " else 'blue' }}"
    def car_ring(bat): return {"yadash_ring": bat}   # a ring around the car icon, filled to the battery level, in the icon colour (bubble.ring_css)

    def status_cards():   # weather icon, front door lock, car (each optional)
        base = {"type": "custom:mushroom-template-card", "layout": "vertical", "fill_container": True, "grid_options": {"columns": 2, "rows": 1}}
        out = {}
        if WEATHER: out["weather"] = {"type": "custom:weather-icon", "entity": WEATHER, "tap_action": {"action": "navigate", "navigation_path": "#weather"}, "grid_options": {"columns": 2, "rows": 1}, **({"alerts": WALERTS} if WALERTS else {})}   # a warning badge while one of them is on (or above 0)
        LK = H.get("lock")
        if LK: out["lock"] = dict(base, entity=LK, icon="{{ 'mdi:lock' if is_state('" + LK + "','locked') else 'mdi:lock-open-variant' }}",
                                  icon_color="{{ 'green' if is_state('" + LK + "','locked') else 'red' }}", badge_icon="{{ '' if is_state('" + LK + "','locked') else 'mdi:lock-open-variant' }}", badge_color="red", tap_action={"action": "navigate", "navigation_path": H["lock_tap"]} if H.get("lock_tap") else {"action": "more-info"})
        if not LK and LOCKS:   # any lock: one Home tile with the state of all of them, opening the #locks pop-up
            L = lst(LOCKS)
            cnt = "{% set u = " + L + " | reject('is_state','locked') | list | count %}"
            out["lock"] = dict(base, entity=LOCKS[0], icon=cnt + "{{ 'mdi:lock-open-alert' if u else 'mdi:lock' }}", icon_color=cnt + "{{ 'red' if u else 'green' }}",
                               badge_icon=cnt + "{{ 'mdi:lock-open-variant' if u else '' }}", badge_color="red",   # an open lock while any lock is open
                               tap_action={"action": "navigate", "navigation_path": "#locks"})
        if ALARM:   # the alarm panel: its state as icon and colour, opening the #alarm pop-up
            A = "states('" + ALARM + "')"
            out["alarm"] = dict(base, entity=ALARM, icon="{% set s = " + A + " %}{{ 'mdi:bell-ring' if s == 'triggered' else 'mdi:shield-off-outline' if s == 'disarmed' else 'mdi:shield-sync' if s in ['arming','pending','disarming'] else 'mdi:shield-home' if s == 'armed_home' else 'mdi:shield-moon' if s == 'armed_night' else 'mdi:shield-lock' }}",
                                icon_color="{% set s = " + A + " %}{{ 'red' if s == 'triggered' else 'grey' if s in ['disarmed','unavailable','unknown'] else 'orange' if s in ['arming','pending','disarming'] else 'green' }}",
                                badge_icon="{% set s = " + A + " %}{{ 'mdi:alarm-light' if s == 'triggered' else 'mdi:shield-check' if s.startswith('armed') else '' }}",   # a siren when triggered, a shield when armed, nothing when disarmed
                                badge_color="{{ 'red' if is_state('" + ALARM + "','triggered') else 'green' }}",
                                tap_action={"action": "navigate", "navigation_path": "#alarm"})
        CAR = H.get("car") or {}
        if CAR.get("entity"):
            CH = "is_state('" + CAR["charging"] + "','on')" if CAR.get("charging") else "false"
            BAT = "states('" + CAR["battery"] + "') | float(0)" if CAR.get("battery") else "0"
            out["car"] = dict(base, entity=CAR["entity"], icon="mdi:car-electric",
                              icon_color="{% set b = " + BAT + " %}{{ 'green' if " + CH + " else 'red' if b < 20 else 'orange' if b < 40 else 'blue' }}",
                              badge_icon=car_badge(CH, "is_state('" + CAR["plug"] + "','on')" if CAR.get("plug") else "false"), badge_color=car_badge_color(CH),
                              tap_action={"action": "navigate", "navigation_path": "#cars"} if CAR.get("cards") else {"action": "more-info"}, **(car_ring(BAT) if CAR.get("battery") else {}))
        return out

    def cars_popup():
        CAR = H.get("car") or {}
        cards = copy.deepcopy(CAR.get("cards") or [])
        for c in cards: c.pop("grid_options", None)
        return {"type": "custom:popup-card", "card_type": "pop-up", "hash": "#cars", "name": CAR.get("title") or "Cars", "icon": "mdi:car", "entity": CAR["entity"], "full_width_on_mobile": True, "cards": cards}

    def outdoor_cards():
        out = []
        T = H.get("outdoor_temperature"); Hh = H.get("outdoor_humidity"); TU = LOC.get("temperature_unit") or "°C"
        if T: out.append({"type": "custom:mushroom-template-card", "entity": T, "icon": "mdi:thermometer",
                          "icon_color": "{% set v = states('" + T + "') | float(10) %}{% if '" + "F' in (state_attr('" + T + "','unit_of_measurement') or '" + TU + "') %}{% set v = (v - 32) * 5 / 9 %}{% endif %}{{ 'blue' if v < 5 else 'green' if v < 20 else 'orange' if v < 28 else 'red' }}",   # thresholds in °C, a °F sensor is converted
                          "primary": "{{ states('" + T + "') | float(0) | round(1) }} {{ state_attr('" + T + "','unit_of_measurement') or " + jstr(TU) + " }}", "secondary": G["text_outside_temperature"], "fill_container": True, "tap_action": {"action": "more-info"}, "grid_options": {"columns": 6, "rows": 1}})
        if Hh: out.append({"type": "custom:mushroom-template-card", "entity": Hh, "icon": "mdi:water-percent", "icon_color": "blue",
                           "primary": "{{ states('" + Hh + "') | float(0) | round(0) | int }} %", "secondary": G["text_outside_humidity"], "fill_container": True, "tap_action": {"action": "more-info"}, "grid_options": {"columns": 6, "rows": 1}})
        return out

    CLIM = dict(H.get("climate") or {})
    CAR_CLIMATE = home_car_climates(snap, H)   # in the car pop-up, not on Home or in a room
    CL_MAIN, CL_ACS = climate_resolve(snap, CLIM, CAR_CLIMATE)
    CLIM["main"] = CL_MAIN; CLIM["acs"] = CL_ACS
    if "climate" in (H.get("hidden") or []): CLIM["main"], CLIM["acs"] = None, []   # the section is switched off

    def narrow_inline(c):
        """HA keeps a tile with a control in its line at least 12 columns wide (its min_columns): a narrower tile drops the control, as a small tile shows none."""
        if not isinstance(c, dict): return c
        cols = (c.get("grid_options") or {}).get("columns")
        if not isinstance(cols, (int, float)) or cols >= 12: return c
        for x in [c] + (c.get("cards") or [] if c.get("type") == "vertical-stack" else []):   # a folded card: the tile in its stack (foldwrap)
            if isinstance(x, dict) and x.get("features_position") == "inline": x.pop("features", None); x.pop("features_position", None)
        return c

    def chash(e): return "#" + e.split(".")[1].replace("_", "-")

    def climate_cards():
        out = []
        V = H.get("vacuum") or {}
        if V.get("entity"):
            vm = vac_mode_entity(V["entity"])   # the same track as in the room pop-ups: play / pause, dock, and the cleaning mode list (else locate)
            out.append({"type": "tile", "entity": V["entity"], "name": V.get("name") or "Vacuum", "features": [{"type": "custom:yadash-vacuum-feature", **({"mode_entity": vm} if vm else {})}], "features_position": "inline", "tap_action": {"action": "navigate", "navigation_path": "#vacuum"}, "hold_action": {"action": "more-info"}, "grid_options": {"columns": 12, "rows": 1}})
        cl = []
        if CLIM.get("main"):
            e = CLIM["main"]
            cl.append({"type": "tile", "entity": e, "name": CLIM.get("main_name") or fname(e), "features": [{"type": "target-temperature", "style": "icons"}], "features_position": "inline", "tap_action": {"action": "navigate", "navigation_path": chash(e)}, "hold_action": {"action": "more-info"}, "grid_options": {"columns": 12, "rows": 1}})
        est = lambda e: action_sensor_id(e) if needs_estimate((snap["states"].get(e) or {}).get("attributes")) else None   # heat or cool in auto mode (sensor.py ClimateActionSensor)
        for a in CLIM.get("acs") or []:
            e = a["entity"]
            if True:   # every air conditioner (MHI too: its MHI card is in the pop-up) gets the core tile as the HeatPump one (- and + in its row, the mode as text and as the badge); its icon is a power button (climate toggle: off, or back to the last mode); every mode is in its pop-up. A core tile (no community card); the personal mushroom tile stays for a stored custom AC card
                cl.append({"type": "tile", "entity": e, "name": a.get("name") or fname(e), "icon": "mdi:power", "yadash_short": True, "state_content": ["state", "current_temperature"], "features": [{"type": "target-temperature", "style": "icons"}], "features_position": "inline", "tap_action": {"action": "navigate", "navigation_path": chash(e)}, "hold_action": {"action": "more-info"}, "icon_tap_action": {"action": "toggle"}, "grid_options": {"columns": 6}, "style_vars": BB.climate_mode_badge(e, est(e))[0], "card_mod": {"style": AC_CONTROLS_CSS + BB.climate_mode_badge(e, est(e))[1]}})
                continue
            cl.append(dict(BB.climate(e, a.get("name") or fname(e), tap_action={"action": "toggle"}, button_action={"tap_action": {"action": "navigate", "navigation_path": chash(e)}, "hold_action": {"action": "more-info"}}), grid_options={"columns": 6}))
        return out, cl

    def climate_popups():
        out = []
        ents = ([(CLIM["main"], {"card": CLIM.get("main_card"), "name": CLIM.get("main_name")})] if CLIM.get("main") else []) + [(a["entity"], a) for a in CLIM.get("acs") or []]
        for e, a in ents:
            card = a.get("card") or climate_default_card(snap, e)
            if card == "none": cards = []
            elif card == "thermostat":
                cards = [{"type": "thermostat", "entity": e, "features": [{"type": "climate-hvac-modes"}, {"type": "climate-preset-modes", "style": "dropdown"}], "styles": "ha-card { background: none !important; box-shadow: none !important; border: none !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; } ha-card::before { display: none !important; }"}]
            else:
                cards = [{"type": "custom:mhi-ac-card", "climate": e, "prefix": a.get("prefix") or mhi_prefix(snap, e) or e.split(".")[1].replace("_mhi_air_conditioner", ""), "name": a.get("name") or fname(e), "grid_options": {"columns": 12}, "transparent": True}]
            out.append({"type": "custom:popup-card", "card_type": "pop-up", "hash": chash(e), "name": (a.get("name") if card != "mhi" else None) or fname(e), "icon": "mdi:thermostat", "entity": e, "full_width_on_mobile": True, "cards": cards, "grid_options": {"columns": 12}})
        return out

    # ---------- section headers, folds, layout pop-up ----------
    CATN = {"home": G["text_home"], "climate": G["text_climate"], "outside": G["text_outside"]}
    CAT = {CATN["home"]: CAT_COLOURS[0], CATN["climate"]: CAT_COLOURS[1], CATN["outside"]: CAT_COLOURS[2]}
    FLOOR_SEEN: list[str] = []

    def fkey(t): return "f-" + re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")   # collapse key of a group / category heading (yadash-fold.js: browser state, CSS variable --yadash-fold-<key>)
    def group_folds(prefix, groups):
        # Preserve existing browser keys. Only collisions need a suffix, independent of display order.
        keys = {}; counts = {}
        for g in sorted(groups):
            base = fkey(prefix + g)
            counts[base] = counts.get(base, 0) + 1
            keys[g] = base if counts[base] == 1 else f"{base}--{counts[base]}"
        return keys

    category_folds = group_folds("", set(CATN.values()) | {title for title, _, _ in floors})

    def foldwrap(key, card):   # the card hides with its group: display follows the variable the heading tap sets (no entities, no switches)
        return {"type": "vertical-stack", "cards": [card], "styles": FOLD_CSS % key, **({"grid_options": card["grid_options"]} if "grid_options" in card else {})}

    def cat(t, ic, label=None, n=None):   # label: the text shown, when it is not the group name (t stays the key for folding and edit mode); n: the count shown while it is collapsed
        c = CAT.get(t)
        if c is None:
            c = FLOORC[len(FLOOR_SEEN) % len(FLOORC)]; CAT[t] = c; FLOOR_SEEN.append(t)
        return fold_head(category_folds[t], ic, c, label or t, n, t if label else None)

    def fold(t, cards, extra=None):
        return list(cards) if t == CATN["home"] else [foldwrap(category_folds[t], c) for c in cards]   # Home has no collapsible heading

    def room_cond(title, rid, card):
        return foldwrap(category_folds[title], card)

    def fold_heading(h, k, n):   # a heading card of a group of your own (Home, room pop-up) folds its group (key k): tap = fold, chevron, count n while collapsed
        h["yadash_fold_head"] = k
        h["tap_action"] = {"action": "fire-dom-event", "yadash_fold": k}
        h["styles"] = {".": "ha-card { cursor: pointer; }\n.container .content ha-icon-next { display: none !important; }\n.container .content { flex: 1 1 auto !important; }\n"
                              ".container .content::after { content: ''; flex: none; width: 22px; height: 22px; margin-left: auto; opacity: .6; background: center / 22px no-repeat url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23999' d='M7.41,15.41L12,10.83L16.59,15.41L18,14L12,8L6,14L7.41,15.41Z'/%3E%3C/svg%3E\"); transition: transform .2s; transform: rotate(var(--yadash-rot-" + k + ", 0deg)); }\n"
                              + (FOLD_COUNT.replace("span::after", ".container .content h2::after").replace("KEY", k).replace("NUM", str(n)) if n else "")}


    # ---------- media players (music / HomePod / TV / Apple TV), carousel ----------
    MUSIC = [p for p in M["players"] if p["type"] == "music"]
    HOMEPODS = [p for p in M["players"] if p["type"] == "homepod"]
    TVP = next((p for p in M["players"] if p["type"] == "tv"), None)
    ATVP = next((p for p in M["players"] if p["type"] == "apple_tv"), None)
    GRP = [p["entity"] for p in MUSIC if p.get("group_prefix")]   # players with group helper sensors (leader / nomedia / radio / group)
    IDLE_TEXT = G["text_idle"]

    def twin(c): return players.get(c, {}).get("twin") or c   # entity the transport buttons / play state use
    def speaker(c):   # the fixed volume target (player dialog: Volume control): "self" = c, a picked player, or automatic: a Music Assistant player's Sonos, else c
        p = players.get(c, {}); v = p.get("volume_entity")
        if v == "self": return c
        if v and v != "auto": return v if v in st else c
        return p.get("twin") or sonos_link(snap, c, p.get("fav_sonos_entity")) or c
    VNORM = lambda x: re.sub(r"[^0-9a-z]", "", str(x or "").lower())
    def tv_auto(c):   # automatic for a TV: the receiver / soundbar of its room that is on and plays the TV's sound (its source says TV, ARC, eARC or the TV's name), decided live; none = the TV
        p = players.get(c, {})
        if p.get("type") != "tv" or (p.get("volume_entity") or "auto") != "auto": return None
        rx = [e for e in AREA_MP.get(proom(c) or "", []) if e != c and e in st and (registry_map_cached(snap).get(e) or {}).get("platform") not in ("music_assistant", "apple_tv")
              and players.get(e, {}).get("type") not in ("tv", "apple_tv")]   # not a Music Assistant player, not another TV or an Apple TV (its "TV" app is a source too)
        src = sorted({"tv", "tvaudio", "arc", "hdmiarc", "earc", "hdmiearc", VNORM(p.get("name")), VNORM(((st.get(c) or {}).get("attributes") or {}).get("friendly_name"))} - {""})
        return {"rx": rx, "src": src} if rx else None
    def proom(c): return players.get(c, {}).get("room")
    def phash(c): return players[c]["hash"]
    def pname_(c):
        p = players[c]
        return p.get("name") or (rname(p["room"]) if p.get("room") in R else fname(c))

    def idle_look(c):   # background picture when nothing plays: chosen, else from the speaker's make and model; another Apple device gets the Apple logo
        p = players.get(c, {}); art = p.get("idle_art")
        if art == "none": return {}
        if art in IDLE_ARTS: return {"idle_art": art}
        known = False
        for x in [c, p.get("fav_sonos_entity"), sonos_link(snap, c, p.get("fav_sonos_entity"))]:
            if not x or x == "none": continue
            d = _dev(x); mdl = str(d.get("model") or "").lower(); maker = str(d.get("manufacturer") or "").lower()
            name = speaker_art(maker, mdl)
            if name: return {"idle_art": name}
            if registry_map_cached(snap).get(x, {}).get("platform") == "apple_tv": return {"idle_art": "appletv"}   # the Apple TV integration, whatever its model string
            if maker.startswith("apple"): return {"watermark": ATV_PATH}
            known = known or bool(mdl and maker and "music assistant" not in maker and "group" not in mdl)
        kind = next((q["type"] for q in M["players"] if q["entity"] == c), None)
        return {"idle_art": "generic"} if known and kind in ("music", "homepod") else {}

    def tvlink(c):   # a music player whose room has the TV: the TV tells the input for the subtitle
        p = players.get(c, {})
        if p.get("tv") and TVP:
            return {"tv": TVP["entity"], **({"tv_inputs": {"atv": ATVP["entity"]}} if ATVP else {})}
        return {}

    def shown_cond(c, on=True):
        p = players.get(c, {})
        if p.get("shown"): return {"condition": "state", "entity": p["shown"], **({"state": "on"} if on else {"state_not": "on"})}
        own = {"condition": "state", "entity": twin(c), "state": ["playing", "paused"]}
        son = sonos_link(snap, c, p.get("fav_sonos_entity")) if registry_map_cached(snap).get(c, {}).get("platform") == "music_assistant" else None
        if not son or son == twin(c):
            return own if on else {"condition": "state", "entity": twin(c), "state_not": ["playing", "paused"]}
        # a Music Assistant player that is idle / off while its Sonos plays or is paused (the Sonos itself, or an MA stream MA lost track of): show the player (the card follows the Sonos)
        alt = [{"condition": "state", "entity": twin(c), "state_not": ["playing", "paused", "buffering"]}, {"condition": "state", "entity": son, "state": ["playing", "paused"]}]
        if p.get("tv"): alt += [{"condition": "state", "entity": x["entity"], "state_not": ["playing", "paused"]} for x in (TVP, ATVP) if x]   # TV room: the TV / Apple TV of the carousel plays something: that one, not the Sonos (it cannot play anything else then)
        show = {"condition": "or", "conditions": [own, {"condition": "and", "conditions": alt}]}
        return show if on else {"condition": "not", "conditions": [show]}

    def tts_pill(pl, hint, style="", own=None, **kw):   # presets: the talk field's own list (own / the player's), none (False), else the shared list
        if own is None:
            own = False if any(players.get(x, {}).get("tts_presets") is False for x in pl) else next((players[x]["tts_presets"] for x in pl if isinstance(players.get(x, {}).get("tts_presets"), list)), None)
        voice = {k: TTS_SET[k] for k in ("engine", "language", "voice", "script") if TTS_SET.get(k)}   # the talk settings (Home talk field section): empty = Home Assistant's own
        mic = {**({"intercom": False} if TTS_SET.get("intercom") is False else {}), **{k: TTS_SET[k] for k in ("intercom_max", "intercom_auto_send", "intercom_wait") if k in TTS_SET}}   # Home talk field > Microphone off: no recording button anywhere
        return {"type": "custom:tts-pill", "players": pl, "placeholder": hint, "style": style, "presets": [] if own is False else own if isinstance(own, list) else G["tts_presets"], **voice, **mic, **kw}

    def grp_chip(c):
        p = players.get(c, {})
        if p.get("group_prefix"): gm = "(state_attr('sensor.%s_group','members') or [])" % p["group_prefix"]
        else:
            gi = M.get("group_ignore") or []
            gm = "((state_attr('%s','group_members') or []) | reject(%s) | list)" % (c, ("'eq','%s'" % gi[0]) if len(gi) == 1 else "'in'," + lst(gi))
        if not p.get("group_prefix") and not M.get("group_ignore"): gm = "(state_attr('%s','group_members') or [])" % c
        return {"type": "template", "icon": "{{ 'mdi:speaker-multiple' if %s | count > 1 else 'mdi:speaker' }}" % gm, "icon_color": "{{ 'blue' if %s | count > 1 else '' }}" % gm,
                "tap_action": {"action": "fire-dom-event", "sonos_group": c}}

    def grp_card(c, pos): return {"type": "custom:mushroom-chips-card", "alignment": "end", "chips": [grp_chip(c)], "card_mod": {"style": ":host{position:absolute !important;" + pos + CHIP_POS_CSS}}

    def sonos_inputs(c, pos):   # icon-only chip for the player's physical input, highlighted while that input plays
        inp = players.get(c, {}).get("input") or {}
        if not inp.get("source"): return []
        x = inp["source"]; tw = twin(c)
        return [{"type": "custom:mushroom-chips-card", "alignment": "end", "chips": [
            {"type": "template", "icon": inp.get("icon") or "mdi:import", "content": "", "icon_color": "{{ 'blue' if is_state_attr('%s','source',%s) and is_state('%s','playing') else '' }}" % (tw, jstr(x), tw),
             "tap_action": {"action": "perform-action", "perform_action": "media_player.select_source", "target": {"entity_id": c}, "data": {"source": x}}}],
            "card_mod": {"style": ":host{position:absolute !important;" + pos + CHIP_POS_CSS}}]

    def sonos_kw(c, k=0):   # k = carousel switch chips at the right end of the button row: the group and input chips move left of them; the volume is always top right
        if k:
            inp = sonos_inputs(c, "top:86px;right:%dpx;left:auto" % (8 + 46 * (k + 1)))   # the input chip sits left of the group chip
            return dict(play_inside=[grp_card(c, "top:86px;right:%dpx;left:auto" % (8 + 46 * k))] + inp, vol_tr=True)
        return dict(idle_inside=[grp_card(c, "top:86px;left:12px;right:auto;bottom:auto")] + sonos_inputs(c, "top:86px;right:78px;left:auto"),
                    play_inside=[grp_card(c, "top:86px;right:8px;left:auto")] + sonos_inputs(c, "top:86px;right:54px;left:auto"), vol_tr=True)

    def load_ov(c): return {"type": "custom:sonos-loading", "entity": c}

    def vol_badge(c, corner="br"):
        pos = {"bl": "top:86px;left:12px;right:auto;bottom:auto", "br": "top:86px;right:8px;left:auto;bottom:auto"}.get(corner, "top:6px;right:8px;left:auto;bottom:auto")
        v = speaker(c); a = tv_auto(c)   # the player's Volume control (a TV on automatic: its receiver while that plays the TV's sound)
        pick = ("{%% set ns = namespace(h=[]) %%}{%% for r in %s %%}{%% if states(r) not in ['off','unavailable','unknown','standby'] and (state_attr(r,'source') or '')|string|lower|regex_replace('[^0-9a-z]','') in %s %%}{%% set ns.h = ns.h + [r] %%}{%% endif %%}{%% endfor %%}"
                "{%% set v = ns.h[0] if ns.h|length == 1 else '%s' %%}" % (json.dumps(a["rx"]), json.dumps(a["src"]), v)) if a else "{%% set v = '%s' %%}" % v
        ev = lambda **k: {"action": "fire-dom-event", "vol_slider": v, **({"vol_auto": a} if a else {}), **k}
        f = int(((st.get(v) or {}).get("attributes") or {}).get("supported_features", 4) or 0)   # the volume target's features (fixed per device; unknown = a volume level): VOLUME_SET 4, VOLUME_MUTE 8, VOLUME_STEP 1024
        if f & 4: chips = [{"type": "template", "icon": "mdi:volume-medium", "content": pick + "{{ ((state_attr(v,'volume_level')|float(0))*100)|round(0)|int ~ '%' if state_attr(v,'volume_level') is not none else '' }}", "tap_action": ev()}]
        else:   # no volume level: - mute + buttons, only those the player supports (none: no volume control)
            chips = ([{"type": "template", "icon": "mdi:volume-minus", "content": "", "tap_action": ev(vol_btn="down")}] if f & 1024 else []) + \
                    ([{"type": "template", "icon": pick + "{{ 'mdi:volume-off' if state_attr(v,'is_volume_muted') else 'mdi:volume-high' }}", "content": "", "tap_action": ev(vol_btn="mute")}] if f & 8 else []) + \
                    ([{"type": "template", "icon": "mdi:volume-plus", "content": "", "tap_action": ev(vol_btn="up")}] if f & 1024 else [])
        return {"type": "custom:mushroom-chips-card", "alignment": "end", "chips": chips,
                "card_mod": {"style": ":host{position:absolute !important;" + pos + ";width:auto;z-index:3;display:block;pointer-events:none} ha-card{background:transparent !important;border:none !important;box-shadow:none !important;--chip-background:rgba(var(--rgb-card-background-color, 28, 28, 28), .72)} ha-card *{pointer-events:none !important} ha-card mushroom-template-chip{pointer-events:auto !important} .chip-container{padding:0}"}}

    def card_tune(e, card):   # the player's own card options (player dialog: Card: ...); unset = the card's defaults
        p = players.get(e) or next((x for x in M["players"] if x.get("twin") == e), {})
        mt = ma_twin(snap, e, p.get("fav_ma_entity"))   # found by the shared unique_id: the card only guesses media_player.ma_<name>
        if mt and mt != e and mt != "media_player." + "ma_" + e.split(".")[1] and card.get("type") == "custom:advanced-media-card": card.setdefault("ma_entity", mt)
        if p.get("card_noart"): card["noart"] = True
        if mt or registry_map_cached(snap).get(e, {}).get("platform") == "music_assistant": card["queue"] = True   # Up next: always when Music Assistant plays for it
        if p.get("fav_sonos_entity") == "none" and card.get("type") == "custom:advanced-media-card": card["native"] = False; card["control_entity"] = e   # no linked speaker: the buttons use this player
        if p.get("card_hide"): card["hide"] = list(p["card_hide"])
        if card.get("type") == "custom:advanced-media-card":   # Player dialog > Card: source badge; Players dialog: tap the progress bar to seek (untouched = the card's defaults)
            if p.get("card_show_source") is False: card["show_source"] = False
            if p.get("card_source_pos") not in (None, "top"): card["source_pos"] = p["card_source_pos"]
            if M.get("tap_to_seek"): card["tap_to_seek"] = True
        if isinstance(p.get("card_extra"), dict): card.update(p["card_extra"])
        return card

    def sp_card(e, tap, hold, nobg=False, ctl=None):
        c = {"type": "custom:advanced-media-card", "entity": e, "tap_action": tap, "hold_action": hold}
        stl = players.get(e, {}).get("stale") or next((p.get("stale") for p in M["players"] if p.get("twin") == e and p.get("stale")), None)
        if stl: c["stale"] = stl
        if nobg: c["nobg"] = True
        elif not ctl: c["queue"] = True
        if ctl: c["ctl"] = ctl
        c.update(tvlink(e) or next((tvlink(p["entity"]) for p in M["players"] if p.get("twin") == e), {}))
        sk = (twin(ctl) if ctl in players else ctl) or (twin(e) if players.get(e, {}).get("twin") else None) or next((e for p in M["players"] if p.get("twin") == e), None)
        if sk: c["skip"] = sk
        if players.get(e, {}).get("twin"): c["ps"] = twin(e)
        return card_tune(e, c)

    def stn(e, c):
        d = {"type": "custom:sonos-station", "entity": e}
        if proom(c) in R: d["room"] = rname(proom(c))
        return d

    def mc_cards(c, tap, hold):   # banner + player card; group-helper players show whoever leads this room's group
        p = players[c]
        if not p.get("group_prefix"): return [{"type": "custom:sonos-radio-banner", "entity": c, "fill": True, "ps": twin(c)}, sp_card(c, tap, hold), stn(c, c)]
        n = p["group_prefix"]; out = []
        for L in GRP:
            for radio in (True, False):
                out.append({"type": "conditional", "conditions": [{"condition": "state", "entity": "sensor." + n + "_leader", "state": L}, {"condition": "state", "entity": "binary_sensor." + n + "_nomedia", "state": "off"}, {"condition": "state", "entity": "binary_sensor." + n + "_radio", "state": "on" if radio else "off"}],
                            "card": {"type": "vertical-stack", "cards": ([] if radio else [{"type": "custom:sonos-radio-banner", "entity": L, "fill": True, "ps": twin(L)}]) + [sp_card(L, tap, hold, ctl=twin(L) if radio else None), stn(L, c)], "card_mod": {"style": NOGAP}}})
        S = twin(c)
        out.append({"type": "conditional", "conditions": [{"condition": "state", "entity": "binary_sensor." + n + "_nomedia", "state": "on"}],
                    "card": {"type": "vertical-stack", "cards": [{"type": "custom:sonos-radio-banner", "entity": S, "fill": True}, sp_card(S, tap, hold), stn(S, c)], "card_mod": {"style": NOGAP}}})
        return out

    def sonos_idle(c, tap):
        snd = twin(c)
        d = {"type": "custom:advanced-media-card", "entity": c, "ctl": snd, "ps": snd, "skip": snd, "name": pname_(c), "state_text": True, **idle_look(c), "tap_action": tap, "hold_action": {"action": "none"}}
        if players[c].get("stale"): d["stale"] = players[c]["stale"]
        d.update(tvlink(c))
        return card_tune(c, d)

    def sonos_home(c, extra=(), idle_extra=(), inside=(), notap=False, idle_inside=None, play_inside=None, slide=False, vol_tr=False):
        extra = list(extra)
        tap = {"action": "navigate", "navigation_path": "#" + phash(c) + "-remote"} if slide else {"action": "none"} if notap else {"action": "navigate", "navigation_path": "#" + phash(c)}
        pl_ov = [vol_badge(c, "tr" if vol_tr or (inside and play_inside is None) else "br"), load_ov(c)] + list(inside if play_inside is None else play_inside)
        pl = {"type": "conditional", "conditions": extra + [shown_cond(c)], "card": {"type": "vertical-stack", "cards": [*mc_cards(c, tap, {"action": "none"})] + pl_ov, "card_mod": {"style": NOGAP}}, "grid_options": {"columns": 12}}
        todo = [pl]   # the playing card looks like the idle one in the seconds after a stop
        while todo:
            x = todo.pop()
            if isinstance(x, list): todo.extend(x)
            elif isinstance(x, dict):
                if x.get("type") == "custom:advanced-media-card" and not x.get("nobg"): x.update({"name": pname_(c), "idle_text": IDLE_TEXT, **idle_look(c)})
                todo.extend(x.values())
        idle_card = {"type": "vertical-stack", "cards": [sonos_idle(c, tap)] + pl_ov, "card_mod": {"style": NOGAP}}
        idle = {"type": "conditional", "conditions": extra + list(idle_extra) + [shown_cond(c, False)], "card": idle_card, "grid_options": {"columns": 12}}
        return [pl, idle]

    def homepod_card(c, popup=True, slide=False, k=0):   # k: carousel switch chips at the right end of the button row (volume top right, group left of them)
        p = players[c]
        tap = {"action": "navigate", "navigation_path": "#" + phash(c) + ("-remote" if slide else "")} if popup or slide else {"action": "none"}
        card = {"type": "custom:advanced-media-card", "entity": c, **({"alt": p["alt"]} if p.get("alt") else {}), "name": pname_(c), "tap_action": tap, "hold_action": {"action": "none"}, "bg": ATV_BG, "bg_light": ATV_BG_LIGHT, "watermark": ATV_PATH, "state_text": True}
        return {"type": "vertical-stack", "cards": [card_tune(c, card), vol_badge(c, "tr"), load_ov(c), grp_card(c, "top:86px;right:%dpx;left:auto" % (8 + 46 * k))], "grid_options": {"columns": 12}, "card_mod": {"style": NOGAP}}

    def can_browse(c):   # the favourites block needs a player that can browse media (or a Sonos / Music Assistant link): a Cast / HEOS / DLNA speaker gets the plain player pop-up
        st = snap["states"].get(c)
        if not st: return True
        p = players.get(c) or {}
        if sonos_link(snap, c, p.get("fav_sonos_entity")) or ma_twin(snap, c, p.get("fav_ma_entity")): return True
        sf = (st.get("attributes") or {}).get("supported_features")
        if sf is None: return True   # unknown: keep the favourites
        try: return bool(int(sf) & 131072)   # MediaPlayerEntityFeature.BROWSE_MEDIA
        except (TypeError, ValueError): return True

    def favourites(c):
        p = players.get(c) or {}
        son = sonos_link(snap, c, p.get("fav_sonos_entity"))   # the linked Sonos (the speaker itself, or the unique_id pair of an MA player)
        tw = ma_twin(snap, c, p.get("fav_ma_entity"))   # the Music Assistant player of this speaker (itself, the ma_ twin or the chosen one); none = the Sonos favourites only
        car_sel = HOMEC.get("select_entity") if HOMEC.get("behaviour") == "select" and (c in HOMEC.get("players", []) or tw in HOMEC.get("players", [])) else None   # the Home carousel's select helper: switching it closes the search
        d = {"type": "custom:sonos-favorites", **({"select_entity": car_sel} if car_sel else {}), "entity": tw or c, **({"mass": True} if tw else {}), **({"sonos_entity": son} if tw and son else {}), **({"mass_entry": MA_ENTRY} if MA_ENTRY and tw else {}), "hide_border": True, "grid_options": {"columns": 12}}
        if p.get("fav_apple_direct") is False: d["apple_music_direct"] = False   # the speaker's favourites and the source tags are always on
        if snap.get("ma_apple") is False or not son: d["apple_music_direct"] = False   # direct play exists only on a linked Sonos with Apple Music in Music Assistant   # no Apple Music in Music Assistant: nothing to play directly
        if p.get("fav_sonos_entity") not in (None, "", "none"): d["sonos_entity"] = p["fav_sonos_entity"]
        return d

    # carousel: TV / Apple TV / main music player in one swipeable spot
    HOMEC = M["carousel"]   # the Home carousel (options.home_carousel): players, main, behaviour, select_entity
    MAIN = M.get("main_player")   # the Home carousel's main player
    def remote_hash(p):   # the main TV / Apple TV keep their old hashes; every other TV / Apple TV gets its own
        main = TVP if p["type"] == "tv" else ATVP
        if main and main["entity"] == p["entity"]: return "remote-tv" if p["type"] == "tv" else "remote-atv"
        return "remote-" + p["hash"]

    def atv_art(p):   # the Apple TV card's picture when nothing plays: the Apple TV drawing, unless the player dialog picked another one or None
        art = p.get("idle_art")
        return {} if art == "none" else {"idle_art": art if art in IDLE_ARTS else "appletv"}

    def remote(p):
        c = p["entity"]; tv = p["type"] == "tv"
        nm = p.get("name") or ("TV" if tv else "Apple TV")
        apps = [{"match": k, "bg": b, **({"logo": lg} if lg else {}), "text": l, "w": w, "h": h} for k, b, lg, l, w, h in APP_BG]
        return card_tune(c, {"type": "custom:advanced-media-card", "grid_options": {"columns": 12}, "entity": c, "name": nm, "sub_attrs": ["app_name", "source"], "bg": TV_BG if tv else ATV_BG, "bg_light": TV_BG_LIGHT if tv else ATV_BG_LIGHT, "keep_name": True, "watermark": TV_PATH if tv else ATV_PATH, "apps": apps, **({"noart": True} if tv else {}), **({} if tv else atv_art(p)),
                "tap_action": {"action": "navigate", "navigation_path": "#" + remote_hash(p) + "-home"}, "hold_action": {"action": "none"}})

    def classic(cfg):   # the select-helper carousel of one music player + (at most) one TV and one Apple TV, with Auto switching
        if cfg["behaviour"] != "select" or not cfg.get("select_entity") or players.get(cfg["main"], {}).get("type") != "music": return False
        kinds = [players.get(e, {}).get("type") for e in cfg["players"] if e != cfg["main"]]
        return all(k in ("tv", "apple_tv") for k in kinds) and len(kinds) == len(set(kinds))

    def carousel(base, inW, uOK, notap=False, sonos_only=False, cfg=None):
        cfg = cfg or HOMEC
        if not sonos_only and not classic(cfg): return any_carousel(cfg, base, notap)
        W = cfg["main"]; SEL = cfg.get("select_entity")
        pick = lambda t: next((players[e] for e in cfg["players"] if e != W and players.get(e, {}).get("type") == t), None)
        TVP, ATVP = pick("tv"), pick("apple_tv")
        WS = twin(W)
        sel = lambda o: {"condition": "state", "entity": SEL, "state": o}
        opt_of = lambda p: p.get("option") or ("TV" if p["type"] == "tv" else "Apple TV" if p["type"] == "apple_tv" else "Sonos")
        mo = opt_of(players[W])
        notw = {"condition": "state", "entity": WS, "state_not": "playing"}
        notsh = shown_cond(W, False)
        ATV = ATVP["entity"] if ATVP else None; TV = TVP["entity"] if TVP else None
        conds = {}
        tv_on = [inW, sel("Auto"), notsh] + ([{"condition": "state", "entity": ATV, "state_not": "playing"}] if ATV else []) + ([{"condition": "state", "entity": TV, "state_not": ["off", "unavailable", "unknown"]}] if TV else [])   # Auto: the TV is on and the music plays nothing
        atv_first = bool(ATV and TV and cfg["players"].index(ATV) < cfg["players"].index(TV))   # then the TV or the Apple TV, whichever is higher in the carousel order (an Apple TV that is not there: the TV)
        atv_ok = {"condition": "state", "entity": ATV, "state_not": ["unavailable", "unknown"]} if ATV else None
        if ATV and SEL: conds["atv"] = {"condition": "and", "conditions": base + [uOK, {"condition": "or", "conditions": [sel(opt_of(ATVP)), {"condition": "and", "conditions": [inW, sel("Auto"), notw, {"condition": "state", "entity": ATV, "state": "playing"}]}]
                                                                                                                          + ([{"condition": "and", "conditions": tv_on + [atv_ok]}] if atv_first else [])}]}
        if TV and SEL: conds["tv"] = {"condition": "and", "conditions": base + [uOK, {"condition": "or", "conditions": [sel(opt_of(TVP)), {"condition": "and", "conditions": tv_on + ([{"condition": "not", "conditions": [atv_ok]}] if atv_first else [])}]}]}
        notSwitched = {"condition": "not", "conditions": [{"condition": "or", "conditions": list(conds.values())}]} if conds else None
        sw_opts = [(mo, "mdi:music-box-multiple-outline")] + ([(opt_of(TVP), "mdi:television")] if TV else []) + ([(opt_of(ATVP), "mdi:set-top-box")] if ATV else [])

        def switcher(inside=True, hide=mo, mid=False):
            def chip(o, ic): return {"type": "template", "icon": ic, "content": "", "tap_action": {"action": "perform-action", "perform_action": "input_select.select_option", "target": {"entity_id": SEL}, "data": {"option": o}}}
            sw = {"type": "custom:mushroom-chips-card", "alignment": "end", "chips": [chip(o, i) for o, i in sw_opts if o != hide]}
            if inside: sw["card_mod"] = {"style": ":host{position:absolute !important;" + ("top:50%;transform:translateY(-50%)" if mid else "top:86px") + ";right:8px;left:auto;width:auto;z-index:3;display:block} ha-card{background:transparent !important;border:none !important;box-shadow:none !important;--chip-background:rgba(var(--rgb-card-background-color, 28, 28, 28), .72)}"}
            else: sw["grid_options"] = {"columns": 12}
            return sw

        def tvctl(c):
            return {"type": "custom:mushroom-chips-card", "alignment": "start", "chips": [{"type": "template", "icon": "mdi:power", "icon_color": "{{ 'red' if is_state('%s','off') else '' }}" % c, "tap_action": {"action": "perform-action", "perform_action": "media_player.toggle", "target": {"entity_id": c}}}],
                    "card_mod": {"style": ":host{position:absolute !important;top:86px;right:100px;left:auto;width:auto;z-index:3;display:block} ha-card{background:transparent !important;border:none !important;box-shadow:none !important;--chip-background:rgba(var(--rgb-card-background-color, 28, 28, 28), .72)}"}}

        def boxed(card, hide, player=False):
            return {"type": "vertical-stack", "cards": [card] + ([tvctl(card["entity"])] if player and card["entity"] == TV else []) + ([vol_badge(card["entity"], "tr")] if player else []) + [switcher(True, hide, not player)], "card_mod": {"style": NOGAP + (" #root > hui-card:first-child{display:block;min-height:141px;border-radius:var(--ha-card-border-radius,12px);background:#2a2a2e;background:var(--glass-media-fallback,light-dark(#e4e4e8,#2a2a2e))}" if player else "")}}
        slides = []
        if not sonos_only:
            if ATV and "atv" in conds: slides.append((opt_of(ATVP), [{"type": "conditional", "conditions": [conds["atv"]], "card": boxed(remote(ATVP), opt_of(ATVP), True), "grid_options": {"columns": 12}}]))
            if TV and "tv" in conds: slides.append((opt_of(TVP), [{"type": "conditional", "conditions": [conds["tv"]], "card": boxed(remote(TVP), opt_of(TVP), True), "grid_options": {"columns": 12}}]))
        has_sw = bool(slides) or (sonos_only and False)
        inside = ([grp_card(W, "top:86px;right:8px;left:auto")] + sonos_inputs(W, "top:86px;right:54px;left:auto")[:1] if (sonos_only or not has_sw) else None)
        music = sonos_home(W, base + ([] if sonos_only or not notSwitched else [notSwitched]), notap=notap, slide=not sonos_only, inside=inside or [
            {"type": "conditional", "conditions": [uOK], "card": switcher()},
            {"type": "conditional", "conditions": [uOK], "card": grp_card(W, "top:86px;right:104px;left:auto")},
            {"type": "conditional", "conditions": [{"condition": "not", "conditions": [uOK]}], "card": grp_card(W, "top:86px;right:8px;left:auto")},
            *([{"type": "conditional", "conditions": [uOK], "card": sonos_inputs(W, "top:86px;right:150px;left:auto")[0]},
               {"type": "conditional", "conditions": [{"condition": "not", "conditions": [uOK]}], "card": sonos_inputs(W, "top:86px;right:54px;left:auto")[0]}] if sonos_inputs(W, "") else [])])
        if sonos_only or not slides or not SEL: return music
        order = {opt_of(players[e]): i for i, e in enumerate(cfg["players"])}
        allsl = sorted([(mo, music)] + slides, key=lambda s: order.get(s[0], 99))
        sl = []
        for o, cards in allsl:
            s = {"option": o, "cards": cards}
            if cards and all(c.get("type") == "conditional" for c in cards): s["when"] = [{"condition": "or", "conditions": [{"condition": "and", "conditions": c["conditions"]} for c in cards]}]
            sl.append(s)
        # Sonos is the fallback within the carousel. Keep the wrapper visible while the slides switch.
        car = {"type": "custom:media-carousel", "entity": SEL, "slides": sl, "gap": 0, "grid_options": {"columns": 12}, **({"loop": False} if cfg.get("loop") is False else {}), **({"visibility": list(base)} if base else {})}
        rules = []   # on load: playing Apple TV, playing music (not the TV input), TV with own content, paused Apple TV, else music
        if ATV: rules.append({"option": opt_of(ATVP), "when": [{"condition": "state", "entity": ATV, "state": "playing"}]})
        rules.append({"option": mo, "when": [{"condition": "state", "entity": WS, "state": "playing"}] + ([{"condition": "state", "entity": WS, "attribute": "source", "state_not": players[W]["input"]["source"]}] if (players[W].get("input") or {}).get("source") else [])})
        if TV: rules.append({"option": opt_of(TVP), "when": [{"condition": "state", "entity": TV, "state_not": NOT_ON}, {"condition": "state", "entity": TV, "attribute": "source", "state_not": [TVP.get("atv_source") or "ATV", ""]}]})
        if ATV: rules.append({"option": opt_of(ATVP), "when": [{"condition": "state", "entity": ATV, "state": "paused"}]})
        rules.append({"option": mo})
        car["on_load"] = rules
        return [car]

    def player_cards(c, notap=False, slide=False, k=0):   # one player's own card(s), as in a room; k = switch chips the carousel puts in the button row
        p = players.get(c, {})
        if p.get("type") == "music": return sonos_home(c, notap=notap, slide=slide, **sonos_kw(c, k))
        if p.get("type") == "homepod": return [homepod_card(c, popup=not notap, slide=slide, k=k)]
        if p.get("type") in ("tv", "apple_tv"): return [{"type": "vertical-stack", "cards": [remote(p), vol_badge(c, "tr")], "grid_options": {"columns": 12}, "card_mod": {"style": NOGAP}}]   # the TV / Apple TV card with its volume chip (its Volume control)
        return [media_card(c)]

    def media_card(c):   # a player with no kind of its own: our advanced-media-card works on any media_player (a TV / Apple TV: tap opens its remote)
        p = players.get(c, {})
        tap = {"action": "navigate", "navigation_path": "#" + remote_hash(p) + "-home"} if p.get("type") in ("tv", "apple_tv") else {"action": "none"}
        return dict(sp_card(c, tap, {"action": "none"}), grid_options={"columns": 12})

    def any_carousel(cfg, base=(), notap=False):   # any players: one slide each; a select helper (synced) or the carousel's own state
        ps = cfg["players"]
        if len(ps) < 2 and not cfg.get("multi"): return [dict(c, visibility=list(base)) if base else c for c in player_cards(ps[0], notap)] if ps else []
        S = cfg.get("select_entity") if cfg["behaviour"] == "select" else None
        names = (st.get(S, {}).get("attributes", {}).get("options") or []) if S else []
        def opt(e):
            if not S: return e
            p = players.get(e, {}); nm = (p.get("name") or fname(e) or "").lower()
            return p.get("option") or next((o for o in names if str(o).lower() in (nm, e.split(".")[1])), None) or p.get("name") or fname(e) or e
        if names and any(str(opt(e)) not in map(str, names) for e in ps): S = None   # a player without its own option: the carousel's own state, never an invalid select_option
        icon = {"music": "mdi:music-box-multiple-outline", "homepod": "mdi:speaker", "tv": "mdi:television", "apple_tv": "mdi:apple"}   # the Apple TV: the Apple logo (owner 2026-12-10)
        order = {"music": 0, "homepod": 1, "tv": 2, "apple_tv": 3}
        def others_of(e): return sorted((x for x in ps if x != e), key=lambda x: order.get(players.get(x, {}).get("type"), 4))
        def switch(e):   # chips to jump to the other players of this carousel, at the right end of the button row (the carousel catches fire-dom-event media_carousel: no select helper needed)
            others = others_of(e)
            if not others: return []
            return [{"type": "custom:mushroom-chips-card", "alignment": "end", "chips": [{"type": "template", "icon": icon.get(players.get(x, {}).get("type"), "mdi:play-circle-outline"), "content": "",
                     "tap_action": {"action": "fire-dom-event", "media_carousel": str(opt(x))}} for x in others], "card_mod": {"style": ":host{position:absolute !important;top:86px;right:8px;left:auto;bottom:auto" + CHIP_POS_CSS}}]
        car = {"type": "custom:media-carousel", **({"entity": S} if S else {}), "slides": [{"option": opt(e), "cards": player_cards(e, True, True, len(others_of(e))) + switch(e)} for e in ps], "gap": 0, "grid_options": {"columns": 12}, **({"loop": False} if cfg.get("loop") is False else {})}
        if cfg["behaviour"] == "manual": car["on_load"] = [{"option": opt(cfg["main"])}]
        else:
            tvs = [x for x in ps if players.get(x, {}).get("type") == "tv"]; scr = [x for x in ps if players.get(x, {}).get("type") in ("tv", "apple_tv")]
            tv_on = [shown_cond(cfg["main"], False), {"condition": "or", "conditions": [{"condition": "state", "entity": t, "state_not": ["off", "unavailable", "unknown"]} for t in tvs]}] if tvs and cfg["main"] not in scr else []
            car["on_load"] = ([{"option": opt(e), "when": [{"condition": "state", "entity": twin(e), "state": "playing"}]} for e in [cfg["main"]] + [x for x in ps if x != cfg["main"]]]
                              + ([{"option": opt(e), "when": tv_on + [{"condition": "state", "entity": e, "state_not": ["unavailable", "unknown"]}]} for e in scr] if tv_on else [])   # the TV is on and the music plays nothing: the TV or the Apple TV, whichever is higher in the carousel
                              + [{"option": opt(cfg["main"])}])
        if base: car["visibility"] = list(base)
        return [car]

    def user_conds():   # (inW, uOK): Auto picks TV / Apple TV only in the carousel's room (or without own location); uOK = users that get the TV / Apple TV switch
        rm = areas.get(proom(MAIN), {}).get("name")
        inW = ({"condition": "or", "conditions": [{"condition": "state", "entity": DEV_AREA, "state": rm}, {"condition": "state", "entity": DEV_AREA, "state": NO_AREA}]}
               if DEV_AREA and rm else {"condition": "screen", "media_query": "(min-width: 0px)"})
        su = M.get("switch_users") or []
        uOK = {"condition": "or", "conditions": [{"condition": "user", "users": [u]} for u in su]} if su else {"condition": "screen", "media_query": "(min-width: 0px)"}
        return inW, uOK

    def home_players():   # location players (device in their areas), takeover player (plays while the main one is idle), carousel, per-user players
        out = []; eet = []
        if DEV_AREA:
            for p in MUSIC:
                # An old entity ID cannot replace the Home carousel. Keep the saved assignment.
                if p["entity"] == MAIN or p["entity"] not in st or not p.get("location_areas"): continue
                cond = [{"condition": "state", "entity": DEV_AREA, "state": [areas.get(a, {}).get("name", a) for a in p["location_areas"]]}]
                eet.append({"condition": "and", "conditions": cond})
                out += sonos_home(p["entity"], cond, **sonos_kw(p["entity"]))
        takes = []   # players on Home that take the carousel's place while they play and nothing of the Home carousel plays or is on; the first one playing wins
        if MAIN:
            idle = [shown_cond(MAIN, False)]
            for e in HOMEC["players"]:
                if e == MAIN: continue
                if players.get(e, {}).get("type") == "tv": idle.append({"condition": "state", "entity": e, "state": ["off", "standby", "unavailable", "unknown"]})
                else: idle.append({"condition": "state", "entity": twin(e), "state_not": ["playing", "paused"]})
            earlier = []
            elig = set(M.get("home_eligible") or [])   # Players on Home (automatic: the ground floor): one of them that plays takes the carousel's place while the carousel's room is idle
            for tp in [p for p in M["players"] if p["entity"] in elig and p["entity"] not in HOMEC["players"] and p.get("type") in ("music", "homepod")]:
                e = tp["entity"]; mine = [{"condition": "state", "entity": twin(e), "state": "playing"}]
                cond = ([{"condition": "not", "conditions": [{"condition": "or", "conditions": eet}]}] if eet else []) + idle + mine + ([{"condition": "not", "conditions": [{"condition": "or", "conditions": earlier}]}] if earlier else [])
                if tp["type"] == "music": out += sonos_home(e, cond, **sonos_kw(e))
                else: out.append({"type": "conditional", "conditions": cond, "card": homepod_card(e), "grid_options": {"columns": 12}})
                takes.append({"condition": "and", "conditions": idle + mine}); earlier += mine
        if MAIN:
            ors = eet + takes
            base = [{"condition": "not", "conditions": [{"condition": "or", "conditions": ors}]}] if ors else []
            inW, uOK = user_conds()
            car = carousel(base, inW, uOK)
            out += car
        return out

    def sonos_popups():
        out = []
        for p in MUSIC:
            c = p["entity"]
            if c == MAIN: body = carousel([], *user_conds(), notap=True, sonos_only=True)
            elif p.get("popup_chips_right"): body = sonos_home(c, notap=True, inside=[grp_card(c, "top:86px;right:8px;left:auto")] + sonos_inputs(c, "top:86px;right:54px;left:auto")[:1])
            else: body = sonos_home(c, notap=True, **sonos_kw(c))
            out.append({"type": "custom:popup-card", "card_type": "pop-up", "hash": "#" + p["hash"], "name": pname_(c), "icon": "mdi:speaker", "full_width_on_mobile": True,
                        "cards": [*body, *([favourites(c)] if can_browse(c) else []), {"type": "custom:popup-swipe", "hash": "#" + p["hash"], **({} if c == MAIN else {"swap": False}), "grid_options": {"columns": 12}}], "grid_options": {"columns": 12}})
        return out

    def player_remote_popups():   # a carousel slide's tap target: that player's favourites page, without the player card repeated on top
        return [{"type": "custom:popup-card", "card_type": "pop-up", "hash": "#" + p["hash"] + "-remote", "name": p.get("popup_name") or pname_(p["entity"]), "icon": "mdi:apple" if p.get("type") == "homepod" else "mdi:speaker", "full_width_on_mobile": True,
                 "cards": [favourites(p["entity"])] if can_browse(p["entity"]) else sonos_home(p["entity"], notap=True), "grid_options": {"columns": 12}} for p in MUSIC + HOMEPODS]

    def homepod_popups():
        return [{"type": "custom:popup-card", "card_type": "pop-up", "hash": "#" + p["hash"], "name": p.get("popup_name") or (pname_(p["entity"]) + " HomePod"), "icon": "mdi:apple", "full_width_on_mobile": True,
                 "cards": [homepod_card(p["entity"], False), favourites(p["entity"])], "grid_options": {"columns": 12}} for p in HOMEPODS]

    ATV_LOOK = {"player_buttons": True, "logo_text": "tv", "app_names": False, "source_rows": 4, "pad_ratio": 1.15, "side_padding": 0, "top_padding": 0, "bottom_padding": 0}   # the Apple TV remote's look: skip / info buttons on the pad, "tv" after the logo, app tiles without names (up to 4 rows), edge to edge in the pop-up (the pop-up keeps its own margin)

    def remote_popups():
        out = []
        for p in [x for x in M["players"] if x["type"] in ("tv", "apple_tv")]:   # every TV / Apple TV: its own remote
            h = remote_hash(p); back_room = proom(p["entity"])
            for hh, back in ((h, {"back": "#" + slug(back_room)} if back_room in R else {}), (h + "-home", {})):
                plat = registry_map_cached(snap).get(p["entity"], {}).get("platform")
                plats = {x.get("platform") for x in registry_map_cached(snap).values()}   # the touchpad cards load only with their integration (bundle.NEEDS): without it they show "Configuration error"
                webos = "webostv" in plats and ((p.get("remote") == "webos") or (p.get("remote") != "generic" and plat == "webostv"))   # LG webOS: touchpad card; every other TV: the generic remote
                card = ({"type": "custom:yadash-webos-touchpad", "entity": p["entity"], "live_tv": bool(p.get("live_tv")), "source_rows": 1, "inputs": [], "source_order": p.get("source_order") or [], "tv_controls": p.get("tv_controls") or "never", "side_padding": 0, "top_padding": 0, "bottom_padding": 0, "style": "transparent", "pad_ratio": 1.15, "pad_extra": 56, **{k: p[k] for k in ("hide_sources", "pointer_speed", "volume_entity") if p.get(k)}, "side_port": int(G["side_port"]) if G.get("side_channel") else 0}   # the player dialog's remote options: only what was changed
                        if p["type"] == "tv" and webos else
                        {"type": "custom:tv-remote-card", "entity": p["entity"], "style": "transparent"} if p["type"] == "tv" else
                        {"type": "custom:atv-touchpad", "entity": p["entity"], "style": "transparent", **ATV_LOOK, **{k: p.get(k) or d for k, d in (("volume_row", "top"), ("power_position", "bottom"), ("nav_order", "home,back,play"))}, **{k: p[k] for k in ("volume_entity", "mute_entity") if p.get(k)}, **({"mute_button": False} if p.get("mute_button") is False else {})})   # the player dialog's layout (default: volume row on top with power at its end, home first)
                card = {**card, **(p.get("remote_card") or {})}
                if card.get("type") == "custom:webos-touchpad":
                    card["type"] = "custom:yadash-webos-touchpad"
                if card.get("type") == "custom:yadash-webos-touchpad" and "webostv" not in plats: card = {"type": "custom:tv-remote-card", "entity": p["entity"], "style": "transparent"}
                if card.get("type") == "custom:atv-touchpad" and "apple_tv" not in plats:   # no Apple TV integration: one clear line instead of the touchpad
                    card = {"type": "markdown", "content": "This remote needs the Apple TV integration in Home Assistant."}
                out.append({"type": "custom:popup-card", "card_type": "pop-up", "hash": "#" + hh, "name": ("TV remote" if p["type"] == "tv" else "Apple TV remote") if h in ("remote-tv", "remote-atv") else (p.get("popup_name") or ((p.get("name") or fname(p["entity"]) or pname_(p["entity"])) + " remote")), "icon": "mdi:television-classic" if p["type"] == "tv" else "mdi:apple", "full_width_on_mobile": True, "margin_top_mobile": "-80px", **back, "cards": [card], "grid_options": {"columns": 12}})
        return out

    # ---------- room pop-ups ----------
    HOME_CLIMATE = set(([CLIM["main"]] if CLIM.get("main") else []) + [a["entity"] for a in CLIM.get("acs") or []]) | CAR_CLIMATE
    ALWAYS = {"condition": "screen", "media_query": "(min-width: 0px)"}

    def has_color(e):   # a light with colour (rgb, hs, xy ...): its slider gets a palette button
        return bool(set(st.get(e, {}).get("attributes", {}).get("supported_color_modes") or []) & {"hs", "xy", "rgb", "rgbw", "rgbww"})

    def color_popup(rid, L, hash_=None, name=None, back=None):   # the YADASH colour pop-up of light L (default: the room's main light, #<rid>-color)
        def one(kind, ic):   # one slider per kind (brightness, white, color); no name or state line, like the Mushroom sliders it replaces
            c = dict(BB.light_slider(L, name=" ", power=False, slider_type=kind, icon=ic), show_name=False, show_state=False, grid_options={"columns": 12, "rows": 1})
            c.pop("state_content", None)   # Bubble shows state_content even with show_state false
            return c
        def chip(name, ic, col, data, hold=None): return {"type": "template", "icon": ic, "icon_color": col, "content": name, "tap_action": {"action": "perform-action", "perform_action": "light.turn_on", "target": {"entity_id": L}, "data": data}, **({"hold_action": hold} if hold else {})}
        def dot_ev(op, i=None): return {"action": "fire-dom-event", "yadash_color": {"op": op, "entity": L, **({"index": i} if i is not None else {})}}   # frontend/yadash-b-color-dots.js
        presets = G.get("color_presets") or []
        whites = [c for c in presets if is_white_preset(c)]; dots = [c for c in presets if not is_white_preset(c)][:MAX_COLOR_DOTS]
        exact = lambda c: "#%02x%02x%02x" % tuple(max(0, min(255, int(x))) for x in c["data"]["rgb_color"][:3]) if isinstance((c.get("data") or {}).get("rgb_color"), list) and len(c["data"]["rgb_color"]) >= 3 else c["color"]   # a dot shows the exact colour a tap sends (never the theme's softened named colour)
        row2 = [chip("", c["icon"], exact(c), c["data"], hold=dot_ev("save", i)) for i, c in enumerate(dots)]   # a hold saves the light's colour into the dot
        if len(dots) < MAX_COLOR_DOTS: row2.append({"type": "template", "icon": "mdi:plus", "content": "", "tap_action": dot_ev("add")})   # adds the light's colour as a new dot
        n2 = -(-len(row2) // 7) if row2 else 0; per = -(-len(row2) // n2) if n2 else 0   # the colours on one row, or two near-equal rows (at most 7 a row: a phone)
        sizes = [len(whites)] + [min(per, len(row2) - k * per) for k in range(n2)]
        chips = dict(BB.chips_row([chip(c.get("name", ""), c["icon"], c["color"], c["data"]) for c in whites] + row2, align="center", sizes=sizes)); chips["grid_options"] = {"columns": 12, **chips["grid_options"]}
        return {"type": "custom:popup-card", "card_type": "pop-up", "hash": hash_ or f"#{rid}-color", "name": name or rname(rid) + " " + G["text_colour"], "icon": "mdi:palette", "show_header": True, "full_width_on_mobile": True, "back": back or "#" + slug(rid),
                "cards": [one("brightness", "mdi:brightness-6"), one("white_temp", "mdi:thermometer"), one("hue", "mdi:palette")] + [chips], "grid_options": {"columns": 12}}

    COLOR_POPS: dict = {}   # rid -> {hash: colour pop-up} of the lights other than the main light (made by color_nav, placed next to the room pop-up)

    def color_nav(rid, e, back=None):   # the palette button of light e: its YADASH colour pop-up (never HA's more-info); None for a light without colour
        if not has_color(e): return None
        if e == master_of(rid): return {"action": "navigate", "navigation_path": f"#{rid}-color"}   # made with the room's light cards
        h = f"#{rid}-color-" + e.split(".", 1)[1].replace("_", "-")
        COLOR_POPS.setdefault(rid, {}).setdefault(h, color_popup(rid, e, hash_=h, name=strip_room(rid, fname(e)) or fname(e), back=back))
        return {"action": "navigate", "navigation_path": h}

    def room_cards(rid):
        r = rooms[rid]; RO = R[rid]; cards = []
        L = r["light"]; Gs = r["light_group"]; master = master_of(rid)
        FEAT = list(dict.fromkeys(l for l in RO.get("featured_lights") or [] if l in st and l != master))
        def feat_cards(l): return [{"type": "custom:mushroom-template-card", "entity": l, "icon": "{{ 'mdi:lightbulb-on' if is_state(entity,'on') else 'mdi:lightbulb-off-outline' }}", "icon_color": "{{ 'amber' if is_state(entity,'on') else 'disabled' }}", "layout": "vertical", "fill_container": True, "tap_action": {"action": "toggle"}, "grid_options": {"columns": 2, "rows": 1}}, {"type": "custom:mushroom-light-card", "entity": l, "primary_info": "none", "secondary_info": "none", "show_brightness_control": True, "use_light_color": True, "collapsible_controls": False, "layout": "horizontal", "fill_container": True, **({"tap_action": {"action": "more-info"}} if isinstance((st.get(l) or {}).get("attributes", {}).get("entity_id"), list) else {}), "grid_options": {"columns": 10, "rows": 1}}]   # a featured light group: its icon shows the members (more-info), a single light toggles
        SO = [e for e in dict.fromkeys(RO.get("slider_order") or []) if e == master or e in FEAT]   # the light sliders (main + featured) in an order of their own (edit mode drag); unset = main first, featured after
        if master:
            mc = []
            mc.append({"type": "custom:mushroom-template-card", "entity": master, "icon": "{{ 'mdi:lightbulb-on' if is_state(entity,'on') else 'mdi:lightbulb-off-outline' }}", "icon_color": "{{ 'amber' if is_state(entity,'on') else 'disabled' }}", "layout": "vertical", "fill_container": True, "tap_action": {"action": "toggle"}, "grid_options": {"columns": 2, "rows": 1}})
            sl = {"type": "custom:mushroom-light-card", "entity": master, "primary_info": "none", "secondary_info": "none", "show_brightness_control": True, "use_light_color": True, "collapsible_controls": False, "layout": "horizontal", "fill_container": True,
                  "tap_action": {"action": "navigate", "navigation_path": f"#{rid}-lights"} if Gs else {"action": "more-info"}, "icon_tap_action": {"action": "toggle"}, "grid_options": {"columns": 10, "rows": 1}}   # the icon shows the members: the lights pop-up (made only when the room has light groups), else HA's more-info (a group lists its members there)
            sl["hold_action"] = {"action": "navigate", "navigation_path": f"#{rid}-color"}
            mc.append(sl)
            mc.append(color_popup(rid, master, name=strip_room(rid, fname(master)) or fname(master)))   # titled with the light's name, like the other colour pop-ups
            ROOM_LISTS.setdefault(rid, {})["sliders"] = SO + [x for x in [master] + FEAT if x not in SO]
            if SO:
                blocks = {master: mc, **{l: feat_cards(l) for l in FEAT}}
                for e in SO + [x for x in [master] + FEAT if x not in SO]: cards += blocks[e]
            else: cards += mc
        else:
            L = L + [l for l in FEAT if l not in L]
            LO = [e for e in dict.fromkeys(RO.get("slider_order") or []) if e in L]   # no main group: the sliders in the order of an edit mode drag too (owner 2026-12-11: a drag lifted the whole Lights group)
            L = LO + [l for l in L if l not in LO]
            if len(L) > 1: ROOM_LISTS.setdefault(rid, {})["sliders"] = list(L)
            for l in L: cards += feat_cards(l)   # no main group: each light gets its own YADASH light slider (the pair becomes one slider in room_popups)
        BL = (RO.get("blinds") or {}).get("windows") or []
        if BL:
            cards.append({"type": "custom:blind-panels-card", "windows": [{"name": w["name"], "entity_top": w["top"], "entity_bottom": w["bottom"], "navigation_path": "#blind-" + w["key"]} for w in BL],
                          "scenes": [{"entity": s["entity"], "name": s["name"]} for s in (RO["blinds"].get("scenes") or [])], "grid_options": {"columns": 12}})
            for w in BL:
                full = {"type": "custom:blind-dual-card", "name": w["name"], "entity_top": w["top"], "entity_bottom": w["bottom"], "group": [{"entity_top": w2["top"], "entity_bottom": w2["bottom"]} for w2 in BL if w2["key"] != w["key"]]}
                cards.append({"type": "custom:popup-card", "card_type": "pop-up", "hash": "#blind-" + w["key"], "name": w["name"] + " " + G["text_blind"], "icon": "mdi:blinds", "full_width_on_mobile": True, "back": "#" + slug(rid), "cards": [full], "grid_options": {"columns": 12}})
        blind_covers = {w[k] for w in BL for k in ("top", "bottom")}
        if master and not SO:
            for l in FEAT: cards += feat_cards(l)
        for c in r["cover"]:
            if c in blind_covers: continue
            fn = fname(c)
            cards.append({"type": "tile", "entity": c, "name": (rname(rid) + " " + G["text_blind"] if fn == "Position" else fn), "state_content": ["state", "current_position"],
                          "tap_action": {"action": "more-info"}, "icon_tap_action": {"action": "more-info"}, "features": [{"type": "cover-open-close"}], "features_position": "inline", "grid_options": {"columns": 12}})   # no slider (owner): the position is in the text, up / stop / down in one track (glass.js)
        for c in [x for x in r["climate"] if x not in (CAR_CLIMATE if G.get("home_items_in_rooms") else HOME_CLIMATE)]: cards.append(dict(BB.climate(c), grid_options={"columns": 12}))
        rank = {p["entity"]: i for i, p in enumerate(M["players"])}
        car = room_carousel(M, HOMEC, MP_ALL.get(rid, r["media_player"]), RO.get("carousel")); done = False
        def rtts(c, hint):   # the room's talk field after its player: room settings first (show_tts, tts_hint, tts_players), then the player's
            if RO.get("show_tts") is False or not (RO.get("tts_players") or tts_available(snap)): return []   # no TTS set up: no talk field unless the room names its players
            pl = [x for x in (RO.get("tts_players") or tts_players_of(snap, [c])) if x not in HID]   # excluded / hidden players get no talk field
            return [tts_pill(pl, RO.get("tts_hint") or hint, "margin-top:0;margin-bottom:0")] if pl else []
        def car_cards():
            c = car["main"]; p = players.get(c, {})
            hint = G["text_say_in"].replace("{room}", rname(rid).lower())
            body = carousel([], ALWAYS, ALWAYS, cfg=car)
            if p.get("type") == "homepod": return rtts(c, G["text_say_to"].format(name=pname_(c))) + body
            if p.get("type") == "music": return body + rtts(c, hint)
            alt = next(iter(tts_players_of(snap, [x for x in car["players"] if players.get(x, {}).get("type") in ("music", "homepod")])), None)   # main is a TV: the first speaker of the carousel
            return body + (rtts(alt, G["text_say_in"].replace("{room}", rname(rid).lower())) if alt else [])
        _own = [e for e in ((RO.get("carousel") or {}).get("players") or []) if e and e not in HID]   # the room's stored player list (its Media players dialog): also one player, also from another room
        for c in (_own if _own and not car else sorted(r["media_player"], key=lambda m: rank.get(m, 99))):
            p = players.get(c, {})
            hint = G["text_say_in"].replace("{room}", rname(rid).lower())
            if car and c in car["players"]:
                if not done: cards += car_cards(); done = True
                continue
            if p.get("type") == "music":
                cards += sonos_home(c, **sonos_kw(c)) + rtts(c, hint); continue
            if p.get("type") == "homepod":
                cards += rtts(c, G["text_say_to"].format(name=pname_(c))) + [homepod_card(c)]; continue
            cards.append(media_card(c))
        if car and not done: cards += car_cards()
        for c in r["vacuum"]:   # a tile with one track: play / pause, dock, and the cleaning mode list when the vacuum has a mode select on its device (else locate)
            mode = vac_mode_entity(c)
            cards.append({"type": "tile", "entity": c, "state_content": ["state", "battery_level"], "tap_action": {"action": "more-info"}, "icon_tap_action": {"action": "more-info"},
                          "features": [{"type": "custom:yadash-vacuum-feature", **({"mode_entity": mode} if mode else {})}], "features_position": "inline", "grid_options": {"columns": 12}})
        for c in r["lock"]: cards.append({"type": "tile", "entity": c, "name": fname(c), "features": [{"type": "lock-commands"}], "features_position": "inline", "tap_action": {"action": "more-info"}, "grid_options": {"columns": 12}})   # a full-width tile: a half-width mushroom lock card cut the name to one letter
        for c in r["fan"]: cards.append(dict(BB.fan_slider(c, color=BB.color_expr(oncol("fan")), glow=glow_k()), grid_options={"columns": 6}))   # in the fan color (Settings > Colors)
        for c in r["humidifier"]: cards.append(dict(BB.climate(c), grid_options={"columns": 12}))
        for c in r["water_heater"] + r["valve"] + r["safety"]: cards.append({"type": "tile", "entity": c, "tap_action": {"action": "more-info"}, "hold_action": {"action": "more-info"}, "grid_options": {"columns": 6}})
        if r["scene"]:   # the room's scenes and scripts: one row of chips, a tap runs it
            row = BB.chips_row([{"type": "entity", "entity": s, "content_info": "name", "name": scene_name(rid, fname(s)), "tap_action": {"action": "perform-action", "perform_action": s.split(".")[0] + ".turn_on", "target": {"entity_id": s}}, "hold_action": {"action": "more-info"}} for s in r["scene"]], align="start", wrap=True)   # one row that wraps: a wide screen shows one line, a phone as many as it needs
            cards.append(dict(row, grid_options={"columns": 12, **row["grid_options"]}))
        gks = iter(k for k, _ in group_keys(RO.get("extra_cards"))); gk = None
        for c in RO.get("extra_cards") or []:
            if c.get("type") == "heading": gk = next(gks, None)   # a heading of your own starts a group (a part of the pop-up of its own)
            cards.append(dict(copy.deepcopy(c), _own=True, grid_options=c.get("grid_options", {"columns": 12 if c.get("type") in ("custom:camera-snapshot-card", "heading") else 6}), **({"_xg": gk} if gk else {}), **({"_keep_grid": True} if c.get("grid_options") and c.get("type") != "heading" else {})))   # a size set in the editor (grid_options) is kept
        if not any("camera" in str(c.get("type", "")) for c in RO.get("extra_cards") or []):   # a camera card of your own replaces the auto-detected cameras (as camera_card did)
            for c in r["camera"]: cards.append({"type": "picture-entity", "entity": c, "camera_view": "live", "show_state": False, "show_name": False, "grid_options": {"columns": 12}, "_cam": True})
        for m in ([x for x in RO["motion"] if x in st] if RO.get("motion") is not None else [x for x in r["motion"] if x not in (RO.get("popup_motion") or [])]): cards.append(dict(BB.button(m, state="state", color="{{ '%s' if is_state(entity,'on') else 'blue' }}" % oncol("motion"), extra_css=BB.glow_bubble(BB.color_expr(oncol("motion")), glow_k())), grid_options={"columns": 6}))   # motion: amber with a glow while detected
        for m in (RO.get("popup_motion") or []) if RO.get("motion") is None else []: cards.append({"type": "tile", "entity": m, "name": {"type": "entity"}, "color": "blue", "tap_action": {"action": "more-info"}, "hold_action": {"action": "more-info"}, "grid_options": {"columns": 6}, "_keep_grid": True})
        if master and Gs:
            ids = [l for l in st[master]["attributes"].get("entity_id") or [] if l in st] or [l for l in r["light"] + [g for g in Gs if g != master]]   # every light of the group (featured ones too)
            MODCSS = "#root {\n  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)) !important;\n}\n"
            def lcard(l): return BB.light_slider(l, tap={"action": "more-info"}, color=color_nav(rid, l, back=f"#{rid}-lights"))
            def mk(ls): return {"type": "grid", "columns": 2, "square": False, "cards": [lcard(l) for l in ls], "card_mod": {"style": MODCSS}}
            SUB = RO.get("light_subgroups") or []
            parts = [mk([l for l in ids if not any(s["match"] in l for s in SUB)])]
            for s in SUB:
                parts.append({"type": "heading", "heading": s["title"], "heading_style": "subtitle", "icon": s.get("icon") or "mdi:lightbulb-group"})
                parts.append(mk([l for l in ids if s["match"] in l]))
            cards.append({"type": "custom:popup-card", "card_type": "pop-up", "hash": f"#{rid}-lights", "name": rname(rid) + " " + G["text_lights_lower"], "icon": icon(rid), "entity": master, "full_width_on_mobile": True, "cards": parts, "grid_options": {"columns": 12}})
        isl = lambda c: c.get("type") == "custom:mushroom-light-card" or (c.get("type") == "custom:mushroom-template-card" and "lightbulb" in str(c.get("icon", "")))
        return [c for c in cards if not isl(c)] + [c for c in cards if isl(c)]

    ROOM_PARTS = {}
    EV_COST = {"energy": sorted({ch["energy"] for ch in detect_chargers(snap) if ch.get("energy")}), "price": (H.get("power") or {}).get("price")}   # the EV charge cost sensor (sensor.py): the chargers' energy meters and the price sensor
    EVC = "sensor.yadash_ev_charge_cost" if EV_COST["energy"] and EV_COST["price"] else None   # the EV card shows its session, today and month
    TOP_HIDDEN: list = []   # Top consumers in Power: the sensors left out (by themselves or ignored), for the settings of the Top consumers card; nothing else leaves them out
    POWER_TOTAL = []   # rooms where the Total graph can show (2+ power sensors): Settings > Hidden items lists them while it is off
    EMPTY_ROOMS = {}   # room -> notice: its pop-up has nothing to show (at most the quiet alert list): the room tile shows the notice on a tap instead (not in edit mode)

    def room_popups(rid):
        RO = R[rid]
        cards = room_cards(rid)
        # User pop-ups stay in their parent until separate_popups handles IDs, visibility and duplicate hashes.
        def generated_popup(c):
            return c.get("card_type") == "pop-up" and not c.get("_own")
        nested = [c for c in cards if generated_popup(c)]
        items = [c for c in cards if not generated_popup(c)]
        DO = RO.get("devices_order") or []   # the device tiles of different kinds, in an order of their own (edit mode drag): they exchange their own places only
        if DO:
            at_ = [j for j, c in enumerate(items) if c.get("entity") in DO and not c.get("_xg")]
            for j, c in zip(at_, sorted((items[j] for j in at_), key=lambda c: DO.index(c["entity"]))): items[j] = c
        OP = RO.get("own_place") or {}   # rooms.<r>.own_place[yadash_id] = {part, ref, after}: a card of your own dropped among the room's cards in edit mode (placed below, once all cards are there)
        MOD = "#root {\n  grid-template-columns: repeat(3, minmax(0, 1fr)) !important;\n}\n@media (max-width: 600px) {\n  #root { grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)) !important; }\n}\n"
        MOD2 = MOD + "@media (max-width: 600px) {\n  #root { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }\n}\n@media (orientation: landscape) and (max-height: 500px) {\n  #root { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; }\n}\n"
        out = []; i = 0
        def go(c): return c.get("grid_options", {}).get("columns")
        def _ocols(c):
            try: return int(go(c))
            except (TypeError, ValueError): return 12   # "full" or nothing: the whole row
        own_cell = lambda c: c.get("_keep_grid") and 1 <= _ocols(c) < 12 and "rows" not in c.get("grid_options", {}) and c.get("type") != "custom:camera-snapshot-card"   # a card of your own the editor made narrower than the row (no height of its own: a grid cell has none; a camera card keeps its place in the pop-up's 12 columns)
        cell = lambda c: go(c) == 6 or own_cell(c)   # a cell of a tile grid: the default size, or such a card of your own
        def clean(c):
            c = copy.deepcopy(c); c.pop("_xg", None)
            if c.get("type") == "custom:media-carousel":   # in a room: the slides' cards fill the carousel, no own grid options
                for s_ in c.get("slides", []):
                    for x in s_.get("cards", []): x.pop("grid_options", None)
            elif c.get("type") not in ("custom:blind-panels-card",) and c is not None and not c.get("_keep_grid") and not (c.get("card_type") == "sub-buttons" and (c.get("grid_options") or {}).get("rows", 1) > 1): c.pop("grid_options", None)   # a chips row of 2 rows (scenes) keeps its rows: else Bubble makes it 1 row high and the top row covers the talk field above (owner 2026-12-17)
            if own_cell(c): c["_own_cols"] = _ocols(c)   # a card of your own with a size set in the editor (columns of 12): it spans that many cells of the tile grid (below)
            if c.pop("_keep_grid", None) and c.get("type") == "tile": c["_keep"] = True
            return c
        while i < len(items):
            c = items[i]; xg = c.get("_xg"); n0 = len(out)
            if go(c) == 2 and not c.get("_keep_grid") and i + 1 < len(items) and go(items[i + 1]) == 10 and not items[i + 1].get("_keep_grid"):
                sl = items[i + 1]; ent = sl["entity"]
                out.append(BB.light_slider(ent, name=strip_room(rid, fname(ent)) or None, tap=sl["tap_action"] if sl.get("tap_action", {}).get("action") not in (None, "toggle") else {"action": "more-info"}, hold=sl.get("hold_action"),   # icon: a group opens its lights, a single light more-info (a tap on the pill sets the brightness)
                                           color=color_nav(rid, ent))); i += 2
            elif cell(c):
                grp = []
                lt = lambda x: x.get("type") == "custom:mushroom-light-card" or (BB.is_bubble(x) and x.get("button_type") == "slider") or "lightbulb" in str(x.get("icon", ""))
                camc = lambda x: (x.get("_place") or "cameras") == "cameras" and ("camera" in str(x.get("type")) or str(x.get("entity", "")).startswith("camera."))   # a camera card of your own: a grid of its own (the Cameras part), not inside the devices' grid
                while i < len(items) and cell(items[i]) and items[i].get("_xg") == xg and (not DO or lt(items[i]) == lt(c)) and camc(items[i]) == camc(c): grp.append(clean(items[i])); i += 1   # reordered devices: a tile moved next to the lights does not join their grid
                for x in grp:
                    if x.get("_keep"): x["grid_options"] = {"columns": 6}; x.pop("_keep")
                ism = lambda x: (BB.is_bubble(x) and x.get("button_type") == "state" and x.get("entity", "").startswith("binary_sensor.")) or (x.get("type") == "tile" and x.get("color") == "blue" and x.get("entity", "").startswith("binary_sensor."))
                MG = RO.get("motion_group")
                mo = sorted([x for x in grp if ism(x)], key=lambda x: x.get("entity") != MG)
                M2 = MOD2 + ("#root > :first-child {\n  grid-column: 1 / -1;\n}\n@media (orientation: landscape) and (max-height: 500px) {\n  #root > :first-child { grid-column: auto; }\n}\n" if MG and any(x.get("entity") == MG for x in mo) else "")
                for g, m in (([x for x in grp if not ism(x)], MOD), (mo, M2)):
                    if g: out.append({"type": "grid", "columns": 2, "square": False, "cards": g, "card_mod": {"style": m}, **({"_camg": True} if camc(c) else {}), **({"_own": True} if any(x.get("_own") for x in g) else {})})
            elif c.get("_cam"):   # auto-detected cameras: one column of the tile grid each (3 wide, popup_columns / phones follow the grid), not the full width
                grp = []
                while i < len(items) and items[i].get("_cam") and items[i].get("_xg") == xg: x = clean(items[i]); x.pop("_cam", None); grp.append(x); i += 1
                out.append({"type": "grid", "columns": 2, "square": False, "cards": grp, "card_mod": {"style": MOD}, "_camg": True})   # its own part: Cameras
            else:
                cc = clean(c)
                out.append({"type": "vertical-stack", "cards": [cc]} if cc.get("type") == "tile" else cc); i += 1
            if xg:
                for o_ in out[n0:]: o_["_xg"] = xg
        strip = (lambda n: _cap(n.removeprefix(rname(rid) + " ").strip())) if G.get("strip_area_names", True) else (lambda n: n)
        sw = [e for e in rooms[rid]["switch"] if e in st]
        if sw:
            out.append({"type": "heading", "heading": G["text_switches"], "heading_style": "subtitle"})
            def switch_card(e): return entity_card(e, strip(fname(e)) or e)
            out.append({"type": "grid", "columns": 2, "square": False, "cards": [switch_card(e) for e in sw], "card_mod": {"style": MOD2}})
        opn = [e for e in doors(rid) + windows(rid) if e in st]
        oo = [e for e in (RO.get("openings_order") or []) if e in opn]   # doors and windows in an order of their own (edit mode drag); unset = doors first, then windows
        if oo: opn = oo + [e for e in opn if e not in oo]
        ROOM_LISTS.setdefault(rid, {})["openings"] = list(opn)
        if opn:
            out.append({"type": "heading", "heading": G["text_doors_windows"], "heading_style": "subtitle"})
            out.append({"type": "grid", "columns": 2, "square": False, "cards": [{"type": "tile", "entity": e, "name": strip(fname(e)) or e, "tap_action": {"action": "more-info"}, "hold_action": {"action": "more-info"}} for e in opn], "card_mod": {"style": MOD2}})
        sens = [e for e in rooms[rid]["sensor"] if e in st]
        byc: dict[str, list[str]] = {}
        for e in sens: byc.setdefault(st[e]["attributes"].get("device_class") or st[e]["attributes"].get("unit_of_measurement") or "other", []).append(e)
        asked = set(RO.get("graph_sensors") or [])   # only sensors switched to "Show as graph" are drawn as one
        byc = {k: [e for e in v if e in asked] for k, v in byc.items()}
        byc = {k: v for k, v in byc.items() if v}
        if not RO.get("graphs", True): byc = {e: [e] for v in byc.values() for e in v}   # one graph per sensor
        graphed = {e for v in byc.values() for e in v}
        sens = [e for e in sens if e not in graphed]
        sname = lambda e: strip(fname(e)) or e
        GT = {"temperature": "Temperature", "humidity": "Humidity", "illuminance": "Light level", "power": "Power"}
        grs, cgrs = [], []   # cgrs: temperature and humidity graphs, in the Climate part
        CLS = ("temperature", "humidity"); csens = [e for e in sens if st[e]["attributes"].get("device_class") in CLS]; sens = [e for e in sens if e not in csens]   # temperature and humidity: a part of their own (Climate), above Sensors
        graph_access = {e: audience(owners) for e, owners in (RO.get("card_owners") or {}).items() if owners}
        for dc, es in byc.items():
            if dc in es: dc = st[dc]["attributes"].get("device_class") or st[dc]["attributes"].get("unit_of_measurement") or "other"
            for keys, conditions in subsets(es, graph_access):
                ser = [{"entity": e, "name": sname(e)} for e in keys]
                graph = {"type": "custom:yadash-graph-card", "title": GT.get(dc, dc.title()), "hours": 24, "chart": "line", "series": ser, "decimals": 1 if dc == "temperature" else 0}
                if conditions: graph["visibility"] = conditions
                (cgrs if dc in CLS else grs).append(graph)
        SGH = int(G.get("sensor_graph_hours", 12) or 0)   # a power sensor: a small graph of the last hours instead of the watts its switch already shows (0 = the plain tile)
        PWS = [e for e in rooms[rid]["sensor"] if e in st and st[e]["attributes"].get("device_class") == "power"]; PWT = room_power(rid, PWS)   # the sensors of the room total (as the room tile), hidden in HA or not
        TOT = []
        if SGH and len(PWT) > 1:
            if rid not in POWER_TOTAL: POWER_TOTAL.append(rid)
            if RO.get("power_total"):
                for keys, conditions in subsets(PWT, graph_access):
                    if len(keys) < 2: continue
                    graph = {"type": "custom:yadash-graph-card", "total": "Total", "hours": SGH, "chart": "line", "height": 40, "compact": True, "axes": False, "series": [{"entity": e} for e in keys], "decimals": 0}
                    if conditions: graph["visibility"] = conditions
                    TOT.append(graph)
        SRK = {e: i for i, e in enumerate(rooms[rid]["sensor"])}; KEY = lambda c: -1 if c.get("total") else SRK.get(c.get("entity") or ((c.get("series") or [{}])[0].get("entity")), len(SRK))
        if csens or cgrs:   # the Climate part: tiles and graphs in the room's order
            out.append({"type": "heading", "heading": G["text_climate"], "heading_style": "subtitle"})
            out.append({"type": "grid", "columns": 2, "square": False, "cards": sorted([{"type": "tile", "entity": e, "name": sname(e), "tap_action": {"action": "more-info"}, "hold_action": {"action": "more-info"}} for e in csens] + cgrs, key=KEY), "card_mod": {"style": MOD2}})
        if sens or TOT:
            out.append({"type": "heading", "heading": G["text_sensors"], "heading_style": "subtitle"})
            def sens_card(e):
                if SGH and st[e]["attributes"].get("device_class") == "power":
                    return {"type": "custom:yadash-graph-card", "entity": e, "hours": SGH, "chart": "line", "height": 40, "compact": True, "axes": False, "series": [{"entity": e, "name": sname(e)}], "decimals": 0}
                return {"type": "tile", "entity": e, "name": sname(e), "tap_action": {"action": "more-info"}, "hold_action": {"action": "more-info"}}
            out.append({"type": "grid", "columns": 2, "square": False, "cards": TOT + [sens_card(e) for e in sens] + grs, "card_mod": {"style": MOD2}})
            if grs:   # tiles and graphs in one order: the room's order (a graph goes by its first sensor), as the editor's drag stores it
                out[-1]["cards"] = sorted(out[-1]["cards"], key=KEY)
        elif grs: out.append({"type": "grid", "columns": 2, "square": False, "cards": grs, "card_mod": {"style": MOD2}})   # graphs without sensor tiles: a grid of their own
        APL = [a for a in appliances(rid) if a["entity"] in st] if G.get("detect_appliances") else []   # compact appliance rows: only with Detect appliances on (off = as before)
        AO = [e for e in dict.fromkeys(RO.get("appliances_order") or []) if any(a["entity"] == e for a in APL)]   # the rows in an order of their own (edit mode drag, owner 2026-12-11); unset = as found
        APL = [a for e in AO for a in APL if a["entity"] == e] + [a for a in APL if a["entity"] not in AO]
        if len(APL) > 1: ROOM_LISTS.setdefault(rid, {})["appliances"] = [a["entity"] for a in APL]
        if APL:
            out.append({"type": "heading", "heading": G["text_appliances"], "heading_style": "subtitle"})
            out.append({"type": "grid", "columns": 2, "square": False, "cards": [appliance_tile(rid, a) for a in APL], "card_mod": {"style": MOD2}})
        HDRS = {"Doors & windows": "openings", G["text_doors_windows"]: "openings", G["text_sensors"]: "sensors", G["text_climate"]: "climate", G["text_switches"]: "switches", **({G["text_appliances"]: "appliances"} if APL else {})}
        def cat_(c, cur):
            j = json.dumps(c)
            if c.get("_xg"): return c["_xg"]
            if c.get("_place"): return c["_place"]   # a card of your own placed in a group (own_place)
            if c.get("_camg") or ("camera" in str(c.get("type")) and c.get("card_type") != "pop-up") or (c.get("type") in ("picture-entity", "picture-glance") and str(c.get("entity", "")).startswith("camera.")): return "cameras"   # also a camera card of your own
            if c.get("type") == "heading": return HDRS.get(c.get("heading"), cur)
            if cur in ("openings", "climate", "sensors", "switches", "appliances"): return cur
            if c.get("type") == "custom:tts-pill": return "tts"
            if c.get("type") == "custom:blind-panels-card": return "curtains"
            if BB.is_bubble(c) and c.get("card_type") == "sub-buttons" and ("scene." in j or "script." in j): return "scenes"
            if "media_player." in j or "sonos" in j: return "media"
            if BB.is_bubble(c) and c.get("button_type") == "slider" and str(c.get("entity", "")).startswith("fan."): return "fans"   # owner 2026-12-13: fans in a part of their own, not under Lights
            if BB.is_bubble(c) and c.get("button_type") == "slider": return "light"
            if c.get("type") == "grid" and c.get("cards") and all(BB.is_bubble(x) and x.get("button_type") == "slider" for x in c["cards"]): return "fans" if all(str(x.get("entity", "")).startswith("fan.") for x in c["cards"]) else "light"   # a half-width fan comes here in a grid of its own
            if "binary_sensor." in j and c.get("type") == "grid" and any(x.get("color") == "blue" or (BB.is_bubble(x) and str(x.get("entity", "")).startswith("binary_sensor.")) for x in c.get("cards", [])): return "motion"
            if "blind-dual-card" in j or "cover." in j: return "curtains"
            return "other"
        ORDER = list(dict.fromkeys(RO.get("section_order") or ["header", "tts", "scenes", "media", "light", "fans", "other", "cameras", "motion", "curtains", "openings", "climate", "sensors", "switches"]))
        if "climate" not in ORDER: ORDER.insert(ORDER.index("sensors") if "sensors" in ORDER else len(ORDER), "climate")   # a stored order from before the Climate part: right above the sensors
        if "fans" not in ORDER: ORDER.insert(ORDER.index("light") + 1 if "light" in ORDER else len(ORDER), "fans")   # a stored order from before the Fans part: right after the lights
        if "cameras" not in ORDER: ORDER.insert(ORDER.index("other") + 1 if "other" in ORDER else len(ORDER), "cameras")   # a stored order from before the Cameras part: right after the devices, where the cameras stood
        ORDER = [k for k in ORDER if k != "tts"]; ORDER.insert(ORDER.index("header") + 1 if "header" in ORDER else 0, "tts")   # the talk field is fixed: first (after the header), whatever a stored order says
        if APL and "appliances" not in ORDER:   # the appliance rows: above the sensors and switches (last when neither is in the order)
            at_a = min([ORDER.index(k) for k in ("sensors", "switches") if k in ORDER] or [len(ORDER)]); ORDER.insert(at_a, "appliances")
        GRPS = [k for k, _ in group_keys(RO.get("extra_cards"))]
        ORDER = [k for k in ORDER if not k.startswith("grp:") or k in GRPS]   # a stored group that is gone is dropped
        at_ = ORDER.index("openings") if "openings" in ORDER else len(ORDER); ORDER[at_:at_] = [k for k in GRPS if k not in ORDER]   # a group not placed yet: before the doors / windows (where the added cards stood), else last
        for oid, pl in OP.items():   # own_place: take the card out of where it landed, put it before / after the card it was dropped on (also inside that card's grid)
            ref = pl.get("ref"); hit = lambda x: isinstance(x, dict) and _editor_card_id(x) != oid and ref in (x.get("entity"), _editor_card_id(x))
            src = next(((None, k) for k, x in enumerate(out) if _editor_card_id(x) == oid), None) or next(((g, k) for g in out if g.get("type") == "grid" for k, x in enumerate(g.get("cards") or []) if _editor_card_id(x) == oid), None)
            dst = next(((None, k) for k, x in enumerate(out) if hit(x) or (x.get("type") == "vertical-stack" and any(hit(y) for y in x.get("cards") or []))), None) or next(((g, k) for g in out if g.get("type") == "grid" for k, x in enumerate(g.get("cards") or []) if hit(x)), None)
            if not src or not dst or not ref: continue   # the card it stood by is gone: its default place
            lst = src[0]["cards"] if src[0] else out; c = lst.pop(src[1])
            dst = next(((None, k) for k, x in enumerate(out) if hit(x) or (x.get("type") == "vertical-stack" and any(hit(y) for y in x.get("cards") or []))), None) or next(((g, k) for g in out if g.get("type") == "grid" for k, x in enumerate(g.get("cards") or []) if hit(x)), None)
            if dst is None:
                lst.insert(src[1], c)
                continue
            if src[0] is not None and not src[0]["cards"]:
                empty_source = next(i for i, card in enumerate(out) if card is src[0])
                out.pop(empty_source)
                if dst[0] is None and empty_source < dst[1]: dst = (None, dst[1] - 1)
            if dst[0] is not None: c.pop("_place", None); c.pop("grid_options", None) if not c.get("_own_cols") else None; dst[0]["cards"].insert(dst[1] + (1 if pl.get("after") else 0), c)   # a cell of that card's grid
            else:   # beside a card of its own: the size you gave the card (default half width, as added)
                c["_place"] = pl.get("part") or None
                oc = next((x for x in RO.get("extra_cards") or [] if _editor_card_id(x) == oid), {}); c["grid_options"] = copy.deepcopy(oc.get("grid_options") or {"columns": 6})
                out.insert(dst[1] + (1 if pl.get("after") else 0), c)
        tagged = []; cur = "other"
        HP = {k for k in (RO.get("hidden_parts") or []) if k not in ("header", "tts")}   # parts switched off with the x in edit mode
        for c in out:
            cur = cat_(c, cur)
            if cur not in HP or (c.get("_own") and not str(cur).startswith("grp:")): tagged.append((ORDER.index(cur) if cur in ORDER else len(ORDER), c))
        seq = []   # (part, card) in the order shown: the edit mode drags the parts of the pop-up by these
        if not RO.get("printer_layout"):
            out = []; prev = None
            HDR = {"light": G["text_lights"], "fans": G["text_fans"], "motion": G["text_motion"], "curtains": G["text_shutters"], "other": G["text_devices"], "cameras": G["text_cameras"]}
            show = RO.get("headers")
            for o, c in sorted(tagged, key=lambda x: x[0]):
                k = ORDER[o] if o < len(ORDER) else "other"
                if k != prev and k in HDR and (show is None or k in show) and (k != "other" or prev in HDR or prev in ("openings", "climate", "sensors", "switches", "appliances") or str(prev).startswith("grp:")):   # Devices: its heading after any part with a heading (also those with their own heading card), never right after the media
                    t = HDR[k]
                    if k == "light" and c.get("type") == "grid" and any(x.get("type") == "custom:mushroom-fan-card" for x in c.get("cards", [])): t = G["text_lights_fan"]
                    t = ((RO.get("heading_names") or {}).get(k) or t)   # a name of your own (edit mode: tap the heading)
                    hd_ = {"type": "heading", "heading": t, "heading_style": "subtitle"}; out.append(hd_); seq.append((k, hd_))
                if c.get("type") == "heading" and (RO.get("heading_names") or {}).get(k): c = dict(c, heading=RO["heading_names"][k])   # a group or section heading with a name of your own (the key stays: order and hiding keep working)
                prev = k; out.append(c); seq.append((k, c))
            folds = group_folds("room " + rid + " ", {k for k, _ in seq if str(k).startswith("grp:")})
            for g_, fk_ in folds.items():
                gc_ = [c for k, c in seq if k == g_]
                hd_ = next((x for c in gc_ for x in [c] + (c.get("cards") or [] if c.get("type") == "grid" else []) if x.get("type") == "heading"), None)   # the heading: on its own, or the first cell of the group's tile grid
                if not hd_ or hd_.get("tap_action") or hd_.get("styles") or hd_.get("card_mod"): continue   # a heading with its own tap action or styles keeps them
                fc_ = [x for c in gc_ for x in ([y for y in c["cards"] if y is not hd_] if c.get("type") == "grid" and any(y is hd_ for y in c.get("cards") or []) else [c]) if x is not hd_]   # the cards that hide (in the heading's grid: its other cells)
                fold_heading(hd_, fk_, sum(len(c.get("cards") or []) if c.get("type") == "grid" else 1 for c in fc_))
                for c in fc_:
                    c["yadash_fold"] = fk_
                    if c.get("type") == "grid":   # a tile grid is put out as its cards one by one (below): each card folds (the mark on the grid was lost, owner 2026-12-16)
                        for x in c.get("cards") or []: x["yadash_fold"] = fk_
            def leaves(c):   # the single-entity cards of the Devices section, also inside its grids and stacks
                if c.get("card_type") == "pop-up": return []
                if c.get("cards"): return [e for x in c["cards"] for e in leaves(x)]
                return [c["entity"]] if isinstance(c.get("entity"), str) and c.get("card_type") != "pop-up" else []
            ROOM_LISTS.setdefault(rid, {})["devices"] = list(dict.fromkeys(e for k, c in seq if k == "other" and not c.get("_xg") for e in leaves(c)))
            if "sliders" not in ROOM_LISTS[rid]:   # the Lights part with no slider list of its own (a light and a fan): its cards in one order too (owner 2026-12-11: a drag lifted the whole group)
                LE = list(dict.fromkeys(e for k, c in seq if k == "light" for e in leaves(c)))
                if len(LE) > 1:
                    SO2 = [e for e in dict.fromkeys(RO.get("slider_order") or []) if e in LE]; LE = SO2 + [e for e in LE if e not in SO2]
                    ROOM_LISTS[rid]["sliders"] = LE
                    if SO2:   # a grid of the part keeps its places; its cards take the stored order
                        pos_ = lambda x: next((LE.index(e) for e in leaves(x) if e in LE), len(LE))
                        for k, c in seq:
                            if k == "light" and c.get("type") == "grid" and c.get("cards"): c["cards"] = sorted(c["cards"], key=pos_)
        def _unown(c):   # the generator's own marks leave the card
            if isinstance(c, dict):
                c.pop("_own", None); c.pop("_place", None)
                for x in c.get("cards") or []: _unown(x)
        for c in out: c.pop("_xg", None); c.pop("_camg", None); _unown(c)
        # an entrance is a normal room: its lock, opener and light are normal devices (owner 2026-12-09: the user arranges them in edit mode)
        AL = [x for x in (G.get("alert_sensors") or []) if x in st][:2]   # the room's warnings at the top of its pop-up (offline, alarms, low battery), also of devices hidden in the room; nothing when all is fine
        if AL: out.insert(0, {"type": "custom:alert-list", "entities": AL, "area": areas.get(rid, {}).get("name", rid), "quiet": True, "ignore": True, "grid_options": {"columns": 12}})
        try: pc = int(RO.get("popup_columns") or 0)
        except (TypeError, ValueError): pc = 0
        if 1 <= pc <= 4:   # rooms.<r>.popup_columns: the tile grids of this pop-up get that many columns (media players, cameras and other full-width cards are not grids)
            for c in out:
                if c.get("type") == "grid" and "grid-template-columns" in str((c.get("card_mod") or {}).get("style")):
                    c["card_mod"]["style"] = re.sub(r"repeat\((?:\d+|auto-fit), minmax\([^)]*\)\)", "repeat(auto-fill, minmax(max(150px, calc((100%% - %d * 8px) / %d)), 1fr))" % (pc - 1, pc), c["card_mod"]["style"])   # at most pc columns; fewer when the pop-up is too narrow (the window caps its width)
        ACT = RO.get("actions") or {}   # rooms.<r>.actions[entity] = {tap, hold}: your choice per card in the card editor (toggle, more-info, none)
        if ACT or RO.get("card_owners"):
            def _act(c):
                if not isinstance(c, dict): return
                restrict(c, audience((RO.get("card_owners") or {}).get(c.get("yadash_appliance") or c.get("entity"))))
                a = ACT.get(c.get("entity")) if c.get("type") not in ("heading", "grid") else None
                if a:
                    for k in ("tap", "hold"):
                        if a.get(k): c[k + "_action"] = {"action": a[k]}
                for x in c.get("cards") or []: _act(x)
                _act(c.get("card"))
            for c in out: _act(c)
        SZ = RO.get("sizes") or {}   # rooms.<r>.sizes[entity | "carousel"] = columns of 12 (the editor's grip): a grid cell spans that share of the grid, a full-width card gets that width
        OWN = any(x.get("_own_cols") for c in out if c.get("type") == "grid" for x in c.get("cards") or [])
        PRL = bool((H.get("printer") or {}).get("printer") and (H.get("printer") or {}).get("room") == rid)   # the printer layout puts the room into a stack: it keeps its tile grids (sizes as CSS spans, below)
        if SZ or OWN or not PRL:
            gcols = pc if 1 <= pc <= 4 else 3; pcols = min(pc, 2) if 1 <= pc <= 4 else 2   # the cells a row has: 3 (or popup_columns); a phone (max-width 600px) at most 2
            def _szn(k):
                v = SZ.get(k); v = v.get("columns") if isinstance(v, dict) else v
                try: v = int(v)
                except (TypeError, ValueError): return None
                return v if 1 <= v <= 12 else None   # 12 = the whole row: a grid cell is narrower by default
            def _szkey(c):
                if not isinstance(c, dict): return None
                if c.get("yadash_appliance"): return c["yadash_appliance"]
                if c.get("type") == "custom:media-carousel": return "carousel"
                if c.get("type") == "custom:yadash-graph-card" and c.get("total"): return "power_total"   # the room's Total graph: its own size (as the editor's sizeKey)
                if c.get("type") == "custom:yadash-graph-card": return next((x.get("entity") for x in c.get("series") or [] if isinstance(x, dict)), None)   # a sensor graph: its first sensor (as the editor's sizeKey)
                return c.get("entity") or c.get("climate") or _szkey(c.get("card")) or next((k for k in (_szkey(x) for x in c.get("cards") or []) if k), None)
            _cells = lambda x, gc: max(1, x["_own_cols"] * gc // 12) if x.get("_own_cols") else (round(_szn(_szkey(x)) * gc / 12) if _szn(_szkey(x)) else None)   # your own card: whole cells, rounded down (as the editor's steps); 0 / None: the default cell
            # one grid: every card sits in the pop-up's own 12 columns (popup-card.js). A tile grid's cards go there one by one, each as wide as its cells (grid_options.columns), on a phone its phone cells (phone_columns)
            flat = {}   # id(tile grid) -> its cards, sized; FL: those cards (their size is set here)
            if not PRL:
                for c in out:
                    sty = str((c.get("card_mod") or {}).get("style")) if c.get("type") == "grid" else ""
                    if "grid-template-columns" not in sty: continue
                    two = "repeat(2, minmax(0, 1fr))" in sty   # a phone: two tiles a row (switches, doors, sensors, motion), else one (devices, cameras: auto-fit 230 px)
                    xs = []
                    for j, x in enumerate(c.get("cards") or [], 1):
                        x = dict(x)
                        wide = (j == 1 and "#root > :first-child" in sty) or (x.get("type") == "custom:yadash-graph-card" and not x.get("compact"))   # the motion group's own tile, a sensor graph: the whole row unless sized
                        sz = None if x.get("_own_cols") else _szn(_szkey(x))   # a saved size: that many columns of 12, as on any card (a phone: whole phone cells)
                        def w(gc, d, phone=False):
                            if sz:
                                if not phone: return sz
                                k = max(1, round(sz * gc / 12))
                            else:
                                k = _cells(x, gc)   # your own card: whole cells
                                if not k: return 12 if wide or d >= gc else 12 * d // gc
                            return 12 if k >= gc else 12 * k // gc
                        cols = w(gcols, 1); pcol = w(pcols, 1 if two or 1 <= pc <= 4 else pcols, True)
                        x["grid_options"] = dict(x.get("grid_options") or {}, columns=cols)
                        if pcol != cols: x["grid_options"]["phone_columns"] = pcol
                        x.pop("_own_cols", None)
                        if x.get("type") == "picture-entity": x["_cell"] = True   # a camera from a tile grid: its stored height on the card itself (below)
                        xs.append(x)
                    flat[id(c)] = xs
            FL = {id(x) for xs in flat.values() for x in xs}
            if flat:
                out = [x for c in out for x in flat.get(id(c), [c])]
                seq = [(k, x) for k, c in seq for x in flat.get(id(c), [c])]
            for c in out:
                if c.get("type") == "grid" and "grid-template-columns" in str((c.get("card_mod") or {}).get("style")):   # the printer layout's tile grids
                    spans = lambda gc: "".join("  #root > :nth-child(%d) { grid-column: %s; }\n" % (j, "1 / -1" if k >= gc else "span %d" % max(1, k)) for j, x in enumerate(c.get("cards") or [], 1) for k in [_cells(x, gc)] if k)   # a whole row = 1 / -1 (fits whatever columns the grid shows)
                    css, pcss = spans(gcols), spans(min(pc, 2) if 1 <= pc <= 4 else 2)   # a phone: at most 2 columns wide (its grid shows 2 at 150px a tile), so no tile sticks out   # a phone (max-width 600px) has 2 columns (or popup_columns): the saved size is drawn there too, else it jumps back after Done
                    if css: c["card_mod"]["style"] += "@media (min-width: 601px) {\n" + css + "}\n@media (max-width: 600px) {\n" + pcss + "}\n"
                elif c.get("type") not in ("heading", "grid") and id(c) not in FL and (_szn(_szkey(c)) or 12) < 12:
                    c["grid_options"] = dict(c.get("grid_options") or {}, columns=_szn(_szkey(c)))   # the pop-up grid has 12 columns: the card spans that share, so two halves sit next to each other (a width on a full row put them under each other)
                    kp = max(1, round(_szn(_szkey(c)) * pcols / 12)); pcol = 12 if kp >= pcols else 12 * kp // pcols   # a phone: whole phone cells (at most 2 a row)
                    if not PRL and pcol != c["grid_options"]["columns"]: c["grid_options"]["phone_columns"] = pcol
            for c in out:   # a stored height ({columns, rows}): the card's grid rows (a camera card, a media card)
                v = SZ.get(_szkey(c)) if isinstance(c, dict) and c.get("type") not in ("heading", "grid") else None
                if isinstance(v, dict) and isinstance(v.get("rows"), int) and 1 <= v["rows"] <= 12: c["grid_options"] = dict(c.get("grid_options") or {}, rows=v["rows"])
            # a camera found in the room sits in a grid, where grid_options has no say: its stored height goes on the card itself (56 px rows, 8 px gaps)
            for x in [x for c in out if c.get("type") == "grid" for x in c.get("cards") or []] + [c for c in out if c.pop("_cell", None)]:
                v = SZ.get(x.get("entity"))
                if x.get("type") == "picture-entity" and isinstance(v, dict) and isinstance(v.get("rows"), int) and 1 <= v["rows"] <= 12:
                    x["fit_mode"] = "cover"
                    x["card_mod"] = {"style": {".": "ha-card { height: %dpx !important; overflow: hidden; }\nhui-image { display: block; height: 100%%; }" % (v["rows"] * 64 - 8),
                                              "hui-image$": {".": ".container { height: 100% !important; padding: 0 !important; } .container img, .container ha-camera-stream { height: 100% !important; width: 100% !important; object-fit: cover; }",
                                                             "ha-camera-stream$": "img, video, ha-hls-player, ha-web-rtc-player { display: block; height: 100% !important; width: 100% !important; object-fit: cover; }"}}}
        for c in out:   # a sensor graph in a grid fills its row unless it has a stored size (then it spans that share, above); the row keeps each card's own height
            if c.get("type") == "grid" and any(x.get("type") == "custom:yadash-graph-card" for x in c.get("cards") or []):
                _gsz = lambda x: _szn(_szkey(x)) if SZ else None
                full = "".join("#root > :nth-child(%d) { grid-column: 1 / -1; }\n" % j for j, x in enumerate(c["cards"], 1) if x.get("type") == "custom:yadash-graph-card" and not _gsz(x) and not x.get("compact"))
                c["card_mod"]["style"] += "#root { align-items: start; }\n" + full
        for c in out:   # the editor's own-size marker (spans above) does not go into the dashboard
            for x in (c.get("cards") or []) if c.get("type") == "grid" else []:
                if isinstance(x, dict): x.pop("_own_cols", None)
        PR = H.get("printer") or {}
        if PR.get("printer") and PR.get("room") == rid:
            out = printer_layout(PR, out)
        if seq and not (PR.get("printer") and PR.get("room") == rid):   # the layouts of an entrance / the printer rebuild the list: no parts there
            for k, c in seq:
                if c.get("type") == "heading": c["yadash_part"] = k
            ids = _unique([uid(c) for _, c in seq]); parts = []
            for (k, _), i in zip(seq, ids):
                if parts and parts[-1]["key"] == k: parts[-1]["ids"].append(i)
                else: parts.append({"key": k, "ids": [i]})
            ROOM_PARTS[rid] = parts
        ent = master_of(rid) or (rooms[rid]["light"][0] if rooms[rid]["light"] else None)
        if all(isinstance(c, dict) and c.get("type") == "custom:alert-list" and c.get("quiet") for c in out): EMPTY_ROOMS[rid] = G["text_nothing_in"].replace("{room}", rname(rid))
        pop = {"type": "custom:popup-card", "card_type": "pop-up", "hash": "#" + slug(rid), "name": rname(rid), "icon": icon(rid), "full_width_on_mobile": True, "cards": out, "grid_options": {"columns": 12}}
        if ent: pop["entity"] = ent
        if RO.get("popup_padding"): pop["_padding"] = RO["popup_padding"]
        if RO.get("popup_width"): pop["_width"] = RO["popup_width"]   # a width stored before it followed the columns: kept
        elif str(RO.get("popup_columns") or "") in ("1", "2", "4"): pop["_width"] = "2 columns" if str(RO["popup_columns"]) == "4" else "1 column"   # the width follows the columns (3 / automatic: the general width)
        return [pop] + nested + list(COLOR_POPS.get(rid, {}).values())

    def printer_layout(PR, out):   # 3D printer (Bambu Lab cards) left, the rest of the room right; folds in the browser (card_styles style_vars)
        Pd = PR["printer"]; X = PR.get("prefix") or ""; CB = "printer"; CBW = "printer-wide"   # collapse keys (yadash-fold.js)
        BODY_CSS = FOLD_CSS
        NARROW = "(max-width: 600px), (max-height: 500px)"; WIDE = "(min-width: 601px) and (min-height: 501px)"
        scr = lambda q, c: {"type": "conditional", "conditions": [{"condition": "screen", "media_query": q}], "card": c}
        hdr = lambda CB: {"type": "custom:mushroom-template-card", "primary": PR.get("name") or "3D printer", "secondary": "{{ states('" + X + "print_status')|replace('_',' ')|capitalize }}{% if states('" + X + "print_status') == 'running' %} · {{ states('" + X + "print_progress') }}% · {{ states('" + X + "remaining_time')|int(0) }} min{% endif %}",
                          "icon": "mdi:printer-3d", "icon_color": "{{ 'green' if states('" + X + "print_status') == 'running' else 'grey' }}", "styles": CHEV.replace("--fold-rot", "--yadash-rot-" + CB),
                          "tap_action": {"action": "fire-dom-event", "yadash_fold": CB}, "grid_options": {"columns": 12, "rows": 1}}
        inner = [{"type": "custom:ha-bambulab-print_status-card", "printer": Pd}]
        if PR.get("camera"): inner.append({"type": "picture-entity", "entity": PR["camera"], "camera_view": "live", "show_state": False, "show_name": False})
        inner.append({"type": "custom:ha-bambulab-print_control-card", "printer": Pd})
        if PR.get("ams"): inner.append({"type": "custom:ha-bambulab-ams-card", "ams": PR["ams"]})
        if PR.get("ams_drying"):
            D = PR["ams_drying"]; DL = PR.get("ams_drying_left") or ""
            inner.append({"type": "custom:mushroom-template-card", "primary": "Filament drying", "secondary": "{{ 'Drying · ' ~ (states('" + DL + "')|float(0)|round(0)|int) ~ ' min left' if is_state('" + D + "','on') else 'Idle' }}", "icon": "mdi:air-filter", "icon_color": "{{ 'orange' if is_state('" + D + "','on') else 'grey' }}", "tap_action": {"action": "none"}})
        body = lambda CB, q: {"type": "conditional", "conditions": [{"condition": "screen", "media_query": q}], "card": {"type": "vertical-stack", "styles": BODY_CSS % CB, "cards": copy.deepcopy(inner)}}
        left = [scr(NARROW, hdr(CB)), body(CB, NARROW), scr(WIDE, hdr(CBW)), body(CBW, WIDE)]
        if PR.get("camera"): out = [c for c in out if c.get("entity") != PR["camera"]]
        return [{"type": "grid", "columns": 2, "square": False, "cards": [{"type": "vertical-stack", "cards": left}, {"type": "vertical-stack", "cards": out}],
                 "card_mod": {"style": "#root {\n  grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)) !important;\n  align-items: start;\n}\n"}}]

    # ---------- power, alerts, vacuum, cameras, assistant ----------
    PW = H.get("power") or {}

    def power_cards():
        e = PW.get("home_power")
        # Home power not set: derive it from the Energy dashboard sources: grid import - export + solar + battery discharge - charge
        gi, ge, so = PW.get("grid_import_power"), PW.get("grid_export_power"), PW.get("solar_power")
        bd, bc, bn, bi = PW.get("battery_discharge_power"), PW.get("battery_charge_power"), PW.get("battery_power"), PW.get("battery_power_charge")   # bi: one sensor, positive = charge
        inverted_grid = gi and gi == PW.get("grid_power_inverted")
        terms = ([("-" if inverted_grid else "+", gi)] if gi else []) + ([("-", ge)] if ge else []) + ([("+", so)] if so else []) + ([("+", bd)] if bd else []) + ([("-", bc)] if bc else []) + ([("+", bn)] if bn else []) + ([("-", bi)] if bi and not bn else [])
        if not e and not terms: return []
        derived = not e
        src = e or terms[0][1]   # tap / hold target of the headline
        expr = "".join(" %s states('%s') | float(0)" % (sg, x) for sg, x in terms).lstrip(" +") if derived else ""
        if expr.startswith("-"): expr = "0 " + expr
        total = "{% set w = " + expr + " %}" if derived else None
        cost_parts = ["states('%s')|float(0)" % x for x in PW.get("cost_entities") or []]
        gid, gcd, ged, gpd = PW.get("grid_import_daily"), PW.get("grid_cost_daily"), PW.get("grid_export_daily"), PW.get("grid_comp_daily")
        def _price(ent, fixed): return ("states('%s')|float(0)" % ent) if ent else (repr(float(fixed)) if fixed else None)
        ip, ep = _price(PW.get("price"), PW.get("price_fixed")), _price(PW.get("export_price"), PW.get("export_price_fixed"))
        grid_cost = ("states('%s')|float(0)" % gcd) if gcd else ("states('%s')|float(0) * %s" % (gid, ip) if gid and ip else None)   # the Energy dashboard's own cost today, else today's kWh x its price
        grid_comp = ("states('%s')|float(0)" % gpd) if gpd else ("states('%s')|float(0) * %s" % (ged, ep) if ged and ep else None)   # return-to-grid compensation, when it is configured
        if grid_cost and not PW.get("cost_entities"): cost_parts.append("(" + grid_cost + (" - (" + grid_comp + ")" if grid_comp else "") + ")")   # explicit cost sensors win: no double count
        gas, gp = PW.get("gas_daily"), PW.get("gas_price")
        if gas and gp: cost_parts.append("states('%s')|float(0) * states('%s')|float(0)" % (gas, gp))
        # Nothing explicit (cost sensors, daily meters, kWh x price): today's cost of ALL Energy dashboard sources from the one integration sensor
        et = PW.get("energy_today"); eth = PW.get("energy_today_has") or []
        et_grid = bool(et and "grid" in eth and not PW.get("cost_entities") and not gcd and not (gid and ip))
        et_gas = bool(et and "gas" in eth and not (gas and gp))
        def eta(a): return "(state_attr('%s','%s')|float(0))" % (et, a)
        if et_grid: cost_parts.append(eta("electricity_cost"))
        if et_gas: cost_parts.append(eta("gas_cost"))
        et_ok = ("states('%s')|float(none) is not none and " % et) if (et_grid or et_gas) else ""   # the sensor has no value yet (start-up): no cost shown, never 0
        w = total or "{% set w = states('" + e + "') | float(0) %}"
        tl = {"type": "custom:mushroom-template-card", "layout": "horizontal", "fill_container": True, "entity": src,
              "primary": w + "{{ (w/1000) | round(2) ~ ' kW' if w >= 1000 else (w | round(0) | int) ~ ' W' }}",
              "secondary": (("{% if " + et_ok[:-5] + " %}" if et_ok else "") + CUR + " {{ (" + " + ".join(cost_parts) + ") | round(2) }}" + ("{% endif %}" if et_ok else "")) if cost_parts else "",
              "icon": "mdi:flash", "icon_color": ("{% set l = states('" + PW["tariff_level"] + "') | lower %}{{ 'green' if l in ['cheap','very_cheap','low'] else 'red' if l in ['expensive','very_expensive','high'] else 'orange' }}") if PW.get("tariff_level") else "amber",
              "tap_action": {"action": "navigate", "navigation_path": "#power"}, "hold_action": {"action": "more-info"},
              "card_mod": {"style": ":host{display:block} ha-card{height:56px !important} .content{padding-left:4px !important;gap:4px !important}"}}
        price = PW.get("price")
        if not price:   # no price sensor: the kWh used today where the cost would be (when no cost is known), and the last 24 hours of power as bars
            hd = PW.get("home_daily") or gid
            kv = ("states('%s')|float(none)" % hd) if hd else ("state_attr('%s','import_kwh')|float(none)" % et) if et and "grid" in eth else None
            kwh = ("{% set k = " + kv + " %}{% if k is not none %}{{ k | round(1) }} kWh{% endif %}") if kv else ""
            if kwh and not cost_parts: tl["secondary"] = kwh
            elif kwh and et_ok: tl["secondary"] = tl["secondary"][:-len("{% endif %}")] + "{% else %}" + kwh + "{% endif %}"   # no cost from the energy sensor yet (no price): the kWh instead
        bars = {"type": "custom:price-bars", "entity": price, "before": 2, "after": 12} if price else {"type": "custom:price-bars", "entity": e or src, "power_hours": 24}
        tile_ = {"type": "vertical-stack", "cards": [tl, {**bars, "style": "position:absolute;top:0;bottom:0;right:0;left:42%;z-index:2;pointer-events:none;border-radius:0 var(--ha-card-border-radius,12px) var(--ha-card-border-radius,12px) 0;overflow:hidden"}], "grid_options": {"columns": 8, "rows": 1}, "card_mod": {"style": NOGAP}}
        pf = {"type": "energy-distribution", "link_dashboard": True}   # Home Assistant's own energy flow (today, kWh, from the Energy dashboard): no community card (was Power Flow Card Plus)
        SEMX = sem_installed(snap) and PW.get("use_sem") is not False   # the pop-up setting: off shows Home Assistant's own flow
        if SEMX: pf = {"type": "custom:sem-system-diagram-card", "entity_prefix": "sensor.sem_"}   # SEM runs here: its own flow diagram in place of Home Assistant's
        semlink = None
        if SEMX:   # a quiet text link in the top right corner of the diagram, to the SEM tab (no card look)
            semlink = BB.button(None, "All SEM data and controls ›", None, None, None, {"action": "navigate", "navigation_path": SEM_TAB},
                                extra_css=".bubble-button-card-container, .bubble-button-background { background: none !important; box-shadow: none !important; border: none !important; }\n.bubble-icon-container { display: none !important; }\n"
                                          ".bubble-container { justify-content: flex-end !important; }\n.bubble-name { font-size: 13px !important; font-weight: 400 !important; color: var(--secondary-text-color) !important; text-align: right !important; }\n"
                                          ":host { --glass-rim-tint: transparent; } ha-card::before, ha-card::after { display: none !important; }\n"
                                          ":host { display: block; position: relative; z-index: 2; margin-bottom: -60px; pointer-events: none; } ha-card { pointer-events: auto; width: 210px !important; margin-left: auto; margin-right: 4px; }\n"
                                          "*, *:hover, *::before, *::after { background: none !important; outline: none !important; filter: none !important; border-color: transparent !important; box-shadow: none !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }\n"
                                          "ha-card, ha-card:hover, .bubble-button-card-container:hover { background: none !important; box-shadow: none !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; transform: none !important; }\n.bubble-feedback-element, .bubble-feedback-container, ha-ripple { display: none !important; }\n"
                                          ".bubble-name { transition: color .15s; } ha-card:hover .bubble-name { color: var(--primary-text-color) !important; }\n")   # hover: only a brighter text   # inside the diagram's empty top right corner
            semlink["show_icon"] = False
        if not PW.get("show_water") and not SEMX: pf["styles"] = NO_WATER_CSS   # the card has no option for it: hide the water circle and its line (the slot stays, like HA's own spacer)
        stk = bool(PW.get("solar_power") and PW.get("grid_import_power"))   # solar and grid: one stacked bar per hour (their sum is the home use, so no Home bar); grid export below zero
        gx = PW.get("grid_export_power") if PW.get("grid_export_power") != PW.get("grid_import_power") else None   # separate import and export sensors: grid = import minus export
        ser = ([(e, "Home", "#ff9f43", None)] if e and not stk else []) + ([(PW["solar_power"], "Solar", "#ffd43b", None)] if PW.get("solar_power") else []) + ([(PW["grid_import_power"], "Grid", "#4d9fff", gx)] if PW.get("grid_import_power") else [])
        gr = {"type": "custom:yadash-graph-card", "chart": "bar", "hours": int(PW.get("graph_hours") or 24), "step": 60, "height": 170, **({"stacked": True} if stk else {}),
              "series": [{"entity": x, "name": n, "color": c, **({"minus": m} if m else {}), **({"invert": True} if n == "Grid" and inverted_grid else {})} for x, n, c, m in ser]}   # hourly averages, stacked (solar and grid) or side by side
        def tpl(n, prim, ic, col, ent): return {"type": "custom:mushroom-template-card", "layout": "vertical", "primary": prim, "secondary": n, "icon": ic, "icon_color": col, "entity": ent, "yadash_one_line": True, "yadash_fit_min": .6, "yadash_label": {"mdi:fire": "Gas", "mdi:cash-multiple": "Total"}.get(ic) or PW.get("cost_name") or "Electricity"}   # one line each: the amount and its unit never break apart
        GAS_ = {"yadash_state_prefix": "Gas · "}   # "Gas · " before the amount, left out when the tile is too narrow for it (bubble.py PREFIX_CSS)
        cb = []
        if gas and gp: cb.append({**tpl("{{ states('%s')|float(0)|round(1) }} {{ state_attr('%s','unit_of_measurement') or '' }}" % (gas, gas), money("states('%s')|float(0) * states('%s')|float(0)" % (gas, gp)), "mdi:fire", "red", gas), **GAS_})
        if grid_cost and not PW.get("cost_entities"): cb.append(tpl(("{{ states('%s')|float(0)|round(1) }} kWh" % gid) if gid else "Today", money("(" + grid_cost + (" - (" + grid_comp + ")" if grid_comp else "") + ")"), "mdi:cash", "green", gcd or gid))
        for x in PW.get("cost_entities") or []: cb.append(tpl(PW.get("cost_name") or "Electricity", money("states('%s')|float(0)" % x), "mdi:cash", "green", x))
        if et_gas: cb.append({**tpl("{{ state_attr('%s','gas_amount')|float(0)|round(1) }} {{ state_attr('%s','gas_unit') or '' }}" % (et, et), "{% if " + et_ok[:-5] + " %}" + money(eta("gas_cost")) + "{% endif %}", "mdi:fire", "red", et), **GAS_})
        if et_grid: cb.append(tpl("{{ state_attr('%s','import_kwh')|float(0)|round(1) }} kWh" % et, "{% if " + et_ok[:-5] + " %}" + money(eta("electricity_cost")) + "{% endif %}", "mdi:cash", "green", et))
        if len(cost_parts) > 1: cb.append(tpl("Total", money("(" + " + ".join(cost_parts) + ")"), "mdi:cash-multiple", "orange", (PW.get("cost_entities") or [gas or et])[0]))
        costs = {"type": "horizontal-stack", "cards": cb}
        pr = {"type": "custom:price-bars", "entity": price, "before": 2, "after": int(PW.get("price_hours") or 24), "title": PW.get("price_title") or "Price", "labels": True} if price else None   # prices only (no kWh use: the owner removed it)
        pe_ = snap.get("price_entries") or {}
        gtm = next(({"domain": d, "service": a, "data": {"config_entry": pe_[d][0], **x}} for d, (a, x) in PRICE_ACTIONS.items() if pe_.get(d)), None)   # tomorrow's gas price: tomorrow's market price + today's taxes and costs (price-bars.js)
        gpr = {"type": "custom:price-bars", "entity": gp, "history_days": 30, "title": "Gas price", "labels": True, **({"usage": PW["usage_gas"]} if PW.get("usage_gas") else {}), **({"tomorrow": gtm} if gtm else {})} if gp else None   # gas has its own chart: daily prices of the last month, in blue (per m³, not comparable with the kWh bars)
        skip_ = {x for v in PW.values() for x in (v if isinstance(v, list) else [v]) if isinstance(x, str)}   # the sensors of the power settings: grid, solar, battery, home
        reg_ = registry_map_cached(snap); dar_ = {d["id"]: d.get("area_id") for d in snap.get("devices") or []}; an_ = {a["area_id"]: a.get("name") or a["area_id"] for a in snap.get("areas") or []}
        keep_, TOP_HIDDEN[:] = top_power(snap, skip_, H.get("top_power"))   # every power sensor, hidden in Home Assistant or not; no whole-home flow, group or sum of others (engine/top_power.py), none you ignored
        cand_ = [{"entity": e_, "name": fname(e_), "room": an_.get((reg_.get(e_) or {}).get("area_id") or dar_.get((reg_.get(e_) or {}).get("device_id")), "")} for e_ in keep_]
        top = {"type": "custom:yadash-top-power", "title": "Live top power users", "count": 50, "rows": 5, "sensors": sorted(cand_, key=lambda x: x["entity"])} if cand_ else None   # the devices that use the most power now (live, 0 W left out)
        RAW_POPS["#power"] = {"name": "Power", "cards": [x for x in (costs if cb else None, pr, gr, gpr, semlink, pf, top) if x]}   # the phone layout before hidden / order / own cards
        PC = POPS.get("#power") or {}; OLDG = lambda k: {"custom:apexcharts-card|": "custom:yadash-graph-card|", "custom:power-flow-card-plus|": "energy-distribution|"}.get(k, k)   # the power graph was an ApexCharts card, the flow a Power Flow Card Plus: a stored hide / order still finds them
        for card in RAW_POPS["#power"]["cards"]:
            restrict(card, audience((PC.get("card_owners") or {}).get(pkey(card))))
        hid = {OLDG(k) for k in PC.get("hidden") or []}
        if pkey(pr or {}) in hid: pr = None
        if pkey(pf) in hid: pf = None
        if pkey(gpr or {}) in hid: gpr = None
        if pkey(costs) in hid: cb = []
        if pkey(gr) in hid: gr = None
        if pkey(top or {}) in hid: top = None
        own = [copy.deepcopy(c) for c in PC.get("cards") or []]
        if SEMX: own = [c for c in own if not (isinstance(c, dict) and str(c.get("type", "")).startswith("custom:sem-") and c.get("type") != (pf or {}).get("type"))]   # SEM: its flow card is the only SEM card here (owner 2026-12-09); the rest is on the SEM tab
        rank = {OLDG(k): i for i, k in enumerate(PC.get("order") or [])}
        LAND = "(orientation: landscape)"; PORT = "(orientation: portrait)"
        grl = dict(gr, height=204) if gr else None
        if SEMX: left = [x for x in ((costs if cb else None), pr, grl, gpr, top) if x]; right = [x for x in [semlink, pf] if x] + own   # the tall SEM diagram alone on the right
        else: left = [x for x in ((costs if cb else None), pr, grl, gpr) if x]; right = [x for x in [pf, top] if x] + own   # Home Assistant's short flow: the costs on top of the graphs, the flow and the top users on the right   # wide: the costs on top, then the graphs and the top users left, the flow alone right
        port = [x for x in (costs if cb else None, pr, gr, gpr, semlink, pf, top) if x]   # the costs on top, as on wide screens   # the power graph between the electricity and the gas price graphs
        if own:   # your own cards: each in the shorter column, so left and right stay even (rough heights)
            HGT = {"custom:sem-system-diagram-card": 600, "custom:yadash-top-power": 230, "custom:price-bars": 170, "custom:yadash-graph-card": 210, "horizontal-stack": 60}
            hh = lambda L: sum(HGT.get(c.get("type"), 120) for c in L if isinstance(c, dict))
            right = [x for x in right if x not in own]
            for c in own: (left if hh(left) < hh(right) else right).append(c)
        if rank:   # the stored order: the phone layout follows it; on wide screens each of the two columns does (a card keeps its column)
            byr = lambda L: [c for _, c in sorted(enumerate(L), key=lambda x: rank.get(pkey(x[1]), 1000 + x[0]))]
            port = byr(port); left = byr([x for x in left if x not in own]) + [x for x in left if x in own]; right = byr([x for x in right if x not in own]) + [x for x in right if x in own]
        body = [{"type": "vertical-stack", "cards": port + own, "visibility": [{"condition": "screen", "media_query": PORT}]},
                {"type": "horizontal-stack", "cards": [{"type": "vertical-stack", "cards": left}, {"type": "vertical-stack", "cards": right}], "visibility": [{"condition": "screen", "media_query": LAND}]}]
        pop = {"type": "custom:popup-card", "card_type": "pop-up", "hash": "#power", "name": "Power", "icon": "mdi:flash", "full_width_on_mobile": True, "cards": body, "grid_options": {"columns": 12}}
        return [tile_, pop]

    PICKS: dict[str, Any] = {"rooms": {}, "home": {}}   # what the generator picks when nothing is chosen: the forms show these (the same code decides)
    AL = H.get("alerts") or {}
    ALERT_TPL: dict[str, Any] | None = None
    OFFLINE_SCAN: dict[str, Any] | None = None   # the ignore lists of the built-in offline scan (sensor.py OfflineDevicesSensor); None = not used
    OPENINGS: list[str] = []   # the doors and windows of the #openings pop-up and the doors tile (detected, or the stored list; hidden ones left out)
    OPEN_KIND: dict[str, str] = {}   # each one's level now: red / orange when open, inside (never an alert)
    _dev_ents: dict[str, list[str]] = {}
    for _x in snap.get("entities", []):
        if _x.get("device_id"): _dev_ents.setdefault(_x["device_id"], []).append(_x["entity_id"])
    _area_floor = {a["area_id"]: a.get("floor_id") for a in snap.get("areas", [])}
    _lv = {f["floor_id"]: f.get("level") for f in snap.get("floors", []) if f.get("level") is not None}
    GROUND = 0 if 0 in _lv.values() else min(_lv.values()) if _lv else None   # level 0 is the ground floor (HA's own rule), else the lowest floor

    def device_door(e):   # the door of a device (a 3D printer, a fridge, an oven): its device also has a camera, an image, a climate or a vacuum, or more than 20 entities
        if st.get(e, {}).get("attributes", {}).get("device_class") == "garage_door": return False
        es = _dev_ents.get((registry_map_cached(snap).get(e) or {}).get("device_id")) or []
        doms = {x.split(".")[0] for x in es}
        if doms & {"cover", "lock"}: return False   # a garage door opener or a smart lock: a real door
        if sum(1 for x in es if x != e and st.get(x, {}).get("attributes", {}).get("device_class") in ("door", "window", "opening", "garage_door")) > 0: return False   # an alarm panel with several zones: real doors
        return len(es) > 20 or bool(doms & {"camera", "image", "climate", "vacuum"})   # a switch or a speaker alone is no sign (a wall plug, a panel output)

    def floor_kind(e):   # no group, no exception: red on the ground floor (or without a floor), orange higher up
        reg = registry_map_cached(snap).get(e) or {}
        lv = _lv.get(_area_floor.get(reg.get("area_id") or _devs.get(reg.get("device_id"), {}).get("area_id")))
        return "red" if lv is None or GROUND is None or lv == GROUND else "orange"

    def tilt_of(e):   # a tilt sensor on the same device as the window (its id says tilt)
        d = (registry_map_cached(snap).get(e) or {}).get("device_id")
        return next((x for x in _dev_ents.get(d) or [] if x != e and "tilt" in x.split(".", 1)[1] and x.split(".")[0] in ("binary_sensor", "sensor") and x in st), None) if d else None

    opening_users = {}
    def safety_cards():
        nonlocal ALERT_TPL, OPENINGS, OPEN_KIND, OFFLINE_SCAN
        base = {"type": "custom:mushroom-template-card", "layout": "horizontal", "fill_container": True, "grid_options": {"columns": 4, "rows": 1}}
        skip = set(AL.get("exclude") or []) | {e for v in X_ENT.values() for e in v}
        hidden = {e["entity_id"] for e in snap.get("entities", []) if e.get("hidden_by") or e.get("disabled_by")}
        def ids(dom, classes, hide=True): return [e for e, v in st.items() if e.startswith(dom + ".") and v["attributes"].get("device_class") in classes and e not in skip and not (hide and e in hidden)]
        openers = [e for e in ids("binary_sensor", ["door", "window", "opening", "garage_door"]) if not isinstance(st[e]["attributes"].get("entity_id"), list)]   # a group of doors (binary_sensor.contacts) is no door itself
        PICKS["home"]["openings"] = openers
        if AL.get("openings") is not None: openers = [e for e in AL["openings"] if e in st]   # chosen by hand (also sensors without an area): the tile and the pop-up use it
        dev_doors = [e for e in openers if device_door(e)]
        PICKS["home"]["openings_hidden"] = dev_doors
        HID = set(AL["openings_hidden"]) if AL.get("openings_hidden") is not None else set(dev_doors)   # hidden: left out of the tile and the pop-up (device doors start hidden)
        OPENINGS = [e for e in openers if e not in HID]
        EX = {e: v for e, v in (AL.get("opening_kind") or {}).items() if v in ("red", "orange", "inside")}
        def members(g): m = st.get(g, {}).get("attributes", {}).get("entity_id") if g else None; return set(m) if isinstance(m, list) else None
        OG = AL.get("outside_group") if members(AL.get("outside_group")) is not None else None
        CG = AL.get("critical_group") if members(AL.get("critical_group")) is not None else None
        def kind(e):   # an exception first, then the groups, then the floor
            if e in EX: return EX[e]
            if CG and e in members(CG): return "red"
            if OG and e not in members(OG): return "inside"
            return "orange" if CG else floor_kind(e)
        OPEN_KIND = {e: kind(e) for e in OPENINGS}
        out = []
        if AL.get("doors_tile", True) and OPENINGS:
            for e in OPENINGS:
                reg = registry_map_cached(snap).get(e) or {}
                rid = reg.get("area_id") or _devs.get(EDEV.get(e), {}).get("area_id")
                rules = [set(u) for u in (ROOM_USERS.get(rid), ENTITY_USERS.get(e)) if u is not None]
                if rules: opening_users[e] = sorted(set.intersection(*rules))
            def door_tile(visible):
                fb = {e: ("orange" if CG else floor_kind(e)) for e in visible if e not in EX}   # the level when no group holds the sensor
                tilts = {e: t for e in visible if (t := tilt_of(e))}
                oc = ("{% set ex = " + json.dumps(EX) + " %}{% set fb = " + json.dumps(fb) + " %}{% set tl = " + json.dumps(tilts) + " %}"
                      + "{% set og = " + ("(state_attr('%s', 'entity_id') or []) | list" % OG if OG else "none") + " %}"
                      + "{% set cg = " + ("(state_attr('%s', 'entity_id') or []) | list" % CG if CG else "[]") + " %}"
                      + "{% set ns = namespace(r=0, o=0) %}{% for e in " + lst(visible) + " if is_state(e, 'on') %}"
                      + "{% set k = ex.get(e) or ('red' if e in cg else 'inside' if og is not none and e not in og else fb.get(e, 'orange')) %}"
                      + "{% if k == 'red' and tl.get(e) and states(tl[e]) in ['on', 'tilted'] %}{% set k = 'orange' %}{% endif %}"   # tilted: not fully open
                      + "{% if k == 'red' %}{% set ns.r = ns.r + 1 %}{% elif k == 'orange' %}{% set ns.o = ns.o + 1 %}{% endif %}{% endfor %}")
                return {"type": "custom:mushroom-template-card", "layout": "vertical", "fill_container": True, "grid_options": {"columns": 2, "rows": 1},
                            "icon": oc + "{{ 'mdi:door-open' if ns.r else 'mdi:window-open-variant' if ns.o else 'mdi:door-closed-lock' }}", "icon_color": oc + "{{ 'red' if ns.r else 'orange' if ns.o else 'green' }}", "tap_action": {"action": "navigate", "navigation_path": AL.get("doors_tap") or "#openings"}}
            tile = door_tile(OPENINGS)
            if opening_users: summary(tile, [(door_tile(keys), cond) for keys, cond in subsets(OPENINGS, opening_users)])
            out.append(tile)
        if not AL.get("enabled", True): return out
        classes = AL["safety_classes"] if AL.get("safety_classes") is not None else ["smoke", "moisture", "gas", "carbon_monoxide"]   # [] = none on purpose
        PICKS["home"]["safety_classes"] = ["smoke", "moisture", "gas", "carbon_monoxide"]   # the automatic classes (also when none is stored on purpose)
        thr = AL.get("battery_threshold", 20)
        disabled = {e["entity_id"] for e in snap.get("entities", []) if e.get("disabled_by")}
        def dyn(dom, cl):   # the entities of this domain and class, listed at generation time (not disabled or excluded): the alert sensors then
            # listen to these entities only, not to a whole domain (a domain-wide template re-renders on every sensor change); a new entity comes with the
            # regeneration that follows its registry change. owner 2026-12-14: hidden entities still alert (a hidden battery is still low)
            return lst(sorted(e for e, v in st.items() if e.startswith(dom + ".") and v["attributes"].get("device_class") in cl and e not in skip and e not in IGN_E and e not in disabled))
        LD, LB, LBB = dyn("binary_sensor", classes), dyn("sensor", ["battery"]), dyn("binary_sensor", ["battery"])
        off = H.get("offline_devices_entity")
        # Built-in detection (offline_devices_entity unset): YADASH's own sensor (sensor.py OfflineDevicesSensor, engine/offline.py) scans the devices in
        # Python every 5 minutes, with the same rules as the live template it replaces (that one read every state and re-rendered on every change).
        OFFLINE_SCAN = None if off else {"ignore_entities": NO_ALERT, "ignore_devices": NO_ALERT_DEV, "loud": LOUD_ALL}
        OFF = "{% set od = namespace(n=(state_attr('" + (off or OFFLINE_SENSOR) + "','devices') or []) | rejectattr('d', 'in', " + lst(NO_ALERT_DEV) + ") | list) %}"
        off_part = "{% for n in od.n %}{% set it.l = it.l + [{'k':'offline','n':n.n,'d':n.d,'a':n.a}] %}{% endfor %}"
        dan_part = "{% for e in " + LD + " %}{% if is_state(e,'on') %}{% set it.l = it.l + [{'k':'danger','n':state_attr(e,'friendly_name'),'e':e,'d':device_id(e) or '','a':area_name(e) or ''}] %}{% endif %}{% endfor %}"
        # owner 2026-12-14: one item per device (some devices have several battery entities): the lowest level, else the binary sensor; an entity without a device is its own item
        bat_part = ("{% set bt = namespace(l=[], b=[], s=[]) %}"
                    "{% for e in " + LB + " %}{% if states(e)|float(100) < " + str(thr) + " %}{% set bt.l = bt.l + [{'k':'battery','n':state_attr(e,'friendly_name'),'e':e,'d':device_id(e) or '','a':area_name(e) or '','v':states(e)|float(0)}] %}{% endif %}{% endfor %}"
                    "{% for e in " + LBB + " %}{% if is_state(e,'on') %}{% set bt.b = bt.b + [{'k':'battery','n':state_attr(e,'friendly_name'),'e':e,'d':device_id(e) or '','a':area_name(e) or '','v':-1}] %}{% endif %}{% endfor %}"
                    "{% for x in (bt.l | sort(attribute='v')) + bt.b %}{% if (x.d or x.e) not in bt.s %}{% set bt.s = bt.s + [x.d or x.e] %}{% set it.l = it.l + [x] %}{% endif %}{% endfor %}")
        WARN = lambda fin: "{% set it = namespace(l=[]) %}" + bat_part + fin
        # errors = offline devices + danger. The offline part reads the devices attribute of one offline sensor: its own template, rendered at
        # most every OFFLINE_RATE s (a device counts as offline after 10 minutes anyway); the danger part watches its listed entities and stays immediate.
        # The sensor joins the two lists (offline first, as before) and its state is their count.
        ALERT_TPL = {"errors": {"items_integrations": "{{ state_attr('" + FAILED_INT_SENSOR + "','items') or [] }}",   # failed integrations first (a Python sensor: changes only when an integration does)
                                "items_offline": OFF + "{% set it = namespace(l=[]) %}" + off_part + "{{ it.l }}", "items_danger": "{% set it = namespace(l=[]) %}" + dan_part + "{{ it.l }}",
                                "merge": {"items": ["items_integrations", "items_offline", "items_danger"]}, "rate_limit": {"items_offline": OFFLINE_RATE}, "state_from": "items"},
                     "warnings": {"items": WARN("{{ it.l }}"), "state_from": "items"}}   # the state is the count of items (one render, not two)
        SE, SW = G["alert_sensors"]
        alerts = dict(base, primary="", secondary="", tap_action={"action": "navigate", "navigation_path": "#alerts"})
        alerts.pop("grid_options", None)
        alerts["card_mod"] = {"style": ":host{display:block} mushroom-shape-icon,.icon{display:none !important} ha-card{height:56px !important} .content{padding-left:4px !important;gap:4px !important}"}
        glance = {"type": "custom:alert-glance", "errors": SE, "warnings": SW, "style": "position:absolute;top:0;bottom:0;right:0;left:0;z-index:2;pointer-events:none;border-radius:var(--ha-card-border-radius,12px);overflow:hidden"}
        out.append({"type": "vertical-stack", "cards": [alerts, glance], "grid_options": {"columns": 4, "rows": 1}, "card_mod": {"style": NOGAP}})
        out.append({"type": "custom:popup-card", "card_type": "pop-up", "hash": "#alerts", "name": G["text_alerts"], "icon": "mdi:bell-alert", "full_width_on_mobile": True, "cards": [{"type": "custom:alert-list", "entities": [SE, SW], "ignore": True, "grid_options": {"columns": 12}}], "grid_options": {"columns": 12}})
        return out

    VC = H.get("vacuum") or {}

    PERSONAL_VAC = any(VC.get(k) for k in ("map_card", "mode_select", "map_select", "maps"))   # legacy: the Xiaomi map layout of one house, kept as it is (not in the UI)

    def vacuum_popup():
        V = VC["entity"]
        if not PERSONAL_VAC:   # any vacuum: the bundled generic card (own cards can be added next to it)
            return {"type": "custom:popup-card", "card_type": "pop-up", "hash": "#vacuum", "name": VC.get("name") or "Vacuum", "icon": "mdi:robot-vacuum", "entity": V, "full_width_on_mobile": True,
                    "cards": [{"type": "custom:yadash-vacuum-card", "entity": V, "grid_options": {"columns": 12}}], "grid_options": {"columns": 12}}
        base = copy.deepcopy(VC.get("map_card") or {"type": "custom:xiaomi-vacuum-map-card", "entity": V})
        base.pop("grid_options", None); base["map_locked"] = True
        base["card_mod"] = {"style": ".icons-list { flex-wrap: nowrap !important; justify-content: space-evenly !important; } xvmc-icon { flex: 1 1 0; min-width: 0; width: auto; }\n"}
        conds = []
        maps = VC.get("maps") or []
        for m in maps:
            c = copy.deepcopy(base); c["map_source"] = {"camera": m["image"]}
            r = m.get("portrait_ratio")
            if r: c["card_mod"] = {"style": c["card_mod"]["style"] + "#map-zoomer{transform-origin:0 0;transform:translateY(%.1f%%) scale(%.4f) rotate(-90deg);margin-bottom:-%.1f%%}\n" % (r * r * 100, r, (1 / r - r) * 100)}
            conds.append({"type": "conditional", "conditions": [{"entity": VC["map_select"], "state": m["option"]}], "card": c} if VC.get("map_select") else c)
        if not maps: conds = [base]
        def fchip(sp, ic): return {"type": "template", "icon": ic, "content": sp.replace("_", " ").title(), "icon_color": "{{ 'blue' if state_attr('%s','fan_speed')=='%s' else 'grey' }}" % (V, sp), "tap_action": {"action": "perform-action", "perform_action": "vacuum.set_fan_speed", "target": {"entity_id": V}, "data": {"fan_speed": sp}}}
        FS = {"quiet": "mdi:volume-low", "balanced": "mdi:scale-balance", "turbo": "mdi:fan-speed-2", "max": "mdi:fan-speed-3"}
        speeds = [s for s in st.get(V, {}).get("attributes", {}).get("fan_speed_list", []) if s in FS] or []
        ctl = [{"type": "custom:vacuum-rooms", "entity": V, **({"map_entity": VC["map_select"], "floors": True} if VC.get("map_select") else {}), "label": "Clean"}]
        if speeds: ctl.append(dict(BB.chips_row([fchip(s, FS[s]) for s in speeds], rows=1, align="center"), yadash_type="custom:mushroom-chips-card"))   # yadash_type: saved sizes keep their key
        head = [dict(BB.select(VC["mode_select"], "Cleaning mode"), yadash_type="custom:mushroom-select-card")] if VC.get("mode_select") else []
        return {"type": "custom:popup-card", "card_type": "pop-up", "hash": "#vacuum", "name": VC.get("name") or "Vacuum", "icon": "mdi:robot-vacuum", "entity": V, "full_width_on_mobile": True, "cards": head + ctl + conds, "grid_options": {"columns": 12}, "_vacuum": True}

    CAMS = H.get("cameras_popup") or {}

    def cameras_popup():
        cards = copy.deepcopy(CAMS.get("cards") or []) or [{"type": "picture-entity", "entity": c, "camera_view": "live", "show_state": False, "tap_action": {"action": "more-info"}, "hold_action": {"action": "none"}, "grid_options": {"columns": 12}} for c in CAMS.get("cameras") or []]
        return {"type": "custom:popup-card", "card_type": "pop-up", "hash": "#cameras", "name": G["text_cameras"], "icon": "mdi:cctv", "full_width_on_mobile": True, "cards": cards, "grid_options": {"columns": 12}, "_cameras": True}

    AS = H.get("assistant") or {}

    def assistant_cards():
        if not AS.get("enabled") or "chat-assistant" not in (snap.get("cards") or []): return [], None   # the card is not provided here (a stored "on" is kept, nothing is drawn): no "custom element doesn't exist"
        chip = {"type": "custom:mushroom-chips-card", "chips": [{"type": "template", "icon": "mdi:assistant", "content": "", "tap_action": {"action": "navigate", "navigation_path": "#assistant"}}], "grid_options": {"columns": 2}, "alignment": "start", "styles": ASSIST_CHIP_CSS}
        chip = own_chips(chip)
        base = {"type": "custom:chat-assistant", "height": "70vh", "show_header": True, "grid_options": {"columns": 12}}
        lu = AS.get("listen_users") or []
        if lu:
            cards = [dict(base, **({"pipeline": AS["pipeline"]} if AS.get("pipeline") else {}), start_listening=True, visibility=[{"condition": "user", "users": lu}]),
                     dict(base, **({"pipeline": AS["main_pipeline"]} if AS.get("main_pipeline") else {}), visibility=[{"condition": "not", "conditions": [{"condition": "user", "users": lu}]}])]
        else: cards = [dict(base, **({"pipeline": AS["pipeline"]} if AS.get("pipeline") else {}))]
        pop = {"type": "custom:popup-card", "card_type": "pop-up", "hash": "#assistant", "name": "Assistant", "icon": "mdi:assistant", "full_width_on_mobile": True, "cards": cards, "grid_options": {"columns": 12}}
        return [chip], pop

    # ---------- pop-up conversion ----------
    def popup_swipes():
        out = {}
        if MAIN and TVP and ATVP:
            m = "#" + phash(MAIN)
            out = {m: {"prev": "#remote-tv-home", "next": "#remote-atv-home"}, "#remote-atv": {"prev": m, "next": "#remote-tv-home"}, "#remote-atv-home": {"prev": m, "next": "#remote-tv-home"},
                   "#remote-tv": {"prev": "#remote-atv-home", "next": m}, "#remote-tv-home": {"prev": "#remote-atv-home", "next": m}}
        return out
    SWIPES = popup_swipes()
    PO = ADV.get("popup_overrides") or {}

    def popup_card(p):
        h = p["hash"]; cards = [c for c in p.get("cards", []) if c.get("type") != "custom:popup-swipe"]
        fav = any(c.get("type") == "custom:sonos-favorites" for c in cards)
        n = {"type": "custom:popup-card", "hash": h, "name": p.get("name"), "icon": p.get("icon"), "cards": cards, "grid_options": p.get("grid_options", {"columns": 12})}
        if h.startswith("#remote-"): n.update(width="430px", safe_area=False, padding="4px 12px 12px", movable=True)
        elif fav: n["safe_area"] = False
        if h.startswith("#room-"): n["width"] = p.get("_width") or G["room_popup_width"]
        if p.get("show_header"): n["show_header"] = True   # a title row (the colour pop-ups: the light's name)
        if h in ("#cars", "#cameras"): n.update(width="2 columns", window_columns=2)
        if h == "#power": n["width"] = "clamp(520px, 520px + (100vw - 100vh) * 2, 1000px)"
        if p.get("_vacuum"): n.update(window_columns=2, landscape_width="calc(100vw - 144px)", styles=VACUUM_POPUP_CSS)
        if p.get("_padding"): n["padding"] = p["_padding"]
        if h.startswith("#person-"): n.update(styles=POPUP_PERSON_LAND, close_button=True)   # full screen in landscape: nothing to tap beside it, so it needs the x
        if p.get("visibility"): n["visibility"] = p["visibility"]
        if p.get("yadash_owners"): n["yadash_owners"] = p["yadash_owners"]
        restrict(n, linked_users.get(h))
        if h == "#people":
            for c in cards: restrict(c, PERSON_USERS.get(c.get("entity")))
            if all(p in PERSON_USERS for p in PEOPLE):
                restrict(n, {u for p in PEOPLE for u in PERSON_USERS[p]})
        if h.startswith("#person-"):
            restrict(n, PERSON_USERS.get("person." + h[8:]))
            restrict(n, SECTION_USERS.get("people"))
        section = {"#cars": "ev", "#openings": "doors", "#assistant": "assist"}.get(h, h[1:])
        restrict(n, SECTION_USERS.get(section))
        n.update(SWIPES.get(h, {}))
        n.update(copy.deepcopy(PO.get(h) or {}))
        return {k: v for k, v in n.items() if v is not None}

    POPS = H.get("popups") or {}   # per Home pop-up: hidden / order of its generated cards (by pkey) + own cards
    RAW_POPS: dict[str, dict[str, Any]] = {}   # per pop-up: its generated cards before those settings (the edit list asks for them: no second generation)

    def pop_cards(h, cards):
        cfg = POPS.get(h) or {}
        if not cfg: return cards
        hidden = set(cfg.get("hidden") or []); rank = {k: i for i, k in enumerate(cfg.get("order") or [])}
        owners = cfg.get("card_owners") or {}
        keep = [restrict(c, audience(owners.get(pkey(c)))) for c in cards if pkey(c) not in hidden]
        sizes = cfg.get("sizes") or {}   # per card (pkey): its width in the 12-column grid of the pop-up
        def sized(c, sz):   # a stored size: columns (int), or {columns, rows} (rows: a number of grid rows, or "auto")
            g = dict(c.get("grid_options") or {})
            if isinstance(sz, dict):
                if sz.get("columns") is not None: g["columns"] = sz["columns"]
                if sz.get("rows") is not None: g["rows"] = sz["rows"]
            else: g["columns"] = sz
            return narrow_inline(dict(copy.deepcopy(c), grid_options=g))
        if sizes: keep = [sized(c, sizes[pkey(c)]) if pkey(c) in sizes else c for c in keep]
        keep = [c for _, c in sorted(enumerate(keep), key=lambda x: rank.get(pkey(x[1]), 1000 + x[0]))]
        return keep + [dict(copy.deepcopy(c), grid_options=c.get("grid_options", {"columns": 12})) for c in cfg.get("cards") or []]

    HOLD_TYPES = ("tile", "button", "entity-button", "light", "custom:mushroom-", "custom:yadash-light-slider", "template", "entity")

    def add_hold(n):
        if isinstance(n, list):
            for x in n: add_hold(x)
        elif isinstance(n, dict):
            if n.get("card_type") != "pop-up" and isinstance(n.get("entity"), str) and "hold_action" not in n and any(str(n.get("type", "")).startswith(t) for t in HOLD_TYPES):
                n["hold_action"] = {"action": "more-info"}
            for v in n.values():
                if isinstance(v, (list, dict)): add_hold(v)

    # ---------- build ----------
    SECS = {}   # id(card) -> the Home section it belongs to (config_flow.HOME_SECTIONS key): the Settings list follows the dashboard order with it
    def sec(key, cards):
        for c in cards:
            SECS[id(c)] = key
            if c.get("card_type") != "pop-up": restrict(c, SECTION_USERS.get(key))
        return cards
    _T("prep")
    stat = status_cards()
    sf = safety_cards()
    _T("status+safety")
    doors_tile = sec("doors", [c for c in sf if c.get("type") == "custom:mushroom-template-card"])
    rest_sf = sec("alerts", [c for c in sf if c not in doors_tile])
    for k in ("lock", "alarm", "weather", "car"):
        if k in stat: sec({"lock": "locks", "alarm": "alarm", "weather": "weather", "car": "ev"}[k], [stat[k]])
    chip_cards, assist_pop = assistant_cards()
    top = sec("assist", list(chip_cards))   # no top bar of status chips: the HA header has only the dashboard tabs (owner decision 2026-12-08)
    TT = H.get("tts") or {}
    TTP = [x for x in TT.get("players") or [] if x not in HID]
    if TTP:
        right = bool(chip_cards and H.get("assist_right"))   # the assist button swapped to the right of the talk field (the edit mode)
        tp = tts_pill(TTP, TT.get("hint") or G["text_say"], own=TT.get("presets"), style=TT.get("style") or (f"margin-{'right' if right else 'left'}:calc(-20% + 48.4px);margin-top:-17px;margin-bottom:0 !important" if chip_cards else ""), background="rgba(var(--rgb-primary-text-color, 255, 255, 255), .08)", blur=True)
        tp["grid_options"] = {"columns": 10 if chip_cards else 12}
        if chip_cards: tp["narrow_style"] = "margin-top:-12px;margin-bottom:0 !important"
        top.append(restrict(tp, SECTION_USERS.get("talk")))
        if right: chip_cards[0]["alignment"] = "end"; top.remove(chip_cards[0]); top.append(chip_cards[0])

    def ev_charge(s):
        """The charging controls of a car's pop-up, from EV Smart Charging or SEM."""
        E, out = s["entities"], []

        def ic(role, name, icon, **kw):   # a select or number of the charger on one line (custom:yadash-inline-control)
            if role not in E: return
            if E[role].split(".")[0] in ("select", "input_select"):   # a choice: Bubble Card's select (the name left, the pull-down right)
                out.append({"type": BB.BUBBLE, "card_type": "select", "entity": E[role], "name": name, "icon": icon, "show_state": True, "scrolling_effect": False, "yadash_glide": True, "styles": BB.icon_css("var(--state-icon-color)") + ".bubble-icon-container { border-radius: 50% !important; width: 36px !important; height: 36px !important; min-width: 36px !important; }\n.bubble-name { font-weight: 500 !important; }\n.bubble-name { font-size: 14px !important; font-weight: 500 !important; } .bubble-state { font-size: 12px !important; opacity: .8 !important; }\n" + ".bubble-buttons-container { position: absolute !important; inset: 0 !important; width: auto !important; height: auto !important; z-index: 1 !important; pointer-events: none !important; }\n.bubble-dropdown-container { position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; opacity: 0 !important; }\n.bubble-dropdown-select { width: 100% !important; height: 100% !important; } .bubble-dropdown-arrow { display: none !important; }\n.bubble-main-icon-container { position: relative !important; z-index: 2 !important; } .bubble-state::after { content: ' ▾'; opacity: .8; }\n", "grid_options": {"columns": 6, "rows": 1}, **kw})   # the icon as on our other tiles; the pull-down button glass
            else: out.append({"type": "custom:yadash-inline-control", "entity": E[role], "name": name, "icon": icon, "grid_options": {"columns": 6, "rows": 1}, **kw})   # an amount: our own - value + pill
        def t(role, name, cols=6, **kw):
            if role in E: out.append({"type": "tile", "entity": E[role], **({"name": name} if name else {}), "grid_options": {"columns": cols}, "icon_tap_action": {"action": "more-info"}, **kw})   # icon_tap_action: Home Assistant draws its round icon circle, as on the other charge tiles

        if s["system"] == "evsc":
            t("status", "Charging status", 12, icon="mdi:information-box-outline")
            press = lambda r: {"tap_action": {"action": "perform-action", "perform_action": "button.press", "target": {"entity_id": E.get(r)}}, "icon_tap_action": {"action": "perform-action", "perform_action": "button.press", "target": {"entity_id": E.get(r)}}, "hide_state": True}
            t("start", "Start charging", icon="mdi:play", **press("start"))
            t("stop", "Stop charging", icon="mdi:stop", **press("stop"))
            for role, name, icon in (("charger_switch", "Charger power", "mdi:ev-plug-type2"), ("connected", "EV connected", "mdi:ev-station"), ("continuous", "Continuous", "mdi:all-inclusive"), ("keep_on", "Keep powered", "mdi:pin")):
                t(role, name, icon=icon, tap_action={"action": "toggle"})
            out.append({"type": "custom:yadash-ev-plan-card", "entity": E["charging"], **({"level": E["low_price"]} if "low_price" in E else {}), "grid_options": {"columns": 12}})
        else:
            t("charge_by", "Charge by")
            t("pause", "Pause charging", tap_action={"action": "perform-action", "perform_action": "button.press", "target": {"entity_id": E.get("pause")}}, hide_state=True)
            cw = 6 if "connected_switch" in E else 12
            if "mode" in E and "start_stop" in E:   # in place of "Plugged in" (owner 2026-12-11): mode "now" + the charger on; the mode before comes back when done (charge_now.py)
                data = {"mode": E["mode"], "switch": E["start_stop"], **{k: E[r] for k, r in (("pause", "pause"), ("connected", "connected"), ("power", "power")) if r in E}}
                now = "is_state('%s','now') and is_state(entity,'on')" % E["mode"]   # also check the charger switch: the previous mode may have disappeared
                out.append(dict(BB.button(E["start_stop"], "{{ 'Charging now' if " + now + " else 'Charge now' }}", "mdi:lightning-bolt", None, "{{ 'amber' if " + now + " else 'grey' }}",
                                          {"action": "perform-action", "perform_action": "yadash.charge_now", "data": data}, extra_css=".bubble-icon-container { border-radius: 50% !important; width: 36px !important; height: 36px !important; min-width: 36px !important; }\n.bubble-name { font-weight: 500 !important; }\n"), grid_options={"columns": cw}))
            elif "connected" in E:   # one line: "Plugged in" or "Not plugged in" (the plug at any charger; the house is the switch next to it)
                out.append(dict(BB.button(E["connected"], "{{ 'Plugged in' if is_state(entity,'on') else 'Not plugged in' }}", "mdi:ev-plug-type2", None, "{{ 'amber' if is_state(entity,'on') else 'grey' }}", extra_css=".bubble-icon-container { border-radius: 50% !important; width: 36px !important; height: 36px !important; min-width: 36px !important; }\n.bubble-name { font-weight: 500 !important; }\n"), grid_options={"columns": cw}))   # the plug, not the charging state: the charge mode below says that
            if "connected_switch" in E:   # one line: connected to the house charger or not; a tap toggles it
                out.append(dict(BB.button(E["connected_switch"], "{{ 'Connected to home' if is_state(entity,'on') else 'Not connected to home' }}", "mdi:home-lightning-bolt-outline", None, "{{ 'amber' if is_state(entity,'on') else 'grey' }}", {"action": "toggle"}, extra_css=".bubble-icon-container { border-radius: 50% !important; width: 36px !important; height: 36px !important; min-width: 36px !important; }\n.bubble-name { font-weight: 500 !important; }\n"), grid_options={"columns": 6}))   # your own switch: its own name and icon
            ic("mode", "Charge mode", "mdi:lightning-bolt")   # one line: name left, the choice in a small pill right
            ic("target_type", "Target in", "mdi:target")
            for kind, state in (("kwh", "kwh"), ("soc", "soc")):
                for role, name in (("min_" + kind, "Min. charge"), ("max_" + kind, "Max. charge")):
                    vis = {"visibility": [{"condition": "state", "entity": E["target_type"], "state": state}]} if "target_type" in E else {}
                    lst = {"from": 0, "to": 50} if role.startswith("min") else {"from": 50, "to": 100}   # a list of choices in 5 % steps (owner 2026-12-11): Min. up to half, Max. from half; in kWh the steps are 5 % of the battery size
                    if kind == "kwh" and "capacity" in E: lst["capacity"] = E["capacity"]
                    ic(role, name, "mdi:arrow-collapse-up" if role.startswith("min") else "mdi:arrow-collapse-down", **vis, **({"list": lst} if kind == "soc" or "capacity" in E else {}))   # kWh without a known battery size: the - value + control
            t("power", "Charging power")
            t("session", "Session energy")
            t("solar_share", "Solar share")
            if "plan" in E: out.append({"type": "custom:yadash-ev-plan-card", "entity": E["plan"], "demand": "ev:" + s["id"].split(":", 1)[1], "grid_options": {"columns": 12}})
        return ([{"type": "heading", "heading": "Charging", "grid_options": {"columns": "full"}}] + out) if out else []

    EV_METERS = {}

    def ev_stuff():
        """Electric cars (found by device, or the cars chosen in the options): a Home tile + a pop-up per car. A personal car tile (home.car) keeps its own."""
        E = H.get("ev") or {}
        if "ev" in (H.get("hidden") or []): return [], []
        if (H.get("car") or {}).get("entity") and not E.get("cars"): return [], []
        cars = cars_of(snap, E); CC = car_climates(snap, E)
        chargers = detect_chargers(snap, include_switch_only=True); setups = charge_setups(snap)
        listed = set(E["chargers"]) if E.get("chargers") is not None else None
        linked, selected_setups, meters, charging_states, plug_states = {}, {}, {}, {}, {}
        for car in cars:
            battery, area = car["battery"], car.get("area_id")
            linked[battery] = [ch for ch in chargers if
                               (bool({ch.get("power"), ch["device_id"]} & listed) if listed is not None else
                                ch.get("area_id") == area and (area or (len(cars) == 1 and len(chargers) == 1)))]
            setup = selected_setups[battery] = setup_for(setups, battery, len(cars), (E.get("control") or {}).get(battery))
            controls = setup["entities"] if setup else {}
            unique_area = area and sum(other.get("area_id") == area for other in cars) == 1
            meters[battery] = charger_evidence(snap, linked[battery], listed, controls.get("start_stop") or controls.get("charger_switch"),
                                              len(cars) == 1 or unique_area, area if len(cars) > 1 else None)
        used_power, used_switches = zip(*meters.values()) if meters else ((), ())
        tiles, pops = [], []
        names = {c["battery"]: (E.get("names") or {}).get(c["battery"]) or c["name"] for c in cars}
        hashes = {b: "#ev-" + (re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "car") for b, name in names.items()}
        # Keep legacy keys for unique names. Ambiguous edits must not be applied to another car.
        reserved = {"#ev-cars"} if len(cars) > 1 else set()
        for c in cars:
            b = c["battery"]
            name, h = names[b], hashes[b]
            # A double dash cannot occur in a name slug. Keep an edited key after a rename.
            car_key = "#ev-car--" + b.replace(".", "-").replace("_", "-")
            if car_key in POPS or h in reserved or list(hashes.values()).count(h) > 1:
                h = car_key
            CH = ("is_state('" + c["charging"] + "','on')") if c.get("charging") else "false"; BAT = "states('" + b + "') | float(0)"
            PL = ("is_state('" + c["plug"] + "','on')") if c.get("plug") else "false"
            power, switch = meters[b]
            meter_config = {}
            unique_charger = (power or switch) and (not power or used_power.count(power) == 1) and (not switch or used_switches.count(switch) == 1)
            if unique_charger and re.fullmatch(r"sensor\.[a-z0-9_]+", b):
                meter = "sensor.yadash_ev_meter_" + b.removeprefix("sensor.")
                EV_METERS[meter] = {"power": power, "switch": switch}
                meter_config["charger_meter"] = meter
                if c.get("charging"):
                    meter_config["charging"] = c["charging"]
                CH = f"(not is_state('{meter}', 'off') and (is_state('{meter}', 'charging') or {CH}))"
                if c.get("plug"):
                    PL = f"({PL} and not is_state('{meter}', 'off') and not is_state('{meter}', 'charging'))"
            charging_states[b], plug_states[b] = CH, PL
            tiles.append({"type": "custom:mushroom-template-card", "layout": "vertical", "fill_container": True, "grid_options": {"columns": 2, "rows": 1}, "entity": b, "icon": "mdi:car-electric",   # the look of the personal car tile: icon + battery badge
                          "icon_color": "{% set b = " + BAT + " %}{{ 'green' if " + CH + " else 'red' if b < 20 else 'orange' if b < 40 else 'blue' }}",
                          "badge_icon": car_badge(CH, PL), "badge_color": car_badge_color(CH),
                          "tap_action": {"action": "navigate", "navigation_path": h}, **car_ring(BAT)})
            tl = []
            for k, nm in (("charge_switch", "Charging"), ("charge_button", "Start charging")):
                if c.get(k):
                    tl.append({"type": "tile", "entity": c[k], "name": nm, "tap_action": {"action": "toggle"} if k == "charge_switch" else {"action": "perform-action", "perform_action": "button.press", "target": {"entity_id": c[k]}}})
            if c.get("plug"):
                plug_card = {"type": "tile", "entity": c["plug"], "name": "Plug"}
                if linked_meter := meter_config.get("charger_meter"):
                    plug_card = {"type": "conditional", "conditions": [{"condition": "state", "entity": linked_meter, "state_not": ["off", "charging"]}], "card": plug_card}
                tl.append(plug_card)
            if c.get("lock"): tl.append({"type": "tile", "entity": c["lock"], "name": "Lock", "features": [{"type": "lock-commands"}]})
            for b2 in c.get("buttons") or []:
                tl.append({"type": "tile", "entity": b2, "name": fname(b2).replace(name, "", 1).strip() or fname(b2), "tap_action": {"action": "perform-action", "perform_action": "button.press", "target": {"entity_id": b2}}})
            for ch in linked[b]:
                for k, nm in (("charge_switch", ch["name"]), ("power", ch["name"] + " power"), ("energy", ch["name"] + " energy")):
                    if ch.get(k): tl.append({"type": "tile", "entity": ch[k], "name": nm})
            GR = ((E.get("groups") or {}).get(b) or {}); CSW = (E.get("connected_switch") or {}).get(b)   # entities added to a group in edit mode; the Connected switch picked there
            tl += [entity_card(e) for e in GR.get("car") or [] if e in st]
            cards = [{"type": "custom:yadash-ev-card", "battery": b, **meter_config, **({"name": name} if (E.get("names") or {}).get(b) else {}), **({"cost": EVC, **({"cost_total": True} if len(cars) > 1 or len(EV_COST["energy"]) > 1 else {})} if EVC else {}), "grid_options": {"columns": 12}}]
            if tl: cards.append({"type": "grid", "columns": 2, "square": False, "cards": tl, "grid_options": {"columns": 12}, "yadash_group": {"battery": b, "group": "car", "name": "Car", "entities": GR.get("car") or []}})
            if CC.get(b): cards.append({"type": "tile", "entity": CC[b], "name": "Climate", "features": [{"type": "climate-hvac-modes"}, {"type": "target-temperature"}], "features_position": "bottom", "grid_options": {"columns": 12}})   # the car's air conditioning: on / off and target temperature
            if c.get("limit"): cards.append({"type": "tile", "entity": c["limit"], "name": "Charge limit", "features": [{"type": "numeric-input", "style": "slider"}], "features_position": "bottom", "grid_options": {"columns": 12}})
            tr = (E.get("trackers") or {}).get(b) or c.get("tracker")   # the chosen one, else the car device's own
            if tr: cards.append({"type": "map", "entities": [tr], "default_zoom": 14, "aspect_ratio": "16:9", "grid_options": {"columns": 12}})
            s = selected_setups[b]
            if s and CSW: s = dict(s, entities=dict(s["entities"], connected_switch=CSW))
            if s:
                ctl = ev_charge(s)
                both = car_setups(setups, b, len(cars))
                if len(both) > 1 and ctl:   # EVSC and SEM can both serve this car: one card holds both sets of controls, so its switch is instant
                    both[s["system"]] = s
                    sets = [{"id": both[k]["id"], "name": k.upper(), "cards": [c for c in ev_charge(both[k]) if c.get("entity") not in {both[k]["entities"].get(r) for r in ("status", "connected", "connected_switch")} - {None}]} for k in ("evsc", "sem")]
                    if all(x["cards"] for x in sets):
                        ctl = [{"type": "custom:yadash-ev-control-card", "battery": b, "selected": s["id"], "sets": sets, "grid_options": {"columns": 12}}]
                have_ = {c.get("entity") for c in ctl}
                ctl += [dict(entity_card(e), grid_options={"columns": 6}) for e in GR.get("charging") or [] if e in st and e not in have_]   # an added entity that is already here (e.g. the Connected at home switch) once: two cards for one entity share one edit key, and the second one could not be edited
                G_ = {"battery": b, "group": "charging", "name": "Charging", "entities": GR.get("charging") or [], "connected_switch": CSW or ""}
                ctl = [dict(x, yadash_group=G_) for x in ctl]   # every charging card opens the group settings in edit mode
                cards[1:1] = ctl   # right under the car card
            pops.append({"type": "custom:popup-card", "card_type": "pop-up", "hash": h, "name": name, "icon": "mdi:car-electric", "full_width_on_mobile": True, "cards": cards, "grid_options": {"columns": 12}})
        if len(pops) > 1:   # two or more cars: one tile (the first car's entity, so its stored place stays) and one pop-up with a car switch at the top
            def combined(cars, base):
                CHS = [charging_states[c["battery"]] for c in cars]
                CH = "(" + " or ".join(CHS) + ")" if CHS else "false"   # any car charging
                BAT = "[" + ", ".join("states('" + c["battery"] + "')" for c in cars) + "] | select('is_number') | map('float') | list"   # else the car with the lowest battery (a car with no value is left out)
                BAT = "(" + BAT + ") | min if (" + BAT + ") else 0"
                col = "{% set b = " + BAT + " %}{{ 'green' if " + CH + " else 'red' if b < 20 else 'orange' if b < 40 else 'blue' }}"
                PLS = [plug_states[c["battery"]] for c in cars if c.get("plug")]
                return dict(base, icon_color=col, badge_color=car_badge_color(CH), **car_ring(BAT), tap_action={"action": "navigate", "navigation_path": "#ev-cars"},
                              badge_icon=car_badge(CH, "(" + " or ".join(PLS) + ")" if PLS else "false"))
            tile = combined(cars, tiles[0])
            if CAR_USERS:
                by_battery = {c["battery"]: (c, t) for c, t in zip(cars, tiles)}
                summary(tile, [(combined([by_battery[k][0] for k in keys], by_battery[keys[0]][1]), cond)
                               for keys, cond in subsets(by_battery, CAR_USERS)])
            tiles = [tile]
            for p_ in pops: RAW_POPS.setdefault(p_["hash"], {"name": p_["name"], "cards": list(p_["cards"])})   # edit mode: each car in the Cars pop-up is edited as its own pop-up
            sw = {"type": "custom:yadash-ev-cars-card", "cars": [{"name": p["name"], "hash": p["hash"], **({"users": CAR_USERS[b]} if b in CAR_USERS else {}), "cards": pop_cards(p["hash"], p["cards"]) if p["hash"] in POPS else p["cards"]} for p, b in zip(pops, (c["battery"] for c in cars))], "grid_options": {"columns": 12}}   # a pop-up of one car edited earlier keeps those settings
            pops = [{"type": "custom:popup-card", "card_type": "pop-up", "hash": "#ev-cars", "name": "Cars", "icon": "mdi:car-electric", "full_width_on_mobile": True, "cards": [sw], "grid_options": {"columns": 12}}]
            if all(c["battery"] in CAR_USERS for c in cars):
                restrict(pops[0], {u for c in cars for u in CAR_USERS[c["battery"]]})
        elif pops:
            restrict(tiles[0], CAR_USERS.get(cars[0]["battery"]))
            restrict(pops[0], CAR_USERS.get(cars[0]["battery"]))
        for pop in pops: restrict(pop, SECTION_USERS.get("ev"))
        return tiles, pops

    EVT, EVP = ev_stuff()
    _T("ev")
    # top row (2 columns each): camera + people always shown, weather too; doors, lock, car fold with the Home header
    _pc = person_cards(PEOPLE)
    if PERSON_USERS and PEOPLE:
        summary(_pc[-1], [(person_cards(keys)[-1], cond) for keys, cond in subsets(PEOPLE, PERSON_USERS)])
    for c in _pc: sec("cameras" if c.get("type") == "custom:camera-snapshot-card" else "people", [c])
    sec("ev", EVT)
    row = [("plain", c) for c in _pc] + [("fold", c) for c in doors_tile] + ([("fold", stat["lock"])] if "lock" in stat else []) + ([("fold", stat["alarm"])] if "alarm" in stat else []) + ([("plain", stat["weather"])] if "weather" in stat else []) + ([("fold", stat["car"])] if "car" in stat else []) + [("fold", c) for c in EVT]
    tids = _unique([uid(c) for _, c in row])
    SEC_TILES = {}   # section -> its top tiles (ids as in TILES)
    for t, (_, c) in zip(tids, row):
        if SECS.get(id(c)): SEC_TILES.setdefault(SECS[id(c)], []).append(t)
    _to = [i for u in H.get("top_order") or [] if isinstance(u, str) for i in (SEC_TILES.get(u[4:], []) if u.startswith("sec:") else [u])]   # "sec:<key>": the Top tiles picker showed a hidden section, its tiles go there
    row = [r for _, r in _ordered(list(zip(tids, row)), _to)]
    TILES = _unique([uid(c) for _, c in row])   # the tiles in the order shown (the edit mode drags them)
    # fewer than 6: the tiles share the full width evenly (12 / n columns; 5 tiles: one row of equal parts)
    n = len(row); w = 12 // n if n and 12 % n == 0 else 2
    _hsz = lambda u, d: max(3, min(12, int((H.get("sizes") or {}).get(u) or d)))
    if n >= 5:   # five or six tiles: one stack of equal parts; more: two equal stacks
        cells = [c if kind == "plain" else fold(CATN["home"], [c])[0] for kind, c in row]
        for c in cells: c.pop("grid_options", None)
        for pi, part in enumerate([cells] if n <= 6 else [cells[:(n + 1) // 2], cells[(n + 1) // 2:]]):
            top.append({"type": "horizontal-stack", "cards": part, "grid_options": {"columns": 12, "rows": 1}, "_uid": "top-tiles" if pi == 0 else "top-tiles-%d" % (pi + 1)})
    else:
        for kind, c in row:
            c["grid_options"] = dict(c.get("grid_options", {}), columns=_hsz(uid(c), w))   # home.sizes[uid]: a width set by dragging the edge in the edit mode
            top += [c] if kind == "plain" else fold(CATN["home"], [c])
    _T("top tiles")
    _pw = sec("power", power_cards())
    _T("power")
    if not _pw:   # no energy tile: the alerts tile takes the whole row, its counters with their names
        todo = list(rest_sf)
        while todo:
            x = todo.pop()
            if isinstance(x, list): todo.extend(x)
            elif isinstance(x, dict):
                kids = x.get("cards") or []
                al = next((k for k in kids if isinstance(k, dict) and k.get("type") == "custom:alert-glance"), None)
                if al: al["wide"] = True; x["grid_options"] = dict(x.get("grid_options") or {}, columns=12)
                todo.extend(x.values())
    top += fold(CATN["home"], _pw + rest_sf)
    vac, clim = climate_cards()
    _T("climate")
    sec("vacuum", vac)
    clim = sec("climate", fold(CATN["climate"], clim))
    _pl = sec("media", home_players() if "media" not in (H.get("hidden") or []) else [])   # the x on the main screen carousel: off on the main screen only (the players stay in the room pop-ups)
    _T("home players")
    for c in _pl: c["_grp"] = "media"
    top += _pl + vac + clim
    _pulled = {}   # a generated Home unit moved into a group of your own (edit mode): home.extra_cards holds {"type": "custom:yadash-unit", "unit": <unit id>} at its place
    _refs = {c.get("unit") for c in H.get("extra_cards") or [] if isinstance(c, dict) and c.get("type") == "custom:yadash-unit" and c.get("unit")}
    if _refs:
        _b0 = lambda c: (c.get("card", c) if c.get("type") == "conditional" else c)
        _s0 = next((k for k, c in enumerate(top) if _b0(c).get("type") not in ("custom:mushroom-chips-card", CHIPS, "custom:tts-pill")), len(top))
        _u0 = []
        for c in [x for x in top[_s0:] if not (_b0(x).get("type") == "custom:popup-card" or _b0(x).get("card_type") == "pop-up")]:
            if c.get("_grp") and _u0 and _u0[-1][2] == c["_grp"]: _u0[-1][1].append(c)
            else: _u0.append([c.get("_grp") or uid(c), [c], c.get("_grp")])
        for u, cs in zip(_unique([u[0] for u in _u0]), [u[1] for u in _u0]):
            if u in _refs: _pulled[u] = cs
        _gone = {id(c) for cs in _pulled.values() for c in cs}
        top[:] = [c for c in top if id(c) not in _gone]
    _body = lambda c: (c.get("card", c) if c.get("type") == "conditional" else c)

    _xi = []   # per home.extra_cards entry: its card on the page (the unit of each, for the edit mode)
    _xc = []   # cards added to the Home column in edit mode (home.extra_cards): units after the generated ones; a heading starts a group (one unit: the heading + the cards after it)
    home_groups = [k for k, _ in group_keys(H.get("extra_cards"))]
    home_folds = group_folds("home ", home_groups)
    gks = iter(home_groups); gk = None
    _xheads = {}   # group key -> [its heading card, the number of cards in it]
    def hfold(x, g):   # a card in a group of your own: hidden with it when its heading is tapped (yadash-fold.js reads yadash_fold)
        if x.get("type") == "heading": _xheads[g] = [x, 0]; return
        k = home_folds[g]; x["yadash_fold"] = k
        if isinstance(x.get("styles"), str) and re.fullmatch(r":host \{ display: var\(--yadash-fold-[a-z0-9-]+, block\) !important; \}\n", x["styles"]):
            x["styles"] = FOLD_CSS % k   # a generated unit moved here (Climate, ...): it folds with this group, no longer with its old heading
        if g in _xheads: _xheads[g][1] += 1
    def gend(g):   # the end of a group you made: the next card starts on a new row (yadash-fold.js), never beside the group's cards under its heading
        _xc.append({"type": "custom:yadash-group-end", "grid_options": {"columns": 12}, "_grp": "home:" + g})
    for c in H.get("extra_cards") or []:
        if c.get("type") == "heading":
            if gk: gend(gk)
            gk = next(gks, None)
        if c.get("type") == "custom:yadash-unit":   # the generated unit it stands for, here in its group (a unit that is gone: nothing)
            cs = _pulled.get(c.get("unit"), []); _xi.append(cs[0] if cs else None)
            for x in cs:
                if gk: x["_grp"] = "home:" + gk; hfold(x, gk)
                _xc.append(x)
            continue
        x = dict(copy.deepcopy(c), grid_options=c.get("grid_options", {"columns": 12 if c.get("type") in ("heading", "custom:camera-snapshot-card") else 6}))   # a new camera card: full width
        if gk: x["_grp"] = "home:" + gk; hfold(x, gk)
        else: x["_uid"] = "home:" + uid(c)
        _xc.append(x); _xi.append(x)
    if gk: gend(gk)
    for gk_, (h, n) in _xheads.items():   # the heading of a group of your own collapses it like a floor heading: tap = fold, chevron, count while collapsed (a heading with its own tap action or styles keeps them)
        if h.get("tap_action") or h.get("styles") or h.get("card_mod"): continue
        fold_heading(h, home_folds[gk_], n)
    top += _xc
    VIS_END = len(top)
    _start = next((k for k, c in enumerate(top) if _body(c).get("type") not in ("custom:mushroom-chips-card", CHIPS, "custom:tts-pill")), len(top))   # the talk bar (chips + talk field) stays on top
    _hidden = lambda c: _body(c).get("type") == "custom:popup-card" or _body(c).get("card_type") == "pop-up"   # pop-ups are not on the page: they keep out of the order
    _span = top[_start:VIS_END]; _units, _umap = [], {}   # one unit per card; the cards of one _grp (the media players) are one unit
    for c in [x for x in _span if not _hidden(x)]:
        if c.get("_grp") and _units and _units[-1][2] == c["_grp"]: _units[-1][1].append(c)
        else: _units.append([c.get("_grp") or uid(c), [c], c.get("_grp")])
    _ids = _unique([u[0] for u in _units])
    linked_users = {}
    for u, i in zip(_ids, range(len(_units))):
        _units[i][0] = u
        for c in _units[i][1]:
            _desc(c, u, _umap)
            owners = (H.get("card_owners") or {}).get(SECS.get(id(c))) or {}
            users = audience(owners.get(u))
            restrict(c, users)
            if users is not None:
                for child in [c] + (c.get("cards") or []):
                    target = (child.get("tap_action") or {}).get("navigation_path")
                    if isinstance(target, str) and target.startswith("#") and not target.startswith("#room-"): linked_users[target] = users
    for u in _units:   # home.sizes[uid]: the width of a unit (all its cards), set by dragging its edge in the edit mode
        if (H.get("sizes") or {}).get(u[0]):
            for c in u[1]: c["grid_options"] = dict(c.get("grid_options") or {}, columns=_hsz(u[0], 12))
    _comb = any(isinstance(u, str) and u.startswith("group:") for u in H.get("order") or [])   # the combined form: room groups and units in one sequence
    _shown = _ordered([(u[0], u[1]) for u in _units], H.get("order"))
    if H.get("order") and not _comb: top[_start:VIS_END] = [c for _, cs in _shown for c in cs] + [x for x in _span if _hidden(x)]
    _uof = {id(c): u[0] for u in _units for c in u[1]}; XU = [_uof.get(id(c)) if c is not None else None for c in _xi]   # the unit of every added card (the edit mode drags it with its unit)
    for c in top:
        c.pop("_uid", None); c.pop("_grp", None)
        narrow_inline(c)
    _T("home order")
    OUTS = [cat(CATN["outside"], "mdi:weather-partly-cloudy")] + fold(CATN["outside"], outdoor_cards()) if outdoor_cards() else []
    for c in OUTS: restrict(c, SECTION_USERS.get("outside"))
    if VC.get("entity"): top.append(vacuum_popup())   # the generic vacuum card, or the legacy map layout
    if (H.get("car") or {}).get("entity") and H["car"].get("cards"): top.append(cars_popup())
    top += EVP
    if LOCKS: top.append(locks_popup())
    if ALARM: top.append(alarm_popup())
    if OPENINGS and AL.get("doors_tile", True) and not AL.get("doors_tap"):
        pop = openings_popup(OPENINGS)
        if opening_users:
            pop["cards"] = [dict(c, visibility=cond) for keys, cond in subsets(OPENINGS, opening_users)
                            for c in openings_popup(keys)["cards"]]
            if len(opening_users) == len(OPENINGS): restrict(pop, {u for v in opening_users.values() for u in v})
        top.append(pop)
    _mp = remote_popups() + sonos_popups() + homepod_popups() + player_remote_popups(); top += [restrict(p, SECTION_USERS.get("media")) for p in _mp]
    MEDIA_POPS = [x["hash"] for x in _mp]   # the player and remote pop-ups: edit mode frames their cards (ws.py: like the Home pop-ups)
    if PEOPLE: top.append(people_popup())
    if assist_pop: top.append(assist_pop)
    if PEOPLE and H.get("person_popups", True): top += person_popups()
    if WEATHER: top.append(weather_popup())
    for pop in climate_popups(): top.append(restrict(pop, SECTION_USERS.get("climate")))
    _T("home pop-ups")
    for _, _, ids in floors:
        for rid in ids:
            if has(rid):
                for pop in room_popups(rid): top.append(restrict(pop, ROOM_USERS[rid]))
    _T("room pop-ups")
    if CAMS.get("cards") or CAMS.get("cameras"): top.append(cameras_popup())
    for p in top:
        if p.get("type") == "conditional": p = p["card"]
        if p.get("card_type") == "pop-up" and p.get("type") in ("custom:popup-card", "custom:bubble-card"):   # bubble-card: own pop-ups written for the old Bubble Card
            if p.get("hash") not in RAW_POPS: RAW_POPS[p.get("hash")] = {"name": p.get("name"), "cards": list(p["cards"])}
            if p.get("hash") in POPS and p["hash"] != "#power": p["cards"] = pop_cards(p["hash"], p["cards"])
            add_hold(p["cards"])
            nn = popup_card(p); p.clear(); p.update(nn)

    def popup_hashes(node):
        if isinstance(node, dict):
            if h := popup_definition_hash(node): yield h   # child pop-ups are rendered separately below
            else:
                for value in node.values(): yield from popup_hashes(value)
        elif isinstance(node, list):
            for value in node: yield from popup_hashes(value)

    # The saved options are the source for own pop-ups. Never recover them from an older dashboard build.
    own_popups = {}
    for c in ADV.get("custom_popups") or []:
        if h := popup_definition_hash(c):
            own_popups[h] = c   # last saved definition wins, including hashes written without a leading #
    used_hashes = set(popup_hashes(top))
    custom_popup_conflicts = sorted(used_hashes & own_popups.keys())

    def append_own_popup(h, c, inherited=()):
        c = copy.deepcopy(c); p = _body(c); p["hash"] = h
        cards = p.get("cards") or []
        RAW_POPS[h] = {"name": p.get("name"), "cards": list(cards)}
        p["cards"] = pop_cards(h, cards)
        if p["type"] == "custom:bubble-card":
            add_hold(p["cards"])
            nn = popup_card(p); p.clear(); p.update(nn)
        else:
            restrict(p, linked_users.get(h))
            p.update({k: copy.deepcopy(v) for k, v in (PO.get(h) or {}).items() if k not in ("type", "hash", "cards")})
        if inherited: p["visibility"] = [*inherited, *(p.get("visibility") or [])]
        for node in (c,) if c is p else (c, p):
            layout = node.get("view_layout")
            if isinstance(layout, dict):
                layout.pop("yadash_id", None)
                if not layout: node.pop("view_layout")
        p["yadash_popup_definition"] = True
        top.append(c)
        used_hashes.add(h)

    for h, c in own_popups.items():
        if h not in used_hashes: append_own_popup(h, c)   # a generated pop-up keeps its navigation target

    # Add card inside a pop-up saves the definition in that parent's settings. Render it beside
    # the parent so it stays mounted and visible when the router closes the parent.
    def card_visibility(c):
        users = audience(c.get("yadash_owners"))
        return (c.get("visibility") or []) + (vis(users) if users is not None else [])

    def separate_popups(cards, visibility, conditions):
        kept = []
        for c in cards:
            p = _body(c)
            if h := popup_definition_hash(c):
                # The editor still needs the saved card's ID in its original parent.
                if _editor_card_id(c) or _editor_card_id(p):
                    marker = {k: p[k] for k in ("name", "view_layout", "grid_options", "visibility", "yadash_owners") if k in p}
                    marker.update(type="custom:popup-card", yadash_popup_ref=h)
                    kept.append(marker if c is p else {**c, "card": marker})
                if h not in used_hashes:
                    child = copy.deepcopy(c)
                    if conditions:
                        if child.get("type") == "conditional": child["conditions"] = conditions + (child.get("conditions") or [])
                        else: child = {"type": "conditional", "conditions": conditions, "card": child}
                    append_own_popup(h, child, visibility)
                continue
            if isinstance(p, dict) and p.get("type") in ("grid", "horizontal-stack", "vertical-stack"):
                old = p.get("cards") or []
                nested_visibility = visibility + card_visibility(c)
                nested_conditions = conditions
                if c is not p:
                    nested_visibility += card_visibility(p)
                    nested_conditions = conditions + (c.get("conditions") or [])
                children = separate_popups(old, nested_visibility, nested_conditions)
                if children != old:
                    if not children: continue
                    stack = {**p, "cards": children}
                    c = stack if c is p else {**c, "card": stack}
            kept.append(c)
        return kept

    for c in top:   # also visit the pop-ups appended by this loop, for deeper nesting
        p = _body(c)
        if p.get("type") != "custom:popup-card" or not p.get("cards"): continue
        visibility = card_visibility(p) + (card_visibility(c) if c is not p else [])
        conditions = (c.get("conditions") or []) if c is not p else []
        p["cards"] = separate_popups(p["cards"], visibility, conditions)
    _T("pop-up wrap")
    secs = [{"type": "grid", "cards": top}]
    grps = []   # the Home groups as units "group:<heading>": the room groups (heading + room tiles), then the Outside group (heading + outdoor cards); home.order places them
    for title, ic, ids in floors:
        shown = [rid for rid in ids if has(rid)]
        if not shown: continue
        front, cards, seen, public = [], [], set(), False
        for rid in shown:
            c = room_cond(title, rid, tile(rid, R[rid].get("tile_columns") or G["tile_columns"]))
            users = ROOM_USERS[rid]
            if users is None: public = True; cards.append(c); continue
            seen.update(users)
            first = set(users) - SEE_ALL   # owners see their own rooms first
            if first: front.append(dict(copy.deepcopy(c), visibility=vis(first)))
            if SEE_ALL: cards.append(dict(c, visibility=vis(SEE_ALL)))
        head = cat(title, "mdi:floor-plan", G["text_rooms"], len(shown)) if ONLY_REST else cat(title, ic, n=len(shown))
        if not public: head["visibility"] = vis(seen)   # a group with only private rooms: its heading shows for those who see a room of it
        grps.append(("group:" + title, [head] + front + cards))
    OID = "group:" + CATN["outside"]
    if OUTS and OID in dict(grps): warnings.append(f"A room group has the same name as the Outside heading ({CATN['outside']}). Rename one of them to show the outdoor cards.")
    elif OUTS: grps.append((OID, OUTS))
    if _comb:   # one sequence: the Home column = the units before the first group, the rooms column = from the first group on (groups and any units after them)
        seq = _merge([(u[0], u[1]) for u in _units], grps, H["order"])
        last = next((k for k, (u, _) in enumerate(seq) if u.startswith("group:")), len(seq)) - 1
        top[_start:VIS_END] = [c for _, cs in seq[:last + 1] for c in cs] + [x for x in _span if _hidden(x)]
        rc = [c for _, cs in seq[last + 1:] for c in cs]
        ITEMS = [u for u, _ in seq]; first_head = bool(seq[last + 1:]) and seq[last + 1][0].startswith("group:")
    else:
        rc = [c for _, cs in grps for c in cs]
        ITEMS = [u for u, _ in _shown] + [u for u, _ in grps]; first_head = bool(rc)
    if first_head:
        hc = rc[0].get("card") or rc[0]   # a heading without a fold helper is not wrapped in a conditional
        # the first group heading is as high as the talk field next to it (30 px, top edges level), so the first tile rows of both columns line up
        hc["card_mod"]["style"]["."] = hc["card_mod"]["style"]["."].replace("margin-top: 12px", "margin-top: 8px", 1).replace("--mush-chip-height: 26px", "--mush-chip-height: 30px", 1)
        if TTP and chip_cards:   # the talk bar next to it is pulled up 17px: in the two-column (landscape) layout the heading goes up as much
            hc["card_mod"]["style"]["."] += " @media (orientation: landscape) and (min-width: 700px) { :host { margin-top: -17px !important; } }"   # the heading text level with the middle of the announce field (-9 left it 8 px low)
    if not any(u.startswith("group:") and u != OID for u, _ in grps):   # no rooms at all: say why and how to fix it, instead of an empty column
        why = area_warning(snap) or AREA_HINT.format(what="None of your areas has devices yet, so the dashboard has no rooms yet.")
        rc.append({"type": "markdown", "content": "**Areas are required**\n\n" + why, "grid_options": {"columns": 12}})
        warnings.append("No rooms: " + why)
    secs.append({"type": "grid", "cards": rc})
    view = {"type": "sections", "title": G["text_home"], "path": "home", "icon": "mdi:home", "max_columns": G["max_columns"], "sections": secs}
    bg, bg_modes = view_background(G)   # an old preset gets its new look; a second one for dark mode
    if bg: view["background"] = bg
    if G.get("theme") and G["theme"] != "none": view["theme"] = G["theme"]   # default glass; "none" = each user's own theme
    _T("room tiles")
    def expand_summaries(cards):
        expanded = []
        for c in cards:
            if id(c) in summaries:
                for variant, conditions in summaries[id(c)]:
                    v = dict(c, **variant)
                    if "grid_options" in c: v["grid_options"] = c["grid_options"]
                    else: v.pop("grid_options", None)
                    if conditions: v["visibility"] = (c.get("visibility") or []) + conditions
                    expanded.append(v)
            else:
                if c.get("type") == "horizontal-stack": c["cards"] = expand_summaries(c["cards"])
                expanded.append(c)
        return expanded
    if summaries:
        for section in secs: section["cards"] = expand_summaries(section["cards"])
    strip_short_tile_features(secs)
    BB.convert(secs, geo)   # the Mushroom template, person and entity cards -> Bubble buttons (the build keeps their Mushroom form inside: its checks look at those)
    styles_pass(secs)
    _T("passes")
    from .domain_tabs import domain_views
    _dv = domain_views(snap, P); _T("domain tabs")
    def _by_entity(n):   # cards added "by entity" (custom:yadash-entity) become that entity's default card
        if isinstance(n, list): return [_by_entity(x) for x in n]
        if not isinstance(n, dict): return n
        if n.get("type") in ("custom:alert-list", "custom:alert-glance") and ALERT_USERS: n["audience"] = ALERT_USERS
        if n.get("yadash_owners"): restrict(n, audience(n["yadash_owners"]))
        if n.get("type") == "custom:yadash-entity" and n.get("entity") in st: return dict(entity_card(n["entity"], n.get("name")), **{k: n[k] for k in ("grid_options", "visibility", "yadash_appliance") if k in n}, yadash_from=copy.deepcopy(n))   # yadash_from: edit mode finds the stored card by it
        return {k_: _by_entity(v_) for k_, v_ in n.items()}
    view = _by_entity(view)
    conf = {"views": [view, *([dict(sem_view(G), **{k: view[k] for k in ("background", "theme") if k in view}, **({"visible": [{"user": u} for u in snap["admins"]]} if snap.get("admins") else {}))] if sem_installed(snap) else []), *_dv], "yadash": "YADASH builds this dashboard. Changes made in the Home Assistant dashboard editor are lost. Use edit mode (the gear) to change it."}
    def xb_top(x):   # a card with the volume chip top right: shuffle and crossfade sit left of that chip (every kind of player)
        if isinstance(x, list):
            for v in x: xb_top(v)
        if not isinstance(x, dict): return
        kids = x.get("cards") if x.get("type") == "vertical-stack" else None
        if kids and any(c.get("type") == "custom:mushroom-chips-card" and "vol_slider" in str(c.get("chips")) and "top:6px;right:8px" in str(c) for c in kids):
            todo = list(kids)
            while todo:
                c = todo.pop()
                if isinstance(c, list): todo.extend(c)
                elif isinstance(c, dict):
                    if c.get("type") == "custom:advanced-media-card": c["xb_top"] = 84
                    todo.extend(c.values())
        for v in x.values(): xb_top(v)
    xb_top(conf)
    def empty_tiles(x):   # a room tile of a room with an empty pop-up carries the notice (yadash-room-tile.js)
        if isinstance(x, list):
            for v in x: empty_tiles(v)
        elif isinstance(x, dict):
            if x.get("type") == "custom:yadash-room-tile" and x.get("room") in EMPTY_ROOMS: x["empty"] = EMPTY_ROOMS[x["room"]]
            for v in x.values(): empty_tiles(v)
    if EMPTY_ROOMS: empty_tiles(conf)
    _T("xb_top")
    if bg_modes: conf["yadash_background"] = bg_modes   # read by frontend/yadash-b-mode-bg.js
    conf["yadash_behaviour"] = {k: bool(G.get(k, True)) for k in BEHAVIOUR}   # read by frontend/yadash-behaviour.js
    conf["yadash_colors"] = {k: G["color_" + k] for k, _t in COLOR_TYPES if G.get("color_" + k) not in (None, "", GENERAL_DEFAULTS["color_" + k])} | {"_strength": glow_k()}   # Settings > Colors, read by glass.js (tile glow)
    if G.get("two_finger_volume"):   # the dial's players: Home = the chosen one, else the Home carousel's main; a room = its own choice, else its carousel's main (off = false)
        drooms = {}
        for rid in rooms:
            if R[rid].get("dial") is False: drooms["#" + slug(rid)] = False; continue
            rc = room_carousel(M, HOMEC, MP_ALL.get(rid, rooms[rid]["media_player"]), R[rid].get("carousel"), view=True) or {}
            p = R[rid].get("dial_player") or rc.get("main")
            if p: drooms["#" + slug(rid)] = p
        conf["yadash_behaviour"]["dial"] = {"home": G.get("dial_player") or MAIN or None, "turn": int(G.get("dial_turn") or 180), "rooms": drooms,
                                             "volume": {c: speaker(c) for c in players if speaker(c) != c},   # the volume target per player (Volume control)
                                             "auto": {c: tv_auto(c) for c in players if tv_auto(c)}}   # a TV on automatic: its receiver while that plays the TV's sound
        if DEV_AREA:   # device location: on Home the two-finger light gesture uses this device's room (its biggest light group) when no light card is on screen
            conf["yadash_behaviour"]["dial"]["location"] = {"entity": DEV_AREA, "areas": {areas[a].get("name", a): a for a in areas}}
    if G.get("autohide_header"):   # read by frontend/yadash-b-autohide-header.js via the loader (empty users = everyone)
        conf["autohide_header"] = {"users": list(G["autohide_users"])} if G.get("autohide_users") else True
    if G.get("hue_icons") is False:   # hass-hue-icons not installed: its hue:* icons fall back to mdi ones
        conf = _no_hue(conf)
    for rid in rooms:   # the main light group and the lights the room tile counts
        PICKS["rooms"][rid] = {"light_group": master_of(rid, auto=True), "tile_lights": list(lights(rooms[rid], rid))}
    SEC_ITEMS = {}   # section -> its Home column units / room group (ids as in ITEMS)
    for c in rest_sf + _pw + vac + clim + _pl:
        u = _umap.get(uid(c))
        if u in ITEMS and u not in SEC_ITEMS.setdefault(SECS[id(c)], []): SEC_ITEMS[SECS[id(c)]].append(u)
    if OUTS and OID in ITEMS and dict(grps).get(OID) is OUTS: SEC_ITEMS["outside"] = [OID]   # the Outside group belongs to the Outside section
    _T("end"); _T.note("rooms %d" % len(rooms)); _T.log()
    BB.convert(RAW_POPS, geo); BB.convert(MEDIA_POPS, geo)   # the pop-up card lists of edit mode: Bubble too (the dashboard itself was converted before styles_pass)
    for _x in (conf, RAW_POPS, MEDIA_POPS): own_chips_pass(_x)   # the music card chips too: no Mushroom card is left
    if OWN_NAMES:   # a tile or Bubble entry without a name of its own shows the Home Assistant name (device + entity): give the chosen entities their own name
        def _own(e):
            if e not in OWN_NAMES: return None
            n = st.get(e, {}).get("attributes", {}).get("friendly_name"); m = fname(e) if n else None   # your own name, else the name without the device (Home Assistant puts the device before both)
            return m if m and m != n else None
        for _x in (conf, RAW_POPS, MEDIA_POPS): entity_names_pass(_x, _own)
    return {"home_units": {"items": ITEMS, "tiles": TILES, "map": _umap, "sections": {"tiles": SEC_TILES, "items": SEC_ITEMS}, **({"extra": XU} if XU else {})}, "room_parts": ROOM_PARTS, "room_lists": ROOM_LISTS, "config": conf, "room_sensors": ROOM_SENS, "alerts": ALERT_TPL, "offline_scan": OFFLINE_SCAN, "warnings": warnings, "picks": PICKS, "popup_raw": RAW_POPS, "media_popups": MEDIA_POPS, "custom_popup_conflicts": custom_popup_conflicts, "power_total_rooms": POWER_TOTAL, "top_power_hidden": TOP_HIDDEN, "ev_cost": EV_COST, "ev_meters": EV_METERS, "geo_sensors": geo}


def _no_hue(x):
    if isinstance(x, dict): return {k: _no_hue(v) for k, v in x.items()}
    if isinstance(x, list): return [_no_hue(v) for v in x]
    if isinstance(x, str) and "hue:" in x:   # also inside templates
        return re.sub(r"hue:[a-z0-9-]+", lambda m: "mdi:lightbulb-group" if "bulb" in m.group(0) or "light" in m.group(0) else "mdi:door", x)
    return x
