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
