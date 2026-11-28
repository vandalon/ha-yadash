"""Wait (max 120 s) until the MA-backed media players exist in HA. Exits at once when there is no music_assistant config entry."""
import asyncio, aiohttp, time
HB = "http://localhost:8123"; C = HB + "/"
async def main():
    async with aiohttp.ClientSession() as s:
        async def j(u, b):
            async with s.post(HB + u, json=b) as r: return await r.json()
        for _ in range(40):
            try:
                f = await j("/auth/login_flow", {"client_id": C, "handler": ["homeassistant", None], "redirect_uri": C})
                r = await j("/auth/login_flow/" + f["flow_id"], {"username": "demo", "password": "demo-demo-1234", "client_id": C})
                async with s.post(HB + "/auth/token", data={"grant_type": "authorization_code", "code": r["result"], "client_id": C}) as r: t = (await r.json())["access_token"]
                break
            except Exception: await asyncio.sleep(3)
        else: return
        h = {"Authorization": "Bearer " + t}
        async with s.get(HB + "/api/config/config_entries/entry", headers=h) as r:
            if not any(e["domain"] == "music_assistant" for e in await r.json()): return
        end = time.time() + 120
        while time.time() < end:
            async with s.get(HB + "/api/states", headers=h) as r: st = await r.json()
            n = [x for x in st if x["entity_id"].startswith("media_player.") and x["attributes"].get("mass_player_type") and x["state"] != "unavailable"]
            if len(n) >= 3: return
            await asyncio.sleep(3)
        print("warning: Music Assistant players did not appear")
asyncio.run(main())
