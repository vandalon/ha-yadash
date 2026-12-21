"""Install the community cards the dashboard needs, from the wizard summary or the Repairs issue.

Uses the built-in Marketplace (marketplace/* websocket commands) or HACS (hacs/*) when present, by calling their
registered websocket handlers server-side (a config flow cannot run frontend code). Nothing is installed unless the
user picks it in the flow. When neither store is there, or an install fails, the flow shows a My Home Assistant link
per card. The store registers the dashboard resource itself; if it did not, one is added (never twice).
"""
from __future__ import annotations

import asyncio
import logging
from typing import Any

from homeassistant.core import Context, HomeAssistant

_LOGGER = logging.getLogger(__name__)

BUBBLE_VERSION = "v3.4.3"

# name -> (GitHub repository, required)
REPOS: dict[str, tuple[str, bool]] = {
    "Bubble Card": ("Clooos/Bubble-Card", True),   # 3.4.3: Jinja templates in name, icon, state_content and sub-buttons
}
STORES = {   # prefix -> install command, payload builder
    "marketplace": ("marketplace/repository/install", lambda rid, ver: {"repository": rid, **({"version": ver} if ver else {})}),
    "hacs": ("hacs/repository/download", lambda rid, ver: {"repository": rid, **({"version": ver} if ver else {})}),
}


def my_link(name: str) -> str:
    owner, repo = REPOS[name][0].split("/")
    return f"https://my.home-assistant.io/redirect/hacs_repository/?owner={owner}&repository={repo}&category=plugin"


def _handlers(hass: HomeAssistant) -> dict:
    """Home Assistant's table of websocket commands. It is private: when it is not a dict any more, there is no store and the cards are linked by hand."""
    h = hass.data.get("websocket_api")
    return h if isinstance(h, dict) else {}


def store(hass: HomeAssistant) -> str | None:
    handlers = _handlers(hass)
    for prefix, (cmd, _) in STORES.items():
        if f"{prefix}/repositories/list" in handlers and cmd in handlers:
            return prefix
    return None


def default_pick(names: list[str]) -> list[str]:
    """Required cards ticked, optional ones not."""
    return [n for n in names if REPOS.get(n, ("", False))[1]]


def resource_url(local_path: str, file_name: str) -> str | None:
    """/config/www/community/<dir> + <file>.js -> /local/community/<dir>/<file>.js (where the stores serve it)."""
    if not local_path or not file_name or "/www/" not in local_path:
        return None
    return "/local/" + local_path.split("/www/", 1)[1].strip("/") + "/" + file_name


class _Conn:
    """Just enough of a websocket ActiveConnection to call a command handler from Python."""

    def __init__(self, hass: HomeAssistant, user) -> None:
        self.hass = hass; self.user = user; self.subscriptions: dict = {}
        self.future: asyncio.Future = hass.loop.create_future()

    def context(self, msg): return Context(user_id=self.user.id)
    def send_result(self, msg_id, result=None):
        if not self.future.done(): self.future.set_result(result)
    def send_error(self, msg_id, code, message, *args, **kw):
        if not self.future.done(): self.future.set_exception(RuntimeError(f"{code}: {message}"))
    def async_handle_exception(self, msg, err):
        if not self.future.done(): self.future.set_exception(err)
    def send_message(self, *args, **kw): pass   # subscription events
    send_event = send_message


async def _installer(hass: HomeAssistant, user_id: str | None):
    """The user the store commands run as: the administrator who started the flow, else the owner, else any administrator."""
    users = await hass.auth.async_get_users()
    if user_id:
        u = next((u for u in users if u.id == user_id and u.is_admin), None)
        if u is not None: return u
    u = next((u for u in users if u.is_owner), None) or next((u for u in users if u.is_admin and not u.system_generated), None)
    if u is None: raise RuntimeError("no administrator account was found")
    return u


async def ws_call(hass: HomeAssistant, command: str, timeout: float = 300, user_id: str | None = None, **payload) -> Any:
    entry = _handlers(hass).get(command)
    try: handler, schema = entry
    except (TypeError, ValueError): raise RuntimeError("this Home Assistant version cannot install cards") from None
    conn = _Conn(hass, await _installer(hass, user_id))
    msg = {"id": 1, "type": command, **payload}
    handler(hass, conn, schema(msg) if schema not in (None, False) else msg)
    return await asyncio.wait_for(conn.future, timeout)


async def check_bubble_version(hass: HomeAssistant) -> None:
    """Check store metadata once at startup. Never change a shared installation."""
    prefix = store(hass)
    if not prefix: return
    try:
        repos = await ws_call(hass, f"{prefix}/repositories/list", categories=["plugin"], timeout=15)
        for repo in repos or []:
            if (repo.get("full_name") or "").lower() != REPOS["Bubble Card"][0].lower(): continue
            version = repo.get("installed_version")
            if repo.get("installed") and version and str(version).removeprefix("v") != BUBBLE_VERSION[1:]:
                _LOGGER.warning("Bubble Card %s is installed. YADASH supports %s. Check the card version if tiles or controls look wrong", version, BUBBLE_VERSION)
            break
    except Exception:  # noqa: BLE001 - optional check, the store may still be starting
        _LOGGER.debug("Could not check the Bubble Card version", exc_info=True)


async def async_install(hass: HomeAssistant, names: list[str], call=ws_call, prefix: str | None = None, user_id: str | None = None) -> dict[str, str]:
    """Install the picked cards. Returns name -> 'installed' | 'failed: <why>'. `call` / `prefix` are replaceable for tests."""
    out: dict[str, str] = {}
    prefix = prefix or store(hass)
    if prefix is None:
        return {n: "not installed: HACS is not set up" for n in names}
    cmd, payload = STORES[prefix]
    if user_id:   # the real call knows who started the flow; a replaced `call` (tests) keeps its own signature
        base = call; call = lambda h, c, **kw: base(h, c, user_id=user_id, **kw)
    try:
        repos = await call(hass, f"{prefix}/repositories/list", categories=["plugin"])
    except Exception as err:  # noqa: BLE001
        return {n: f"failed: {err}" for n in names}
    by = {(r.get("full_name") or "").lower(): r for r in repos or []}
    for n in names:
        r = by.get(REPOS[n][0].lower())
        if r is None:
            out[n] = "failed: not found in the store"; continue
        if r.get("installed"):
            out[n] = "installed"; continue
        try:
            version = BUBBLE_VERSION if n == "Bubble Card" else r.get("available_version")
            await call(hass, cmd, **payload(str(r["id"]), version))
            out[n] = "installed"
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("YADASH: installing %s failed: %s", n, err)
            out[n] = f"failed: {err}"
    if any(v == "installed" for v in out.values()):
        await _ensure_resources(hass, prefix, [n for n, v in out.items() if v == "installed"], call)
    return out


async def _ensure_resources(hass: HomeAssistant, prefix: str, names: list[str], call) -> None:
    """The stores add the dashboard resource on install; add it here only when it is missing (no duplicates)."""
    try:
        from homeassistant.components.lovelace.const import LOVELACE_DATA
        res = getattr(hass.data.get(LOVELACE_DATA), "resources", None)
        if res is None or not hasattr(res, "async_create_item"):
            return   # YAML resources: the user adds them
        await res.async_get_info()
        have = [str(i.get("url", "")).split("?")[0].lower() for i in res.async_items()]
        repos = {(r.get("full_name") or "").lower(): r for r in await call(hass, f"{prefix}/repositories/list", categories=["plugin"]) or []}
        for n in names:
            r = repos.get(REPOS[n][0].lower()) or {}
            url = resource_url(r.get("local_path", ""), r.get("file_name", ""))
            if url and url.lower() not in have:
                await res.async_create_item({"res_type": "module", "url": url + "?v=" + str(r.get("installed_version") or "1")})
                have.append(url.lower())
    except Exception:  # noqa: BLE001
        _LOGGER.warning("YADASH: could not check the dashboard resources", exc_info=True)


class CardsFlowMixin:
    """Flow steps: cards_pick -> cards_install (progress) -> cards_done. The host flow sets self.cards_missing and
    implements _cards_back() (where to go afterwards)."""
    cards_missing: list[str]
    cards_task: asyncio.Task | None = None
    cards_result: dict[str, str] | None = None
    cards_final = False   # True when the card flow is the whole flow (Repairs): its last form says Submit, else Next

    async def async_step_cards_pick(self, user_input=None):
        import voluptuous as vol
        from homeassistant.helpers import selector as sel
        names = [n for n in self.cards_missing if n in REPOS]
        st = store(self.hass)
        if user_input is not None:
            pick = [n for n in user_input.get("cards") or [] if n in names]
            if not pick or st is None:
                return await self._cards_back()
            self.cards_pick = pick
            return await self.async_step_cards_install()
        links = "\n".join("- %s (%s): %s" % (n, REPOS[n][0], my_link(n)) for n in names)
        if st is None:
            return self.async_show_form(step_id="cards_pick", data_schema=vol.Schema({}), description_placeholders={
                "intro": "Install these from HACS (Frontend), then reload the browser. Each link opens the card in HACS:", "links": links},
                last_step=self.cards_final)
        opts = [{"value": n, "label": "%s (%s)" % (n, "needed" if REPOS[n][1] else "optional")} for n in names]
        return self.async_show_form(step_id="cards_pick", data_schema=vol.Schema({
            vol.Optional("cards", default=default_pick(names)): sel.SelectSelector(sel.SelectSelectorConfig(options=opts, multiple=True, mode=sel.SelectSelectorMode.LIST))}),
            last_step=False, description_placeholders={"intro": "Ticked cards are installed from the %s now. Optional ones are only installed when you tick them." % ("Marketplace" if st == "marketplace" else "HACS"), "links": links})

    async def async_step_cards_install(self, user_input=None):
        if self.cards_task is None:
            self.cards_task = self.hass.async_create_task(async_install(self.hass, self.cards_pick, user_id=(self.context or {}).get("user_id")))
        if not self.cards_task.done():
            return self.async_show_progress(step_id="cards_install", progress_action="install", progress_task=self.cards_task,
                                            description_placeholders={"cards": ", ".join(self.cards_pick)})
        try:
            self.cards_result = self.cards_task.result()
        except Exception as err:  # noqa: BLE001
            self.cards_result = {n: f"failed: {err}" for n in self.cards_pick}
        self.cards_task = None
        return self.async_show_progress_done(next_step_id="cards_done")

    async def async_step_cards_done(self, user_input=None):
        import voluptuous as vol
        if user_input is not None:
            return await self._cards_back()
        lines = []
        for n, v in (self.cards_result or {}).items():
            lines.append("- %s: installed" % n if v == "installed" else "- %s: not installed (%s). Install it by hand: %s" % (n, v.removeprefix("failed: "), my_link(n)))
        ok = any(v == "installed" for v in (self.cards_result or {}).values())
        return self.async_show_form(step_id="cards_done", data_schema=vol.Schema({}), description_placeholders={
            "result": "\n".join(lines), "reload": "Reload the browser (or restart the app) to load the new cards." if ok else ""},
            last_step=self.cards_final)
