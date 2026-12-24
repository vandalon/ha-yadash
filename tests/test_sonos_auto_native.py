"""When the other speakers leave (cards/sonos_cards/autonative.py): when the server moves the music to the Sonos itself."""
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parent.parent)]
import pytest  # noqa: E402
import ha_stub  # noqa: E402

pytest.importorskip("voluptuous")   # the CI runner has no Home Assistant deps

A = ha_stub.load("custom_components.yadash.cards.sonos_cards.autonative")


def test_last_non_sonos_speaker_left():
    assert A.left_speakers(["media_player.homepod"], ["media_player.ma_living", "media_player.ma_kitchen"], []) == ["media_player.homepod"]


def test_no_change_means_no_move():
    assert A.left_speakers([], ["media_player.ma_living"], []) == []                                   # was Sonos-only already
    assert A.left_speakers(["media_player.a", "media_player.b"], ["media_player.ma_living", "media_player.b"], ["media_player.b"]) == []   # one non-Sonos speaker is still there
    assert A.left_speakers(["media_player.homepod"], [], []) == []                                     # the group is gone


def test_a_speaker_that_only_dropped_out():
    states = {"media_player.homepod": "unavailable", "media_player.airplay": "idle"}
    assert A.only_dropped(["media_player.homepod"], states.get) is True
    assert A.only_dropped(["media_player.gone"], states.get) is True          # no longer known at all
    assert A.only_dropped(["media_player.airplay"], states.get) is False      # taken out on purpose: still there
    assert A.only_dropped(["media_player.homepod", "media_player.airplay"], states.get) is False
    assert A.only_dropped([], states.get) is False


def test_modes():
    assert A.MODES == ("ask", "auto", "off")


@pytest.mark.parametrize("fail_at", ["add", "play", "cancel", "success", "prefix", "encoded", "source_changed", "group_changed", "during_seek", "tail_changed", "next_track"])
def test_takeover_preserves_queue_until_playback_and_unmutes_on_failure(monkeypatch, fail_at):
    import asyncio
    from types import SimpleNamespace as NS

    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.takeover")
    ma, speaker = "media_player.ma", "media_player.sonos"
    states = {
        ma: NS(state="playing", attributes={}),
        speaker: NS(state="idle", attributes={"queue_size": 1}),
    }
    calls = []

    async def service(hass, domain, name, data):
        calls.append((domain, name, data))
        if name == "play_media":
            if fail_at == "add":
                raise RuntimeError("could not queue first track")
            states[speaker].attributes["queue_size"] += 1
        if name == "media_seek" and fail_at == "during_seek":
            states[speaker].attributes["media_content_id"] = "radio"
        if name == "play_queue" and fail_at == "play":
            raise RuntimeError("playback failed")
        if name == "play_queue" and fail_at == "cancel":
            raise asyncio.CancelledError
        if name == "play_queue":
            assert data["queue_position"] == 1
            states[speaker].state = "playing"
            states[speaker].attributes["media_content_id"] = {
                "prefix": "song%3a1234", "encoded": "song%253A123",
            }.get(fail_at, "song%3a123")

    async def wait(hass, predicate, timeout): return predicate()
    async def noop(hass): return None
    async def ma_call(hass, command, *args):
        if fail_at == "source_changed":
            states[ma].attributes["media_content_id"] = "different"
        if fail_at == "group_changed":
            states[speaker].attributes["group_members"] = [speaker, "media_player.other"]
        return {}

    monkeypatch.setattr(mod, "sonos_twins", lambda h, members: [speaker])
    monkeypatch.setattr(mod, "queue_id", lambda *args: "queue")
    monkeypatch.setattr(mod, "position", lambda *args: 10)
    monkeypatch.setattr(mod, "apple_ids", lambda items: ["123", "456"])
    monkeypatch.setattr(mod, "ma_call", ma_call)
    monkeypatch.setattr(mod, "ma_stream", noop)
    monkeypatch.setattr(mod, "MUTE_ON_MOVE", True)
    monkeypatch.setattr(mod, "_svc", service)
    monkeypatch.setattr(mod, "_wait", wait)
    if fail_at in ("tail_changed", "next_track"):
        pending = []
        hass = NS(states=states, data={}, async_create_background_task=lambda task, name: pending.append(task))
        monkeypatch.setattr(mod, "apple_ids", lambda items: [str(i) for i in range(123, 130)])
        async def run():
            assert await mod.async_takeover(hass, ma) == 6
            states[speaker].attributes["media_content_id"] = "radio" if fail_at == "tail_changed" else "song%3a124"
            await pending.pop()
            assert not hass.data["sonos_cards_filling"]
        asyncio.run(run())
        assert sum(name == "play_media" for _, name, _ in calls) == (6 if fail_at == "tail_changed" else 7)
        return
    coro = mod.async_takeover(NS(states=states, data={}), ma)
    if fail_at in ("source_changed", "group_changed"):
        assert asyncio.run(coro) == 0
        assert calls == []
        return
    if fail_at in ("success", "encoded"):
        assert asyncio.run(coro) == 2
        assert [x[1] for x in calls].index("remove_from_queue") > [x[1] for x in calls].index("play_queue")
    else:
        with pytest.raises(asyncio.CancelledError if fail_at == "cancel" else RuntimeError):
            asyncio.run(coro)
        assert not any(name in ("clear_playlist", "remove_from_queue") for _, name, _ in calls)
    if fail_at in ("play", "cancel", "success"):
        assert [data["is_volume_muted"] for _, name, data in calls if name == "volume_mute"] == [True, False]


def test_takeover_rejects_a_group_with_a_foreign_coordinator(monkeypatch):
    import asyncio
    from types import SimpleNamespace as NS
    from unittest.mock import AsyncMock

    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.takeover")
    ma, speaker, foreign = "media_player.ma", "media_player.sonos", "media_player.other"
    hass = NS(states={
        ma: NS(state="playing", attributes={}),
        speaker: NS(state="playing", attributes={"group_members": [foreign, speaker]}),
    })
    monkeypatch.setattr(mod, "sonos_twins", lambda h, members: [speaker])
    monkeypatch.setattr(mod, "queue_id", lambda *args: "ma")
    service = AsyncMock()
    monkeypatch.setattr(mod, "_svc", service)
    with pytest.raises(RuntimeError, match="share a group"):
        asyncio.run(mod._takeover(hass, ma))
    service.assert_not_awaited()


def test_regrouping_during_settle_invalidates_the_first_transition(monkeypatch):
    import asyncio
    from types import SimpleNamespace as NS
    from unittest.mock import AsyncMock, Mock

    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.autonative", websocket_handlers=True)
    speaker, other = "media_player.sonos", "media_player.homepod"
    store = NS(async_load=AsyncMock(return_value={}), async_save=AsyncMock())
    monkeypatch.setattr(mod, "Store", lambda *args: store)
    monkeypatch.setattr(mod, "GRACE", 0)
    monkeypatch.setattr(mod, "SETTLE", 0)
    monkeypatch.setattr(mod, "sonos_twins", lambda h, ids: [speaker if i == speaker else None for i in ids])
    monkeypatch.setattr(mod.er, "async_get", lambda h: NS(async_get=lambda e: NS(platform="music_assistant")))
    move = AsyncMock()
    monkeypatch.setattr(mod, "async_takeover", move)
    hass = NS(data={}, states={}, bus=Mock(), async_create_task=asyncio.create_task)
    def state(members): return NS(state="playing", attributes={"group_members": members})

    async def run():
        await mod.async_setup_auto_native(hass)
        await mod.ws_auto_native(hass, Mock(), {"id": 1, "entity_id": speaker, "mode": "auto"})
        change = hass.bus.async_listen.call_args.args[1]
        grouped, alone = state([speaker, other]), state([speaker])
        def update(old, new, status):
            hass.states.update({speaker: new, other: NS(state=status)})
            change(NS(data=dict(entity_id=speaker, old_state=old, new_state=new)))
        update(grouped, alone, "idle")
        update(alone, grouped, "playing")
        update(grouped, alone, "unavailable")
        await asyncio.sleep(.01)
        move.assert_not_awaited()
        update(grouped, alone, "idle")
        await asyncio.sleep(.01)
        move.assert_awaited_once()
    asyncio.run(run())


@pytest.mark.parametrize("elapsed,updated,expected", [(30, 101, 30), (30, 98, 32), ("nan", 100, 0), (-1, 100, 0)])
def test_takeover_position_handles_clock_skew_and_missing_times(elapsed, updated, expected):
    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.takeover")
    assert mod.position({"elapsed_time": elapsed, "elapsed_time_last_updated": updated}, 100, True) == expected
    assert mod.position({"elapsed_time": 30, "elapsed_time_last_updated": 80}, 100, False) == 30
