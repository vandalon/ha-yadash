"""Backend regressions with synthetic players and no device connections."""
import asyncio
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock, MagicMock

import pytest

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


@pytest.mark.parametrize("scenario", ["no_signal", "queued_stop", "stop_during_launch", "failed_launch"])
def test_channel_scan_cancellation_and_restoration(monkeypatch, scenario):
    mod = ha_stub.load("custom_components.yadash.cards.webos_pointer", websocket_handlers=True)
    services, commands, tasks = {}, {}, []
    entity = "media_player.demo"
    state = NS(state="on", attributes={"app_id": "original"})

    connection = NS(send_result=MagicMock())

    async def action(name):
        await commands["ws_scan"](hass, connection, {"entity_id": entity, "id": 1, "action": name})
        return connection.send_result.call_args.args[1]

    async def call(domain, service, data, **kwargs):
        if domain == "webostv" and service == "command":
            state.attributes["app_id"] = data["payload"]["id"]
            if state.attributes["app_id"] != "original":
                if scenario == "stop_during_launch":
                    await action("stop")
                if scenario == "failed_launch":
                    raise RuntimeError("launch failed")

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
        if scenario == "queued_stop":
            state.state = "off"
            assert (await action("start"))["running"]
            state.state = "on"
            await action("stop")
        await tasks.pop()
        return await action("status")

    status = asyncio.run(run())
    assert not status["running"] and status["found"] == 0
    if scenario == "queued_stop":
        service.assert_not_called()
        return
    if scenario == "no_signal":
        assert status["error"] == "The TV shows no channel (no signal or no channels)"
    if scenario == "stop_during_launch":
        assert not status["error"] and service.await_count == 2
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


def test_apple_icon_retry_flag_only_for_transient_failures(monkeypatch, tmp_path):
    import sys

    mod = ha_stub.load("custom_components.yadash.cards.apple_tv_remote", websocket_handlers=True)
    commands = {}
    app = NS(name="Demo", identifier="org.demo.app")
    monkeypatch.setitem(sys.modules, "homeassistant.helpers.aiohttp_client", NS(async_get_clientsession=lambda _: None))
    monkeypatch.setitem(sys.modules, mod.__name__ + ".icons", NS(wanted=lambda *_: True))
    atv = NS(apps=NS(app_list=AsyncMock(return_value=[app])))
    registry = NS(async_get=lambda _: NS(platform="apple_tv", config_entry_id="tv"))
    monkeypatch.setattr(mod.er, "async_get", lambda _: registry)
    monkeypatch.setattr(mod, "lookup_icons", AsyncMock(side_effect=[{}, {app.identifier: None}]))
    monkeypatch.setattr(mod, "async_serve", AsyncMock())
    monkeypatch.setattr(mod.websocket_api, "require_admin", lambda f: f)
    monkeypatch.setattr(mod.websocket_api, "async_register_command", lambda _, f: commands.update({f.__name__: f}))

    async def execute(fn, *args):
        return fn(*args)

    hass = NS(config=NS(country="NL", path=lambda _: str(tmp_path)), async_add_executor_job=execute,
              config_entries=NS(async_get_entry=lambda _: NS(runtime_data=NS(atv=atv))),
              http=NS(async_register_static_paths=AsyncMock()))

    async def run():
        await mod.async_setup_backend(hass)
        conn = MagicMock()
        for retry in (True, False, False):
            await commands["ws_app_icons"](hass, conn, {"id": 1, "entity_id": "media_player.tv", "apple": False})
            assert conn.send_result.call_args.args[1]["retry"] is retry
        assert mod.lookup_icons.await_count == 2

    asyncio.run(run())


def test_intercom_limits_decoder_protocols_and_keeps_recent_clips(monkeypatch):
    mod = ha_stub.load("custom_components.yadash.cards.tts_pill.intercom")
    proc = NS(returncode=0, communicate=AsyncMock(return_value=(b"mp3", b"")))
    spawn = AsyncMock(return_value=proc)
    monkeypatch.setattr(mod, "_ffmpeg", lambda _: "ffmpeg")
    monkeypatch.setattr(mod.asyncio, "create_subprocess_exec", spawn)
    monkeypatch.setattr(mod, "MAX_CLIPS", 2)
    monkeypatch.setattr(mod, "MAX_CLIP_BYTES", 5)

    async def executor(fn, *args):
        return fn(*args)

    assert asyncio.run(mod._to_mp3(NS(async_add_executor_job=executor), b"audio", "wav")) == b"mp3"
    args = spawn.await_args.args
    assert args[args.index("-i") - 4:args.index("-i")] == ("-f", "wav", "-protocol_whitelist", "file")
    for name in ("one", "two", "three"):
        mod._store_clip(name, "audio/wav", b"ab")
    assert list(mod.CLIPS) == ["two", "three"]
    mod._store_clip("four", "audio/wav", b"abcd")
    assert list(mod.CLIPS) == ["four"]


def test_webos_pointer_coordinates_are_bounded():
    mod = ha_stub.load("custom_components.yadash.cards.webos_pointer")
    assert mod.XY({"dx": 2000, "dy": -2000}) == {"dx": 2000, "dy": -2000}
    assert mod._bounded_move(2100) == 2000
    with pytest.raises(mod.vol.Invalid):
        mod.XY({"dx": 2001, "dy": 0})
