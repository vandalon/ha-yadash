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


@pytest.mark.parametrize("fail_at", ["add", "play", "cancel", "success"])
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
        if name == "play_queue" and fail_at == "play":
            raise RuntimeError("playback failed")
        if name == "play_queue" and fail_at == "cancel":
            raise asyncio.CancelledError
        if name == "play_queue":
            assert data["queue_position"] == 1
            states[speaker].state = "playing"
            states[speaker].attributes["media_content_id"] = "song%3a123"

    async def wait(hass, predicate, timeout): return predicate()
    async def noop(hass): return None
    async def ma_call(hass, command, *args): return {}

    monkeypatch.setattr(mod, "sonos_twins", lambda h, members: [speaker])
    monkeypatch.setattr(mod, "queue_id", lambda *args: "queue")
    monkeypatch.setattr(mod, "position", lambda *args: 10)
    monkeypatch.setattr(mod, "apple_ids", lambda items: ["123", "456"])
    monkeypatch.setattr(mod, "ma_call", ma_call)
    monkeypatch.setattr(mod, "ma_stream", noop)
    monkeypatch.setattr(mod, "MUTE_ON_MOVE", True)
    monkeypatch.setattr(mod, "_svc", service)
    monkeypatch.setattr(mod, "_wait", wait)
    coro = mod._takeover(NS(states=states, data={}), ma)
    if fail_at == "success":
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
