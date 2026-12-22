"""The dashboard as a real Home Assistant dashboard (Settings > Dashboards), so it exists from the first second of a start,
and a dashboard resource for the boot placeholder. Anything that fails leaves the old way (an own panel) working."""
from __future__ import annotations

import logging
from typing import Any

from homeassistant.helpers.storage import Store

_LOGGER = logging.getLogger(__package__)
RESOURCE = "/local/yadash/yadash-switch.js"
FIELDS = ("title", "icon", "show_in_sidebar", "require_admin")


def collection(hass: Any) -> Any:
    """Home Assistant's own dashboard collection (a second one would be overwritten), reached through its list command.
    None when Home Assistant no longer offers it this way."""
    try:
        col = hass.data["websocket_api"]["lovelace/dashboards/list"][0].__self__.storage_collection
        col.async_items, col.async_create_item, col.async_update_item, col.async_delete_item
        return col
    except Exception:  # noqa: BLE001
        return None


def item(col: Any, dash_id: str) -> dict | None:
    return next((i for i in col.async_items() if i["id"] == dash_id), None)


def content_store(hass: Any, dash_id: str) -> Any:
    return Store(hass, 1, f"lovelace.{dash_id}")


async def async_create(col: Any, url: str, G: dict) -> dict:
    data = {"url_path": url, "mode": "storage", **{k: G[k] for k in FIELDS if G.get(k) not in (None, "")}}
    if "-" not in url: data["allow_single_word"] = True
    return await col.async_create_item(data)


async def async_update(col: Any, cur: dict, G: dict) -> None:
    changed = {k: G[k] for k in FIELDS if G.get(k) not in (None, "") and cur.get(k) != G[k]}
    if changed: await col.async_update_item(cur["id"], changed)


async def async_resource(hass: Any, resources: Any, add: bool) -> None:
    """The placeholder script as a dashboard resource (not with resources in YAML)."""
    if not hasattr(resources, "async_create_item"): return
    try:
        await resources.async_get_info()   # loads the collection
        mine = [r for r in resources.async_items() if r.get("url") == RESOURCE]
        if add and not mine: await resources.async_create_item({"res_type": "module", "url": RESOURCE})
        elif not add:
            for r in mine: await resources.async_delete_item(r["id"])
    except Exception:  # noqa: BLE001 - only the placeholder is missing then
        _LOGGER.warning("YADASH: the dashboard resource could not be %s", "added" if add else "removed", exc_info=True)


async def async_move_default(hass: Any, old: str, new: str) -> None:
    """The system default dashboard (Settings > Dashboards) follows a changed address."""
    try:
        from homeassistant.components.frontend.storage import async_system_store
        store = await async_system_store(hass)
        core = store.data.get("core") or {}
        if core.get("default_panel") == old: await store.async_set_item("core", {**core, "default_panel": new})
    except Exception:  # noqa: BLE001 - the user sets it again in Settings
        _LOGGER.warning("YADASH: the default dashboard was not moved to /%s", new, exc_info=True)


async def async_set_default(hass: Any, url: str) -> None:
    """Set the system default to the address of the registered dashboard."""
    from homeassistant.components.frontend.storage import async_system_store
    store = await async_system_store(hass)
    await store.async_set_item("core", {**(store.data.get("core") or {}), "default_panel": url})
