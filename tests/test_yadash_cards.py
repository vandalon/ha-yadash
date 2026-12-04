"""YADASH community-card installer: pure helpers + a dry run against a fake store (no Home Assistant needed)."""
import asyncio
import importlib.util
import sys
import types
from pathlib import Path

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
    return [{"id": "1", "full_name": "piitaya/lovelace-mushroom", "installed": "Mushroom" in installed, "available_version": "v5", "local_path": "/config/www/community/lovelace-mushroom", "file_name": "mushroom.js", "installed_version": "v5"},
            {"id": "2", "full_name": "RomRider/apexcharts-card", "installed": False, "available_version": "v3", "local_path": "/config/www/community/apexcharts-card", "file_name": "apexcharts-card.js", "installed_version": "v3"}]


def test_links_defaults_urls():
    assert ci.my_link("ApexCharts Card") == "https://my.home-assistant.io/redirect/hacs_repository/?owner=RomRider&repository=apexcharts-card&category=plugin"
    assert ci.default_pick(["Mushroom", "Hue icons", "ApexCharts Card"]) == ["Mushroom"]   # optional unticked (ApexCharts: no longer used by YADASH)
    assert not any(w in "".join(ci.REPOS) for w in ("Scrypted", "Vehicle", "Xiaomi"))   # custom-only cards of this house are never offered
    assert ci.resource_url("/config/www/community/apexcharts-card", "apexcharts-card.js") == "/local/community/apexcharts-card/apexcharts-card.js"
    assert ci.resource_url("", "x.js") is None


def test_install_dry_run():
    calls = []
    async def call(hass, cmd, **kw):
        calls.append((cmd, kw))
        if cmd.endswith("/list"): return store_list()
        if kw.get("repository") == "2": raise RuntimeError("download failed")
        return None
    res = FakeResources(["/local/community/lovelace-mushroom/mushroom.js?v=1"])   # the store registered Mushroom itself
    hass = types.SimpleNamespace(data={"lovelace": types.SimpleNamespace(resources=res)})
    sys.modules.setdefault("homeassistant.components", types.ModuleType("homeassistant.components"))
    lc = types.ModuleType("homeassistant.components.lovelace"); lcc = types.ModuleType("homeassistant.components.lovelace.const"); lcc.LOVELACE_DATA = "lovelace"
    sys.modules["homeassistant.components.lovelace"] = lc; sys.modules["homeassistant.components.lovelace.const"] = lcc
    out = asyncio.run(ci.async_install(hass, ["Mushroom", "ApexCharts Card"], call=call, prefix="marketplace"))
    assert out["Mushroom"] == "installed" and out["ApexCharts Card"].startswith("failed")
    assert ("marketplace/repository/install", {"repository": "1", "version": "v5"}) in calls
    assert res.created == []   # Mushroom's resource already there: no duplicate
    res2 = FakeResources([]); hass.data["lovelace"].resources = res2
    asyncio.run(ci.async_install(hass, ["Mushroom"], call=call, prefix="marketplace"))
    assert res2.created == ["/local/community/lovelace-mushroom/mushroom.js?v=v5"]   # missing resource added once
    already = asyncio.run(ci.async_install(hass, ["Mushroom"], call=lambda h, c, **k: _ret(store_list(("Mushroom",))) if c.endswith("/list") else _boom(), prefix="marketplace"))
    assert already == {"Mushroom": "installed"}   # nothing to do when already installed


async def _ret(v): return v
async def _boom(): raise AssertionError("must not install")


def test_no_store():
    hass = types.SimpleNamespace(data={"websocket_api": {}})
    assert ci.store(hass) is None
    assert asyncio.run(ci.async_install(hass, ["Mushroom"])) == {"Mushroom": "not installed: HACS is not set up"}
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
    out = asyncio.run(ci.async_install(types.SimpleNamespace(data={"websocket_api": {}}), ["Mushroom"], prefix="hacs"))
    assert out["Mushroom"].startswith("failed: ") and "cannot install cards" in out["Mushroom"]   # no exception, a message per card (the wizard shows the manual link)


def test_installer_user():
    both = [_u("sys", admin=True, system=True), _u("adm"), _u("own", owner=True), _u("plain", admin=False)]
    run = lambda users, uid=None: asyncio.run(ci._installer(types.SimpleNamespace(auth=_auth(users)), uid))
    assert run(both, "adm").id == "adm"        # the administrator who started the flow
    assert run(both, "plain").id == "own"      # a non-administrator is never used
    assert run(both).id == "own"
    assert run([_u("sys", system=True), _u("plain", admin=False)] + [_u("adm")]).id == "adm"
    try: run([_u("plain", admin=False)]); assert False
    except RuntimeError as e: assert "administrator" in str(e)
