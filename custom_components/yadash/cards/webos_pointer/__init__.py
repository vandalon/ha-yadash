"""LG webOS touchpad: Magic Remote pointer (move / click / scroll) services + the `custom:webos-touchpad` card.

Uses the public webostv command action. Config (all optional):
    webos_pointer:
      side_channel: true   # low-latency wss side channel in its own thread (only when HA itself serves https)
      side_port: 8124
"""
from __future__ import annotations

import asyncio
import json
import logging
import ssl
import threading
from concurrent.futures import Future
from pathlib import Path

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import Context, HomeAssistant, ServiceCall, State, callback
from homeassistant.exceptions import HomeAssistantError, Unauthorized
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.service import async_register_admin_service
from homeassistant.helpers.storage import Store

from .channels import same_channel, sort_by_number, zap_scan
from .frontend_serve import async_serve
from .remote import (
    CLICK_FRAME,
    GET_CHANNEL_LIST,
    GET_CURRENT_CHANNEL,
    PointerSocket,
    check_control,
    connect_pointer,
    move_frame,
    pointer_url,
    query,
    resolve_tv,
    scroll_frame,
)

_LOGGER = logging.getLogger(__name__)
DOMAIN = "webos_pointer"
CONF_SIDE, CONF_PORT = "side_channel", "side_port"
SIDE = {"port": 0}   # the port the side channel really listens on (0: not running); the cards ask for it before they connect
CONFIG_SCHEMA = vol.Schema(
    {DOMAIN: vol.Any(None, vol.Schema({vol.Optional(CONF_SIDE, default=True): cv.boolean,
                                       vol.Optional(CONF_PORT, default=8124): cv.port}))},
    extra=vol.ALLOW_EXTRA,
)
JS_URL = f"/{DOMAIN}/webos-touchpad.js"
LIVE_TV_APP_ID = "com.webos.app.livetv"
CHANNELS_MAX = 1000   # channels kept per TV (a cable box can have 300+ including radio)
EID = {vol.Optional("entity_id"): cv.entity_id}
MAX_MOVE = 2000
DELTA = vol.All(vol.Coerce(int), vol.Range(min=-MAX_MOVE, max=MAX_MOVE))
XY = vol.Schema({vol.Required("dx"): DELTA, vol.Required("dy"): DELTA, **EID})
CLICK = vol.Schema(EID)


def _bounded_move(value: int) -> int:
    return max(-MAX_MOVE, min(MAX_MOVE, value))


def _step_count(dx: int, dy: int) -> int:
    return max(1, (max(abs(dx), abs(dy)) + 29) // 30)


def _steps(dx: int, dy: int):
    """Split at integer boundaries so each frame moves at most 30 px without reversing."""
    n = _step_count(dx, dy)
    for i in range(n):
        yield (dx * (i + 1) // n - dx * i // n, dy * (i + 1) // n - dy * i // n)


def _start_side_server(hass: HomeAssistant, port: int) -> None:
    """<ha-host>:8124/pointer in its own thread, straight to the TV's pointer socket: wss with HA's own certificate, plain ws when HA has none."""
    from aiohttp import ClientSession, WSMsgType, web

    cert = getattr(hass.http, "ssl_certificate", None)
    key = getattr(hass.http, "ssl_key", None)
    stopped = Future()

    @callback
    def stop_side(_event):
        stopped.set_result(None)

    hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, stop_side)

    def on_hass(coro):   # run something on HA's loop and wait for it (only used once per connection)
        return asyncio.wrap_future(asyncio.run_coroutine_threadsafe(coro, hass.loop))

    async def sock_path(token, entity_id):
        refresh_token = hass.auth.async_validate_access_token(token)
        if refresh_token is None:
            raise Unauthorized()
        entity_id = resolve_tv(hass, entity_id)
        check_control(refresh_token.user, entity_id)
        return await pointer_url(hass, entity_id, Context(user_id=refresh_token.user.id))

    async def handler(request):
        ws = web.WebSocketResponse(heartbeat=20)
        await ws.prepare(request)
        tv = pump = watch = None
        acc = [0, 0]

        async def run_pump():
            try:
                while True:
                    await asyncio.sleep(0.016)
                    dx, dy, acc[0], acc[1] = acc[0], acc[1], 0, 0
                    if not (dx or dy):
                        continue
                    for sx, sy in _steps(dx, dy):
                        await tv.send_str(move_frame(sx, sy))
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001 - the TV socket broke: close the browser side, the card falls back to the HA connection
                _LOGGER.debug("webos_pointer: TV pointer socket failed", exc_info=True)
                await ws.close()

        async def watch_tv():
            async for _ in tv:
                pass
            await ws.close()

        try:
            first = await asyncio.wait_for(ws.receive_str(), 10)
            hello = json.loads(first)
            url = await on_hass(sock_path(hello.get("auth", ""), hello.get("entity_id")))
            tv = await connect_pointer(request.app["session"], url)
            pump = asyncio.create_task(run_pump())
            watch = asyncio.create_task(watch_tv())
            await ws.send_str("ready")
            async for msg in ws:
                if msg.type != WSMsgType.TEXT:
                    continue
                if msg.data[:1] == "m":
                    _, dx, dy = msg.data.split(" ")
                    acc[0] = _bounded_move(acc[0] + _bounded_move(int(dx)))
                    acc[1] = _bounded_move(acc[1] + _bounded_move(int(dy)))
                elif msg.data == "c":
                    await tv.send_str(CLICK_FRAME)
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("pointer side channel closed: %s", err)
        finally:
            tasks = [task for task in (pump, watch) if task is not None]
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            if tv:
                await tv.close()
        return ws

    async def main():
        async with ClientSession() as session:
            app = web.Application()
            app["session"] = session
            app.router.add_get("/pointer", handler)
            runner = web.AppRunner(app, shutdown_timeout=2)
            await runner.setup()
            try:
                ctx = None
                if cert:
                    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
                    ctx.load_cert_chain(cert, key)
                await web.TCPSite(runner, "0.0.0.0", port, ssl_context=ctx).start()
                SIDE["port"] = port
                await asyncio.wrap_future(stopped)
            finally:
                SIDE["port"] = 0
                await runner.cleanup()

    def run():
        try:
            asyncio.run(main())
        except Exception:  # noqa: BLE001
            _LOGGER.exception("pointer side channel could not start (the card falls back to the HA connection)")

    threading.Thread(target=run, name="webos_pointer_side", daemon=True).start()


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    """Legacy YAML (`webos_pointer:` with optional side_channel / side_port): import it as a config entry once."""
    if DOMAIN in config and not hass.config_entries.async_entries(DOMAIN):
        hass.async_create_task(hass.config_entries.flow.async_init(
            DOMAIN, context={"source": SOURCE_IMPORT}, data=dict(config.get(DOMAIN) or {})))
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    # Services, websocket commands, the card script and the side server stay until the next restart.
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    if hass.data.get(DOMAIN):  # everything below is registered once per run (also when YADASH bundles it)
        return True
    hass.data[DOMAIN] = True
    await async_setup_backend(hass, {**entry.data, **entry.options})   # side channel settings (options win; apply after a restart)
    return True


async def async_setup_backend(hass: HomeAssistant, conf: dict | None = None) -> None:
    """Services, websocket commands, the card script and (optional) the side server. Also called by YADASH's bundle (no config entry,
    no side server); it works with any LG TV of the core webostv integration and does nothing visible without one."""
    conf = conf if conf is not None else {CONF_SIDE: False}

    sockets: dict[str, PointerSocket] = {}

    def socket_for(entity_id: str) -> PointerSocket:
        if entity_id not in sockets:
            sockets[entity_id] = PointerSocket(hass, entity_id)
        return sockets[entity_id]

    async def send_service(call: ServiceCall, frame: str) -> None:
        entity_id = resolve_tv(hass, call.data.get("entity_id"))
        if call.context.user_id:
            user = await hass.auth.async_get_user(call.context.user_id)
            if user is None:
                raise Unauthorized(context=call.context)
            check_control(user, entity_id)
        await socket_for(entity_id).send(frame, call.context)

    async def move(call: ServiceCall) -> None:
        await send_service(call, move_frame(call.data["dx"], call.data["dy"]))

    async def click(call: ServiceCall) -> None:
        await send_service(call, CLICK_FRAME)

    async def scroll(call: ServiceCall) -> None:
        await send_service(call, scroll_frame(call.data["dx"], call.data["dy"]))

    # lightweight websocket commands for the card. Moves are summed and sent to the TV by ONE pump at a steady ~60 Hz,
    # so network jitter between phone and HA does not turn into a choppy cursor.
    st: dict[str, dict] = {}   # per TV: pending move + pump task

    async def pump(key, s_, context):
        try:
            while s_["dx"] or s_["dy"]:
                dx, dy, s_["dx"], s_["dy"] = s_["dx"], s_["dy"], 0, 0
                n = _step_count(dx, dy)   # big moves in <=30 px steps, spread over frames
                for sx, sy in _steps(dx, dy):
                    try:
                        await socket_for(key).send(move_frame(sx, sy), context)
                    except Exception:  # noqa: BLE001 - a dropped cursor move is not worth an error
                        s_["dx"] = s_["dy"] = 0
                        return
                    await asyncio.sleep(0.016 / n)
                await asyncio.sleep(0)
        finally:
            s_["task"] = None

    @websocket_api.websocket_command({vol.Required("type"): "webos_pointer/move", vol.Required("dx"): DELTA, vol.Required("dy"): DELTA, **EID})
    @callback
    def ws_move(hass_, connection, msg):
        try:
            key = resolve_tv(hass, msg.get("entity_id"))
            check_control(connection.user, key)
        except HomeAssistantError:
            return
        s_ = st.setdefault(key, {"dx": 0, "dy": 0, "task": None})
        s_["dx"] = _bounded_move(s_["dx"] + msg["dx"])
        s_["dy"] = _bounded_move(s_["dy"] + msg["dy"])
        if s_["task"] is None:
            context = Context(user_id=connection.user.id)
            s_["task"] = hass.async_create_background_task(pump(key, s_, context), "webos_pointer pump")

    @websocket_api.websocket_command({vol.Required("type"): "webos_pointer/side"})
    @callback
    def ws_side(hass_, connection, msg):
        connection.send_result(msg["id"], {"port": SIDE["port"]})

    @websocket_api.websocket_command({vol.Required("type"): "webos_pointer/click", **EID})
    @websocket_api.async_response
    async def ws_click(hass_, connection, msg):
        try:
            entity_id = resolve_tv(hass, msg.get("entity_id"))
            check_control(connection.user, entity_id)
            await socket_for(entity_id).send(CLICK_FRAME, Context(user_id=connection.user.id))
        except Exception:  # noqa: BLE001
            pass

    # --- channels: the TV's own channel list, plus YOUR editable channel list per TV (filled by the scan, edited by you) ---
    # store: {entity_id: {"channels": [{"name": str, "number": str, "enabled": bool}]}}  (your order; never reordered automatically)
    store = Store(hass, 1, f"{DOMAIN}_channels")
    data: dict[str, dict] = {}
    raw = (await store.async_load()) or {}
    for key, val in raw.items():   # v1 stored plain name lists per TV (most recent first): keep their order
        if isinstance(val, list):
            data[key] = {"channels": [{"name": n, "number": "", "enabled": True} for n in val if isinstance(n, str)]}
        elif isinstance(val, dict):
            data[key] = {"channels": [{"name": c["name"], "number": str(c["number"]) if c.get("number") is not None else "", "enabled": bool(c.get("enabled", True)), "manual": bool(c.get("manual", False))} for c in val.get("channels", []) if isinstance(c, dict) and c.get("name")]}

    def tv(entity_id: str) -> dict:
        return data.setdefault(entity_id, {"channels": []})

    async def tv_channels(entity_id: str | None, context: Context | None = None) -> list[dict]:
        """The names and numbers reported by the TV when it has a list."""
        try:
            target = resolve_tv(hass, entity_id)
            result = await query(hass, target, GET_CHANNEL_LIST, context)
        except HomeAssistantError:
            return []
        return [
            {"name": c["channelName"], "number": str(c["channelNumber"]) if c.get("channelNumber") is not None else ""}
            for c in result.get("channelList") or [] if c.get("channelName")
        ]

    def save() -> None:
        store.async_delay_save(lambda: data, 10)

    async def now_channel(entity_id: str) -> tuple[str, str]:
        try:
            cur = await query(hass, entity_id, GET_CURRENT_CHANNEL)
        except HomeAssistantError:
            cur = {}
        if name := cur.get("channelName"):
            number = cur.get("channelNumber")
            return name, str(number) if number is not None else ""
        st = hass.states.get(entity_id)
        return (st.attributes.get("media_title") if st else None) or "", ""

    @websocket_api.websocket_command({vol.Required("type"): "webos_pointer/channels", **EID})
    @websocket_api.async_response
    async def ws_channels(hass_, connection, msg):
        entity_id = msg.get("entity_id")
        conf = data.get(entity_id, {"channels": []})
        channels = await tv_channels(entity_id, Context(user_id=connection.user.id))
        connection.send_result(msg["id"], {"tv_channels": channels, "list": conf["channels"]})

    @websocket_api.require_admin
    @websocket_api.websocket_command({
        vol.Required("type"): "webos_pointer/set_channels",
        vol.Required("entity_id"): cv.entity_id,
        vol.Optional("list"): [vol.Schema({vol.Required("name"): str, vol.Optional("number"): vol.Any(None, str, int), vol.Optional("enabled"): bool, vol.Optional("manual"): bool}, extra=vol.ALLOW_EXTRA)],
        vol.Optional("learn"): bool,   # no longer used (there is no automatic learning); accepted so that an older cached card keeps working
    })
    @websocket_api.async_response
    async def ws_set_channels(hass_, connection, msg):
        conf = tv(msg["entity_id"])
        if "list" in msg:
            edited = [{"name": c["name"].strip(), "number": "" if c.get("number") in (None, "") else str(c["number"]), "enabled": c.get("enabled", True) is not False, "manual": bool(c.get("manual", False))} for c in msg["list"] if c["name"].strip()]
            conf["channels"] = edited[:CHANNELS_MAX]   # exactly the order you edited
        save()
        connection.send_result(msg["id"], {"list": conf["channels"]})

    @websocket_api.require_admin
    @websocket_api.websocket_command({vol.Required("type"): "webos_pointer/sort_channels", vol.Required("entity_id"): cv.entity_id})
    @websocket_api.async_response
    async def ws_sort(hass_, connection, msg):
        conf = tv(msg["entity_id"])
        conf["channels"] = sort_by_number(conf["channels"])
        save()
        connection.send_result(msg["id"], {"list": conf["channels"]})

    async def sort_channels(call: ServiceCall) -> None:
        """Sort the channel list by channel number, ascending (channels without a number last). The list is never sorted automatically."""
        targets = [call.data["entity_id"]] if call.data.get("entity_id") else list(data)
        for key in targets:
            if key in data:
                data[key]["channels"] = sort_by_number(data[key]["channels"])
        save()

    async_register_admin_service(hass, "yadash", "webos_sort_channels", sort_channels, schema=CLICK)
    websocket_api.async_register_command(hass, ws_sort)

    async def clear_channels(call: ServiceCall) -> None:
        """Empty the channel list of one TV (default: every TV) so it can be built up again (scan again)."""
        targets = [call.data["entity_id"]] if call.data.get("entity_id") else list(data)
        for key in targets:
            if key in data:
                data[key]["channels"] = []
        save()

    async_register_admin_service(hass, "yadash", "webos_clear_channels", clear_channels, schema=CLICK)
    # --- scan: zap through all channels once to learn them (or import the TV's own list when it has one) ---
    scans: dict[str, dict] = {}

    def add_found(entity_id: str, name: str, number: str) -> bool:
        conf = tv(entity_id)
        # the same channel = same name and same number (or one of them has no number); a name used on two numbers (SBS9 19 and 80) is two channels
        if not name or len(conf["channels"]) >= CHANNELS_MAX or any(c["name"].lower() == name.lower() and (not c.get("number") or not number or c["number"] == number) for c in conf["channels"]):
            return False
        conf["channels"].append({"name": name, "number": number, "enabled": True})
        return True

    async def go_to_first(entity_id: str, stopped) -> None:
        """Tune to channel 1: by number through the TV's channel list, else by typing 1 + OK on the remote."""
        try:
            await hass.services.async_call("media_player", "play_media", {"entity_id": entity_id, "media_content_type": "channel", "media_content_id": "1"}, blocking=True)
        except Exception:  # noqa: BLE001
            pass
        await asyncio.sleep(2)
        if (await now_channel(entity_id))[1] != "1":
            for key in ("1", "ENTER"):
                if stopped(): return
                try:
                    await hass.services.async_call("webostv", "button", {"entity_id": entity_id, "button": key}, blocking=True)
                except Exception:  # noqa: BLE001
                    pass
                await asyncio.sleep(0.4)
            await asyncio.sleep(2.5)

    def tv_is_on(entity_id: str) -> bool:
        st = hass.states.get(entity_id)
        return st is not None and st.state not in ("off", "unavailable", "unknown")

    def tv_is_live(state: State) -> bool:
        app_id = state.attributes.get("app_id")
        if app_id:
            return app_id == LIVE_TV_APP_ID
        return state.attributes.get("media_content_type") == "channel"

    async def run_scan(entity_id: str) -> None:
        scan = scans[entity_id]
        stopped = lambda: scan["stop"]
        tuned = False
        start = ("", "")
        orig = ("", "")   # the channel you were watching: the scan returns there
        orig_app = ""   # the app/input you were on when the scan had to switch to Live TV
        orig_source = ""
        switched = False
        try:
            if stopped(): return
            st = hass.states.get(entity_id)
            if not tv_is_on(entity_id):
                raise HomeAssistantError("The TV is off. Turn it on and try again")
            if tv_is_live(st):
                orig = await now_channel(entity_id)
            else:
                orig_app = st.attributes.get("app_id") or ""
                orig_source = st.attributes.get("source") or ""
            listed = await tv_channels(entity_id)
            if not listed and not tv_is_live(st):
                # the TV only keeps its channel list loaded while it is on Live TV: switch there first, then look again
                switched = True
                await hass.services.async_call("webostv", "command", {"entity_id": entity_id, "command": "system.launcher/launch", "payload": {"id": LIVE_TV_APP_ID}}, blocking=True)
                for _ in range(40):
                    if stopped(): return
                    await asyncio.sleep(0.2)
                    cur = hass.states.get(entity_id)
                    if cur and tv_is_live(cur) and cur.attributes.get("media_title"):
                        break
                for _ in range(12):   # up to 6 s for the channel list to arrive
                    if stopped():
                        return
                    listed = await tv_channels(entity_id)
                    if listed:
                        break
                    await asyncio.sleep(0.5)
            if stopped(): return
            if listed:   # the TV has its own channel list (radio included): no zapping needed
                for c in sort_by_number([{"name": c["name"], "number": c["number"]} for c in listed]):   # lowest number first
                    scan["found"] += add_found(entity_id, c["name"], c["number"])
                return
            tuned = True
            await go_to_first(entity_id, stopped)
            if stopped():
                return
            start = await now_channel(entity_id)
            if not start[0]:
                raise HomeAssistantError("The TV shows no channel (no signal or no channels)")
            last = start

            async def press(button: str) -> None:
                await hass.services.async_call("webostv", "button", {"entity_id": entity_id, "button": button}, blocking=True)

            async def step() -> None:
                await press("CHANNELUP")

            async def read() -> tuple[str, str]:
                nonlocal last
                for _ in range(20):   # wait up to 4 s for the TV to report the new channel
                    if stopped(): return "", ""
                    await asyncio.sleep(0.2)
                    cur = await now_channel(entity_id)
                    if cur[0] and not same_channel(cur, last):
                        await asyncio.sleep(0.3)   # let the number settle
                        cur = await now_channel(entity_id)
                        break
                else:
                    cur = await now_channel(entity_id)
                last = cur
                return cur

            def found(cur: tuple[str, str]) -> None:
                if not stopped():
                    scan["found"] += add_found(entity_id, cur[0], cur[1])

            # find the LAST channel first: one step back from channel 1 wraps around to it. The scan then runs until it reaches that channel,
            # instead of guessing the end from repeated or missing names
            await press("CHANNELDOWN")
            end = await read()
            if stopped(): return
            await go_to_first(entity_id, stopped)
            if stopped():
                return
            start = await now_channel(entity_id)
            last = start
            until = end if end[0] and not same_channel(end, start) else None
            await zap_scan(step, _first(start, read), should_stop=stopped, on_found=found, until=until, dup_limit=25 if until else 4, max_steps=1500)
        except HomeAssistantError as err:
            scan["error"] = str(err)
        except Exception as err:  # noqa: BLE001
            _LOGGER.exception("channel scan failed")
            scan["error"] = str(err)
        finally:
            if switched and (orig_app or orig_source):   # restore the previous source even if the scan failed
                try:
                    if orig_app:
                        await hass.services.async_call("webostv", "command", {"entity_id": entity_id, "command": "system.launcher/launch", "payload": {"id": orig_app}}, blocking=True)
                    else:
                        await hass.services.async_call("media_player", "select_source", {"entity_id": entity_id, "source": orig_source}, blocking=True)
                except Exception:  # noqa: BLE001
                    pass
            if tuned and orig[0]:   # back to the channel you were watching
                try:
                    await hass.services.async_call("media_player", "play_media", {"entity_id": entity_id, "media_content_type": "channel", "media_content_id": orig[1] or orig[0]}, blocking=True)
                except Exception:  # noqa: BLE001
                    pass
            save()
            scan["running"] = False

    def _first(start, read):
        """read(): the first call returns the channel the scan starts on, later calls wait for the next one."""
        state = {"first": True}

        async def wrapped():
            if state["first"]:
                state["first"] = False
                return start
            return await read()
        return wrapped

    def scan_status(entity_id: str) -> dict:
        s = scans.get(entity_id) or {}
        return {"running": bool(s.get("running")), "found": s.get("found", 0), "error": s.get("error", "")}

    @websocket_api.require_admin
    @websocket_api.websocket_command({vol.Required("type"): "webos_pointer/scan", vol.Required("entity_id"): cv.entity_id, vol.Optional("action", default="status"): vol.In(["start", "stop", "status"])})
    @websocket_api.async_response
    async def ws_scan(hass_, connection, msg):
        entity_id = msg["entity_id"]
        if msg["action"] == "start" and scans.get(entity_id, {}).get("running"):
            connection.send_result(msg["id"], scan_status(entity_id))
            return
        if msg["action"] == "start" and not tv_is_on(entity_id):   # checked before anything starts
            scans[entity_id] = {"running": False, "found": 0, "stop": False, "error": "The TV is off. Turn it on and try again"}
        elif msg["action"] == "start" and not scans.get(entity_id, {}).get("running"):
            scans[entity_id] = {"running": True, "found": 0, "stop": False, "error": ""}
            hass.async_create_background_task(run_scan(entity_id), "webos_pointer channel scan")
        elif msg["action"] == "stop" and entity_id in scans:
            scans[entity_id]["stop"] = True
        connection.send_result(msg["id"], scan_status(entity_id))

    async def scan_service(call: ServiceCall) -> None:
        entity_id = call.data["entity_id"]
        if not tv_is_on(entity_id):
            raise HomeAssistantError("The TV is off. Turn it on and try again")
        if not scans.get(entity_id, {}).get("running"):
            scans[entity_id] = {"running": True, "found": 0, "stop": False, "error": ""}
            hass.async_create_background_task(run_scan(entity_id), "webos_pointer channel scan")

    async_register_admin_service(hass, "yadash", "webos_scan_channels", scan_service, schema=vol.Schema({vol.Required("entity_id"): cv.entity_id}))
    websocket_api.async_register_command(hass, ws_scan)
    websocket_api.async_register_command(hass, ws_channels)
    websocket_api.async_register_command(hass, ws_set_channels)
    websocket_api.async_register_command(hass, ws_move)
    websocket_api.async_register_command(hass, ws_side)
    websocket_api.async_register_command(hass, ws_click)
    hass.services.async_register("yadash", "webos_move", move, schema=XY)
    hass.services.async_register("yadash", "webos_click", click, schema=CLICK)
    hass.services.async_register("yadash", "webos_scroll", scroll, schema=XY)
    js = Path(__file__).parent / "frontend" / "webos-touchpad-legacy.js"
    await async_serve(hass, [(JS_URL, js)])
    if conf.get(CONF_SIDE, True):
        _start_side_server(hass, conf.get(CONF_PORT, 8124))
