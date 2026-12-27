"""Restoring an interrupted charge and reconciling partial recorder data."""
import asyncio
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock, Mock

import pytest

from test_yadash_energy_cost import E
import ha_stub


@pytest.fixture
def charger(monkeypatch):
    mod = ha_stub.load("custom_components.yadash.charge_now")
    mode = "select.mode"
    run = {"prev": "auto", "connected": "binary_sensor.car", "pause": "button.pause"}
    states = {mode: NS(state="now", attributes={"options": ["auto", "now"]}),
              run["connected"]: NS(state="on")}
    tasks = []
    service = AsyncMock()
    watch = Mock(return_value=Mock())
    timer = Mock(return_value=Mock())
    monkeypatch.setattr(mod, "Store", Mock())
    monkeypatch.setattr(mod, "async_track_state_change_event", watch)
    monkeypatch.setattr(mod, "async_call_later", timer)
    mgr = mod.ChargeNow(NS(states=states, services=NS(async_call=service), async_create_task=tasks.append))
    mgr.store.async_load = AsyncMock(return_value={"runs": {mode: run}})

    def drain():
        while tasks:
            asyncio.run(tasks.pop(0))

    def pause(old, new):
        watch.call_args.args[2](NS(data={"entity_id": run["pause"], "old_state": NS(state=old),
                                        "new_state": NS(state=new)}))
        drain()

    return NS(mgr=mgr, service=service, cable=states[run["connected"]], pause=pause, timer=timer, drain=drain)


def test_restart_already_unplugged(charger):
    charger.cable.state = "off"
    asyncio.run(charger.mgr.load())
    charger.drain()
    assert not charger.mgr.runs
    assert charger.service.await_args.args[2]["option"] == "auto"


@pytest.mark.parametrize("old_state", ["unknown", "unavailable"])
def test_recovered_pause_button_is_not_a_press(charger, old_state):
    asyncio.run(charger.mgr.load())
    charger.pause(old_state, "2026-12-22T10:00:00Z")
    charger.service.assert_not_called()
    charger.pause("2026-12-22T10:00:00Z", "2026-12-22T10:05:00Z")
    charger.service.assert_awaited_once()


@pytest.mark.parametrize("price, expected", [(0.25, 0.6), (None, None), (0, 0.1), (-0.1, -0.1)])
def test_cost_gaps_only_use_tariff_for_uncovered_intervals(price, expected):
    plan = {"import": [{"energy": "in", "cost": "cost", "price": "p"}]}
    assert E.wanted(plan, {})["price"] == ["p"]
    r = E.compute(plan, 0, 900, {"in": [(0, 1), (300, 2), (600, 4)]},
                  {"cost": [(0, .1), (300, None), (600, 0)]},
                  price_history={"p": [(0, 1), (300, price)]})
    assert r["import_kwh"] == 7
    assert r["cost"] == expected


def test_restore_retries_without_another_state_change(charger):
    asyncio.run(charger.mgr.load())
    charger.service.side_effect = RuntimeError("offline")
    charger.pause("before", "after")
    assert charger.timer.call_count == 1 and charger.timer.call_args.args[1] == 30
    charger.service.side_effect = None
    charger.timer.call_args.args[2](None)
    charger.drain()
    assert not charger.mgr.runs and charger.service.await_count == 2


def test_dynamic_tariff_changes_within_recorder_interval():
    result = E.compute({"import": [{"energy": "in", "price": "p"}]}, 0, 600,
                       {"in": [(0, 3), (300, 1)]}, {}, price_history={"p": [(0, .1), (150, .3)]})
    assert result["cost"] == .9


def test_dashboard_move_resumes_failed_cleanup(monkeypatch):
    y = ha_stub.load()
    mgr = y.Manager.__new__(y.Manager)
    mgr.entry = NS(data={"dashboard_id": "new", "retired_dashboard": {"url": "old-path", "id": "old"}})
    mgr.hass = NS(config_entries=NS(async_update_entry=lambda e, data: setattr(e, "data", data)))
    move = AsyncMock()
    monkeypatch.setattr(y.native, "async_move_default", move)
    col = NS(async_items=lambda: [{"id": "old"}], async_delete_item=AsyncMock(side_effect=[RuntimeError(), None]))
    assert not asyncio.run(mgr._finish_dashboard_move(col, "new-path"))
    assert mgr.entry.data["retired_dashboard"]["id"] == "old"
    assert asyncio.run(mgr._finish_dashboard_move(col, "new-path"))
    assert mgr.entry.data == {"dashboard_id": "new"}
    move.assert_awaited_with(mgr.hass, "old-path", "new-path")
    col.async_delete_item.assert_awaited_with("old")


def test_announcement_timeout_does_not_confirm_playback(monkeypatch):
    mod = ha_stub.load("custom_components.yadash.cards.tts_pill.speak", websocket_handlers=True)
    monkeypatch.setattr(mod, "resolve", lambda *args: ("tts.demo", None, None))
    hass = NS(states={"media_player.demo": True}, services=NS(async_call=AsyncMock(side_effect=TimeoutError)))
    connection = Mock()
    asyncio.run(mod.ws_speak(hass, connection, {"id": 1, "players": ["media_player.demo"], "message": "Hello"}))
    assert connection.send_error.call_args.args[:2] == (1, "timeout")
    connection.send_result.assert_not_called()


def test_apple_queue_matches_only_whole_ids_in_both_encodings():
    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.topup")
    tracks = [{"provider_mappings": [{"provider_domain": "apple_music", "item_id": i}]} for i in ("1", "12", "123", "4")]
    assert mod.similar_ids(tracks, "song%3A123 song%253a4", "1", 10) == ["12"]


def test_cancel_before_chat_task_starts_releases_slot_and_notifies():
    mod = ha_stub.load("custom_components.yadash.cards.chat_assistant.jobs", websocket_handlers=True)
    hass = NS(data={}, config_entries=NS(async_entries=lambda _: []),
              async_create_background_task=lambda work, name: asyncio.create_task(work))
    client = Mock(user=NS(id="a"), subscriptions={})

    async def cancel():
        await mod.ws_send(hass, client, {"id": 1, "agent_id": "test", "text": "Hi"})
        job = next(iter(mod._jobs(hass).values()))
        mod.ws_job(hass, client, {"id": 2, "job_id": job.id})
        mod.ws_cancel(hass, client, {"id": 3, "job_id": job.id})
        await asyncio.gather(job.task, return_exceptions=True)
        assert job.status == "cancelled" and job.finished and not job.listeners
        client.send_event.assert_called_once_with(2, job.payload())

    asyncio.run(cancel())


def test_intercom_conversion_timeout_reaps_process(monkeypatch):
    mod = ha_stub.load("custom_components.yadash.cards.tts_pill.intercom", websocket_handlers=True)
    process = Mock(returncode=None, communicate=AsyncMock(side_effect=[TimeoutError(), (b"", b"")]))
    monkeypatch.setattr(mod, "_ffmpeg", lambda _: "fake")
    monkeypatch.setattr(mod.asyncio, "create_subprocess_exec", AsyncMock(return_value=process))

    async def execute(fn, *args):
        return fn(*args)

    assert asyncio.run(mod._to_mp3(NS(async_add_executor_job=execute), b"demo", "wav")) is None
    process.kill.assert_called_once()
    assert process.communicate.await_count == 2


def test_intercom_timeout_does_not_report_played(monkeypatch):
    from unittest.mock import MagicMock
    mod = ha_stub.load("custom_components.yadash.cards.tts_pill.intercom", websocket_handlers=True)
    monkeypatch.setattr(mod, "_to_mp3", AsyncMock(return_value=None))
    monkeypatch.setattr(mod, "_base_url", lambda _: "http://demo.invalid")
    monkeypatch.setattr(mod, "async_sign_path", lambda *args: "/fixture")

    async def chunks(size):
        yield b"test"

    hass = NS(states=NS(async_entity_ids=lambda _: ["media_player.test"]),
              services=NS(async_call=AsyncMock(side_effect=TimeoutError)))
    request = MagicMock(app={mod.KEY_HASS: hass}, content_type="audio/webm", content_length=4,
                        query={"players": "media_player.test"}, content=NS(iter_chunked=chunks))
    view = Mock()
    asyncio.run(mod.IntercomUploadView.post(view, request))
    view.json.assert_not_called()
    assert view.json_message.call_args.args[1] == 504


def test_room_rebuild_during_startup_drops_removed_fields(monkeypatch):
    mod = ha_stub.load("custom_components.yadash.rooms_hub")
    mgr = NS(result={"room_sensors": {"bed": {"state": "new"}}})
    hub = mod.RoomHub(Mock(), mgr)
    hub._spec = {"bed": {"state": "old", "motion": "old"}, "gone": {"state": "old"}}
    hub._sent = {"bed": {"state": "old", "motion": True}, "gone": {"state": "old"}}
    hub._vals = dict(hub._sent)
    send = Mock()
    hub._subs[1] = send
    hub._timers["gone"] = Mock()
    monkeypatch.setattr(mod, "async_call_later", Mock())
    hub._restart()
    hub._vals.setdefault("bed", {})["state"] = "new"
    hub._push("bed")
    assert hub._sent == {"bed": {"state": "new"}}
    assert [call.args[0] for call in send.call_args_list] == [{"gone": {}}, {"bed": {"state": "new"}}]


def test_sonos_avoids_unavailable_apple_tracks():
    topup = ha_stub.load("custom_components.yadash.cards.sonos_cards.topup")
    takeover = ha_stub.load("custom_components.yadash.cards.sonos_cards.takeover")
    unavailable = {"provider_domain": "apple_music", "item_id": "11", "available": False}
    playable = {"provider_domain": "apple_music", "item_id": "22"}
    track = {"provider_mappings": [unavailable, playable]}
    assert topup.similar_ids([track], "", "1", 1) == ["22"]
    blocked = {"provider_domain": "apple_music", "item_id": "11", "provider_mappings": [unavailable]}
    assert takeover._native_tracks([{"media_item": blocked}]) == []
    assert takeover._native_tracks([{"media_item": track}]) == [("apple_music", "22")]


def test_room_delivery_survives_one_closed_connection():
    mod = ha_stub.load("custom_components.yadash.rooms_hub")
    hub = mod.RoomHub(Mock(), NS(result={}, entry=NS(entry_id="e")))
    good = Mock()
    hub.subscribe(Mock(side_effect=ConnectionError()))
    unsubscribe = hub.subscribe(good)
    hub._vals["room"] = {"state": "Lights"}
    hub._trail("room")
    good.assert_called_once_with({"room": {"state": "Lights"}})
    unsubscribe()
    assert not hub._subs and not hub._unsig


@pytest.mark.parametrize("local", [True, False])
def test_local_assist_preserves_conversation_when_handled(monkeypatch, local):
    mod = ha_stub.load("custom_components.yadash.cards.chat_assistant.jobs", websocket_handlers=True)
    job = mod.Job("job", "user")
    replies = [NS(as_dict=lambda: {"response": {"response_type": "action_done" if local else "error",
                                                  "speech": {"plain": {"speech": "local"}}}}),
               NS(as_dict=lambda: {"conversation_id": "new", "response": {"speech": {"plain": {"speech": "agent"}}}})]
    monkeypatch.setattr(mod.conversation, "async_converse", AsyncMock(side_effect=replies))
    asyncio.run(mod._run(Mock(), job, text="demo", agent_id="conversation.other", language="nl",
                         conversation_id="old", prefer_local=True))
    assert job.status == "done"
    assert (job.conversation_id, job.text) == (("old", "local") if local else ("new", "agent"))
