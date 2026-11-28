"""Seed Music Assistant (MA) and link it to the demo HA. Idempotent. Run INSIDE the HA container (it has aiohttp and reaches MA):
   docker exec -i yadash-demo python3 - < scripts/ma_seed.py
MA: admin demo / demo-demo-1234 (builtin login), providers filesystem_local (/media), hass, hass_players.
HA: music_assistant config entry (long-lived MA token created in this script, never printed or written to a file)."""
import asyncio, aiohttp, json, time
from music_assistant_client.auth_helpers import create_long_lived_token
HB = "http://localhost:8123"; C = HB + "/"; MA = "http://172.30.0.10:8095"
USER, PW = "demo", "demo-demo-1234"
PLAYERS = ["media_player.living_room_soundbar", "media_player.kitchen_speaker", "media_player.bedroom_speaker"]

async def ha_token(s):
    async def j(u, b):
        async with s.post(HB + u, json=b) as r: return await r.json()
    f = await j("/auth/login_flow", {"client_id": C, "handler": ["homeassistant", None], "redirect_uri": C})
    r = await j("/auth/login_flow/" + f["flow_id"], {"username": USER, "password": PW, "client_id": C})
    async with s.post(HB + "/auth/token", data={"grant_type": "authorization_code", "code": r["result"], "client_id": C}) as r:
        return (await r.json())["access_token"]

async def ha_long_lived(s, t):
    async with s.ws_connect(HB + "/api/websocket") as w:
        await w.receive_json(); await w.send_json({"type": "auth", "access_token": t}); await w.receive_json()
        # client_name must be unique, or HA answers unknown_error
        await w.send_json({"id": 1, "type": "auth/long_lived_access_token", "client_name": "yadash-ma-%d" % time.time_ns(), "lifespan": 3650})
        return (await w.receive_json())["result"]

async def main():
    async with aiohttp.ClientSession() as s:
        for _ in range(60):
            try:
                async with s.get(MA + "/info") as r: info = await r.json(); break
            except Exception: await asyncio.sleep(2)
        if True:   # /setup answers 400 once the admin exists
            async with s.post(MA + "/setup", json={"username": USER, "password": PW, "device_name": "yadash-seed"}) as r:
                if r.status == 200: print("MA admin created")
        hat = await ha_token(s)
        async with s.ws_connect(MA + "/ws") as w:
            await w.receive_json(); n = [0]
            async def call(cmd, **a):
                n[0] += 1; await w.send_json({"message_id": str(n[0]), "command": cmd, "args": a})
                while True:
                    m = await w.receive_json()
                    if m.get("message_id") == str(n[0]): return m
            r = await call("auth/login", username=USER, password=PW); mat = r["result"]["access_token"]
            await call("auth", token=mat)
            have = {p["domain"] for p in (await call("config/providers"))["result"]}
            if "filesystem_local" not in have:
                st = (await call("config/providers/setup", provider_domain="filesystem_local"))["result"]
                print("filesystem_local:", (await call("config/flows/submit", flow_id=st["flow_id"], values={"content_type": "music", "path": "/media"}))["result"]["type"])
            if "hass" not in have:
                ll = await ha_long_lived(s, hat)
                st = (await call("config/providers/setup", provider_domain="hass"))["result"]
                print("hass:", (await call("config/flows/submit", flow_id=st["flow_id"], values={"url": "http://172.30.0.2:8123", "verify_ssl": False, "token": ll}))["result"]["type"])
                await asyncio.sleep(4)
            if "hass_players" not in have:
                st = (await call("config/providers/setup", provider_domain="hass_players"))["result"]; print("hass_players:", st["type"])
                await asyncio.sleep(4)
            r = await call("config/providers/save", provider_domain="hass_players", instance_id="hass_players", values={"players": PLAYERS})
            print("players selected:", "ok" if "result" in r else r)
            await asyncio.sleep(6)
            n_players = len((await call("players/all")).get("result", []))
            print("MA players:", n_players)
            await call("music/sync")  # library scan of /media
        # HA side: music_assistant integration
        async with s.get(HB + "/api/config/config_entries/entry", headers={"Authorization": "Bearer " + hat}) as r:
            if any(e["domain"] == "music_assistant" for e in await r.json()): print("HA music_assistant entry exists"); return
        async with s.ws_connect(MA + "/ws") as w:
            await w.receive_json(); await w.send_json({"message_id": "1", "command": "auth/login", "args": {"username": USER, "password": PW}}); st = (await w.receive_json())["result"]["access_token"]
        ll = await create_long_lived_token(MA, st, "yadash-e2e-%d" % time.time_ns(), aiohttp_session=s)
        h = {"Authorization": "Bearer " + hat}
        async def step(u, b=None):
            async with s.post(HB + u, json=b or {}, headers=h) as r: return await r.json()
        # the hostname form fails in HA's session, so the static IP of the MA container is used
        f = await step("/api/config/config_entries/flow", {"handler": "music_assistant"})
        f = await step("/api/config/config_entries/flow/" + f["flow_id"], {"url": MA})
        if f.get("type") == "external":   # browser sign-in step: hand over the session token as the callback code
            f = await step("/api/config/config_entries/flow/" + f["flow_id"], {"code": st})
            f = await step("/api/config/config_entries/flow/" + f["flow_id"], {})
        elif f.get("step_id") == "auth_manual":
            f = await step("/api/config/config_entries/flow/" + f["flow_id"], {"token": ll})
        print("HA music_assistant:", f.get("type"), f.get("title") or f.get("reason") or f.get("errors"))
asyncio.run(main())
