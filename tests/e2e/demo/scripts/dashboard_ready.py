"""Authenticated readiness and regeneration for the synthetic demo."""
import asyncio
import sys
import time

import aiohttp

BASE = "http://localhost:8123"
CLIENT = BASE + "/"


async def login(session):
    async with session.post(BASE + "/auth/login_flow", json={
        "client_id": CLIENT, "handler": ["homeassistant", None], "redirect_uri": CLIENT,
    }) as response:
        flow_id = (await response.json())["flow_id"]
    async with session.post(f"{BASE}/auth/login_flow/{flow_id}", json={
        "username": "demo", "password": "demo-demo-1234", "client_id": CLIENT,
    }) as response:
        code = (await response.json())["result"]
    async with session.post(BASE + "/auth/token", data={
        "grant_type": "authorization_code", "code": code, "client_id": CLIENT,
    }) as response:
        return (await response.json())["access_token"]


async def dashboard(session, token):
    async with session.ws_connect(BASE + "/api/websocket") as ws:
        await ws.receive_json()
        await ws.send_json({"type": "auth", "access_token": token})
        if (await ws.receive_json()).get("type") != "auth_ok":
            raise RuntimeError("Demo dashboard authentication failed")
        await ws.send_json({"id": 1, "type": "yadash/edit/info"})
        info = await ws.receive_json()
        url = (info.get("result") or {}).get("url_path")
        if not info.get("success") or not url:
            raise RuntimeError("YADASH has not registered its dashboard")
        await ws.send_json({"id": 2, "type": "lovelace/config", "url_path": url})
        config = await ws.receive_json()
        if not config.get("success") or not (config.get("result") or {}).get("views"):
            raise RuntimeError("YADASH dashboard has no views yet")


async def main(regenerate=False):
    end = time.monotonic() + 90
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=10), raise_for_status=True) as session:
        token = None
        while True:
            try:
                token = token or await login(session)
                await dashboard(session, token)
                break
            except (aiohttp.ClientError, TimeoutError, ValueError, KeyError, RuntimeError) as err:
                if time.monotonic() >= end:
                    raise RuntimeError("Demo YADASH dashboard did not become ready") from err
                await asyncio.sleep(2)
        if regenerate:
            async with session.post(BASE + "/api/services/yadash/regenerate", json={},
                                    headers={"Authorization": "Bearer " + token}) as response:
                print("regenerate:", response.status)
            await dashboard(session, token)


if __name__ == "__main__":
    asyncio.run(main("--regenerate" in sys.argv))
