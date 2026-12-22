"""Backend regressions with synthetic players and no device connections."""
import asyncio
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock, MagicMock

import ha_stub


def test_channel_scan_keeps_identically_named_channels_and_stops_at_the_right_number():
    mod = ha_stub.load("custom_components.yadash.cards.webos_pointer.channels")
    readings = iter([("News", "1"), ("News", "19"), ("Sports", "21"), ("News", "80"), ("News", "1")])
    step = AsyncMock()

    async def read():
        return next(readings)

    result = asyncio.run(mod.zap_scan(step, read, until=("News", "80")))
    assert result == [("News", "1"), ("News", "19"), ("Sports", "21"), ("News", "80")]
    assert step.await_count == 3


def test_failed_channel_scan_restores_the_original_app(monkeypatch):
    mod = ha_stub.load("custom_components.yadash.cards.webos_pointer", websocket_handlers=True)
    services, commands, tasks = {}, {}, []
    entity = "media_player.demo"
    state = NS(state="on", attributes={"app_id": "original"})

    async def call(domain, service, data, **kwargs):
        if domain == "webostv" and service == "command":
            state.attributes["app_id"] = data["payload"]["id"]

    async def no_wait(_):
        return None

    service = AsyncMock(side_effect=call)
    hass = NS(states={entity: state}, services=NS(async_register=lambda _, name, handler, **kw: services.update({name: handler}), async_call=service),
              async_create_background_task=lambda work, name: tasks.append(work))
    monkeypatch.setattr(mod, "asyncio", NS(sleep=no_wait))
    monkeypatch.setattr(mod, "HomeAssistantError", RuntimeError)
    monkeypatch.setattr(mod, "_client", lambda *args: NS(tv_state=NS(channels=[], current_channel={})))
    monkeypatch.setattr(mod, "Store", MagicMock(return_value=NS(async_load=AsyncMock(return_value={}), async_delay_save=MagicMock())))
    monkeypatch.setattr(mod, "async_serve", AsyncMock())
    monkeypatch.setattr(mod.websocket_api, "async_register_command", lambda _, handler: commands.update({handler.__name__: handler}))

    async def run():
        await mod.async_setup_backend(hass)
        await services["webos_scan_channels"](NS(data={"entity_id": entity}))
        await tasks.pop()
        connection = NS(send_result=MagicMock())
        await commands["ws_scan"](hass, connection, {"entity_id": entity, "id": 1, "action": "status"})
        return connection.send_result.call_args.args[1]

    status = asyncio.run(run())
    assert status == {"running": False, "found": 0, "error": "The TV shows no channel (no signal or no channels)"}
    launches = [c.args[2]["payload"]["id"] for c in service.await_args_list if c.args[:2] == ("webostv", "command")]
    assert launches == [mod.LIVE_TV_APP_ID, "original"]


def test_apple_icon_lookup_distinguishes_failure_from_a_known_miss():
    mod = ha_stub.load("custom_components.yadash.cards.apple_tv_remote.icons")
    app = "org.demo.app"
    cache = {}

    class Response:
        def __init__(self, status, result):
            self.status, self.result = status, result

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return None

        async def json(self, **kw):
            return self.result

    session = NS(get=MagicMock(side_effect=[OSError("offline"), Response(429, {}), Response(200, {"results": []})]))
    assert asyncio.run(mod.lookup_icons(session, [app], "us", cache)) == {}
    assert asyncio.run(mod.lookup_icons(session, [app], "us", cache)) == {}
    assert asyncio.run(mod.lookup_icons(session, [app], "us", cache)) == {app: None}
    assert asyncio.run(mod.lookup_icons(session, [app], "us", cache)) == {app: None}
    assert session.get.call_count == 3
