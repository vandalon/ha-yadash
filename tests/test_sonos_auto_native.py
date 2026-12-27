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

    return SimpleNamespace(async_call=get_queue)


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
    "moved", "spotify_only", "direct", "refused", "unchanged", "wrong_entry", "queue_changed",
    "other_track", "unavailable", "unknown_queue", "tail_misplaced", "cleanup_interrupted", "prepend", "middle",
    "source_queue_edit", "source_track_changed", "external_add", "positioned", "position_ignored",
    "positioned_duplicate", "positioned_cleanup_conflict", "positioned_late_stop", "positioned_stop_first",
])
def test_takeover_spotify_uses_native_links_and_checks_playback(monkeypatch, outcome):
    import asyncio
    from types import SimpleNamespace as NS

    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.takeover")
    ma, speaker = "media_player.ma", "media_player.sonos"
    first, last = "A" * 22, "b" * 22
    uses_position = outcome.startswith("positioned") or outcome == "position_ignored"
    was_playing = outcome in ("positioned_late_stop", "positioned_stop_first")
    states = {
        ma: NS(state="playing" if was_playing else "paused", attributes={"active_queue": "q"}),
        speaker: NS(state="playing", attributes={
            "queue_size": 7, "media_content_id": "http://ma.test:8097/stream", "media_playlist": "Music Assistant",
        }),
    }
    if outcome == "tail_misplaced":
        states[speaker].attributes.update(queue_position=2, queue_size=12)
    calls = []
    original = [{"media_content_id": "song%3a200"}, {"media_content_id": "song%3a201"}]
    queue = original.copy()

    def spotify(item_id, available=True):
        return {"provider_instance": "spotify--account", "provider_domain": "spotify", "item_id": item_id, "available": available}

    def apple(item_id):
        return {"provider_instance": "apple_music--account", "provider_domain": "apple_music", "item_id": item_id}

    items = [
        {"media_item": {"provider": "library", "item_id": "1", "provider_mappings": [
            spotify(first, outcome != "unavailable"), *([] if outcome in ("spotify_only", "unavailable") else [apple("100")])
        ]}, "streamdetails": {"provider": "spotify--account", "item_id": first}},
        {"media_item": {"media_type": "radio", "provider": "library", "item_id": "2", "provider_mappings": [apple("199")]}},
        {"media_item": {"provider": "apple_music--account", "item_id": "101", "provider_mappings": [apple("101")]}},
        {"media_item": {"provider": "library", "item_id": "3", "provider_mappings": [apple("102"), spotify(last)]}},
    ]
    if outcome == "direct":
        items[0] = {"media_item": {"provider": "spotify--account", "item_id": first}}
    if outcome == "positioned_duplicate":
        items.insert(1, {**items[0], "queue_item_id": "repeat"})

    def positioned(link, *, position, timeout):
        assert position == 1 + sum(name == "positioned_add" for name, _ in calls) and timeout == 10
        calls.append(("positioned_add", {"media_content_id": link, "position": position}))
        item_id = link.rsplit("/", 1)[-1]
        prefix = "spotify%3atrack%3a" if "open.spotify.com" in link else "song%3a"
        index = 0 if outcome == "position_ignored" and len(queue) == 3 else position - 1
        queue.insert(index, {"media_content_id": prefix + item_id})
        return index + 1

    async def ma_call(hass, command, args):
        if command == "player_queues/get":
            return {"current_index": 3, "elapsed_time": 14, "state": states[ma].state}
        if command == "player_queues/stop" and was_playing:
            assert queue[-2:] == original and len(queue) == 5
            calls.append(("ma_stop", args))
            states[ma].state = states[speaker].state = "idle"
            return None
        if command == "player_queues/play" and outcome == "positioned_late_stop":
            calls.append(("ma_resume", args))
            states[ma].state = "playing"
            return None
        assert command == "player_queues/items" and args["offset"] == 3
        if outcome == "source_queue_edit" and len(queue) > len(original):
            return [{"queue_item_id": "different", **item} for item in items]
        return items

    async def service(hass, domain, name, data):
        calls.append((name, data))
        if name == "play_media":
            assert data["enqueue"] == "add"
            if outcome == "refused":
                raise RuntimeError("Sonos refused the Spotify link")
            if outcome == "unchanged":
                states[speaker].attributes["queue_size"] = 8
                return
            item_id = data["media_content_id"].rsplit("/", 1)[-1]
            cid = ("spotify%3atrack%3a" if "open.spotify.com" in data["media_content_id"] else "song%3a") + item_id
            row = {"media_content_id": "spotify%3atrack%3a" + last if outcome == "wrong_entry" else cid}
            if outcome == "prepend" or (outcome == "tail_misplaced" and item_id == "101"):
                queue.insert(0, row)
            elif outcome == "middle":
                queue.insert(1, row)
            else:
                queue.append(row)
            if outcome == "source_track_changed" and item_id == "101":
                states[ma].attributes["media_title"] = "New song"
            if outcome == "external_add" and item_id == "101":
                queue.insert(0, {"media_content_id": "song%3a500"})
        if name == "remove_from_queue":
            queue.pop(data["queue_position"])
            if outcome == "cleanup_interrupted":
                queue.insert(0, {"media_content_id": "song%3a500"})
        if name == "media_seek" and outcome == "queue_changed":
            queue[0], queue[1] = queue[1], queue[0]
        if name == "play_queue":
            assert data["queue_position"] == (0 if uses_position else {"prepend": 0, "middle": 1}.get(outcome, 2))
            index = data["queue_position"]
            expected = [
                "spotify%3atrack%3a" + first, "song%3a101", "spotify%3atrack%3a" + last,
            ]
            if outcome == "positioned_duplicate":
                expected.insert(1, expected[0])
            assert [row["media_content_id"] for row in queue[index:index + len(expected)]] == expected
            assert all(row in queue for row in original)
            states[speaker].state = "playing"
            item_id = last if outcome == "other_track" else first
            states[speaker].attributes["media_content_id"] = (
                "spotify%3atrack%3a" + item_id if outcome == "spotify_only"
                else "x-sonos-spotify:spotify%253Atrack%253A" + item_id + "?sid=9"
            )
        if name == "media_pause":
            states[speaker].state = "paused"

    async def wait(hass, predicate, timeout): return predicate()
    async def noop(hass): return None

    monkeypatch.setattr(mod, "sonos_twins", lambda h, members: [speaker])
    monkeypatch.setattr(mod, "ma_call", ma_call)
    monkeypatch.setattr(mod, "ma_stream", noop)
    monkeypatch.setattr(mod, "_svc", service)
    monkeypatch.setattr(mod, "_wait", wait)
    hass = NS(states=states, data={}, services=sonos_queue_service(speaker, None if outcome == "unknown_queue" else queue))
    if uses_position:
        states[speaker].attributes.update(queue_position=2, queue_size=12)
        monkeypatch.setattr(mod, "NATIVE_SETTLE_S", 0)
        registry = NS(platform="sonos", config_entry_id="config", unique_id="speaker-id")
        monkeypatch.setattr(mod.er, "async_get", lambda h: NS(async_get=lambda entity: registry if entity == speaker else None))
        update_id = 80

        class QueueSnapshot(list):
            pass

        def authoritative_queue(*, max_items):
            assert max_items == 0
            result = QueueSnapshot(NS(get_uri=lambda uri=row["media_content_id"]: uri) for row in queue)
            result.update_id = update_id
            if outcome == "positioned_cleanup_conflict":
                result.append(NS(get_uri=lambda: "song%3a987"))
            return result

        def remove_range(arguments, *, timeout):
            nonlocal update_id
            assert arguments == [
                ("InstanceID", 0), ("UpdateID", update_id), ("StartingIndex", len(queue) - 1), ("NumberOfTracks", 2),
            ]
            assert timeout == 10
            calls.append(("remove_range", {}))
            del queue[-2:]
            update_id += 1
            if outcome == "positioned_late_stop":
                states[ma].state = states[speaker].state = "idle"
            return {"NewUpdateID": str(update_id)}

        soco = NS(get_current_track_info=lambda: {
            "playlist_position": "1", "uri": states[speaker].attributes["media_content_id"],
        }, get_queue=authoritative_queue, avTransport=NS(RemoveTrackRangeFromQueue=remove_range))
        target = NS(available=True, coordinator=None, share_link=NS(add_share_link_to_queue=positioned), soco=soco)
        entry = NS(runtime_data=NS(unique_id_speaker_mappings={"speaker-id": target}))
        hass.config_entries = NS(async_get_entry=lambda config_id: entry if config_id == "config" else None)

        async def executor(func, *args):
            return func(*args)

        hass.async_add_executor_job = executor
    coro = mod.async_takeover(hass, ma)
    if outcome == "position_ignored":
        with pytest.raises(RuntimeError, match="did not honor the requested queue position"):
            asyncio.run(coro)
        assert queue == original
        assert [name for name, _ in calls] == ["positioned_add", "positioned_add", "remove_from_queue", "remove_from_queue"]
        assert states[ma].state == "paused"
        return
    if outcome == "positioned_cleanup_conflict":
        with pytest.raises(RuntimeError, match="The Sonos queue changed"):
            asyncio.run(coro)
        assert queue[-2:] == original
        assert not any(name.startswith("remove") for name, _ in calls)
        return
    if outcome == "positioned_late_stop":
        with pytest.raises(RuntimeError, match="Sonos playback changed"):
            asyncio.run(coro)
        assert calls[-1] == ("ma_resume", {"queue_id": "q"})
        assert states[ma].state == "playing"
        return
    if outcome == "unavailable":
        assert asyncio.run(coro) == 0
        assert calls == []
        return
    if outcome == "unknown_queue":
        with pytest.raises(RuntimeError, match="did not return its queue"):
            asyncio.run(coro)
        assert calls == []
        assert queue == original
        return
    if outcome in ("tail_misplaced", "source_track_changed", "source_queue_edit"):
        with pytest.raises(RuntimeError, match="could not stage|Playback changed|queue changed") as failure:
            asyncio.run(coro)
        if outcome == "tail_misplaced":
            message = str(failure.value)
            assert "forward add out of order (queue 3 to 4, index 0, expected 3, transport position 2)" in message
            assert "reverse add gap (queue 3 to 4, index 0, expected 2, transport position 2)" in message
            assert first not in message and "ma.test" not in message
        assert queue == original
        assert states[speaker].attributes["media_content_id"] == "http://ma.test:8097/stream"
        assert {name for name, _ in calls} == {"play_media", "remove_from_queue"}
        return
    if outcome == "external_add":
        with pytest.raises(RuntimeError, match="did not confirm"):
            asyncio.run(coro)
        assert [name for name, _ in calls] == ["play_media", "play_media"]
        assert queue[0]["media_content_id"] == "song%3a500"
        assert queue[1:3] == original
        assert states[speaker].attributes["media_content_id"] == "http://ma.test:8097/stream"
        return
    if outcome == "cleanup_interrupted":
        with pytest.raises(RuntimeError, match="queue changed"):
            asyncio.run(coro)
        assert sum(name == "remove_from_queue" for name, _ in calls) == 1
        assert queue[0]["media_content_id"] == "song%3a500"
        return
    if outcome in ("refused", "unchanged", "wrong_entry", "queue_changed", "other_track"):
        with pytest.raises(RuntimeError, match="refused|did not confirm|queue changed"):
            asyncio.run(coro)
        assert calls[0][1]["media_content_id"] == "https://open.spotify.com/track/" + first
        assert all(name != "remove_from_queue" for name, _ in calls)
        if outcome in ("refused", "unchanged", "wrong_entry"):
            assert [name for name, _ in calls] == ["play_media"]
            assert states[speaker].attributes["media_content_id"] == "http://ma.test:8097/stream"
            assert queue[:2] == original
            if outcome != "wrong_entry":
                assert queue == original
        if outcome == "other_track":
            assert [data["is_volume_muted"] for name, data in calls if name == "volume_mute"] == [True, False]
        return
    assert asyncio.run(coro) == (4 if outcome == "positioned_duplicate" else 3)
    expected_links = [
        "https://open.spotify.com/track/" + first,
        "https://music.apple.com/us/song/x/101",
        "https://open.spotify.com/track/" + last,
    ]
    if outcome == "positioned_duplicate":
        expected_links.insert(1, expected_links[0])
    assert [data["media_content_id"] for name, data in calls if name in ("play_media", "positioned_add")] == (
        expected_links[:2] + expected_links[::-1] if outcome in ("prepend", "middle") else expected_links
    )
    assert [data["seek_position"] for name, data in calls if name == "media_seek"] == [14]
    assert states[speaker].state == ("playing" if was_playing else "paused")
    expected_queue = [
        "spotify%3atrack%3a" + first, "song%3a101", "spotify%3atrack%3a" + last,
    ]
    if outcome == "positioned_duplicate":
        expected_queue.insert(1, expected_queue[0])
    assert [row["media_content_id"] for row in queue] == expected_queue
    sequence = [name for name, _ in calls]
    seek = sequence.index("media_seek")
    assert sequence.index("play_queue") < seek
    if was_playing:
        assert sequence.index("ma_stop") < sequence.index("play_queue")
    cleanup = "remove_range" if outcome.startswith("positioned") else "remove_from_queue"
    assert cleanup in sequence[seek + 1:]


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


@pytest.mark.parametrize("outcome", [
    "album", "playlist", "already_staged", "shuffle", "catalog_changed", "multiple_sources",
    "partial", "wrong_order", "no_change", "ma_queue_changed", "ambiguous",
    "autoplay_tail", "tail_misplaced", "tail_already_staged", "positioned_autoplay",
])
def test_takeover_stages_an_exact_spotify_collection(monkeypatch, outcome):
    import asyncio
    from types import SimpleNamespace as NS

    mod = ha_stub.load("custom_components.yadash.cards.sonos_cards.takeover")
    ma, speaker = "media_player.ma", "media_player.sonos"
    instance, collection_id = "spotify--account", "Z" * 22
    fallback = outcome in ("shuffle", "catalog_changed", "multiple_sources")
    positioned = outcome == "positioned_autoplay"
    autoplay = positioned or outcome in ("autoplay_tail", "tail_misplaced", "tail_already_staged")
    kind = "playlist" if outcome == "playlist" else "album"
    offset = 0 if kind == "playlist" else 1 if fallback else 11 if autoplay else 4
    ids = [f"{i:022d}" for i in range(1, 39 if autoplay else 4 if fallback else 16)]
    catalog_ids = ids[:15]
    source = {"provider": instance, "media_type": kind, "item_id": collection_id}
    sources = [source, {"provider": "spotify", "media_type": "artist"}] if outcome == "multiple_sources" else [source]
    media = [{"provider": instance, "media_type": "track", "item_id": item_id} for item_id in ids]
    items = [{"queue_item_id": "entry-" + item["item_id"], "media_item": item} for item in media]
    if autoplay:
        items = [{
            "queue_item_id": "entry-" + item_id,
            "media_item": {
                "provider": "library", "media_type": "track", "item_id": str(i),
                "provider_mappings": [{"provider_domain": "spotify", "provider_instance": instance, "item_id": item_id}],
            },
        } for i, item_id in enumerate(ids)]
        items[offset]["streamdetails"] = {"provider": instance, "item_id": ids[offset]}
    states = {
        ma: NS(state="paused", attributes={"active_queue": "q"}),
        speaker: NS(state="playing", attributes={"media_content_id": "http://ma.test:8097/stream"}),
    }
    if autoplay:
        states[speaker].attributes.update(queue_position=5, queue_size=12)

    def row(item_id):
        return {"media_content_id": "x-sonos-spotify:spotify%3atrack%3a" + item_id}

    original = [row("P" * 22), row("Q" * 22)]
    queue = original.copy()
    if outcome in ("already_staged", "ambiguous", "tail_already_staged"):
        queue[1:1] = [row(item_id) for item_id in ids]
    if outcome == "ambiguous":
        queue.extend(row(item_id) for item_id in ids)
    calls = []

    async def ma_call(hass, command, args):
        if command == "player_queues/get":
            return {"current_index": offset, "elapsed_time": 14, "items": len(ids),
                    "shuffle_enabled": outcome == "shuffle", "sources": sources, "dont_stop_the_music_enabled": autoplay}
        if command == "player_queues/items":
            start = args["offset"]
            return [item.copy() for item in items[start:start + args["limit"]]]
        if positioned:
            pytest.fail("The positioned transfer must use the exact tracks without expanding the album")
        assert command == f"music/{kind}s/{kind}_tracks"
        assert args == {"item_id": collection_id, "provider_instance_id_or_domain": instance}
        catalog = media[:len(catalog_ids)]
        return catalog[::-1] if outcome == "catalog_changed" else catalog

    async def service(hass, domain, name, data):
        collection_staged = any(name == "play_media" and f"/{kind}/" in data["media_content_id"] for name, data in calls)
        calls.append((name, data))
        if name == "play_media":
            assert data["enqueue"] == "add"
            link = data["media_content_id"]
            if "/track/" in link:
                # The device can place individual ADDs at different indices.
                if collection_staged and autoplay:
                    index = 0 if outcome == "tail_misplaced" else len(queue) - 1
                elif autoplay:
                    attempt = sum(name == "play_media" for name, _ in calls)
                    index = (1, 1, 2, 3)[attempt - 1]
                else:
                    index = len(queue) if fallback or sum(name == "play_media" for name, _ in calls) % 2 else 0
                queue.insert(index, row(link.rsplit("/", 1)[-1]))
            elif outcome != "no_change":
                assert link == f"https://open.spotify.com/{kind}/{collection_id}"
                staged = catalog_ids[:-1] if outcome == "partial" else catalog_ids[::-1] if outcome == "wrong_order" else catalog_ids
                queue[1:1] = [row(item_id) for item_id in staged]
                if outcome == "ma_queue_changed":
                    items[0]["queue_item_id"] = "changed"
        elif name == "play_queue":
            index = data["queue_position"]
            assert index == (0 if positioned else 2 if fallback else 1 + offset)
            assert all(entry in queue for entry in original)
            assert queue[index:index + len(ids) - offset] == [row(item_id) for item_id in ids[offset:]]
            states[speaker].attributes["media_content_id"] = queue[index]["media_content_id"]
        elif name == "remove_from_queue":
            queue.pop(data["queue_position"])

    async def wait(hass, predicate, timeout): return predicate()
    async def noop(hass): return None

    monkeypatch.setattr(mod, "sonos_twins", lambda h, members: [speaker])
    monkeypatch.setattr(mod, "ma_call", ma_call)
    monkeypatch.setattr(mod, "ma_stream", noop)
    monkeypatch.setattr(mod, "_svc", service)
    monkeypatch.setattr(mod, "_wait", wait)
    hass = NS(states=states, data={}, services=sonos_queue_service(speaker, queue))
    if positioned:
        target = object()

        def append(receiver, link, position):
            assert receiver is target and position == len(queue) - len(original) + 1 and "/track/" in link
            calls.append(("positioned_add", {"media_content_id": link}))
            queue.insert(position - 1, row(link.rsplit("/", 1)[-1]))
            return position

        def remove_suffix(receiver, snapshot, count):
            assert receiver is target and snapshot == queue and queue[count:] == original
            del queue[count:]

        async def executor(func, *args):
            return func(*args)

        monkeypatch.setattr(mod, "_sonos_speaker", lambda h, entity: target)
        monkeypatch.setattr(mod, "_positioned_sonos_add", append)
        monkeypatch.setattr(mod, "_remove_sonos_suffix", remove_suffix)
        monkeypatch.setattr(mod, "NATIVE_SETTLE_S", 0)
        hass.async_add_executor_job = executor
    coro = mod.async_takeover(hass, ma)
    if outcome == "ambiguous":
        with pytest.raises(RuntimeError, match="multiple copies"):
            asyncio.run(coro)
        assert calls == []
        assert len(queue) == 2 + len(ids) * 2
        return
    if outcome == "tail_misplaced":
        with pytest.raises(RuntimeError, match="could not stage the tracks after the Spotify album"):
            asyncio.run(coro)
        assert queue == original
        assert [name for name, _ in calls[:2]] == ["play_media", "play_media"]
        assert all(name == "remove_from_queue" for name, _ in calls[2:])
        assert states[speaker].attributes["media_content_id"] == "http://ma.test:8097/stream"
        return
    if outcome in ("partial", "wrong_order", "no_change", "ma_queue_changed"):
        with pytest.raises(RuntimeError, match="did not confirm|Music Assistant queue changed"):
            asyncio.run(coro)
        assert states[speaker].attributes["media_content_id"] == "http://ma.test:8097/stream"
        if outcome == "ma_queue_changed":
            assert queue == original
            assert {name for name, _ in calls} == {"play_media", "remove_from_queue"}
        else:
            assert [name for name, _ in calls] == ["play_media"]
            assert queue[0] == original[0] and queue[-1] == original[1]
        return
    assert asyncio.run(coro) == len(ids) - offset
    links = [data["media_content_id"] for name, data in calls if name in ("play_media", "positioned_add")]
    if outcome in ("already_staged", "tail_already_staged"):
        assert links == []
    elif fallback or positioned:
        assert links == ["https://open.spotify.com/track/" + item_id for item_id in ids[offset:]]
    else:
        assert links == [f"https://open.spotify.com/{kind}/{collection_id}"] + [
            "https://open.spotify.com/track/" + item_id for item_id in ids[len(catalog_ids):]
        ]
    assert [data["seek_position"] for name, data in calls if name == "media_seek"] == [14]
    assert queue == [row(item_id) for item_id in ids[offset:]]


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
