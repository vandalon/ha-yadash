"""Websocket API for the edit mode in the generated dashboard (frontend/yadash-edit.js). Any logged-in user may use it.

The dialogs use the same forms (config_flow.room_fields / room_details_fields) and option keys as the options flow,
so both edit one set of options. Every change updates the config entry options; the dashboard regenerates (the entry reloads only when
its helper entities change), and the page reloads its config.
"""
from __future__ import annotations

import sys

import asyncio
import copy
import functools
import hashlib
import secrets
import json
import re
import logging
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import config_validation as cv

from .const import DOMAIN
from .engine.generator import slug, uid
from .engine.discovery import light_group_members, room_entities
from .engine.options import card_shown, groups_overview, hidden_items, hide_group, hide_room, migrate_home_popups, migrate_options, popup_definition_hash, set_power_total, set_room_always, move_room, set_card_order_to, set_card_shown, set_room_cards

_LOGGER = logging.getLogger(__name__)


@functools.lru_cache(maxsize=1)
def own_card_types() -> tuple[str, ...]:
    """Every custom element that YADASH itself defines (customElements.define("x") in its own JS: frontend/ and the bundled cards).
    The editor shows no "Edit card" on these: their settings are YADASH's, an own copy would freeze them. Reads files: call it in the executor first."""
    from pathlib import Path
    root = Path(__file__).parent
    return tuple(sorted({m for f in [*root.glob("frontend/*.js"), *root.glob("cards/*/frontend/**/*.js")]
                         for m in re.findall(r"""customElements\.define\(\s*["'`]([a-z0-9-]+)["'`]""", f.read_text(encoding="utf-8", errors="ignore"))}))


def _mgr(hass: HomeAssistant):
    for k, m in (hass.data.get(DOMAIN) or {}).items():
        if hasattr(m, "entry"): return m
    raise vol.Invalid("YADASH is not set up yet. Add it in Settings, Devices and services.")


def _field_value(field):
    value = field.description.get("suggested_value") if isinstance(field.description, dict) else None
    return field.default() if value is None and field.default is not vol.UNDEFINED else value


def _form(fields: dict, auto: dict | None = None) -> dict:
    """Serialized schema (as ha-form reads it) + the current values. `auto`: the automatic value per field (for Back to automatic);
    `meta`: fields that are empty because nothing is used automatically ("None"), so no field stays unexplained."""
    from .config_flow import AUTO_BUTTON, AUTO_FIELDS, NO_DEFAULT, NOT_SHOWN
    import re
    data, meta = {}, {}
    for k in fields:
        d = _field_value(k)
        if d is not None: data[k.schema] = d
        base = re.sub(r"^group_\d+_", "", str(k.schema))
        if d in (None, "", [], {}) and (base in AUTO_FIELDS or base in NO_DEFAULT or base in NOT_SHOWN): meta[k.schema] = "None"
    res = {"schema": serialize(fields), "data": data, "meta": meta}
    if auto: res["auto"] = {k: v for k, v in auto.items() if k in {str(f.schema) for f in fields} and k in AUTO_BUTTON}   # only auto-detected entities and lists
    return res


def serialize(fields: dict) -> list[dict]:
    """The form as ha-form reads it ([{name, required, selector, description, default}]). Our forms only use selectors,
    which serialize themselves; no voluptuous_serialize (not shipped with every Home Assistant version)."""
    out = []
    for key, value in fields.items():
        item: dict[str, Any] = {"name": key.schema, "required": isinstance(key, vol.Required)}
        if not item["required"]: item["optional"] = True   # as Home Assistant's own flow serialization
        if isinstance(key.description, dict): item["description"] = key.description
        if key.default is not vol.UNDEFINED: item["default"] = key.default()
        if hasattr(value, "serialize"): item.update(value.serialize())
        else:
            ser = getattr(cv, "custom_serializer", None)
            res = ser(value) if ser else None
            if isinstance(res, dict): item.update(res)
            else: raise TypeError("unsupported form field %s" % key.schema)
        out.append(item)
    return out


async def _write(hass: HomeAssistant, mgr, rid: str, room: dict | None) -> None:
    o = migrate_options(copy.deepcopy(dict(_raw(mgr))))
    rooms = o.setdefault("rooms", {})
    if room: rooms[rid] = room
    else: rooms.pop(rid, None)
    if not rooms: o.pop("rooms")
    _put(hass, mgr, o)   # regenerates + saves the dashboard (a reload only when helper entities change)


async def _energy_auto(hass) -> dict:
    """The energy sensors the Energy dashboard gives (what is used when none is chosen)."""
    from . import energy_prefs
    from .engine.options import energy_power
    return energy_power(await energy_prefs(hass))


def _raw(mgr) -> dict:
    """The stored options, or the working copy inside an edit batch."""
    b = getattr(mgr, "_batch", None)
    if b is not None: return b["opts"]   # inside yadash/edit/batch: the working copy (each op sees the earlier ones)
    return mgr.entry.options


def _popup_width(mgr) -> str:
    """The room pop-up width used when a room stores none (general room_popup_width)."""
    from .engine.options import GENERAL
    return {**GENERAL, **(_opts(mgr).get("general") or {})}.get("room_popup_width") or "1.5 columns"


def _opts(mgr) -> dict:
    return migrate_options(copy.deepcopy(dict(_raw(mgr))))


def _rev(mgr) -> str:
    """Revision of the stored options or the current batch's working copy."""
    raw = _raw(mgr)
    stored = raw is getattr(getattr(mgr, "entry", None), "options", None) and type(raw).__name__ == "mappingproxy"   # the stored options are never changed in place: their revision is kept
    c = mgr.__dict__.get("_revc") if stored else None
    if c is not None and c[0] is raw: return c[1]
    rev = hashlib.sha1(json.dumps(dict(raw or {}), sort_keys=True, default=str).encode()).hexdigest()[:16]
    if stored: mgr.__dict__["_revc"] = (raw, rev)
    return rev


class _Reply:
    """The connection as an edit command sees it: every dict result gets `revision` (the options after the command) and, when the command
    wrote, `changed` (false: the options are the same, so the dashboard is not regenerated and no lovelace_updated follows)."""
    def __init__(self, conn, mgr):
        self._conn, self._mgr = conn, mgr
        self._w0 = getattr(mgr, "_writes", 0)
    def __getattr__(self, k): return getattr(self._conn, k)
    def send_result(self, msg_id, result=None):
        if isinstance(result, dict) and self._mgr is not None:
            rev = _rev(self._mgr); result = {**result, "revision": rev}
            write = self._mgr.__dict__.pop("_last_write", None) if getattr(self._mgr, "_writes", 0) != self._w0 else None
            if write:
                rev0, before = write
                result.setdefault("changed", rev != rev0)
                if rev == rev0: result.pop("undo", None)   # a no-op has no step of its own to undo
                if rev != rev0:   # who wrote what: Cancel may only throw away the canceller's own edits
                    log = self._mgr.__dict__.setdefault("_log", []); log.append((rev0, rev, id(self._conn))); del log[:-200]
                    # Keep only the start and last step of one uninterrupted edit session.
                    history = getattr(self._mgr, "_own_edits", None)
                    if _is_admin(self):
                        self._mgr._own_edits = None
                    else:
                        if not history or history["writer"] != _writer(self) or history["current"] != rev0:
                            history = {"writer": _writer(self), "since": rev0, "start": before}
                        history.update(current=rev, previous=before)
                        self._mgr._own_edits = history
            if isinstance(result.get("undo"), dict): result["undo"] = {**result["undo"], "_revision": rev}   # Undo restores only onto this very state
        self._conn.send_result(msg_id, result)


def _is_admin(connection) -> bool:
    u = getattr(connection, "user", None)
    return u is None or getattr(u, "is_admin", True) is True


def _may_edit(mgr, connection) -> bool:
    """Option admin_edit (on by default): only administrators can edit the dashboard."""
    if mgr is None or _is_admin(connection): return True
    return not ((_raw(mgr).get("general") or {}).get("admin_edit", True))


ADMIN_ONLY = frozenset({"remote/set", "restore", "reset_all", "settings/set", "home_cards/set", "room_cards/set", "custom_popups/get", "custom_popups/set", "color_presets/set", "doors_group/set", "doors_group/create", "top_tiles/set"})   # administrators only, whatever admin_edit says


def _admin_needed(t: str, msg: dict) -> bool:
    """These put whole options back, change the settings, or add free card definitions (they are shown in an administrator's browser too)."""
    if t == "appliances/set" and "cards" in msg: return True
    return t in ADMIN_ONLY or (t == "popup/set" and bool(msg.get("added")))


def _visible(mgr, connection) -> bool:
    """The dashboard's own `require_admin` (General): the room data of an administrators-only dashboard goes to administrators only."""
    return mgr is None or _is_admin(connection) or not ((_raw(mgr).get("general") or {}).get("require_admin", False))


def _replying(h):
    @functools.wraps(h)
    def run(hass, connection, msg):
        try: mgr = _mgr(hass)
        except vol.Invalid: mgr = None
        t = str(msg.get("type", "")).removeprefix("yadash/edit/")
        if h is not ws_info and not _may_edit(mgr, connection):
            connection.send_error(msg["id"], "unauthorized", "Only administrators can edit this dashboard."); return None
        if _admin_needed(t, msg) and not _is_admin(connection):
            connection.send_error(msg["id"], "unauthorized", "Only administrators can do this."); return None
        if h is ws_info and not _visible(mgr, connection):
            connection.send_result(msg["id"], {"managed": True, "can_edit": False}); return None
        return h(hass, _Reply(connection, mgr) if mgr is not None else connection, msg)
    return callback(run)


def _put(hass: HomeAssistant, mgr, o: dict) -> None:
    """Commit before replying. The entry listener handles regeneration separately."""
    if getattr(mgr, "_batch", None) is not None: mgr._batch["opts"] = o; return   # a batch op: only the working copy changes (one write at the end)
    before = (_rev(mgr), _raw(mgr))
    get = getattr(hass.config_entries, "async_get_entry", None)
    if get is not None and get(mgr.entry.entry_id) is None:
        raise vol.Invalid("YADASH was removed. Nothing was saved.")
    hass.config_entries.async_update_entry(mgr.entry, options=o)
    mgr._last_write = before
    mgr._writes = getattr(mgr, "_writes", 0) + 1


def _write_all(hass: HomeAssistant, mgr, o: dict) -> None:
    _put(hass, mgr, {k: v for k, v in o.items() if v not in (None, {}, [])})


def _room(mgr, rid):
    o = migrate_options(_raw(mgr))
    return copy.deepcopy((o.get("rooms") or {}).get(rid) or {})


SNAP_TTL = 30.0   # s: the edit calls share one snapshot of Home Assistant this long (a registry change clears it at once, see async_register);
# building it and resolving the options on it took ~0.3 s of the event loop on a small box, once a second while the editor was open


def _bs(hass):
    """A snapshot of Home Assistant (registries + states) for the edit calls (they run on the event loop). The first one is built here; after
    that the calls get the cached one at once, and one older than SNAP_TTL or marked stale by a registry change is renewed in an executor
    job meanwhile (the call that finds it old still gets the old one). The calls a dialog sends together share it (their option resolving
    is memoised on it, see options.resolve). Without an event loop (tests) always a fresh one."""
    from . import build_snapshot
    if getattr(hass, "loop", None) is None: return build_snapshot(hass)
    import time
    c = _SNAP_CACHE.get(id(hass))
    if c is None or c[2] is not hass: return cache_snapshot(hass, build_snapshot(hass))
    if time.monotonic() - c[0] >= SNAP_TTL: _renew_snapshot(hass)
    return c[1]


_SNAP_CACHE: dict = {}
_RENEWING: set = set()


def cache_snapshot(hass, snap):
    import time
    _SNAP_CACHE[id(hass)] = (time.monotonic(), snap, hass)
    return snap


def _renew_snapshot(hass) -> None:
    k = id(hass)
    if k in _RENEWING: return
    from . import async_build_snapshot
    _RENEWING.add(k)
    async def run():
        try: await _build_snap(hass)
        except Exception: _LOGGER.debug("YADASH: renewing the snapshot failed", exc_info=True)   # the old one stays
        finally: _RENEWING.discard(k)
    hass.async_create_task(run())


async def _build_snap(hass):
    from . import async_build_snapshot
    from .engine.options import _ma_halves
    snap = await async_build_snapshot(hass)
    await hass.async_add_executor_job(_ma_halves, snap)   # the speaker matching, done here and not on the event loop by the first edit call
    return cache_snapshot(hass, snap)


async def _fresh_bs(hass):
    """As _bs, but a snapshot that is old or marked stale by a registry change is renewed first: for lists that must follow Home Assistant
    at once (Hidden items, right after a hide in Home Assistant is undone). Falls back to the old one when renewing fails."""
    import time
    c = _SNAP_CACHE.get(id(hass))
    if getattr(hass, "loop", None) is None or c is None or c[2] is not hass or time.monotonic() - c[0] < SNAP_TTL: return _bs(hass)
    try: return await _build_snap(hass)
    except Exception:
        _LOGGER.debug("YADASH: renewing the snapshot failed", exc_info=True); return c[1]


def _snap(hass, rid):
    snap = _bs(hass)
    if rid not in {a["area_id"] for a in snap["areas"]}:   # perhaps a room made a moment ago: build a new one now, once
        from . import build_snapshot
        snap = cache_snapshot(hass, build_snapshot(hass))
        if rid not in {a["area_id"] for a in snap["areas"]}: raise vol.Invalid("unknown room")
    _seed_picks(hass, snap)
    return snap


def _seed_picks(hass, snap) -> None:
    """The forms show what the generator picks; the last generation already holds that, so a dialog does not run the whole generator on the event loop again."""
    got = ((_mgr(hass).result or {}).get("picks"))
    if got:
        from . import config_flow as cf
        cf._PICKS = (snap, got)


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/info"})
@callback
def ws_info(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    from homeassistant.helpers import area_registry as ar
    mgr = _mgr(hass)
    P = (mgr.result or {}).get("profile") or {}
    areas = {a.id: a.name for a in ar.async_get(hass).async_list_areas()}
    from .engine.options import GENERAL
    tcols = {**GENERAL, **(P.get("general") or {})}["tile_columns"]
    rooms = {slug(rid): {"area_id": rid, "name": r.get("name") or areas.get(rid, rid), "columns": r.get("tile_columns") or tcols, "sizes": r.get("sizes") or {}, "popup_columns": r.get("popup_columns")} for rid, r in (P.get("rooms") or {}).items()}
    pl = (P.get("media") or {}).get("players") or []
    players = [p["entity"] for p in pl]
    pmap = {}   # every entity a player card can show (the player, its twin, its alternative) -> the player
    for p in pl:
        for e in (p.get("alt"), p.get("twin"), p["entity"]):
            if e: pmap[e] = p["entity"]
    units = (mgr.result or {}).get("home_units") or {}
    snap = _bs(hass); o = _opts(mgr); clim = _climate_ents(hass, snap, o)   # one snapshot and one copy of the options per call (this runs on the event loop)
    connection.send_result(msg["id"], {"url_path": mgr.url, "managed": True, "can_edit": _may_edit(mgr, connection), "own_cards": own_card_types(), "rooms": rooms, "players": players, "player_map": pmap,
                                       "home_map": home_map(P.get("home") or {}, clim), "groups": _groups(P, units), "group_rooms": _group_rooms(hass, snap, o), "group_names": _group_names(hass, snap, o), "group_other": _group_other(snap, o), "home_units": units, "home_cards": (o.get("home") or {}).get("extra_cards") or [], "popups": list(HOME_POPUPS) + _ev_hashes(mgr) + _climate_hashes(hass, clim) + _media_hashes(mgr)})


HOME_POPUPS = {"#power": "power", "#weather": "weather", "#people": "people", "#cameras": "cameras", "#alerts": "alerts", "#vacuum": "vacuum",
               "#assistant": "assist", "#cars": None, "#locks": "locks", "#alarm": "alarm", "#openings": "doors"}   # Home pop-up -> its Home section (settings)


POPUP_HASH = vol.Match(r"^#[a-z0-9-]+$")   # the Home pop-ups, one per electric car and one per climate device (checked in _check_hash)


def _groups(P, units):
    """The Home group names: the room groups (in the order of group_rooms), then the other generated groups (the Outside group)."""
    names = [f.get("name") for f in P.get("floors") or []]
    return names + [u[6:] for u in units.get("items") or [] if isinstance(u, str) and u.startswith("group:") and u[6:] not in names]


def _group_rooms(hass, snap=None, o=None) -> list[list[str]]:
    """The shown rooms of each room group, in order, as pop-up slugs (the dashboard tiles of one group can be dragged inside it)."""
    from .engine.options import floors_view
    return [[slug(a) for a in g["areas"]] for g in floors_view(snap or _bs(hass), o if o is not None else _opts(_mgr(hass)))]


def _group_other(snap, o) -> str | None:
    """The name of Other (rooms in no group), when it shows: a room tile dropped there leaves its group."""
    from .engine.options import floors_view
    return next((g["name"] for g in floors_view(snap, o) if not g["rule"]), None)


def _group_names(hass, snap=None, o=None) -> list[str | None]:
    """The names of the room groups, as group_rooms lists them; None for Other (rooms in no group: no rules, it takes no room)."""
    from .engine.options import floors_view
    return [g["name"] if g["rule"] else None for g in floors_view(snap or _bs(hass), o if o is not None else _opts(_mgr(hass)))]


def _climate_ents(hass, snap=None, o=None) -> list[str]:
    from .engine.climate import resolve
    from .engine.ev import home_car_climates
    mgr = _mgr(hass); snap = snap or _bs(hass); H = (_opts(mgr) if o is None else o).get("home") or {}
    main, acs = resolve(snap, H.get("climate") or {}, home_car_climates(snap, H))
    return ([main] if main else []) + [a["entity"] for a in acs]


def _climate_hashes(hass, ents=None) -> list[str]:   # as the generator: the entity's object id, - for _
    return ["#" + e.split(".")[1].replace("_", "-") for e in (_climate_ents(hass) if ents is None else ents)]


def _media_hashes(mgr) -> list[str]:   # the player and remote pop-ups of the last generation
    return list((mgr.result or {}).get("media_popups") or [])


def _section_of(hass, mgr, h: str):
    if h in HOME_POPUPS: return HOME_POPUPS[h]
    if h in _ev_hashes(mgr): return "ev"
    if h in _climate_hashes(hass): return "climate"
    if h in _media_hashes(mgr): return None   # a player or remote pop-up: its cards, no Settings button
    raise vol.Invalid("unknown pop-up")


def _ev_hashes(mgr) -> list[str]:
    out, stack = [], [(mgr.result or {}).get("config")]
    while stack:
        x = stack.pop()
        if isinstance(x, dict):
            if isinstance(x.get("hash"), str) and x["hash"].startswith("#ev-"): out.append(x["hash"])
            stack += list(x.values())
        elif isinstance(x, list): stack += x
    return sorted(set(out))


def _popup_cards(snap, mgr, h: str) -> tuple[str, list[dict]]:
    """The generated cards of a Home pop-up (also the hidden ones: generated without that pop-up's own settings)."""
    from .engine.generator import generate, pkey
    pop = ((mgr.result or {}).get("popup_raw") or {}).get(h)   # kept by the last generation: no second one (that took seconds on a big home)
    if pop is None and snap is None: return None
    stack = []
    if pop is None:
        P = copy.deepcopy((mgr.result or {}).get("profile") or {})
        (P.setdefault("home", {}).setdefault("popups", {})).pop(h, None)
        stack = [generate(snap, P)["config"]]
    while stack and pop is None:
        x = stack.pop()
        if isinstance(x, dict):
            if x.get("type") == "custom:popup-card" and x.get("hash") == h: pop = x; break
            stack += list(x.values())
        elif isinstance(x, list): stack += x
    if pop is None: return h, []
    cards = pop.get("cards") or []
    if h == "#vacuum" and any(((((mgr.result or {}).get("profile") or {}).get("home") or {}).get("vacuum") or {}).get(k) for k in ("map_card", "mode_select", "map_select", "maps")): cards = []   # a personal vacuum layout is not edited here
    if h == "#power" and cards and cards[0].get("type") == "vertical-stack": cards = cards[0]["cards"]   # the portrait layout lists every card once
    name = lambda c: (c.get("card", c) if c.get("type") == "conditional" else c).get("type", "").replace("custom:", "")
    return pop.get("name") or h, [{"key": pkey(c), "name": name(c)} for c in cards if pkey(c) != "custom:popup-swipe|" and c.get("type") != "custom:mhi-ac-card"]   # a personal AC card is not edited here


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/popup/get", vol.Required("hash"): POPUP_HASH})
@websocket_api.async_response
async def ws_popup_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    mgr = _mgr(hass); h = msg["hash"]; section = _section_of(hass, mgr, h)
    got = _popup_cards(None, mgr, h)   # the list the last generation kept: at once
    name, cards = got if got is not None else await hass.async_add_executor_job(_popup_cards, _bs(hass), mgr, h)   # none kept: generated again (the snapshot is taken here, on the loop)
    cfg = ((_opts(mgr).get("home") or {}).get("popups") or {}).get(h) or {}
    connection.send_result(msg["id"], {"name": name, "section": section, "cards": cards, "hidden": cfg.get("hidden") or [], "order": cfg.get("order") or [],
                                       "card_owners": cfg.get("card_owners") or {}, "added": cfg.get("cards") or [], "customised": bool(cfg)})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/popup/set", vol.Required("hash"): POPUP_HASH,
                                  vol.Optional("card_owners"): {str: [cv.entity_id]},
                                  vol.Optional("hidden"): [str], vol.Optional("order"): [str], vol.Optional("added"): vol.All([dict], vol.Length(max=100)), vol.Optional("reset"): bool, vol.Optional("undo"): bool, vol.Optional("show"): str})
@websocket_api.async_response
async def ws_popup_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """A Home pop-up's own settings: generated cards hidden / their order (keys type|entity), own cards; reset = none."""
    mgr = _mgr(hass); o = _opts(mgr); h = msg["hash"]; _section_of(hass, mgr, h); undo = copy.deepcopy(o) if (msg.get("reset") or msg.get("undo")) else None
    home = o.setdefault("home", {}); pops = home.setdefault("popups", {})
    cfg = {} if msg.get("reset") else dict(pops.get(h) or {})
    if "card_owners" in msg:
        owners = {**(cfg.get("card_owners") or {}), **msg["card_owners"]}
        cfg["card_owners"] = {k: v for k, v in owners.items() if v}
    for k in ("hidden", "order", "added"):
        if k in msg: cfg["cards" if k == "added" else k] = _with_ids(msg[k]) if k == "added" else msg[k]
    if "show" in msg:   # Hidden items > Show: only this card back (the rest of the list as it is now)
        if undo is None: undo = copy.deepcopy(o)
        cfg["hidden"] = [k for k in cfg.get("hidden") or [] if k != msg["show"]]
    cfg = {k: v for k, v in cfg.items() if v}
    if cfg: pops[h] = cfg
    else: pops.pop(h, None)
    if not pops: home.pop("popups")
    if not home: o.pop("home")
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True, **({"undo": undo} if undo is not None else {})})


def home_map(H: dict, climate=()) -> dict:
    """Entity shown on the Home column -> its section (the edit-mode dialog for a tapped Home card)."""
    out = {}
    def put(sec, *ents):
        for e in ents:
            if isinstance(e, str) and e: out.setdefault(e, sec)
    put("people", *(H.get("people") or [])); put("weather", H.get("weather"))
    put("cameras", H.get("snapshot_camera"), *((H.get("cameras_popup") or {}).get("cameras") or []))
    put("ev", *((H.get("ev") or {}).get("cars") or [])); put("locks", *(H.get("locks") or [])); put("alarm", H.get("alarm"))
    put("vacuum", (H.get("vacuum") or {}).get("entity")); put("climate", *climate)   # the main thermostat and the other climate devices
    put("outside", H.get("outdoor_temperature"), H.get("outdoor_humidity"))
    put("power", *[v for k, v in (H.get("power") or {}).items() if isinstance(v, str) and "." in v], *((H.get("power") or {}).get("cost_entities") or []))
    put("doors", *((H.get("alerts") or {}).get("opening_kind") or {}), (H.get("alerts") or {}).get("outside_group"), (H.get("alerts") or {}).get("critical_group"))
    put("alerts", "sensor.yadash_alerts_errors", "sensor.yadash_alerts_warnings")
    return out


LAZY_MIN = 40   # a chip picker with more options than this comes without them when the room dialog asks for `lazy` (only the chosen values)


def _sel(s: dict) -> tuple[str, dict] | None:
    """(key, config) of a serialized select selector ("select" in Home Assistant)."""
    for k, v in (s.get("selector") or {}).items():
        if k in ("select", "SelectSelector") and isinstance(v, dict): return k, v
    return None


def _big_pickers(spec: dict, lazy: bool = False, every: bool = False) -> list[dict]:
    """The chip pickers (select, multiple, custom values) of a serialized form that list many options (the entity lists); `lazy`: also
    those built without their list (config_flow CTX lazy: an empty list)."""
    out = []
    for s in spec.get("schema") or []:
        ks = _sel(s)
        if ks and ks[1].get("multiple") and ks[1].get("custom_value") and (every or len(ks[1].get("options") or []) > LAZY_MIN or (lazy and not ks[1].get("options"))): out.append(s)
    return out


def _trim(spec: dict, snap) -> list[str]:
    """Lazy room dialog: each big picker offers only its chosen values (with their labels); the full list comes with room/get `options`."""
    from .config_flow import labels_for
    big = _big_pickers(spec, lazy=True); vals = {}
    for s in big:
        cur = spec.get("data", {}).get(s["name"]) or []; vals[s["name"]] = [x for x in (cur if isinstance(cur, list) else [cur]) if isinstance(x, str)]
    lab = labels_for(snap, {x for v in vals.values() for x in v})
    for s in big:
        k, v = _sel(s)
        known = {(o.get("value") if isinstance(o, dict) else o): o for o in v.get("options") or []}
        s["selector"] = {**s["selector"], k: {**v, "options": [known.get(x) or {"value": x, "label": lab.get(x, x)} for x in vals[s["name"]]]}}
    return [s["name"] for s in big]


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/room/get", vol.Required("area_id"): str, vol.Optional("lite", default=False): bool,
                                  vol.Optional("lazy", default=False): bool, vol.Optional("options"): vol.In(["room", "details", "tile"])})
@websocket_api.async_response
async def ws_room_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    from .config_flow import SECTION_DEFAULT, area_name, room_details_fields, room_fields, room_layout_fields, section_order_view, tile_defaults, tile_fields
    mgr = _mgr(hass); rid = msg["area_id"]; snap = _snap(hass, rid); r = _room(mgr, rid)
    if msg.get("lite"):   # what the edit mode needs to recognise a room pop-up's cards; the forms (entity pickers of every area, ~300 KB) only for the room dialog
        connection.send_result(msg["id"], {"name": area_name(snap, rid), "customised": bool(r), "order": section_order_view(r), "cards": r.get("extra_cards") or [],
                                           "groups": {k: list(v) for k, v in room_entities(snap, rid, r).items()},
                                           "parts": ((mgr.result or {}).get("room_parts") or {}).get(rid) or [],
                                           "sliders": _sliders(hass, mgr, rid, r, snap), "devices": _devices(hass, mgr, rid, r), "appliances": _appliances(hass, mgr, rid, r), "openings": _openings(hass, mgr, rid, r, snap) if getattr(hass, "states", None) else []})
        return
    from .config_flow import room_auto
    if msg.get("options"):   # the full option lists of one form's big pickers (the lazy room dialog fetches them after it opened)
        fm = msg["options"]
        if fm == "room": spec = _form(room_fields(snap, rid, r, _opts(mgr)))
        elif fm == "tile": spec = _form(tile_fields(r, tile_defaults(snap, rid, r), rid))
        else: spec = _form(room_details_fields(r))
        connection.send_result(msg["id"], {"form": fm, "options": {s["name"]: _sel(s)[1]["options"] for s in _big_pickers(spec, every=True)}}); return
    A = room_auto(snap, rid, _opts(mgr)); TD = tile_defaults(snap, rid, r)
    r0 = copy.deepcopy(r)   # the forms below may fill in defaults on r; the groups and lists use the room as stored
    from .config_flow import CTX
    CTX["lazy"] = bool(msg.get("lazy"))   # lazy: the chip pickers are built without their long lists (not built and then trimmed)
    try: forms = {"room": _form(room_fields(snap, rid, r, _opts(mgr)), {k: (v or None) for k, v in A.items()}), "details": _form(room_details_fields(r)), "tile": _form(tile_fields(r, TD, rid), TD)}
    finally: CTX["lazy"] = False
    lazy = {k: _trim(v, snap) for k, v in forms.items()} if msg.get("lazy") else {}
    connection.send_result(msg["id"], {"name": area_name(snap, rid), **forms, **({"lazy": {k: v for k, v in lazy.items() if v}} if msg.get("lazy") else {}),
                                       "layout": _form(room_layout_fields(r, _popup_width(mgr)), {"popup_width": _popup_width(mgr), "popup_columns": "auto"}), "order": section_order_view(r), "order_default": SECTION_DEFAULT,
                                       "cards": r.get("extra_cards") or [], "customised": bool(r),
                                       "appliance_card_count": len(r.get("appliance_cards") or {}), "room_patch": True,
                                       "groups": {k: list(v) for k, v in room_entities(snap, rid, r0).items()},
                                       "parts": ((mgr.result or {}).get("room_parts") or {}).get(rid) or [],
                                       "sliders": _sliders(hass, mgr, rid, r0, snap), "devices": _devices(hass, mgr, rid, r0), "openings": _openings(hass, mgr, rid, r0, snap) if getattr(hass, "states", None) else []})   # the generated cards of each kind in the room's order (drag and drop stays inside one)


def _room_order(items, saved):
    """Keep edits made since the last dashboard generation, followed by new items."""
    order = list(dict.fromkeys(e for e in saved or [] if e in items))
    return order + [e for e in items if e not in order]


def _openings(hass, mgr, rid, r, snap=None) -> list[str]:
    """The doors and windows of a room pop-up in their order (as the generator shows them)."""
    got = (((mgr.result or {}).get("room_lists") or {}).get(rid) or {}).get("openings")
    if got is not None: return _room_order(got, r.get("openings_order"))
    snap = snap or _bs(hass); ents = room_entities(snap, rid, r)
    d = r["tile_doors"] if r.get("tile_doors") is not None else ents.get("door") or []
    w = r["tile_windows"] if r.get("tile_windows") is not None else ents.get("window") or []
    opn = [e for e in list(d) + list(w) if hass.states.get(e)]
    return _room_order(opn, r.get("openings_order"))




def _devices(hass, mgr, rid, r, snap=None) -> list[str]:
    """The tiles of the Devices section of a room pop-up in their order (a stored move that is not regenerated yet counts)."""
    got = list((((mgr.result or {}).get("room_lists") or {}).get(rid) or {}).get("devices") or [])
    return _room_order(got, r.get("devices_order"))


def _appliances(hass, mgr, rid, r, snap=None) -> list[str]:
    """The appliance rows of a room pop-up in their order (a stored move that is not regenerated yet counts)."""
    got = list((((mgr.result or {}).get("room_lists") or {}).get(rid) or {}).get("appliances") or [])
    return _room_order(got, r.get("appliances_order"))


def _sliders(hass, mgr, rid, r, snap=None) -> list[str]:
    """The light sliders of a room pop-up in their order: the main light (group) and the featured lights."""
    got = (((mgr.result or {}).get("room_lists") or {}).get(rid) or {}).get("sliders")
    if got is not None: return _room_order(got, r.get("slider_order"))
    st = getattr(hass, "states", None); get = (lambda e: st.get(e)) if st else (lambda e: None)
    master = ((((mgr.result or {}).get("picks") or {}).get("rooms") or {}).get(rid) or {}).get("light_group")
    if r.get("light_group") == "": master = None
    elif not master and st:   # as the generator picks it: the stored main light, else the light group of the area with the most lights
        if r.get("light_group") and get(r["light_group"]): master = r["light_group"]
        else:
            snap = snap or _bs(hass); gs = room_entities(snap, rid, r).get("light_group") or []
            def members(e):
                state = get(e)
                return state.attributes.get("entity_id") if state else None
            master = max(gs, key=lambda g: len(light_group_members(g, members))) if gs else None
    feat = [l for l in r.get("featured_lights") or [] if get(l)]
    base = [master] if master else room_entities(snap or _bs(hass), rid, r).get("light") or []
    base = list(dict.fromkeys(base + feat))
    return _room_order(base, r.get("slider_order"))


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/list_place", vol.Required("area_id"): str, vol.Required("list"): vol.In(["sliders", "openings", "devices", "appliances"]),
                                  vol.Required("entity"): cv.entity_id, vol.Required("ref"): cv.entity_id, vol.Required("after"): bool})
@websocket_api.async_response
async def ws_list_place(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Drag and drop inside a list of a room pop-up that mixes kinds: the light sliders (rooms.<r>.slider_order) or the doors and windows (openings_order)."""
    mgr = _mgr(hass); rid = msg["area_id"]; _snap(hass, rid); r = dict(_room(mgr, rid)); undo = copy.deepcopy(_opts(mgr))
    order = {"sliders": _sliders, "openings": _openings, "devices": _devices, "appliances": _appliances}[msg["list"]](hass, mgr, rid, r)
    if msg["entity"] not in order or msg["ref"] not in order or msg["entity"] == msg["ref"]:
        connection.send_error(msg["id"], "not_movable", "You can only move a card among cards of the same kind in this room."); return
    order.remove(msg["entity"]); order.insert(order.index(msg["ref"]) + (1 if msg["after"] else 0), msg["entity"])
    r[{"sliders": "slider_order", "openings": "openings_order", "devices": "devices_order", "appliances": "appliances_order"}[msg["list"]]] = order
    await _write(hass, mgr, rid, r)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/room/set", vol.Required("area_id"): str,
                                  vol.Optional("room"): dict, vol.Optional("details"): dict, vol.Optional("layout"): dict, vol.Optional("tile"): dict,
                                  vol.Optional("room_base"): {vol.In(["room", "details", "layout", "tile"]): dict},
                                  vol.Optional("reset", default=False): bool, vol.Optional("remove_cards", default=False): bool})
@websocket_api.async_response
async def ws_room_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    from .config_flow import room_apply, room_details_apply, room_details_fields, room_fields, room_layout_fields, tile_apply, tile_defaults, tile_fields
    mgr = _mgr(hass); rid = msg["area_id"]; snap = _snap(hass, rid); r = _room(mgr, rid)
    opts = _opts(mgr); undo = opts if msg.get("reset") else None
    if msg.get("reset"):
        from .config_flow import reset_room
        r = reset_room(r, bool(msg.get("remove_cards")))   # legacy / personal keys stay; own cards stay unless asked
    else:
        from .config_flow import room_layout_unauto, section_order_view
        width = _popup_width(mgr)
        tile_auto = tile_defaults(snap, rid, r)
        fields = {
            "room": lambda: room_fields(snap, rid, r, opts),
            "details": lambda: room_details_fields(r),
            "layout": lambda: room_layout_fields(r, width),
            "tile": lambda: tile_fields(r, tile_auto, rid),
        }
        updates = {}
        for section, schema in fields.items():
            if section not in msg:
                continue
            values = msg[section]
            current = {f.schema: _field_value(f) for f in schema()}
            if section == "layout" and "section_order" in values:
                current["section_order"] = [part["key"] for part in section_order_view(r)]
            if section == "tile" and "appliances" not in values:
                current.pop("appliances", None)
            if "room_base" in msg:
                base = msg["room_base"].get(section, {})
                if any(k not in current or k not in base or current[k] not in (base[k], v) for k, v in values.items()):
                    connection.send_error(msg["id"], "stale", "Room settings changed. Reopen the settings and try again.")
                    return
                updates[section] = {k: v for k, v in values.items() if v != current[k]}
            else:
                updates[section] = {k: values.get(k) for k in current}
        if updates.get("room"):
            r = room_apply(snap, rid, r, updates["room"], opts)
        if updates.get("details"):
            r = room_details_apply(r, updates["details"])
        if updates.get("layout"):
            r = room_details_apply(r, room_layout_unauto(updates["layout"], width))
        if updates.get("tile"):
            r = tile_apply(r, updates["tile"], tile_defaults(snap, rid, r))
    await _write(hass, mgr, rid, r)
    connection.send_result(msg["id"], {"ok": True, **({"undo": undo} if undo is not None else {})})


def _entity_toggles(snap, rid, r, e) -> list[dict]:
    """The per-entity settings of one card in a room pop-up: yes/no switches over the room's own lists (same options as the room dialog, no extra state).
    Each: name, label, helper, on (effective now), list (the option's list) and scope (tile | details | sensor)."""
    from .config_flow import room_auto, tile_defaults
    from .engine.discovery import DOOR_CLASSES, MOTION_CLASSES, WINDOW_CLASSES
    st = (snap["states"].get(e) or {}).get("attributes", {}); dom = e.split(".")[0]; dc = st.get("device_class")
    TD = tile_defaults(snap, rid, r); out = []
    def tile(name, label, helper, key=None):
        key = key or name; cur = r.get(key) if r.get(key) is not None else TD.get(key) or []
        out.append({"name": name, "label": label, "helper": helper, "on": e in cur, "list": key, "scope": "tile"})
    if dom == "light":
        tile("tile_lights", "Show on the room tile", "Off: this light is not counted on the tile of the room.")
        feat = r.get("featured_lights") or []
        out.append({"name": "featured", "label": "Own slider in the pop-up", "helper": "On: this light gets its own brightness slider under the main light.", "on": e in feat, "list": "featured_lights", "scope": "details"})
    elif dom == "binary_sensor" and dc in MOTION_CLASSES:
        tile("motion", "Motion sensor of this room", "On: it drives the motion badge of the tile and the motion part of the pop-up.")
    elif dom == "binary_sensor" and dc in DOOR_CLASSES:
        tile("tile_doors", "Count as a door of this room", "Off: it is left out of the tile and the doors and windows part.")
    elif dom == "binary_sensor" and dc in WINDOW_CLASSES:
        tile("tile_windows", "Count as a window of this room", "Off: it is left out of the tile and the doors and windows part.")
    elif dom == "sensor" and dc in ("temperature", "humidity"):
        A = room_auto(snap, rid); cur = r.get(dc) if r.get(dc) is not None else A.get(dc)
        out.append({"name": dc, "label": "Use as the room " + dc, "helper": "On: the tile and pop-up show this sensor as the " + dc + " of the room.", "on": cur == e, "list": dc, "scope": "sensor"})
    if dom == "switch":
        dev = next((x.get("device_id") for x in snap.get("entities", []) if x["entity_id"] == e), None)
        if dev and any(x.get("device_id") == dev and x["entity_id"].startswith("sensor.") and ((snap["states"].get(x["entity_id"]) or {}).get("attributes") or {}).get("device_class") == "power" for x in snap.get("entities", [])):
            out.append({"name": "switch_graph", "label": "Power graph behind the button", "helper": "On: a faint graph of the power use of the last hours. The hours are in the main settings.", "on": e not in (r.get("switch_graph_off") or []), "list": "switch_graph_off", "scope": "details", "invert": True})
    if dom == "sensor" and st.get("unit_of_measurement"):
        out.append({"name": "graph", "label": "Show as graph", "helper": "On: a graph of the last 24 hours. Sensors of the same kind share one graph.", "on": e in (r.get("graph_sensors") or []), "list": "graph_sensors", "scope": "details"})
    fn = st.get("friendly_name") or ""; dev = next((x.get("device_id") for x in snap.get("entities", []) if x["entity_id"] == e), None)
    dn = next((d.get("name") for d in snap.get("devices", []) if d.get("id") == dev), None) if dev else None
    if dn and fn.startswith(dn + " ") and fn[len(dn) + 1:].strip():   # Home Assistant put the device name before the entity name: a switch to leave it out, for this entity only
        out.append({"name": "own_name", "label": "Name without the device name", "helper": 'On: the name is "%s", not "%s".' % (fn[len(dn) + 1:].strip(), fn), "on": e in (r.get("own_names") or []), "list": "own_names", "scope": "details"})
    return out


def _entity_apply(snap, rid, r, e, data: dict) -> dict:
    from .config_flow import room_auto, room_details_apply, tile_apply, tile_defaults
    TD = tile_defaults(snap, rid, r)
    for t in _entity_toggles(snap, rid, r, e):
        if t["name"] not in data or bool(data[t["name"]]) == t["on"]: continue
        on = bool(data[t["name"]]); k = t["list"]
        if t["scope"] == "sensor":
            A = room_auto(snap, rid)
            if on: r = {**r, k: e}; 
            elif A.get(k): r = {**r, k: ""}   # none on purpose
            else: r = {x: v for x, v in r.items() if x != k}
            if on and A.get(k) == e: r = {x: v for x, v in r.items() if x != k}   # the found one is automatic
            continue
        cur = list(r.get(k) if r.get(k) is not None else (TD.get(k) or []) if t["scope"] == "tile" else r.get(k) or [])
        new = [x for x in cur if x != e] + ([e] if on != bool(t.get("invert")) else [])   # invert: the list holds the ones switched off
        r = tile_apply(r, {k: new}, TD) if t["scope"] == "tile" else room_details_apply(r, {k: new})
    if data.get("graph") is True and "shown" not in data and not card_shown(snap, rid, r, e):   # "Show as graph" on a sensor hidden in this room (e.g. from the Sensors tab): show it, else the graph leaves it out and it seems gone
        r = set_card_shown(snap, rid, r, e, True)
    return r


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/card/get", vol.Required("area_id"): str, vol.Required("entity_id"): cv.entity_id})
@websocket_api.async_response
async def ws_card_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    mgr = _mgr(hass); rid = msg["area_id"]; snap = _snap(hass, rid)
    st = snap["states"].get(msg["entity_id"]) or {}
    e = msg["entity_id"]
    connection.send_result(msg["id"], {"name": st.get("attributes", {}).get("friendly_name", e), "shown": card_shown(snap, rid, _room(mgr, rid), e),
                                       "default_shown": card_shown(snap, rid, {}, e),
                                       "toggles": _entity_toggles(snap, rid, _room(mgr, rid), e),
                                       "owners": (_room(mgr, rid).get("card_owners") or {}).get(e, []),
                                       "actions": ((_room(mgr, rid).get("actions") or {}).get(e) or {})})   # tap / hold of this card: "" = automatic


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/card/set", vol.Required("area_id"): str,
                                  vol.Required("entity_id"): cv.entity_id, vol.Optional("shown"): bool, vol.Optional("data"): {str: bool},
                                  vol.Optional("owners"): [cv.entity_id],
                                  vol.Optional("actions"): {vol.Optional("tap"): vol.In(["", "toggle", "more-info", "none"]), vol.Optional("hold"): vol.In(["", "toggle", "more-info", "none"])},
                                  vol.Optional("place"): vol.Schema({vol.Required("entity"): cv.entity_id, vol.Required("after"): bool})})
@websocket_api.async_response
async def ws_card_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    mgr = _mgr(hass); rid = msg["area_id"]; snap = _snap(hass, rid); r = _room(mgr, rid); undo = copy.deepcopy(_opts(mgr)) if (msg.get("place") or msg.get("data") or "actions" in msg or "owners" in msg) else None
    if msg.get("data"): r = _entity_apply(snap, rid, r, msg["entity_id"], msg["data"])   # the per-entity switches (same options as the room dialog)
    if "shown" in msg: r = set_card_shown(snap, rid, r, msg["entity_id"], msg["shown"])
    if "owners" in msg:
        owners = dict(r.get("card_owners") or {})
        if msg["owners"]: owners[msg["entity_id"]] = msg["owners"]
        else: owners.pop(msg["entity_id"], None)
        r = {**r, "card_owners": owners} if owners else {k: v for k, v in r.items() if k != "card_owners"}
    if "actions" in msg:   # rooms.<r>.actions[entity] = {tap, hold}: what a tap and a press-and-hold on this card do (empty = automatic)
        acts = dict(r.get("actions") or {}); a = {k: v for k, v in msg["actions"].items() if v}
        if a: acts[msg["entity_id"]] = a
        else: acts.pop(msg["entity_id"], None)
        r = {**r, "actions": acts} if acts else {k: v for k, v in r.items() if k != "actions"}
    if msg.get("place"): r = set_card_order_to(snap, rid, r, msg["entity_id"], msg["place"]["entity"], msg["place"]["after"])   # drag and drop on the dashboard
    await _write(hass, mgr, rid, r)
    connection.send_result(msg["id"], {"ok": True, **({"undo": undo} if undo is not None else {})})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/room_cards/set", vol.Required("area_id"): str,
                                  vol.Required("cards"): [vol.Schema({vol.Required("type"): str}, extra=vol.ALLOW_EXTRA)], vol.Optional("undo"): bool})
@websocket_api.async_response
async def ws_room_cards_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    mgr = _mgr(hass); rid = msg["area_id"]; _snap(hass, rid); undo = copy.deepcopy(_opts(mgr)) if msg.get("undo") else None
    await _write(hass, mgr, rid, set_room_cards(_room(mgr, rid), _with_ids(msg["cards"])))
    connection.send_result(msg["id"], {"ok": True, **({"undo": undo} if undo is not None else {})})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/room_own_place", vol.Required("area_id"): str, vol.Required("card_id"): str,
                                  vol.Optional("part"): vol.Any(str, None), vol.Optional("ref"): vol.Any(str, None), vol.Optional("after"): bool})
@websocket_api.async_response
async def ws_room_own_place(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """A card of your own in a room pop-up dropped among the room's cards: rooms.<r>.own_place[yadash_id] = {part, ref, after}, the group it joins and
    the card it stands before / after (engine/generator.py). No part = back to its default place."""
    mgr = _mgr(hass); rid = msg["area_id"]; _snap(hass, rid); undo = copy.deepcopy(_opts(mgr))
    r = copy.deepcopy(_room(mgr, rid)); op = dict(r.get("own_place") or {})
    if msg.get("part") and msg.get("ref"): op[msg["card_id"]] = {"part": msg["part"], "ref": msg["ref"], "after": bool(msg.get("after"))}
    else: op.pop(msg["card_id"], None)
    r["own_place"] = op or None
    await _write(hass, mgr, rid, r)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/home_cards/set",
                                  vol.Required("cards"): [vol.Schema({vol.Required("type"): str}, extra=vol.ALLOW_EXTRA)], vol.Optional("undo"): bool})
@websocket_api.async_response
async def ws_home_cards_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The cards added to the Home column in edit mode (home.extra_cards, the same card configs as a room's extra_cards; a heading starts a group)."""
    mgr = _mgr(hass); o = _opts(mgr); undo = copy.deepcopy(o) if msg.get("undo") else None
    home = o.setdefault("home", {})
    if msg["cards"]: home["extra_cards"] = _with_ids(msg["cards"])
    else: home.pop("extra_cards", None)
    if not home: o.pop("home")
    migrate_home_popups(o)
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True, **({"undo": undo} if undo is not None else {})})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/room_place", vol.Required("area_id"): str, vol.Required("ref"): str, vol.Required("after"): bool})
@websocket_api.async_response
async def ws_room_place(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Drag and drop of a room tile: put the room before / after another room of the same group (the group's `order`, as the Rooms dialog)."""
    from .engine.options import apply_groups, floors_view
    mgr = _mgr(hass); o = _opts(mgr); snap = _bs(hass)
    view = floors_view(snap, o)
    for i, g in enumerate(view):
        if msg["area_id"] in g["areas"] and msg["ref"] in g["areas"] and msg["area_id"] != msg["ref"]:
            areas = [a for a in g["areas"] if a != msg["area_id"]]
            areas.insert(areas.index(msg["ref"]) + (1 if msg["after"] else 0), msg["area_id"])
            o2, err = apply_groups(snap, o, {i: {"name": g["name"], "icon": g.get("icon"), "floors": list(g["floors"]), "extra": list(g["extra"]), "areas": areas}})
            if err: raise vol.Invalid(err)
            undo = copy.deepcopy(o)
            _write_all(hass, mgr, o2)
            connection.send_result(msg["id"], {"ok": True, "undo": undo}); return
    connection.send_error(msg["id"], "not_same_group", "A room tile only moves inside its own group. Change the group in Settings, Room groups.")


def _combined(o):
    """home.order in the combined form (it holds a room group id)."""
    return any(isinstance(u, str) and u.startswith("group:") for u in (o.get("home") or {}).get("order") or [])


def _after_prev(out, ids):
    """ids not in out go right after the one before them in ids (none: first)."""
    out = list(out)
    for k, u in enumerate(ids):
        if u in out: continue
        prev = [v for v in ids[:k] if v in out]
        out.insert(out.index(prev[-1]) + 1 if prev else 0, u)
    return out


def _seq(mgr, o, kind):
    """The Home sequence (home_units tiles / items) as the stored options make it: the ids of the last generation put in the stored order,
    so a move that is saved but not regenerated yet counts (two quick moves, the two saves of a swap)."""
    ids = list(((mgr.result or {}).get("home_units") or {}).get(kind) or [])
    order = [u for u in dict.fromkeys(((o.get("home") or {}).get("top_order" if kind == "tiles" else "order")) or []) if isinstance(u, str) and u in ids]
    return _after_prev(order, ids)


def _with_ids(cards):
    """Every card you added gets a stable id (view_layout.yadash_id, a key every card must leave to the view): the edit mode finds the card
    on the page by it, whatever the generator, HA or the card itself changes in its config. A card that has one keeps it."""
    out = []
    for c in cards or []:
        if isinstance(c, dict) and c.get("type") != "custom:yadash-unit":
            vl = c.get("view_layout")
            if not (isinstance(vl, dict) and vl.get("yadash_id")):
                c = {**c, "view_layout": {**(vl if isinstance(vl, dict) else {}), "yadash_id": secrets.token_hex(4)}}
        out.append(c)
    return out


def _unit_out(o, item):
    """True when item is a Home unit that the stored Home cards put back outside every group of yours: a generated unit no longer pulled into a group,
    or a card you added that sits before the first group heading."""
    cards = (o.get("home") or {}).get("extra_cards") or []
    refs = {c.get("unit") for c in cards if isinstance(c, dict) and c.get("type") == "custom:yadash-unit"}
    if item.startswith("group:"): return False   # room groups cannot leave a custom card group
    if not item.startswith("home:"): return item not in refs
    for c in cards:
        if not isinstance(c, dict) or c.get("type") == "heading": break
        if "home:" + uid(c) == item: return True
    return False


def _seq_move(mgr, o, kind, item, ref, after):
    """-> (shown sequence now, shown sequence after the move, the order to store) or None when item / ref is unknown. Stored ids that are not
    shown now (a hidden or empty room group) keep their place in the stored order."""
    seq = _seq(mgr, o, kind)
    if kind == "items" and item not in seq and ref in seq and item != ref and _unit_out(o, item): seq = seq + [item]   # a card that left a group of yours in the same draft: no unit of its own in the last build yet
    if item not in seq or ref not in seq or item == ref: return None
    cur = [u for u in seq if u != item]; cur.insert(cur.index(ref) + (1 if after else 0), item)
    stored = [u for u in dict.fromkeys(((o.get("home") or {}).get("top_order" if kind == "tiles" else "order")) or []) if isinstance(u, str)]
    return seq, cur, _after_prev(cur, stored)


def _comb_move(hass, mgr, o, connection, msg, item, ref, after):
    """item goes before / after ref in the combined Home sequence (info.home_units.items); False (error sent) when one of them is unknown."""
    mv = _seq_move(mgr, o, "items", item, ref, after)
    if mv is None:
        connection.send_error(msg["id"], "not_movable", "This item no longer exists. Reload the page."); return False
    seq, cur, out = mv
    undo = copy.deepcopy(o); o.setdefault("home", {})["order"] = out
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True, "undo": undo, "changed": cur != seq}); return True


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/home_place", vol.Required("kind"): vol.In(["tiles", "items"]), vol.Required("item"): str, vol.Required("ref"): str, vol.Required("after"): bool})
@websocket_api.async_response
async def ws_home_place(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Drag and drop on the Home screen: a top tile (home.top_order) or a Home unit / Home group ("group:<heading>": a room group or the Outside group) goes before / after
    another one. home.order is then written in the combined form (units and groups in one sequence; a legacy units-only order is migrated)."""
    mgr = _mgr(hass); o = _opts(mgr); kind = msg["kind"]
    if {msg["item"], msg["ref"]} == {"assist", "talk"}:   # the talk bar: which side of the talk field the assist button sits on
        right = (msg["item"] == "assist") == msg["after"]
        undo = copy.deepcopy(o); home = o.setdefault("home", {}); changed = bool(home.get("assist_right")) != right
        if right: home["assist_right"] = True
        else: home.pop("assist_right", None)
        _write_all(hass, mgr, o)
        connection.send_result(msg["id"], {"ok": True, "undo": undo, "changed": changed}); return
    if kind == "tiles" and (msg["item"] not in _seq(mgr, o, "tiles") or msg["ref"] not in _seq(mgr, o, "tiles")):
        kind = "items"   # a tile next to a unit that is not a tile (or the reverse): both are in the full Home sequence, so the move happens there
    mv = _seq_move(mgr, o, kind, msg["item"], msg["ref"], msg["after"])
    if mv is None:
        connection.send_error(msg["id"], "not_movable", "These two cannot swap here. Tiles in a row of five or more move as one block."); return
    seq, cur, out = mv   # an unchanged sequence needs no regeneration (the editor then does not wait for one)
    undo = copy.deepcopy(o); home = o.setdefault("home", {}); home["top_order" if kind == "tiles" else "order"] = out
    if kind == "items":   # the tiles keep their own order in step with the full sequence (the sequence rules where they end up)
        tl = _seq(mgr, o, "tiles"); new_t = [u for u in cur if u in tl]
        if len(new_t) > 1 and new_t != [u for u in seq if u in tl]: home["top_order"] = _after_prev(new_t, [u for u in dict.fromkeys(home.get("top_order") or []) if isinstance(u, str)])
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True, "undo": undo, "changed": cur != seq})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/home_sections/get"})
@websocket_api.async_response
async def ws_home_sections_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The Settings list of Home sections, in the order they are on the dashboard (see config_flow.home_sections_view)."""
    from .config_flow import home_sections_view
    from .engine.options import effective_home
    mgr = _mgr(hass)
    from .config_flow import top_tiles_view
    o = _opts(mgr); h = effective_home(_bs(hass), o.get("home")); units = (mgr.result or {}).get("home_units")
    connection.send_result(msg["id"], {"sections": home_sections_view(h, units), "top_tiles": top_tiles_view(h, o.get("home"), units)})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/top_tiles/set", vol.Required("sections"): [str]})
@websocket_api.async_response
async def ws_top_tiles_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Settings > Main screen sections > Top tiles: which top row sections show, in the order tapped. The same flags as the x in edit mode and
    Hidden items (home.hidden, alerts.doors_tile) and the same order as dragging a tile (home.top_order). Administrators only (ADMIN_ONLY)."""
    from .config_flow import top_tiles_apply, top_tiles_view
    from .engine.options import effective_home
    mgr = _mgr(hass); o = _opts(mgr); units = (mgr.result or {}).get("home_units")
    offered = [t["key"] for t in top_tiles_view(effective_home(_bs(hass), o.get("home")), o.get("home"), units)]
    keys = [k for k in dict.fromkeys(msg["sections"]) if k in offered]
    undo = copy.deepcopy(o); home = top_tiles_apply(o.get("home"), keys, offered, units)
    if home: o["home"] = home
    else: o.pop("home", None)
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/home_sections/place", vol.Required("key"): str, vol.Required("ref"): str, vol.Required("after"): bool})
@websocket_api.async_response
async def ws_home_sections_place(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Drag and drop in the Settings list of Home sections: the section (all its tiles / units) goes before / after another one of the same kind;
    writes home.top_order / home.order as home_place does."""
    from .config_flow import home_sections_move
    mgr = _mgr(hass); o = _opts(mgr)
    moved = home_sections_move((mgr.result or {}).get("home_units"), msg["key"], msg["ref"], msg["after"])
    if not moved:
        connection.send_error(msg["id"], "not_movable", "This section no longer exists. Reload the page."); return
    kind, cur = moved
    undo = copy.deepcopy(o); o.setdefault("home", {})["top_order" if kind == "tiles" else "order"] = cur
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/part_place", vol.Required("area_id"): str, vol.Required("key"): str, vol.Required("ref"): str, vol.Required("after"): bool})
@websocket_api.async_response
async def ws_part_place(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Drag and drop of a part (section) of a room pop-up: the 'Order of the parts' (room section_order), before / after another part."""
    from .config_flow import room_details_apply, section_order_view
    mgr = _mgr(hass); rid = msg["area_id"]; _snap(hass, rid); r = _room(mgr, rid); undo = copy.deepcopy(_opts(mgr))
    cur = [x["key"] for x in section_order_view(r)]
    if msg["key"] not in cur or msg["ref"] not in cur or msg["key"] == msg["ref"] or "tts" in (msg["key"], msg["ref"]):   # the talk field is fixed (first)
        connection.send_error(msg["id"], "not_movable", "This section no longer exists. Reload the page."); return
    cur.remove(msg["key"]); cur.insert(cur.index(msg["ref"]) + (1 if msg["after"] else 0), msg["key"])
    await _write(hass, mgr, rid, room_details_apply(r, {"section_order": cur}))
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/part_hide", vol.Required("area_id"): str, vol.Required("key"): str, vol.Optional("hidden", default=True): bool})
@websocket_api.async_response
async def ws_part_hide(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The x on a part (section) of a room pop-up (edit mode): hide it (room hidden_parts) or show it again (hidden false)."""
    from .config_flow import room_details_apply, section_order_view
    mgr = _mgr(hass); rid = msg["area_id"]; _snap(hass, rid); r = _room(mgr, rid); undo = copy.deepcopy(_opts(mgr))
    if msg["key"] in ("header", "tts") or msg["key"] not in [x["key"] for x in section_order_view(r)]:
        connection.send_error(msg["id"], "not_hideable", "This section no longer exists. Reload the page."); return
    hp = [k for k in (r.get("hidden_parts") or []) if k != msg["key"]] + ([msg["key"]] if msg["hidden"] else [])
    await _write(hass, mgr, rid, {**r, "hidden_parts": hp})
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/part_name", vol.Required("area_id"): str, vol.Required("key"): str, vol.Optional("name", default=""): str})
@websocket_api.async_response
async def ws_part_name(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """A tap on a heading of a room pop-up (edit mode): its own name in this room (room heading_names); empty = the standard name."""
    mgr = _mgr(hass); rid = msg["area_id"]; _snap(hass, rid); r = _room(mgr, rid); undo = copy.deepcopy(_opts(mgr))
    hn = {k: v for k, v in (r.get("heading_names") or {}).items() if k != msg["key"]}
    if msg["name"].strip(): hn[msg["key"]] = msg["name"].strip()[:60]
    await _write(hass, mgr, rid, {**r, "heading_names": hn or None})
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/room_move", vol.Required("area_id"): str, vol.Required("group"): str, vol.Optional("ref"): vol.Any(None, str), vol.Optional("after", default=False): bool})
@websocket_api.async_response
async def ws_room_move(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Drag and drop of a room tile onto another group: the room joins group `group` (extra room unless that group's floors already hold it), before / after
    `ref` (a room of that group; none = first when `after` is false, else last). Leaving its own group's extra rooms is apply_groups' job."""
    mgr = _mgr(hass); o = _opts(mgr); snap = _bs(hass)
    o2, err = move_room(snap, o, msg["area_id"], msg["group"], msg.get("ref"), msg.get("after", False))
    if err: connection.send_error(msg["id"], "not_movable", err); return
    undo = copy.deepcopy(o)
    _write_all(hass, mgr, o2)   # _put only stores: the regeneration runs after this reply (the editor has already moved the tile)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/alerts/ignore", vol.Exclusive("entity_id", "item"): cv.entity_id, vol.Exclusive("device_id", "item"): str,
                                  vol.Optional("ignored", default=True): bool})
@websocket_api.async_response
async def ws_alert_ignore(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The Ignore button of an alert: the entity (home.alerts.exclude) or offline device (home.alerts.ignore_devices) never alerts again; ignored false = alert again."""
    key, item = ("exclude", msg["entity_id"]) if msg.get("entity_id") else ("ignore_devices", msg.get("device_id"))
    if not item: raise vol.Invalid("entity_id or device_id is required")
    mgr = _mgr(hass); o = _opts(mgr); undo = copy.deepcopy(o)
    al = o.setdefault("home", {}).setdefault("alerts", {})
    cur = [x for x in al.get(key) or [] if x != item] + ([item] if msg["ignored"] else [])
    if cur: al[key] = cur
    else: al.pop(key, None)
    if not al: o["home"].pop("alerts")
    if not o["home"]: o.pop("home")
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/room_hide", vol.Required("area_id"): str, vol.Optional("hidden", default=True): bool})
@websocket_api.async_response
async def ws_room_hide(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The x on a room tile (edit mode): hide the room (include false) or show it again (hidden false). Shown again in the group dialog's rooms list."""
    mgr = _mgr(hass); o = _opts(mgr)
    from .config_flow import resolve
    snap = _bs(hass); hid = set(resolve(snap, o)["media"].get("hidden_players") or [])
    undo = copy.deepcopy(o); _write_all(hass, mgr, hide_room(o, msg["area_id"], msg["hidden"], snap, hid))
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/room_always", vol.Required("area_id"): str, vol.Optional("always", default=True): bool})
@websocket_api.async_response
async def ws_room_always(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Hidden items > Show on a room with nothing to show: its tile stays (always true). The x on that tile takes it back (room_hide)."""
    mgr = _mgr(hass); o = _opts(mgr)
    undo = copy.deepcopy(o); _write_all(hass, mgr, set_room_always(o, msg["area_id"], msg["always"]))
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/power_total", vol.Required("area_id"): str, vol.Optional("shown", default=True): bool})
@websocket_api.async_response
async def ws_power_total(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The room's Total power graph: Hidden items > Show turns it on, the x on it in edit mode turns it off."""
    mgr = _mgr(hass); o = _opts(mgr)
    undo = copy.deepcopy(o); _write_all(hass, mgr, set_power_total(o, msg["area_id"], msg["shown"]))
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/top_power", vol.Required("entity_id"): cv.entity_id, vol.Optional("ignored", default=True): bool, vol.Optional("auto", default=False): bool,
                                  vol.Optional("also", default=[]): [{vol.Required("entity_id"): cv.entity_id, vol.Optional("auto", default=False): bool}]})
@websocket_api.async_response
async def ws_top_power(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Top consumers in Power: the eye-off on a row ignores that sensor; the x on its chip in the card settings lists it again (auto: one left out by itself)."""
    from .engine.top_power import set_top_power
    mgr = _mgr(hass); o = _opts(mgr)
    undo = copy.deepcopy(o); o = set_top_power(o, msg["entity_id"], msg["ignored"], msg["auto"])
    for x in msg["also"]: o = set_top_power(o, x["entity_id"], msg["ignored"], x["auto"])   # more sensors in the same Save: one write, one undo step
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/ev_group", vol.Required("battery"): cv.entity_id, vol.Required("group"): vol.In(["car", "charging"]),
                                  vol.Optional("entities", default=[]): [cv.entity_id], vol.Optional("connected_switch"): vol.Any(cv.entity_id, "")})
@websocket_api.async_response
async def ws_ev_group(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """A group of a car pop-up (edit mode): the entities added to it (each gets its default card) and, for charging, the Connected switch."""
    mgr = _mgr(hass); o = _opts(mgr); undo = copy.deepcopy(o)
    ev = o.setdefault("home", {}).setdefault("ev", {}); b = msg["battery"]
    g = ev.setdefault("groups", {}).setdefault(b, {})
    if msg["entities"]: g[msg["group"]] = list(dict.fromkeys(msg["entities"]))
    else: g.pop(msg["group"], None)
    if not g: ev["groups"].pop(b, None)
    if not ev["groups"]: ev.pop("groups")
    if "connected_switch" in msg:
        cs = ev.setdefault("connected_switch", {})
        if msg["connected_switch"]: cs[b] = msg["connected_switch"]
        else: cs.pop(b, None)
        if not cs: ev.pop("connected_switch")
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/top_power_get"})
@websocket_api.async_response
async def ws_top_power_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The settings of the Top consumers card in Power: the sensors it leaves out (ignored, or by themselves), each with the reason. Only that list leaves them out."""
    snap = _bs(hass); why = {"ignored": "Ignored by you", "Energy dashboard": "Energy dashboard source", "sum of other sensors": "Sum or group of other sensors",
                             "whole home": "Whole-home meter or inverter", "name": "Its name (total, grid, house, ...)"}
    items = [{"entity": x["entity"], "name": ((snap["states"].get(x["entity"]) or {}).get("attributes") or {}).get("friendly_name") or x["entity"],
              "reason": why.get(x["reason"], x["reason"]), "auto": x["reason"] != "ignored"} for x in (_mgr(hass).result or {}).get("top_power_hidden") or []]
    connection.send_result(msg["id"], {"items": sorted(items, key=lambda i: (i["auto"], i["name"].lower()))})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/groups_get"})
@websocket_api.async_response
async def ws_groups_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Settings > Room groups: every group and room, hidden ones included, with their on / off state."""
    connection.send_result(msg["id"], {"groups": groups_overview(_bs(hass), _opts(_mgr(hass)))})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/hidden_get"})
@websocket_api.async_response
async def ws_hidden_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Settings > Hidden items: every hidden group, room, device, card and pop-up part, each with the call that shows it again."""
    from .config_flow import SECTIONS, resolve
    from .engine.options import excluded_player, player_area
    snap = await _fresh_bs(hass); o = _opts(_mgr(hass)); hid = resolve(snap, o)["media"].get("hidden_players") or []; items = hidden_items(snap, o, dict(SECTIONS), set(hid), set((_mgr(hass).result or {}).get("power_total_rooms") or []))
    names = {a["area_id"]: a.get("name") or a["area_id"] for a in snap.get("areas") or []}
    for e in hid:   # the x on a media player (room or Home carousel): hidden in every carousel; players left out automatically are not listed
        if e not in snap["states"] or excluded_player(snap, e): continue
        a = player_area(snap, e)
        items.append({"kind": "player", "name": snap["states"][e].get("attributes", {}).get("friendly_name") or e, "entity_id": e, **({"room": names[a]} if a in names else {}),
                      "call": {"type": "yadash/edit/player_show", "entity_id": e}})
    from .engine.generator import pkey
    raw = (_mgr(hass).result or {}).get("popup_raw") or {}
    for h, cfg in (((o.get("home") or {}).get("popups") or {}).items()):   # a generated card of a Home pop-up hidden with its x (e.g. Top consumers in Power)
        for k in cfg.get("hidden") or []:
            c = next((x for x in (raw.get(h) or {}).get("cards") or [] if pkey(x) == k), None) or {}
            nm = c.get("title") or ((snap["states"].get(k.split("|", 1)[-1]) or {}).get("attributes") or {}).get("friendly_name") or k.split("|")[0].replace("custom:", "")
            items.append({"kind": "card", "name": nm, "room": (raw.get(h) or {}).get("name") or h, "call": {"type": "yadash/edit/popup/set", "hash": h, "show": k}})
    from .config_flow import HOME_SECTIONS, hidden_home_sections
    for sec in hidden_home_sections(o.get("home")):   # a main screen section or tile hidden with its x (Alerts, Energy, Weather, the media players...): Show puts it back
        items.append({"kind": "section", "name": HOME_SECTIONS[sec][0], "call": {"type": "yadash/edit/home_section/show", "section": sec}})
    connection.send_result(msg["id"], {"items": items})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/player_show", vol.Required("entity_id"): cv.entity_id})
@websocket_api.async_response
async def ws_player_show(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Settings > Hidden items: show a hidden media player again (out of the hidden players, as removing it in the Media players dialog)."""
    from .config_flow import carousel_apply, resolve
    mgr = _mgr(hass); snap = _bs(hass); o = _opts(mgr); undo = copy.deepcopy(o)
    hid = [x for x in resolve(snap, o)["media"].get("hidden_players") or [] if x != msg["entity_id"]]
    _write_all(hass, mgr, carousel_apply(snap, o, None, {"hidden_players": hid}))
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/device_hide", vol.Required("area_id"): str, vol.Required("device_id"): str, vol.Optional("hidden", default=True): bool})
@websocket_api.async_response
async def ws_device_hide(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """A device hidden in a room (room hidden_devices, set by the setup questions): hide it or show it again (hidden false)."""
    mgr = _mgr(hass); rid = msg["area_id"]; _snap(hass, rid); r = _room(mgr, rid); undo = copy.deepcopy(_opts(mgr))
    hd = [d for d in (r.get("hidden_devices") or []) if d != msg["device_id"]] + ([msg["device_id"]] if msg["hidden"] else [])
    await _write(hass, mgr, rid, {**r, "hidden_devices": hd})
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/group_hide", vol.Required("name"): str, vol.Optional("hidden", default=True): bool})
@websocket_api.async_response
async def ws_group_hide(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The x on a group heading (edit mode) or the Settings switch: hide the whole group (rule hidden: true) or show it again. Rooms keep their own flags."""
    mgr = _mgr(hass); o = _opts(mgr)
    o2, err = hide_group(_bs(hass), o, msg["name"], msg["hidden"])
    if err: connection.send_error(msg["id"], "not_movable", err); return
    undo = copy.deepcopy(o); _write_all(hass, mgr, o2)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/group_place", vol.Required("name"): str, vol.Required("ref"): str, vol.Required("after"): bool})
@websocket_api.async_response
async def ws_group_place(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Drag and drop of a group heading: the group goes before / after another group (the order of the groups, as the Rooms dialog)."""
    from .engine.options import apply_groups, floors_view
    mgr = _mgr(hass); o = _opts(mgr)
    if _combined(o):   # home.order holds the groups: the move happens there (as home_place); no snapshot build in front of the reply
        _comb_move(hass, mgr, o, connection, msg, "group:" + msg["name"], "group:" + msg["ref"], msg["after"]); return
    snap = _bs(hass)
    view = floors_view(snap, o); ruled = [g["name"] for g in view if g["rule"]]
    if msg["name"] not in ruled or msg["ref"] not in ruled or msg["name"] == msg["ref"]:
        connection.send_error(msg["id"], "not_movable", "The Other group cannot be moved."); return
    order = [n for n in ruled if n != msg["name"]]; order.insert(order.index(msg["ref"]) + (1 if msg["after"] else 0), msg["name"])
    i, g = next((k, x) for k, x in enumerate(view) if x["name"] == msg["name"])
    o2, err = apply_groups(snap, o, {i: {"name": g["name"], "icon": g.get("icon"), "floors": list(g["floors"]), "extra": list(g["extra"]), "areas": list(g["areas"]), "position": order.index(msg["name"]) + 1}})
    if err: raise vol.Invalid(err)
    undo = copy.deepcopy(o); _write_all(hass, mgr, o2)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/resize", vol.Optional("area_id"): str, vol.Optional("hash"): POPUP_HASH, vol.Optional("key"): str, vol.Optional("home_uid"): str,
                                  vol.Required("columns"): vol.Any(None, vol.All(int, vol.Range(min=1, max=12))),
                                  vol.Optional("rows"): vol.Any(None, "auto", vol.All(int, vol.Range(min=1, max=12)))})
@websocket_api.async_response
async def ws_resize(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Resize by dragging an edge: a room tile (rooms.<r>.tile_columns, 3-12) or a generated Home pop-up card (home.popups[hash].sizes[key]:
    columns 1-12, or {columns, rows} when a height is set). None = back to the default."""
    mgr = _mgr(hass); o = _opts(mgr); undo = copy.deepcopy(o); cols = msg["columns"]
    if msg.get("area_id") is not None:
        rid = msg["area_id"]
        from homeassistant.helpers import area_registry as ar
        if not ar.async_get(hass).async_get_area(rid): raise vol.Invalid("unknown room")   # no snapshot build in front of the reply
        r = dict(_room(mgr, rid))
        if msg.get("key"):   # a card of the room's pop-up (entity id or "carousel"): rooms.<r>.sizes[key] = columns of 12
            sz = dict(r.get("sizes") or {})
            if "rows" in msg:   # width and height: {columns, rows}; only a width stays a plain number
                cur = sz.get(msg["key"]); cur = dict(cur) if isinstance(cur, dict) else ({"columns": cur} if cur is not None else {})
                if cols is None: cur.pop("columns", None)
                else: cur["columns"] = int(cols)
                if msg["rows"] in (None, "auto"): cur.pop("rows", None)
                else: cur["rows"] = msg["rows"]
                if not cur: sz.pop(msg["key"], None)
                elif list(cur) == ["columns"]: sz[msg["key"]] = cur["columns"]
                else: sz[msg["key"]] = cur
            elif cols is None: sz.pop(msg["key"], None)
            else:
                cur = sz.get(msg["key"]); sz[msg["key"]] = {**cur, "columns": int(cols)} if isinstance(cur, dict) else int(cols)
            if sz: r["sizes"] = sz
            else: r.pop("sizes", None)
        elif cols is None: r.pop("tile_columns", None)
        else: r["tile_columns"] = max(3, int(cols))
        await _write(hass, mgr, rid, r)
    elif msg.get("home_uid"):   # a Home top tile or unit: home.sizes[uid] = columns of 12 (3-12)
        home = o.setdefault("home", {}); sizes = dict(home.get("sizes") or {})
        if cols is None: sizes.pop(msg["home_uid"], None)
        else: sizes[msg["home_uid"]] = max(3, int(cols))
        if sizes: home["sizes"] = sizes
        else: home.pop("sizes", None)
        if not home: o.pop("home")
        _write_all(hass, mgr, o)
    elif msg.get("hash") and msg.get("key"):
        _section_of(hass, mgr, msg["hash"])
        home = o.setdefault("home", {}); pops = home.setdefault("popups", {}); cfg = dict(pops.get(msg["hash"]) or {}); sizes = dict(cfg.get("sizes") or {})
        if "rows" in msg:   # width and height: {columns, rows}; only a width stays a plain number (as before)
            cur = sizes.get(msg["key"]); cur = dict(cur) if isinstance(cur, dict) else ({"columns": cur} if cur is not None else {})
            if cols is None: cur.pop("columns", None)
            else: cur["columns"] = int(cols)
            if msg["rows"] is None: cur.pop("rows", None)
            else: cur["rows"] = msg["rows"]
            if not cur: sizes.pop(msg["key"], None)
            elif list(cur) == ["columns"]: sizes[msg["key"]] = cur["columns"]
            else: sizes[msg["key"]] = cur
        elif cols is None: sizes.pop(msg["key"], None)
        else:
            cur = sizes.get(msg["key"])
            sizes[msg["key"]] = {**cur, "columns": int(cols)} if isinstance(cur, dict) else int(cols)
        if sizes: cfg["sizes"] = sizes
        else: cfg.pop("sizes", None)
        if cfg: pops[msg["hash"]] = cfg
        else: pops.pop(msg["hash"], None)
        if not pops: home.pop("popups")
        if not home: o.pop("home")
        _write_all(hass, mgr, o)
    else:
        raise vol.Invalid("area_id or hash + key")
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


FORMS = ("floors", "media", "home")


def _global_form(hass, snap, o, form, floor=None):
    from .config_flow import floors_fields, home_fields, media_fields
    if form == "floors": return floors_fields(snap, o, wizard=False, floor=floor)
    if form == "media": return media_fields(snap, o, wizard=False, has_ma=bool(hass.config_entries.async_entries("music_assistant")))
    return home_fields(snap, o.get("home") or {}, details=True)


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/form/get", vol.Required("form"): vol.In(FORMS), vol.Optional("floor"): str})
@websocket_api.async_response
async def ws_form_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    mgr = _mgr(hass)
    o = _opts(mgr); res = _form(_global_form(hass, _bs(hass), o, msg["form"], msg.get("floor")))
    if msg["form"] == "floors":   # the Rooms dialog orders the groups; group_names: the group of each group_<n>_ field (form/set sends them back)
        from .engine.options import floors_view
        res["group_names"] = [g["name"] for g in floors_view(_bs(hass), o)]
        if not msg.get("floor"): res["groups"] = list(res["group_names"])
    if msg["form"] == "home":   # the sections, so one that is switched off (and cannot be tapped) can be opened here
        from .config_flow import home_sections_view
        from .engine.options import effective_home
        res["sections"] = home_sections_view(effective_home(_bs(hass), o.get("home")), (mgr.result or {}).get("home_units"))
    connection.send_result(msg["id"], res)


def _regroup(data: dict, was: list, now: list) -> dict:
    """group_<n>_ fields numbered by the groups at form/get (was) -> numbered by the groups now: a group moved, added or removed meanwhile
    never gets another group's values. A group gone meanwhile drops its fields; a new group (past the end of was) stays new."""
    out = {}
    for k, v in data.items():
        m = re.match(r"^group_(\d+)_(.+)$", k)
        if not m: out[k] = v; continue
        i = int(m.group(1)) - 1
        if i < len(was):
            if was[i] not in now: continue
            j = now.index(was[i])
        else: j = len(now) + i - len(was)
        out["group_%d_%s" % (j + 1, m.group(2))] = v
    return out


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/form/set", vol.Required("form"): vol.In(FORMS), vol.Required("data"): dict,
                                  vol.Optional("floor"): str, vol.Optional("groups"): [str]})
@websocket_api.async_response
async def ws_form_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    from .config_flow import floors_apply, home_apply, media_apply
    mgr = _mgr(hass); snap = _bs(hass); o = _opts(mgr)
    data = msg["data"]
    if msg["form"] == "floors":   # only the fields sent count (the dialog sends what changed), matched to the groups by name
        from .engine.options import floors_view
        if msg.get("groups") is not None: data = _regroup(data, msg["groups"], [g["name"] for g in floors_view(snap, o)])
        vals = {k.schema: data[k.schema] for k in _global_form(hass, snap, o, "floors", msg.get("floor")) if k.schema in data}
        if "reset" in data: vals["reset"] = data["reset"]
    else:
        vals = {k.schema: data.get(k.schema) for k in _global_form(hass, snap, o, msg["form"], msg.get("floor"))}
    if msg["form"] == "floors":
        o, errors = floors_apply(snap, o, vals)
        if errors:
            connection.send_error(msg["id"], "invalid", "A room is in two groups. Pick each room once."); return
    elif msg["form"] == "media":
        o = media_apply(snap, o, vals)
    else:
        o["home"] = home_apply(snap, o.get("home") or {}, vals)
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/player/get", vol.Required("entity_id"): cv.entity_id})
@websocket_api.async_response
async def ws_player_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    from .config_flow import player_fields
    fn = getattr(sys.modules.get(__package__), "async_ma_apple", None)
    if fn: await fn(hass)   # cached: Apple Music in Music Assistant decides which Apple Music settings show
    mgr = _mgr(hass); snap = _bs(hass); e = msg["entity_id"]
    connection.send_result(msg["id"], {"name": snap["states"].get(e, {}).get("attributes", {}).get("friendly_name", e), **_form(player_fields(snap, _opts(mgr), e))})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/players/detect"})
@websocket_api.async_response
async def ws_players_detect(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Detect speakers: link every music player to its Music Assistant player and speaker, store what is found (not what was set by hand)."""
    from .config_flow import players_detect
    fn = getattr(sys.modules.get(__package__), "async_ma_apple", None)
    if fn: await fn(hass)   # also tells whether Music Assistant has the Sonos provider
    mgr = _mgr(hass); snap = _bs(hass)
    o, report = players_detect(snap, _opts(mgr))
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], report)


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/player/set", vol.Required("entity_id"): cv.entity_id,
                                  vol.Optional("data"): dict, vol.Optional("remove", default=False): bool})
@websocket_api.async_response
async def ws_player_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    from .config_flow import default_players, media_apply, player_apply, player_fields
    mgr = _mgr(hass); snap = _bs(hass); o = _opts(mgr); e = msg["entity_id"]
    if msg["remove"]:   # off the dashboard = hidden (keeps its settings, does not come back as a new player)
        from .config_flow import resolve
        o = media_apply(snap, o, {"players": [p["entity"] for p in resolve(snap, o)["media"]["players"] if p["entity"] != e]})
    else:
        data = None
        if "data" in msg:
            data = {k.schema: msg["data"][k.schema] for k in player_fields(snap, o, e) if k.schema in msg["data"]}   # only what was sent (a single toggle leaves the rest alone)
        o = player_apply(snap, o, e, data, 0)
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/talk/get", vol.Required("area_id"): str})
@websocket_api.async_response
async def ws_talk_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The talk field of a room pop-up: its own dialog (show, text, speakers; presets are the player's)."""
    from .config_flow import area_name, talk_fields
    mgr = _mgr(hass); rid = msg["area_id"]; snap = _snap(hass, rid); r = _room(mgr, rid)
    f = _form(talk_fields(r)); f["meta"] = {k: v for k, v in f["meta"].items() if k not in ("tts_hint", "tts_players")}
    f["meta"].update({k: d for k, d in (("tts_hint", "'" + str((_opts(mgr).get("general") or {}).get("text_say_in") or "Say something in the {room}…").replace("{room}", str(area_name(snap, rid) or rid).lower()) + "'"), ("tts_players", "the player above it")) if not r.get(k)})
    connection.send_result(msg["id"], {"name": area_name(snap, rid), "customised": any(k in r for k in ("show_tts", "tts_hint", "tts_players")), **f})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/talk/set", vol.Required("area_id"): str, vol.Optional("data"): dict, vol.Optional("reset", default=False): bool})
@websocket_api.async_response
async def ws_talk_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    from .config_flow import talk_apply
    mgr = _mgr(hass); rid = msg["area_id"]; _snap(hass, rid); undo = copy.deepcopy(_opts(mgr))
    r = talk_apply(_room(mgr, rid), None if msg["reset"] else msg.get("data") or {})
    await _write(hass, mgr, rid, r)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


def _appliance_revision(room):
    """Only the fields replaced by an appliance save. A layout draft may have been flushed since opening."""
    data = [room.get("appliances"), room.get("appliance_cards")]
    return hashlib.sha256(json.dumps(data, sort_keys=True, default=str).encode()).hexdigest()[:16]


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/appliances/get", vol.Required("area_id"): str})
@websocket_api.async_response
async def ws_appliances_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The Appliances section of the room dialog: a chip per appliance (stored, else detected), the detected ones as the defaults."""
    from .config_flow import appliances_view, area_name
    from .engine.appliances import TYPES, detect, settings_view
    mgr = _mgr(hass); rid = msg["area_id"]; snap = _snap(hass, rid); r = _room(mgr, rid)
    det = detect(snap, rid)
    items = [{**settings_view(snap, a), "shown": a["shown"], "detected": a["detected"]} for a in appliances_view(r, det)]   # the type filled in; icon and color only when the user set them
    connection.send_result(msg["id"], {"name": area_name(snap, rid), "detect": bool(((_opts(mgr).get("general") or {}).get("detect_appliances", True))),
                                       "appliance_revision": _appliance_revision(r),
                                       "cards": r.get("appliance_cards") or {}, "customised": r.get("appliances") is not None, "items": items, "detected": det,
                                       "types": [{"value": k, "label": v[0], "icon": v[1]} for k, v in TYPES.items()]})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/appliances/set", vol.Required("area_id"): str, vol.Optional("items"): list,
                                  vol.Optional("appliance_revision"): str,
                                  vol.Optional("cards"): {cv.entity_id: vol.Schema({vol.Required("type"): vol.All(str, vol.Length(min=1))}, extra=vol.ALLOW_EXTRA)}, vol.Optional("reset", default=False): bool})
@websocket_api.async_response
async def ws_appliances_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """rooms.<r>.appliances from the chips; reset = Back to detected (the key is cleared)."""
    from .config_flow import appliances_apply
    mgr = _mgr(hass); rid = msg["area_id"]; _snap(hass, rid); undo = copy.deepcopy(_opts(mgr))
    reset = msg.get("reset", False)
    room = _room(mgr, rid)
    if "appliance_revision" in msg and msg["appliance_revision"] != _appliance_revision(room):
        connection.send_error(msg["id"], "stale", "Appliances changed. Reopen the settings and try again."); return
    items = msg.get("items") or []
    if not reset:
        seen = set()
        for item in items:
            entity = item.get("entity") if isinstance(item, dict) else None
            if not isinstance(entity, str) or not entity.strip():
                connection.send_error(msg["id"], "invalid_appliance", "Choose a running sensor for each appliance."); return
            if entity in seen:
                connection.send_error(msg["id"], "invalid_appliance", "Choose a different running sensor for each appliance."); return
            seen.add(entity)
    r = appliances_apply(room, None if reset else items)
    if reset or "cards" in msg:
        r.pop("appliance_cards", None)
        if not reset:
            cards = {a["entity"]: msg["cards"][a["entity"]] for a in r["appliances"]
                     if a.get("card") == "custom" and a["entity"] in msg["cards"]}
            if cards: r["appliance_cards"] = cards
    await _write(hass, mgr, rid, r)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/carousel/get", vol.Optional("area_id"): str})
@websocket_api.async_response
async def ws_carousel_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """One carousel's Media players dialog: the Home carousel (no area_id) or a room pop-up's."""
    from .config_flow import area_name, carousel_fields, carousel_view
    mgr = _mgr(hass); rid = msg.get("area_id")
    snap = _snap(hass, rid) if rid else _bs(hass); o = _opts(mgr)
    v = carousel_view(snap, o, rid)
    fn = lambda e: snap["states"].get(e, {}).get("attributes", {}).get("friendly_name", e)
    from .config_flow import _entity_labels
    auto = carousel_view(snap, o, rid, cfg={})["players"]   # no stored list of this carousel: the automatic players
    known = [{"value": e, "label": lab} for e, lab, _, _ in sorted(_entity_labels(snap), key=lambda r: r[2]) if e.startswith("media_player.")]
    from .config_flow import resolve, room_entities
    P = resolve(snap, o); M = P["media"]; hid = set(M.get("hidden_players") or [])
    if rid is None: cand = [p["entity"] for p in M["players"]] + list(hid)
    else: cand = (room_entities(snap, rid, P["rooms"][rid])["media_player"] if rid in P["rooms"] else []) + list(((o.get("rooms") or {}).get(rid) or {}).get("carousel", {}).get("players") or [])
    cand = list(dict.fromkeys(e for e in cand if e))
    from .engine.options import excluded_player
    new = {p["entity"] for p in M["players"] if p.get("new")}   # found since the player list was stored
    candidates = [{"entity": e, "name": fn(e), "hidden": e in hid, "in_carousel": e in v["players"], **({"reason": excluded_player(snap, e)} if e in hid and excluded_player(snap, e) else {}),
                   **({"new": True} if e in new else {})} for e in cand]
    connection.send_result(msg["id"], {"name": area_name(snap, rid) if rid else None, "players": [{"entity": e, "name": fn(e)} for e in v["players"]], "known": known, "candidates": candidates,
                                       **_form(carousel_fields(snap, o, rid), {"players": auto})})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/carousel/set", vol.Optional("area_id"): str, vol.Required("data"): dict})
@websocket_api.async_response
async def ws_carousel_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    from .config_flow import carousel_apply, carousel_fields
    mgr = _mgr(hass); rid = msg.get("area_id")
    snap = _snap(hass, rid) if rid else _bs(hass); o = _opts(mgr)
    vals = {k.schema: msg["data"][k.schema] for k in carousel_fields(snap, o, rid) if k.schema in msg["data"]}   # only what was sent
    _write_all(hass, mgr, carousel_apply(snap, o, rid, vals))
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/home_section/get", vol.Required("section"): str})
@websocket_api.async_response
async def ws_home_section_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    from .config_flow import HOME_SECTIONS, home_section_customised, home_section_fields
    if msg["section"] not in HOME_SECTIONS: raise vol.Invalid("unknown section")
    mgr = _mgr(hass); h = _opts(mgr).get("home") or {}
    snap = _bs(hass); sec = msg["section"]; _seed_picks(hass, snap)   # picks() then needs no generator run on the event loop
    from .config_flow import picks
    from .engine.options import resolve
    auto = await _energy_auto(hass) if sec == "power" else picks(snap)["home"] if sec in ("alerts", "doors") else ({k: v for k, v in (resolve(snap, {}).get("home") or {}).items() if k in ("people", "weather")} if sec in ("people", "weather") else None)
    if sec in ("alarm", "climate"):   # Reset to automatic: an emptied field stores none, this button brings the found one back
        from .config_flow import climate_default_main, climate_found, default_alarm, home_car_climates
        auto = {"alarm_entity": default_alarm(snap)} if sec == "alarm" else {"climate_main": climate_default_main(snap, [e for e in climate_found(snap) if e not in home_car_climates(snap, h)])}
    res = _form(home_section_fields(snap, h, sec, auto if sec == "power" else None), auto)
    res["card_owners"] = (h.get("card_owners") or {}).get(sec, {})
    if msg["section"] == "outside":   # the heading of the Outside group is the section's name
        from .engine.options import GENERAL
        res["schema"].append({"name": "text_outside", "optional": True, "selector": {"text": {}}})
        res["data"]["text_outside"] = (_opts(mgr).get("general") or {}).get("text_outside") or GENERAL["text_outside"]
    connection.send_result(msg["id"], {"title": HOME_SECTIONS[msg["section"]][0], "customised": home_section_customised(h, msg["section"]), **res})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/home_section/show", vol.Required("section"): str})
@websocket_api.async_response
async def ws_home_section_show(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Settings > Hidden items: show a hidden Home section again; only its on / off flag changes (with Undo)."""
    from .config_flow import HOME_SECTIONS, home_section_show
    if msg["section"] not in HOME_SECTIONS: raise vol.Invalid("unknown section")
    mgr = _mgr(hass); o = _opts(mgr); undo = copy.deepcopy(o)
    o["home"] = home_section_show(o.get("home"), msg["section"])
    if not o["home"]: o.pop("home")
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


@websocket_api.websocket_command({
    vol.Required("type"): "yadash/edit/opening/hide",
    vol.Required("entity_id"): cv.entity_id,
})
@websocket_api.async_response
async def ws_opening_hide(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Hide one opening while preserving the other door and alert settings."""
    from .config_flow import picks

    entity = msg["entity_id"]
    mgr = _mgr(hass)
    snap = _bs(hass)
    if not entity.startswith("binary_sensor.") or entity not in snap["states"]:
        connection.send_error(msg["id"], "not_found", "This opening is unavailable.")
        return
    _seed_picks(hass, snap)
    opts = _opts(mgr)
    home = opts.setdefault("home", {})
    alerts = dict(home.get("alerts") or {})
    hidden = alerts.get("openings_hidden")
    if hidden is None:
        hidden = picks(snap)["home"].get("openings_hidden") or []
    if entity not in hidden:
        alerts["openings_hidden"] = [*hidden, entity]
        home["alerts"] = alerts
        _write_all(hass, mgr, opts)
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/home_section/set", vol.Required("section"): str,
                                  vol.Optional("card_owners"): {str: [cv.entity_id]},
                                  vol.Optional("data"): dict, vol.Optional("reset", default=False): bool})
@websocket_api.async_response
async def ws_home_section_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    from .config_flow import HOME_SECTIONS, home_section_apply, home_section_fields
    if msg["section"] not in HOME_SECTIONS: raise vol.Invalid("unknown section")
    auto = await _energy_auto(hass) if msg["section"] == "power" else None   # before the options are read: an edit saved during the await is not lost
    mgr = _mgr(hass); snap = _bs(hass); o = _opts(mgr); h = o.get("home") or {}; undo = copy.deepcopy(o) if msg.get("reset") else None
    vals = None if msg.get("reset") else {k.schema: (msg.get("data") or {}).get(k.schema) for k in home_section_fields(snap, h, msg["section"], auto)}
    o["home"] = home_section_apply(snap, h, msg["section"], vals, reset=bool(msg.get("reset")), auto=auto)
    if msg.get("reset") or "card_owners" in msg:
        from .config_flow import _store
        sections = h.get("card_owners") or {}
        sec = msg["section"]
        changed = {} if msg.get("reset") else _store(sections.get(sec) or {}, msg["card_owners"])
        o["home"] = _store(o["home"], {"card_owners": _store(sections, {sec: changed})})
    if not o["home"]: o.pop("home")
    if msg["section"] == "outside" and ("text_outside" in (msg.get("data") or {}) or msg.get("reset")):   # the name of the Outside heading (a text, default Outside)
        from .config_flow import _store
        from .engine.options import GENERAL
        old = "group:" + ((o.get("general") or {}).get("text_outside") or GENERAL["text_outside"])
        g = _store(o.get("general") or {}, {"text_outside": None if msg.get("reset") else (msg["data"].get("text_outside") or None)}, GENERAL)
        o["general"] = g
        if not g: o.pop("general")
        new = "group:" + (g.get("text_outside") or GENERAL["text_outside"]); H = o.get("home") or {}
        if new != old and H.get("order"): H["order"] = [new if u == old else u for u in H["order"]]   # the Outside group keeps its place in the Home sequence
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True, **({"undo": undo} if undo is not None else {})})


def _group_entry(hass: HomeAssistant, eid: str):
    """The config entry of a group helper made in Home Assistant's screens (binary sensor group), else None (a YAML group, or no group)."""
    from homeassistant.helpers import entity_registry as er
    r = er.async_get(hass).async_get(eid)
    if not r or r.platform != "group" or not r.config_entry_id: return None
    e = hass.config_entries.async_get_entry(r.config_entry_id)
    return e if e and e.domain == "group" and (e.options or {}).get("group_type") == "binary_sensor" else None


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/doors_group/get", vol.Required("entity_id"): str})
@callback
def ws_doors_group_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """A group of the doors tile: its members, and whether YADASH may change them (a UI helper: yes; a YAML group: read-only)."""
    s = hass.states.get(msg["entity_id"]); e = _group_entry(hass, msg["entity_id"])
    members = list((e.options or {}).get("entities") or []) if e else list((s.attributes.get("entity_id") if s else None) or [])
    connection.send_result(msg["id"], {"editable": e is not None, "found": s is not None, "members": members})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/doors_group/set", vol.Required("entity_id"): str, vol.Required("members"): [str]})
@callback
def ws_doors_group_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """New members of a group helper: its own options change, then it reloads; every other option stays."""
    e = _group_entry(hass, msg["entity_id"])
    if e is None: connection.send_error(msg["id"], "not_editable", "This group was made in YAML. Edit it in your configuration."); return
    members = list(dict.fromkeys(m for m in msg["members"] if isinstance(m, str) and m.startswith("binary_sensor.")))
    if hass.config_entries.async_update_entry(e, options={**e.options, "entities": members}):
        hass.config_entries.async_schedule_reload(e.entry_id)   # the group integration reloads only from its own options flow, not on an options change
    mgr = _mgr(hass); mgr.async_schedule()   # the pop-up sorts its levels by the members: build again
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/doors_group/create", vol.Required("name"): str, vol.Optional("members", default=[]): [str]})
@websocket_api.async_response
async def ws_doors_group_create(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """A new binary sensor group helper through the group integration's own setup flow: on when any member is open, members not hidden
    (YADASH leaves hidden entities out, so hidden members would drop off the tile)."""
    from homeassistant.helpers import entity_registry as er
    name = msg["name"].strip()
    if not name: connection.send_error(msg["id"], "invalid", "Give the group a name."); return
    flow = hass.config_entries.flow
    r = await flow.async_init("group", context={"source": "user"})
    if r.get("type") == "menu": r = await flow.async_configure(r["flow_id"], {"next_step_id": "binary_sensor"})
    r = await flow.async_configure(r["flow_id"], {"name": name, "entities": [m for m in msg["members"] if m.startswith("binary_sensor.")], "hide_members": False, "all": False})
    if r.get("type") != "create_entry": connection.send_error(msg["id"], "failed", "Home Assistant did not make the group."); return
    eid = er.async_get(hass).async_get_entity_id("binary_sensor", "group", r["result"].entry_id)
    connection.send_result(msg["id"], {"entity_id": eid})


@websocket_api.websocket_command({vol.Required("type"): "yadash/ev/control", vol.Required("battery"): str, vol.Required("setup"): str})
@callback
def ws_ev_control(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The EVSC | SEM switch of a car's pop-up: for everyone who may see the dashboard, so not behind the edit rights."""
    from .engine.ev import car_setups, charge_setups, detect_cars
    mgr = _mgr(hass)
    if not _visible(mgr, connection): connection.send_error(msg["id"], "unauthorized", "Only administrators can use this dashboard."); return
    snap = _bs(hass); o = _opts(mgr); home = o.get("home") or {}; E = dict(home.get("ev") or {})
    b = msg["battery"]; cars = E["cars"] if E.get("cars") is not None else [c["battery"] for c in detect_cars(snap)]
    setups = charge_setups(snap)
    both = car_setups(setups, b, len(cars))
    stored = next((s for s in setups if s["id"] == (E.get("control") or {}).get(b)), None)   # a setup chosen in the options can be picked again
    if b not in cars or msg["setup"] not in {s["id"] for s in (*both.values(), *([stored] if stored else []))}:
        connection.send_error(msg["id"], "invalid_format", "unknown car or charging setup"); return
    E["control"] = {**(E.get("control") or {}), b: msg["setup"]}
    o["home"] = {**home, "ev": E}
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/settings/get"})
@websocket_api.async_response
async def ws_settings_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The global settings (Rooms, Dashboard, Style, Texts): sections of the same forms, same option keys."""
    from .config_flow import SETTINGS, settings_fields
    o = _opts(_mgr(hass)); themes = sorted((hass.data.get("frontend_themes") or {}).keys())
    from .engine.options import GENERAL
    auth = getattr(hass, "auth", None)
    users = sorted(((u.id, u.name or u.id) for u in await auth.async_get_users() if u.is_active and not u.system_generated and not u.is_admin), key=lambda x: x[1].lower()) if auth else []   # for "Users who can see all rooms and groups"
    connection.send_result(msg["id"], {"sections": [{"key": k, "title": t, **_form(settings_fields(o, k, themes, edit=True, users=users), {**GENERAL, "background_preset": "", "background_dark_preset": "", "theme": ""})} for k, t in SETTINGS]})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/settings/set", vol.Required("data"): dict})
@websocket_api.async_response
async def ws_settings_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    from .config_flow import SETTINGS, settings_apply
    mgr = _mgr(hass); o = _opts(mgr); themes = sorted((hass.data.get("frontend_themes") or {}).keys())
    for k, _ in SETTINGS:
        if isinstance(msg["data"].get(k), dict): o = settings_apply(o, k, msg["data"][k], themes)
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/reset_all", vol.Optional("remove_cards", default=False): bool, vol.Optional("preview", default=False): bool})
@websocket_api.async_response
async def ws_reset_all(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Every UI override back to automatic (the name / address, stored legacy keys and own cards stay). preview: only the list."""
    from .config_flow import RESET_LIST, reset_all
    mgr = _mgr(hass); o = _opts(mgr)
    if msg["preview"]:
        cards = sum(len(r.get("extra_cards") or []) + len(r.get("appliance_cards") or {}) for r in (o.get("rooms") or {}).values()) + sum(len(p.get("cards") or []) for p in ((o.get("home") or {}).get("popups") or {}).values()) + len((o.get("home") or {}).get("extra_cards") or []) + sum(bool(popup_definition_hash(c)) for c in _custom_popups(o))
        connection.send_result(msg["id"], {"resets": RESET_LIST, "cards": cards}); return
    undo = copy.deepcopy(o)
    _write_all(hass, mgr, reset_all(o, bool(msg["remove_cards"])))
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


def _custom_popups(o):
    return (o.get("advanced") or {}).get("custom_popups") or []


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/custom_popups/get"})
@callback
def ws_custom_popups_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    mgr = _mgr(hass)
    connection.send_result(msg["id"], {"cards": _custom_popups(_opts(mgr)),
                                       "conflicts": (mgr.result or {}).get("custom_popup_conflicts") or []})


@websocket_api.websocket_command({
    vol.Required("type"): "yadash/edit/custom_popups/set", vol.Required("before"): list,
    vol.Optional("index"): vol.All(int, vol.Range(min=0)), vol.Optional("card"): dict,
})
@websocket_api.async_response
async def ws_custom_popups_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Apply one change to the current options, provided the list is still the one the editor opened."""
    mgr = _mgr(hass)
    o = _opts(mgr)
    cards = list(_custom_popups(o))
    if msg["before"] != cards:
        connection.send_error(msg["id"], "stale", "The pop-up list changed. Reopen it and try again.")
        return
    index = msg.get("index")
    if index is not None and (index >= len(cards) or not popup_definition_hash(cards[index])):
        raise vol.Invalid("Unknown custom pop-up.")
    old_hash = popup_definition_hash(cards[index]) if index is not None else None
    matches = [i for i, old in enumerate(cards) if old_hash and popup_definition_hash(old) == old_hash]
    effective = bool(matches and matches[-1] == index)
    card = msg.get("card")
    if "card" not in msg:
        if index is None:
            raise vol.Invalid("Select a custom pop-up to remove.")
        # Removing the effective definition must not bring a shadowed copy back.
        if effective:
            cards = [old for old in cards if popup_definition_hash(old) != old_hash]
        else:
            del cards[index]
    else:
        h = popup_definition_hash(card)
        if not h:
            raise vol.Invalid("A pop-up card with a hash is required.")
        if h != old_hash:
            if effective and len(matches) > 1:
                raise vol.Invalid("Remove the older definitions for this hash before renaming it.")
            if any(popup_definition_hash(old) == h for old in cards):
                raise vol.Invalid("A custom pop-up already uses that hash.")
        if index is None:
            cards.append(card)
        else:
            cards[index] = card
    undo = copy.deepcopy(o)
    advanced = o["advanced"] = o.get("advanced") or {}
    if cards:
        advanced["custom_popups"] = cards
    else:
        advanced.pop("custom_popups", None)
    _write_all(hass, mgr, o)
    connection.send_result(msg["id"], {"ok": True, "undo": undo})


def _writer(connection):
    return (getattr(connection.user, "id", None), id(getattr(connection, "_conn", connection)))


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/options/get", vol.Optional("begin"): bool})
@websocket_api.async_response
async def ws_options_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The stored options as they are (read only: a backup before a bigger change)."""
    mgr = _mgr(hass)
    history = getattr(mgr, "_own_edits", None)
    if msg.get("begin") and history and history["writer"] == _writer(connection):
        mgr._own_edits = None
    connection.send_result(msg["id"], {"options": copy.deepcopy(_opts(mgr))})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/revert", vol.Required("base_revision"): str, vol.Optional("since_revision"): str})
@websocket_api.async_response
async def ws_revert(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Undo a permitted edit or cancel this session. Only server snapshots can be restored."""
    mgr = _mgr(hass)
    history = getattr(mgr, "_own_edits", None)
    if (not history or history["writer"] != _writer(connection)
            or ("since_revision" in msg and msg["since_revision"] != history["since"])
            or history["current"] != msg["base_revision"] or history["current"] != _rev(mgr)):
        connection.send_error(msg["id"], "stale", "The edit session changed. Nothing was undone.")
        return
    target = history["start" if "since_revision" in msg else "previous"]
    _put(hass, mgr, copy.deepcopy(dict(target)))
    connection.send_result(msg["id"], {"ok": True})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/restore", vol.Required("options"): dict, vol.Optional("base_revision"): str,
                                  vol.Optional("since_revision"): str})
@websocket_api.async_response
async def ws_restore(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Undo / Cancel / a test's snapshot: put whole options back. base_revision (the `revision` the caller last saw) must still be the stored
    one, else nothing is written: an edit made meanwhile (another browser, another device) is never thrown away by an old copy. An undo payload
    carries its own (_revision). since_revision (Cancel, a test's snapshot): every write since that revision must be this connection's own."""
    mgr = _mgr(hass); opts = dict(msg["options"]); base = opts.pop("_revision", None) or msg.get("base_revision"); now = _rev(mgr)
    if base is not None and base != now:
        connection.send_error(msg["id"], "stale", "Someone changed the dashboard on another device. Nothing was undone."); return
    if msg.get("since_revision") is not None and msg["since_revision"] != now and not _own_since(mgr, msg["since_revision"], id(getattr(connection, "_conn", connection))):
        connection.send_error(msg["id"], "stale", "Someone changed the dashboard on another device. Nothing was undone. Tap Done, then undo your changes one by one."); return
    _write_all(hass, mgr, migrate_options(copy.deepcopy(opts)))
    connection.send_result(msg["id"], {"ok": True})


def _own_since(mgr, since: str, me: int) -> bool:
    """True when every write after the options were at revision `since` came from connection `me` (and that point is still in the log)."""
    for before, _after, who in reversed(getattr(mgr, "_log", [])):
        if who != me: return False
        if before == since: return True
    return False


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/color_presets/set", vol.Required("op"): vol.In(["save", "add", "undo"]), vol.Optional("index"): vol.All(int, vol.Range(min=0, max=50)),
                                  vol.Optional("rgb"): vol.All([vol.All(int, vol.Range(min=0, max=255))], vol.Length(min=3, max=3)), vol.Optional("presets"): vol.All([dict], vol.Length(max=40)),
                                  vol.Optional("expected"): vol.All([dict], vol.Length(max=40))})
@websocket_api.async_response
async def ws_color_presets_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """The color dots of the color pop-ups: a hold on a dot saves the light's color into it, the + dot adds one, Undo checks that the list is still current.
    Administrators only (ADMIN_ONLY). The reply has the list before the change (for Undo)."""
    from .engine.options import set_color_presets
    mgr = _mgr(hass); o = _opts(mgr)
    before = copy.deepcopy(((o.get("general") or {}).get("color_presets")))
    if before is None:
        from .engine.options import GENERAL
        before = copy.deepcopy(GENERAL["color_presets"])
    if msg["op"] in ("save", "add") and "rgb" not in msg: connection.send_error(msg["id"], "invalid", "No color."); return
    try: new_o, new = set_color_presets(o, msg["op"], msg.get("index"), msg.get("rgb"), msg.get("presets"), msg.get("expected"))
    except ValueError as e: connection.send_error(msg["id"], "invalid", str(e)); return
    _write_all(hass, mgr, new_o)
    connection.send_result(msg["id"], {"ok": True, "before": before, "presets": new})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/presets/get", vol.Required("target"): str})
@websocket_api.async_response
async def ws_presets_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Talk presets of a talk field (target "home" or a player entity) or the shared list (target "shared")."""
    from .config_flow import presets_fields
    mgr = _mgr(hass); snap = _bs(hass); t = msg["target"]
    name = "Shared presets" if t == "shared" else "Presets: main screen" if t == "home" else "Presets: " + snap["states"].get(t, {}).get("attributes", {}).get("friendly_name", t)
    connection.send_result(msg["id"], {"title": name, **_form(presets_fields(snap, _opts(mgr), t))})


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/presets/set", vol.Required("target"): str, vol.Required("data"): dict})
@websocket_api.async_response
async def ws_presets_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    from .config_flow import presets_apply, presets_fields
    mgr = _mgr(hass); snap = _bs(hass); o = _opts(mgr); t = msg["target"]
    vals = {k.schema: msg["data"].get(k.schema) for k in presets_fields(snap, o, t)}
    _write_all(hass, mgr, presets_apply(snap, o, t, vals))
    connection.send_result(msg["id"], {"ok": True})


@callback
@websocket_api.websocket_command({vol.Required("type"): "yadash/rooms"})
@callback
def ws_rooms(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Subscription for the room tiles (any user): the current values of the rooms now, changed rooms later."""
    try:
        mgr = _mgr(hass)
    except vol.Invalid:
        connection.send_error(msg["id"], "not_ready", "YADASH is not set up yet. Add it in Settings, Devices and services."); return
    if not _visible(mgr, connection):
        connection.send_error(msg["id"], "unauthorized", "This dashboard is for administrators."); return
    mid = msg["id"]
    connection.subscriptions[mid] = mgr.hub.subscribe(lambda rooms: connection.send_message(websocket_api.event_message(mid, {"rooms": rooms} if rooms is not None else {"ended": True})))
    connection.send_result(mid)


MAX_BATCH_OPS = 400   # a draft is a few dozen moves; every op costs a copy of the options
BATCH_OPS = ("popup/set", "list_place", "card/set", "room/set", "appliances/set", "room_cards/set", "home_cards/set", "room_place", "home_place", "home_sections/place",
             "part_place", "part_hide", "room_move", "room_hide", "room_always", "group_hide", "group_place", "resize", "room_own_place")   # the layout commands an edit-mode draft may hold


class _Capture:
    """The connection of one batch op: keeps its result or error instead of sending it."""
    def __init__(self, conn): self._conn, self.result, self.error = conn, None, None
    def __getattr__(self, k): return getattr(self._conn, k)
    def send_result(self, msg_id, result=None): self.result = result if result is not None else {}
    def send_error(self, msg_id, code, message=""): self.error = (code, message)


def _op_handler(t: str):
    return globals().get("ws_" + t.replace("/", "_"))


@websocket_api.websocket_command({vol.Required("type"): "yadash/edit/batch", vol.Required("ops"): vol.All([dict], vol.Length(max=MAX_BATCH_OPS)), vol.Required("base_revision"): str})
@websocket_api.async_response
async def ws_batch(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """An edit-mode draft saved at once (Done): the layout ops, in order, on one working copy of the options, then ONE write (one
    regeneration) and one Undo. Every op is the payload of its own command ({"type": "yadash/edit/room_move", ...} or "room_move");
    the whole batch is refused when one op is unknown or invalid, when base_revision is not the stored revision ("stale"), or when an op
    fails while it is applied (nothing is written then)."""
    mgr = _mgr(hass)
    if msg["base_revision"] != _rev(mgr):
        connection.send_error(msg["id"], "stale", "Someone changed the dashboard on another device. Nothing was saved. Reload the page."); return
    ops = []
    for i, op in enumerate(msg["ops"]):   # every op checked before anything runs
        t = str(op.get("type", "")).removeprefix("yadash/edit/")
        h = _op_handler(t) if t in BATCH_OPS else None
        if h is None: connection.send_error(msg["id"], "invalid_op", "Could not save this change. Reload the page and try again."); return
        full = {**op, "type": "yadash/edit/" + t, "id": msg["id"]}
        if _admin_needed(t, full) and not _is_admin(connection): connection.send_error(msg["id"], "unauthorized", "Only administrators can do this. Nothing was saved."); return
        schema = getattr(h, "_ws_schema", None)
        if schema is not None:
            try: full = schema(full)
            except vol.Invalid as e: _LOGGER.warning("YADASH batch: op %s (%s) is invalid: %s", i, t, e); connection.send_error(msg["id"], "invalid_op", "Could not save this change. Reload the page and try again."); return
        while hasattr(h, "__wrapped__"): h = h.__wrapped__   # the command itself (not the scheduling wrapper of async_response)
        ops.append((t, h, full))
    start = copy.deepcopy(dict(_raw(mgr))); mgr._batch = {"opts": copy.deepcopy(start)}; results = []
    try:
        for i, (t, h, full) in enumerate(ops):
            cap = _Capture(connection)
            try:
                r = h(hass, cap, full)
                if asyncio.iscoroutine(r): await r
            except vol.Invalid as e: cap.error = ("invalid_op", str(e))   # what the command alone would answer as an error
            if cap.error:
                connection.send_error(msg["id"], cap.error[0], f"{str(cap.error[1]).rstrip('.')}. Nothing was saved."); return
            res = dict(cap.result or {}); res.pop("undo", None); results.append({"type": t, "ok": True, **res})
        final = mgr._batch["opts"]
    finally:
        mgr._batch = None
    changed = final != start
    if changed: _put(hass, mgr, final)
    connection.send_result(msg["id"], {"ok": True, "results": results, "changed": changed, **({"undo": start} if changed else {})})   # changed false: no regeneration follows, so the editor waits for none (and there is nothing to undo)


@websocket_api.websocket_command({
    vol.Required("type"): "yadash/edit/remote/set",
    vol.Required("url_path"): str,
    vol.Required("remote_id"): str,
    vol.Required("before"): dict,
    vol.Required("card"): dict,
})
@websocket_api.async_response
async def ws_remote_set(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    from homeassistant.components.lovelace.const import LOVELACE_DATA
    from .engine.remote_keep import MARK, REMOTE_ID, remote_cards

    mgr = _mgr(hass)
    async with mgr.lock:
        if mgr.url != msg["url_path"]:
            connection.send_error(msg["id"], "not_found", "This remote is on a different dashboard.")
            return
        data = hass.data.get(LOVELACE_DATA)
        dashboard = data.dashboards.get(mgr.url) if data else None
        if not dashboard:
            connection.send_error(msg["id"], "not_found", "Dashboard is unavailable.")
            return
        config = copy.deepcopy(await dashboard.async_load(False))
        hits = [card for card, _ in remote_cards(config) if card.get(REMOTE_ID) == msg["remote_id"]]
        if len(hits) != 1 or hits[0] != msg["before"]:
            connection.send_error(msg["id"], "stale", "The remote changed. Reopen the remote and try again.")
            return
        card = hits[0]
        updated = {**msg["card"], **{k: card[k] for k in ("type", "entity", REMOTE_ID, MARK) if k in card}}
        card.clear()
        card.update(updated)
        await dashboard.async_save(config)
    connection.send_result(msg["id"], {"card": updated})


def async_register(hass: HomeAssistant) -> None:
    from . import _WATCH, _registry_filter
    @callback
    def _drop(_e=None) -> None:   # areas, devices, entities or floors changed: the next edit call starts a new snapshot (and still gets the old one)
        for k, c in list(_SNAP_CACHE.items()): _SNAP_CACHE[k] = (0.0, c[1], c[2])
    for ev in _WATCH:
        hass.bus.async_listen(ev, _drop, event_filter=_registry_filter(hass, ev))
    for h in (ws_remote_set, ws_opening_hide, ws_batch, ws_alert_ignore, ws_room_hide, ws_room_always, ws_power_total, ws_top_power, ws_top_power_get, ws_ev_group, ws_group_hide, ws_groups_get, ws_hidden_get, ws_device_hide, ws_player_show, ws_part_name, ws_rooms, ws_info, ws_room_get, ws_room_set, ws_card_get, ws_card_set, ws_room_cards_set, ws_room_own_place, ws_home_cards_set, ws_room_place, ws_room_move, ws_group_place, ws_list_place, ws_options_get, ws_part_place, ws_part_hide, ws_home_place, ws_home_sections_get, ws_home_sections_place, ws_top_tiles_set, ws_home_section_show, ws_resize, ws_form_get, ws_form_set, ws_player_get, ws_player_set, ws_players_detect, ws_talk_get, ws_talk_set, ws_appliances_get, ws_appliances_set,
              ws_carousel_get, ws_carousel_set, ws_home_section_get, ws_home_section_set, ws_settings_get, ws_settings_set, ws_custom_popups_get, ws_custom_popups_set, ws_reset_all, ws_restore, ws_presets_get, ws_presets_set, ws_color_presets_set, ws_popup_get, ws_popup_set,
              ws_doors_group_get, ws_doors_group_set, ws_doors_group_create, ws_revert):
        websocket_api.async_register_command(hass, h if h is ws_rooms else _replying(h))
    websocket_api.async_register_command(hass, ws_ev_control)
