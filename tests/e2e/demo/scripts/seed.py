"""Seed the YADASH demo HA. Run inside the container:
docker exec -i yadash-demo python3 - < scripts/seed.py   (idempotent where possible)"""
import os, asyncio, json, aiohttp
B = "http://localhost:8123"; CID = "http://localhost:8123/"
U, P = "demo", "demo-demo-1234"
FLOORS = [("Ground floor", 0), ("First floor", 1), ("Basement", -1)]
AREAS = {  # area: (floor, [entities])
 "Living Room": ("Ground floor", ["light.living_room_rgbww_lights","media_player.living_room_soundbar","media_player.living_room_tv","media_player.living_room_apple_tv","cover.living_room_window","fan.living_room_fan","climate.hvac","switch.decorative_lights","vacuum.robot_vacuum","switch.vacuum_charger_plug","sensor.vacuum_charger_plug_power","switch.plug_3","sensor.plug_3_power"]),
 "Kitchen": ("Ground floor", ["light.kitchen_lights","media_player.kitchen_speaker","cover.kitchen_window","lock.back_door","sensor.washing_machine_power"]),
 "Entrance": ("Ground floor", ["light.entrance_color_white_lights","lock.entrance_door","camera.entrance_camera","cover.hall_window"]),
 "Bedroom": ("First floor", ["light.bed_light","media_player.bedroom_speaker","media_player.bedroom_tv","climate.ecobee","fan.ceiling_fan"]),
 "Office": ("First floor", ["light.office_rgbw_lights","media_player.office_speaker","climate.heatpump","light.ceiling_lights"]),
 "Garage": ("Basement", ["cover.garage_door","vacuum.demo_vacuum_0_ground_floor"]),
}
ENTRIES = "popup_card media_carousel card_styles glass_theme sonos_cards tts_pill tv_remote apple_tv_remote vacuum_tools weather_cards alert_glance chat_assistant".split()
RELEASE_CHECKS = os.environ.get("YADASH_BETA_FIXTURES") == "1"
if RELEASE_CHECKS: AREAS["Office"][1].append("light.office_group")

async def token(s):
    async with s.get(B+"/api/onboarding") as r:
        st = await r.json() if r.status==200 else []
    if not all(x["done"] for x in st) and st:
        async with s.post(B+"/api/onboarding/users", json={"client_id":CID,"name":"Demo","username":U,"password":P,"language":"en"}) as r:
            code = (await r.json())["auth_code"]
        async with s.post(B+"/auth/token", data={"grant_type":"authorization_code","code":code,"client_id":CID}) as r:
            tok = (await r.json())["access_token"]
        h = {"Authorization":"Bearer "+tok}
        for step, body in (("core_config",{}),("analytics",{}),("integration",{"client_id":CID,"redirect_uri":CID})):
            async with s.post(B+"/api/onboarding/"+step, json=body, headers=h) as r: await r.read()
        return tok
    async with s.post(B+"/auth/login_flow", json={"client_id":CID,"handler":["homeassistant",None],"redirect_uri":CID}) as r:
        f = await r.json()
    async with s.post(B+"/auth/login_flow/"+f["flow_id"], json={"username":U,"password":P,"client_id":CID}) as r:
        code = (await r.json())["result"]
    async with s.post(B+"/auth/token", data={"grant_type":"authorization_code","code":code,"client_id":CID}) as r:
        return (await r.json())["access_token"]

class WS:
    def __init__(s, ws): s.ws=ws; s.i=0
    async def call(s, t, **kw):
        s.i+=1; await s.ws.send_json({"id":s.i,"type":t,**kw})
        while True:
            m = await s.ws.receive_json()
            if m.get("id")==s.i and m["type"]=="result": return m
async def flow(s, h, domain, steps):
    async with s.post(B+"/api/config/config_entries/flow", json={"handler":domain}, headers=h) as r:
        f = await r.json()
    for body in (steps if isinstance(steps, list) else []) + [{}]*5:
        if f.get("type")!="form" and f.get("type")!="menu": break
        if isinstance(steps, dict): body = steps.get(f.get("step_id"), {})   # answers by step name: a step that does not show is skipped
        async with s.post(B+"/api/config/config_entries/flow/"+f["flow_id"], json=body, headers=h) as r:
            f = await r.json()
    return f

async def main():
    async with aiohttp.ClientSession() as s:
        tok = await token(s); h = {"Authorization":"Bearer "+tok}
        async with s.ws_connect(B+"/api/websocket") as w:
            await w.receive_json(); await w.send_json({"type":"auth","access_token":tok}); await w.receive_json()
            c = WS(w)
            floors = {f["name"]:f["floor_id"] for f in (await c.call("config/floor_registry/list"))["result"]}
            for n,l in FLOORS:
                if n not in floors:
                    floors[n] = (await c.call("config/floor_registry/create", name=n, level=l))["result"]["floor_id"]
            areas = {a["name"]:a["area_id"] for a in (await c.call("config/area_registry/list"))["result"]}
            for n,(fl,_) in AREAS.items():
                if n in areas: await c.call("config/area_registry/update", area_id=areas[n], name=n, floor_id=floors[fl])
                else: areas[n] = (await c.call("config/area_registry/create", name=n, floor_id=floors[fl]))["result"]["area_id"]
            # camera via config flow
            if not any(e["entity_id"].startswith("camera.entrance") for e in (await c.call("config/entity_registry/list"))["result"]):
                f = await flow(s,h,"generic",[{"still_image_url":"http://localhost:8123/local/demo_cam.png","advanced":{"authentication":"basic","verify_ssl":False,"framerate":2}},{"confirmed_ok":True}])
                print("camera flow:", f.get("type"), f.get("title"))
                ents = (await c.call("config/entity_registry/list"))["result"]
                cam = [e for e in ents if e["platform"]=="generic" and e["entity_id"].startswith("camera.")]
                if cam: await c.call("config/entity_registry/update", entity_id=cam[0]["entity_id"], name="Entrance camera", new_entity_id="camera.entrance_camera")
            ents = {e["entity_id"]:e for e in (await c.call("config/entity_registry/list"))["result"]}
            for area,(_,eids) in AREAS.items():
                for eid in eids:
                    e = ents.get(eid)
                    if not e: print("MISSING entity", eid); continue
                    r = await c.call("config/entity_registry/update", entity_id=eid, area_id=areas[area])
                    if not r["success"] and e.get("device_id"):
                        r = await c.call("config/device_registry/update", device_id=e["device_id"], area_id=areas[area])
                    if not r["success"]: print("FAIL", eid, r.get("error"))
        have = {e["domain"] for e in await (await s.get(B+"/api/config/config_entries/entry", headers=h)).json()}
        async with s.get(B+"/api/websocket") as _: pass
        async with s.ws_connect(B+"/api/websocket") as w:
            await w.receive_json(); await w.send_json({"type":"auth","access_token":tok}); await w.receive_json()
            c = WS(w)
            res = (await c.call("lovelace/resources"))["result"]
            if os.path.exists("/config/www/community/apexcharts-card/apexcharts-card.js") and not any("apexcharts" in r["url"] for r in res):
                print("resource apexcharts:", (await c.call("lovelace/resources/create", res_type="module", url="/local/community/apexcharts-card/apexcharts-card.js"))["success"])
            for d in sorted(os.listdir("/config/www/community")) if os.path.isdir("/config/www/community") else []:   # every card cards.sh put there
                if os.path.exists(f"/config/www/community/{d}/{d}.js") and not any(f"/{d}/" in r["url"] for r in res):
                    print("resource", d, (await c.call("lovelace/resources/create", res_type="module", url=f"/local/community/{d}/{d}.js"))["success"])
        for d in ENTRIES + ["yadash"]:
            if d in have: continue
            # quick set-up; the cards menu shows only when a community card is missing; the last question is the default dashboard
            steps = {"user":{"next_step_id":"quick"},"quick_cards":{"next_step_id":"wiz_finish"},"default_dashboard":{"make_default":False}} if d=="yadash" else []
            f = await flow(s,h,d,steps); print(d, f.get("type"), f.get("reason",""))
        async with s.ws_connect(B+"/api/websocket") as w:   # the demo has no Apple TV integration: its "Living room Apple TV" (universal) is a YADASH player of kind apple_tv, so the Apple TV remote is built
            await w.receive_json(); await w.send_json({"type":"auth","access_token":tok}); await w.receive_json()
            ws = WS(w); r = await ws.call("yadash/edit/player/set", entity_id="media_player.living_room_apple_tv", data={"type":"apple_tv"}); print("apple tv player:", r.get("success"))
            r = await ws.call("yadash/edit/player/set", entity_id="media_player.bedroom_tv", data={"type":"tv","remote":"webos"}); print("second tv (LG webOS remote):", r.get("success"))
            # a universal player is left off the automatic list ("a combination of other players"): switch these on so the remotes are generated
            o = (await ws.call("yadash/edit/options/get"))["result"]["options"]
            on = [pl.pop("hidden", None) for pl in (o.get("media") or {}).get("players") or [] if pl["entity"] in ("media_player.living_room_apple_tv", "media_player.bedroom_tv")]
            if any(on): print("remotes on:", (await ws.call("yadash/edit/restore", options=o)).get("success"))
            # the tests open /home-dashboard: a new set-up now makes /ya-dash, so give the demo the old address
            g = (await ws.call("yadash/edit/options/get"))["result"]
            if RELEASE_CHECKS:
                options = g["options"]
                options.setdefault("general", {})["domain_tabs"] = True
                options.setdefault("rooms", {}).setdefault("office", {})["light_group"] = "light.office_group"
                options.setdefault("media", {}).setdefault("carousel", {})["main"] = "media_player.living_room"
            if RELEASE_CHECKS or (g["options"].get("general") or {}).get("url_path") != "home-dashboard":
                g["options"].setdefault("general", {}).update(url_path="home-dashboard", title="Home")
                print("address /home-dashboard:", (await ws.call("yadash/edit/restore", options=g["options"], base_revision=g["revision"])).get("success"))
        await asyncio.sleep(3)   # Home Assistant writes the settings to disk after a second: up.sh restarts right after this script, and a kill before the write loses them
asyncio.run(main())
