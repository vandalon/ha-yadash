"""Canary tests: what YADASH takes from Home Assistant's inside. They need no running Home Assistant.
The first group reads our own code and always runs. The second group imports Home Assistant and checks the names and call signatures;
it is skipped when Home Assistant is not installed (see docs/yadash/HA-UPDATE-CHECKLIST.md: run it against the beta in a venv)."""
import ast
import importlib
import importlib.machinery
import inspect
import re
from pathlib import Path

import pytest

Y = Path(__file__).parent.parent / "custom_components" / "yadash"
PY = [p for p in Y.rglob("*.py") if "__pycache__" not in p.parts]


def _calls(path):
    for n in ast.walk(ast.parse(path.read_text())):
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute): yield n


def test_every_flow_screen_gives_a_step_id():   # Home Assistant 2026.10 warns about a flow result without one and 2027.5 stops it
    bad = []
    for p in (Y / "config_flow.py", Y / "cards_install.py"):
        for n in _calls(p):
            if n.func.attr in ("async_show_form", "async_show_menu", "async_show_progress") and "step_id" not in {k.arg for k in n.keywords} and not n.args:
                bad.append(f"{p.name}:{n.lineno}")
    assert not bad, bad


# The places where we reach into Home Assistant's private data. A new one must be added here AND to the table in docs/yadash/HA-UPDATE-CHECKLIST.md.
PRIVATE_DATA = {"websocket_api", "frontend_extra_module_url", "frontend_extra_js_url_es5", "frontend_panels", "frontend_themes", "energy"}


def test_private_hass_data_keys_are_the_known_ones():
    found = set()
    for p in PY:
        found |= set(re.findall(r"hass\.data(?:\.get\(|\[)\s*\"(\w+)\"", p.read_text()))
    own = {"yadash", "yadash_cards", "yadash_edit", "yadash_ma_apple", "yadash_reloading", "yadash_snap", "sonos_cards_ma_call", "sonos_cards_filling"}
    own.add("sonos_cards")   # YADASH's bundled card shares this registration flag with its standalone integration.
    assert found - own - PRIVATE_DATA == set(), found - own - PRIVATE_DATA


def test_no_device_info_dicts_and_no_deprecated_calls():
    for p in PY:
        t = p.read_text()
        assert "device_info" not in t or "DeviceInfo(" in t, p   # DeviceInfo as a dict is deprecated (2026.12): use keywords
        for old in ("async_get_registry(", "hass.helpers.", "async_setup_platforms(", "ConfigEntryNotReady(\"", "SOURCE_DISCOVERY"):
            assert old not in t, (p.name, old)


# ---- needs Home Assistant installed ----
ha = pytest.mark.skipif(importlib.machinery.PathFinder.find_spec("homeassistant") is None, reason="Home Assistant is not installed")   # on disk: other tests put stubs in sys.modules


def _params(fn): return set(inspect.signature(fn).parameters)


@ha
def test_names_we_import_exist():
    for mod, names in {
        "homeassistant.components.lovelace.const": ["LOVELACE_DATA"],
        "homeassistant.components.lovelace.dashboard": ["LovelaceStorage"],
        "homeassistant.components.frontend": ["async_register_built_in_panel", "async_remove_panel"],
        "homeassistant.components.frontend.storage": ["async_user_store"],
        "homeassistant.components.websocket_api": ["websocket_command", "async_response", "require_admin", "event_message", "async_register_command"],
        "homeassistant.helpers.start": ["async_at_started"],
        "homeassistant.helpers.debounce": ["Debouncer"],
        "homeassistant.helpers.dispatcher": ["async_dispatcher_send", "async_dispatcher_connect"],
        "homeassistant.helpers.restore_state": ["async_get", "RestoreStateData"],
        "homeassistant.helpers.event": ["TrackTemplate", "async_track_template_result", "async_call_later"],
        "homeassistant.helpers.area_registry": ["EVENT_AREA_REGISTRY_UPDATED"],
        "homeassistant.helpers.device_registry": ["EVENT_DEVICE_REGISTRY_UPDATED"],
        "homeassistant.helpers.entity_registry": ["EVENT_ENTITY_REGISTRY_UPDATED"],
        "homeassistant.helpers.floor_registry": ["EVENT_FLOOR_REGISTRY_UPDATED"],
        "homeassistant.helpers.issue_registry": ["async_create_issue", "async_delete_issue", "IssueSeverity"],
        "homeassistant.components.energy.data": ["async_get_manager"],
    }.items():
        m = importlib.import_module(mod)
        for n in names: assert hasattr(m, n), f"{mod}.{n} is gone"


@ha
def test_call_signatures_we_use():
    from homeassistant.components import frontend
    from homeassistant.components.lovelace.dashboard import LovelaceStorage
    from homeassistant.helpers.debounce import Debouncer
    from homeassistant.helpers.issue_registry import async_create_issue
    from homeassistant.helpers.restore_state import RestoreStateData
    assert {"frontend_url_path", "require_admin", "config", "update", "sidebar_title", "sidebar_icon"} <= _params(frontend.async_register_built_in_panel)
    assert {"hass", "config"} <= _params(LovelaceStorage.__init__)
    assert {"async_load", "async_save"} <= {n for n in dir(LovelaceStorage)}
    if getter := getattr(RestoreStateData, "async_get_stored_state", None):
        assert "entity_id" in _params(getter)
    else:
        # The 2026.9 implementation uses the same last_states mapping as the legacy fold migration.
        assert "last_states" in RestoreStateData.__init__.__code__.co_names
        assert _params(RestoreStateData.async_get_stored_states) == {"self"}
    assert {"cooldown", "immediate", "function"} <= _params(Debouncer.__init__)
    assert {"is_fixable", "severity", "translation_key", "translation_placeholders", "data"} <= _params(async_create_issue)


@ha
def test_event_listener_filter_and_config_entry_api():
    from homeassistant.config_entries import ConfigEntry, ConfigEntries
    from homeassistant.core import EventBus
    assert "event_filter" in _params(EventBus.async_listen)
    assert {"add_update_listener", "async_on_unload"} <= set(dir(ConfigEntry))
    assert {"async_forward_entry_setups", "async_unload_platforms", "async_reload", "async_update_entry", "async_get_entry"} <= set(dir(ConfigEntries))


@ha
def test_flow_helpers_take_step_id():
    from homeassistant.config_entries import ConfigFlow
    for n in ("async_show_form", "async_show_menu", "async_show_progress"): assert "step_id" in _params(getattr(ConfigFlow, n)), n
    assert "next_step_id" in _params(ConfigFlow.async_show_progress_done)


@ha
def test_core_has_no_registry_item_we_read_removed():
    from homeassistant.helpers.device_registry import DeviceEntry
    from homeassistant.helpers.entity_registry import RegistryEntry
    from homeassistant.helpers.area_registry import AreaEntry
    for cls, fields in ((RegistryEntry, ("entity_id", "area_id", "device_id", "hidden_by", "disabled_by", "entity_category", "platform", "unique_id")),
                        (DeviceEntry, ("id", "area_id", "connections", "name", "name_by_user", "manufacturer", "model")),
                        (AreaEntry, ("id", "name", "icon", "floor_id"))):
        have = set(dir(cls)) | set(getattr(cls, "__annotations__", {})) | {a.name for a in getattr(cls, "__attrs_attrs__", ())}
        assert set(fields) <= have, (cls.__name__, set(fields) - have)
