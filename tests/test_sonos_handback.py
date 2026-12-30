"""Proof and failure checks for the exact native-to-Music Assistant transfer."""
import asyncio
from types import SimpleNamespace as NS

import pytest

import ha_stub


@pytest.mark.parametrize("outcome", ["ordered", "wrong_track", "wrong_provider", "wrong_tail",
                                     "failed_seek", "lost_replace", "unconfirmed_position", "shuffle"])
def test_handback_confirms_the_queue_before_touching_it_again(monkeypatch, outcome):
    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.handback")
    sonos, ma = "media_player.sonos", "media_player.ma"
    uid = "RINCON_0011223344551400"
    tracks = ["A" * 22, "B" * 22, "C" * 22]
    prefix = "x-sonos-spotify:spotify%3atrack%3a"
    native = NS(state="playing", attributes={"media_content_id": prefix + tracks[1], "media_position": 32,
                                              "media_duration": 190, "is_volume_muted": False, "queue_position": 2})
    destination = NS(state="idle", attributes={"active_queue": uid})
    entities = {sonos: NS(platform="sonos", disabled_by=None, unique_id=uid),
                ma: NS(platform="music_assistant", disabled_by=None, config_entry_id="ma", unique_id=uid)}
    connection = NS(entry_id="ma", stream_port=8097)
    commands = []
    items = []
    state = "idle"
    elapsed = 0

    async def api(hass, command, args, entry_id):
        nonlocal items, state, elapsed
        assert entry_id == "ma"
        if command == "providers":
            return [{"domain": "spotify", "available": True}]
        if command == "music/item_by_uri":
            return {"uri": args["uri"], "available": True}
        if command == "player_queues/get":
            return {"queue_id": uid, "current_index": 0, "items": len(items), "state": state,
                    "elapsed_time": elapsed, "current_item": items[0] if items else None,
                    "shuffle_enabled": outcome == "shuffle"}
        if command == "player_queues/items":
            return items[args["offset"]:args["offset"] + args["limit"]]
        commands.append((command, args))
        if command == "player_queues/play_media":
            if outcome == "lost_replace":
                raise TimeoutError
            assert args["media"] == ["spotify://track/" + item for item in tracks[1:]]
            current, last = tracks[1:]
            if outcome == "wrong_track":
                current = tracks[0]
            if outcome == "wrong_tail":
                last = tracks[0]
            items = [{"queue_item_id": str(i), "name": "Duplicate Title",
                      "media_item": {"provider": "spotify", "item_id": item},
                      "streamdetails": {"provider": "apple_music" if outcome == "wrong_provider" else "spotify",
                                        "item_id": item}} for i, item in enumerate((current, last))]
            state = "playing"
        elif command == "player_queues/pause":
            state = "paused"
        elif command == "player_queues/seek":
            if outcome == "failed_seek":
                raise RuntimeError("seek rejected")
            if outcome != "unconfirmed_position":
                elapsed = args["position"]
        elif command == "player_queues/play":
            state = "playing"
        else:
            pytest.fail(f"unexpected {command}")

    async def service(domain, action, data, **kw):
        assert domain == "media_player" and data["entity_id"] == sonos
        commands.append((action, data))

    async def executor(func, *args):
        return func(*args)

    monkeypatch.setattr(mod.er, "async_get", lambda hass: NS(async_get=entities.get))
    monkeypatch.setattr(mod, "own_ma_connection", lambda hass: connection)
    monkeypatch.setattr(mod, "ma_call", api)
    monkeypatch.setattr(mod, "_sonos_speaker", lambda hass, entity: object())
    monkeypatch.setattr(mod, "_snapshot", lambda speaker: (4, 1, [prefix + item for item in tracks]))
    monkeypatch.setattr(mod, "CONFIRM_TIMEOUT", 0)
    hass = NS(data={}, states={sonos: native, ma: destination}, services=NS(async_call=service),
              async_add_executor_job=executor)
    move = mod.async_handback(hass, sonos, ma)
    if outcome == "shuffle":
        with pytest.raises(RuntimeError, match="Turn off shuffle"):
            asyncio.run(move)
        assert not commands
        return
    if outcome == "ordered":
        assert asyncio.run(move) == 2
        assert state == "playing" and elapsed == 32
        assert [x[0] for x in commands] == ["media_pause", "volume_mute", "player_queues/play_media",
                                           "player_queues/pause", "player_queues/seek", "player_queues/play", "volume_mute"]
    else:
        with pytest.raises(RuntimeError, match="may have replaced its queue"):
            asyncio.run(move)
        assert not any(action in ("player_queues/play", "media_play") for action, _ in commands)
        if outcome in ("wrong_track", "wrong_tail", "wrong_provider", "lost_replace"):
            assert not any(action in ("player_queues/pause", "player_queues/seek") for action, _ in commands)
    assert [data["is_volume_muted"] for action, data in commands if action == "volume_mute"] == [True, False]
