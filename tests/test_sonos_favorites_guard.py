"""Sonos favorites, native playback and the Music Assistant queue."""
import shutil
import subprocess
from pathlib import Path

import pytest

JS = (Path(__file__).parent.parent / "custom_components/yadash/cards/sonos_cards/frontend/sonos-favorites.js").read_text()


def test_player_card_queue_edits_are_allowed():
    import ha_stub
    api = ha_stub.load("custom_components.yadash.cards.sonos_cards.ma_api")
    for op in ("move_item", "delete_item"):
        assert api.check_request("player_queues/" + op, {"queue_id": "speaker"}, False) is None


@pytest.mark.skipif(not shutil.which("node"), reason="needs node")
def test_native_apple_song_favorite_refreshes_after_reconnect():
    card = Path(__file__).parent.parent / "custom_components/yadash/cards/sonos_cards/frontend/advanced-media-card.js"
    subprocess.run(["node", "-e", """
        const assert = require("node:assert/strict");
        const classes = new Map(), requests = [];
        global.customElements = {get: k => classes.get(k), define: (k,v) => classes.set(k,v)};
        global.HTMLElement = class {};
        global.window = {addEventListener(){}, removeEventListener(){}, maApi(cmd, op, args) {
            return new Promise(resolve => requests.push({uri:args.uri, resolve}));
        }};
        require(process.argv[1]);
        const Card = classes.get("advanced-media-card"), player = new Card();
        const entity = "media_player.sonos", attrs = {media_title:"Song", media_content_id:"x-sonos:song%253A123"};
        const h = {states:{[entity]:{attributes:attrs}}};
        Object.assign(player, {_root:{}, _nat:entity, _ps:()=>entity, _ctl:()=>entity, _sk:()=>entity,
            _prog(){}, _ms(){}, _fs:{classList:{remove(){}}}, _favShow(f){this.result = f;}});
        Object.defineProperty(player, "hass", {set(value) {
            this._hass = value;
            if (this._dl) return;
            this._dl = [attrs];
            this._favSync(value, {entity}, attrs, "Song");
        }});
        player.hass = h;
        player.disconnectedCallback();
        player.connectedCallback();
        assert.deepEqual(requests.map(r=>r.uri), ["apple_music://track/123", "apple_music://track/123"]);
        requests[1].resolve({favorite:true});
        requests[0].resolve({favorite:false});
        setImmediate(()=>assert.equal(player.result.on, true));
    """, str(card.resolve())], check=True)


def test_merged_favorite_tag():
    assert 'return "S + MA"' in JS and "x.ma_too = true" in JS


def test_long_press_does_not_lift_the_cover():
    assert ".t img{pointer-events:none;-webkit-touch-callout:none;-webkit-user-drag:none}" in JS


def test_top_up_rechecks_playback_after_lookup_and_each_add(monkeypatch):
    import asyncio
    from types import SimpleNamespace as NS

    import ha_stub
    topup = ha_stub.load("custom_components.yadash.cards.sonos_cards.topup")
    monkeypatch.setattr(topup, "keep_playing_on", lambda _: True)
    speaker, member = "media_player.sonos", "media_player.member"
    tracks = [{"provider_mappings": [{"provider_domain": "apple_music", "item_id": str(i)}]} for i in [31, 32]]

    async def verify(change):
        attrs = {"group_members": [speaker, member], "media_content_id": "song%253a30", "queue_position": 1}
        states = {eid: NS(state="playing", attributes=dict(attrs)) for eid in (speaker, member)}
        calls = []

        async def service(domain, action, data, **kwargs):
            if action == "get_queue":
                return {speaker: []}
            calls.append(data["entity_id"])
            if change == "after_append":
                states[speaker].attributes["queue_position"] = 2

        async def lookup(*args):
            if change == "during_lookup":
                states[speaker].attributes["media_content_id"] = "song%3a80"
            if change == "regroup":
                states[member].attributes["group_members"] = [member]
            return tracks

        monkeypatch.setattr(topup, "ma_call", lookup)
        hass = NS(states=states, data={}, services=NS(async_call=service))
        added = await topup.async_top_up(hass, member, "30")
        assert added == len(calls)
        assert calls == [speaker] * {"during_lookup": 0, "regroup": 0, "after_append": 1, None: 2}[change]

    for change in ("during_lookup", "regroup", "after_append", None):
        asyncio.run(verify(change))


def test_explicit_music_assistant_entry_never_falls_through_to_another_server():
    import asyncio
    from types import SimpleNamespace as NS
    from unittest.mock import AsyncMock, MagicMock

    import ha_stub
    api = ha_stub.load("custom_components.yadash.cards.sonos_cards.ma_api")
    main, secondary = AsyncMock(return_value="main"), AsyncMock(return_value="secondary")
    def entry(entry_id, handler):
        return NS(entry_id=entry_id, disabled_by=None, runtime_data=NS(mass=NS(send_command=handler)), data={})
    hass = NS(config_entries=NS(async_entries=lambda _: [entry("main", main), entry("secondary", secondary)]),
              services=MagicMock())
    assert asyncio.run(api.ma_call(hass, "providers", entry_id="secondary")) == "secondary"
    with pytest.raises(api.MaUnavailable, match="selected"):
        asyncio.run(api.ma_call(hass, "providers", entry_id="retired"))
    main.assert_not_awaited()
    secondary.assert_awaited_once()
    hass.services.has_service.assert_not_called()


def test_simultaneous_preference_writes_compare_and_commit_per_user(monkeypatch):
    import asyncio
    import sys
    from types import SimpleNamespace as NS

    import ha_stub
    api = ha_stub.load("custom_components.yadash.cards.sonos_cards.ma_api", websocket_handlers=True)
    records = {user: {} for user in ("first", "second")}
    results = {}

    async def scenario():
        started, allow_commit = asyncio.Event(), asyncio.Event()

        async def user_store(hass, user_id):
            data = records[user_id]
            async def write(key, value):
                started.set()
                await allow_commit.wait()
                data[key] = value
            return NS(data=data, async_set_item=write)

        monkeypatch.setitem(sys.modules, "homeassistant.components.frontend.storage",
                            NS(async_user_store=user_store))
        hass = NS(data={})

        async def write(user, msg_id, before, value):
            conn = NS(user=NS(id=user), send_result=lambda i, r: results.update({i: r}))
            await api.ws_save_preferences(hass, conn, {"id": msg_id, "before": before, "value": value})

        first = asyncio.create_task(write("first", 1, {}, {"list": "Radio"}))
        await started.wait()
        pending = asyncio.create_task(write("first", 2, {}, {"hist": ["test"]}))
        await asyncio.sleep(0)
        allow_commit.set()
        await asyncio.gather(first, pending)
        before = results[2]["value"]
        await write("first", 3, before, {**before, "hist": ["test"]})
        await write("second", 4, {}, {"list": "Playlists"})

    asyncio.run(scenario())
    assert results == {1: {"saved": True}, 2: {"saved": False, "value": {"list": "Radio"}},
                       3: {"saved": True}, 4: {"saved": True}}
    assert records == {"first": {"sonos_favorites": {"list": "Radio", "hist": ["test"]}},
                       "second": {"sonos_favorites": {"list": "Playlists"}}}


def test_playlist_advance_never_retried_after_lost_reply(monkeypatch):
    import asyncio
    from types import SimpleNamespace as NS
    from unittest.mock import AsyncMock
    import ha_stub

    api = ha_stub.load("custom_components.yadash.cards.sonos_cards.ma_api")
    client = NS(send_command=AsyncMock(side_effect=ConnectionResetError("lost reply")))
    entry = NS(disabled_by=None, runtime_data=NS(mass=client), data={})
    hass = NS(config_entries=NS(async_entries=lambda _: [entry]),
              services=NS(has_service=lambda *a: True, async_call=AsyncMock(return_value={"content": "fallback"})))
    with pytest.raises(ConnectionResetError):
        asyncio.run(api.ma_call(hass, "player_queues/next"))
    hass.services.async_call.assert_not_called()
    assert asyncio.run(api.ma_call(hass, "providers")) == "fallback"
    assert api._may_retry("player_queues/next", ConnectionRefusedError())


def test_stream_host_recovers_after_partial_settings_response(monkeypatch):
    import asyncio
    from types import SimpleNamespace as NS
    from unittest.mock import AsyncMock
    import ha_stub

    api = ha_stub.load("custom_components.yadash.cards.sonos_cards.ma_api", websocket_handlers=True)
    now = [1000]
    monkeypatch.setattr(api, "time", NS(monotonic=lambda: now[0]))
    lookup = AsyncMock(side_effect=[8111, TimeoutError(), 8111, "demo.local"])
    monkeypatch.setattr(api, "ma_call", lookup)
    hass = NS(data={})
    assert asyncio.run(api.ma_stream(hass))["port"] == 8111
    assert api.stream_port(hass) == 8111
    assert asyncio.run(api.ma_stream(hass))["port"] == 8111
    assert lookup.await_count == 2
    now[0] += api.RETRY_S + 1
    assert asyncio.run(api.ma_stream(hass))["host"] == "demo.local"


@pytest.mark.skipif(not shutil.which('node'), reason='needs node')
def test_up_next_retries_failed_lookup_and_cancels_stale_retry():
    card = Path(__file__).parent.parent / 'custom_components/yadash/cards/sonos_cards/frontend/advanced-media-card.js'
    subprocess.run(['node', '-e', r'''
        const assert = require('node:assert/strict');
        const classes = new Map(), timers = [];
        global.HTMLElement = class {};
        global.customElements = {get:k=>classes.get(k), define:(k,v)=>classes.set(k,v)};
        global.window = {addEventListener(){}, removeEventListener(){}};
        let calls = 0;
        window.maApi = async (h, cmd) => {
          calls++;
          if (calls === 1) throw Error('offline');
          if (cmd === 'player_queues/get') return {current_index:0};
          return [{name:'Song'}, {name:'Next', queue_item_id:'2'}];
        };
        global.setTimeout = fn => {const t = {fn}; timers.push(t); return t};
        global.clearTimeout = t => {if (t) t.cancelled = true};
        require(process.argv[1]);
        const p = new (classes.get('advanced-media-card'))();
        Object.assign(p, {isConnected:true, _pfLive:true, _config:{}, _hass:{states:{}},
          _xTarget:()=>'', _root:{classList:{remove(){},toggle(){}}}, _srA(){}});
        p._pf({active_queue:'q',media_title:'Song'});
        setImmediate(()=>{assert.equal(calls,1); assert.equal(timers.length,1);
          timers[0].fn();
          setImmediate(()=>{assert.equal(p._nx[0].title,'Next');
            p._pf({active_queue:'q2',media_title:'Other'}); p._cancelPrefetch();
            assert.equal(p._pfRequest,null);
          });
        });
    ''', str(card.resolve())], check=True)


@pytest.mark.skipif(not shutil.which('node'), reason='needs node')
def test_station_fallback_notifies_only_after_success():
    card = Path(__file__).parent.parent / 'custom_components/yadash/cards/sonos_cards/frontend/sonos-favorites.js'
    subprocess.run(['node', '-e', r'''
        const assert = require('node:assert/strict');
        const classes = new Map(), events = [];
        global.HTMLElement = class {};
        global.customElements = {get:k=>classes.get(k), define:(k,v)=>classes.set(k,v)};
        global.CustomEvent = class {constructor(type, opts){this.type=type; this.detail=opts.detail;}};
        global.window = {dispatchEvent(){}, addEventListener(){}, __sfStore:{get(){return []},set(){}}};
        require(process.argv[1]);
        const p = new (classes.get('sonos-favorites'))();
        let reject = false;
        Object.assign(p, {_c:{entity:'media_player.sonos'}, _source:{}, _sonos:()=> 'media_player.sonos',
          _sonosOnly:()=>true, _amLink:async()=>null, _svVer:x=>x,
          _playScope:()=>({current:()=>true, active:()=>true}), _station:async()=>{throw Error('offline')},
          _me:()=> 'media_player.ma', dispatchEvent:e=>events.push(e),
          _h:{callService:async()=>{if(reject) throw Error('MA offline')}}});
        const it={ma:true,kind:'station',media_content_id:'apple_music://playlist/ra.test'};
        (async()=>{await p._play(it);assert.equal(events[0].detail.message,'Using Music Assistant for playback.');
          events.length=0; reject=true;await assert.rejects(p._play(it));assert.equal(events.length,0);
        })().catch(e=>{console.error(e);process.exitCode=1});
    ''', str(card.resolve())], check=True)
