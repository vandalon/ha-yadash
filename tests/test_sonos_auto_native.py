"""When the other speakers leave (cards/sonos_cards/autonative.py): when the server moves the music to the Sonos itself."""
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parent.parent)]
import pytest  # noqa: E402
import ha_stub  # noqa: E402

pytest.importorskip("voluptuous")   # the CI runner has no Home Assistant deps

A = ha_stub.load("custom_components.yadash.cards.sonos_cards.autonative")


def sonos_queue_service(speaker, queue):
    from types import SimpleNamespace

    async def get_queue(domain, service, data, *, blocking, return_response):
        assert (domain, service, data) == ("sonos", "get_queue", {"entity_id": speaker})
        assert blocking and return_response
        return {speaker: [entry.copy() for entry in queue]} if queue is not None else {}

    return SimpleNamespace(async_call=get_queue, has_service=lambda domain, service: False)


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


@pytest.mark.parametrize("fail_at", [
    "add", "add_before_join", "join_after_add", "play", "cancel", "success", "prefix", "encoded",
    "source_changed", "group_changed", "during_seek", "tail_changed", "next_track", "tail_prepend",
    "prepend", "reused_prefix", "resume", "skip_resume", "resume_tail", "resume_tail_append", "seek_after_staging",
    "resume_cleanup", "skip_resume_cleanup",
])
def test_takeover_preserves_queue_until_playback_and_unmutes_on_failure(monkeypatch, fail_at):
    import asyncio
    from types import SimpleNamespace as NS

    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.takeover")
    ma, speaker = "media_player.ma", "media_player.sonos"
    states = {
        ma: NS(state="playing", attributes={}),
        speaker: NS(state="idle", attributes={"queue_size": 1}),
    }
    twins = [speaker]
    if fail_at in ("add_before_join", "join_after_add"):
        other_ma, other_sonos = "media_player.ma_other", "media_player.sonos_other"
        states[ma].attributes["group_members"] = [ma, other_ma]
        states[other_ma] = NS(state="playing", attributes={})
        states[other_sonos] = NS(state="idle", attributes={})
        twins.append(other_sonos)
    calls = []
    now = [100]
    track_ids = [str(i) for i in range(123, 130)] if fail_at in ("prepend", "reused_prefix") else ["123", "456"]
    queue = [{"media_content_id": "song%3a100"}]
    if fail_at == "reused_prefix":
        queue = [{"media_content_id": "song%3a" + i} for i in track_ids[:6]]

    async def service(hass, domain, name, data):
        calls.append((domain, name, data))
        if name == "play_media":
            if fail_at in ("add", "add_before_join"):
                raise RuntimeError("could not queue first track")
            item_id = data["media_content_id"].rsplit("/", 1)[-1]
            row = {"media_content_id": "song%3a" + item_id}
            if fail_at == "prepend" or (fail_at in ("tail_prepend", "resume_tail") and item_id == "129"):
                queue.insert(0, row)
            else:
                queue.append(row)
            if fail_at in ("resume_tail", "resume_tail_append") and item_id == "129":
                states[ma].state = "idle"
                states[speaker].state = "idle"
            if fail_at == "seek_after_staging":
                now[0] += 3
        if name == "join":
            assert [row["media_content_id"] for row in queue[1:]] == ["song%3a123", "song%3a456"]
            for entity in twins:
                states[entity].attributes["group_members"] = twins.copy()
        if name == "remove_from_queue":
            queue.pop(data["queue_position"])
            if fail_at in ("resume_cleanup", "skip_resume_cleanup"):
                states[ma].state = "idle"
                states[speaker].state = "idle"
                if fail_at == "skip_resume_cleanup":
                    states[speaker].context = NS(user_id="another-user")
        if name == "media_seek" and fail_at == "during_seek":
            states[speaker].attributes["media_content_id"] = "radio"
        if name == "play_queue" and fail_at == "play":
            raise RuntimeError("playback failed")
        if name == "play_queue" and fail_at == "cancel":
            raise asyncio.CancelledError
        if name == "play_queue" and fail_at in ("resume", "skip_resume"):
            states[ma].state = "idle"
            states[speaker].state = "idle"
            if fail_at == "skip_resume":
                track_ids[0] = "999"
            raise RuntimeError("native playback stopped")
        if name == "play_queue":
            assert data["queue_position"] == (0 if fail_at in ("prepend", "reused_prefix") else 1)
            if fail_at == "prepend":
                assert [row["media_content_id"] for row in queue[:-1]] == ["song%3a" + i for i in track_ids]
            states[speaker].state = "playing"
            states[speaker].attributes["media_content_id"] = {
                "prefix": "song%3a1234", "encoded": "song%253A123",
            }.get(fail_at, "song%3a123")

    async def wait(hass, predicate, timeout): return predicate()
    async def noop(hass): return None
    async def ma_call(hass, command, *args):
        if command == "player_queues/play":
            calls.append(("music_assistant", "resume", args[0]))
            states[ma].state = "playing"
            return None
        if fail_at == "source_changed":
            states[ma].attributes["media_content_id"] = "different"
        if fail_at == "group_changed":
            states[speaker].attributes["group_members"] = [speaker, "media_player.other"]
        if command == "player_queues/items":
            return [{"media_item": {"provider_domain": "apple_music", "item_id": i}} for i in track_ids]
        return {}

    monkeypatch.setattr(mod, "sonos_twins", lambda h, members: twins)
    monkeypatch.setattr(mod, "queue_id", lambda *args: "queue")
    if fail_at == "seek_after_staging":
        monkeypatch.setattr(mod, "time", NS(time=lambda: now[0]))
    monkeypatch.setattr(mod, "position", lambda *args: 1 if fail_at == "seek_after_staging" else 10)
    monkeypatch.setattr(mod, "ma_call", ma_call)
    monkeypatch.setattr(mod, "ma_stream", noop)
    monkeypatch.setattr(mod, "MUTE_ON_MOVE", True)
    monkeypatch.setattr(mod, "_svc", service)
    monkeypatch.setattr(mod, "_wait", wait)
    hass = NS(states=states, data={}, services=sonos_queue_service(speaker, queue))
    if fail_at in ("tail_changed", "next_track", "tail_prepend", "resume_tail", "resume_tail_append"):
        pending = []
        hass.async_create_background_task = lambda task, name: pending.append(task)
        track_ids[:] = [str(i) for i in range(123, 130)]
        async def run():
            assert await mod.async_takeover(hass, ma) == 6
            states[speaker].attributes["media_content_id"] = "radio" if fail_at == "tail_changed" else "song%3a124"
            await pending.pop()
            assert not hass.data["sonos_cards_filling"]
        asyncio.run(run())
        assert sum(name == "play_media" for _, name, _ in calls) == (6 if fail_at == "tail_changed" else 7)
        if fail_at == "tail_prepend":
            assert [row["media_content_id"] for row in queue] == ["song%3a" + i for i in track_ids[:6]]
            assert states[speaker].state == "playing"
        if fail_at in ("resume_tail", "resume_tail_append"):
            assert [data for _, name, data in calls if name == "resume"] == [{"queue_id": "queue"}]
        return
    coro = mod.async_takeover(hass, ma)
    if fail_at in ("source_changed", "group_changed"):
        assert asyncio.run(coro) == 0
        assert calls == []
        return
    if fail_at in ("success", "encoded", "join_after_add", "seek_after_staging"):
        assert asyncio.run(coro) == 2
        assert [x[1] for x in calls].index("remove_from_queue") > [x[1] for x in calls].index("play_queue")
    elif fail_at in ("prepend", "reused_prefix"):
        assert asyncio.run(coro) == len(track_ids)
        assert [row["media_content_id"] for row in queue] == ["song%3a" + i for i in track_ids]
    elif fail_at in ("resume_cleanup", "skip_resume_cleanup"):
        if fail_at == "resume_cleanup":
            with pytest.raises(RuntimeError, match="stopped while updating"):
                asyncio.run(coro)
        else:
            assert asyncio.run(coro) == 2
        assert [row["media_content_id"] for row in queue] == ["song%3a123", "song%3a456"]
        assert [data for _, name, data in calls if name == "resume"] == (
            [{"queue_id": "queue"}] if fail_at == "resume_cleanup" else []
        )
    else:
        with pytest.raises(asyncio.CancelledError if fail_at == "cancel" else RuntimeError):
            asyncio.run(coro)
        assert not any(name in ("clear_playlist", "remove_from_queue") for _, name, _ in calls)
    if fail_at == "add_before_join":
        assert [name for _, name, _ in calls] == ["play_media"]
    if fail_at in ("play", "cancel", "success"):
        assert [data["is_volume_muted"] for _, name, data in calls if name == "volume_mute"] == [True, False]
    if fail_at == "seek_after_staging":
        assert [data["seek_position"] for _, name, data in calls if name == "media_seek"] == [7]
    if fail_at in ("resume", "skip_resume"):
        assert [data for _, name, data in calls if name == "resume"] == ([{"queue_id": "queue"}] if fail_at == "resume" else [])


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


@pytest.mark.parametrize("outcome", [
    "moved", "duplicate", "changed_queue", "external_track", "ignored_position", "missing_binding",
    "incomplete", "truncated", "early_end", "owned_stop_lost", "pages", "changed_source",
])
def test_spotify_takeover_uses_the_owned_coordinator_and_order(monkeypatch, outcome):
    import asyncio
    from types import SimpleNamespace as NS

    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.takeover")
    ma, speaker = "media_player.ma", "media_player.sonos"
    prefix = "x-sonos-spotify:spotify%3atrack%3a"
    original = [{"media_content_id": prefix + "X" * 22}, {"media_content_id": prefix + "Y" * 22}]
    queue = original.copy()
    offset = 3
    ids = [f"{i:022d}" for i in range(1, 106 if outcome == "pages" else 7)]
    if outcome == "duplicate":
        ids[offset + 1] = ids[offset]
    items = [{"queue_item_id": f"entry-{i}", "name": "Same title",
              "media_item": {"provider": "spotify--account", "item_id": uid}}
             for i, uid in enumerate(ids)]
    if outcome == "incomplete":
        items[-1] = {"queue_item_id": "unplayable", "media_item": {"media_type": "radio"}}
    sequence = ids[offset:]
    coords = {"active_queue": "q", "media_duration": 190}
    states = {
        ma: NS(state="playing", attributes=coords),
        speaker: NS(state="playing", attributes={"media_content_id": "http://ma.test:8097/stream"}),
    }
    events = []
    update_id = 80
    source = {"provider": "spotify--account", "media_type": "playlist", "item_id": "Z" * 22}

    async def ma_call(hass, command, args):
        if command == "player_queues/get":
            return {"current_index": offset, "elapsed_time": 14, "state": states[ma].state, "items": len(ids),
                    "sources": [] if outcome == "changed_source" and len(queue) > len(original) else [source]}
        if command == "player_queues/items":
            start = args["offset"]
            events.append(("read", start))
            if outcome == "truncated":
                return items[start:start + 2] if start == offset else []
            return items[start:start + args["limit"]]
        if command == "player_queues/stop":
            assert queue[-2:] == original
            events.append(("stop", args))
            if outcome == "owned_stop_lost":
                raise TimeoutError
            states[ma].state = states[speaker].state = "idle"
            return None
        pytest.fail(f"unexpected MA command {command}")

    class Snapshot(list):
        pass

    def snapshot(*, max_items):
        assert max_items == 0
        result = Snapshot(NS(get_uri=lambda uri=row["media_content_id"]: uri) for row in queue)
        result.update_id = update_id
        return result

    def remove_range(arguments, *, timeout):
        nonlocal update_id
        assert arguments == [("InstanceID", 0), ("UpdateID", update_id),
                             ("StartingIndex", len(sequence) + 1), ("NumberOfTracks", 2)]
        assert timeout == 10
        events.append(("cleanup", {}))
        del queue[-2:]
        update_id += 1
        return {"NewUpdateID": str(update_id)}

    def positioned(link, *, position, timeout):
        assert link.startswith("https://open.spotify.com/track/") and timeout == 10
        uid = link.rsplit("/", 1)[-1]
        events.append(("add", uid))
        if outcome == "early_end":
            coords["media_duration"] = 13
        index = 0 if outcome == "ignored_position" and position == 2 else position - 1
        queue.insert(index, {"media_content_id": prefix + uid})
        return index + 1

    owner = NS(require_coordinator=lambda: None, share_link=NS(add_share_link_to_queue=positioned),
               get_current_track_info=lambda: {"playlist_position": "1", "uri": queue[0]["media_content_id"]},
               get_queue=snapshot, avTransport=NS(RemoveTrackRangeFromQueue=remove_range))
    def binding(hass, entity):
        assert entity == speaker
        if outcome == "missing_binding":
            raise RuntimeError("Set up the Sonos speaker")
        return owner

    async def service(hass, domain, name, data):
        events.append((name, data))
        if name == "play_queue":
            assert data["queue_position"] == 0
            assert [row["media_content_id"] for row in queue] == [prefix + uid for uid in sequence] + [r["media_content_id"] for r in original]
            states[speaker].state = "playing"
            states[speaker].attributes["media_content_id"] = prefix + ("H" * 22 if outcome == "external_track" else sequence[0])
        if name == "media_seek" and outcome == "changed_queue":
            queue.append({"media_content_id": prefix + "E" * 22})
        if name == "remove_from_queue":
            queue.pop(data["queue_position"])

    async def executor(func, *args):
        return func(*args)

    async def wait(hass, predicate, timeout):
        return predicate()

    monkeypatch.setattr(mod, "sonos_twins", lambda h, members: [speaker])
    monkeypatch.setattr(mod, "_sonos_uids", lambda h, entities: {"test-uid"})
    monkeypatch.setattr(mod, "_sonos_speaker", binding)
    monkeypatch.setattr(mod, "ma_call", ma_call)
    monkeypatch.setattr(mod, "_svc", service)
    monkeypatch.setattr(mod, "_wait", wait)
    monkeypatch.setattr(mod, "NATIVE_SETTLE_S", 0)
    hass = NS(states=states, data={}, services=sonos_queue_service(speaker, queue), async_add_executor_job=executor)
    run = mod.async_takeover(hass, ma)
    if outcome in ("moved", "duplicate", "pages"):
        assert asyncio.run(run) == len(sequence)
        assert [row["media_content_id"] for row in queue] == [prefix + uid for uid in sequence]
        assert [data["seek_position"] for action, data in events if action == "media_seek"] == [14]
        actions = [action for action, _ in events]
        assert actions.index("stop") < actions.index("play_queue") < actions.index("media_seek") < actions.index("cleanup")
        if outcome == "pages":
            assert ("read", offset + 100) in events
        return
    error = {
        "changed_queue": "Sonos queue changed", "external_track": "did not confirm playback",
        "ignored_position": "did not honor", "missing_binding": "Set up the Sonos speaker",
        "incomplete": "complete transferable", "truncated": "complete transferable", "early_end": "ended while", "changed_source": "Music Assistant queue changed",
    }
    with pytest.raises(TimeoutError if outcome == "owned_stop_lost" else RuntimeError, match=error.get(outcome)):
        asyncio.run(run)
    assert not any(action == "cleanup" for action, _ in events)
    if outcome in ("ignored_position", "missing_binding", "incomplete", "truncated", "changed_source"):
        assert queue == original


@pytest.mark.parametrize("position", [0, 1, 2, "existing", "duplicate"])
def test_takeover_uses_observed_apple_queue_position(monkeypatch, position):
    import asyncio
    from types import SimpleNamespace as NS

    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.takeover")
    ma, speaker = "media_player.ma", "media_player.sonos"
    states = {
        ma: NS(state="playing", attributes={"active_queue": "q"}),
        speaker: NS(state="playing", attributes={"media_content_id": "http://ma.test:8097/stream"}),
    }

    def row(item_id):
        return {
            "media_album_name": "", "media_artist": "", "media_title": "",
            "media_content_id": f"x-sonosapi-hls-static:song%3a{item_id}?sid=204",
        }

    queue = [row("200"), row("201")]
    expected_index = position if isinstance(position, int) else 0
    if position in ("existing", "duplicate"):
        queue.insert(0, row("100"))
    if position == "duplicate":
        queue.append(row("100"))
    calls = []

    async def ma_call(hass, command, args):
        if command == "player_queues/get":
            return {"current_index": 0}
        assert command == "player_queues/items"
        return [{"media_item": {"provider_domain": "apple_music", "item_id": "100"}}]

    async def service(hass, domain, name, data):
        calls.append(name)
        if name == "play_media":
            assert isinstance(position, int)
            assert data["media_content_id"] == "https://music.apple.com/us/song/x/100"
            queue.insert(position, row("100"))
            if position != 0:
                # Browse metadata can fill in after a write while the resource URI stays stable.
                last_original = next(entry for entry in queue if entry["media_content_id"] == row("201")["media_content_id"])
                last_original["media_title"] = "Known title"
        elif name == "play_queue":
            assert data["queue_position"] == expected_index
            assert len(queue) == 3
            states[speaker].attributes["media_content_id"] = queue[expected_index]["media_content_id"]
        elif name == "remove_from_queue":
            assert "play_queue" in calls
            assert queue[data["queue_position"]]["media_content_id"] != row("100")["media_content_id"]
            queue.pop(data["queue_position"])

    async def wait(hass, predicate, timeout): return predicate()
    async def noop(hass): return None

    monkeypatch.setattr(mod, "sonos_twins", lambda h, members: [speaker])
    monkeypatch.setattr(mod, "ma_call", ma_call)
    monkeypatch.setattr(mod, "ma_stream", noop)
    monkeypatch.setattr(mod, "_svc", service)
    monkeypatch.setattr(mod, "_wait", wait)
    hass = NS(states=states, data={}, services=sonos_queue_service(speaker, queue))
    coro = mod.async_takeover(hass, ma)
    if position == "duplicate":
        with pytest.raises(RuntimeError, match="multiple copies"):
            asyncio.run(coro)
        assert not calls
        assert len(queue) == 4
        return
    assert asyncio.run(coro) == 1
    assert calls.count("play_media") == (position != "existing")
    assert [entry["media_content_id"] for entry in queue] == [row("100")["media_content_id"]]


def test_sonos_queue_proof_rejects_indistinguishable_insertion():
    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.takeover")
    track = {"media_content_id": "x-sonosapi-hls-static:song%3a100?sid=204"}
    other = {"media_content_id": "x-sonosapi-hls-static:song%3a200?sid=204"}
    assert mod._insertion_index([track, other], [track, track.copy(), other], [("apple_music", "100")]) is None


def test_sonos_queue_proof_requires_one_insertion_for_the_full_block():
    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.takeover")
    tracks = [("spotify", "A" * 22), ("spotify", "B" * 22)]
    block = [{"media_content_id": "spotify%3atrack%3a" + item_id} for _, item_id in tracks]
    original = [block[0], {"media_content_id": "spotify%3atrack%3a" + "C" * 22}]
    assert mod._insertion_index(original, block + original, tracks) == 0
    assert mod._insertion_index(block, block + block, tracks) is None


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
