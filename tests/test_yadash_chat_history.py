"""Chat history uses a revision check under a per-user lock."""
import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace as NS

sys.path.insert(0, str(Path(__file__).parent))
import ha_stub  # noqa: E402


def test_chat_save_checks_snapshot_and_returns_the_committed_history(monkeypatch):
    chat = ha_stub.load("custom_components.yadash.cards.chat_assistant.jobs", websocket_handlers=True)
    store = NS(data={})

    async def load(hass, user_id):
        assert user_id == "demo-user"
        return store

    async def save(key, value):
        await asyncio.sleep(0)
        store.data[key] = value

    store.async_set_item = save
    monkeypatch.setitem(sys.modules, "homeassistant.components.frontend.storage", NS(async_user_store=load))
    hass = NS(data={})
    replies = []
    c = NS(user=NS(id="demo-user"), send_result=lambda index, data: replies.append(data))
    a = {"v": 1, "chats": [{"id": "a"}]}
    b = {"v": 1, "chats": [{"id": "b"}]}

    async def write():
        await asyncio.gather(chat.ws_save(hass, c, {"id": 1, "key": "chat", "before": None, "value": a}),
                             chat.ws_save(hass, c, {"id": 2, "key": "chat", "before": None, "value": b}))

    asyncio.run(write())
    assert replies == [{"saved": True}, {"saved": False, "value": a}]
    assert store.data["chat"] == a
