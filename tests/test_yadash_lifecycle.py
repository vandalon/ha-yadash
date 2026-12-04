"""Set-up and unload details of the YADASH integration (plain functions, Home Assistant mocked)."""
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
    return Y._registry_filter(NS(is_running=running, data={}), ev)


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
    assert not _filter(ev, running=False)({"action": "create", "entity_id": "sensor.x"})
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


def _first(result):
    import asyncio
    mgr = MagicMock(); mgr.result = result
    async def regen(): pass
    mgr.async_regenerate = regen
    entry = NS(entry_id="e")
    hass = NS(data={"yadash": {"e": mgr}})
    calls = []
    async def reload(h, e): calls.append("reload")
    Y._reload = reload; Y._remove_stale_entities = lambda h, e: calls.append("stale")
    asyncio.run(Y._make_first(entry, mgr)(hass))
    return calls


def test_first_generation_after_the_start():
    assert _first({"profile": {"general": {}}, "alerts": {"errors": 1}}) == ["reload"]   # the helper sensors need the result: reload
    assert _first({"profile": {"general": {"use_existing_helpers": True}}, "alerts": {"errors": 1}}) == ["reload"]   # removed option: ignored
    assert _first({"profile": {"general": {}}}) == ["stale"]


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
