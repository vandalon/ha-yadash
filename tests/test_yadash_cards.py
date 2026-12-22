"""YADASH community-card installer: pure helpers + a dry run against a fake store (no Home Assistant needed)."""
import asyncio
import importlib.util
import sys
import types
from unittest import mock
from pathlib import Path

import pytest

for n in ("homeassistant", "homeassistant.core"):
    sys.modules.setdefault(n, types.ModuleType(n))
sys.modules["homeassistant.core"].Context = lambda **kw: kw
sys.modules["homeassistant.core"].HomeAssistant = object
spec = importlib.util.spec_from_file_location("hd_cards", Path(__file__).parent.parent / "custom_components" / "yadash" / "cards_install.py")
ci = importlib.util.module_from_spec(spec); spec.loader.exec_module(ci)


class FakeResources:
    def __init__(self, urls): self.items = [{"url": u} for u in urls]; self.created = []
    async def async_get_info(self): return {}
    def async_items(self): return self.items
    async def async_create_item(self, d): self.created.append(d["url"]); self.items.append({"url": d["url"]})


def store_list(installed=()):
    return [{"id": "1", "full_name": "Clooos/Bubble-Card", "installed": "Bubble Card" in installed, "available_version": "v5", "local_path": "/config/www/community/Bubble-Card", "file_name": "bubble-card.js", "installed_version": "v5"},
            {"id": "2", "full_name": "someone/other-card", "installed": False, "available_version": "v1", "local_path": "/config/www/community/other-card", "file_name": "other-card.js", "installed_version": "v1"}]


def test_links_defaults_urls():
    assert ci.my_link("Bubble Card") == "https://my.home-assistant.io/redirect/hacs_repository/?owner=Clooos&repository=Bubble-Card&category=plugin"
    with mock.patch.dict(ci.REPOS, {"Other card": ("someone/other-card", False)}):   # Bubble Card is the only card YADASH offers: a made-up optional one
        assert ci.default_pick(["Bubble Card", "Other card"]) == ["Bubble Card"]   # optional unticked
    assert list(ci.REPOS) == ["Bubble Card"]
    assert not any(w in "".join(ci.REPOS) for w in ("Scrypted", "Vehicle", "Xiaomi"))   # custom-only cards of this house are never offered
    assert ci.resource_url("/config/www/community/Bubble-Card", "bubble-card.js") == "/local/community/Bubble-Card/bubble-card.js"
    assert ci.resource_url("", "x.js") is None


def test_install_dry_run():
    calls = []
    async def call(hass, cmd, **kw):
        calls.append((cmd, kw))
        if cmd.endswith("/list"): return store_list()
        if kw.get("repository") == "2": raise RuntimeError("download failed")
        return None
    res = FakeResources(["/local/community/Bubble-Card/bubble-card.js?v=1"])   # the store registered Bubble Card itself
    hass = types.SimpleNamespace(data={"lovelace": types.SimpleNamespace(resources=res)})
    sys.modules.setdefault("homeassistant.components", types.ModuleType("homeassistant.components"))
    lc = types.ModuleType("homeassistant.components.lovelace"); lcc = types.ModuleType("homeassistant.components.lovelace.const"); lcc.LOVELACE_DATA = "lovelace"
    sys.modules["homeassistant.components.lovelace"] = lc; sys.modules["homeassistant.components.lovelace.const"] = lcc
    with mock.patch.dict(ci.REPOS, {"Other card": ("someone/other-card", False)}):
        out = asyncio.run(ci.async_install(hass, ["Bubble Card", "Other card"], call=call, prefix="marketplace"))
    assert out["Bubble Card"] == "installed" and out["Other card"].startswith("failed")
    assert ("marketplace/repository/install", {"repository": "1", "version": "v3.4.3"}) in calls
    assert res.created == []   # Bubble Card's resource already there: no duplicate
    res2 = FakeResources([]); hass.data["lovelace"].resources = res2
    asyncio.run(ci.async_install(hass, ["Bubble Card"], call=call, prefix="marketplace"))
    assert res2.created == ["/local/community/Bubble-Card/bubble-card.js?v=v5"]   # missing resource added once
    already = asyncio.run(ci.async_install(hass, ["Bubble Card"], call=lambda h, c, **k: _ret(store_list(("Bubble Card",))) if c.endswith("/list") else _boom(), prefix="marketplace"))
    assert already == {"Bubble Card": "installed"}   # nothing to do when already installed


@pytest.mark.parametrize("recheck", ["installed", "missing", "error"])
def test_install_timeout_checks_store_before_reporting_failure(monkeypatch, recheck):
    resources = FakeResources([])
    hass = types.SimpleNamespace(data={"lovelace": types.SimpleNamespace(resources=resources)})
    const = types.ModuleType("homeassistant.components.lovelace.const")
    const.LOVELACE_DATA = "lovelace"
    monkeypatch.setitem(sys.modules, const.__name__, const)
    calls = []

    async def call(hass, cmd, **kwargs):
        calls.append((cmd, kwargs))
        if cmd.endswith("/install"):
            raise TimeoutError("download reply timed out")
        if len(calls) == 1:
            return store_list()
        if recheck == "error":
            raise RuntimeError("store unavailable")
        return store_list(("Bubble Card",) if recheck == "installed" else ())

    out = asyncio.run(ci.async_install(hass, ["Bubble Card"], call=call, prefix="marketplace"))
    assert calls[:3] == [
        ("marketplace/repositories/list", {"categories": ["plugin"]}),
        ("marketplace/repository/install", {"repository": "1", "version": ci.BUBBLE_VERSION}),
        ("marketplace/repositories/list", {"categories": ["plugin"], "timeout": 15}),
    ]
    if recheck == "installed":
        assert out == {"Bubble Card": "installed"}
        assert resources.created == ["/local/community/Bubble-Card/bubble-card.js?v=v5"]
    else:
        message = out["Bubble Card"]
        assert message.startswith("failed: Installing")
        assert ("Checking Marketplace again" in message) == (recheck == "error")
        assert resources.created == []
        assert len(calls) == 3


async def _ret(v): return v
async def _boom(): raise AssertionError("must not install")


def test_no_store():
    hass = types.SimpleNamespace(data={"websocket_api": {}})
    assert ci.store(hass) is None
    assert asyncio.run(ci.async_install(hass, ["Bubble Card"])) == {"Bubble Card": "not installed: HACS is not set up"}
    hass.data["websocket_api"] = {"marketplace/repositories/list": 1, "marketplace/repository/install": 1}
    assert ci.store(hass) == "marketplace"


def test_generic_vacuum_card_has_editor_and_standard_services():
    from pathlib import Path
    js = (Path(__file__).parent.parent / "custom_components/yadash/frontend/yadash-vacuum-card.js").read_text()
    for needle in ("getConfigElement", "customCards", "yadash-vacuum-card-editor", "return_to_base", "set_fan_speed", "locate"):
        assert needle in js


def _auth(users):
    async def get(): return users
    return types.SimpleNamespace(async_get_users=get)


def _u(i, owner=False, admin=True, system=False): return types.SimpleNamespace(id=i, is_owner=owner, is_admin=admin, system_generated=system)


def test_store_commands_are_looked_up_defensively():
    # the table is private to Home Assistant: a different type, a missing command or a changed entry must end in a clear error, not a crash
    assert ci.store(types.SimpleNamespace(data={"websocket_api": None})) is None
    hass = types.SimpleNamespace(data={"websocket_api": {"hacs/repositories/list": ("h", None), "hacs/repository/download": "not a pair"}}, auth=_auth([_u("a", owner=True)]))
    for cmd in ("hacs/repository/download", "hacs/other"):
        try: asyncio.run(ci.ws_call(hass, cmd)); assert False
        except RuntimeError as e: assert "cannot install cards" in str(e)
    out = asyncio.run(ci.async_install(types.SimpleNamespace(data={"websocket_api": {}}), ["Bubble Card"], prefix="hacs"))
    assert out["Bubble Card"].startswith("failed: ") and "cannot install cards" in out["Bubble Card"]   # no exception, a message per card (the wizard shows the manual link)


def test_installer_user():
    both = [_u("sys", admin=True, system=True), _u("adm"), _u("own", owner=True), _u("plain", admin=False)]
    run = lambda users, uid=None: asyncio.run(ci._installer(types.SimpleNamespace(auth=_auth(users)), uid))
    assert run(both, "adm").id == "adm"        # the administrator who started the flow
    assert run(both, "plain").id == "own"      # a non-administrator is never used
    assert run(both).id == "own"
    assert run([_u("sys", system=True), _u("plain", admin=False)] + [_u("adm")]).id == "adm"
    try: run([_u("plain", admin=False)]); assert False
    except RuntimeError as e: assert "administrator" in str(e)


def test_install_reports_a_missing_lovelace_resource(monkeypatch):
    class BrokenResources(FakeResources):
        async def async_create_item(self, item):
            raise RuntimeError("Resource storage is unavailable")

    monkeypatch.setitem(sys.modules, "homeassistant.components.lovelace.const", types.SimpleNamespace(LOVELACE_DATA="lovelace"))
    hass = types.SimpleNamespace(data={"lovelace": types.SimpleNamespace(resources=BrokenResources([]))})

    async def call(hass, command, **kwargs):
        return store_list(("Bubble Card",))

    out = asyncio.run(ci.async_install(hass, ["Bubble Card"], call=call, prefix="marketplace"))
    assert out["Bubble Card"].startswith("installed: failed: Registering the dashboard resource")
