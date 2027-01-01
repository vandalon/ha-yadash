"""YADASH: generates a complete, configurable dashboard from the area, device, entity and floor registries.

Every area gets a room tile + pop-up, music players / TV / Apple TV share a carousel, and the Home column has
people, status, power, alerts, climate and more. All of it is set in Settings > Devices & services > YADASH >
Configure. The dashboard is MANAGED: it is regenerated on every options change, on area / device / entity / floor
registry changes (debounced) and by the service yadash.regenerate; edits made in the dashboard UI are
overwritten. Use the edit mode (and its Settings) for your own overrides.
"""
from __future__ import annotations

import copy
import hashlib
import importlib
import sys
import asyncio
import json
import logging
import time
from functools import partial
from pathlib import Path
from typing import Any

from homeassistant.components import frontend
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import CoreState, Event, HomeAssistant, ServiceCall, SupportsResponse, callback
from homeassistant.helpers.storage import Store
from homeassistant.helpers.start import async_at_started
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import floor_registry as fr
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.debounce import Debouncer
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.template import Template

from .bundle import async_load_cards
from . import native
from .const import DOMAIN, EXTRA_CARDS, HACS_CARDS, missing_own_cards, HUE_ICONS_URL, SIGNAL_GENERATED
from .engine.generator import PRICE_ACTIONS, generate
from .engine.timing import Laps
from .engine.remote_keep import merge_remote_cards
from .engine.options import general_options, migrate_home_popups, migrate_options, resolve
from .engine.energy_today import ENTITY as ENERGY_TODAY

_LOGGER = logging.getLogger(__name__)
PLATFORMS = [Platform.SENSOR]
CARDS_KEY = f"{DOMAIN}_cards"
EVENT_UNCHANGED = "yadash_dashboard_unchanged"   # a regeneration that left the dashboard the same (yadash-edit.js waits for it)


def dashboard_id(entry: ConfigEntry) -> str:
    """The managed dashboard's id (its storage: lovelace.<id>). An entry moved from Home Dashboard keeps that one's."""
    return entry.data.get("dashboard_id") or f"{DOMAIN}_{entry.entry_id}"
EDIT_KEY = f"{DOMAIN}_edit"
SWITCH_JS = "yadash-switch.js"
SWITCH_APP_JS = "yadash-switch-app.js"
SWITCH_PANEL = "panel.json"


MA_APPLE_KEY = f"{DOMAIN}_ma_apple"


async def async_ma_apple(hass: HomeAssistant, force: bool = False) -> bool | None:
    """Read providers through the YADASH-owned Music Assistant account, cached for ten minutes."""
    import time
    c = hass.data.setdefault(MA_APPLE_KEY, {})
    if not force and c.get("t") and time.time() - c["t"] < 600: return c.get("v")
    c["t"] = time.time()
    from .cards.sonos_cards.ma_api import ma_call, own_ma_connection
    if own_ma_connection(hass) is None:
        c.update(t=None, v=None, sonos=None)
        return None   # not ready yet: ask again next time
    try:
        prov = await ma_call(hass, "providers")
        if isinstance(prov, list): c["sonos"] = any(str(p.get("domain", "")).startswith("sonos") for p in prov)
        if isinstance(prov, list): c["v"] = any(str(p.get("domain", "")).startswith("apple_music") and p.get("type") == "music" and p.get("available", True) for p in prov)
    except Exception:  # noqa: BLE001 - unknown stays None
        _LOGGER.debug("Music Assistant providers could not be read", exc_info=True)
        c["t"] = time.time() - 540   # Music Assistant may still be starting: ask again in a minute
    return c.get("v")


def snapshot_parts(hass: HomeAssistant) -> dict[str, Any]:
    """What a snapshot is made of, as references only (cheap): this runs on the event loop. Registry entries and states are immutable,
    so snapshot_from_parts can read them in an executor job."""
    ents = er.async_get(hass); devs = dr.async_get(hass); areas = ar.async_get(hass); floors = fr.async_get(hass)
    apple = hass.data.get(MA_APPLE_KEY) or {}
    return {
        "states": hass.states.async_all(), "entities": list(ents.entities.values()), "devices": [*devs.devices, *devs.child_devices],   # child devices (a Shelly channel, HA 2026.x+) are listed apart
        "areas": list(areas.async_list_areas()), "floors": list(floors.async_list_floors()),
        "ma_entries": [x.entry_id for x in hass.config_entries.async_entries("music_assistant")],   # one entry: the favourites need no mass_entry set by hand
        "ev_entries": {x.entry_id: {"title": x.title, **{k: v for k, v in {**x.data, **x.options}.items() if k in ("charger_entity", "ev_soc_sensor")},   # which car / charger a charging integration drives (these keys only)
                                    "ev_chargers": [{k: c.get(k) for k in ("id", "name", "vehicle_soc_entity", "ev_start_stop_entity")} for c in {**x.data, **x.options}.get("ev_chargers") or []]}
                       for d in ("ev_smart_charging", "solar_energy_management") for x in hass.config_entries.async_entries(d)},
        "price_entries": {d: [x.entry_id for x in hass.config_entries.async_entries(d)] for d in PRICE_ACTIONS if hass.config_entries.async_entries(d)},   # integrations with a market price action (tomorrow's gas price)
        "ma_apple": apple.get("v"),   # Apple Music in Music Assistant: True / False, None = unknown (see async_ma_apple)
        "ma_has_sonos": apple.get("sonos"),   # Music Assistant has the Sonos provider: True / False, None = unknown
        "locale": {"currency": hass.config.currency, "temperature_unit": hass.config.units.temperature_unit, "language": hass.config.language},   # units and currency of this HA
        "cards": [t for t, d in EXTRA_CARDS.items() if d in hass.config.components or hass.config_entries.async_entries(d) or (hass.data.get(CARDS_KEY) or {}).get(d) == "bundle"],   # own cards that are provided (auto-detected devices only use these)
    }


def _device(d: Any, by_id: dict[str, Any]) -> dict[str, Any]:
    """One device as a plain dict. A child device has an area (else its parent's) and a name; asking it for more makes Home Assistant warn."""
    parent = getattr(d, "parent_device_id", None)
    if parent:
        return {"id": d.id, "area_id": d.area_id or getattr(by_id.get(parent), "area_id", None), "macs": [], "name": d.name_by_user or d.name, "via_device_id": parent}
    return {"id": d.id, "area_id": d.area_id, "macs": [c[1].lower().replace(":", "") for c in d.connections if c[0] == "mac"], "name": d.name_by_user or d.name,
            "via_device_id": getattr(d, "via_device_id", None), "manufacturer": d.manufacturer, "model": d.model, "entry_type": getattr(getattr(d, "entry_type", None), "value", None)}


def snapshot_from_parts(p: dict[str, Any]) -> dict[str, Any]:
    """Registries + states as plain dicts (the engine input). Touches nothing of Home Assistant that needs the event loop."""
    by_id = {d.id: d for d in p["devices"]}
    used = {e.device_id for e in p["entities"] if e.device_id}
    pending = list(used)
    while pending:
        device = by_id.get(pending.pop())
        parent = getattr(device, "parent_device_id", None) or getattr(device, "via_device_id", None)
        if parent and parent in by_id and parent not in used:
            used.add(parent)
            pending.append(parent)
    return {
        "states": {s.entity_id: {"state": s.state, "attributes": dict(s.attributes)} for s in p["states"]},
        "entities": [{"entity_id": e.entity_id, "area_id": e.area_id, "device_id": e.device_id, "hidden_by": e.hidden_by, "disabled_by": e.disabled_by,
                      "entity_category": e.entity_category, "platform": e.platform, "unique_id": e.unique_id,
                      "translation_key": getattr(e, "translation_key", None), "original_name": getattr(e, "original_name", None), "name": getattr(e, "name", None)} for e in p["entities"]],   # English in any HA language (appliance detection)
        "devices": [_device(d, by_id) for d in (by_id.get(i) for i in used) if d],
        "areas": [{"area_id": a.id, "name": a.name, "icon": a.icon, "floor_id": a.floor_id, "temperature_entity_id": getattr(a, "temperature_entity_id", None),
                   "humidity_entity_id": getattr(a, "humidity_entity_id", None)} for a in p["areas"]],
        "floors": [{"floor_id": f.floor_id, "name": f.name, "icon": f.icon, "level": f.level} for f in p["floors"]],
        "ma_entries": p["ma_entries"], "ev_entries": p.get("ev_entries") or {}, "price_entries": p.get("price_entries") or {}, "ma_apple": p["ma_apple"], "ma_has_sonos": p["ma_has_sonos"], "locale": p["locale"], "cards": p["cards"],
    }


def _publish(snap: dict[str, Any]) -> dict[str, Any]:
    cf = sys.modules.get(__name__ + ".config_flow")   # the chip pickers of the forms list the entities of the latest snapshot
    if cf is not None: cf.CTX["snap"] = snap
    return snap


def build_snapshot(hass: HomeAssistant) -> dict[str, Any]:
    """The snapshot, built here and now. On the event loop this costs O(states): use async_build_snapshot there."""
    return _publish(snapshot_from_parts(snapshot_parts(hass)))


async def async_admins(hass: HomeAssistant) -> list[str]:
    """The ids of the active administrators (people, not system users): the domain tabs show for these only."""
    auth = getattr(hass, "auth", None)   # none in the tests' fake hass: then the tabs show for everyone
    return sorted(u.id for u in await auth.async_get_users() if u.is_admin and u.is_active and not u.system_generated) if auth else []


async def async_build_snapshot(hass: HomeAssistant) -> dict[str, Any]:
    """The snapshot with the copying done in an executor job (only the references are taken on the event loop)."""
    snap = await hass.async_add_executor_job(snapshot_from_parts, snapshot_parts(hass))
    snap["admins"] = await async_admins(hass)
    return _publish(snap)


_KEY_ATTRS = ("friendly_name", "device_class", "unit_of_measurement", "state_class", "supported_features", "supported_color_modes", "icon", "entity_id", "restored", "user_id", "device_trackers")


def inputs_key(snap: dict[str, Any], *rest: Any) -> str:
    """A hash of what a build is made of, without the state values: which entities have a state, which attributes they have and the ones
    that say what they are. Only for the builds after registry events: the same hash needs no new dashboard."""
    st = {e: [sorted(s["attributes"]), [s["attributes"].get(k) for k in _KEY_ATTRS], s["state"] == "unavailable"] for e, s in snap["states"].items()}
    data = {**{k: v for k, v in snap.items() if not k.startswith("_")}, "states": st, "devices": sorted(snap["devices"], key=lambda d: d["id"])}   # "_..." keys are memos of a build or an edit call (filled or not): never part of the key
    try:   # orjson: about 4 times faster than json (the key is only compared within this run, so its exact text does not matter)
        from homeassistant.helpers.json import json_bytes_sorted
        return hashlib.sha1(json_bytes_sorted([data, rest])).hexdigest()
    except Exception:  # noqa: BLE001 - no orjson helper (tests) or a value orjson refuses
        return hashlib.sha1(json.dumps([data, rest], sort_keys=True, default=str).encode()).hexdigest()


def compiled_templates(hass: HomeAssistant, res: dict[str, Any]) -> list[Any]:
    """The room and alert templates of a result, compiled here (in an executor job). Without this Home Assistant compiles each one on the
    event loop at its first render: most of the cost of a start. The manager keeps them, so the code stays in the cache of Home Assistant."""
    out: list[Any] = []
    for spec in (*(res.get("room_sensors") or {}).values(), *(res.get("alerts") or {}).values()):
        for v in (spec or {}).values():
            if not isinstance(v, str): continue
            t = Template(v, hass)
            try: t.ensure_valid()
            except Exception: continue  # noqa: BLE001 - the same error shows at the render
            out.append(t)
    return out


async def energy_prefs(hass: HomeAssistant) -> dict | None:
    """Read Energy preferences with the compatibility view used by energy/get_prefs."""
    try:
        # importlib: energy must not be in after_dependencies, that would delay the whole setup at boot
        energy = importlib.import_module("homeassistant.components.energy.data")
        prefs = (await energy.async_get_manager(hass)).data
    except Exception:  # noqa: BLE001 - energy not set up
        return None
    if prefs is None or "sources" not in prefs:
        return prefs
    # Core 2027.1 stores normalized sources. Use the same per-source conversion as its WebSocket response.
    return {**prefs, "energy_sources": [
        legacy for source in prefs["sources"]
        if (legacy := energy.source_to_legacy(source)) is not None
    ]}


async def frontend_urls(hass: HomeAssistant) -> list[str]:
    """Dashboard resources + frontend extra modules (where HACS / integrations register cards)."""
    urls: list[str] = []
    try:
        from homeassistant.components.lovelace.const import LOVELACE_DATA
        res = getattr(hass.data.get(LOVELACE_DATA), "resources", None)
        if res is not None:
            if hasattr(res, "async_get_info"): await res.async_get_info()   # loads the storage collection
            urls += [str(r.get("url", "")) for r in res.async_items()]
    except Exception:  # noqa: BLE001
        _LOGGER.debug("YADASH: could not read dashboard resources", exc_info=True)
    for key in ("frontend_extra_module_url", "frontend_extra_js_url_es5"):
        urls += [str(u) for u in getattr(hass.data.get(key), "urls", []) or []]
    return [u.lower() for u in urls]


def used_custom_cards(config: Any) -> set[str]:
    found: set[str] = set()
    def walk(x):
        if isinstance(x, dict):
            t = x.get("type")
            if isinstance(t, str) and t.startswith("custom:"): found.add(t[7:])
            for v in x.values(): walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    walk(config)
    return found


async def missing_cards(hass: HomeAssistant, profile: dict | None = None, config: Any = None) -> list[str]:
    """Names of the community cards the dashboard uses that are not installed."""
    if config is None and profile is not None:
        config = (await hass.async_add_executor_job(generate, await async_build_snapshot(hass), profile))["config"]
    used = used_custom_cards(config or {}); urls = await frontend_urls(hass)
    out = []
    for prefix, (name, words) in HACS_CARDS.items():
        if any(t.startswith(prefix) for t in used) and not any(w in u for u in urls for w in words):
            out.append(name)
    return out


def _differs(a: Any, b: Any) -> bool:
    try:   # orjson, as Home Assistant stores and sends the dashboard: about 4 times faster than json on a big dashboard
        from homeassistant.helpers.json import json_bytes_sorted
        return json_bytes_sorted(a) != json_bytes_sorted(b)
    except Exception:  # noqa: BLE001 - no orjson helper (tests) or a value orjson refuses: the json module decides
        return json.dumps(a, sort_keys=True) != json.dumps(b, sort_keys=True)


class Manager:
    """Owns the generated dashboard of one config entry."""

    unloaded = False

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass; self.entry = entry
        self.result: dict[str, Any] = {}
        self.gen_opts: dict[str, Any] | None = None
        self.url: str | None = None
        self.lock = asyncio.Lock()
        self.sensor_ids: set[str] = set()
        from .rooms_hub import RoomHub
        self.hub = RoomHub(hass, self)   # room tile data for the browsers (ws yadash/rooms), nothing while no dashboard is open
        self._panel: dict[str, Any] | None = None
        self.native_failed = False   # the real dashboard could not be made: the own panel for the rest of this run
        self._debounce = Debouncer(hass, _LOGGER, cooldown=15, immediate=False, function=self._async_changed)
        self.inputs: str | None = None   # inputs_key of the dashboard as written
        self.force = False   # the next debounced build runs also with the same inputs
        self.templates: list[Any] = []   # compiled_templates of the result
        self.platforms = False   # the sensor platform is set up (after a start: only once the first dashboard is made)

    @property
    def options(self) -> dict[str, Any]:
        return self.entry.options or {}

    def _profile(self, snap, energy):
        return resolve(snap, self.options, energy)

    async def async_generate(self, T: Laps | None = None, if_changed: bool = False) -> dict[str, Any] | None:
        T = T or Laps("build", False)   # debug timing (engine/timing.py)
        self.gen_opts = copy.deepcopy(dict(self.options))   # what this generation is made of (setup checks it: an edit saved during a reload)
        parts = snapshot_parts(self.hass); T("snapshot refs (loop)")
        snap = await self.hass.async_add_executor_job(snapshot_from_parts, parts); snap["admins"] = await async_admins(self.hass)
        snap = _publish(snap); T("snapshot copy (executor)")
        T.note("states %d, entities %d, devices %d, areas %d" % (len(snap.get("states") or ()), len(snap.get("entities") or ()), len(snap.get("devices") or ()), len(snap.get("areas") or ())))
        energy = await energy_prefs(self.hass); T("energy prefs")
        try:
            from .ws import cache_snapshot
            cache_snapshot(self.hass, snap)   # the edit calls start with this one (no build on their first call)
        except ImportError: pass
        T("cache snapshot")
        hue = any(w in u for u in await frontend_urls(self.hass) for w in HUE_ICONS_URL); T("frontend urls")
        trail = "ble_map" in self.hass.config.components or bool(self.hass.config_entries.async_entries("ble_map"))   # else: core map card
        ts: list[float] = []
        Template("{{ 0 }}", self.hass).ensure_valid()   # the template environment exists before the executor job compiles
        def run():   # resolving the options (discovery over every entity), the generator and the templates: all off the event loop
            ts.append(time.perf_counter())
            key = inputs_key(snap, self.gen_opts, energy, hue, trail)
            if if_changed and key == self.inputs: return None
            P = self._profile(snap, energy); ts.append(time.perf_counter())
            P["general"]["hue_icons"] = hue; P["general"]["trail_map"] = trail
            out = generate(snap, P); out["profile"] = P; out["inputs"] = key
            ts.append(time.perf_counter())
            out["templates"] = compiled_templates(self.hass, out)
            ts.append(time.perf_counter())
            return out
        t0 = time.perf_counter()
        res = await self.hass.async_add_executor_job(run)
        T("resolve+build (executor)")
        if T.on and len(ts) == 4:
            T.note("executor: wait %.0f, resolve %.0f, build %.0f, templates %.0f, back %.0f" % ((ts[0] - t0) * 1000, (ts[1] - ts[0]) * 1000, (ts[2] - ts[1]) * 1000, (ts[3] - ts[2]) * 1000, (time.perf_counter() - ts[3]) * 1000))
        return res

    async def async_register_saved(self) -> None:
        """Before the start: put the saved dashboard in the sidebar at once. Nothing is generated (the states are incomplete); no saved dashboard (first install): nothing."""
        from homeassistant.components.lovelace.dashboard import LovelaceStorage
        col = native.collection(self.hass)
        own = col and native.item(col, dashboard_id(self.entry))
        if own:   # Home Assistant already shows it; changed settings follow with the generation
            self.url = own["url_path"]
            return
        try:
            await LovelaceStorage(self.hass, {"id": dashboard_id(self.entry), "url_path": None}).async_load(False)
        except Exception:  # noqa: BLE001 - nothing saved yet
            return
        async with self.lock:
            if not self.unloaded: await self._async_register(general_options(self.options))

    async def _async_changed(self) -> None:
        """The debounced build (registry events): nothing is built when what a build reads is as it was."""
        force, self.force = self.force, False
        await self.async_regenerate(if_changed=not force)

    async def async_regenerate(self, *_: Any, if_changed: bool = False) -> None:
        T = Laps("build")   # debug timing: one log line per build when custom_components.yadash is at debug
        async with self.lock:
            T("lock wait")
            if self.unloaded or self.hass.is_stopping: return   # a late timer or call while Home Assistant stops: no work
            try:
                res = await self.async_generate(T, if_changed)
            except Exception as e:  # noqa: BLE001 - the dashboard as it was stays (nothing written)
                _LOGGER.exception("YADASH: generating the dashboard failed")
                self.last = {"ok": False, "reason": (str(e) or type(e).__name__)[:300]}
                return
            if res is None or self.unloaded or self.hass.is_stopping: return   # the same inputs as the written dashboard, or Home Assistant stops
            templates = res.pop("templates"); key = res.pop("inputs")
            helpers_changed = self.platforms and _helpers(self.result) != _helpers(res)
            try:
                await self._async_write(res, T)
            except Exception as e:  # noqa: BLE001 - report the failure to the service caller and in Repairs
                self.last = {"ok": False, "reason": (str(e) or type(e).__name__)[:300]}
                self.inputs = None   # retry on the next change, even if the inputs match the last build
                _LOGGER.exception("YADASH: saving the dashboard failed")
                ir.async_create_issue(self.hass, DOMAIN, "dashboard_not_saved", is_fixable=False, severity=ir.IssueSeverity.ERROR, translation_key="dashboard_not_saved")
                return
            if self.unloaded: return
            self.result = res; self.templates = templates; self.inputs = key
            self.last = {"ok": True, "rooms": len(res.get("room_sensors") or {})}
            ir.async_delete_issue(self.hass, DOMAIN, "dashboard_not_saved")
            async_dispatcher_send(self.hass, SIGNAL_GENERATED.format(self.entry.entry_id)); T("dispatch")
            self._check_cards(); T("check cards")
            from .cards_install import REPOS
            miss = [n for n in await missing_cards(self.hass, config=res["config"]) if REPOS.get(n, ("", True))[1]]   # optional ones: wizard summary only
            T("missing cards"); T.log()
            if self.unloaded: return
            if miss:
                ir.async_create_issue(self.hass, DOMAIN, "missing_hacs_cards", is_fixable=True, severity=ir.IssueSeverity.WARNING,
                                      translation_key="missing_hacs_cards", translation_placeholders={"list": ", ".join(miss)}, data={"cards": miss})
            else:
                ir.async_delete_issue(self.hass, DOMAIN, "missing_hacs_cards")
        # Registry changes and manual regeneration can also add or remove a helper.
        # The options listener handles its own reload after its last regeneration.
        if helpers_changed and not self.unloaded and not getattr(self, "regen_loop", False) and self.hass.data.get(DOMAIN, {}).get(self.entry.entry_id) is self:
            await _reload(self.hass, self.entry)

    def _register(self, G: dict[str, Any]) -> Any:
        """The dashboard entry and the sidebar panel, from the general options only (the generation and the early set-up share it: same settings, no second registration). The Lovelace storage of the dashboard, or None when Lovelace is not loaded."""
        from homeassistant.components.lovelace.const import LOVELACE_DATA
        from homeassistant.components.lovelace.dashboard import LovelaceStorage
        data = self.hass.data.get(LOVELACE_DATA)
        if data is None:
            _LOGGER.warning("YADASH: Lovelace is not loaded, dashboard not written"); return None
        want = G["url_path"] or "home-dashboard"
        dash_id = dashboard_id(self.entry)
        url = self.url
        if url is None or url != want:
            url = want
            n = 2
            def taken(u):
                d = data.dashboards.get(u)
                if d is not None: return not (getattr(d, "config", None) and d.config.get("id") == dash_id)
                return u in self.hass.data.get("frontend_panels", {})   # a panel of another integration
            while taken(url):
                url = f"{want}-{n}"; n += 1
            if url != want: _LOGGER.warning("YADASH: %s is taken, using %s", want, url)
        conf = {"id": dash_id, "url_path": url, "title": G["title"], "icon": G["icon"], "show_in_sidebar": G["show_in_sidebar"], "require_admin": G["require_admin"], "mode": "storage"}
        existing = data.dashboards.get(url)
        if self.url and self.url != url:   # url changed: take the old panel away
            frontend.async_remove_panel(self.hass, self.url, warn_if_unknown=False)
            old = data.dashboards.pop(self.url, None)
            if old and existing is None: existing = old
        if existing is None:
            existing = LovelaceStorage(self.hass, conf)
        else:
            existing.config = {**conf}
        data.dashboards[url] = existing
        kw: dict[str, Any] = {"frontend_url_path": url, "require_admin": G["require_admin"], "config": {"mode": "storage"}, "update": url in self.hass.data.get("frontend_panels", {})}
        if G["show_in_sidebar"]: kw.update(sidebar_title=G["title"], sidebar_icon=G["icon"])
        if kw != self._panel or not kw["update"]:   # the panel only when it changed (each register fires panels_updated)
            frontend.async_register_built_in_panel(self.hass, "lovelace", **kw)
            self._panel = {**kw, "update": True}
        self.url = url
        return existing

    def _free_url(self, want: str, data: Any, own: dict | None) -> str:
        """`want`, or `want`-2, -3 ... when another dashboard or panel holds it."""
        def taken(u):
            if u == self.url or (own and own["url_path"] == u): return False
            d = data.dashboards.get(u)
            if d is not None: return not (getattr(d, "config", None) and d.config.get("id") == dashboard_id(self.entry))
            return u in self.hass.data.get("frontend_panels", {})
        url, n = want, 2
        while taken(url):
            url = f"{want}-{n}"; n += 1
        if url != want: _LOGGER.warning("YADASH: %s is taken, using %s", want, url)
        return url

    def _drop_panel(self, url: str, data: Any) -> None:
        frontend.async_remove_panel(self.hass, url, warn_if_unknown=False)
        data.dashboards.pop(url, None)
        self._panel = None

    async def _finish_dashboard_move(self, col, url: str) -> bool:
        previous = self.entry.data.get("retired_dashboard")
        if not previous:
            return True
        try:
            await native.async_move_default(self.hass, previous["url"], url)
            if previous["id"] != dashboard_id(self.entry) and native.item(col, previous["id"]):
                await col.async_delete_item(previous["id"])
        except Exception:
            _LOGGER.warning("YADASH: could not finish removing /%s after moving to /%s", previous["url"], url, exc_info=True)
            return False
        entry_data = dict(self.entry.data)
        entry_data.pop("retired_dashboard", None)
        self.hass.config_entries.async_update_entry(self.entry, data=entry_data)
        return True

    async def _async_register(self, G: dict[str, Any]) -> Any:
        """The dashboard as a real Home Assistant dashboard, made or moved over when needed. Its Lovelace storage, or None."""
        from homeassistant.components.lovelace.const import LOVELACE_DATA
        data = self.hass.data.get(LOVELACE_DATA)
        col = native.collection(self.hass)
        if data is None or col is None or self.native_failed: return self._register(G)
        old_id = dashboard_id(self.entry)
        own = native.item(col, old_id)
        ready = not own or await self._finish_dashboard_move(col, own["url_path"])
        url = self._free_url(G["url_path"] or "home-dashboard", data, own) if ready else own["url_path"]
        if own and own["url_path"] == url:
            await native.async_update(col, own, G)
        else:
            new = None
            try:
                old = await native.content_store(self.hass, old_id).async_load()
                if old and not own:   # moving over from the own panel: a copy first (the old file itself is not touched either)
                    await Store(self.hass, 1, f"{DOMAIN}.backup_{old_id}").async_save(old)
                if not own:   # the own panel holds the address
                    for u in {self.url, url}:
                        if u and u in data.dashboards: self._drop_panel(u, data)
                new = await native.async_create(col, url, G)
                if old and old.get("config"): await data.dashboards[url].async_save(old["config"])
                if own:
                    keep = {"retired_dashboard": {"id": old_id, "url": own["url_path"]}}
                else:
                    keep = {"legacy_dashboard_id": old_id} if old else {}
                self.hass.config_entries.async_update_entry(self.entry, data={**self.entry.data, **keep, "dashboard_id": new["id"]})
            except Exception:  # noqa: BLE001 - the dashboard as it was keeps working
                _LOGGER.exception("YADASH: could not make /%s a Home Assistant dashboard, it stays as it was", url)
                if new: await col.async_delete_item(new["id"])
                if own:
                    self.url = own["url_path"]
                    return data.dashboards.get(self.url)
                self.native_failed = True
                self.url = None
                return self._register(G)
            self.url = url
            if own:
                await self._finish_dashboard_move(col, url)
        self.url = url
        await native.async_resource(self.hass, getattr(data, "resources", None), True)
        return data.dashboards.get(url)

    async def _async_write(self, res: dict[str, Any], T: Laps | None = None) -> None:
        from homeassistant.components.lovelace.const import ConfigNotFound

        if getattr(getattr(self.hass, "config", None), "recovery_mode", False):
            raise HomeAssistantError("Cannot write the dashboard in recovery mode")
        T = T or Laps("write", False)
        existing = await self._async_register(res["profile"]["general"]); T("register")
        if self.unloaded: return
        if existing is None: raise HomeAssistantError("Dashboard storage is unavailable")
        url = self.url
        try:
            cur = await existing.async_load(False)
        except ConfigNotFound:   # first build only. Other read errors must abort the write.
            cur = None
        T("load saved")
        merge_remote_cards(cur, res["config"]); T("merge remote (loop)")   # the settings the remote cards saved stay (see engine/remote_keep.py)
        changed = await self.hass.async_add_executor_job(_differs, cur, res["config"]); T("compare (executor)")
        if self.unloaded: return
        if changed:   # saved (lovelace_updated) only when it changed
            await existing.async_save(res["config"]); T("save")
            _LOGGER.info("YADASH: saved /%s", url)
        else:   # no lovelace_updated follows: the editor waits for this one instead of its 12 s timeout (a setting that leaves the dashboard the same)
            self.hass.bus.async_fire(EVENT_UNCHANGED, {"url_path": url})
        if self.unloaded: return
        if self.entry.data.get("make_default") and url:
            try: await native.async_set_default(self.hass, url)
            except Exception:
                _LOGGER.warning("YADASH could not set /%s as the default dashboard", url, exc_info=True)
            else:
                self.hass.config_entries.async_update_entry(
                    self.entry, data={k: v for k, v in self.entry.data.items() if k != "make_default"}
                )
        if T.on:
            t = time.perf_counter(); n = len(json.dumps(res["config"])); T.t += time.perf_counter() - t   # the size check is not counted
            T.note("json %d kB, %s" % (n // 1024, "saved" if changed else "unchanged, not saved"))

    def _check_cards(self) -> None:
        """Own cards that the dashboard uses but nothing provides (not bundled and no standalone integration)."""
        cards = self.hass.data.get(CARDS_KEY, {})
        used = used_custom_cards(self.result.get("config") or {})
        missing = sorted(set(missing_own_cards(cards, used)) |
                         {d for t, d in EXTRA_CARDS.items() if t in used and d not in self.hass.config.components and not self.hass.config_entries.async_entries(d) and cards.get(d) != "bundle"})
        if missing:
            ir.async_create_issue(self.hass, DOMAIN, "missing_cards", is_fixable=False, severity=ir.IssueSeverity.WARNING,
                                  translation_key="missing_cards", translation_placeholders={"list": ", ".join(missing)})
        else:
            ir.async_delete_issue(self.hass, DOMAIN, "missing_cards")

    @callback
    def async_schedule(self, _event: Event | None = None) -> None:
        if self.unloaded: return
        if _event is None: self.force = True   # called by YADASH itself: build also when the inputs look the same
        self.hass.async_create_task(self._debounce.async_call())   # always: a burst of changes is debounced into one write

    async def async_unload(self, keep_panel: bool = False) -> None:
        self.unloaded = True
        self._debounce.async_cancel()
        async with self.lock:   # a save already in progress finishes before the panel or storage can be removed
            self.hub.shutdown()
            col = native.collection(self.hass) if self.url else None
            if self.url and not keep_panel and not (col and native.item(col, dashboard_id(self.entry))):
                from homeassistant.components.lovelace.const import LOVELACE_DATA
                frontend.async_remove_panel(self.hass, self.url, warn_if_unknown=False)
                data = self.hass.data.get(LOVELACE_DATA)
                if data: data.dashboards.pop(self.url, None)


async def async_migrate_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """1 -> 2: per-user settings move into the `access` section (Who sees what).
    3 -> 4: the Home carousel's settings (main player, select helper, slide order) move into media.carousel.
    4 -> 5: room groups: stored groups (`floors`) stay; a room in none of them gets include: false (it was hidden; a
    room in no group now goes to Other). Versions 2 and 3 need nothing more (an include: false room is hidden)."""
    if entry.version > 5:
        return False
    if entry.version < 5:
        from .engine.options import migrate_groups
        hass.config_entries.async_update_entry(entry, options=migrate_groups(build_snapshot(hass), migrate_options(entry.options)), version=5)
        _LOGGER.info("YADASH: options migrated to version 5")
    return True


def _install_switch(path: str, panel: str) -> None:
    """A copy of the switch script under /local/: Home Assistant serves that from the start, this integration only later.
    /local/ files are cached by the browser for weeks, so the fixed address is a loader that asks for the copy afresh."""
    try:
        loader, app = Path(path), Path(path).with_name(SWITCH_APP_JS)
        loader.parent.mkdir(parents=True, exist_ok=True)
        for dst, data in ((app, (Path(__file__).parent / "frontend" / SWITCH_JS).read_bytes()),
                          (loader, f'import(`/local/{DOMAIN}/{SWITCH_APP_JS}?t=${{Date.now()}}`);\n'.encode()),
                          (loader.with_name(SWITCH_PANEL), json.dumps({"panel": panel}).encode())):   # only this dashboard gets the placeholder
            if not dst.is_file() or dst.read_bytes() != data:
                dst.write_bytes(data)
    except OSError:
        _LOGGER.warning("YADASH: could not write %s", path, exc_info=True)


async def _async_install_switch(hass: HomeAssistant, mgr: "Manager") -> None:
    panel = mgr.url or general_options(mgr.entry.options)["url_path"] or "home-dashboard"
    await hass.async_add_executor_job(_install_switch, hass.config.path("www", DOMAIN, SWITCH_JS), panel)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    hass.data.setdefault(DOMAIN, {})
    if CARDS_KEY not in hass.data:   # bundled cards: once per run (scripts cannot be unregistered)
        from .cards_install import check_bubble_version
        entry.async_on_unload(async_at_started(hass, check_bubble_version))
        g = general_options(entry.options)
        hass.data[CARDS_KEY] = await async_load_cards(hass, {"webos_pointer": {"side_channel": bool(g["side_channel"]), "side_port": int(g["side_port"])}})
    if EDIT_KEY not in hass.data:   # edit mode: own guard, set only when it worked (a failed setup can be retried by a reload)
        from .ws import async_register as ws_register, own_card_types
        ws_register(hass); await hass.async_add_executor_job(own_card_types)   # read the own card types once, off the event loop (edit/info sends them)
        from .frontend_serve import async_serve
        fdir = Path(__file__).parent / "frontend"
        await async_serve(hass, [(f"/{DOMAIN}/{n}", fdir / n) for n in ("yadash-edit.js", "yadash-fold.js", "yadash-room-tile.js", "yadash-vacuum-card.js", "yadash-ev-card.js", "yadash-light-slider.js", "yadash-vacuum-feature.js", "yadash-master.js", "yadash-graph.js", "yadash-behaviour.js", "yadash-switch.js", "yadash-icons.js", "yadash-chips.js")])
        beh = await hass.async_add_executor_job(lambda: sorted(fdir.glob("yadash-b-*.js")))   # Dashboard behaviour: imported by yadash-behaviour.js when switched on
        await async_serve(hass, [(f"/{DOMAIN}/{p.name}", p) for p in beh], {p.name for p in beh})
        hass.data[EDIT_KEY] = True
    try: _migrate_fold_switches(hass, entry)
    except Exception: _LOGGER.exception("YADASH: migrating the old hide switches failed (ignored)")
    opts = copy.deepcopy(dict(entry.options))
    migrate_home_popups(opts)
    if opts != entry.options:
        hass.config_entries.async_update_entry(entry, options=opts)
    old = hass.data[DOMAIN].get(entry.entry_id)   # a reload: its panel is still there, take it over
    mgr = Manager(hass, entry)
    if old:
        mgr.url = old.url
        mgr._own_edits = getattr(old, "_own_edits", None)
        mgr._log = getattr(old, "_log", [])
    hass.data[DOMAIN][entry.entry_id] = mgr
    if hass.data.get(CARDS_KEY, {}).get("sonos_cards") == "bundle":
        from .cards.sonos_cards import async_attach_connections, async_connections_updated
        async_attach_connections(hass, entry)
        entry.async_on_unload(entry.add_update_listener(async_connections_updated))
    hass.async_create_task(async_ma_apple(hass))
    running = hass.state is CoreState.running
    if running: await mgr.async_regenerate()
    else: await mgr.async_register_saved()   # the saved dashboard is in the sidebar now, its content is made after the start
    await _async_install_switch(hass, mgr)
    if running:
        await _async_platforms(hass, entry, mgr)
        _remove_stale_entities(hass, entry)   # needs the states of the sensors, which exist only after the start
    else: entry.async_on_unload(async_at_started(hass, _make_first(entry, mgr)))   # states of other integrations are incomplete now: the stored dashboard stays until Home Assistant has started
    entry.async_on_unload(_listen_registries(hass, mgr))
    entry.async_on_unload(entry.add_update_listener(_listen_dashboard_options(entry)))
    if running and dict(entry.options) != mgr.gen_opts:   # options saved while this setup ran (no listener yet): generate again
        hass.async_create_task(mgr.async_regenerate())

    if not hass.services.has_service(DOMAIN, "regenerate"):
        async def _regen(call: ServiceCall) -> dict:
            out = {}
            for m in hass.data.get(DOMAIN, {}).values():
                await m.async_regenerate(); out = getattr(m, "last", None) or {}
                if not out.get("ok", True): raise HomeAssistantError("YADASH: the dashboard could not be created: " + out.get("reason", "") + ". The dashboard stays as it was; the details are in the log.")
            return {**out, "message": "Dashboard created: %s rooms" % out.get("rooms", 0)} if out else {}
        hass.services.async_register(DOMAIN, "regenerate", _regen, supports_response=SupportsResponse.OPTIONAL)
    from .charge_now import async_setup as _charge_now
    await _charge_now(hass, DOMAIN)   # the Charge now button of a SEM car (once per run; it keeps watching stored charges after a restart)
    return True


async def _async_platforms(hass: HomeAssistant, entry: ConfigEntry, mgr: Manager) -> None:
    mgr.platforms = True   # from here on an unload must unload them
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)


def _make_first(entry: ConfigEntry, mgr: Manager):
    """The first generation after the start (setup skipped it). The helper sensors need a result, so their platform is set up after it
    (not a reload of the entry: that built everything a second time)."""
    async def _first(hass: HomeAssistant) -> None:
        def current() -> bool:
            return not mgr.unloaded and hass.data.get(DOMAIN, {}).get(entry.entry_id) is mgr and not hass.is_stopping
        if not current(): return   # unloaded or replaced meanwhile
        await mgr.async_regenerate()
        if not current(): return
        await _async_platforms(hass, entry, mgr)
        if current(): _remove_stale_entities(hass, entry)
    return _first


# What a registry event must change to need a new dashboard (an event of YADASH's own helper sensors, or a rename of an unrelated device field, does not).
_WATCH = {
    ar.EVENT_AREA_REGISTRY_UPDATED: {"name", "icon", "floor_id", "temperature_entity_id", "humidity_entity_id"},
    dr.EVENT_DEVICE_REGISTRY_UPDATED: {"area_id", "name", "name_by_user", "manufacturer", "model", "connections", "parent_device_id", "via_device_id"},
    er.EVENT_ENTITY_REGISTRY_UPDATED: {"area_id", "device_id", "hidden_by", "disabled_by", "entity_category", "entity_id", "platform", "name"},   # name: a renamed entity shows its new name at once
    fr.EVENT_FLOOR_REGISTRY_UPDATED: {"name", "icon", "level"},
}


def _own_entities(hass: HomeAssistant) -> set[str]:
    """The entity ids of YADASH's own sensors (alert sensors, today's energy cost)."""
    out = {ENERGY_TODAY}
    for mgr in (hass.data.get(DOMAIN) or {}).values():
        try: out.update(mgr.result.get("profile", {}).get("general", {}).get("alert_sensors") or [])
        except AttributeError: pass   # not a manager
    return out


def _registry_filter(hass: HomeAssistant, ev: str):
    watch = _WATCH[ev]
    @callback
    def _f(data: Any) -> bool:
        if hass.state is not CoreState.running: return False   # the start-up flood (the first generation runs after the start) and the stop
        action = data.get("action")
        if action in ("create", "remove"):
            if ev == er.EVENT_ENTITY_REGISTRY_UPDATED:
                ent = er.async_get(hass).async_get(data.get("entity_id", ""))
                if ent is not None and ent.platform == DOMAIN: return False   # our own helper entities
                if action == "remove" and data.get("entity_id") in _own_entities(hass): return False   # gone from the registry already: known by its id
            if ev == dr.EVENT_DEVICE_REGISTRY_UPDATED and action == "create":
                dev = dr.async_get(hass).async_get(data.get("device_id", ""))
                if dev is None or not dev.area_id: return False   # a new device without a room changes no room (setting its area later is an update)
            return True
        return bool(data.get("old_entity_id")) or bool(watch & set(data.get("changes") or ()))   # update: `changes` holds the fields that changed
    return _f


def _listen_registries(hass: HomeAssistant, mgr: Manager):
    unsubs = [hass.bus.async_listen(ev, mgr.async_schedule, event_filter=_registry_filter(hass, ev)) for ev in _WATCH]
    @callback
    def person_changed(data):
        if not data["entity_id"].startswith("person.") or hass.state is not CoreState.running: return False
        old, new = data.get("old_state"), data.get("new_state")
        return old is None or new is None or any(old.attributes.get(k) != new.attributes.get(k) for k in ("user_id", "device_trackers"))
    unsubs.append(hass.bus.async_listen("state_changed", mgr.async_schedule, event_filter=person_changed))
    for ev in ("user_added", "user_updated", "user_removed"):
        unsubs.append(hass.bus.async_listen(ev, mgr.async_schedule))
    def _off() -> None:
        for u in unsubs: u()
    return _off


@callback
def _migrate_fold_switches(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """The hide switches (switch.yadash_hide_*) are gone: collapsing is browser state (yadash-fold.js), hiding is config. A room
    or group whose switch was on becomes include: false / hidden: true; the switch entities are removed from the registry."""
    from homeassistant.helpers.restore_state import async_get as restore_get
    reg = er.async_get(hass)
    old = [e for e in er.async_entries_for_config_entry(reg, entry.entry_id) if e.domain == "switch" and "_fold_" in e.unique_id]
    if not old: return
    rd = restore_get(hass)
    get_stored = getattr(rd, "async_get_stored_state", None)
    opts = copy.deepcopy(dict(entry.options))
    groups = {"hide_" + str(g.get("name", "")).lower().replace(" ", "_"): g for g in opts.get("floors") or []}
    removed = []
    for e in old:
        key = e.unique_id.split("_fold_", 1)[1]
        state = getattr(hass.states.get(e.entity_id), "state", None)
        if state not in ("on", "off"):
            stored = get_stored(e.entity_id) if get_stored else (getattr(rd, "last_states", None) or {}).get(e.entity_id)
            state = getattr(stored, "state", None)
            state = getattr(state, "state", state)
        if state not in ("on", "off"):
            continue
        if state == "on":
            if key.startswith("hide_room_"):
                opts.setdefault("rooms", {}).setdefault(key[len("hide_room_"):], {})["include"] = False
            elif key in groups:
                groups[key]["hidden"] = True
            else:
                continue
        removed.append(e.entity_id)
    if opts != dict(entry.options):
        hass.config_entries.async_update_entry(entry, options=opts)
    for entity_id in removed:
        reg.async_remove(entity_id)
    if removed:
        _LOGGER.info("YADASH: removed %d hide switches (hiding is now in the options)", len(removed))


@callback
def _remove_stale_entities(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Drop this entry's own helper entities the current options no longer create and the
    old room sensors (the room tiles have no entities any more)."""
    reg = er.async_get(hass)
    mgr = hass.data.get(DOMAIN, {}).get(entry.entry_id)
    if mgr is None or not mgr.platforms:
        return
    prefix = f"{entry.entry_id}_"
    static_helpers = {"energy_today", "ev_charge_cost", "places", "offline_devices", "failed_integrations",
                      "alerts_errors", "alerts_warnings"}
    for e in er.async_entries_for_config_entry(reg, entry.entry_id):
        if e.domain != "sensor" or e.disabled_by or not e.unique_id.startswith(prefix):
            continue
        key = e.unique_id.removeprefix(prefix)
        if key.startswith("room_") or ((key in static_helpers or key.startswith("ev_meter_")) and e.unique_id not in mgr.sensor_ids):
            reg.async_remove(e.entity_id)


def _helpers(res: dict[str, Any]) -> str:
    """What the sensor / switch platforms create from a result (their templates follow SIGNAL_GENERATED without a reload)."""
    G = res.get("profile", {}).get("general", {})
    evc = res.get("ev_cost") or {}
    return json.dumps([G.get("room_sensor"), G.get("alert_sensors"), G.get("fold_entity"), bool(res.get("alerts")), res.get("offline_scan") is not None,
                       bool(evc.get("price") and evc.get("energy")), bool(res.get("profile", {}).get("home", {}).get("people")),
                       res.get("folds"), res.get("ev_meters") or {}], sort_keys=True, default=str)


RELOADING = f"{DOMAIN}_reloading"


async def _reload(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Reload the entry for its helper entities. Meanwhile the old manager stays in hass.data, so the editor's calls keep working (no
    'not set up'); an options update meanwhile starts no second reload: the new setup generates from the newest options."""
    busy = hass.data.setdefault(RELOADING, set())
    if entry.entry_id in busy: return
    busy.add(entry.entry_id)
    try: await hass.config_entries.async_reload(entry.entry_id)
    finally: busy.discard(entry.entry_id)


def _listen_dashboard_options(entry: ConfigEntry):
    """Regenerate for options and an explicit default request, not internal entry writes."""
    options = entry.options
    make_default = bool(entry.data.get("make_default"))

    async def updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
        nonlocal options, make_default
        requested_default = bool(entry.data.get("make_default"))
        changed = options is not entry.options or (requested_default and not make_default)
        options, make_default = entry.options, requested_default
        if changed:
            await _async_options_updated(hass, entry)

    return updated


async def _async_options_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    if entry.entry_id in hass.data.get(RELOADING, ()): return
    mgr: Manager | None = hass.data.get(DOMAIN, {}).get(entry.entry_id)
    if mgr is None or not mgr.result:
        await _reload(hass, entry); return
    before = _helpers(mgr.result)
    mgr.again = True
    if getattr(mgr, "regen_loop", False): return   # this listener already runs: it regenerates ONCE more for all changes that arrived meanwhile (not once each)
    mgr.regen_loop = True
    try:
        while mgr.again:
            mgr.again = False; await mgr.async_regenerate()
    finally:
        mgr.regen_loop = False
    if mgr.unloaded: return
    if mgr.url: await _async_install_switch(hass, mgr)   # the dashboard's address can be changed here
    if _helpers(mgr.result) != before:
        await _reload(hass, entry)   # helper entities (room sensors, folds) follow the new options


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    cur: Manager | None = hass.data.get(DOMAIN, {}).get(entry.entry_id)
    ok = True   # unloaded before the first generation after a start: there is no platform to unload (Home Assistant would refuse)
    if cur is None or cur.platforms: ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if not ok:
        return False
    reloading = entry.entry_id in hass.data.get(RELOADING, ())
    mgr: Manager | None = (hass.data.get(DOMAIN, {}).get if reloading else hass.data.get(DOMAIN, {}).pop)(entry.entry_id, None)   # a reload: setup replaces it
    if mgr: await mgr.async_unload(keep_panel=reloading)   # no gap in the sidebar: a browser would jump to Home
    if hass.data.get(CARDS_KEY, {}).get("sonos_cards") == "bundle":
        from .cards.sonos_cards import async_detach_connections
        async_detach_connections(hass, entry)
    if not reloading and not hass.data.get(DOMAIN):
        hass.services.async_remove(DOMAIN, "regenerate")
    return ok


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    col = native.collection(hass)
    retired = (entry.data.get("retired_dashboard") or {}).get("id")
    for dash_id in dict.fromkeys((dashboard_id(entry), retired)):
        if dash_id and col and native.item(col, dash_id):
            await col.async_delete_item(dash_id)   # takes the panel and the content with it
    from homeassistant.components.lovelace.const import LOVELACE_DATA
    await native.async_resource(hass, getattr(hass.data.get(LOVELACE_DATA), "resources", None), False)
    for old in (dashboard_id(entry), entry.data.get("legacy_dashboard_id")):
        if old: await native.content_store(hass, old).async_remove()   # the generated dashboard goes with the integration
    for name in (SWITCH_JS, SWITCH_APP_JS, SWITCH_PANEL):
        await hass.async_add_executor_job(partial(Path(hass.config.path("www", DOMAIN, name)).unlink, missing_ok=True))
