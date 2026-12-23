"""Glass theme: a see-through, iOS-like glass look for Home Assistant dashboards, in one package.

Registers the theme(s) in themes/*.yaml with Home Assistant (no `frontend: themes:` entry needed) and auto-loads frontend/glass.js,
the engine that applies what a theme cannot reach on its own (the card rim, buttons and sliders inside cards, a hover tint),
so card-mod is not needed. The theme keeps its values; glass.js does nothing for other themes.
Options (gear icon): card rim, glass buttons/sliders, mouse hover tint. Theme edits: reload the integration.
Home Assistant has no public API for an integration to add a theme: this uses the frontend's own theme dictionary
(the one frontend.reload_themes fills) and puts its themes back after every reload. Re-check after big frontend updates.
"""
from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import yaml

import homeassistant.helpers.config_validation as cv
from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.const import EVENT_THEMES_UPDATED
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.typing import ConfigType

from .frontend_serve import async_serve

_LOGGER = logging.getLogger(__name__)
DOMAIN = "glass_theme"
CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)
THEMES_KEY = "frontend_themes"  # the frontend's theme dictionary (homeassistant.components.frontend.helpers.DATA_THEMES)
OPT_RIM, OPT_CONTROLS, OPT_HOVER = "rim", "controls", "hover"
DEFAULTS = {OPT_RIM: True, OPT_CONTROLS: True, OPT_HOVER: True}
HERE = Path(__file__).parent


def _read_themes() -> dict[str, Any]:
    themes: dict[str, Any] = {}
    for f in sorted((HERE / "themes").glob("*.yaml")):
        data = yaml.safe_load(f.read_text(encoding="utf-8")) or {}
        if isinstance(data, dict):
            themes.update(data)
    return themes


def apply_options(themes: dict[str, Any], opts: dict[str, Any]) -> dict[str, Any]:
    """The options switch parts off by changing the theme values (glass.js reads only those)."""
    out: dict[str, Any] = {}
    for name, theme in themes.items():
        t = {k: (dict(v) if isinstance(v, dict) else v) for k, v in theme.items()}
        modes = t.get("modes") if isinstance(t.get("modes"), dict) else None
        targets = [m for m in (modes or {}).values() if isinstance(m, dict)] if modes else [t]
        if modes:
            t["modes"] = {k: dict(v) for k, v in modes.items()}
            targets = [m for m in t["modes"].values() if isinstance(m, dict)]
        for m in targets:
            if not opts.get(OPT_RIM, True):
                m["glass-rim-display"] = "none"
            if not opts.get(OPT_CONTROLS, True):
                for k in [k for k in m if k.startswith("glass-control-") or k == "glass-slider-fill-opacity"]:
                    del m[k]
            if not opts.get(OPT_HOVER, True):
                m["glass-control-hover"] = "transparent"
        out[name] = t
    return out


@callback
def _fire(hass: HomeAssistant) -> None:
    try:  # also refreshes the app manifest colour, like frontend.reload_themes does
        from homeassistant.components.frontend.helpers import async_update_theme_and_fire_event  # noqa: PLC0415

        async_update_theme_and_fire_event(hass)
    except Exception:  # noqa: BLE001 (internal helper moved: just tell the frontend)
        hass.bus.async_fire(EVENT_THEMES_UPDATED)


def _make_ensure(hass: HomeAssistant, data: dict[str, Any]):
    """The callback that (re)registers data["themes"] in the frontend's theme dictionary."""

    @callback
    def _ensure(_event: Event | None = None) -> None:
        cur = hass.data.get(THEMES_KEY)
        if not isinstance(cur, dict):
            _LOGGER.warning("glass_theme: the frontend's theme list was not found; theme not registered")
            return
        changed = False
        for name, theme in data.get("themes", {}).items():
            if cur.get(name) is not theme:  # missing (frontend.reload_themes rebuilt the list) or a YAML theme of the same name
                cur[name] = theme
                changed = True
        if changed:
            _fire(hass)

    return _ensure


async def async_setup_backend(hass: HomeAssistant) -> None:
    """Used when YADASH bundles this card: register the themes with the default options (the script is served by YADASH)."""
    data = hass.data.setdefault(DOMAIN + "_bundled", {})
    data["themes"] = apply_options(await hass.async_add_executor_job(_read_themes), DEFAULTS)
    _ensure = _make_ensure(hass, data)
    hass.bus.async_listen(EVENT_THEMES_UPDATED, _ensure)
    _ensure()


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Legacy YAML: turn `glass_theme:` into a config entry once."""
    if DOMAIN in config and not hass.config_entries.async_entries(DOMAIN):
        hass.async_create_task(
            hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_IMPORT}, data={})
        )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    data = hass.data.setdefault(DOMAIN, {})
    if not isinstance(data, dict):
        data = hass.data[DOMAIN] = {"js": bool(data)}
    if not data.get("js"):  # the script is registered once per run (HA cannot unregister it)
        data["js"] = True
        f = HERE / "frontend" / "glass.js"
        await async_serve(hass, [(f"/{DOMAIN}/glass.js", f)])
    themes = apply_options(await hass.async_add_executor_job(_read_themes), {**DEFAULTS, **entry.options})
    data["themes"] = themes

    _ensure = _make_ensure(hass, data)

    entry.async_on_unload(hass.bus.async_listen(EVENT_THEMES_UPDATED, _ensure))
    entry.async_on_unload(entry.add_update_listener(_reload))
    _ensure()
    return True


async def _reload(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    data = hass.data.get(DOMAIN, {})
    cur = hass.data.get(THEMES_KEY)
    if isinstance(cur, dict) and isinstance(data, dict):
        for name, theme in data.pop("themes", {}).items():
            if cur.get(name) is theme:
                del cur[name]
        _fire(hass)
    return True  # glass.js stays loaded until the next restart; without the theme's variables it changes nothing
