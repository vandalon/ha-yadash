"""Set-up and unload details of the YADASH integration (plain functions, Home Assistant mocked)."""
import asyncio
import copy
import sys
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import MagicMock

sys.path.insert(0, str(Path(__file__).parent))
import ha_stub  # noqa: E402

Y = ha_stub.load()


def _filter(ev, running=True, platform_of=None, area="a1"):
    ent = None if platform_of is None else NS(platform=platform_of)
    Y.er.async_get = lambda hass: NS(async_get=lambda eid: ent)
    Y.dr.async_get = lambda hass: NS(async_get=lambda did: NS(area_id=area))
    state = Y.CoreState.running if running is True else running or Y.CoreState.not_running
    return Y._registry_filter(NS(state=state, data={}), ev)


def test_registry_filter_only_passes_changes_the_dashboard_uses():
    for ev, field in Y._WATCH.items():
        f = _filter(ev)
        assert f({"action": "create"}) and f({"action": "remove"})
        assert f({"action": "update", "changes": {sorted(Y._WATCH[ev])[0]: "old"}})
        assert not f({"action": "update", "changes": {"labels": set(), "aliases": set()}})   # a label or alias change needs no new dashboard
        assert not f({"action": "update"})
    assert _filter(Y.er.EVENT_ENTITY_REGISTRY_UPDATED)({"action": "update", "old_entity_id": "sensor.a", "changes": {}})   # a rename


def test_registry_filter_ignores_the_start_up_flood_and_own_entities():
    ev = Y.er.EVENT_ENTITY_REGISTRY_UPDATED
    for state in (False, Y.CoreState.starting, Y.CoreState.stopping):   # starting: the first generation runs after the start
        assert not _filter(ev, running=state)({"action": "create", "entity_id": "sensor.x"})
    assert not _filter(ev, platform_of="yadash")({"action": "create", "entity_id": "sensor.yadash_alerts"})
    assert _filter(ev, platform_of="hue")({"action": "create", "entity_id": "light.x"})
    assert not _filter(ev)({"action": "remove", "entity_id": "sensor.yadash_energy_today"})   # own sensor, already gone from the registry
    assert _filter(ev)({"action": "remove", "entity_id": "light.x"})


def test_registry_filter_ignores_a_new_device_without_a_room():
    ev = Y.dr.EVENT_DEVICE_REGISTRY_UPDATED
    assert not _filter(ev, area=None)({"action": "create", "device_id": "d1"})
    assert _filter(ev)({"action": "create", "device_id": "d1"}) and _filter(ev, area=None)({"action": "remove", "device_id": "d1"})


def test_four_registries_are_watched():
    assert len(Y._WATCH) == 4


def _first(result, stopping=False, monkeypatch=None):
    mgr = MagicMock(); mgr.result = result; mgr.platforms = False; mgr.unloaded = False
    calls = []
    async def regen(): calls.append("build")
    mgr.async_regenerate = regen
    entry = NS(entry_id="e")
    async def forward(e, platforms): calls.append("platforms")
    async def reload(e): calls.append("reload")
    hass = NS(data={"yadash": {"e": mgr}}, is_stopping=stopping, config_entries=NS(async_forward_entry_setups=forward, async_reload=reload))
    monkeypatch.setattr(Y, "_remove_stale_entities", lambda h, e: calls.append("stale"))
    asyncio.run(Y._make_first(entry, mgr)(hass))
    return calls


def test_first_generation_after_the_start_builds_once(monkeypatch):
    # the helper sensors need the result: their platform is set up after it, not a reload of the entry (that built everything again)
    assert _first({"profile": {"general": {}}, "alerts": {"errors": 1}}, monkeypatch=monkeypatch) == ["build", "platforms", "stale"]
    assert _first({"profile": {"general": {}}}, monkeypatch=monkeypatch) == ["build", "platforms", "stale"]
    assert _first({}, stopping=True, monkeypatch=monkeypatch) == []


def test_first_generation_does_not_forward_platforms_for_an_unloading_manager(monkeypatch):
    entry = NS(entry_id="e")
    mgr = NS(unloaded=False)

    async def regenerate():
        # A reload keeps the previous manager in hass.data until setup replaces it.
        mgr.unloaded = True

    mgr.async_regenerate = regenerate

    async def forward(*_):
        raise AssertionError("an unloaded manager cannot set up platforms")

    monkeypatch.setattr(Y, "_async_platforms", forward)
    hass = NS(data={"yadash": {"e": mgr}}, is_stopping=False)
    asyncio.run(Y._make_first(entry, mgr)(hass))


def test_dashboard_updates_ignore_storage_and_sonos_changes(monkeypatch):
    entry = NS(options={}, data={})
    hass = NS()
    updated = Y._listen_dashboard_options(entry)
    calls = []

    async def regenerate(hass, entry):
        calls.append((entry.options, bool(entry.data.get("make_default"))))

    monkeypatch.setattr(Y, "_async_options_updated", regenerate)

    async def run():
        entry.data = {"dashboard_id": "yadash_e"}
        await updated(hass, entry)
        entry.data = {**entry.data, "sonos_setup": {"mode": "upgrade"}}
        entry.subentries = {"speaker": object()}
        await updated(hass, entry)
        assert not calls

        entry.options = {"home": {"hidden": ["weather"]}}
        await updated(hass, entry)
        entry.data = {**entry.data, "make_default": True}
        await updated(hass, entry)
        await updated(hass, entry)
        entry.data = {k: v for k, v in entry.data.items() if k != "make_default"}
        await updated(hass, entry)
        entry.data = {**entry.data, "make_default": True}
        await updated(hass, entry)
        assert calls == [(entry.options, False), (entry.options, True), (entry.options, True)]

    asyncio.run(run())


def test_unload_before_the_first_generation_unloads_no_platform():
    for platforms, expected in ((False, 0), (True, 1)):
        unloaded = []
        mgr = MagicMock(); mgr.platforms = platforms
        async def unload(): pass
        mgr.async_unload = lambda keep_panel=False: unload()
        async def unload_platforms(e, p): unloaded.append(1); return True
        hass = NS(data={"yadash": {"e": mgr}}, config_entries=NS(async_unload_platforms=unload_platforms), services=MagicMock())
        assert asyncio.run(Y.async_unload_entry(hass, NS(entry_id="e"))) is True and len(unloaded) == expected


def test_failed_platform_unload_preserves_the_manager_and_room_hub():
    from unittest.mock import AsyncMock

    entry = NS(entry_id="e")
    mgr = NS(platforms=True, async_unload=AsyncMock())
    hass = NS(data={"yadash": {"e": mgr}}, config_entries=NS(async_unload_platforms=AsyncMock(return_value=False)), services=MagicMock())
    assert asyncio.run(Y.async_unload_entry(hass, entry)) is False
    assert hass.data["yadash"]["e"] is mgr
    mgr.async_unload.assert_not_awaited()
    hass.services.async_remove.assert_not_called()


def _manager(monkeypatch, states, stopping=False):
    """A Manager whose build is a stand-in; returns (manager, what it did)."""
    done = []
    async def executor(f, *a): return f(*a)
    async def nothing(*a, **k): return []
    async def none(*a): return None
    hass = NS(is_stopping=stopping, async_add_executor_job=executor, config=NS(components=set()), config_entries=NS(async_entries=lambda d: []),
              async_create_task=lambda c: c.close(), data={})
    mgr = Y.Manager.__new__(Y.Manager)
    mgr.hass = hass; mgr.entry = NS(entry_id="e", options={}); mgr.result = {}; mgr.lock = asyncio.Lock(); mgr.inputs = None; mgr.force = False
    mgr.templates = []; mgr._debounce = MagicMock(); mgr.platforms = False
    def build(snap, P): done.append("build"); return {"config": {}, "room_sensors": {}, "alerts": None}
    async def write(res, T=None): done.append("write")
    mgr._async_write = write; mgr._check_cards = lambda: None
    monkeypatch.setattr(Y, "snapshot_parts", lambda h: None)
    monkeypatch.setattr(Y, "snapshot_from_parts", lambda p: {"states": copy.deepcopy(states), "devices": [], "entities": []})
    monkeypatch.setattr(Y, "energy_prefs", none); monkeypatch.setattr(Y, "frontend_urls", nothing); monkeypatch.setattr(Y, "missing_cards", nothing)
    monkeypatch.setattr(Y, "resolve", lambda snap, o, e: {"general": {}}); monkeypatch.setattr(Y, "generate", build)
    monkeypatch.setattr(Y, "Template", MagicMock()); monkeypatch.setattr(Y, "async_dispatcher_send", lambda *a: done.append("signal"))
    monkeypatch.setattr(Y, "ir", MagicMock())
    monkeypatch.setitem(sys.modules, "custom_components.yadash", Y)
    monkeypatch.setitem(sys.modules, "custom_components.yadash.cards_install", NS(REPOS={}))
    return mgr, done


def test_nothing_is_built_while_home_assistant_stops(monkeypatch):
    mgr, done = _manager(monkeypatch, {}, stopping=True)
    asyncio.run(mgr.async_regenerate())
    asyncio.run(mgr._async_changed())
    assert done == []


def test_a_stop_during_the_build_writes_nothing(monkeypatch):
    mgr, done = _manager(monkeypatch, {})
    build = Y.generate
    def stop_now(snap, P): mgr.hass.is_stopping = True; return build(snap, P)
    monkeypatch.setattr(Y, "generate", stop_now)
    asyncio.run(mgr.async_regenerate())
    assert done == ["build"] and mgr.result == {} and mgr.inputs is None


def test_registry_event_with_the_same_inputs_builds_nothing(monkeypatch):
    states = {"light.a": {"state": "on", "attributes": {"friendly_name": "A", "brightness": 10}}}
    mgr, done = _manager(monkeypatch, states)
    asyncio.run(mgr.async_regenerate())
    assert done == ["build", "write", "signal"]
    done.clear(); states["light.a"].update(state="off", attributes={"friendly_name": "A", "brightness": 200})   # values only
    asyncio.run(mgr._async_changed())
    assert done == []
    asyncio.run(mgr.async_regenerate())   # an options change, the service or the setup: always built
    assert done == ["build", "write", "signal"]
    done.clear(); mgr.async_schedule()   # YADASH asks itself (no event): the next debounced build runs
    asyncio.run(mgr._async_changed())
    assert done == ["build", "write", "signal"] and mgr.force is False
    done.clear(); states["light.a"]["attributes"]["friendly_name"] = "B"
    asyncio.run(mgr._async_changed())
    assert done == ["build", "write", "signal"]


def test_a_failed_write_is_tried_again_at_the_next_registry_event(monkeypatch):
    mgr, done = _manager(monkeypatch, {})
    asyncio.run(mgr.async_regenerate())
    saved, templates = mgr.result, mgr.templates
    done.clear()
    async def fail(res, T=None): raise OSError("disk")
    mgr._async_write = fail
    asyncio.run(mgr.async_regenerate())
    done.clear(); asyncio.run(mgr._async_changed())
    assert done == ["build"]
    assert mgr.last == {"ok": False, "reason": "disk"}
    assert mgr.result is saved and mgr.templates is templates


def test_ev_cost_sensor_follows_price_and_meter_availability(monkeypatch):
    mgr, done = _manager(monkeypatch, {})
    mgr.hass.data["yadash"] = {"e": mgr}
    mgr.url = None
    cost = {"energy": ["sensor.energy"]}
    build = Y.generate
    monkeypatch.setattr(Y, "generate", lambda snap, p: {**build(snap, p), "ev_cost": dict(cost)})
    async def reload(hass, entry): done.append("reload")
    monkeypatch.setattr(Y, "_reload", reload)
    asyncio.run(mgr.async_regenerate())
    mgr.platforms = True
    cost["price"] = "sensor.price"
    asyncio.run(Y._async_options_updated(mgr.hass, mgr.entry))
    assert done.count("reload") == 1
    asyncio.run(mgr.async_regenerate())
    assert done.count("reload") == 1
    cost["energy"] = []
    asyncio.run(mgr.async_regenerate())
    assert done.count("reload") == 2


def test_inputs_key_ignores_values_and_sees_structure():
    def key(state="1", opts=None, devices=("a", "b"), **attrs):
        return Y.inputs_key({"states": {"sensor.x": {"state": state, "attributes": {"friendly_name": "X", "reading": 1, **attrs}}}, "devices": [{"id": i} for i in devices]}, opts or {})
    assert key() == key(state="2", reading=5) == key(devices=("b", "a"))
    assert key(user_id="a") != key(user_id="b")
    assert key(device_trackers=["device_tracker.a"]) != key(device_trackers=["device_tracker.b"])
    for other in (key(state="unavailable"), key(friendly_name="Y"), key(source_list=[]), key(opts={"a": 1}), key(devices=("a",))):
        assert other != key()


def test_room_and_alert_templates_are_compiled_with_the_build(monkeypatch):
    class T:
        def __init__(self, v, hass): self.v = v
        def ensure_valid(self):
            if self.v == "{% bad": raise ValueError
    monkeypatch.setattr(Y, "Template", T)
    res = {"room_sensors": {"r": {"state": "{{ 1 }}", "color": "{% bad"}}, "alerts": {"errors": {"state": "{{ 2 }}", "rate_limit": {"state": 30}}, "warnings": None}}
    assert [t.v for t in Y.compiled_templates(None, res)] == ["{{ 1 }}", "{{ 2 }}"]


def test_hub_shutdown_drops_the_subscribers():
    H = ha_stub.load("custom_components.yadash.rooms_hub")
    hub = H.RoomHub(MagicMock(), MagicMock())
    hub.subscribe(lambda r: None)
    hub.shutdown()
    assert hub._subs == {}


def test_snapshot_from_parts_is_plain_dicts_and_needs_no_hass():
    import json
    attrs = {"friendly_name": "A"}
    parts = {"states": [NS(entity_id="light.a", state="on", attributes=attrs)],
             "entities": [NS(entity_id="light.a", area_id="k", device_id="d1", hidden_by=None, disabled_by=None, entity_category=None, platform="hue", unique_id="u")],
             "devices": [NS(id="d1", area_id=None, connections={("mac", "AA:BB")}, name_by_user=None, name="Lamp", manufacturer="M", model="X", parent_device_id=None),
                         NS(id="d2", area_id=None, connections=set(), name_by_user=None, name="Unused", manufacturer="M", model="X", parent_device_id=None)],
             "areas": [NS(id="k", name="Kitchen", icon=None, floor_id=None)], "floors": [],
             "ma_entries": [], "ma_apple": None, "ma_has_sonos": None, "locale": {}, "cards": []}
    snap = Y.snapshot_from_parts(parts)
    json.dumps(snap)
    assert snap["states"]["light.a"]["attributes"] is not attrs   # a copy: the engine may change it
    assert [d["id"] for d in snap["devices"]] == ["d1"] and snap["devices"][0]["macs"] == ["aabb"]   # only the devices of entities
    assert snap["areas"][0]["temperature_entity_id"] is None


def test_migrate_entry_moves_old_options_and_refuses_a_newer_version(monkeypatch):
    import asyncio
    monkeypatch.setitem(sys.modules, "custom_components.yadash.engine.options", NS(migrate_groups=lambda snap, o: o))   # the lazy import inside the function
    updates = []
    hass = NS(config_entries=NS(async_update_entry=lambda e, **kw: updates.append(kw)))
    Y.build_snapshot = lambda h: {"areas": [], "floors": [], "states": {}, "entities": [], "devices": []}
    newer = NS(version=6, options={})
    assert asyncio.run(Y.async_migrate_entry(hass, newer)) is False and updates == []   # a newer version (a downgrade) is not touched
    current = NS(version=5, options={"general": {"title": "T"}})
    assert asyncio.run(Y.async_migrate_entry(hass, current)) is True and updates == []
    old = NS(version=1, options={"general": {"title": "T"}, "access": {}})
    assert asyncio.run(Y.async_migrate_entry(hass, old)) is True
    assert updates and updates[0]["version"] == 5 and updates[0]["options"]["general"]["title"] == "T"


def test_fold_migration_reads_a_stored_state_and_updates_before_removing(monkeypatch):
    restore = MagicMock()
    states = {"switch.room": "on", "switch.floor": "on", "switch.live": "on"}
    restore.async_get_stored_state.side_effect = lambda eid: NS(state=NS(state=states[eid])) if eid in states else None
    monkeypatch.setitem(sys.modules, "homeassistant.helpers.restore_state", NS(async_get=lambda _: restore))
    entry = NS(entry_id="yadash", options={"floors": [{"name": "First floor"}]})
    entities = [
        NS(domain="switch", entity_id="switch.room", unique_id="yadash_fold_hide_room_kitchen"),
        NS(domain="switch", entity_id="switch.floor", unique_id="yadash_fold_hide_first_floor"),
        NS(domain="switch", entity_id="switch.live", unique_id="yadash_fold_hide_room_hall"),
        NS(domain="switch", entity_id="switch.unknown", unique_id="yadash_fold_hide_room_office"),
    ]
    events = []
    registry = NS(async_remove=lambda eid: events.append(eid))
    monkeypatch.setattr(Y.er, "async_get", lambda _: registry)
    monkeypatch.setattr(Y.er, "async_entries_for_config_entry", lambda *_: entities)
    def update(config, *, options):
        events.append("save")
        config.options = options
    hass = NS(data={}, states={"switch.floor": NS(state="unavailable"), "switch.live": NS(state="off")},
              config_entries=NS(async_update_entry=update))

    Y._migrate_fold_switches(hass, entry)
    assert events == ["save", "switch.room", "switch.floor", "switch.live"]
    assert entry.options["rooms"] == {"kitchen": {"include": False}}
    assert entry.options["floors"] == [{"name": "First floor", "hidden": True}]
    events.clear()
    Y._remove_stale_entities(hass, entry)
    assert events == []


def test_cleanup_keeps_disabled_and_not_yet_loaded_helpers(monkeypatch):
    def helper(key, disabled=None):
        return NS(domain="sensor", entity_id="sensor." + key, unique_id="entry_" + key, disabled_by=disabled)

    entities = [helper("places", "user"), helper("energy_today"), helper("action_climate.kitchen"), helper("ev_charge_cost")]
    remove = MagicMock()
    monkeypatch.setattr(Y.er, "async_get", lambda _: NS(async_remove=remove))
    monkeypatch.setattr(Y.er, "async_entries_for_config_entry", lambda *_: entities, raising=False)
    mgr = NS(platforms=True, sensor_ids={"entry_energy_today"})
    Y._remove_stale_entities(NS(data={"yadash": {"entry": mgr}}), NS(entry_id="entry"))
    remove.assert_called_once_with("sensor.ev_charge_cost")


def test_unloading_during_generation_skips_the_dashboard_write(monkeypatch):
    mgr, done = _manager(monkeypatch, {})
    build = mgr.async_generate

    async def generation(*args, **kwargs):
        result = await build(*args, **kwargs)
        mgr.unloaded = True
        return result

    mgr.async_generate = generation
    asyncio.run(mgr.async_regenerate())
    assert "write" not in done


def test_snapshot_keeps_ancestors_used_by_appliance_detection():
    from test_yadash_appliances import A

    def device(id_, name, via=None):
        return NS(id=id_, name=name, name_by_user=None, area_id=None, connections=set(),
                  manufacturer=None, model=None, parent_device_id=None, via_device_id=via)

    entry = NS(entity_id="binary_sensor.dryer_running", area_id=None, device_id="dryer", hidden_by=None,
               disabled_by=None, entity_category=None, platform="mqtt", unique_id="dryer")
    parts = dict(states=[], entities=[entry], floors=[], areas=[], ma_entries=[], ma_apple=None,
                 ma_has_sonos=None, locale={}, cards=[],
                 devices=[device("dryer", "Dryer", "bridge"), device("bridge", "Bridge", "printer"),
                          device("printer", "3D Printer"), device("other", "Other")])
    for relation in ("via_device_id", "parent_device_id"):
        dryer = parts["devices"][0]
        dryer.via_device_id = dryer.parent_device_id = None
        setattr(dryer, relation, "bridge")
        devices = {d["id"]: d for d in Y.snapshot_from_parts(parts)["devices"]}
        assert set(devices) == {"dryer", "bridge", "printer"}
        assert A._printer_device(devices["dryer"], devices, {"mqtt"}, "Dryer")


def test_registry_filter_rebuilds_when_an_appliance_parent_changes():
    f = _filter(Y.dr.EVENT_DEVICE_REGISTRY_UPDATED)
    assert f({"action": "update", "changes": {"via_device_id": "previous"}})
