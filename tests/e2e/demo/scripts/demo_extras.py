"""Extra demo situations (YADASH demo extras integration). Run inside the container:
  docker exec -i yadash-demo python3 - < scripts/demo_extras.py              add the extras (idempotent), price on
  docker exec -i yadash-demo python3 - price off < scripts/demo_extras.py    energy without a price sensor
  docker exec -i yadash-demo python3 - price on < scripts/demo_extras.py     energy with the price sensor again
Then the YADASH dashboard is regenerated."""
import asyncio, sys, aiohttp
B = "http://localhost:8123"; CID = B + "/"
U, P = "demo", "demo-demo-1234"
FLOORS = {"Tuin": "Ground floor", "Hal": "Ground floor", "Hobbykamer": "First floor", "Kinderkamer": "First floor",
          "Speelkamer": "First floor", "Slaapkamer Achter": "First floor", "Zolder": "First floor", "Kelder": "Basement"}
# the demo doors and windows (yadash_demo_extras OPENINGS): open at the start; the tilt sensor of the kitchen window; the two group helpers
OPEN_START = {"front_door": False, "back_door": True, "sliding_door": False, "kitchen_window": True, "bedroom_window": False, "office_window": True,
              "hal_door": True, "bedroom_door": False, "printer": True}
TILT_START = {"kitchen_window": True}
_OUT = ["front_door", "back_door", "sliding_door", "kitchen_window", "bedroom_window", "office_window"]
DOOR_GROUPS = {"Outside": _OUT, "Critical": ["front_door", "back_door", "sliding_door"]}   # keys: the entity ids come from the registry (HA puts the area in them)
POWER, ENERGY, PRICE = "sensor.energy_meter_grid_power", "sensor.energy_meter_grid_energy", "sensor.energy_meter_energy_price"
EXPORT, SOLAR_P, SOLAR_E = "sensor.energy_meter_grid_export", "sensor.solar_inverter_power", "sensor.solar_inverter_energy"
args = sys.argv[1:]
price_on = not (len(args) >= 2 and args[0] == "price" and args[1] == "off")
only_price = bool(args) and args[0] == "price"


async def main():
    async with aiohttp.ClientSession() as s:
        async def j(u, b):
            async with s.post(B + u, json=b) as r: return await r.json()
        f = await j("/auth/login_flow", {"client_id": CID, "handler": ["homeassistant", None], "redirect_uri": CID})
        r = await j("/auth/login_flow/" + f["flow_id"], {"username": U, "password": P, "client_id": CID})
        async with s.post(B + "/auth/token", data={"grant_type": "authorization_code", "code": r["result"], "client_id": CID}) as r:
            tok = (await r.json())["access_token"]
        h = {"Authorization": "Bearer " + tok}
        async with s.ws_connect(B + "/api/websocket") as w:
            await w.receive_json(); await w.send_json({"type": "auth", "access_token": tok}); await w.receive_json()
            n = 0
            async def call(t, **kw):
                nonlocal n; n += 1; await w.send_json({"id": n, "type": t, **kw})
                while True:
                    m = await w.receive_json()
                    if m.get("id") == n and m["type"] == "result": return m
            if not only_price:
                async with s.get(B + "/api/config/config_entries/entry", headers=h) as r: have = {e["domain"] for e in await r.json()}
                if "yadash_demo_extras" not in have:
                    async with s.post(B + "/api/config/config_entries/flow", json={"handler": "yadash_demo_extras"}, headers=h) as r: print("extras:", (await r.json()).get("type"))
                    await asyncio.sleep(5)   # the devices create their areas (suggested area)
                floors = {x["name"]: x["floor_id"] for x in (await call("config/floor_registry/list"))["result"]}
                areas = {a["name"]: a for a in (await call("config/area_registry/list"))["result"]}
                for name, fl in FLOORS.items():
                    a = areas.get(name)
                    if not a: a = (await call("config/area_registry/create", name=name))["result"]
                    if fl in floors and a.get("floor_id") != floors[fl]: await call("config/area_registry/update", area_id=a["area_id"], floor_id=floors[fl])
                # the doors tile: an input_boolean per demo door or window (on = open), made once with its start state; then the Outside and Critical group helpers
                have_ib = {x["id"] for x in (await call("input_boolean/list"))["result"]}
                for flag, start in [*(("open_" + k, on) for k, on in OPEN_START.items()), *(("tilt_" + k, on) for k, on in TILT_START.items())]:
                    if "demo_" + flag in have_ib: continue
                    await call("input_boolean/create", name="demo " + flag.replace("_", " "))
                    if start: await call("call_service", domain="input_boolean", service="turn_on", target={"entity_id": "input_boolean.demo_" + flag})
                eid = {e["unique_id"]: e["entity_id"] for e in (await call("config/entity_registry/list"))["result"] if e.get("platform") == "yadash_demo_extras"}
                async with s.get(B + "/api/config/config_entries/entry", headers=h) as r: groups = {e["title"]: e["entry_id"] for e in await r.json() if e["domain"] == "group"}
                for title, keys in DOOR_GROUPS.items():
                    members = [eid[k + "_open"] for k in keys if k + "_open" in eid]
                    if title in groups:   # made before: its members set again (an older run used wrong entity ids)
                        async with s.post(B + "/api/config/config_entries/options/flow", json={"handler": groups[title]}, headers=h) as r: f = await r.json()
                        async with s.post(B + "/api/config/config_entries/options/flow/" + f["flow_id"], json={"entities": members, "hide_members": False, "all": False}, headers=h) as r:
                            print("group", title + " members:", (await r.json()).get("type"))
                        continue
                    async with s.post(B + "/api/config/config_entries/flow", json={"handler": "group"}, headers=h) as r: f = await r.json()
                    async with s.post(B + "/api/config/config_entries/flow/" + f["flow_id"], json={"next_step_id": "binary_sensor"}, headers=h) as r: f = await r.json()
                    async with s.post(B + "/api/config/config_entries/flow/" + f["flow_id"], json={"name": title, "entities": members, "hide_members": False, "all": False}, headers=h) as r:
                        print("group", title + ":", (await r.json()).get("type"))
            prefs = (await call("energy/get_prefs")).get("result") or {}
            src = [x for x in prefs.get("energy_sources", []) if x.get("type") not in ("grid", "solar")]
            grid = {"type": "grid", "stat_energy_from": ENERGY, "stat_energy_to": EXPORT, "stat_cost": None, "entity_energy_price": PRICE if price_on else None,
                    "number_energy_price": None, "stat_compensation": None, "entity_energy_price_export": None, "number_energy_price_export": None,
                    "stat_rate": POWER, "cost_adjustment_day": 0}
            solar = {"type": "solar", "stat_energy_from": SOLAR_E, "stat_rate": SOLAR_P, "config_entry_solar_forecast": None}
            src = [x for x in src if x.get("type") != "battery"]   # a home battery with only its kWh meters (no power sensor), as on some real homes
            battery = {"type": "battery", "stat_energy_from": "sensor.home_battery_energy_discharged", "stat_energy_to": "sensor.home_battery_energy_charged"}
            r = await call("energy/save_prefs", energy_sources=src + [grid, solar, battery])
            print("energy prefs (price %s):" % ("on" if price_on else "off"), r.get("success"), r.get("error", ""))
        async with s.post(B + "/api/services/yadash/regenerate", json={}, headers=h) as r:
            r.raise_for_status()
            print("regenerate:", r.status)
asyncio.run(main())
