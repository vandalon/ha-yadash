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


@pytest.mark.parametrize("scenario", ["complete", "no_signal", "queued_stop", "stop_during_launch", "failed_launch"])
def test_channel_scan_cancellation_and_restoration(monkeypatch, scenario):
    mod = ha_stub.load("custom_components.yadash.cards.webos_pointer", websocket_handlers=True)
    services, commands, tasks = {}, {}, []
    entity = "media_player.demo"
    state = NS(state="on", attributes={"app_id": "original"})

    current = {}
    def tune(number):
        state.attributes["media_title"] = "News" if number < 3 else "Sports"
        current.update(channelName=state.attributes["media_title"], channelNumber=number)
    if scenario == "complete":
        state.attributes["app_id"] = mod.LIVE_TV_APP_ID
        tune(2)

    connection = NS(send_result=MagicMock())

    async def action(name):
        await commands["ws_scan"](hass, connection, {"entity_id": entity, "id": 1, "action": name})
        return connection.send_result.call_args.args[1]

    async def call(domain, service, data, **kwargs):
        assert data["entity_id"] == entity
        if (domain, service) == ("webostv", "command"):
            command = data["command"]
            if command in (mod.GET_CHANNEL_LIST, mod.GET_CURRENT_CHANNEL):
                assert kwargs["blocking"] and kwargs["return_response"]
                result = {"channelList": []} if command == mod.GET_CHANNEL_LIST else current.copy()
                return {entity: result}
            assert command == "system.launcher/launch"
            state.attributes["app_id"] = data["payload"]["id"]
            if state.attributes["app_id"] != "original":
                if scenario == "stop_during_launch":
                    await action("stop")
                if scenario == "failed_launch":
                    raise RuntimeError("launch failed")
            return
        if scenario == "complete":
            if service == "play_media":
                tune(int(data["media_content_id"]))
            elif service == "button":
                tune(3 if data["button"] == "CHANNELDOWN" else current["channelNumber"] + 1)

    async def no_wait(_):
        return None

    service = AsyncMock(side_effect=call)
    hass = NS(states={entity: state}, services=NS(async_register=lambda _, name, handler, **kw: services.update({name: handler}), async_call=service),
              async_create_background_task=lambda work, name: tasks.append(work))
    monkeypatch.setattr(mod, "asyncio", NS(sleep=no_wait))
    monkeypatch.setattr(mod, "HomeAssistantError", RuntimeError)
    registry = NS(async_get={entity: NS(entity_id=entity, platform="webostv", domain="media_player")}.get)
    monkeypatch.setattr(mod.resolve_tv.__globals__["er"], "async_get", lambda _: registry)
    monkeypatch.setattr(mod, "async_register_admin_service", lambda _, domain, name, handler, **kw: services.update({name: handler}))
    monkeypatch.setattr(mod, "Store", MagicMock(return_value=NS(async_load=AsyncMock(return_value={}), async_delay_save=MagicMock())))
    monkeypatch.setattr(mod, "async_serve", AsyncMock())
    monkeypatch.setattr(mod.websocket_api, "require_admin", lambda f: f)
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
    if scenario == "complete":
        assert not status["running"] and status["found"] == 3 and not status["error"]
        assert current["channelNumber"] == 2
        return
    assert not status["running"] and status["found"] == 0
    if scenario == "queued_stop":
        service.assert_not_called()
        return
    if scenario == "no_signal":
        assert status["error"] == "The TV shows no channel (no signal or no channels)"
    if scenario == "stop_during_launch":
        assert not status["error"]
        assert all(c.args[:2] == ("webostv", "command") for c in service.await_args_list)
    launches = [c.args[2]["payload"]["id"] for c in service.await_args_list
                if c.args[:2] == ("webostv", "command") and c.args[2]["command"] == "system.launcher/launch"]
    assert launches == [mod.LIVE_TV_APP_ID, "original"]
    assert state.attributes["app_id"] == "original"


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

    miss = Response(200, {"results": []})
    session = NS(get=MagicMock(side_effect=[OSError("offline"), Response(429, {}), miss, miss]))
    assert asyncio.run(mod.lookup_icons(session, [app], "us", cache)) == {}
    assert asyncio.run(mod.lookup_icons(session, [app], "us", cache)) == {}
    assert asyncio.run(mod.lookup_icons(session, [app], "us", cache)) == {app: None}
    assert asyncio.run(mod.lookup_icons(session, [app], "us", cache)) == {app: None}
    assert session.get.call_count == 4


def test_apple_icon_lookup_only_accepts_the_exact_bundle_id():
    mod = ha_stub.load("custom_components.yadash.cards.apple_tv_remote.icons")
    app = "org.demo.app"
    wrong = {"bundleId": "org.demo.other", "artworkUrl512": "https://example.invalid/wrong/512x512bb.jpg"}
    exact = {"bundleId": app, "artworkUrl512": "https://example.invalid/exact/512x512bb.jpg"}

    def response(results):
        resp = NS(status=200, json=AsyncMock(return_value={"results": results}))
        return MagicMock(__aenter__=AsyncMock(return_value=resp))

    session = NS(get=MagicMock(side_effect=[response([wrong]), response([wrong, exact])]))

    def lookup():
        return asyncio.run(mod.lookup_icons(session, [app], "nl", {}))

    assert lookup() == {app: "https://example.invalid/exact/400x240bb.jpg"}
    assert [call.kwargs["params"] for call in session.get.call_args_list] == [
        {"bundleId": app, "country": "nl", "entity": "tvSoftware"}, {"bundleId": app, "country": "nl"},
    ]

    session.get.reset_mock()
    session.get.side_effect = [response([exact])]
    assert lookup() == {app: "https://example.invalid/exact/400x240bb.jpg"}
    assert session.get.call_count == 1

    session.get.side_effect = [response([]), OSError("offline")]
    cache = {}
    assert asyncio.run(mod.lookup_icons(session, [app], "nl", cache)) == cache == {}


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


def test_apple_tv_prefers_matching_device_and_never_matches_two_empty_entries():
    logic = ha_stub.load("custom_components.yadash.cards.apple_tv_remote.logic")
    rows = [dict(entity_id="media_player.a", platform="apple_tv", device_id="a"),
            dict(entity_id="binary_sensor.b_keyboard_focus", platform="apple_tv", device_id="b")]
    assert logic.keyboard_sensor(rows, "media_player.a") is None
    rows.append(dict(entity_id="binary_sensor.a", platform="apple_tv", device_id="a", translation_key="keyboard_focus"))
    for row in rows:
        row["config_entry_id"] = "shared"
    assert logic.keyboard_sensor(rows, "media_player.a") == "binary_sensor.a"
    assert logic.sibling(rows, "media_player.a", "binary_sensor") == "binary_sensor.a"


def test_channel_sort_zero_and_missing_numbers_are_distinct():
    mod = ha_stub.load("custom_components.yadash.cards.webos_pointer.channels")
    rows = [{"number": n} for n in ("", "NaN", 1, "1,5", 0, "inf", "2")]
    assert [r["number"] for r in mod.sort_by_number(rows)] == [0, 1, "1,5", "2", "", "NaN", "inf"]


def test_camera_can_still_send_fresh_image_when_cache_write_fails(monkeypatch, tmp_path):
    mod = ha_stub.load("custom_components.yadash.cards.camera_tools.views", websocket_handlers=True)
    async def execute(fn, *args):
        return fn(*args)
    camera = "camera.front"
    hass = NS(states={camera: True}, async_add_executor_job=execute)
    view = mod.SnapshotView(hass, str(tmp_path))
    request = MagicMock(query={})
    request.get.return_value = NS(is_admin=True)
    monkeypatch.setattr(mod, "async_get_image", AsyncMock(return_value=NS(content=b"fixture")))
    monkeypatch.setattr(mod, "check_image", lambda b: None)
    monkeypatch.setattr(mod, "write_cache", MagicMock(side_effect=OSError("disk full")))
    response = asyncio.run(view.get(request, camera))
    assert response.headers["X-Snapshot-Source"] == "fresh" and response.body == b"fixture"


def test_webos_channel_zero_and_exact_pointer_steps(monkeypatch):
    mod = ha_stub.load("custom_components.yadash.cards.webos_pointer", websocket_handlers=True)
    entity = "media_player.tv"
    commands, services, tasks = {}, {}, []
    socket = NS(closed=False, send_str=AsyncMock())
    url = "ws://lg-fixture.test/pointer"
    session = NS(ws_connect=AsyncMock(return_value=socket))
    payloads = {mod.GET_CHANNEL_LIST: {"channelList": [{"channelName": "Zero", "channelNumber": 0}]},
                "com.webos.service.networkinput/getPointerInputSocket": {"socketPath": url}}

    async def call_service(domain, service, data, *, blocking, return_response, context):
        assert (domain, service, data["entity_id"]) == ("webostv", "command", entity)
        assert blocking and return_response and context.user_id == "viewer"
        return {entity: payloads[data["command"]]}

    def background(work, name):
        if name == "webos_pointer pump":
            tasks.append(asyncio.create_task(work))
            return tasks[-1]
        assert name == f"webos_pointer socket {entity}"
        work.close()  # The synthetic socket never closes or emits events during this test.

    hass = NS(services=NS(async_register=lambda _, key, f, **kw: services.update({key: f}), async_call=call_service),
              async_create_background_task=background)
    registry = NS(async_get={entity: NS(entity_id=entity, platform="webostv", domain="media_player")}.get)
    monkeypatch.setattr(mod.resolve_tv.__globals__["er"], "async_get", lambda _: registry)
    monkeypatch.setitem(mod.PointerSocket.send.__globals__, "async_get_clientsession", lambda _: session)
    monkeypatch.setattr(mod, "Context", NS)
    monkeypatch.setattr(mod, "async_register_admin_service", lambda _, domain, key, f, **kw: services.update({key: f}))
    stored = {entity: {"channels": [{"name": "Zero", "number": 0}]}}
    monkeypatch.setattr(mod, "Store", MagicMock(return_value=NS(async_load=AsyncMock(return_value=stored), async_delay_save=MagicMock())))
    monkeypatch.setattr(mod, "async_serve", AsyncMock())
    monkeypatch.setattr(mod.websocket_api, "require_admin", lambda f: f)
    monkeypatch.setattr(mod.websocket_api, "async_register_command", lambda _, f: commands.update({f.__name__: f}))
    connection = MagicMock()
    connection.user.id = "viewer"
    connection.user.permissions.check_entity.return_value = True
    msg = {"entity_id": entity, "id": 1}

    async def run():
        await mod.async_setup_backend(hass)
        await commands["ws_channels"](hass, connection, msg)
        result = connection.send_result.call_args.args[1]
        assert result["tv_channels"][0]["number"] == result["list"][0]["number"] == "0"
        await commands["ws_set_channels"](hass, connection, dict(msg, list=[{"name": "One", "number": "1"}, {"name": "Zero", "number": 0}]))
        await commands["ws_sort"](hass, connection, msg)
        assert connection.send_result.call_args.args[1]["list"][0]["number"] == "0"
        await services["webos_sort_channels"](NS(data={}))
        await services["webos_clear_channels"](NS(data=msg))
        await commands["ws_channels"](hass, connection, msg)
        assert not connection.send_result.call_args.args[1]["list"]
        commands["ws_side"](hass, connection, msg)
        await commands["ws_click"](hass, connection, msg)
        socket.send_str.assert_awaited_once_with("type:click\n\n")
        commands["ws_move"](hass, connection, dict(msg, dx=119, dy=-1))
        await tasks[0]
        steps = []
        for sent in socket.send_str.await_args_list[1:]:
            kind, dx, dy, down = sent.args[0].strip().splitlines()
            assert (kind, down) == ("type:move", "down:0")
            steps.append((int(dx.removeprefix("dx:")), int(dy.removeprefix("dy:"))))
        assert tuple(map(sum, zip(*steps))) == (119, -1)
        assert all(abs(n) <= 30 for step in steps for n in step), steps
        call = NS(data=dict(msg, dx=8, dy=-4), context=NS(user_id=None))
        for name in ("click", "scroll", "move"):
            await services["webos_" + name](call)
        assert [c.args[0] for c in socket.send_str.await_args_list[-3:]] == [
            "type:click\n\n", "type:scroll\ndx:8\ndy:-4\n\n", "type:move\ndx:8\ndy:-4\ndown:0\n\n",
        ]
        session.ws_connect.assert_awaited_once_with(url, ssl=False)
    asyncio.run(run())


def test_apple_tv_late_key_release_does_not_stop_a_new_direction(tmp_path, monkeypatch):
    mod = ha_stub.load("custom_components.yadash.cards.apple_tv_remote", websocket_handlers=True)
    commands, events = {}, []
    async def execute(fn, *args):
        return fn(*args)
    async def send(key, down):
        events.append((key, down))
    entry = NS(runtime_data=NS(atv=object()))
    hass = NS(config=NS(path=lambda _: str(tmp_path)), config_entries=NS(async_get_entry=lambda _: entry),
              async_create_background_task=lambda work, name: asyncio.create_task(work),
              http=NS(async_register_static_paths=AsyncMock()), async_add_executor_job=execute)
    monkeypatch.setattr(mod.er, "async_get", lambda h: NS(async_get=lambda e: NS(platform="apple_tv", config_entry_id="a")))
    monkeypatch.setattr(mod, "companion_key", lambda _: send)
    monkeypatch.setattr(mod.websocket_api, "async_register_command", lambda _, f: commands.update({f.__name__: f}) if hasattr(f, "__name__") else None)
    monkeypatch.setattr(mod, "async_serve", AsyncMock())
    async def run():
        await mod.async_setup_backend(hass)
        for key, down in [("left", True), ("right", True), ("right", True), ("left", False)]:
            await commands["ws_key"](hass, MagicMock(), dict(entity_id="remote.tv", id=1, key=key, down=down))
        assert events == [("left", True), ("left", False), ("right", True)]
        await commands["ws_key"](hass, MagicMock(), dict(entity_id="remote.tv", id=2, key="right", down=False))
        assert events[-1] == ("right", False)
    asyncio.run(run())


def test_apple_tv_failed_touch_release_reaches_caller():
    mod = ha_stub.load("custom_components.yadash.cards.apple_tv_remote.touch")
    async def action(x, y, phase):
        if phase == "release":
            raise RuntimeError("offline")
    async def run():
        sessions = {}
        session = sessions["tv"] = mod.TouchSession(lambda work, name: asyncio.create_task(work),
            NS(touch=NS(action=action)), "tv", 500, 300, sessions, mode=str)
        await session.start()
        session.move(510)
        with pytest.raises(RuntimeError, match="offline"):
            await session.finish(530)
        assert not sessions
    asyncio.run(run())


def test_bad_icon_cache_entry_does_not_break_other_apps(tmp_path):
    mod = ha_stub.load("custom_components.yadash.cards.apple_tv_remote.icons")
    (tmp_path / "ok.jpg").write_bytes(b"fixture")
    (tmp_path / "index.json").write_text('{"ok":"ok.jpg","bad":false,"missing":null}')
    (tmp_path / "checked.json").write_text('{"ok":123,"bad":null}')
    assert mod.load_index(str(tmp_path)) == {"ok": "ok.jpg"}
    assert mod.load_checked(str(tmp_path)) == {"ok": 123}


def test_apple_tv_cancelled_mute_still_releases_key(monkeypatch):
    import sys
    touch = ha_stub.load("custom_components.yadash.cards.apple_tv_remote.touch")
    monkeypatch.setitem(sys.modules, "pyatv.const", NS(Protocol=NS(MRP="mrp")))
    monkeypatch.setitem(sys.modules, "pyatv.protocols.mrp", NS(messages=NS(send_hid_event=lambda p, u, down: down)))
    sent = []
    async def run():
        down = asyncio.Event()
        async def send(value):
            sent.append(value)
            down.set()
        atv = NS(remote_control={"mrp": NS(protocol=NS(send=send))})
        task = asyncio.create_task(touch.hid_press(atv, *touch.MUTE_HID))
        await down.wait()
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert sent == [True, False]
    asyncio.run(run())


def test_apple_tv_weekly_refresh_retries_missing_download(monkeypatch, tmp_path):
    import os
    mod = ha_stub.load("custom_components.yadash.cards.apple_tv_remote.icons")
    async def execute(fn, *args):
        return fn(*args)
    url = mod.icon_url({"artworkUrl512": "https://example.invalid/icon/512x512bb.jpg"})
    name = mod.file_name(url)
    index, checked = {"app": name}, {}
    monkeypatch.setattr(mod, "lookup_icons", AsyncMock(return_value={"app": url}))
    response = MagicMock(status=503)
    response.__aenter__ = AsyncMock(return_value=response)
    session = NS(get=MagicMock(return_value=response))
    async def refresh():
        await mod.refresh_icons(NS(async_add_executor_job=execute), session, ["app"], "nl",
                                str(tmp_path), index, checked, False, 1_000_000)
    asyncio.run(refresh())
    assert "app" not in checked
    data = b"\xff\xd8\xffimage\xff\xd9"
    response.status, response.read, response.content_length = 200, AsyncMock(return_value=data), len(data)
    asyncio.run(refresh())
    assert checked["app"] == 1_000_000 and (tmp_path / name).read_bytes() == data


def test_camera_webp_snapshot_cache_and_response(tmp_path):
    from PIL import Image, features
    if not features.check("webp"):
        pytest.skip("Pillow has no WebP encoder")
    import io
    mod = ha_stub.load("custom_components.yadash.cards.camera_tools.views", websocket_handlers=True)
    snap = ha_stub.load("custom_components.yadash.cards.camera_tools.snapshot")
    buf = io.BytesIO()
    Image.effect_noise((160, 160), 50).save(buf, "WEBP")
    data = buf.getvalue()
    assert snap.check_image(data) is None
    path = snap.cache_file(tmp_path, "camera.garden")
    snap.write_cache(path, data)
    cached, stamp = snap.read_cache(path)
    assert cached == data and snap.age(stamp) >= 0
    response = mod.SnapshotView(None, str(tmp_path))._reply(cached, stamp, "cached")
    assert response.content_type == "image/webp"


def test_touch_out_of_range_numbers_use_invalid_coordinate_defaults():
    mod = ha_stub.load("custom_components.yadash.cards.apple_tv_remote.logic")
    for value in ("1e999", "-1e999", "nan"):
        assert mod.clamp_coord(value) == 0
        assert mod.clamp_virtual(value) == mod.TOUCH_CENTRE


@pytest.mark.parametrize("cancel", [False, True])
def test_apple_tv_move_interruption_releases_pressed_touch(cancel):
    mod = ha_stub.load("custom_components.yadash.cards.apple_tv_remote.touch")

    async def run():
        events, sessions = [], {}
        moving = asyncio.Event()

        async def action(x, y, phase):
            events.append(phase)
            if phase == "move":
                moving.set()
                if cancel:
                    await asyncio.Future()
                raise RuntimeError("move failed")

        session = sessions["tv"] = mod.TouchSession(lambda work, name: asyncio.create_task(work),
            NS(touch=NS(action=action)), "tv", 500, 300, sessions, mode=str)
        await session.start()
        session.move(540)
        await asyncio.wait_for(moving.wait(), 1)
        if cancel:
            session.task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await session.task
        else:
            with pytest.raises(RuntimeError, match="move failed"):
                await session.finish(540)
        assert events == ["press", "move", "release"]
        assert not sessions

    asyncio.run(run())


def test_apple_tv_key_up_waits_for_in_flight_key_down(tmp_path, monkeypatch):
    mod = ha_stub.load("custom_components.yadash.cards.apple_tv_remote", websocket_handlers=True)
    commands, events = {}, []

    async def execute(fn, *args):
        return fn(*args)

    async def run():
        started, allow_down, releasing = asyncio.Event(), asyncio.Event(), asyncio.Event()

        async def send(key, down):
            if down:
                started.set()
                await allow_down.wait()
            events.append((key, down))

        entry = NS(runtime_data=NS(atv=object()))
        hass = NS(config=NS(path=lambda _: str(tmp_path)), config_entries=NS(async_get_entry=lambda _: entry),
                  async_create_background_task=lambda work, name: asyncio.create_task(work),
                  http=NS(async_register_static_paths=AsyncMock()), async_add_executor_job=execute)
        monkeypatch.setattr(mod.er, "async_get", lambda h: NS(async_get=lambda e: NS(platform="apple_tv", config_entry_id="a")))
        monkeypatch.setattr(mod, "companion_key", lambda _: send)
        monkeypatch.setattr(mod.websocket_api, "async_register_command", lambda _, f: commands.update({f.__name__: f}) if hasattr(f, "__name__") else None)
        monkeypatch.setattr(mod, "async_serve", AsyncMock())
        await mod.async_setup_backend(hass)

        async def key(down):
            if not down:
                releasing.set()
            await commands["ws_key"](hass, MagicMock(), dict(entity_id="remote.tv", id=1, key="left", down=down))

        press = asyncio.create_task(key(True))
        await asyncio.wait_for(started.wait(), 1)
        release = asyncio.create_task(key(False))
        await asyncio.wait_for(releasing.wait(), 1)
        allow_down.set()
        await asyncio.gather(press, release)
        assert events == [("left", True), ("left", False)]

    asyncio.run(run())


@pytest.mark.parametrize("stuck_move", [False, True])
def test_apple_tv_releases_previous_touch_before_next_press(tmp_path, monkeypatch, stuck_move):
    mod = ha_stub.load("custom_components.yadash.cards.apple_tv_remote", websocket_handlers=True)
    commands, phases = {}, []

    async def execute(fn, *args):
        return fn(*args)

    async def run():
        started, allow_first, starting_next = asyncio.Event(), asyncio.Event(), asyncio.Event()
        moving = asyncio.Event()
        if stuck_move:
            monkeypatch.setattr(mod, "TOUCH_STOP_WAIT", 0.1)

        async def action(x, y, phase):
            if phase == "press" and x == 500:
                started.set()
                await allow_first.wait()
            if stuck_move and phase == "move":
                moving.set()
                await asyncio.Future()
            phases.append((phase, x))

        session = mod.TouchSession
        monkeypatch.setattr(mod, "TouchSession", lambda *args, **kwargs: session(*args, mode=str, **kwargs))
        entry = NS(runtime_data=NS(atv=NS(touch=NS(action=action))))
        active = []
        def spawn(coroutine, _name):
            task = asyncio.create_task(coroutine)
            active.append(task)
            return task

        hass = NS(config=NS(path=lambda _: str(tmp_path)), config_entries=NS(async_get_entry=lambda _: entry),
                  async_create_background_task=spawn, http=NS(async_register_static_paths=AsyncMock()),
                  async_add_executor_job=execute)
        monkeypatch.setattr(mod.er, "async_get", lambda h: NS(async_get=lambda e: NS(platform="apple_tv", config_entry_id="a")))
        monkeypatch.setattr(mod.websocket_api, "async_register_command", lambda _, f: commands.update({f.__name__: f}) if hasattr(f, "__name__") else None)
        monkeypatch.setattr(mod, "async_serve", AsyncMock())
        await mod.async_setup_backend(hass)

        async def touch(action, x):
            if x == 550 and action == "press":
                starting_next.set()
            conn = MagicMock()
            await commands["ws_touch"](hass, conn, dict(entity_id="remote.tv", id=1, action=action, axis="x", pace=1, x=x, y=500))
            conn.send_error.assert_not_called()

        first = asyncio.create_task(touch("press", 500))
        await asyncio.wait_for(started.wait(), 1)
        if stuck_move:
            allow_first.set()
            await first
            await touch("hold", 540)
            await asyncio.wait_for(moving.wait(), 1)
        second = asyncio.create_task(touch("press", 550))
        await asyncio.wait_for(starting_next.wait(), 1)
        allow_first.set()
        try:
            await asyncio.wait_for(asyncio.gather(first, second), 2)
            await touch("release", 550)
            assert [phase for phase, _ in phases] == ["press", "release", "press", "release"]
            assert phases[2:] == [("press", 550), ("release", 550)]
        finally:
            for task in active:
                task.cancel()
            await asyncio.gather(*active, return_exceptions=True)

    asyncio.run(run())


def test_apple_tv_stalled_press_is_bounded_and_released(monkeypatch):
    mod = ha_stub.load('custom_components.yadash.cards.apple_tv_remote.touch')
    monkeypatch.setattr(mod, 'TOUCH_STOP_WAIT', 0.02)

    async def run():
        events, sessions = [], {}
        async def action(x, y, phase):
            events.append(phase)
            if phase == 'press':
                await asyncio.Future()
        session = sessions['tv'] = mod.TouchSession(lambda work, name: asyncio.create_task(work),
            NS(touch=NS(action=action)), 'tv', 500, 300, sessions, mode=str)
        with pytest.raises(TimeoutError):
            await session.start()
        assert events == ['press', 'release']
        assert not sessions

        events, holds = [], {}
        async def send(key, down):
            events.append(down)
            if down:
                await asyncio.Future()
        hold = holds['tv'] = mod.KeyHold(lambda work, name: asyncio.create_task(work), send, 'tv', 'left', holds, asyncio.Lock())
        with pytest.raises(TimeoutError):
            await hold.start()
        assert events == [True, False]
        assert not holds
    asyncio.run(run())
