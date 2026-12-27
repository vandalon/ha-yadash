/* advanced-media-card: custom:advanced-media-card (formerly custom:sonos-player, still registered as an alias) - our own media player card (replaces the stock media-control card + its card_mod + tap overlay).
   Config: entity (shown), ctl (entity the buttons / seek drive, default = entity), ps (entity whose state drives the play / pause icon and the play-pause button: the Sonos twin, MA keeps saying "playing" after a pause; default = ctl), nobg (transparent, white text, no artwork / progress: a banner card sits behind),
           stale (binary_sensor that is on while a radio stream's metadata is stale: shows the station / album name instead of the song),
           tap_action / hold_action ({action: navigate, navigation_path} | {action: more-info, entity} | {action: none}),
           hide: list of parts to hide: prev, play, next, seek (progress bar), shuf, rep, se (speech enhancement), title, artist (e.g. hide: [prev, next] for a play-only card),
           seek_hold: ms to press and hold the progress bar before it can be scrubbed on a touch screen (default 350; moving earlier = scroll), tap_to_seek: true = a plain tap seeks, seek_hint: text shown in the card when someone slides the bar without holding first (false = none),
           bg: CSS background used when there is no artwork, bg_light / fg_light: the same for a light theme (default: bg / fg); watermark: SVG path drawn faint on the right (no artwork, no app);
           keep_name: title always = name, subtitle = current app / source, or Idle / Off (TV + Apple TV cards; no app look while idle),
           apps: [{match, exact, bg, fg, bg_light, fg_light, logo | text, w, h}]: when app_name / source contains `match` (exact: equals it) the card shows that app's background + logo (/local/app-logos/<logo>.svg) instead of artwork,
           noart: true = ignore the entity picture (the TV's is a source icon); a radio stream shows the station banner (/local/<Station>_banner.png, station found via the luisterradio.fm list) as its cover, else Music Assistant's art,
           name: title when nothing is playing (instead of the entity name), sub_attrs: [attr, ...] first non-empty attribute shown under the title when there is no artist (e.g. app_name, source),
           tv: media_player of the TV connected to the speaker, tv_inputs: {source-name part: media_player} (a TV input with its own player, e.g. {atv: media_player.apple_tv}: that player's app is used), tv_apps: same list as apps, used on the TV input:
           on the TV input the background icon is a soundbar (tv_icon: "soundbar", default) or follows the input (tv_icon: "input": broadcast TV / HDMI / Apple TV / Spotify / AirPlay / Bluetooth / cast / game / TV) and a known app shows its own background + logo,
           (the progress bar only shows while the player is playing or paused; the buttons always show, also while idle / off / unavailable: idle_controls: false hides them then),
           (while the speaker's source is its TV input - Sonos soundbar, source TV / content id x-sonos-htastream: - the card shows the source name, no artwork / queue / seek (prev / play / next stay), whatever the shown entity still holds),
   native: the Sonos-integration entity (default: the first of entity / skip / ps / ctl that is a Sonos; false = off): while it plays something Music Assistant did not start (no MA stream: e.g. an Apple Music share link,
           a Sonos favourite; not the TV input) the card uses it for everything - title / artist / art, progress + seek, buttons, Up next (sonos.get_queue / play_queue / remove_from_queue; no reorder there);
           Next on the last song of the Sonos queue = Music Assistant radio from that song (similar songs, like MA's own "keep playing").
           While Music Assistant plays on Sonos speakers only, the Up next sheet offers "Play on Sonos" (the built-in yadash.sonos_takeover service moves the same song, position and rest of the queue);
           auto_native: off | ask (default: a centred "Play on Sonos again?" dialog when the last non-Sonos speaker leaves the group) | auto (move at once). Visual editor: all options.
   show_fav: star next to the song title (default true): filled = the song is a Music Assistant favourite, tap to change. Songs played by Music Assistant and Apple Music
           songs on the Sonos itself; none for radio, TV, AirPlay or the Sonos's local files.
   show_source: badge with where the music comes from (default true): "Sonos" while the card follows the Sonos itself (native), "Music Assistant" while MA streams to it
           ("· AirPlay" while MA syncs the Sonos with AirPlay speakers); none while idle, on the TV input / line-in, or for players that are neither. source_pos: top (default: small, above the title) | controls (after the buttons).
   state_text: true = show the player state (Playing / Paused / ...) under the title when there is no artist.
   Nothing playing (idle / stopped / off, or paused with nothing loaded): title = name (else the entity name, never the last track), subtitle = idle_text (default: the state text with state_text, else none);
   idle_art: soundbar | amp = a drawing of that speaker on the idle card (light / dark versions; controls as usual): the same blue background as the TV look (theme glass-player-idle-bg overrides it); soundbar = name, the soundbar above the controls, e.g. a Sonos Arc / Beam; amp = a Sonos Amp on the right, between a top-right chip and the bottom chips.
   Skip feedback: the next queue items (MA API via window.maApi) are prefetched per track; Next shows the next track at once, extra quick taps are merged into one play_index jump, a spinner on the play button runs until the Sonos confirms.
   141 px high like the idle / TV / Apple TV tiles. Background colour = dominant colour of the artwork (canvas; a light theme gets a pale tint of it with dark text), artwork centred, hard edges.
   Light theme (hass.themes.darkMode false): the built-in idle / TV gradients, the watermark and the artwork colour switch to light versions.
   control_entity: auto (default) | ma | <entity_id>: who gets play / pause / previous / next (auto: skip entity, else the speaker twin of the MA player, falling back to the MA player when it is unavailable or lacks the feature); seek always goes to MA, title / art stay from MA.
   ma_entity: the Music Assistant player of this speaker when it is not called media_player.ma_<name>.
   Works on any media_player (Sonos + Music Assistant, Sonos only, Music Assistant only, or a plain player such as a HomePod / Chromecast): the queue sheet, skip prefetch and Sonos hand-over appear only when their source exists.
   Extra buttons (shown only when the player supports them; hide with hide: [shuf, rep, se]): shuf = shuffle, rep = repeat (option repeat: true), se = Sonos speech enhancement (only while the Sonos plays its TV input; the switch is found from the entity registry).
   Auto-loaded by custom_components/sonos_cards (no dashboard resource). */
// Music Assistant server API: the integration's proxy (sonos_cards/ma_api: Home Assistant's own Music Assistant connection), else rest_command.ma_api
// on an older server. Resolves to the command's result; rejects with a plain-English message.
window.maApi = window.maApi || ((h, command, args, entryId) => h.connection.sendMessagePromise({ type: "sonos_cards/ma_api", command, args: args || {}, ...(entryId ? { entry_id: entryId } : {}) }).then(r => r && r.content, e => {
  if (!entryId && e && e.code === "unknown_command" && h.services && h.services.rest_command && h.services.rest_command.ma_api)
    return h.connection.sendMessagePromise({ type: "call_service", domain: "rest_command", service: "ma_api", service_data: { command, args: args || {} }, return_response: true }).then(r => (r.response || r).content);
  throw new Error((e && e.message) || "Music Assistant could not be reached");
}));
// Music Assistant stream server port (sonos_cards/ma_stream reads it from Music Assistant's settings): a speaker that plays a URL on this
// port plays a Music Assistant stream. Asked once, with the first hass given; 8097 (Music Assistant's default) until then or when it cannot be read.
window.maStreamPort = window.maStreamPort || (() => { const S = { port: 8097, asked: false }; return h => {
  if (!S.asked && h && h.connection) { S.asked = true; h.connection.sendMessagePromise({ type: "sonos_cards/ma_stream" }).then(r => { if (r && r.port) S.port = Number(r.port); }, () => { /* older server: keep the default */ }); }
  return S.port; }; })();
window.maStreamUrl = window.maStreamUrl || ((u, h) => new RegExp("^https?://[^/]+:" + window.maStreamPort(h) + "/").test(String(u || "")));
const lumOf = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
const ratio = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);   // WCAG contrast ratio of two luminances
const readable = (...backs) => {   // white or dark text, whichever has the better worst-case contrast; a shadow in the opposite colour when even that is weak (busy / mid-tone art)
  const L = backs.map(lumOf), w = Math.min(...L.map(l => ratio(1, l))), k = Math.min(...L.map(l => ratio(lumOf([28, 28, 40]), l))), white = w >= k, best = Math.max(w, k);
  return { fg: white ? "#fff" : "#1c1c28", sh: best >= 4.5 ? "" : white ? `0 0 ${best >= 3 ? 6 : 10}px rgba(0,0,0,${best >= 3 ? .45 : .7}),0 1px 2px rgba(0,0,0,.5)` : `0 0 ${best >= 3 ? 6 : 10}px rgba(255,255,255,${best >= 3 ? .5 : .75})` };
};
// smart crop: the art shows a wide band of a square cover, so rows fall off at the top and bottom. Per row of the cover: how much detail
// (edges, text) it has; the band is moved so its top and bottom cut lines run through calm rows (not through a title), centre preferred.
window.yadashArt = window.yadashArt || (() => {   // album art through Home Assistant's art cache (/api/yadash/art, cards/sonos_cards/art_cache.py): fetched once, shared by every browser. Until the key is known, or with the cache off: the cover's own url
  const A = { k: null, on: false, p: null, expires: 0, refresh: 0 }, Z = [100, 200, 300, 600, 1000];
  const ok = /^(\/api\/(media_player_proxy|image_proxy)\/|https?:\/\/[\w.-]+(:\d+)?\/imageproxy|https:\/\/([\w-]+\.)*(mzstatic\.com|scdn\.co|spotifycdn\.com|tidal\.com|dzcdn\.net|ytimg\.com|ggpht\.com|googleusercontent\.com|lastfm\.freetls\.fastly\.net|theaudiodb\.com|fanart\.tv|coverartarchive\.org|archive\.org)\/)/i;   // the same hosts as the server's allow list, and Music Assistant's image proxy (the server checks it is Music Assistant's own address)
  const f = (u, px) => { u = String(u || ""); if (!A.on || Date.now() >= A.expires || !ok.test(u)) return u; const s = px ? Z.find(z => z >= px) || 1000 : 0; return "/api/yadash/art?s=" + s + "&k=" + A.k + "&u=" + encodeURIComponent(u); };
  f.init = h => {
    if (A.p || !h?.connection || Date.now() < A.refresh) return A.p;
    A.p = h.connection.sendMessagePromise({ type: "yadash/art_key" }).then(r => {
      A.k = r?.key; A.on = !!(r?.on && r.key);
      A.expires = Date.now() + (Number(r?.expires_in) || 1800) * 1000;
      A.refresh = Date.now() + (A.on ? Math.max(10_000, A.expires - Date.now() - 60_000) : 60_000);
      return A.on;
    }).catch(() => { A.refresh = Date.now() + 30_000; return false; }).finally(() => { A.p = null; });
    return A.p;
  };
  return f;
})();
const capSet = (M, k, v) => { M.set(k, v); if (M.size > 300) M.delete(M.keys().next().value); };   // a wall tablet runs for days: keep the newest 300 covers / stations
const ROWS = new Map();   // artwork url -> {E: detail per row (48 rows), t/b/l/r: flat border per side (fraction of the cover), N} | null
const artKey = u => String(u).replace(/([?&])token=[^&]*&?/, "$1").replace(/[?&]$/, "");   // Home Assistant's proxy url gets a new token every few minutes: same cover, same entry
const artRows = (url, cb) => {
  const ak = artKey(url);
  if (ROWS.has(ak)) return cb(ROWS.get(ak));
  const im = new Image();   // same request as palette(): shares the browser cache
  im.onload = () => {
    let E = null;
    try {
      const N = 48, cv = document.createElement("canvas"); cv.width = cv.height = N;
      const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(im, 0, 0, N, N);
      const d = cx.getImageData(0, 0, N, N).data, g = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) g[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2];
      E = new Array(N).fill(0);
      for (let y = 0; y < N; y++) for (let x = 1; x < N; x++) E[y] += Math.abs(g[y * N + x] - g[y * N + x - 1]) + (y ? Math.abs(g[y * N + x] - g[(y - 1) * N + x]) : 0);
      // flat white / black scan borders (some covers have one), measured finer (192 px): fraction of the cover on each side, at most 8 %
      const M = 192, cv2 = document.createElement("canvas"); cv2.width = cv2.height = M;
      const c2 = cv2.getContext("2d", { willReadFrequently: true }); c2.drawImage(im, 0, 0, M, M);
      const d2 = c2.getImageData(0, 0, M, M).data, G = i => .299 * d2[i * 4] + .587 * d2[i * 4 + 1] + .114 * d2[i * 4 + 2];
      // per position along an edge: how deep the white (or black) border reaches; cutting at its deepest point keeps the edge clean on a slightly crooked (rotated) scan
      const side = px => {   // px(depth, pos) = brightness
        let e = 0; for (let i = 0; i < M; i++) e += px(0, i); e /= M;
        const white = e > 200, black = e < 40; if (!white && !black) return 0;
        const deep = []; for (let i = 0; i < M; i++) { let n = 0; while (n < 16 && (white ? px(n, i) > 170 : px(n, i) < 70)) n++; deep.push(n); }   // looser than the edge test: the last pixel of the border is part border, part image
        const mid = deep.slice(Math.round(M * .1), Math.round(M * .9));   // corners skipped: there two borders meet
        // the border ends at the same depth along most of the edge; where the image next to it is dark (or light) too, it seems to run on: ignore those spots
        const cnt = {}; mid.forEach(n => { if (n < 16) cnt[n] = (cnt[n] || 0) + 1; });
        const mode = +Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0], near = mid.filter(n => n <= mode + 3);   // + 3: a slightly crooked (rotated) scan
        if (isNaN(mode) || near.length < mid.length * .4) return 0;   // no clear border line along most of the edge: the cover's own background, keep it
        return Math.max(...near) / M;   // deepest point of the border line: cut exactly there
      };
      E = { E, t: side((n, i) => G(n * M + i)), b: side((n, i) => G((M - 1 - n) * M + i)), l: side((n, i) => G(i * M + n)), r: side((n, i) => G(i * M + M - 1 - n)), N, ar: im.naturalWidth && im.naturalHeight ? im.naturalWidth / im.naturalHeight : 0 };   // ar: width / height (a TV still is 16:9, a cover square)
    } catch (e) { E = null; }
    capSet(ROWS, ak, E); cb(E);
  };
  im.onerror = () => { capSet(ROWS, ak, null); cb(null); };
  im.src = url;
};
const cropY = (E, ratio, cov) => {   // ratio = band height / cover height (< 1); cov(f) = share of the band row at f (0 top .. 1 bottom) behind chips; returns background-position-y in %
  const N = E.length, span = Math.max(1, Math.round(ratio * N)), max = N - span; if (max <= 0) return 50;
  const mean = E.reduce((a, b) => a + b, 0) / N || 1, med = [...E].sort((a, b) => a - b)[N >> 1] || 1;
  const peaks = E.map((e, i) => e > 2 * med ? i : -1).filter(i => i >= 0);   // rows far busier than the cover's norm: usually its text (letters on a calm image)
  const zone = r => { let t = 0; for (let j = -2; j < 2; j++) if (r + j >= 0 && r + j < N) t += E[r + j]; return t; };
  const tot = E.reduce((a, b) => a + b, 0) || 1, cog = E.reduce((a, e, i) => a + e * (i + .5), 0) / tot;   // where the cover's detail sits (its centre of gravity)
  const aim = Math.min(max, Math.max(0, cog - span / 2)), hot = ratio < .9 ? E.reduce((a, e) => a + Math.max(0, e / med - 2), 0) : 0;   // chips only count when the band can move (the cover is clearly taller than the band)
  let best = Math.round(aim), bc = Infinity;
  for (let o = 0; o <= max; o++) {
    const over = r => Math.max(0, zone(r) / (4 * med) - 1.2);   // only detail well above the cover's norm (text, a face) makes a cut costly; plain texture does not
    const cut = (o > 0 ? over(o) : 0) + (o + span < N ? over(o + span) : 0);   // no cut at the cover's own edge
    const inc = peaks.length ? peaks.filter(p => p >= o && p < o + span).reduce((a, p) => a + 1 - (cov && hot ? cov((p - o + .5) / span) : 0), 0) / peaks.length : 0;   // share of the text rows kept in view (a row behind a chip is not)
    let hid = 0; if (cov && hot) for (let j = 0; j < span; j++) hid += Math.max(0, E[o + j] / med - 2) * cov((j + .5) / span);   // busy rows (text) right behind a chip
    const c = cut + Math.abs(o - aim) / (max / 2) - inc + (hot ? 4 * hid / hot : 0);   // + a pull to the band centred on the detail, - a bonus for keeping the text, + a cost for text behind the chips
    if (c < bc) { bc = c; best = o; }
  }
  return Math.round(best / max * 100);
};
const PAL = new Map();   // artwork url -> {bg, fg}
const palette = (url, cb) => {
  const ak = artKey(url);
  if (PAL.has(ak)) return cb(PAL.get(ak));
  const im = new Image();
  im.onload = () => {
    let res = null;
    try {
      const cv = document.createElement("canvas"); cv.width = cv.height = 24;
      const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(im, 0, 0, 24, 24);
      const d = cx.getImageData(0, 0, 24, 24).data, bk = new Map(); let neu = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510;
        const s = mx === mn ? 0 : (mx - mn) / (255 - Math.abs(mx + mn - 255));
        if (l < .1 || l > .92 || s < .15) neu++;   // white / black / grey
        if (l < .1 || l > .92) continue;
        const k = (r >> 5) << 6 | (g >> 5) << 3 | (b >> 5), w = 1 + 3 * s;
        const o = bk.get(k) || { w: 0, r: 0, g: 0, b: 0 }; o.w += w; o.r += r * w; o.g += g * w; o.b += b * w; bk.set(k, o);
      }
      let best = null; bk.forEach(o => { if (!best || o.w > best.w) best = o; });
      let ar = 0, ag = 0, ab = 0, n = 0;   // average colour of the art's left 3/4: the part the title / artist sit on
      for (let y = 0; y < 24; y++) for (let x = 0; x < 18; x++) { const i = (y * 24 + x) * 4; ar += d[i]; ag += d[i + 1]; ab += d[i + 2]; n++; }
      const under = [ar / n, ag / n, ab / n];
      if (neu > d.length / 4 * .75) res = { bg: "linear-gradient(135deg,#3a3a3f,#1d1d21)", fg: "#fff", sh: "", bgl: "linear-gradient(135deg,#ececf0,#d5d5db)", fgl: "#1c1c28", shl: "" };   // mostly white / black / grey cover: a calm neutral grey instead of a colour from a small accent (e.g. orange title text)
      else if (best) {
        const r = Math.round(best.r / best.w), g = Math.round(best.g / best.w), b = Math.round(best.b / best.w);
        const lum = (.2126 * r + .7152 * g + .0722 * b) / 255;
        const t = x => Math.round(x + (255 - x) * .72);   // light theme: pale tint of the same colour
        const bgd = [r, g, b], bgl = [t(r), t(g), t(b)], pick = back => ({ ...readable(back), sh: "" });   // the text sits on the plain card colour (the art fades out before it): colour from that alone, no glow
        const dk = pick(bgd), lt = pick(bgl);
        res = { bg: `rgb(${r},${g},${b})`, fg: dk.fg, sh: dk.sh, bgl: `rgb(${bgl})`, fgl: lt.fg, shl: lt.sh };
      }
    } catch (e) { /* tainted canvas: keep the default look */ }
    capSet(PAL, ak, res); cb(res);
  };
  im.onerror = () => { capSet(PAL, ak, null); cb(null); };
  im.src = url;
};
const BANNER = new Map(), BANNER_WAIT = new Map();   // "content id|station name" -> /local/<Station>_banner.png | null (radio: the station banner is the cover art, like an album cover); cards waiting for a lookup
const stationArt = (a, cb) => {
  const id = String(a.media_content_id || ""), radio = /^library:\/\/radio|\/radio\//.test(id), name = (radio && a.media_album_name) || a.media_title || a.media_channel || "";
  const key = id + "|" + name; if (BANNER.has(key)) return BANNER.get(key);
  if (BANNER_WAIT.has(key)) { BANNER_WAIT.get(key).add(cb); return undefined; }
  const db = window.__radioDB; if (!db) return null;   // station list not loaded (no favourites card): Music Assistant's art
  BANNER_WAIT.set(key, new Set([cb]));
  const done = v => { capSet(BANNER, key, v); const w = BANNER_WAIT.get(key); BANNER_WAIT.delete(key); (w || []).forEach(f => { try { f(); } catch (e) {} }); };
  db.load().then(() => { const st = db.match(id, name); if (!st) return done(null);
    const url = "/local/" + encodeURIComponent(st.name) + "_banner.png", im = new Image();
    im.onload = () => done(url); im.onerror = () => done(null); im.src = url; }, () => done(null));
  return undefined;
};
// native Sonos play (e.g. an Apple Music share link started on the Sonos itself): the Music Assistant twin keeps its last track, so the card follows the Sonos entity for everything
// Sonos may escape the Apple Music id again when it wraps a share link.
const appleSongId = id => {
  for (let i = 0; i < 2 && id.includes("%"); i++) {
    try { id = decodeURIComponent(id); } catch { break; }
  }
  const song = /(?:^|[^a-z])song:(\d+)\b/i.exec(id);
  if (song) return song[1];
  const link = /https?:\/\/music\.apple\.com\/[^\s#]+/i.exec(id);
  if (!link) return "";
  const url = new URL(link[0]), track = url.searchParams.get("i");
  if (track && /^\d+$/.test(track)) return track;
  return /\/song\/(?:[^/]+\/)?(\d+)\/?$/.exec(url.pathname)?.[1] || "";
};
const maStream = a => /music assistant/i.test(a.media_playlist || "") || window.maStreamUrl(a.media_content_id) || /^x-sonos-vli:/.test(a.media_content_id || "");   // x-sonos-vli: MA syncing the Sonos with AirPlay speakers (line-in)   // what Music Assistant streams to a Sonos
// results of the scans over all states (twins, names), kept per entity registry object (it changes when an entity is added / renamed);
// a "none" found in the first 30 s is not kept (the states may still be loading)
const TWC = new WeakMap(), memo = (h, key, f) => {
  const r = h.entities; if (!r) return f();
  let m = TWC.get(r); if (!m) TWC.set(r, m = new Map());
  if (m.has(key)) { const v = m.get(key); if (v === null || h.states[v]) return v; }
  const v = f(); if (v !== null || performance.now() > 30000) m.set(key, v); return v;
};
const sonosTwin = (h, e) => memo(h, "st|" + e, () => sonosTwin0(h, e));
const sonosTwin0 = (h, e) => {   // Music Assistant player -> the Sonos-integration player of the same speaker: media_player.x for media_player.ma_x, else the one Sonos with the same name
  const reg = h.entities || {}, s = e && h.states[e], a = (s && s.attributes) || {}; if (!s || !("active_queue" in a || a.mass_player_type || (reg[e] || {}).platform === "music_assistant")) return null;
  const son = x => !!h.states[x] && ((reg[x] || {}).platform === "sonos" || "queue_size" in h.states[x].attributes), t = e.replace(/^media_player\.ma_/, "media_player.");
  if (t !== e && son(t)) return t;
  const same = a.friendly_name ? Object.keys(h.states).filter(x => x !== e && x.startsWith("media_player.") && h.states[x].attributes.friendly_name === a.friendly_name && son(x)) : [];
  return same.length === 1 ? same[0] : null;
};
// "When the other speakers leave" (auto_native) lives on the server per Music Assistant player (sonos_cards/auto_native, autonative.py), so "Move at once"
// also works with no screen open. AN: Music Assistant player -> {mode, srv}; srv = the server has the setting (and does the move itself for "auto")
const AN = window.__amcAN = window.__amcAN || new Map();
const anAsk = (h, ma) => h.connection.sendMessagePromise({ type: "sonos_cards/auto_native", entity_id: ma });
const anSet = (h, ma, mode) => h.connection.sendMessagePromise({ type: "sonos_cards/auto_native", entity_id: ma, mode }).then(r => { AN.set(ma, { mode: r.mode, srv: true }); return r; });
const maOfEntity = (h, e) => {   // the Music Assistant player of a card / player: itself, media_player.ma_<name>, else the MA player whose Sonos twin it is
  const S = h.states, reg = h.entities || {}, isMA = x => !!S[x] && ("active_queue" in (S[x].attributes || {}) || (reg[x] || {}).platform === "music_assistant");
  if (!e) return null; if (isMA(e)) return e; const t = "media_player.ma_" + String(e).split(".")[1]; if (isMA(t)) return t;
  return memo(h, "mae|" + e, () => Object.keys(S).find(x => x.startsWith("media_player.") && isMA(x) && sonosTwin(h, x) === e) || null);
};
const nativeOf = (h, c, shown) => {   // the Sonos-integration player (option native, else the first of entity / skip / ps / ctl / the entity's twin that is a Sonos, no MA active_queue) while it plays something MA did not start
  if (c.native === false) return null;
  const reg = h.entities || {}, isMA = x => { const s = x && h.states[x], a = (s && s.attributes) || {}; return !!s && ("active_queue" in a || !!a.mass_player_type || (reg[x] || {}).platform === "music_assistant"); };
  const maOn = [shown, c.skip, c.ps, c.ctl].some(x => isMA(x) && ["playing", "paused", "buffering"].includes(h.states[x].state));   // Music Assistant idle / off while the Sonos still plays its stream (MA lost track of it): show the Sonos, else it reads "nothing playing"
  for (const e of c.native ? [c.native] : [shown, c.skip, c.ps, c.ctl, sonosTwin(h, shown)]) {
    let s = e && h.states[e], a = s && s.attributes; if (!a || !("queue_size" in a || ((h.entities || {})[e] || {}).platform === "sonos") || "active_queue" in a) continue;   // registry platform: newer Home Assistant gives no queue_size
    let id = String(a.media_content_id || ""), x = e;
    if (/^x-rincon:/.test(id)) {   // a member of a Sonos group: no track of its own, the group leader has it
      const ld = Object.keys(h.states).find(k => { const g = (h.states[k].attributes || {}).group_members; return k !== e && Array.isArray(g) && g[0] === k && g.includes(e); });
      if (ld) { x = ld; s = h.states[ld]; a = s.attributes; id = String(a.media_content_id || ""); }
    }
    const tvIn = /^x-sonos-htastream:/.test(id) || a.source === "TV", maIdle = !maOn && [shown, c.skip, c.ps, c.ctl].some(isMA);
    if (tvIn) return maIdle && (s.state === "playing" || s.state === "paused") ? x : null;   // TV input: the existing TV-input look; with Music Assistant idle the card follows the Sonos for it
    return (s.state === "playing" || s.state === "paused") && id && a.media_title && (!maStream(a) || !maOn) ? x : null;
  }
  return null;
};
const sonosQueue = async (h, e) => {   // the Sonos's own queue: index of the playing item + items (Apple Music song id from the content id, for artwork)
  const r = await h.connection.sendMessagePromise({ type: "call_service", domain: "sonos", service: "get_queue", service_data: { entity_id: e }, return_response: true });
  const l = ((r.response || r) || {})[e] || [], a = (h.states[e] || {}).attributes || {};
  const identity = x => {
    const uri = String(x.media_content_id || "").replace(/%(?:25)?3a/gi, ":");
    const am = /(?:song|librarytrack):(?:a\.)?(\d+)/i.exec(uri)?.[1];
    const sp = /(?:^|:)spotify:track:([a-z0-9]{22})(?=$|[?&#])/i.exec(uri)?.[1];
    return { am, maUri: sp ? "spotify://track/" + sp : am ? "apple_music://track/" + am : undefined };
  };
  const items = l.map(x => ({ title: x.media_title || "", artist: x.media_artist || "", album: x.media_album_name || "", ...identity(x) }));
  const current = identity(a).maUri;
  const matches = i => current ? items[i]?.maUri === current : l[i]?.media_title === a.media_title;
  const qp = +a.queue_position || 1; let ci = qp - 1; if (l[qp] && matches(qp) && !matches(ci)) ci = qp;
  const station = (!current && /^x-sonosprog-|^x-sonosapi-(radio|stream|hls)|^x-rincon-mp3radio|^aac:|^hls-radio:/i.test(String(a.media_content_id || "")))
    || (!!(current || a.media_title) && !!l.length && !matches(ci));
  return { ci: station ? -1 : ci, station, items };
};
const sonosSvc = (h, e, service, data) => h.callService("sonos", service, { entity_id: (((h.states[e] || {}).attributes || {}).group_members || [])[0] || e, ...data });   // queue positions are 0-based; play_queue / remove_from_queue only work on the group coordinator (first group member)
const itunesArt = async ids => { const A = {}; ids = [...new Set(ids.filter(Boolean))]; if (!ids.length) return A; try { const j = await (await fetch("https://itunes.apple.com/lookup?country=" + (window.__amcCC || "us") + "&entity=song&id=" + ids.join(","))).json(); (j.results || []).forEach(x => { if (x.trackId && x.artworkUrl100) A[x.trackId] = x.artworkUrl100.replace("100x100bb", "200x200bb"); }); } catch (x) {} return A; };
const NEXTC = new Map();   // "queue|title|shuffle|gen" -> Promise<[{title, artist, pic, qid}]> (the tracks after the playing one)
const QGEN = new Map(), qBump = q => { if (q) QGEN.set(q, (QGEN.get(q) || 0) + 1); };   // queue -> number of changes made here (Up next edits, shuffle): an older "next" list is not used again
const nextItems = async (h, queue, title) => {
  try {
    if (/^sonos:/.test(queue)) {   // native Sonos queue: qid = queue position
      const { ci, items, station } = await sonosQueue(h, queue.slice(6)); if (station) return Object.assign([], { station: true });   // a station: no next song known (Up next still opens, with the Sonos queue)
      const nx = items.slice(ci + 1, ci + 6), A = await itunesArt(nx.map(x => x.am));
      return nx.map((x, j) => ({ title: x.title, artist: x.artist, pic: A[x.am], qid: ci + 1 + j }));
    }
    const call = (command, args) => window.maApi(h, command, args);
    const qu = await call("player_queues/get", { queue_id: queue }), ci = +(qu && qu.current_index) || 0;
    const items = (await call("player_queues/items", { queue_id: queue, limit: 8, offset: Math.max(0, ci - 1) })) || [];
    const nm = it => (it.media_item && it.media_item.name) || (it.name || "").replace(/^.*? - /, "");
    const nn = x => String(x || "").toLowerCase().replace(/\(.*?\)|\[.*?\]|[^a-z0-9]/g, ""), nt = nn(title);
    let j = items.findIndex(it => nm(it) === title || (nt && nn(nm(it)) === nt)); if (j < 0) j = Math.min(ci, 1);   // titles differ by "(Remastered)" etc.: trust the queue's own current index
    return items.slice(j + 1, j + 6).map(it => {
      const mi = it.media_item || {}, pic = [it.image, mi.image, mi.album && mi.album.image, ...((mi.metadata && mi.metadata.images) || []), ...((mi.album && mi.album.metadata && mi.album.metadata.images) || [])].map(m => m && m.path).find(x => /^https:/.test(x || ""));   // local files only carry a NAS path: fall back to the streaming provider's artwork in metadata
      return { title: nm(it), artist: (mi.artists && mi.artists[0] && mi.artists[0].name) || "", pic, qid: it.queue_item_id };
    });
  } catch (e) { return null; }
};
// centred modal dialog (own <dialog> + showModal, opened last = above any open HA dialog / pop-up / group menu; dimmed, theme colours): one at a time,
// closes itself after 30 s. It keeps the backdrop in place through the click (including a click retargeted by pointer capture).
const askMove = o => {
  if (document.getElementById("amc-ask")) return;
  const w = document.createElement("dialog"); w.id = "amc-ask";
  w.style.cssText = "position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;padding:16px;box-sizing:border-box;overflow:hidden;background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center;color:var(--primary-text-color,#fff);outline:none";
  w.innerHTML = '<style>#amc-ask::backdrop{background:transparent}</style><div class="c" style="background:var(--card-background-color,#1c1c1c);color:var(--primary-text-color,#fff);border-radius:24px;padding:20px 22px 16px;width:min(340px,100%);max-width:100%;box-sizing:border-box;text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.45);font:500 15px var(--paragraph-font-family,sans-serif)"><div class="t" style="font-size:17px;font-weight:600;margin-bottom:8px"></div><div class="x" style="font-size:14px;line-height:1.4;opacity:.75;white-space:pre-line"></div><div style="display:flex;gap:10px;justify-content:center;margin-top:18px"><button data-n style="border:0;border-radius:16px;padding:10px 18px;font:inherit;font-size:14px;cursor:pointer;background:rgba(127,127,127,.22);color:inherit;touch-action:manipulation"></button><button data-y style="border:0;border-radius:16px;padding:10px 18px;font:inherit;font-size:14px;font-weight:600;cursor:pointer;background:var(--primary-color,#03a9f4);color:#fff;touch-action:manipulation"></button></div></div>';
  if (o.text.includes("\n•")) w.querySelector(".c").style.width = "min(560px,100%)"; w.querySelector(".t").textContent = o.title; w.querySelector(".x").textContent = o.text; w.querySelector("[data-y]").textContent = o.yes; w.querySelector("[data-n]").textContent = o.no;
  const TYPES = ["pointerdown", "pointerup", "pointercancel", "touchstart", "touchend", "mousedown", "mouseup", "click"];
  let done = false, t, byKey = false;
  const close = f => {
    if (done) return; done = true; clearTimeout(t);
    TYPES.forEach(k => window.removeEventListener(k, take, true));
    try { w.close(); } catch (x) {} w.remove();
    if (!byKey) setTimeout(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; if (a && a !== document.body && a.blur) a.blur(); }, 0);   // closed by a tap: the browser hands focus back to the card (Safari draws a white ring round it); only a keyboard close keeps it
    if (f) f();
  };
  // The dialog owns the entire gesture. Keep the compatibility click so it can finish the tap.
  let downIn = false;
  const take = e => {
    if (!w.isConnected) { done = true; clearTimeout(t); TYPES.forEach(k => window.removeEventListener(k, take, true)); return; }   // removed from outside: step aside
    e.stopImmediatePropagation();
    if (e.type === "pointerdown") { downIn = true; return; }
    if (e.type === "pointercancel") downIn = false;
    if (e.type !== "click") return;
    e.preventDefault();
    const kb = e.detail === 0;
    byKey = kb;
    if (!downIn && !kb) return; downIn = false;
    const el = kb ? e.target : document.elementFromPoint(e.clientX, e.clientY);
    const inCard = w.querySelector(".c").contains(el);
    const b = inCard && el.closest?.("button");
    if (b && b.hasAttribute("data-y")) close(o.ok);
    else if (b && b.hasAttribute("data-n")) close();
    else if (!inCard) close();   // backdrop = Not now
  };
  w.addEventListener("cancel", e => { e.preventDefault(); byKey = true; close(); });   // Esc
  document.body.appendChild(w);
  try { w.showModal(); } catch (x) { try { w.show(); } catch (y) {} }
  TYPES.forEach(k => window.addEventListener(k, take, true));
  t = setTimeout(() => close(), 30000);
  try { w.querySelector("[data-y]").focus({ preventScroll: true }); } catch (e) {}
};
const SRC_ICON = { sonos: "M20.07,19.07L18.66,17.66C20.11,16.22 21,14.21 21,12C21,9.78 20.11,7.78 18.66,6.34L20.07,4.93C21.88,6.74 23,9.24 23,12C23,14.76 21.88,17.26 20.07,19.07M17.24,16.24L15.83,14.83C16.55,14.11 17,13.11 17,12C17,10.89 16.55,9.89 15.83,9.17L17.24,7.76C18.33,8.85 19,10.35 19,12C19,13.65 18.33,15.15 17.24,16.24M4,3H12A2,2 0 0,1 14,5V19A2,2 0 0,1 12,21H4A2,2 0 0,1 2,19V5A2,2 0 0,1 4,3M8,5A2,2 0 0,0 6,7A2,2 0 0,0 8,9A2,2 0 0,0 10,7A2,2 0 0,0 8,5M8,11A4,4 0 0,0 4,15A4,4 0 0,0 8,19A4,4 0 0,0 12,15A4,4 0 0,0 8,11M8,13A2,2 0 0,1 10,15A2,2 0 0,1 8,17A2,2 0 0,1 6,15A2,2 0 0,1 8,13Z",
  ma: "M4,6H2V20A2,2 0 0,0 4,22H18V20H4M18,7H15V12.5A2.5,2.5 0 0,1 12.5,15A2.5,2.5 0 0,1 10,12.5A2.5,2.5 0 0,1 12.5,10C13.07,10 13.58,10.19 14,10.5V5H18M20,2H8A2,2 0 0,0 6,4V16A2,2 0 0,0 8,18H20A2,2 0 0,0 22,16V4A2,2 0 0,0 20,2Z" };   // mdi:speaker-wireless, mdi:music-box-multiple
const STAR = { on: "M12,17.27L18.18,21L16.54,13.97L22,9.24L14.81,8.62L12,2L9.19,8.62L2,9.24L7.45,13.97L5.82,21L12,17.27Z",
  off: "M12,15.39L8.24,17.66L9.23,13.38L5.91,10.5L10.29,10.13L12,6.09L13.71,10.13L18.09,10.5L14.77,13.38L15.76,17.66M22,9.24L14.81,8.63L12,2L9.19,8.63L2,9.24L7.45,13.97L5.82,21L12,17.27L18.18,21L16.54,13.97L22,9.24Z" };
const ICON = { prev: "M6,18V6H8V18H6M9.5,12L18,6V18L9.5,12Z", next: "M16,18H18V6H16M6,18L14.5,12L6,6V18Z", play: "M8,5.14V19.14L19,12.14L8,5.14Z", pause: "M14,19H18V5H14M6,19H10V5H6V19Z", list: "M3,13H5V11H3V13M3,17H5V15H3V17M3,9H5V7H3V9M7,13H21V11H7V13M7,17H21V15H7V17M7,7V9H21V7H7Z",
  shuf: "M14.83,13.41L13.42,14.82L16.55,17.95L14.5,20H20V14.5L17.96,16.54L14.83,13.41M14.5,4L16.54,6.04L4,18.59L5.41,20L17.96,7.46L20,9.5V4M10.59,9.17L5.41,4L4,5.41L9.17,10.58L10.59,9.17Z",
  rep: "M17,17H7V14L3,18L7,22V19H19V13H17M7,7H17V10L21,6L17,2V5H5V11H7V7Z",
  xf: "M9,6A6,6 0 1,0 9,18A6,6 0 1,0 9,6ZM15,6A6,6 0 1,1 15,18A6,6 0 1,1 15,6Z",   // crossfade: two overlapping circles (the overlap is the fade)
  rep1: "M13,15V9H12L10,10V11H11.5V15M17,17H7V14L3,18L7,22V19H19V13H17M7,7H17V10L21,6L17,2V5H5V11H7V7Z",
  voice: "M9,5A4,4 0 0,0 5,9A4,4 0 0,0 9,13A4,4 0 0,0 13,9A4,4 0 0,0 9,5M9,15C6.33,15 1,16.33 1,19V21H17V19C17,16.33 11.67,15 9,15M16.76,5.36L15.08,7.04C16.16,8.12 16.16,9.88 15.08,10.96L16.76,12.64C18.84,10.57 18.84,7.43 16.76,5.36M20.07,2L18.44,3.63C21.19,6.38 21.19,10.82 18.44,13.57L20.07,15.2C23.69,11.58 23.69,5.62 20.07,2Z" };

const toast = text => {   // short message at the bottom, above any pop-up (top layer)
  let t = document.getElementById("amc-toast");
  if (!t) { t = document.createElement("div"); t.id = "amc-toast"; t.setAttribute("popover", "manual"); t.setAttribute("role", "status"); t.style.cssText = "position:fixed;inset:auto auto calc(24px + env(safe-area-inset-bottom,0px)) 50%;transform:translateX(-50%);margin:0;border:0;padding:8px 14px;border-radius:14px;background:rgba(0,0,0,.85);color:#fff;font:13px/1.3 system-ui,sans-serif;pointer-events:none;white-space:nowrap"; document.body.appendChild(t); }
  t.textContent = text; try { if (t.matches(":popover-open")) t.hidePopover(); t.showPopover(); } catch (x) {}
  clearTimeout(window.__amcToastT); window.__amcToastT = setTimeout(() => { try { t.hidePopover(); } catch (x) {} }, 2500);
};
const openQueue = (h, qid, toNative) => {   // toNative: () => Promise<number of songs moved> (Music Assistant playing on Sonos-only speakers: "Play on Sonos" in the header)   // top-layer sheet with the upcoming queue items; tap one = jump to it
  const call = (command, args) => window.maApi(h, command, args);
  document.getElementById("sp-queue") && document.getElementById("sp-queue").remove();
  const w = document.createElement("div"); w.id = "sp-queue"; w.setAttribute("popover", "manual");
  w.style.cssText = "position:fixed;inset:0;width:100%;height:100%;margin:0;border:0;padding:0;z-index:99999;background:rgba(0,0,0,.92);display:flex;align-items:" + (matchMedia("(min-width:700px)").matches ? "center" : "flex-end") + ";justify-content:center";   // a phone: a sheet from the bottom; a wide screen: centred like the other pop-ups
  const sh = document.createElement("div");
  sh.style.cssText = "background:var(--card-background-color,#1c1c1c);color:var(--primary-text-color,#fff);border-radius:" + (matchMedia("(min-width:700px)").matches ? "24px" : "24px 24px 0 0") + ";width:100%;max-width:560px;max-height:min(88dvh,820px);display:flex;flex-direction:column;box-shadow:0 -8px 30px rgba(0,0,0,.5);font:500 16px var(--paragraph-font-family,sans-serif)";
  sh.innerHTML = '<div style="padding:8px 20px 8px;font-size:17px;font-weight:600;flex:none"><div style="width:40px;height:4px;border-radius:2px;background:rgba(127,127,127,.5);margin:0 auto 12px"></div><div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 12px"><span>Up next</span><span class="na" style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px 0"></span></div></div><div class="l" style="flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;padding:0 8px calc(14px + env(safe-area-inset-bottom,0px));-webkit-overflow-scrolling:touch"><div style="padding:14px 12px;opacity:.6">Loading…</div></div>';
  w.appendChild(sh); w.addEventListener("click", e => { if (e.target === w) w.remove(); });
  const esc = e => { if (e.key === "Escape") w.remove(); }, rm0 = w.remove.bind(w); document.addEventListener("keydown", esc); w.remove = () => { document.removeEventListener("keydown", esc); rm0(); };   // Esc closes the sheet
  w.setAttribute("role", "dialog"); w.setAttribute("aria-label", "Up next");
  if (toNative) {   // move Music Assistant's playback back to the Sonos itself (same song, position, rest of the queue)
    const b = document.createElement("button"); b.textContent = "Play on Sonos"; b.title = "Move playback to the Sonos itself: faster skipping and scrubbing";
    b.style.cssText = "border:0;border-radius:14px;padding:6px 12px;font:inherit;font-size:13px;font-weight:600;background:var(--primary-color,#03a9f4);color:#fff;cursor:pointer";
    b.onclick = async e => { e.stopPropagation(); if (b.disabled) return; b.disabled = true; b.textContent = "Moving…"; let n = 0, err = false; try { n = await toNative(); } catch (x) { err = true; } if (n) w.remove(); else { b.textContent = err ? "Move failed" : "Move unavailable"; b.style.background = "rgba(127,127,127,.35)"; } };
    sh.querySelector(".na").appendChild(b);
  }
  w.style.overscrollBehavior = "contain"; sh.style.overscrollBehavior = "contain";
  ["touchstart", "touchend", "pointerdown", "pointerup", "pointermove", "wheel"].forEach(t => w.addEventListener(t, e => e.stopPropagation(), { passive: true }));   // the pop-up swipe handlers (document level) must not see these touches
  w.addEventListener("touchmove", e => { e.stopPropagation(); if (!sh.contains(e.target)) e.preventDefault(); }, { passive: false });   // outside the sheet: nothing scrolls; inside, only the list (touch-action must NOT be none on a parent: it cancels the list's pan-y)
  const lst = sh.querySelector(".l"); let y0 = null, dy = 0, drag = false;   // swipe down on the sheet (header, or the list when scrolled to the top) closes
  sh.addEventListener("touchstart", e => { if (e.target.closest && e.target.closest(".h")) { y0 = null; return; } y0 = e.touches[0].clientY; dy = 0; drag = false; }, { passive: true });
  sh.addEventListener("touchmove", e => {
    if (y0 === null) return; const d = e.touches[0].clientY - y0;
    if (!drag && d > 8 && (!lst.contains(e.target) || lst.scrollTop <= 0)) { drag = true; sh.style.transition = "none"; }
    if (drag) { e.preventDefault(); dy = Math.max(0, d); sh.style.transform = "translateY(" + dy + "px)"; }
  }, { passive: false });
  const end = () => { if (y0 === null) return; y0 = null; if (drag && dy > 80) w.remove(); else if (drag) { sh.style.transition = "transform .18s"; sh.style.transform = ""; } drag = false; };
  sh.addEventListener("touchend", end); sh.addEventListener("touchcancel", end);
  document.body.appendChild(w); try { w.showPopover(); } catch (e) {}
  sh.tabIndex = -1; sh.style.outline = "none"; try { sh.focus({ preventScroll: true }); } catch (e) {}   // keyboard / screen reader: start in the sheet
  const l = sh.querySelector(".l"); l.style.minHeight = "0";
  const dsm = qu => {   // "Don't stop the music": Music Assistant adds similar songs when the queue runs low (Music Assistant queues only)
    if (!qu || !("dont_stop_the_music_enabled" in qu)) return;
    let on = !!qu.dont_stop_the_music_enabled; const b = document.createElement("button");
    const paint = () => { b.textContent = "Don't stop the music"; b.setAttribute("aria-pressed", on); b.style.background = on ? "var(--primary-color,#03a9f4)" : "rgba(127,127,127,.35)"; b.style.color = on ? "#fff" : "inherit"; };
    b.title = "Keep playing similar songs when the queue runs out"; b.style.cssText = "border:0;border-radius:14px;padding:6px 12px;font:inherit;font-size:13px;font-weight:600;cursor:pointer;margin-right:8px"; paint();
    b.onclick = async e => { e.stopPropagation(); on = !on; paint(); try { await call("player_queues/dont_stop_the_music", { queue_id: qid, dont_stop_the_music_enabled: on }); } catch (x) { on = !on; paint(); } };
    sh.querySelector(".na").prepend(b);
  };
  const keep = () => {   // Sonos mode: "Keep the music going" (adds similar songs to the Sonos queue; the YADASH switch, asked through sonos_cards/keep_playing)
    h.connection.sendMessagePromise({ type: "sonos_cards/keep_playing", entity_id: qid.slice(6) }).then(r => {
      if (!r || !r.available || r.works === false) return;   // no function now (not Apple Music on the Sonos itself): no button (owner 2026-12-10)
      let on = !!r.enabled; const b = document.createElement("button");
      const paint = () => { b.textContent = "Keep the music going"; b.setAttribute("aria-pressed", on); b.style.background = on ? "var(--primary-color,#03a9f4)" : "rgba(127,127,127,.35)"; b.style.color = on ? "#fff" : "inherit"; };
      b.title = "Keep adding similar songs to the Sonos queue when it runs low"; b.style.cssText = "border:0;border-radius:14px;padding:6px 12px;font:inherit;font-size:13px;font-weight:600;cursor:pointer;margin-right:8px"; paint();
      b.onclick = async e => { e.stopPropagation(); on = !on; paint(); try { await h.connection.sendMessagePromise({ type: "sonos_cards/keep_playing", enabled: on }); } catch (x) { on = !on; paint(); } };
      sh.querySelector(".na").prepend(b);
    }).catch(() => {});
  };
  if (/^sonos:/.test(qid)) keep();
  (async () => {
    try {
      const sq = /^sonos:/.test(qid) ? qid.slice(6) : null;   // native Sonos queue: sonos.get_queue / play_queue / remove_from_queue (no reorder)
      let ci, items, stn = false;
      if (sq) { const r = await sonosQueue(h, sq); ci = r.ci; stn = r.station; if (stn) r.items = []; items = r.items.slice(ci + 1, ci + 151).map(x => ({ media_item: { name: x.title, artists: x.artist ? [{ name: x.artist }] : [], album: x.album ? { name: x.album } : null, provider_mappings: x.am ? [{ provider_domain: "apple_music", item_id: x.am }] : [] } })); }
      else { const qu = await call("player_queues/get", { queue_id: qid }); ci = +(qu && qu.current_index) || 0; dsm(qu); items = (await call("player_queues/items", { queue_id: qid, limit: 150, offset: ci + 1 })) || []; }
      l.textContent = ""; if (!items.length) { l.innerHTML = '<div style="padding:14px 12px;opacity:.6">' + (stn ? "This station has no list of next songs" : "Nothing queued") + '</div>'; return; }
      const hap = () => { try { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); } catch (x) {} };
      const rows = [], need = [], have = [];   // DOM order = queue order after the playing item; index in here = offset from the playing item - 1
      const idx = row => rows.indexOf(row);
      const empty = () => { if (!rows.length) l.innerHTML = '<div class="nq" style="padding:14px 12px;opacity:.6">Nothing queued</div>'; };
      items.forEach(it => {
        const mi = it.media_item || {}, pic0 = [it.image, mi.image, mi.album && mi.album.image, ...((mi.metadata && mi.metadata.images) || []), ...((mi.album && mi.album.metadata && mi.album.metadata.images) || [])].map(m => m && m.path).find(x => /^https:/.test(x || "")), pic = pic0 && pic0.replace(/(mzstatic\.com\/image\/thumb\/.+\/)\d+x\d+(bb\.\w+)$/, "$1200x200$2");   // Apple covers come as 1000 x 1000: 200 x 200 for a 44 px square (150 big covers are more than iOS Safari decodes: the rows stayed blank)   // local files only carry a NAS path: fall back to the streaming provider's artwork in metadata
        const t = mi.name || (it.name || "").replace(/^.*? - /, ""), ar = (mi.artists && mi.artists[0] && mi.artists[0].name) || "";
        const row = document.createElement("div"); row.style.cssText = "display:flex;align-items:center;gap:8px;padding:8px 4px 8px 12px;border-radius:14px;cursor:pointer;background:var(--card-background-color,#1c1c1c)";
        row.innerHTML = '<div style="width:44px;height:44px;border-radius:8px;flex:none;background:rgba(127,127,127,.25) center/cover"></div><div style="min-width:0;flex:1;margin-left:4px"><div class="a" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div><div class="b" style="font-size:13px;opacity:.65;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div></div>'
          + '<div class="x" style="flex:none;width:40px;height:44px;display:flex;align-items:center;justify-content:center;opacity:.6"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg></div>'
          + '<div class="h" style="flex:none;width:44px;height:44px;display:flex;align-items:center;justify-content:center;opacity:.6;touch-action:none;cursor:grab"><svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M3 15h18v-2H3v2zm0 4h18v-2H3v2zm0-8h18V9H3v2zm0-6v2h18V5H3z"/></svg></div>';
        let x = 0; for (const c of t) x = (x * 31 + c.charCodeAt(0)) % 360; const gr = `linear-gradient(135deg,hsl(${x} var(--sonos-ph-sat,42%) 34% / var(--sonos-ph-alpha,1)),hsl(${(x + 40) % 360} var(--sonos-ph-sat,48%) 17% / var(--sonos-ph-alpha,1))),var(--sonos-ph-base,transparent)`;   // placeholder art: same theme hooks as sonos-favorites (sonos-ph-*)
        row.firstChild.dataset.gr = gr; row.firstChild.style.background = (pic ? `url("${String(window.yadashArt(pic, 100)).replace(/"/g, "%22")}") center/cover, ` : "") + gr; row.querySelector(".a").textContent = t; row.querySelector(".b").textContent = ar;
        row.onclick = () => { hap(); qBump(qid); const i = ci + 1 + idx(row); (sq ? sonosSvc(h, sq, "play_queue", { queue_position: i }) : call("player_queues/play_index", { queue_id: qid, index: i })).catch(() => toast("Could not play this song")); w.remove(); };
        row.querySelector(".x").onclick = e => {   // remove from the queue
          e.stopPropagation(); hap(); const i = idx(row); if (i < 0) return; rows.splice(i, 1); row.remove(); empty(); qBump(qid);
          (sq ? sonosSvc(h, sq, "remove_from_queue", { queue_position: ci + 1 + i }) : call("player_queues/delete_item", { queue_id: qid, item_id_or_index: it.queue_item_id })).catch(() => {   // not removed: the row comes back
            if (!w.isConnected) return; const nq = l.querySelector(".nq"); if (nq) nq.remove(); rows.splice(Math.min(i, rows.length), 0, row); l.insertBefore(row, rows[rows.indexOf(row) + 1] || null); toast("Could not remove the song");
          });
        };
        const hd = row.querySelector(".h"); hd.onclick = e => e.stopPropagation();
        const xb = row.querySelector(".x"), key = (n, f) => { n.tabIndex = 0; n.setAttribute("role", "button"); n.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); f(); } }); };   // keyboard: rows, remove and the handle are real buttons
        row.setAttribute("aria-label", "Play " + t); key(row, () => row.click()); xb.setAttribute("aria-label", "Remove " + t + " from the queue"); key(xb, () => xb.click()); hd.setAttribute("aria-label", "Reorder " + t + " (drag, or arrow up and down)"); hd.setAttribute("role", "button");
        if (!sq) { hd.tabIndex = 0; hd.addEventListener("keydown", e => {   // keyboard: arrow up / down moves the song one place
          const d = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0; if (!d) return; e.preventDefault(); e.stopPropagation();
          const i = idx(row), j = i + d; if (j < 0 || j >= rows.length) return;
          rows.splice(i, 1); rows.splice(j, 0, row); l.insertBefore(row, rows[j + 1] || null); hd.focus(); qBump(qid);
          call("player_queues/move_item", { queue_id: qid, queue_item_id: it.queue_item_id, pos_shift: d }).catch(() => {
            if (w.isConnected && rows[j] === row) {
              rows.splice(j, 1); rows.splice(i, 0, row); l.insertBefore(row, rows[i + 1] || null); hd.focus();
            }
            toast("Could not move the song");
          });
        }); }
        if (sq) hd.style.display = "none";   // the Sonos queue cannot be reordered from here
        else
        hd.addEventListener("pointerdown", e => {   // drag to reorder: the row follows the finger, the others make room; on release one move_item call
          e.stopPropagation(); e.preventDefault(); hd.setPointerCapture(e.pointerId); hap();
          const from = idx(row), top0 = row.getBoundingClientRect().top, grab = e.clientY - top0; let y = e.clientY, raf = 0, ty = 0, mvq = 0;
          row.style.position = "relative"; row.style.zIndex = "2"; row.style.boxShadow = "0 6px 20px rgba(0,0,0,.45)"; row.style.transition = "none"; row.style.willChange = "transform"; row.style.background = "var(--secondary-background-color,#2a2a2a)";
          const place = () => {
            const nat = row.getBoundingClientRect().top - ty; ty = y - grab - nat; row.style.transform = "translate3d(0," + ty + "px,0)";   // natural top = current top minus the applied offset: no transform reset, one layout read
            const mid = y - grab + row.offsetHeight / 2, i = idx(row), pv = rows[i - 1], nx = rows[i + 1];
            const c = r => { const q = r.getBoundingClientRect(); return q.top + q.height / 2; };
            if (pv && mid < c(pv)) { l.insertBefore(row, pv); rows.splice(i, 1); rows.splice(i - 1, 0, row); place(); }
            else if (nx && mid > c(nx)) { l.insertBefore(nx, row); rows.splice(i, 1); rows.splice(i + 1, 0, row); place(); }
          };
          const scroll = () => {   // near the edge of the list: scroll along
            const r = l.getBoundingClientRect(), d = y < r.top + 50 ? -9 : y > r.bottom - 50 ? 9 : 0;
            if (d) { l.scrollTop += d; place(); } raf = requestAnimationFrame(scroll);
          };
          place(); raf = requestAnimationFrame(scroll);
          const mv = ev => { y = ev.clientY; if (!mvq) mvq = requestAnimationFrame(() => { mvq = 0; place(); }); };   // one placement per frame
          const up = () => {
            hd.removeEventListener("pointermove", mv); hd.removeEventListener("pointerup", up); hd.removeEventListener("pointercancel", up); cancelAnimationFrame(raf); cancelAnimationFrame(mvq);
            row.style.transition = "transform .15s"; row.style.willChange = ""; row.style.transform = ""; row.style.boxShadow = ""; row.style.background = "var(--card-background-color,#1c1c1c)"; setTimeout(() => { row.style.position = ""; row.style.zIndex = ""; row.style.transition = ""; }, 170);
            const to = idx(row);
            if (to !== from) qBump(qid), call("player_queues/move_item", { queue_id: qid, queue_item_id: it.queue_item_id, pos_shift: to - from }).catch(() => {   // not moved: back to its place
              if (!row.isConnected) return; rows.splice(idx(row), 1); rows.splice(from, 0, row); l.insertBefore(row, rows[from + 1] || null); toast("Could not move the song");
            });   // pos_shift: places up (-) or down (+) from where it was
          };
          hd.addEventListener("pointermove", mv); hd.addEventListener("pointerup", up); hd.addEventListener("pointercancel", up);
        });
        rows.push(row); l.appendChild(row);
        if (!pic) need.push({ row, t, ar, al: (mi.album && mi.album.name) || "", am: ((mi.provider_mappings || []).find(m => m.provider_domain === "apple_music" && /^\d+$/.test(m.item_id)) || {}).item_id });
        else if (mi.album && mi.album.name) have.push({ ar, al: mi.album.name, pic });
      });
      // rows still without a cover: iTunes catalogue (shared cache with the music browser: sf_art3), serial and throttled; a miss is cached too
      const C = (() => { try { return JSON.parse(localStorage.getItem("sf_art3") || "{}"); } catch (x) { return {}; } })(), nm = x => String(x || "").toLowerCase().replace(/æ/g, "ae").replace(/\(.*?\)|\[.*?\]|[^a-z0-9]/g, "");
      const show = (n, u) => { if (u && n.row.isConnected) n.row.firstChild.style.background = `url("${String(window.yadashArt(u, 100)).replace(/"/g, "%22")}") center/cover, ` + (n.row.firstChild.dataset.gr || ""); };
      { const H = {}; have.forEach(x => { H[nm(x.ar) + "|" + nm(x.al)] = x.pic; }); need.forEach(n => { const u = n.al && H[nm(n.ar) + "|" + nm(n.al)]; if (u) { show(n, u); n.hit = 1; } }); need.splice(0, need.length, ...need.filter(n => !n.hit)); }   // a row of the same album as a row with a cover: that cover, no lookup (owner 2026-12-11: one album, only the first row had its cover on a phone)
      const ids = need.filter(n => /^\d+$/.test(n.am || "")).map(n => n.am);   // Apple Music track ids (the library track is merged with its Apple Music twin): exact artwork, one request
      if (ids.length) try { const j = await (await fetch("https://itunes.apple.com/lookup?country=" + (window.__amcCC || "us") + "&entity=song&id=" + [...new Set(ids)].join(","))).json(), A = {}; (j.results || []).forEach(x => { if (x.trackId && x.artworkUrl100) A[x.trackId] = x.artworkUrl100.replace("100x100bb", "200x200bb"); }); need.forEach(n => { if (A[n.am]) { show(n, A[n.am]); n.hit = 1; } }); } catch (x) {}
      need.splice(0, need.length, ...need.filter(n => !n.hit));
      const grp = {}; for (const n of need) { const k0 = n.al ? "B|" + nm(n.ar) + "|" + nm(n.al) : "T|" + nm(n.t) + "|" + nm(n.ar); (grp[k0] = grp[k0] || []).push(n); }   // one lookup per album, applied to every row of it
      for (const n of need) {
        const k = n.al ? "B|" + nm(n.ar) + "|" + nm(n.al) : "T|" + nm(n.t) + "|" + nm(n.ar);
        if (grp[k].done) continue; if (C[k]) { grp[k].forEach(m => show(m, C[k])); grp[k].done = 1; continue; }   // cached misses ("") are retried: the match rules have improved
        if (!w.isConnected) return; if (!n.ar) continue;
        try {
          await new Promise(r => setTimeout(r, 600));
          const look = async (ent, term, nmx) => { const j = await (await fetch("https://itunes.apple.com/search?media=music&limit=10&country=" + (window.__amcCC || "us") + "&entity=" + ent + "&term=" + encodeURIComponent(term))).json(); return (j.results || []).find(x => x.artworkUrl100 && nmx(x) && nm(x.artistName.replace(/^the /i, "")).includes(nm(n.ar.replace(/^the /i, "")).slice(0, 6))); };
          let r = await look("song", n.ar + " " + n.t, x => nm(x.trackName) === nm(n.t) || (nm(n.t).length > 3 && nm(x.trackName).startsWith(nm(n.t))));   // the song itself is the most reliable match (album names differ: Aenima / Ænima)
          if (!r && n.al) { await new Promise(q => setTimeout(q, 600)); r = await look("album", n.ar + " " + n.al, x => nm(x.collectionName) === nm(n.al) || (nm(x.collectionName).startsWith(nm(n.al)) && nm(n.al).length > 3)); }
          C[k] = r ? r.artworkUrl100.replace("100x100bb", "200x200bb") : ""; try { const all = JSON.parse(localStorage.getItem("sf_art3") || "{}"); all[k] = C[k]; localStorage.setItem("sf_art3", JSON.stringify(all)); } catch (x) {}
          grp[k].forEach(m => show(m, C[k])); grp[k].done = 1;
        } catch (x) { /* throttled / offline: leave the placeholder */ }
      }
    } catch (e) { const d = document.createElement("div"); d.style.cssText = "padding:14px 12px;opacity:.6"; d.textContent = "Could not load what is up next. " + ((e && e.message) || "Music Assistant could not be reached") + "."; l.replaceChildren(d); }   // the reason in plain English (not set up, not reachable)
  })();
};

const EQ_ICON = "M10 20H14V4H10V20M4 20H8V12H4V20M16 9V20H20V9H16Z";   // mdi:equalizer
const TV_ICONS = {   // input type -> icon (MDI paths): tv = generic / unknown input
  antenna: "M12 7.5C12.69 7.5 13.27 7.73 13.76 8.2S14.5 9.27 14.5 10C14.5 11.05 14 11.81 13 12.28V21H11V12.28C10 11.81 9.5 11.05 9.5 10C9.5 9.27 9.76 8.67 10.24 8.2S11.31 7.5 12 7.5M16.69 5.3C17.94 6.55 18.61 8.11 18.7 10C18.7 11.8 18.03 13.38 16.69 14.72L15.5 13.5C16.5 12.59 17 11.42 17 10C17 8.67 16.5 7.5 15.5 6.5L16.69 5.3M6.09 4.08C4.5 5.67 3.7 7.64 3.7 10S4.5 14.3 6.09 15.89L4.92 17.11C3 15.08 2 12.7 2 10C2 7.3 3 4.94 4.92 2.91L6.09 4.08M19.08 2.91C21 4.94 22 7.3 22 10C22 12.8 21 15.17 19.08 17.11L17.91 15.89C19.5 14.3 20.3 12.33 20.3 10S19.5 5.67 17.91 4.08L19.08 2.91M7.31 5.3L8.5 6.5C7.5 7.42 7 8.58 7 10C7 11.33 7.5 12.5 8.5 13.5L7.31 14.72C5.97 13.38 5.3 11.8 5.3 10C5.3 8.2 5.97 6.64 7.31 5.3Z",
  hdmi: "M21 7H3C1.9 7 1 7.9 1 9V14C1 15.1 1.9 16 3 16H4L5.4 17.4C5.8 17.8 6.3 18 6.8 18H17.1C17.6 18 18.1 17.8 18.5 17.4L20 16H21C22.1 16 23 15.1 23 14V9C23 7.9 22.1 7 21 7M3 14V9H21V14H19.2L17.2 16H6.8L4.8 14H3M19 11H5V13H19V11Z",
  apple: "M18.71,19.5C17.88,20.74 17,21.95 15.66,21.97C14.32,22 13.89,21.18 12.37,21.18C10.84,21.18 10.37,21.95 9.1,22C7.79,22.05 6.8,20.68 5.96,19.47C4.25,17 2.94,12.45 4.7,9.39C5.57,7.87 7.13,6.91 8.82,6.88C10.1,6.86 11.32,7.75 12.11,7.75C12.89,7.75 14.37,6.68 15.92,6.84C16.57,6.87 18.39,7.1 19.56,8.82C19.47,8.88 17.39,10.1 17.41,12.63C17.44,15.65 20.06,16.66 20.09,16.67C20.06,16.74 19.67,18.11 18.71,19.5M13,3.5C13.73,2.67 14.94,2.04 15.94,2C16.07,3.17 15.6,4.35 14.9,5.19C14.21,6.04 13.07,6.7 11.95,6.61C11.8,5.46 12.36,4.26 13,3.5Z",
  airplay: "M6,22H18L12,16M21,3H3A2,2 0 0,0 1,5V17A2,2 0 0,0 3,19H7V17H3V5H21V17H17V19H21A2,2 0 0,0 23,17V5A2,2 0 0,0 21,3Z",   // Material "airplay"
  bt: "M14.88,16.29L13,18.17V14.41M13,5.83L14.88,7.71L13,9.58M17.71,7.71L12,2H11V9.58L6.41,5L5,6.41L10.59,12L5,17.58L6.41,19L11,14.41V22H12L17.71,16.29L13.41,12L17.71,7.71Z",
  cast: "M1,10V12A9,9 0 0,1 10,21H12C12,14.92 7.07,10 1,10M1,14V16A5,5 0 0,1 6,21H8A7,7 0 0,0 1,14M1,18V21H4A3,3 0 0,0 1,18M21,3H3C1.89,3 1,3.89 1,5V8H3V5H21V19H14V21H21A2,2 0 0,0 23,19V5C23,3.89 22.1,3 21,3Z",
  game: "M7,6H17A6,6 0 0,1 23,12A6,6 0 0,1 17,18C15.22,18 13.63,17.23 12.53,16H11.47C10.37,17.23 8.78,18 7,18A6,6 0 0,1 1,12A6,6 0 0,1 7,6M6,9V11H4V13H6V15H8V13H10V11H8V9H6M15.5,12A1.5,1.5 0 0,0 14,13.5A1.5,1.5 0 0,0 15.5,15A1.5,1.5 0 0,0 17,13.5A1.5,1.5 0 0,0 15.5,12M18.5,9A1.5,1.5 0 0,0 17,10.5A1.5,1.5 0 0,0 18.5,12A1.5,1.5 0 0,0 20,10.5A1.5,1.5 0 0,0 18.5,9Z",
  spotify: "M17.9,10.9C14.7,9 9.35,8.8 6.3,9.75C5.8,9.9 5.3,9.6 5.15,9.15C5,8.65 5.3,8.15 5.75,8C9.3,6.95 15.15,7.15 18.85,9.35C19.3,9.6 19.45,10.2 19.2,10.65C18.95,11 18.35,11.15 17.9,10.9M17.8,13.7C17.55,14.05 17.1,14.2 16.75,13.95C14.05,12.3 9.95,11.8 6.8,12.8C6.4,12.9 5.95,12.7 5.85,12.3C5.75,11.9 5.95,11.45 6.35,11.35C10,10.25 14.5,10.8 17.6,12.7C17.9,12.85 18.05,13.35 17.8,13.7M16.6,16.45C16.4,16.75 16.05,16.85 15.75,16.65C13.4,15.2 10.45,14.9 6.95,15.7C6.6,15.8 6.3,15.55 6.2,15.25C6.1,14.9 6.35,14.6 6.65,14.5C10.45,13.65 13.75,14 16.35,15.6C16.7,15.75 16.75,16.15 16.6,16.45M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2Z",
  tv: "M21,17H3V5H21M21,3H3A2,2 0 0,0 1,5V17A2,2 0 0,0 3,19H8V21H16V19H21A2,2 0 0,0 23,17V5A2,2 0 0,0 21,3Z",
};
const SOUNDBAR_DK = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 52'><defs>
<linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#2c2c2e'/><stop offset='.25' stop-color='#151516'/><stop offset='1' stop-color='#050505'/></linearGradient>
<pattern id='p' width='7' height='6' patternUnits='userSpaceOnUse'><circle cx='1.75' cy='1.5' r='1.15' fill='#38383b'/><circle cx='5.25' cy='4.5' r='1.15' fill='#38383b'/></pattern></defs>
<ellipse cx='300' cy='49.5' rx='286' ry='2.5' fill='#000' fill-opacity='.35'/>
<rect x='2' y='4' width='596' height='44' rx='22' fill='url(#g)'/>
<rect x='14' y='9' width='572' height='34' rx='17' fill='url(#p)'/>
<rect x='2.5' y='4.5' width='595' height='43' rx='21.5' fill='none' stroke='#fff' stroke-opacity='.16'/>
<path d='M26 6H574' stroke='#fff' stroke-opacity='.2' stroke-width='1.2' stroke-linecap='round'/></svg>`;   // dark theme: a solid black soundbar (the see-through one looked navy on the blue card)
const SOUNDBAR_LT = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 52'><defs>
<linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#ffffff'/><stop offset='.6' stop-color='#f4f5f7'/><stop offset='1' stop-color='#dfe2e7'/></linearGradient>
<pattern id='p' width='7' height='6' patternUnits='userSpaceOnUse'><circle cx='1.75' cy='1.5' r='1.15' fill='#a9afb9'/><circle cx='5.25' cy='4.5' r='1.15' fill='#a9afb9'/></pattern></defs>
<ellipse cx='300' cy='49.5' rx='286' ry='2.5' fill='#000' fill-opacity='.12'/>
<rect x='2' y='4' width='596' height='44' rx='22' fill='url(#g)'/>
<rect x='14' y='9' width='572' height='34' rx='17' fill='url(#p)'/>
<rect x='2.5' y='4.5' width='595' height='43' rx='21.5' fill='none' stroke='#8a919c' stroke-opacity='.45'/></svg>`;   // light theme: a white soundbar with grey grille + outline (the plain white one vanished on the light card)
const ampSvg = (tf, tt, fr, fb, rim, edge, ring, led, ctl) => `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 112 46'><defs>
<linearGradient id='t' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${tf}'/><stop offset='1' stop-color='${tt}'/></linearGradient>
<linearGradient id='f' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${fr}'/><stop offset='1' stop-color='${fb}'/></linearGradient></defs>
<ellipse cx='56' cy='45' rx='52' ry='1.5' fill='#000' fill-opacity='.3'/>
<path d='M7 0H105L112 16V43Q112 45 110 45H2Q0 45 0 43V16Z' fill='url(#f)'/><path d='M7 0H105L112 16H0Z' fill='url(#t)'/>
<path d='M0 16.5H112' stroke='${edge}' stroke-width='1'/><path d='M7 .5H105L111.5 16V43Q111.5 44.5 110 44.5H2Q.5 44.5 .5 43V16Z' fill='none' stroke='${rim}'/>
<ellipse cx='56' cy='8' rx='31' ry='5' fill='none' stroke='${ring}' stroke-width='1'/>
<rect x='55.3' y='19.5' width='1.4' height='5' rx='.7' fill='${led}'/>
<g fill='${ctl}'><circle cx='33' cy='31' r='.6'/><circle cx='35' cy='31' r='.6'/><circle cx='33' cy='33' r='.6'/><circle cx='35' cy='33' r='.6'/>
<circle cx='77' cy='31' r='.6'/><circle cx='79' cy='31' r='.6'/><circle cx='77' cy='33' r='.6'/><circle cx='79' cy='33' r='.6'/>
<path d='M53.6 30.2v3.6l2.6-1.8z'/><rect x='57' y='30.2' width='.6' height='3.6'/><rect x='58.3' y='30.2' width='.6' height='3.6'/></g></svg>`;
const AMP_DK = ampSvg("#1f1f22", "#29292c", "#0e0e10", "#050506", "rgba(255,255,255,.16)", "#3a3a3d", "#38383c", "#fff", "#6a6a70");   // Sonos Amp, front and a bit from above: top with its round recess, front with the status light and the controls
const AMP_LT = ampSvg("#e9ebef", "#f6f7f9", "#e3e6ea", "#d3d7dc", "rgba(138,145,156,.45)", "#fff", "#cfd3d9", "#7d848f", "#8a919c");
// idle drawings of the other speakers: [dark, light]
const spkSvg = (vb, body) => `<svg xmlns='http://www.w3.org/2000/svg' viewBox='${vb}'>${body}</svg>`;
const IDLE_GEO = { one: [54, 1, .8, .09], era100: [54, 1, .83, .08], era300: [46, 1, .6, .2], five: [48, 1, .62, .18], move: [56, 1, .92, .03],
  roam: [56, 1, .85, .07], homepod: [54, .79, .96, .02], homepodmini: [50, 1.05, .91, .04], amp: [40, 2.43, 1, 0] };
const IDLE_ART = (() => {
  const sonos = (b, c, d, e) => {
    const o = `stroke='${d}' stroke-opacity='.45'`, s = (x) => spkSvg("0 0 90 90", x);
    return {
      one: s(`<rect x='22' y='10' width='46' height='72' rx='14' fill='${b}' ${o}/><rect x='26' y='22' width='38' height='54' rx='9' fill='${c}'/><circle cx='39' cy='16' r='1.2' fill='${d}'/><circle cx='45' cy='16' r='1.8' fill='${d}'/><circle cx='51' cy='16' r='1.2' fill='${d}'/>`),
      era100: s(`<path d='M24 16Q45 6 66 16Q61 46 66 78Q45 88 24 78Q29 46 24 16Z' fill='${b}' ${o}/><ellipse cx='45' cy='14' rx='19' ry='4.5' fill='${c}'/><path d='M38 14H52' stroke='${d}' stroke-width='1' stroke-linecap='round'/><circle cx='45' cy='70' r='1.2' fill='${e}'/>`),
      era300: s(`<path d='M6 20C24 18 31 32 45 32S66 18 84 20V70C66 72 59 58 45 58S24 72 6 70Z' fill='${b}' ${o}/><path d='M9 23C25 23 31 36 45 36S65 23 81 23' fill='none' stroke='${c}' stroke-width='3'/><circle cx='45' cy='46' r='1.2' fill='${e}'/>`),
      five: s(`<rect x='4' y='18' width='82' height='56' rx='8' fill='${b}' ${o}/><rect x='9' y='23' width='72' height='46' rx='4' fill='${c}'/><text x='45' y='49' fill='${d}' font-size='8' font-family='sans-serif' letter-spacing='1' text-anchor='middle'>SONOS</text>`),
      move: s(`<rect x='22' y='4' width='46' height='80' rx='23' fill='${b}' ${o}/><rect x='34' y='13' width='22' height='7' rx='3.5' fill='#000' fill-opacity='.35'/><rect x='27' y='78' width='36' height='9' rx='3' fill='${c}' ${o}/><circle cx='45' cy='50' r='1.2' fill='${e}'/>`),
      roam: s(`<rect x='32' y='8' width='26' height='76' rx='10' fill='${b}' ${o}/><path d='M38 10V82' stroke='${c}' stroke-width='3'/><circle cx='47' cy='45' r='2' fill='${d}'/>`),
    };
  };
  const pod = (body, mesh, mo, shade, so, top) => {
    const defs = `<defs><pattern id='m' width='5' height='7' patternUnits='userSpaceOnUse'><path d='M0 3.5L2.5 0L5 3.5L2.5 7Z' fill='none' stroke='${mesh}' stroke-opacity='${mo}' stroke-width='.6'/></pattern><linearGradient id='s' x1='0' x2='1'><stop offset='0' stop-color='${shade}' stop-opacity='${so}'/><stop offset='.35' stop-color='${shade}' stop-opacity='0'/><stop offset='.65' stop-color='${shade}' stop-opacity='0'/><stop offset='1' stop-color='${shade}' stop-opacity='${so}'/></linearGradient><radialGradient id='g'><stop offset='0' stop-color='#fff'/><stop offset='.35' stop-color='#c86bfa'/><stop offset='.7' stop-color='#3aa0ff'/><stop offset='1' stop-color='${top}'/></radialGradient></defs>`;
    const make = (vb, d, cx, cy, a, b, rx, ry) => spkSvg(vb, `${defs}<path d='${d}' fill='${body}'/><path d='${d}' fill='url(#m)'/><path d='${d}' fill='url(#s)'/><ellipse cx='${cx}' cy='${cy}' rx='${a}' ry='${b}' fill='${top}'/><ellipse cx='${cx}' cy='${cy}' rx='${rx}' ry='${ry}' fill='url(#g)'/>`);
    return {
      homepod: make("12 10 146 184", "M45 22H125C146 30 154 54 154 100S146 172 125 186Q85 194 45 186C24 172 16 146 16 100S24 30 45 22Z", 85, 22, 40, 8, 24, 5),
      homepodmini: make("6 6 128 122", "M42 18H98C119 28 130 47 130 68C130 98 108 120 96 122H44C32 120 10 98 10 68C10 47 21 28 42 18Z", 70, 18, 29, 7, 19, 4.5),
    };
  };
  const dk = { ...sonos("#111", "#262628", "#777", "#fff"), ...pod("#232327", "#fff", .13, "#000", .7, "#15151a"), amp: AMP_DK, soundbar: SOUNDBAR_DK };
  const lt = { ...sonos("#f4f4f6", "#e3e5ea", "#7b8494", "#8a919c"), ...pod("#f2f2f4", "#4a5568", .28, "#5b6678", .45, "#e2e3e8"), amp: AMP_LT, soundbar: SOUNDBAR_LT };
  return Object.fromEntries(Object.keys(dk).map((k) => [k, [dk[k], lt[k]]]));
})();
// other makes: [dark, light]; one drawing per shape, 90 x 90
const MORE_ART = (() => {
  const draw = (b, c, d, fg) => {
    const B = `fill='${b}' stroke='${d}' stroke-opacity='.5'`, C = `fill='${c}'`, D = `fill='${d}'`, L = `stroke='${d}' stroke-opacity='.35' fill='none'`, blue = "#35c3ff";
    const dots = (x, y, w, h) => { let s = ""; for (let i = x; i < x + w; i += 5) for (let j = y; j < y + h; j += 5) s += `<circle cx='${i}' cy='${j}' r='.7' ${D} opacity='.4'/>`; return s; };
    const leds = (y) => [36, 42, 48, 54].map((x) => `<circle cx='${x}' cy='${y}' r='1.4' fill='${fg}'/>`).join("");
    const screen = (x, y, w, h) => `<rect x='${x}' y='${y}' width='${w}' height='${h}' rx='2' fill='#24456e'/><text x='45' y='${y + h / 2 + 4}' fill='#fff' font-size='11' font-family='sans-serif' text-anchor='middle'>12:00</text>`;
    const word = (t, y, f, s) => `<text x='45' y='${y}' fill='${f}' font-size='${s}' font-family='sans-serif' letter-spacing='1' text-anchor='middle'>${t}</text>`;
    const all = {
      echodot: `<circle cx='45' cy='50' r='29' ${B}/>${dots(26, 40, 40, 30)}<ellipse cx='45' cy='28' rx='19' ry='6' ${C}/><path d='M22 66Q45 80 68 66' stroke='${blue}' stroke-width='2.5' fill='none'/>`,
      echo: `<circle cx='45' cy='46' r='36' ${B}/>${dots(22, 44, 48, 30)}<path d='M13 30Q45 44 77 30' ${L}/><path d='M24 76Q45 86 66 76' stroke='${blue}' stroke-width='2.5' fill='none'/>`,
      echoshow: `<path d='M8 18H82L78 68H12Z' ${B}/>${screen(14, 23, 62, 38)}<path d='M24 68H66L72 78H18Z' ${C}/>`,
      echostudio: `<rect x='19' y='8' width='52' height='76' rx='22' ${B}/>${dots(26, 16, 40, 40)}<ellipse cx='45' cy='66' rx='17' ry='9' ${C}/><ellipse cx='45' cy='10' rx='18' ry='4' fill='none' stroke='${blue}' stroke-width='2'/>`,
      nestmini: `<path d='M10 56C10 42 80 42 80 56C80 70 66 74 45 74S10 70 10 56Z' ${B}/><ellipse cx='45' cy='52' rx='32' ry='8' ${C}/>${leds(52)}`,
      nestaudio: `<rect x='22' y='8' width='46' height='76' rx='21' ${B}/>${dots(29, 18, 36, 56)}${leds(30)}`,
      nesthub: `<rect x='6' y='18' width='78' height='52' rx='7' ${B}/>${screen(12, 23, 66, 42)}<path d='M28 70H62L68 79H22Z' ${C}/>`,
      symshelf: `<rect x='26' y='8' width='38' height='76' rx='4' ${B}/><rect x='30' y='12' width='30' height='68' rx='2' ${C}/>${dots(34, 16, 24, 50)}<circle cx='45' cy='74' r='2' ${D}/>`,
      symlamp: `<ellipse cx='45' cy='27' rx='24' ry='21' fill='#ffe9bd' stroke='#d9b877' stroke-opacity='.6'/><rect x='26' y='46' width='38' height='36' rx='8' ${B}/>${dots(31, 52, 30, 28)}`,
      symframe: `<rect x='19' y='8' width='52' height='76' rx='3' ${B}/><rect x='24' y='13' width='42' height='66' ${C}/><circle cx='38' cy='34' r='9' ${D} opacity='.5'/><path d='M26 74L46 46L64 74Z' ${D} opacity='.5'/>`,
      receiver: `<rect x='3' y='30' width='84' height='40' rx='3' ${B}/><rect x='26' y='37' width='38' height='12' fill='#123a4a'/>${word("STEREO", 46, blue, 7)}<circle cx='15' cy='47' r='7' ${C}/><circle cx='75' cy='47' r='7' ${C}/><path d='M12 60H78' ${L}/><path d='M12 70v4h10v-4M68 70v4h10v-4' ${C}/>`,
      streamer: `<path d='M20 40H70L78 54V68H12V54Z' ${B}/><path d='M12 54H78' ${L}/><circle cx='45' cy='61' r='1.8' fill='${blue}'/>`,
      appletv: `<defs><linearGradient id='att' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#4a4a4e'/><stop offset='1' stop-color='#2e2e31'/></linearGradient><linearGradient id='atf' x1='0' x2='1'><stop offset='0' stop-color='#5c5c60'/><stop offset='.05' stop-color='#1c1c1e'/><stop offset='.11' stop-color='#040404'/><stop offset='.89' stop-color='#040404'/><stop offset='.95' stop-color='#1c1c1e'/><stop offset='1' stop-color='#5c5c60'/></linearGradient></defs><ellipse cx='45' cy='69.6' rx='37' ry='1.6' fill='#000' fill-opacity='${fg === "#fff" ? .4 : .18}'/><path d='M7 42V63Q7 69 13 69H77Q83 69 83 63V42Z' fill='url(#atf)'/><path d='M20 26H70Q78 26 80 33L83 42Q83 45 80 45H10Q7 45 7 42L10 33Q12 26 20 26Z' fill='url(#att)'/><path d='M8 44.6H82' stroke='#fff' stroke-opacity='.1' stroke-width='.5'/><g transform='translate(40 32.4) scale(.42 .22)'><path fill='#050505' d='${TV_ICONS.apple}'/></g><circle cx='45' cy='62' r='.7' fill='#fff'/>`,
      sony: `<rect x='14' y='26' width='62' height='46' rx='20' ${B}/>${dots(24, 34, 46, 32)}${word("SONY", 52, fg, 7)}`,
      generic: `<rect x='24' y='10' width='42' height='72' rx='6' ${B}/><circle cx='45' cy='28' r='8' ${C}/><circle cx='45' cy='58' r='15' ${C}/><circle cx='45' cy='58' r='6' ${D} opacity='.6'/>`,
    };
    return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, spkSvg("0 0 90 90", v)]));
  };
  const dk = draw("#161618", "#2b2b2f", "#8a8a90", "#fff"), lt = draw("#f6f6f8", "#dfe2e8", "#6f7787", "#14243d");
  return Object.fromEntries(Object.keys(dk).map((k) => [k, [dk[k], lt[k]]]));
})();
Object.assign(IDLE_ART, MORE_ART);
// visible height in px, then the top and bottom of the drawing inside its 90 px picture
for (const [k, h, y0, y1] of [["echodot", 48, 21, 79], ["echo", 54, 10, 83], ["echoshow", 48, 18, 78], ["echostudio", 56, 8, 84], ["nestmini", 34, 42, 74], ["nestaudio", 56, 8, 84], ["nesthub", 46, 18, 79],
  ["symshelf", 56, 8, 84], ["symlamp", 58, 6, 82], ["symframe", 56, 8, 84], ["receiver", 40, 30, 74], ["streamer", 30, 40, 68], ["appletv", 58, 25, 71], ["sony", 40, 26, 72], ["generic", 54, 10, 82]]) IDLE_GEO[k] = [h, 1, (y1 - y0) / 90, (90 - y1) / 90];
window.__appLogoUrl = window.__appLogoUrl || (async (n) => {   // the url of an app logo that exists, else null (no request for a missing file): index of /sonos_cards (shipped logos + the user's www/app-logos)
  window.__appLogoIdx = window.__appLogoIdx || fetch("/sonos_cards/app-logos-index.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const i = await window.__appLogoIdx;
  if (!i) return "/local/app-logos/" + n + ".svg?v=2";   // no index (an older install): the old place
  return (i.local || []).includes(n) ? "/local/app-logos/" + n + ".svg?v=2" : (i.shipped || []).includes(n) ? "/sonos_cards/app-logos/" + n + ".svg" : null;
});

class AdvancedMediaCard extends HTMLElement {
  setConfig(c) {
    if (!c.entity) throw new Error("entity required");
    this._cancelPrefetch();
    this._config = this._base = c; this._k = null; this._cfk = null; this._nat = null;
    if (!this.shadowRoot) this._build(); else if ((c.xb_top || null) !== this._xbOn) this._xbTop();
    this._root.classList.toggle("nobg", !!c.nobg);
    for (const x of ["prev", "play", "next", "seek", "title", "artist", "shuf", "rep", "se", "xf"]) this._root.classList.toggle("h-" + x, (c.hide || []).includes(x));
    this._root.classList.toggle("h-ctl", ["prev", "play", "next"].every(x => (c.hide || []).includes(x)));
    if (c.bg) this._root.style.setProperty("--cbg", c.bg); else this._root.style.removeProperty("--cbg");
    this._wmp = c.watermark; this._wm.style.backgroundImage = c.watermark ? `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path fill='white' d='${c.watermark}'/></svg>`)}")` : "";
    this._k = null;
  }
  getCardSize() { return 3; }
  getGridOptions() { return { columns: 12, rows: "auto" }; }   // the card is a fixed 141 px: the section grid sizes the row itself
  static getConfigElement() { return document.createElement("advanced-media-card-editor"); }
  static getStubConfig(h) { return { entity: Object.keys((h && h.states) || {}).find(e => e.startsWith("media_player.")) || "" }; }
  connectedCallback() {
    this._favoriteChanged ||= ({ detail }) => {
      if (!detail.uri || detail.uri !== this._favUri) return;
      clearTimeout(this._favRetry); this._favRequest = null;   // ignore lookups started before the toggle
      this._favShow({ ...detail.favorite });
    };
    window.addEventListener("yadash-track-favorite", this._favoriteChanged);
    if (this._hass && this._root) {
      this._dl = this._pft = null;
      this.hass = this._hass;
    }
    if (this._hass) this._prog();
    if (!this._ro && window.ResizeObserver && this._root) {   // the cover band depends on the card size: crop again after a resize (one frame at a time)
      let raf = 0; this._ro = new ResizeObserver(() => { const w = this._root.clientWidth; this._placeArt(); if (w === this._rw) return; this._rw = w; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (this._cropPic) this._crop(this._cropPic); }); });
    }
    if (this._ro) this._ro.observe(this._root);
    if (this._xbRo) this._xbRo.observe(this._root);
    if (!this._io && window.IntersectionObserver && this._root) this._io = new IntersectionObserver(es => { const v = es[es.length - 1].isIntersecting; if (v === this._vis) return; this._vis = v; if (v) this._prog(); else { clearInterval(this._tm); this._tm = null; } this._syncHint(); });   // the 1 s progress tick only while the card is on screen (not in a closed pop-up)
    if (this._io) this._io.observe(this._root);
    this._ms = this._ms || (() => { const P = window.__sfPop && window.__sfPop(this); if (this._root) { this._root.classList.toggle("mini", !!(P && window.__sfSearch && window.__sfSearch.has(P))); this._syncHint(); } });   // the full search (sonos-favorites) is open in this pop-up: one compact row, title + controls
    window.addEventListener("sonos-search", this._ms); setTimeout(this._ms, 0);
    this._hintPopupChanged ||= () => {
      if (this._hintFrame != null) return;
      this._hintFrame = requestAnimationFrame(() => {   // a pop-up swap closes one and opens the next in the same turn
        this._hintFrame = null;
        this._syncHint();
      });
    };
    window.addEventListener("popup-card-opened", this._hintPopupChanged);
    window.addEventListener("popup-card-closed", this._hintPopupChanged);
  }
  // idle drawing: the soundbar keeps its full-width place (CSS); the other speakers are centred in height, at about the same size, at 2/3 of the card width
  _placeArt() {
    const w = this._wm; if (!w) return;
    const clear = () => ["left", "right", "top", "width", "height", "visibility", "--shb"].forEach((p) => w.style.removeProperty(p));
    const geo = IDLE_GEO[this._ia]; if (!geo) { if (w._placed) { w._placed = false; clear(); } return; }   // nothing drawn: clear once, not on every update
    const r = this._root, box = r.getBoundingClientRect(), W = r.clientWidth, H = r.clientHeight; if (!W || !box.width) return;
    const k = box.width / W, edge = (el) => { if (!el) return 0; const g = document.createRange(); g.selectNodeContents(el); const b = g.getBoundingClientRect(); return b.width ? Math.min((b.right - box.left) / k, W - 18) : 0; };
    const ctl = r.querySelector(".ctl"), left = Math.max(edge(this._t), edge(this._s), ctl ? (ctl.getBoundingClientRect().right - box.left) / k : 0) + 8, right = W - 100;
    const [seen, aspect, vh, bottom] = geo;   // visible height in px, picture width / height, visible part of the picture's height, empty part under it
    let ht = seen / vh, wd = ht * aspect; const f = Math.min(1, (right - left) / (wd * vh)); ht *= f; wd *= f;
    const half = wd * vh / 2, mid = Math.max(left + half, Math.min(W * 2 / 3, right - half));
    Object.assign(w.style, { right: "auto", left: mid - wd / 2 + "px", width: wd + "px", top: H / 2 - ht * (1 - bottom - vh / 2) + "px", height: ht + "px", visibility: f < .6 ? "hidden" : "" });
    w.style.setProperty("--shb", bottom * 100 + "%"); w._placed = true;
  }

  _artUrl(pic) { const el = this._art, d = window.devicePixelRatio || 1; return window.yadashArt(pic, Math.ceil(Math.max(el.clientWidth, el.clientHeight, 300) * d)); }   // the cover through the art cache, at the size the art band needs
  _chipCover(el, w, h) {   // where chips cover the art band (the source chip, the speaker / input chips below, the volume chip at the top right): per band row, the share covered; null if none
    const R = 12, X = 5, rc = el.getBoundingClientRect(), sr = this.shadowRoot, row = new Array(R).fill(0);
    if (!rc.width || rc.bottom < 0 || rc.top > innerHeight) return null;
    const deep = (x, y) => { let rt = document, e = null; for (let n = 0; n < 40; n++) { const t = rt.elementFromPoint(x, y); if (!t || t === e) break; e = t; if (!t.shadowRoot || t.shadowRoot === rt) break; rt = t.shadowRoot; } return e; };   // at most 40 shadow levels: a browser whose shadowRoot.elementFromPoint hands back an outer host would loop for ever   // the top element, through every shadow root (Home Assistant's page is all shadow DOM)
    const inCard = e => { for (let n = e; n; n = n.parentNode || n.host) if (n === this) return true; return false; };
    const sc = sr && sr.querySelector(".src"), sb = sc && sc.getBoundingClientRect().width ? sc.getBoundingClientRect() : null;   // the card's own source chip, by its box (it may let taps through)
    for (let j = 0; j < R; j++) for (let i = 0; i < X; i++) {
      const x = rc.left + (i + .5) / X * w, y = rc.top + (j + .5) / R * h; if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const e = deep(x, y), over = !!e && !inCard(e), own = !!sb && x >= sb.left && x <= sb.right && y >= sb.top && y <= sb.bottom;   // a chip or card laid over this card, or its own source chip
      if (over || own) row[j] += 1 / X;
    }
    return row.some(v => v > 0) ? f => row[Math.min(R - 1, Math.floor(f * R))] : null;
  }
  _crop(pic, again) {   // move the visible band of the cover so the cut lines miss its text (see cropY), and zoom past flat scan borders
    const el = this._art; this._cropPic = pic; el.style.backgroundPosition = ""; el.style.backgroundSize = "";
    artRows(pic, A => requestAnimationFrame(() => {
      if (!A || !(A.ar > 0) || el.style.backgroundImage.indexOf(pic) < 0) return;   // no measured size: no guess, the CSS (center / cover) keeps the picture's own shape
      const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
      const N = A.N, px = 1.5 / Math.max(w, h);   // + 1.5 screen px where a border was found: scaling blends the last border pixel into the image
      const bl = A.l && A.l + px, br = A.r && A.r + px, bt = A.t && A.t + px, bb = A.b && A.b + px, k = 1 / (1 - bl - br);   // zoom so the side borders fall outside
      const ar = A.ar, imgW = Math.max(w, h * ar) * k, imgH = imgW / ar;   // the picture in its own shape (a square cover, a 16:9 TV still), big enough to cover the card; background-size below makes it imgW wide
      const posX = bl + br > 0 ? bl / (bl + br) * 100 : 50;
      const use = imgH * (1 - bt - bb), Et = A.E.slice(Math.round(bt * N), N - Math.round(bb * N));
      let top = bt * imgH + Math.max(0, use - h) / 2;
      if (h < use && Et.length > 2) top = bt * imgH + cropY(Et, h / use, this._chipCover(el, w, h)) / 100 * (use - h);
      const posY = imgH > h ? Math.min(100, Math.max(0, top / (imgH - h) * 100)) : 50;
      el.style.backgroundSize = `${imgW}px ${imgH}px`; el.style.backgroundPosition = `${posX}% ${posY}%`;
      if (!again) setTimeout(() => { if (this._cropPic === pic) this._crop(pic, true); }, 900);   // once more when the chips around the card are drawn
    }));
  }

  disconnectedCallback() {
    this._cancelPrefetch();
    if (this._favoriteChanged) window.removeEventListener("yadash-track-favorite", this._favoriteChanged);
    clearTimeout(this._favRetry); this._favRequest = null; this._favUri = null; this._dl = null;
    clearInterval(this._tm); this._tm = null; if (this._ro) this._ro.disconnect();
    for (const t of ["_lt", "_gt", "_bt", "_ft", "_srT", "_ppT", "_natT", "_flT"]) { clearTimeout(this[t]); this[t] = null; }
    if (this._ms) window.removeEventListener("sonos-search", this._ms);
    if (this._xbRo) this._xbRo.disconnect(); if (this._io) this._io.disconnect(); this._vis = undefined;
    if (this._hintPopupChanged) {
      window.removeEventListener("popup-card-opened", this._hintPopupChanged);
      window.removeEventListener("popup-card-closed", this._hintPopupChanged);
    }
    if (this._hintFrame != null) {
      cancelAnimationFrame(this._hintFrame);
      this._hintFrame = null;
    }
    if (this._hint) this.removeAttribute("data-player-hint");
    if (this._sto) { this._sto.disconnect(); this._stw = null; }   // the station label is watched again after a reconnect
  }

  _build() {
    const r = this.attachShadow({ mode: "open" });
    const LBL = { prev: "Previous", pp: "Play", next: "Next", shuf: "Shuffle", rep: "Repeat", se: "Speech enhancement", xf: "Crossfade" };
    const btn = (a, p, c) => `<button data-a="${a}" class="${c || ""}" aria-label="${LBL[a] || a}"><svg viewBox="0 0 24 24"><path d="${p}"/></svg></button>`;
    r.innerHTML = `<style>
      :host{display:block;position:relative;z-index:2}
      :host([data-player-hint]){z-index:4}   /* above player chips (3), below the pop-up backdrop (6) */
      :host(:not([data-player-hint])) .hint{display:none}
      .c{position:relative;height:141px;box-sizing:border-box;border-radius:var(--ha-card-border-radius,12px);overflow:hidden;isolation:isolate;--cbgv:var(--bg,var(--cbg,var(--ha-card-background,var(--card-background-color))));color:var(--fg,var(--primary-text-color));
        touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;cursor:pointer}
      .c{box-shadow:var(--ha-card-box-shadow,none);container-type:inline-size}
      .hint{position:absolute;inset:0;z-index:50;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:8px 16px;box-sizing:border-box;text-align:center;color:#fff;background:rgba(0,0,0,.82);cursor:default}   /* 18 % brightness, as in the approved mockup */
      .hint b{font-size:15px;font-weight:500;line-height:1.3}.hint small{font-size:11px;opacity:.6}
      .hint .ok{all:unset;margin-top:7px;padding:6px 24px;border-radius:16px;background:rgba(255,255,255,.2);color:#fff;font-size:14px;font-weight:500;cursor:pointer}.hint .ok:hover{background:rgba(255,255,255,.3)}.hint .ok:focus-visible{outline:2px solid #fff}
      @container (max-width:340px){button.xb{display:none !important}}@container (max-width:240px){.ctl,.range{display:none !important}.t,.sr,.s{max-width:100% !important}}   /* narrow: no extra buttons; half width (phone): no controls, the tap opens the player */
      .range:focus-visible,.src:focus-visible,.sr:focus-visible{outline:2px solid currentColor;outline-offset:2px;border-radius:6px}
      .c::before{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--cbgv);opacity:var(--glass-media-opacity,1);z-index:-1;pointer-events:none}   /* the background on its own layer: see-through with a glass theme (glass-media-opacity), text and art stay solid */
      .c::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:1px;pointer-events:none;z-index:4;background:linear-gradient(90deg,var(--glass-rim-faint) 0%,var(--glass-rim-mid) 7%,var(--glass-rim-edge) 20%,var(--glass-rim-edge) 80%,var(--glass-rim-mid) 93%,var(--glass-rim-faint) 100%);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}   /* glass rim from the theme (glass-rim-* vars; none without them) */
      .c.nobg{--cbgv:none;color:#fff}
      .c.idle:not(.nobg):not(.app){--cbgv:var(--glass-player-idle-bg,radial-gradient(120% 140% at 85% 0%,#2b5a8f 0%,#1d3557 45%,#0b1320 100%));color:#fff}   /* nothing playing (player still on screen for a while): same look as the idle tile instead of a plain dark card */
      .c.tvin:not(.nobg):not(.app){--cbgv:var(--glass-player-idle-bg,radial-gradient(120% 140% at 85% 0%,#2b5a8f 0%,#1d3557 45%,#0b1320 100%));color:#fff}   /* speaker on its TV input: no artwork, so the same blue TV look as the banner behind the player */
      .c.lt.idle:not(.nobg):not(.app){--cbgv:var(--glass-player-idle-bg,radial-gradient(120% 140% at 85% 0%,#bfd8f3 0%,#d9e6f4 45%,#f1f5fa 100%));color:#1c1c28}.c.lt.tvin:not(.nobg):not(.app){--cbgv:var(--glass-player-idle-bg,radial-gradient(120% 140% at 85% 0%,#bfd8f3 0%,#d9e6f4 45%,#f1f5fa 100%));color:#1c1c28}   /* light theme versions */
      .c.noart:not(.nobg):not(.app):not(.idle):not(.tvin){--cbgv:var(--glass-player-idle-bg,radial-gradient(120% 140% at 85% 0%,#2b5a8f 0%,#1d3557 45%,#0b1320 100%));color:#fff}.c.lt.noart:not(.nobg):not(.app):not(.idle):not(.tvin){--cbgv:var(--glass-player-idle-bg,radial-gradient(120% 140% at 85% 0%,#bfd8f3 0%,#d9e6f4 45%,#f1f5fa 100%));color:#1c1c28}   /* playing or paused without a cover (and no look of its own): the same blue as the TV look, dark and light */
      .c.lt.nobg{color:#1c1c28}.lt .tx{text-shadow:var(--tsh,none)}.lt:not(.app) .wm{filter:invert(1);opacity:.07}.lt.tvin:not(.app) .wm{opacity:.12}
      .art{position:absolute;top:0;bottom:0;right:0;width:62%;background:center/cover no-repeat;-webkit-mask-image:linear-gradient(to right,transparent,#000 70%);mask-image:linear-gradient(to right,transparent,#000 70%);pointer-events:none}   /* a wide band of the cover on the right 62% (cover fill, centred: cut evenly top + bottom), fading into the card on the left */
      .nobg .art{display:none}
      .tx{position:absolute;left:18px;right:18px;top:22px;pointer-events:none;text-shadow:var(--tsh,0 1px 6px rgba(0,0,0,.25))}
      .t{font:500 20px/1.25 var(--paper-font-body1_-_font-family,system-ui,sans-serif);white-space:nowrap;overflow:hidden;max-width:calc(50% + 18px)}.t span{display:inline-block}@media (prefers-reduced-motion:reduce){.t{text-overflow:ellipsis}.t span{display:inline}}   /* title: at most half the card (.tx starts 18px in on both sides); longer scrolls */
      .th{display:flex;align-items:center;gap:8px}.th .t{min-width:0}.c .fs{display:none;flex:none;position:relative;width:26px;height:25px;pointer-events:auto}.c .fs.on{display:flex}.c .fs::after{content:'';position:absolute;inset:-8px}.c .fs svg{width:26px;height:26px;flex:none}.c.mini .fs{width:22px;height:20px}.c.mini .fs svg{width:22px;height:22px}
      .s{font:400 16px/1.3 var(--paper-font-body1_-_font-family,system-ui,sans-serif);opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:78%}
      .ctl{position:absolute;left:6px;bottom:12px;display:flex;align-items:center}
      button{all:unset;box-sizing:border-box;width:46px;height:46px;display:flex;align-items:center;justify-content:center;border-radius:50%;cursor:pointer;color:inherit;-webkit-tap-highlight-color:transparent}
      button:active{background:rgba(127,127,127,.25)}button:focus-visible,.c:focus-visible{outline:2px solid currentColor;outline-offset:-3px}.c:focus:not(:focus-visible){outline:none}button.xb{position:relative}button.xb::after{content:'';position:absolute;inset:-5px}@media (prefers-reduced-motion:reduce){.wm.eq i{animation:none;transform:scaleY(.6)}.wait button.pp::after{animation:none}.range b,.range i{transition:none}}
      button svg{width:30px;height:30px;fill:currentColor}
      button.pp{width:54px;height:54px}button.pp svg{width:42px;height:42px}
      .sr{display:flex;align-items:center;min-width:0;max-width:78%}.sr .s{min-width:0;max-width:none}.cv{display:none;flex:none;width:22px;height:22px;margin-left:1px;fill:currentColor;opacity:.75}.q.n .cv{display:block}.q.n .sr{pointer-events:auto;cursor:pointer;width:fit-content}
      .range{position:absolute;left:12px;right:12px;bottom:0;height:22px;touch-action:pan-y}
      .range b{position:absolute;left:0;right:0;bottom:4px;height:5px;border-radius:3px;background:currentColor;opacity:.25}
      .range i{position:absolute;left:0;right:0;bottom:4px;height:5px;border-radius:3px;background:currentColor;transform-origin:0 50%;transform:scaleX(0)}.range.ro{pointer-events:none}
      .range b,.range i{transition:height .15s,bottom .15s}.range.grab b,.range.grab i{height:9px;bottom:2px}
      .wm.eq{background-image:none !important}.wm i{display:none;position:absolute;bottom:55px;width:25px;height:100px;background:#fff;border-radius:2px;transform-origin:50% 100%;transform:scaleY(.4)}.wm.eq i{display:block}.wm i:nth-child(1){left:25px}.wm i:nth-child(2){left:62.5px;transform:scaleY(.65)}.wm i:nth-child(3){left:100px;transform:scaleY(.5)}.wm{position:absolute;right:44px;top:-6px;width:150px;height:150px;opacity:.10;background:center/contain no-repeat;pointer-events:none;display:none}.wm.on{display:block}.tvin .wm{opacity:.2;right:20px}.c.tvin .wm.bar{left:14px;right:14px;width:auto;top:50px;height:32px;opacity:1;filter:none}.c .wm.ia{opacity:1;filter:none !important;background-position:center}.c .wm.ia.bar{left:14px;right:14px;width:auto;top:50px;height:32px}.ia-bar .sr{display:none !important}.c .wm.ia.amp{left:auto;right:16px;top:44px;width:96px;height:40px}.wm.ia:not(.bar)::after{content:'';position:absolute;left:22%;right:22%;bottom:var(--shb,0);height:6px;transform:translateY(50%);border-radius:50%;background:rgba(0,0,0,.35);filter:var(--yadash-lite-blur,blur(3px));z-index:-1}.ia-amp .t,.ia-amp .sr{max-width:calc(100% - 140px)}.c.lt.tvin .wm.bar{opacity:.9;filter:none}
      .lg{position:absolute;right:18px;top:14px;background:right top/contain no-repeat;pointer-events:none;display:none;color:#fff;font:800 34px/1 system-ui,sans-serif;letter-spacing:-.5px;text-shadow:0 1px 8px rgba(0,0,0,.35)}.app .lg{display:block}.app .art{display:none}.app .t,.app .sr{max-width:calc(100% - var(--lw,120px) - 24px)}
      button.xb{display:none;width:34px;height:34px;opacity:.55}button.xb.on{display:inline-flex}button.xb.act{opacity:1}button.xb svg{width:22px;height:22px}.h-shuf [data-a=shuf],.h-rep [data-a=rep],.h-se [data-a=se],.h-xf [data-a=xf],.idle .xb,.mini .xb{display:none !important}
      .h-prev [data-a=prev],.h-play [data-a=pp],.h-next [data-a=next],.h-ctl .ctl,.h-title .t,.h-title .fs,.h-artist .s{display:none !important}.h-seek .range{display:none !important}.nop [data-a=prev],.non [data-a=next]{display:none !important}.idle.noctl .ctl,.idle .range{display:none !important}.tvin .range{display:none !important}
      .busy .tx{opacity:.45;transition:opacity .1s}@keyframes sp{to{transform:rotate(360deg)}}.wait button.pp{position:relative}.wait button.pp::after{content:'';position:absolute;inset:2px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;opacity:.6;animation:sp .8s linear infinite;pointer-events:none}.nobg .range{display:none}.hide{display:none !important}
      .src{position:absolute;left:18px;top:8px;z-index:3;display:none;align-items:center;gap:4px;height:16px;padding:0 7px 0 5px;border-radius:8px;box-sizing:border-box;white-space:nowrap;pointer-events:none;
        font:600 10px/1 var(--paper-font-body1_-_font-family,system-ui,sans-serif);letter-spacing:.3px;background:rgba(0,0,0,.24);-webkit-backdrop-filter:var(--yadash-lite-blur,blur(6px));backdrop-filter:var(--yadash-lite-blur,blur(6px))}
      .src span{min-width:0;overflow:hidden;text-overflow:ellipsis}.src{max-width:calc(100% - 136px)}
      .src.sw{pointer-events:auto;cursor:pointer}.src.on,.src.lab{display:inline-flex}.src.lab svg{display:none}.src.lab{padding-left:7px}.c.srcon:not(.tvin) .tx{top:28px}   /* chip on top: the song moves down a little for air between them */.src svg{width:11px;height:11px;fill:currentColor;flex:none}.lt .src{background:rgba(255,255,255,.5)}
      .ctl .src{position:static;margin-left:6px;height:18px;font-size:10.5px}.mini .src{display:none !important}   /* source_pos controls: right after the buttons (whatever is hidden) */
      .c.mini{height:72px}.mini .tx{top:13px;right:156px}.mini .t{font-size:16px;max-width:100%}.mini .s{font-size:13px}.mini .sr{max-width:100%}.mini .wm{display:none}.mini .lg{display:none}
      .mini .ctl{left:auto;right:4px;bottom:auto;top:50%;transform:translateY(-50%)}.mini button{width:40px;height:40px}.mini button svg{width:26px;height:26px}.mini button.pp{width:46px;height:46px}.mini button.pp svg{width:34px;height:34px}
      .mini.tvin .tx{right:64px}.mini.h-ctl .tx{right:18px}.mini .range{left:8px;right:8px;height:12px}.mini .range b,.mini .range i{bottom:3px;height:3px}   /* compact row while the search is open */
    </style><div class="c"><div class="art"></div><div class="wm"><i></i><i></i><i></i></div><div class="lg"></div><div class="src"><svg viewBox="0 0 24 24"><path/></svg><span></span></div><div class="tx"><div class="th"><div class="t"><span></span></div><button class="fs"><svg viewBox="0 0 24 24"><path/></svg></button></div><div class="sr"><div class="s"></div><svg class="cv" viewBox="0 0 24 24"><path d="M7 10l5 5 5-5z"/></svg></div></div>
      <div class="ctl">${btn("prev", ICON.prev)}${btn("pp", ICON.play, "pp")}${btn("next", ICON.next)}${btn("shuf", ICON.shuf, "xb")}${btn("rep", ICON.rep, "xb")}${btn("se", ICON.voice, "xb")}${btn("xf", ICON.xf, "xb")}</div>
      <div class="range" data-no-hold><b></b><i></i></div></div>`;
    const c = this._root = r.querySelector(".c");
    c.setAttribute("role", "button"); c.tabIndex = 0;   // the card itself is the tap target: keyboard reachable
    c.addEventListener("keydown", e => { if (e.target !== c) return; if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this._act("tap_action"); } else if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); this._act("hold_action"); } });   // the menu key / Shift+F10 = hold
    this._wm = r.querySelector(".wm"); this._lg = r.querySelector(".lg"); this._t = r.querySelector(".t span"); this._s = r.querySelector(".s"); this._art = r.querySelector(".art"); this._pp = r.querySelector(".pp path"); this._ppb = r.querySelector("button.pp");
    this._scrollTitle(); this._fs = r.querySelector(".fs"); this._favUri = null; this._fs.onclick = e => { e.stopPropagation(); this._favToggle(); }; this._fs.onpointerdown = e => e.stopPropagation();
    this._fill = r.querySelector(".range i"); this._rg = r.querySelector(".range"); this._src = r.querySelector(".src");
    for (const t of ["pointerdown", "pointerup"]) this._src.addEventListener(t, ev => { if (this._src.classList.contains("sw")) ev.stopPropagation(); });   // the badge is a button while it can move the music: no card tap behind it
    this._src.addEventListener("click", ev => {   // tap the badge: a question first, then Music Assistant <-> the Sonos itself
      if (!this._src.classList.contains("sw")) return; ev.stopPropagation();
      try { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); } catch (x) {}
      if (this._moving) return;   // a question or a move is already under way
      const sp = this._src.querySelector("span"), t00 = sp.textContent;
      const was = this._nat, go = async () => {
        const b = this._src.querySelector("span"), t0 = t00; b.textContent = "Moving…"; this._moving = true;
        const kp = await this._keepState(); let n = 0, err = false; try { n = was ? await this._toMA() : await this._toNative(); } catch (x) { n = 0; err = true; console.warn("YADASH move failed:", (x && (x.message || x.code)) || x); }
        if (n) this._keepSet(kp);
        b.textContent = t0; this._moving = false; if (!n) { this._s.textContent = err ? "Move failed" : was ? "Not possible: no Apple Music song" : "Move unavailable"; this._s.classList.remove("hide"); clearTimeout(this._ppT); this._ppT = setTimeout(() => { this._k = null; if (this._hass) this.hass = this._hass; }, 3000); }
      };
      const ask = (extra) => askMove(was ? { title: "Play via Music Assistant?", text: "Move the music from the Sonos itself to Music Assistant (same song, same spot, rest of the queue).", yes: "Move", no: "Cancel", ok: go }
                  : { title: "Play on Sonos?", text: "Move the music from Music Assistant to the Sonos itself (same song, same spot, rest of the queue): faster skipping and scrubbing." + (extra || ""), yes: "Move", no: "Cancel", ok: go });
      if (was) { ask(); return; }
      const ask2 = x => { sp.textContent = t00; this._moving = false; ask(x); }; this._moving = true; sp.textContent = "…";   // the question needs the queue first: show that something happens
      Promise.race([this._skipNote(), new Promise((_, no) => setTimeout(no, 5000))]).then(ask2, () => ask2());   // at most 5 s for the queue check
    });
    this._src.addEventListener("keydown", ev => { if ((ev.key === "Enter" || ev.key === " ") && this._src.classList.contains("sw")) { ev.preventDefault(); ev.stopPropagation(); this._src.click(); } });   // keyboard: the badge is a button while it can move the music
    r.querySelectorAll("button:not(.fs)").forEach(b => { b.onclick = e => { e.stopPropagation(); this._btn(b.dataset.a); }; b.onpointerdown = e => e.stopPropagation(); });
    this._xbTop();
    r.querySelectorAll(".sr").forEach(x => { x.onkeydown = e => { if ((e.key === "Enter" || e.key === " ") && c.classList.contains("q") && c.classList.contains("n")) { e.preventDefault(); e.stopPropagation(); this._btn("queue"); } }; x.onpointerdown = e => e.stopPropagation(); x.onclick = e => { if (!c.classList.contains("q") || !c.classList.contains("n")) return; e.stopPropagation(); this._btn("queue"); }; });   // artist line (with the chevron) opens Up next
    // tap / hold on the card itself (not on buttons or the progress bar)
    c.addEventListener("contextmenu", e => e.preventDefault());
    c.addEventListener("pointerdown", e => {
      if (e.target.closest("button,.range")) return;
      const p = this._p = { x: e.clientX, y: e.clientY, t: Date.now(), hold: false };
      clearTimeout(this._lt); this._lt = setTimeout(() => { if (this._p === p) { p.hold = true; this._act("hold_action"); } }, 500);
    });
    c.addEventListener("pointermove", e => { const p = this._p; if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) { clearTimeout(this._lt); this._p = null; } });
    c.addEventListener("pointerup", e => { const p = this._p; clearTimeout(this._lt); this._p = null; if (p && !p.hold && Date.now() - p.t < 500) { this._act("tap_action"); if (e.pointerType === "touch") this._eatClick(); } });
    c.addEventListener("pointercancel", () => { clearTimeout(this._lt); this._p = null; });
    // seek: tap or drag on the bar
    const seek = (e, commit) => {
      const a = this._ctlAttrs(), dur = +a.media_duration || 0; if (!dur || this._rg.classList.contains("ro")) return;
      const b = this._rg.getBoundingClientRect(), f = Math.min(1, Math.max(0, (e.clientX - b.left - 0) / b.width));
      this._fill.style.transform = "scaleX(" + f + ")"; this._seeking = true;
      this._sf = f; if (commit) { this._seeking = false; this._hold = { f, t: Date.now(), u: this._ctlAttrs().media_position_updated_at, item: this._seekItem() }; this._call("media_player", "media_seek", { entity_id: this._sk(), seek_position: Math.round(f * dur) }); }
    };
    // touch: press and hold the bar still for seek_hold ms (default 350) to grab it (buzz + thicker bar), then slide to scrub, release = seek.
    // Moving before that = a scroll / pop-up swipe, never a seek; a plain tap does nothing (tap_to_seek: true = a tap seeks). Mouse: press = seek, as before.
    const rg = this._rg, SLOP = 8;
    rg.setAttribute("role", "slider"); rg.setAttribute("aria-label", "Song position"); rg.setAttribute("aria-valuemin", "0");
    rg.addEventListener("keydown", e => {   // keyboard: arrows move 10 s
      const d = { ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10 }[e.key]; if (!d) return;
      const a = this._ctlAttrs(), dur = +a.media_duration || 0; if (!dur || rg.classList.contains("ro")) return; e.preventDefault(); e.stopPropagation();
      const s = this._hass.states[this._config.entity]; let pos = +a.media_position || 0; if (s && s.state === "playing" && a.media_position_updated_at) pos += (Date.now() - Date.parse(a.media_position_updated_at)) / 1000;
      if (this._hold && this._hold.item === this._seekItem() && Date.now() - this._hold.t < 5000) pos = this._hold.f * dur;   // a step right after a step: from the new spot
      const t = Math.min(dur, Math.max(0, pos + d)); this._fill.style.transform = "scaleX(" + t / dur + ")"; this._hold = { f: t / dur, t: Date.now(), u: a.media_position_updated_at, item: this._seekItem() };
      this._call("media_player", "media_seek", { entity_id: this._sk(), seek_position: Math.round(t) });
    });
    const grab = e => { this._g = null; try { rg.setPointerCapture(e.pointerId); } catch (x) {} this._drag = true; rg.classList.add("grab"); seek(e, false); };
    const drop = () => { clearTimeout(this._gt); this._g = null; rg.classList.remove("grab"); };
    rg.addEventListener("touchstart", e => e.stopPropagation(), { passive: true });   // the pop-up swipe handlers further up must not take a drag on the bar
    rg.addEventListener("touchmove", e => { e.stopPropagation(); if (this._drag && e.cancelable) e.preventDefault(); }, { passive: false });   // grabbed: the page stays still
    rg.addEventListener("pointerdown", e => {
      e.stopPropagation(); drop();
      if (e.pointerType !== "touch") { rg.setPointerCapture(e.pointerId); this._drag = true; seek(e, false); return; }
      const g = this._g = { id: e.pointerId, x: e.clientX, y: e.clientY, e };
      this._gt = setTimeout(() => { if (this._g !== g) return; try { window.dispatchEvent(new CustomEvent("haptic", { detail: "medium" })); } catch (x) {} grab(g.e); }, this._config.seek_hold ?? 350);
    });
    rg.addEventListener("pointermove", e => {
      if (this._drag) return seek(e, false);
      const g = this._g; if (!g || e.pointerId !== g.id) return;
      const ax = Math.abs(e.clientX - g.x), ay = Math.abs(e.clientY - g.y);
      if (Math.hypot(ax, ay) <= SLOP) return;
      drop();   // moved before the hold: a scroll, never a seek
      const hint = this._config.seek_hint === undefined ? "Press and hold to scrub" : this._config.seek_hint;
      if (hint && ax > 1.5 * ay && Date.now() - (this._hintT || 0) > 4000) {   // went sideways = tried to scrub: tell how (in the free space between title and buttons), at most every 4 s
        this._hintT = Date.now();
        // drawn in a fixed layer on the page, just above the bar: chips / other cards layered over the player can't cover it
        let h = document.getElementById("amc-seek-hint");
        if (!h) { h = document.createElement("div"); h.id = "amc-seek-hint"; h.setAttribute("aria-live", "polite"); document.body.appendChild(h); }
        const b = rg.getBoundingClientRect(), cr = this._root.getBoundingClientRect(), R = q => { const n = this._root.querySelector(q); return n && n.offsetParent ? n.getBoundingClientRect() : null; };
        const tx = R(".tx"), ctl = R(".ctl"), y0 = tx ? tx.bottom : cr.top, y1 = Math.min(ctl ? ctl.top : b.top, b.top);
        const free = y1 - y0 >= 34, mid = (y0 + y1) / 2;   // centred in the free space between the title and the buttons, else just above the bar
        h.textContent = hint;
        h.style.cssText = "position:fixed;z-index:2147483000;pointer-events:none;left:" + (cr.left + cr.width / 2) + "px;" + (free ? "top:" + mid + "px;margin-top:-15px;" : "bottom:" + (innerHeight - b.top + 4) + "px;") + "max-width:" + Math.max(160, cr.width - 24) + "px;" +
          "transform:translate(-50%,6px);opacity:0;transition:opacity .2s,transform .2s;padding:6px 12px;border-radius:14px;background:rgba(0,0,0,.8);-webkit-backdrop-filter:var(--yadash-lite-blur,blur(8px));backdrop-filter:var(--yadash-lite-blur,blur(8px));" +
          "color:#fff;font:13px/1.3 var(--ha-font-family-body, var(--paper-font-body1_-_font-family, sans-serif));text-align:center;white-space:nowrap";
        requestAnimationFrame(() => { h.style.opacity = "1"; h.style.transform = "translate(-50%,0)"; });
        clearTimeout(window.__amcHintTo); window.__amcHintTo = setTimeout(() => { h.style.opacity = "0"; h.style.transform = "translate(-50%,6px)"; }, 2500);
      }
    });
    rg.addEventListener("pointerup", e => {
      const g = this._g; drop();
      if (this._drag) { this._drag = false; seek(e, true); return; }
      if (g && e.pointerId === g.id && this._config.tap_to_seek === true) seek(e, true);
    });
    rg.addEventListener("pointercancel", () => { drop(); this._drag = false; this._seeking = false; this._prog(); });   // cancelled (a system gesture, a scroll): no seek, the bar goes back to the real spot
  }
  _xbTop() {   // option xb_top (a narrow card on a phone): shuffle + crossfade at the top; set up again when the option changes
    const card0 = this._root, ctl0 = card0.querySelector(".ctl"), old = card0.querySelector(".xtop");
    if (this._xbRo) this._xbRo.disconnect(); this._xbRo = null; if (this._xbPE) card0.removeEventListener("pointerenter", this._xbPE); this._xbPE = null; this._xbPlace = null;
    if (old) { const [shuf, rep, xf] = ["shuf", "rep", "xf"].map(a => card0.querySelector(`[data-a=${a}]`)); [shuf, xf].forEach(b => b.removeAttribute("style")); ctl0.insertBefore(shuf, rep); ctl0.insertBefore(xf, rep.nextSibling.nextSibling); old.remove(); this._src.style.maxWidth = ""; this._src.style.overflow = ""; }
    this._xbOn = this._config.xb_top || null;
    if (this._config.xb_top) {   // a narrow card (phone): shuffle + crossfade at the top, left of the volume chip (the button row is shared with the player chips); wider: in their row
      const right = Number(this._config.xb_top), card = this._root, top = document.createElement("div");
      top.className = "xtop"; top.style.cssText = "position:absolute;top:6px;display:flex;gap:6px;z-index:2;right:" + right + "px";
      const ctl = card.querySelector(".ctl"), src = this._src, [shuf, rep, xf] = ["shuf", "rep", "xf"].map(a => card.querySelector(`[data-a=${a}]`));
      card.appendChild(top);
      this._xbRo = new ResizeObserver(() => {
        const w = card.clientWidth; if (!w) return;
        const narrow = w < 450; if (narrow === (shuf.parentNode === top)) return;
        if (!narrow) [shuf, xf].forEach(b => b.removeAttribute("style")); else setTimeout(() => this._xbPlace?.(), 0);
        [shuf, xf].forEach(b => { b.style.width = b.style.height = narrow ? "var(--chip-height, 36px)" : ""; b.style.background = narrow ? "rgba(var(--rgb-card-background-color, 28, 28, 28), .72)" : ""; });   // readable on any cover, like the volume chip beside them
        if (narrow) top.append(shuf, xf); else { ctl.insertBefore(shuf, rep); ctl.insertBefore(xf, rep.nextSibling.nextSibling); }
        src.style.maxWidth = narrow ? `calc(100% - ${right + 100}px)` : ""; src.style.overflow = narrow ? "hidden" : "";
      });
      this._xbRo.observe(card);
      // the same gap to the volume chip as between the buttons: its width changes with the number, so it is measured
      const find = n => { if (!n) return null; if (n.localName === "yadash-template-chip" || n.localName === "mushroom-template-chip") return n; for (const k of [...(n.shadowRoot?.children || []), ...n.children]) { const f = find(k); if (f) return f; } return null; };
      const place = () => {
        let n = this; while (n && n.localName !== "hui-vertical-stack-card") n = n.parentNode || n.host;
        const chip = find(n), c = card.getBoundingClientRect(), v = chip?.getBoundingClientRect();
        if (v && v.width && c.width && Math.abs(v.top - c.top) < 30) {
          top.style.right = Math.round(c.right - v.left + 6) + "px";
          if (shuf.parentNode === top) { top.style.top = Math.round(v.top - c.top) + "px"; const inner = n => { if (n !== chip && n.nodeType === 1) { const k = getComputedStyle(n); if (k.backgroundColor !== "rgba(0, 0, 0, 0)") return k; } for (const x of [...(n.shadowRoot?.children || []), ...n.children]) { const f = inner(x); if (f) return f; } return null; };
            const k = inner(chip);
            [shuf, xf].forEach(b => {
              b.style.width = b.style.height = Math.round(v.height) + "px";
              if (k) ["background", "border", "borderRadius", "boxShadow", "backdropFilter", "webkitBackdropFilter", "color"].forEach(p => { b.style[p] = k[p] || ""; });
            }); }   // as high as the chip and with its look (theme, light / dark)
        }
      };
      this._xbPlace = place; [300, 1500, 4000].forEach(t => setTimeout(place, t));
      this._xbPE = place; card.addEventListener("pointerenter", place);
    }
  }
  _source(h, c, s, ca, show) {   // source badge (show_source): Sonos itself (native) / Music Assistant (+ AirPlay sync) / none
    const sa = (s && s.attributes) || {}, ma = !this._nat && s && ["playing", "paused", "buffering"].includes(s.state) && ("active_queue" in sa || !!sa.mass_player_type || sa.app_id === "music_assistant");
    const lineIn = /^x-rincon-stream:/.test(ca.media_content_id || "") || /line-?in/i.test(ca.source || "");
    const kind = c.show_source === false || !show ? "" : this._nat ? (lineIn ? "" : maStream(ca) ? "ma" : "sonos") : ma ? (/^x-sonos-vli:/.test(ca.media_content_id || "") ? "air" : "ma") : "";
    const pos = c.source_pos === "controls" ? "controls" : "top", sw = kind === "sonos" ? !!this._maE(true) : kind === "ma" ? !!this._natOk() : false, key = kind + "|" + pos + "|" + sw;   // sw: a tap on the badge moves the music to the other source
    if (this._srk === key) return; this._srk = key; this._src.classList.toggle("sw", sw); this._src.tabIndex = sw ? 0 : -1; if (sw) this._src.setAttribute("role", "button"); else this._src.removeAttribute("role");
    const el = this._src, ctl = this._root.querySelector(".ctl");
    if (pos === "controls" ? el.parentNode !== ctl : el.parentNode !== this._root) (pos === "controls" ? ctl : this._root).appendChild(el);
    el.classList.toggle("on", !!kind); if (!kind) return;
    el.querySelector("path").setAttribute("d", kind === "sonos" ? SRC_ICON.sonos : SRC_ICON.ma);
    const txt = kind === "sonos" ? "Sonos" : kind === "air" ? "Music Assistant \u00b7 AirPlay" : "Music Assistant";
    el._base = txt; el.querySelector("span").textContent = txt; el.title = kind === "sonos" ? "Playing on the Sonos itself" : "Playing via Music Assistant"; el.setAttribute("aria-label", el.title);
  }
  // a room / station label next to the card (custom:sonos-station in the same stack, its own hui-card) goes INTO the badge: "Sonos · Living room";
  // the label itself is hidden meanwhile and comes back as soon as there is no badge (idle, TV, show_source off, position controls)
  _stations() { let p = this.parentElement; if (p && p.localName === "hui-card") p = p.parentElement; return p ? [...p.querySelectorAll("sonos-station")] : []; }
  _srcRow(late) {   // no source to show (TV, line-in ...) but a room / station label: the same chip with only that text (no icon); show_source false / position controls = the plain label
    const el = this._src, c = this._config, top = el.parentNode === this._root, src = el.classList.contains("on") && top, sts = this._stations();
    sts.forEach(x => x.follow && x.follow(this._nat || null));   // the label reads the player the card shows: the native Sonos while it plays something MA did not start (else the MA twin's last radio station)
    const lab = sts.map(x => x.style.display !== "none" ? (x.textContent || "").trim() : "").find(Boolean) || "";
    const only = !src && !!lab && top && c.show_source !== false && !this._root.classList.contains("idle"), on = src || only;
    el.classList.toggle("lab", only); sts.forEach(x => { const v = on ? "hidden" : ""; if (x.style.visibility !== v) x.style.visibility = v; }); this._root.classList.toggle("srcon", on);
    if (sts.length) {   // the station label is a card of its own: it fills in later and resets its own style when it is rebuilt, so watch it (else its text lands on top of the badge)
      this._stw = this._stw || new WeakSet(); this._sto = this._sto || new MutationObserver(() => { if (this._srq) return; this._srq = requestAnimationFrame(() => { this._srq = 0; this._srcRow(true); }); });
      sts.forEach(x => { if (!this._stw.has(x)) { this._stw.add(x); this._sto.observe(x, { attributes: true, attributeFilter: ["style"], childList: true, characterData: true, subtree: true }); } });
    }
    const sp = el.querySelector("span"), txt = only ? lab : (el._base || "") + (lab ? " \u00b7 " + lab : "");
    if (!this._moving && sp.textContent !== txt) sp.textContent = txt;
    if (!late && !this._srT) this._srT = setTimeout(() => { this._srT = null; this._srcRow(true); }, 600);   // the label's text can arrive / change a moment later (station list)
  }
  _tgt(feat, fb) {   // control_entity: who gets play / pause / previous / next. auto (default): the skip entity, else the Sonos / speaker twin of the Music Assistant player; ma: the Music Assistant player; or an entity id. Falls back to fb when the target is unknown / unavailable / lacks the feature (bit of supported_features)
    const c = this._config, h = this._hass, m = c.control_entity || "auto", ma = this._maE();
    if (this._nat) return this._nat;   // the Sonos plays natively (not an MA stream): it gets every command, whatever control_entity says
    if (m === "ma") return ma || fb;
    const t = m !== "auto" ? m : (c.skip || (ma && this._twinOf(ma))), s = t && h.states[t];
    return !s || s.state === "unavailable" || (feat && !((s.attributes || {}).supported_features & feat)) ? fb : t;
  }
  _deps(h) {   // the state objects this card reads (its players, their group members and twins, the TV, the switches) + the registries: all the same object = nothing to do
    const b = this._base || this._config || {}, S = h.states, out = [h.entities, h.devices, h.themes, h.services], seen = new Set();
    const add = e => { if (!e || typeof e !== "string" || seen.has(e)) return; seen.add(e); out.push(S[e]); };
    [b.entity, b.alt, b.skip, b.ps, b.ctl, b.native, b.ma_entity, b.entity && "media_player.ma_" + String(b.entity).split(".")[1], b.stale, b.tv, ...Object.values(b.tv_inputs || {}), this._nat, this._sec && this._sec.id].forEach(add);
    if (b.entity && S[b.entity]) add(sonosTwin(h, b.entity));
    for (const e of [...seen]) { const s = S[e]; ((s && s.attributes && s.attributes.group_members) || []).forEach(m => { add(m); if (S[m] && "active_queue" in (S[m].attributes || {})) add(sonosTwin(h, m)); }); }   // group members (leader of a Sonos group, speakers that leave an MA group)
    return out;
  }
  _ctl() { return this._config.ctl || this._config.entity; }
  _ps() { return this._config.ps || this._ctl(); }
  _sk() { if (this._nat) return this._nat; return this._maE() || this._config.skip || this._ctl(); }   // seeks go to the Music Assistant player: the Sonos twin ignores media_seek while MA streams to it
  _positionPlayer() {   // use the seek target only when it plays the same track
    const st = this._hass?.states, k = st?.[this._sk()], s = st?.[this._config.entity];
    return +k?.attributes?.media_duration && k.attributes.media_title === s?.attributes?.media_title ? k : s;
  }
  _ctlAttrs() { return this._positionPlayer()?.attributes || {}; }
  // Sonos speech-enhancement switch of the speaker (same device, platform sonos); found once per player from the entity registry, no config needed
  _seE(h) {
    const c = this._base, list = [this._config.entity, c.skip, c.ps, c.ctl, c.entity].filter(Boolean), reg = h.entities || {};
    const son = list.find(e => (reg[e] && reg[e].platform === "sonos") || (h.states[e] && "queue_size" in (h.states[e].attributes || {}) && !("active_queue" in h.states[e].attributes)));
    if (!son) return null;
    if (this._sec && this._sec.k === son && (this._sec.id || this._sec.n > 3)) return this._sec.id;
    const dev = reg[son] && reg[son].device_id, n = this._sec && this._sec.k === son ? this._sec.n + 1 : 1;
    const id = dev ? (Object.values(reg).find(r => r.device_id === dev && /^switch\./.test(r.entity_id) && (r.translation_key === "speech_enhance" || /speech_enhance/.test(r.entity_id))) || {}).entity_id || null : null;
    this._sec = { k: son, id, n }; return id;
  }
  _xTarget() { return this._nat || this._maE() || this._ps(); }   // shuffle / repeat: the Sonos itself when it plays natively, the Music Assistant player while MA is the source
  // shuffle / repeat (only when the player supports it) + speech enhancement (only while a Sonos plays its TV input); cheap: nothing is touched unless the state changed
  _extras(h, tvin) {
    const e = this._xTarget(), xs = h.states[e] || {}, a = xs.attributes || {}, f = +a.supported_features || 0;
    const mus = (xs.state === "playing" || xs.state === "paused") && /^(music|playlist|album|track|artist|radio|)$/i.test(String(a.media_content_type || ""));   // the support flag is not enough (an Apple TV says it can shuffle Netflix): only while music plays or is paused
    const se = tvin ? this._seE(h) : null, sst = se && h.states[se] ? h.states[se].state : "", sh = !!(f & 32768) && !tvin && mus, rp = !!(f & 262144) && !tvin && mus && this._config.repeat === true;
    const xq = !this._nat && !tvin ? (((h.states[this._maE() || ""] || {}).attributes || {}).active_queue || "") : "";   // crossfade: a Music Assistant queue setting, so only while MA is the source
    if (xq && (!this._xf || this._xf.q !== xq)) { this._xf = { q: xq, v: null }; this._xfGet(xq); }
    const key = [e, sh, rp, a.shuffle, a.repeat, se, sst, xq, this._xf && this._xf.v].join("|"); if (key === this._xk) return; this._xk = key;
    const q = n => this._root.querySelector(`[data-a=${n}]`), on = (b, v, act, p) => { b.classList.toggle("on", !!v); b.classList.toggle("act", !!act); if (p) b.querySelector("path").setAttribute("d", p); };
    on(q("shuf"), sh, a.shuffle === true); on(q("rep"), rp, a.repeat && a.repeat !== "off", a.repeat === "one" ? ICON.rep1 : ICON.rep); on(q("se"), se && sst && sst !== "unavailable", sst === "on"); on(q("xf"), !!xq && this._xf && this._xf.v !== null, this._xf && this._xf.v === true);
    q("shuf").title = "Shuffle"; q("rep").title = "Repeat"; q("se").title = "Speech enhancement"; q("xf").title = "Crossfade";
  }
  _xfGet(q) {   // the crossfade setting of a Music Assistant queue (not an entity attribute: asked through the MA API)
    window.maApi(this._hass, "player_queues/get", { queue_id: q }).then(r => { if (this._xf && this._xf.q === q) { this._xf.v = !!(r && r.crossfade_enabled); this._xk = null; if (this._hass) this._extras(this._hass, false); } }).catch(() => {});
  }
  _xAct(a) {
    const h = this._hass, e = this._xTarget(), at = ((h.states[e] || {}).attributes) || {};
    if (a === "xf") { const x = this._xf; if (!x || x.v === null) return; const v = !x.v; x.v = v; this._flash("Crossfade " + (v ? "on" : "off")); this._xk = null; this._extras(h, false); window.maApi(h, "player_queues/crossfade", { queue_id: x.q, crossfade_enabled: v }).catch(() => { x.v = !v; this._xk = null; this._extras(h, false); }); return; }
    if (a === "shuf") { qBump(this._qid); this._flash("Shuffle " + (at.shuffle ? "off" : "on")); this._call("media_player", "shuffle_set", { entity_id: e, shuffle: !at.shuffle }); }
    else if (a === "rep") { const r = { off: "all", all: "one", one: "off" }[at.repeat] || "all"; this._flash("Repeat " + (r === "all" ? "all" : r === "one" ? "one" : "off")); this._call("media_player", "repeat_set", { entity_id: e, repeat: r }); }
    else { const se = this._seE(h); if (se) { this._flash("Speech " + ((h.states[se] || {}).state === "on" ? "off" : "on")); this._call("switch", "toggle", { entity_id: se }); } }
  }
  _flash(text) {
    this._xbPlace?.();   // what the press did, for two seconds, where the source badge is (the badge hides meanwhile)
    let f = this._root.querySelector(".flash");
    if (!f) { f = document.createElement("div"); f.className = "flash"; f.setAttribute("role", "status"); f.style.cssText = "position:absolute;left:18px;top:8px;z-index:4;height:16px;padding:0 7px;border-radius:8px;white-space:nowrap;pointer-events:none;font:600 10px/16px system-ui,sans-serif;letter-spacing:.3px;background:rgba(0,0,0,.6);color:#fff"; this._root.appendChild(f); }
    f.textContent = text; f.style.display = "block"; this._src.style.visibility = "hidden";
    clearTimeout(this._flT); this._flT = setTimeout(() => { f.style.display = "none"; this._src.style.visibility = ""; }, 2000);
  }
  _call(domain, service, data, undo) {   // a service call that cannot fail silently: the card says so and an optimistic change is taken back
    const bad = () => { this._root.classList.remove("busy", "wait"); if (undo) undo(); this._s.textContent = "Command failed"; this._s.classList.remove("hide"); clearTimeout(this._ppT); this._ppT = setTimeout(() => { this._k = null; if (this._hass) this.hass = this._hass; }, 3000); };
    try { const r = this._hass.callService(domain, service, data); if (r && r.catch) r.catch(bad); } catch (e) { bad(); }
  }
  _btn(a) {
    const h = this._hass, e = this._ctl(), cl = this._root.classList;
    try { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); } catch (x) {}
    if (a === "queue") { if (this._qid) openQueue(h, this._qid, this._natOk() ? () => this._toNative() : null); return; }
    if (a === "shuf" || a === "rep" || a === "se" || a === "xf") { this._xAct(a); return; }
    if (a === "pp") { const d0 = this._pp.getAttribute("d"); this._call("media_player", "media_play_pause", { entity_id: this._tgt(1, this._config.skip || this._ps()) }, () => this._pp.setAttribute("d", d0)); this._pp.setAttribute("d", d0 === ICON.pause ? ICON.play : ICON.pause); this._ppb.setAttribute("aria-label", d0 === ICON.pause ? "Play" : "Pause"); clearTimeout(this._ppT); this._ppT = setTimeout(() => { this._k = null; if (this._hass) this.hass = this._hass; }, 2500); return; }   // flip the icon at once, the real state follows
    const nx = a === "next" && this._nx && this._pfk === this._pfKey(this._qid, this._pft) && this._nx[(this._skips || 0)];   // a list from before a queue change (shuffle, Up next edit): plain skip, no guess
    cl.add("wait");
    if (a === "next" && !nx && this._nat && this._radioOn()) return;   // native, last song of the Sonos queue: Music Assistant carries on with similar songs
    if (!nx) {   // prev, or no queue data: plain command, dim the title until the track changes
      this._call("media_player", a === "prev" ? "media_previous_track" : "media_next_track", { entity_id: this._tgt(a === "prev" ? 16 : 32, this._config.skip || e) });
      cl.add("busy"); clearTimeout(this._bt); this._bt = setTimeout(() => cl.remove("busy", "wait"), 6000); return;
    }
    const n = this._skips = (this._skips || 0) + 1;   // show that track now; the first tap skips at once, further quick taps become one jump
    this._showOpt(nx);
    if (n === 1 || this._config.skip) this._call("media_player", "media_next_track", { entity_id: this._tgt(32, this._config.skip || e) });   // direct (Sonos) skip entity: every tap is its own instant skip
    else { const qid = this._qid, ix = nx.qid; clearTimeout(this._ft); this._ft = setTimeout(() => qid && ix && window.maApi(h, "player_queues/play_index", { queue_id: qid, index: ix }).catch(() => {}), 350); }   // merged jump (index captured now: the card may have moved on by then)
  }
  _maE(any) { const c = this._base, h = this._hass, b = c.entity; return [b, c.ma_entity, c.skip, c.ps, c.ctl, "media_player.ma_" + b.split(".")[1]].find(e => e && h.states[e] && ("active_queue" in (h.states[e].attributes || {}) || (any && ((h.entities || {})[e] || {}).platform === "music_assistant"))) || null; }   // the Music Assistant player of this card (option ma_entity, else media_player.ma_<name>)
  _twinOf(e) {   // MA player -> its Sonos twin: media_player.<name> for media_player.ma_<name>; any other MA player: the Sonos entity this card was configured with (native / skip / ps / ctl)
    const dv = (h0 => { const r = (h0.entities || {})[e]; return r && r.device_id && (h0.devices || {})[r.device_id]; })(this._hass);
    if (dv && dv.manufacturer && !/sonos/i.test(dv.manufacturer)) return null;   // a HomePod / AirPlay / Chromecast player of Music Assistant: never a Sonos twin
    const h = this._hass, son = id => { const s = id && /^media_player\./.test(id) && h.states[id], r = id && h.entities && h.entities[id]; return !!s && ((r && r.platform === "sonos") || ("queue_size" in (s.attributes || {}) && !("active_queue" in (s.attributes || {})))); };
    const t = /^media_player\.ma_(.+)$/.exec(e || ""), id = t && "media_player." + t[1];
    if (son(id)) return id;
    const tw = sonosTwin(h, e); if (tw) return tw;   // MA and Sonos players with other entity ids (e.g. sonos_woonkamer + sonos_woonkamer_sonos_woonkamer): the Sonos with the same name
    if (e && e === this._maE()) { const b = this._base || this._config; return [b.native, b.skip, b.ps, b.ctl].find(x => typeof x === "string" && x !== e && son(x)) || null; }
    const nm = x => String(x || "").trim().toLowerCase().replace(/^(ma|music assistant|sonos)\s+/, ""), fn = nm(((h.states[e] || {}).attributes || {}).friendly_name);   // another room's MA player: the Sonos with the same name ("MA Woonkamer" = "Sonos Woonkamer"), never part of a name (a HomePod "Kitchen" is not the Sonos "Kitchen Sonos")
    return (fn && memo(h, "nm|" + fn, () => Object.keys(h.states).find(x => son(x) && nm(h.states[x].attributes.friendly_name) === fn) || null)) || null;
  }   // MA player -> its Sonos twin
  _natOk() {   // Music Assistant plays (not radio) on Sonos speakers only: it can move to the Sonos itself
    if (this._nat || this._config.native === false || !this._hass) return false;
    const sv = this._hass.services; if (sv && !(sv.yadash && sv.yadash.sonos_takeover)) return false;   // the integration's service is not there (not restarted yet): no offer
    const h = this._hass, ma = this._maE(), m = ma && h.states[ma], a = (m && m.attributes) || {};
    if (!m || !(m.state === "playing" || m.state === "paused") || (a.mass_player_type && a.mass_player_type !== "player") || /^library:\/\/radio|\/radio\//.test(a.media_content_id || "")) return false;
    return (a.group_members && a.group_members.length ? a.group_members : [ma]).every(x => this._twinOf(x));
  }
  async _skipNote() {   // warn about songs without a compatible Apple Music or Spotify track
    const h = this._hass, q = await this._maQ(); if (!q) return "";
    const g = (await window.maApi(h, "player_queues/get", { queue_id: q })) || {}, ci = Number(g.current_index) || 0;
    const items = (await window.maApi(h, "player_queues/items", { queue_id: q, limit: 100, offset: ci })) || [];
    const domain = p => String(p || "").split("--")[0];
    const valid = (d, id) => d === "apple_music" ? /^\d+$/.test(id) : d === "spotify" && /^[A-Za-z0-9]{22}$/.test(id);
    const compatible = it => {
      const mi = it?.media_item || {}, maps = mi.provider_mappings || [];
      if (mi.media_type && mi.media_type !== "track") return false;
      const stream = domain(it?.streamdetails?.provider), direct = domain(mi.provider || mi.provider_domain);
      const source = ["apple_music", "spotify"].includes(stream || direct) ? stream || direct : "";
      const accepts = (d, x) => (!source || d === source) && x.available !== false && valid(d, String(x.item_id || ""));
      return maps.some(m => accepts(domain(m.provider_domain || m.provider_instance), m))
        || (!maps.some(m => domain(m.provider_domain || m.provider_instance) === direct) && accepts(direct, mi));
    };
    const miss = items.filter(it => !compatible(it)), n = miss.length;
    if (!n || n >= items.length) return "";
    const nm = it => { const mi = it.media_item || {}, ar = (mi.artists || []).map(x => x.name).join(", ") || mi.artist || ""; return "• " + (ar ? ar + " - " : "") + (it.name || mi.name || "?"); };
    return `\n\n${n} of ${items.length} songs have no compatible Apple Music or Spotify track and will stay in Music Assistant.\n` + miss.slice(0, 10).map(nm).join("\n") + (n > 10 ? `\n… and ${n - 10} more` : "");
  }
  async _maQ() { return this._maQOf(this._maE(true)); }   // the Music Assistant queue of this card's player
  async _maQOf(ma) {   // the queue of a Music Assistant player: its attribute, else its own queue (queue id = player id = the entity's registry unique_id), else the queue with the same room name
    const h = this._hass; if (!ma || !h.states[ma]) return null;
    const a = h.states[ma].attributes || {}; if (a.active_queue) return a.active_queue;   // empty while the Sonos plays by itself (Home Assistant 2026.12)
    const all = (await window.maApi(h, "player_queues/all")) || [];
    try { const r = await h.connection.sendMessagePromise({ type: "config/entity_registry/get", entity_id: ma }); const u = r && r.platform === "music_assistant" && r.unique_id; if (u && all.some(x => x.queue_id === u)) return u; } catch (x) { /* registry not readable for this user: by name */ }
    const nm = s => String(s || "").trim().toLowerCase().replace(/^(ma|music assistant|sonos)\s+/, ""), fn = nm(a.friendly_name);   // "MA Woonkamer" (Home Assistant) = "Sonos Woonkamer" (Music Assistant)
    return (all.find(x => nm(x.display_name) === fn) || {}).queue_id || null;
  }
  _maOfSonos(son) {   // Sonos-integration player -> its Music Assistant player: media_player.ma_<name>, else the MA player whose twin it is
    const h = this._hass, t = son && "media_player.ma_" + son.split(".")[1]; if (t && h.states[t]) return t;
    return memo(h, "mos|" + son, () => Object.keys(h.states).find(e => e.startsWith("media_player.") && ((h.entities || {})[e] || {}).platform === "music_assistant" && sonosTwin(h, e) === son) || null);
  }
  async _keepState() {   // "keep the music going" on either side: Music Assistant's Don't stop the music, the Sonos side's switch (null = not available)
    const h = this._hass; let q = null, ma = false, so = null;
    try { q = await this._maQ(); if (q) ma = !!((await window.maApi(h, "player_queues/get", { queue_id: q })) || {}).dont_stop_the_music_enabled; } catch (x) { /* none */ }
    try { const r = await h.connection.sendMessagePromise({ type: "sonos_cards/keep_playing" }); if (r && r.available) so = !!r.enabled; } catch (x) { /* none */ }
    return { q, ma, so };
  }
  async _keepSet(st) {   // after a move: on on either side before = on on both sides now (and off = off)
    const h = this._hass, on = !!(st.ma || st.so);
    try { if (st.q && st.ma !== on) await window.maApi(h, "player_queues/dont_stop_the_music", { queue_id: st.q, dont_stop_the_music_enabled: on }); } catch (x) { /* keep going */ }
    try { if (st.so !== null && st.so !== on) await h.connection.sendMessagePromise({ type: "sonos_cards/keep_playing", enabled: on }); } catch (x) { /* not an administrator */ }
  }
  async _toMA() {   // the other way: the song the Sonos plays by itself (and the rest of its queue) goes into the Music Assistant queue, same spot; resolves to the number of songs moved (0 = not possible)
    const h = this._hass, me = this._maE(true), warn = why => { console.warn("YADASH move to Music Assistant: " + why); return 0; };
    if (!this._nat || !me) return warn(!me ? "no Music Assistant player for this card" : "the Sonos does not play by itself");
    const lead = ((((h.states[this._nat] || {}).attributes || {}).group_members) || [])[0] || this._nat, nat = h.states[lead] ? lead : this._nat;   // in a Sonos group: the group leader has the queue (Music Assistant cannot play on a member's queue)
    const ma = nat === this._nat ? me : (this._maOfSonos(nat) || me), ma_a = h.states[ma].attributes || {};
    const q = await this._maQOf(ma); if (!q) return warn("no queue found for " + ma);
    const at = (h.states[nat] || {}).attributes || {}, r = await sonosQueue(h, nat);
    if (r.station || !Number.isInteger(r.ci) || r.ci < 0) return warn("no current queue track");
    const uris = r.items.slice(r.ci).map(x => x.maUri);
    if (!uris[0]) return warn("the playing song has no supported service ID (queue item " + r.ci + " of " + r.items.length + ")");
    let pos = (+at.media_position || 0) + (at.media_position_updated_at && ["playing"].includes((h.states[nat] || {}).state) ? (Date.now() - new Date(at.media_position_updated_at).getTime()) / 1000 : 0);
    if (+at.media_duration && pos > +at.media_duration - 3) { console.warn("YADASH move to Music Assistant: position " + Math.round(pos) + " s is past the song (" + at.media_duration + " s), old position of the song before: start at 0"); pos = 0; }   // a seek past the end makes Music Assistant play the next song
    // pause, move, then play: the Sonos pauses, Music Assistant loads the queue muted, is paused at once, goes to the spot and only then plays (no start from 0:00 to be heard)
    const call = (c, a) => window.maApi(h, c, a), wasMuted = ma_a.is_volume_muted === true || ((h.states[nat] || {}).attributes || {}).is_volume_muted === true, state = () => (this._hass.states[ma] || {}).state;   // this._hass: h is the states object of the tap and does not change
    const wasPlaying = (h.states[nat] || {}).state === "playing", c0 = String(ma_a.media_content_id || ""), song = at.media_title, mat = () => (this._hass.states[ma] || {}).attributes || {};
    try {
      await h.callService("media_player", "media_pause", { entity_id: nat });
      if (!wasMuted) await h.callService("media_player", "volume_mute", { entity_id: ma, is_volume_muted: true });
      await call("player_queues/play_media", { queue_id: q, media: uris.filter(Boolean), option: "replace" });
      for (let i = 0; i < 50 && !(["playing", "buffering", "paused"].includes(state()) && (String(mat().media_content_id || "") !== c0 || mat().media_title === song)); i++) await new Promise(r => setTimeout(r, 200));   // the new song loaded, not an old "paused" state
      await call("player_queues/pause", { queue_id: q });
      if (!wasMuted) [ma, nat].forEach(e => h.callService("media_player", "volume_mute", { entity_id: e, is_volume_muted: false }).catch(() => {}));   // paused, so silent: unmute now, the sound is there as soon as it plays
      const spot = Math.max(0, Math.round(pos)), at = () => Math.abs((+(((this._hass.states[ma] || {}).attributes || {}).media_position) || 0) - spot) <= 3;   // this._hass: the newest states
      for (let k = 0; k < 2; k++) {   // seek, wait until Music Assistant reports the spot (max 3 s), once more if it did not take
        await call("player_queues/seek", { queue_id: q, position: spot });
        let ok = false; for (let i = 0; i < 15 && !(ok = at()); i++) await new Promise(r => setTimeout(r, 200));
        if (ok) break;
      }
      await call("player_queues/play", { queue_id: q });
    } catch (x) {   // a step failed: the music must not stay stopped
      if (wasPlaying) h.callService("media_player", "media_play", { entity_id: nat }).catch(() => {});
      throw x;
    } finally {   // whatever happened: the speaker is not left muted (the Sonos and its Music Assistant player both, again a moment later)
      if (!wasMuted) { const un = () => [ma, nat].forEach(e => h.callService("media_player", "volume_mute", { entity_id: e, is_volume_muted: false }).catch(() => {})); un(); setTimeout(un, 1500); }
    }
    return uris.filter(Boolean).length;
  }
  async _toNative() {   // the yadash.sonos_takeover service; resolves to the number of songs moved (0 = not possible)
    const ma = this._maE(), k = ma, W = window.__amcNat = window.__amcNat || new Map(), o = W.get(k);   // per player: several cards / one tap = one move
    if (o) return o.p;
    const e = {}; e.p = this._hass.connection.sendMessagePromise({ type: "call_service", domain: "yadash", service: "sonos_takeover", service_data: { entity_id: ma }, return_response: true }).then(r => +(((r && r.response) || {}).moved) || 0).finally(() => { if (W.get(k) === e) W.delete(k); });
    W.set(k, e); return e.p;
  }
  _natWatch(h) {   // auto_native (off | ask | auto, default ask): the last non-Sonos speaker left a Music Assistant group that keeps playing
    const ma0 = this._maE(), mode = ma0 ? this._anMode(ma0) : "off", ma = mode !== "off" && ma0; if (!ma) return;
    const nonL = ((h.states[ma].attributes || {}).group_members || []).filter(x => !this._twinOf(x)), non = nonL.length > 0, was = this._hadNon, left = this._nonL || []; this._hadNon = non; this._nonL = nonL;
    const gone = () => left.length && left.every(x => { const s = this._hass.states[x]; return !s || ["unavailable", "unknown", "off"].includes(s.state); });   // the other speakers dropped out (asleep, unavailable): nobody took them out of the group
    if (!this._natSince) this._natSince = Date.now();
    if (!was || non || !this._natOk()) return;
    if (Date.now() - this._natSince < 15000 || gone()) return;   // a reload or restart: the speaker data or the Music Assistant group is not complete yet, so a "left" speaker is not real
    clearTimeout(this._natT); this._natT = setTimeout(() => {   // still so 3 s later: a real change, not a group that is rebuilt
      const g = ((this._hass.states[ma] || {}).attributes || {}).group_members || [];
      if (!g.length || g.some(x => !this._twinOf(x)) || !this._natOk() || gone()) return;
      this._natAsk(mode); }, 3000);
  }
  _anMode(ma) {   // the server's value for this Music Assistant player; asked once per page; an old card option is copied there once (administrators)
    const o = AN.get(ma), cm = this._config.auto_native || "ask"; if (o) return o.mode || cm;
    const h = this._hass; AN.set(ma, { mode: null });
    anAsk(h, ma).then(r => {
      if (!r || !r.available) return;   // an older server: the card option counts, the browser moves
      AN.set(ma, { mode: r.mode || null, srv: true });
      if (!r.mode && this._config.auto_native && r.admin) anSet(h, ma, this._config.auto_native).catch(() => {});
    }, () => {});
    return cm;
  }
  _natAsk(mode) {
    if (document.visibilityState !== "visible") return;
    if (mode === "auto") { const o = AN.get(this._maE()) || {}; if (o.srv && o.mode === "auto") return;   // the server moves it (also with no screen open)
      this._toNative().catch(() => this._flash("Move to the Sonos failed")); return; }   // any screen that shows the card moves: the server runs one move at a time and skips a Sonos that already plays by itself
    if (!document.hasFocus()) return;   // several tablets show this card: only the window someone is looking at asks
    askMove({ title: "Play on Sonos again?", text: "Only Sonos speakers are left in this group. Move the music back to the Sonos itself (same song, same spot): faster skipping and scrubbing.", yes: "Move", no: "Not now", ok: () => this._toNative().catch(() => this._flash("Move to the Sonos failed")) });
  }
  _radioOn() {   // MA radio from the playing song (the Sonos queue has nothing after it): seed + similar songs, then skip the seed. false = not possible (no Apple Music song / no MA player)
    const h = this._hass, sa = (h.states[this._nat] || {}).attributes || {}, id = (/(?:song|librarytrack)%3a(?:a\.)?(\d+)/i.exec(sa.media_content_id || "") || [])[1];
    const position = sa.queue_position == null || sa.queue_position === "" ? NaN : Number(sa.queue_position);
    const size = sa.queue_size == null || sa.queue_size === "" ? NaN : Number(sa.queue_size);
    if (!id || !Number.isFinite(position) || !Number.isFinite(size) || size <= 0 || position < size) return false;
    const ma = this._maE(), q = ma && h.states[ma].attributes.active_queue; if (!q) return false;
    const call = (command, args) => window.maApi(h, command, args);
    this._root.classList.add("busy"); clearTimeout(this._bt); this._bt = setTimeout(() => this._root.classList.remove("busy", "wait"), 8000);
    call("player_queues/play_media", { queue_id: q, media: ["apple_music://track/" + id], option: "replace", radio_mode: true }).then(() => new Promise(r => setTimeout(r, 1200))).then(() => call("player_queues/next", { queue_id: q })).catch(() => {});
    return true;
  }
  _scrollTitle() {   // a title that does not fit scrolls back and forth, with a rest at both ends; not with reduced motion (ellipsis)
    const t = this._t, box = t.parentNode; let anim = null, last = "";
    const run = () => {
      const d = matchMedia("(prefers-reduced-motion: reduce)").matches || !box.clientWidth ? 0 : Math.max(0, t.offsetWidth - box.clientWidth), key = t.textContent + "|" + d;
      if (key === last) return; last = key; if (anim) anim.cancel(); anim = null;
      if (!d || !t.animate) return;
      const ms = d * 1000 / 30 + 3000, o = 1500 / ms, to = "translateX(" + -d + "px)";
      anim = t.animate([{ transform: "none" }, { transform: "none", offset: o }, { transform: to, offset: 1 - o }, { transform: to }], { duration: ms, iterations: Infinity, direction: "alternate" });
    };
    if (window.ResizeObserver) { const ro = new ResizeObserver(run); ro.observe(box); ro.observe(t); }
    new MutationObserver(run).observe(t, { childList: true });
  }
  _favSync(h, c, a, title) {   // star next to the song title: is the playing song a Music Assistant favourite (option show_fav)
    let uri = "";
    if (c.show_fav !== false && title && title === a.media_title) for (const e of [c.entity, this._ps(), this._ctl(), this._sk()]) {   // a player that shows this very song: Music Assistant's track uri, or the Apple Music song id of a Sonos playing by itself
      const x = (h.states[e] || {}).attributes || {}, id = String(x.media_content_id || ""); if (x.media_title !== title) continue;
      const am = (this._nat === e || !maStream(x)) && appleSongId(id);
      uri = /^[\w-]+:\/\/track\//.test(id) ? id : am ? "apple_music://track/" + am : "";
      if (uri) break;
    }
    if (uri === this._favUri) return;
    clearTimeout(this._favRetry);
    this._favUri = uri; this._fav = null; this._fs.classList.remove("on");
    const request = this._favRequest = {};
    if (!uri) return;
    const current = () => this._favRequest === request && this._favUri === uri;
    const lookup = async attempt => {
      if (!current()) return;
      const call = (cmd, args) => window.maApi(this._hass || h, cmd, args);
      let r;
      try { r = await call("music/item_by_uri", { uri }); } catch { /* retry below */ }
      if (!current()) return;
      if (!r && attempt === 1 && uri.startsWith("apple_music://track/")) {
        // A provider may require an instance URI. Only accept the exact Apple catalogue id.
        const id = uri.split("/").pop();
        try {
          const hits = await call("music/search", { search_query: [a.media_artist, title].filter(Boolean).join(" "), media_types: ["track"], limit: 15 });
          r = hits?.tracks?.find(t => t.uri && (t.uri === uri || t.provider_mappings?.some(m =>
            m.provider_domain === "apple_music" && String(m.item_id) === id && m.available !== false)));
        } catch { /* one final direct lookup below */ }
      }
      if (!current()) return;
      if (r) {
        this._favShow({ item: r.uri || uri, on: !!r.favorite, lib: r.provider === "library" ? r.item_id : null });
      } else if (attempt < 2 && this.isConnected) {
        this._favRetry = setTimeout(() => lookup(attempt + 1), attempt ? 8000 : 2000);
      }
    };
    lookup(0);
  }
  _favShow(f) {
    this._fav = f; this._fs.querySelector("path").setAttribute("d", f.on ? STAR.on : STAR.off);
    this._fs.setAttribute("aria-label", f.on ? "Remove from favorites" : "Add to favorites"); this._fs.setAttribute("aria-pressed", String(f.on)); this._fs.classList.add("on");
  }
  async _favToggle() {
    const f = this._fav, uri = this._favUri, h = this._hass; if (!f || f.busy) return;
    window.dispatchEvent(new CustomEvent("haptic", { detail: "light" }));
    const n = { ...f, on: !f.on, busy: true }; this._favShow(n);
    try {
      if (f.on) {
        const item = f.lib == null ? await window.maApi(h, "music/item_by_uri", { uri: f.item || uri }) : null;
        const libraryId = f.lib ?? (item?.provider === "library" ? item.item_id : null);
        if (libraryId == null) throw new Error("Favorite is missing its library item");
        await window.maApi(h, "music/favorites/remove_item", { media_type: "track", library_item_id: libraryId });
      }
      else { const r = await window.maApi(h, "music/library/add_item", { item: f.item || uri }); n.lib = r.item_id; await window.maApi(h, "music/favorites/add_item", { item: r.uri }); }
      n.busy = false;
      window.dispatchEvent(new CustomEvent("yadash-track-favorite", { detail: { uri, favorite: n } }));
    } catch (e) { if (this._favUri === uri) { this._favShow(f); this._flash("Favorite not saved"); } }
  }
  _showOpt(it) {
    const o = this._opt = { title: it.title, until: Date.now() + 8000, from: this._opt && "from" in this._opt ? this._opt.from : this._pt, sk: this._opt && "sk" in this._opt ? this._opt.sk : (((this._hass.states[this._config.skip] || {}).attributes || {}).media_title) };
    this._favUri = null; this._fs.classList.remove("on"); this._t.textContent = it.title; this._s.textContent = it.artist; this._s.classList.toggle("hide", !it.artist);
    if (!this._config.nobg && it.pic) { const ap = this._artUrl(it.pic); this._art.style.backgroundImage = `url("${String(ap).replace(/"/g, "%22")}")`; this._crop(ap); palette(ap, p => { if (this._opt !== o) return; this._root.style.setProperty("--bg", p ? (this._light ? p.bgl : p.bg) : ""); this._root.style.setProperty("--fg", p ? (this._light ? p.fgl : p.fg) : ""); this._root.style.setProperty("--tsh", p ? (this._light ? p.shl : p.sh) || "none" : ""); }); }
  }
  _srA() {   // the artist line is a button (keyboard, screen reader) only while it opens Up next
    const x = this._root.querySelector(".sr"), on = this._root.classList.contains("q") && this._root.classList.contains("n"); if (!x) return;
    x.tabIndex = on ? 0 : -1; if (on) { x.setAttribute("role", "button"); x.setAttribute("aria-label", "Up next" + (this._s.textContent ? " (" + this._s.textContent + ")" : "")); } else { x.removeAttribute("role"); x.removeAttribute("aria-label"); }
  }
  _hasApi() { return true; }   // Up next and the skip prefetch use the Music Assistant API proxy (window.maApi), which is always there; failures fall back quietly
  _pfKey(q, t) { return q + "|" + t + "|" + !!(((this._hass.states[this._xTarget()] || {}).attributes || {}).shuffle) + "|" + (QGEN.get(q) || 0); }   // the "next" list is only valid for this queue, song, shuffle state and queue version
  _cancelPrefetch() {
    clearTimeout(this._pfRetry);
    this._pfk = this._qid = this._pft = this._nx = null;
    this._pfRequest = null;
    this._root?.classList?.remove("n");
  }
  _pf(a, attempt = 0) {   // prefetch the tracks after the playing one (not for radio / the Sonos-only cards)
    this._cancelPrefetch();
    const q = a.active_queue, t = a.media_title;
    this._qid = q; this._pft = t;
    if (!this._pfLive || !q || !t || !this._hasApi() || this._config.nobg || /^library:\/\/radio/.test(a.media_content_id || "")) return;
    const ck = this._pfKey(q, t); this._pfk = ck;
    const request = this._pfRequest = {};
    const current = () => this.isConnected && this._pfRequest === request && this._pfKey(q, t) === ck;
    let p = NEXTC.get(ck); if (!p) { p = nextItems(this._hass, q, t); NEXTC.set(ck, p); if (NEXTC.size > 20) NEXTC.delete(NEXTC.keys().next().value); }
    p.then(l => {
      if (l === null && NEXTC.get(ck) === p) NEXTC.delete(ck);
      if (!current()) return;
      if (l === null && attempt < 3) {
        this._pfRetry = setTimeout(() => { if (current()) this._pf(a, attempt + 1); }, 2000 * 2 ** attempt);
      }
      this._nx = l?.length ? l : null; this._root.classList.toggle("n", !!this._nx || !!l?.station); this._srA();
    });   // "n": something is queued after this track (Up next trigger / chevron only then)
  }
  _eatClick() {   // the click a touch screen sends after the tap must not land on what the tap opened (a pop-up under the finger)
    const eat = ev => { ev.stopImmediatePropagation(); ev.preventDefault(); off(); };
    const down = ev => { if (ev.isPrimary) off(); };
    const off = () => { clearTimeout(t); window.removeEventListener("click", eat, true); window.removeEventListener("pointerdown", down, true); };
    const t = setTimeout(off, 450);
    window.addEventListener("click", eat, true);
    window.addEventListener("pointerdown", down, true);
  }
  _syncHint() {
    if (window.__amcHint && !this._hint) return;
    let popup = this;
    while (popup && popup.localName !== "popup-card") popup = popup.assignedSlot || popup.parentNode || popup.host || null;
    const active = customElements.get("popup-card")?.activePopup || null;
    const show = this._playing && this._vis === true && popup === active &&
      !this._root.classList.contains("mini") && this._root.clientHeight >= 100 &&
      getComputedStyle(this._root).visibility === "visible";
    if (this._hint) this.toggleAttribute("data-player-hint", !!show);
    else if (show) this._hintOnce();
  }
  _hintOnce() {   // one player per page; OK dismisses onboarding for this browser
    try { if (localStorage.getItem("yadash_player_hint")) return; } catch (e) { return; }
    window.__amcHint = true;
    const h = this._hint = document.createElement("div"); h.className = "hint"; h.setAttribute("role", "status");
    h.innerHTML = '<b>Press any empty spot for remote or music library</b><small>Shown only once</small><button class="ok" type="button">OK</button>';
    ["pointerdown", "pointerup", "pointermove", "click", "dblclick", "contextmenu"].forEach(t => h.addEventListener(t, e => e.stopPropagation()));   // a tap on the hint never reaches the card (no remote, no seek, no hold); touch and wheel pass, so a pull down on it still shows the top bar (autohide-touch e2e)
    h.querySelector(".ok").addEventListener("click", () => {
      h.remove(); this._hint = null; this.removeAttribute("data-player-hint");
      try { localStorage.setItem("yadash_player_hint", "1"); } catch (e) { /* no storage */ }
    });
    this._root.appendChild(h);
    this.setAttribute("data-player-hint", "");
  }
  _act(key) {
    const c = this._config, a = c[key] || { action: "none" };
    if (a.action === "navigate" && a.navigation_path) {
      const p = a.navigation_path;
      if (p.startsWith("#")) location.hash = p; else { history.pushState(null, "", p); window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } })); }
    } else if (a.action === "more-info") this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId: a.entity || c.entity } }));
    else if (a.action === "toggle") this._call("homeassistant", "toggle", { entity_id: a.entity || c.entity });
    else if (a.action === "perform-action" || a.action === "call-service") {
      const [d, sv] = String(a.perform_action || a.service || "").split("."); if (d && sv && this._hass) { try { const r = this._hass.callService(d, sv, a.data || a.service_data || {}, a.target); if (r && r.catch) r.catch(() => {}); } catch (e) { /* bad config */ } }
    } else if (a.action === "url" && a.url_path) window.open(a.url_path, "_blank", "noopener");
    else if (a.action !== "none") this.dispatchEvent(new CustomEvent("hass-action", { bubbles: true, composed: true, detail: { config: { entity: c.entity, tap_action: c.tap_action, hold_action: c.hold_action }, action: key === "hold_action" ? "hold" : "tap" } }));   // anything else (assist ...): Home Assistant's own handler
  }
  _seekItem() {
    const s = this._positionPlayer(), a = s?.attributes || {};
    return JSON.stringify([this._sk(), s?.entity_id, a.media_content_id, a.media_title, a.media_artist, a.media_album_name, a.media_track]);
  }
  _prog() {
    if (!this._hass || !this._fill) return;
    const s = this._positionPlayer(), a = s?.attributes || {}, dur = +a.media_duration || 0;
    const run = !!dur && !!s && s.state === "playing" && this._vis !== false;   // the 1 s tick only runs while a song with a duration plays
    if (run && !this._tm) this._tm = setInterval(() => this._prog(), 1000); else if (!run && this._tm) { clearInterval(this._tm); this._tm = null; }
    if (this._seeking) return;
    this._rg.classList.toggle("hide", !dur); this._rg.classList.toggle("ro", !(((this._hass.states[this._sk()] || {}).attributes || {}).supported_features & 2));   // no seek feature: the bar only shows the position
    const tab = dur && !this._rg.classList.contains("ro") ? 0 : -1; if (this._rg.tabIndex !== tab) this._rg.tabIndex = tab;
    if (!dur) return;
    const H = this._hold;   // after a seek keep the dropped position until the player reports a new one (or 5 s), so the bar doesn't snap back
    if (H) { if (Date.now() - H.t < 5000 && H.item === this._seekItem() && a.media_position_updated_at === H.u) { this._fill.style.transform = "scaleX(" + H.f + ")"; return; } this._hold = null; }
    let pos = +a.media_position || 0;
    if (s && s.state === "playing" && a.media_position_updated_at) pos += (Date.now() - Date.parse(a.media_position_updated_at)) / 1000;
    this._fill.style.transform = "scaleX(" + Math.min(1, Math.max(0, pos / dur)) + ")";
    const mm = x => Math.floor(x / 60) + ":" + String(Math.floor(x % 60)).padStart(2, "0"), p = Math.round(Math.min(dur, pos));
    if (this._rg._p !== p || this._rg._dur !== dur) {
      this._rg._p = p; this._rg._dur = dur;
      this._rg.setAttribute("aria-valuemax", Math.round(dur)); this._rg.setAttribute("aria-valuenow", p); this._rg.setAttribute("aria-valuetext", mm(p) + " of " + mm(dur));
    }
  }
  set hass(h) {
    const ak = window.yadashArt.init(h);   // the album art cache key, once per page
    if (ak && this._akw !== ak) { this._akw = ak; ak.then(on => { if (on && this._hass) { this._k = null; this.hass = this._hass; } }); }   // art shown before the key came: show it again through the cache
    if (h.config && h.config.country) window.__amcCC = String(h.config.country).toLowerCase();
    window.maStreamPort(h);   // asks Music Assistant for its stream port once (maStream)
    this._hass = h;
    const lt = !!(h.themes && h.themes.darkMode === false);
    if (this._root && lt !== this._light) { this._light = lt; this._root.classList.toggle("lt", lt); this._k = null; }   // light theme: light backgrounds, dark text
    const dl = this._deps(h), same = this._k !== null && !this._opt && this._dl && this._dl.length === dl.length && dl.every((x, i) => x === this._dl[i]); this._dl = dl;
    if (same) return;   // nothing this card shows changed (most updates are for other entities): no work
    if (this._base) {   // option "alt": a second entity of the same speaker (e.g. the HomePod itself next to its Music Assistant player); shown while it plays / is paused and the main entity does not (AirPlay, Siri ...)
      const b = this._base, on = e => { const x = h.states[e]; return !!x && (x.state === "playing" || x.state === "paused" || x.state === "buffering"); }, want = b.alt && !on(b.entity) && on(b.alt) ? b.alt : b.entity;
      const nat = nativeOf(h, b, want), key = want + "|" + (nat || "");   // the Sonos plays natively (not a Music Assistant stream): that entity for everything (info, seek, buttons, Up next)
      if (this._cfk !== key) { this._cfk = key; this._nat = nat; this._config = nat ? { ...b, entity: nat, ctl: nat, ps: nat, skip: nat } : want === b.entity ? b : { ...b, entity: want }; this._k = null; this._pt = undefined; this._opt = null; this._skips = 0; }
    }
    this._natWatch(h);
    const c = this._config, s = h.states[c.entity], cs = h.states[this._ps()] || h.states[this._ctl()] || s;
    if (!s) { this._cancelPrefetch(); if (Object.keys(h.states).length && this._root) { this._t.textContent = "Entity not found: " + c.entity; this._s.textContent = ""; this._s.classList.add("hide"); this._root.classList.add("idle"); this._k = null; } return; }
    let a = s.attributes || {};
    if (this._nat) a = { ...a, active_queue: "sonos:" + this._nat };   // Up next / next-track prefetch from the Sonos queue
    else if (!a.active_queue) { const mq = h.states[this._sk()]; if (mq && mq.attributes && mq.attributes.active_queue) a = { ...a, active_queue: mq.attributes.active_queue }; }   // the real Sonos entity has no queue id: take it from the Music Assistant twin
    if (c.skip && c.skip !== c.entity && c.nobg && !/^library:\/\/radio/.test(a.media_content_id || "")) {   // card shows the Music Assistant player (which lags ~3 s behind a skip) but skips on the Sonos entity: take the track info from the Sonos entity, which changes at once
      const sk = h.states[c.skip], sa = sk && sk.attributes;
      if (sk && (sk.state === "playing" || sk.state === "paused") && sa.media_title) a = { ...a, media_title: sa.media_title, media_artist: sa.media_artist, media_album_name: sa.media_album_name, entity_picture: sa.entity_picture, entity_picture_local: sa.entity_picture_local, media_duration: sa.media_duration, media_position: sa.media_position, media_position_updated_at: sa.media_position_updated_at };
    }
    const ca = (cs && cs.attributes) || {}, tvin = !!cs && cs.state !== "unavailable" && (/^x-sonos-htastream:/.test(ca.media_content_id || "") || ca.source === "TV");
    this._extras(h, tvin);   // the speaker's source is its TV (HDMI / optical) input, so nothing else can be playing on it: show that, whatever the shown entity still holds (any state)
    let tvk = "tv";
    if (tvin) {   // TV input: work out WHAT is on from the optional TV entity (option tv) and, for an input with its own player (tv_inputs), that player's app
      const bad = ["off", "unavailable", "unknown", "standby"], te = c.tv && h.states[c.tv], ta = te && !bad.includes(te.state) ? te.attributes || {} : {};
      const src = String(ta.source || "").trim(), low = src.toLowerCase();
      const di = Object.entries(c.tv_inputs || {}).find(([k]) => low && low.includes(String(k).toLowerCase())), de = di && h.states[di[1]], da = de && !bad.includes(de.state) ? de.attributes || {} : null;
      const app = String(da ? da.app_name || da.source || "" : ta.app_name || src).trim(), blob = `${app} ${src} ${ta.app_id || ""}`.toLowerCase();
      tvk = /live ?tv|livetv|tuner|antenn|kabel|dvb/.test(blob) ? "antenna" : /apple|atv/.test(blob) ? "apple" : /hdmi/.test(blob) ? "hdmi" : /spotify/.test(blob) ? "spotify" : /bluetooth/.test(blob) ? "bt" : /airplay/.test(blob) ? "airplay" : /cast/.test(blob) ? "cast" : /game|playstation|xbox|switch/.test(blob) ? "game" : "tv";
      const det = [src, app].filter((x, i, l) => x && l.findIndex(y => y.toLowerCase() === x.toLowerCase()) === i && x.toLowerCase() !== "tv").join(" · ");
      a = { friendly_name: a.friendly_name, media_title: "TV", media_artist: det, source: src || "TV", app_name: app };
    }
    this._root.classList.toggle("tvin", tvin);
    const stale = !tvin && c.stale && h.states[c.stale] && h.states[c.stale].state === "on";
    const on = x => !!x && (x.state === "playing" || x.state === "paused" || x.state === "buffering");
    const play = !!cs && (cs.state === "playing" || cs.state === "buffering"), live = !!cs && (cs.state === "playing" || cs.state === "paused") && (play || tvin || cs === s || on(s));   // buttons + progress only while something plays or is paused; a paused twin (ps / ctl) whose shown entity is idle / off has nothing loaded: idle look, not the last album art
    const isRadio = /^library:\/\/radio|\/radio\//.test(String(a.media_content_id || ""));
    const ban = !c.noart && live && isRadio ? stationArt(a, this._stationReady || (this._stationReady = () => { this._k = null; if (this.isConnected && this._hass) this.hass = this._hass; })) : null;   // radio: station banner as the cover (undefined = still looking: no art yet)
    const pic = c.noart || !live ? "" : ban ? ban : ban === undefined && isRadio ? "" : (a.entity_picture_local || a.entity_picture || "");   // no artwork once nothing plays (idle / stopped): it would sit there without controls
    const none = !live && !tvin;   // nothing playing: the card's own name, never the last track
    const title = none ? (c.name || a.friendly_name || "") : stale ? (a.media_album_name || a.media_title) : c.keep_name ? (c.name || a.friendly_name || "") : c.name ? (a.media_title || c.name) : (a.media_title || a.media_channel || a.source || a.friendly_name || ""), sub = none ? (c.idle_text !== undefined ? c.idle_text : c.state_text ? ({ off: "Off", standby: "Off", unavailable: "" }[s.state] ?? "Nothing playing") : "") : stale ? "" : c.keep_name ? ({ idle: "Idle", off: "Off", standby: "Off" }[s.state] || a.app_name || a.source || "") : (a.media_artist || (c.sub_attrs || []).map(k => a[k]).find(Boolean) || (c.state_text ? { playing: "Playing", paused: "Paused", idle: "Nothing playing", off: "Off", standby: "Off" }[s.state] || "" : ""));
    if (this._opt) {
      const ps = h.states[this._ps()], real = this._ps() === c.entity || !ps || (ps.attributes || {}).media_title === this._opt.title;   // confirmed = MA and the Sonos twin both show it
      if ((title === this._opt.title && real) || (c.skip && ((h.states[c.skip] || {}).attributes || {}).media_title !== this._opt.sk) || Date.now() > this._opt.until || !live || tvin) { this._carry = (this._nx || []).slice(this._skips); this._opt = null; this._skips = 0; this._k = null; } else { this._pp.setAttribute("d", play ? ICON.pause : ICON.play); this._ppb.setAttribute("aria-label", play ? "Pause" : "Play"); return; } }   // a stop or the TV input ends the guess; play / pause shows at once   // optimistic next track on screen until the player confirms it
    this._favSync(h, c, live && !tvin ? a : {}, title);
    const an = ((a.app_name || a.source || "") + "").toLowerCase(), ap = s.state !== "off" && s.state !== "standby" && !(c.keep_name && s.state === "idle") && !(s.state === "paused" && !a.media_title && !a.media_duration) && ((tvin ? c.tv_apps : c.apps) || []).find(x => { const m = String(x.match || "").toLowerCase(); return m && (x.exact ? an === m : an.includes(m)); });
    this._root.classList.toggle("q", live && !!c.queue && !!a.active_queue && this._hasApi() && !/^library:\/\/radio/.test(a.media_content_id || "") && !c.nobg);
    const tg = h.states[this._tgt(0, c.skip || this._ctl())], tf = tg ? +(tg.attributes || {}).supported_features || 0 : 0;   // the player that gets the buttons cannot skip: no prev / next
    this._root.classList.toggle("nop", !!tg && live && !tvin && !(tf & 16)); this._root.classList.toggle("non", !!tg && live && !tvin && !(tf & 32));
    const srs = [s.state, a.media_content_id, ca.media_content_id, ca.source, live, tvin, !!ap, this._nat, c.show_source, c.source_pos, "active_queue" in (s.attributes || {})].join("|");
    if (srs !== this._srs) { this._srs = srs; this._source(h, c, s, ca, live && !tvin && !ap); this._srcRow(); }   // only when something it depends on changed (no DOM queries on every update)
    const pos = this._positionPlayer();
    const k = [title, sub, pic, play, live, tvin, tvk, ap && ap.match, pos?.state, pos?.attributes.media_duration, pos?.attributes.media_position, pos?.attributes.media_position_updated_at].join("|");
    const prefetchChanged = a.active_queue !== this._qid || a.media_title !== this._pft || live !== this._pfLive;
    if (k === this._k && !prefetchChanged) return;
    this._k = k; this._root.classList.remove("busy", "wait");
    if (prefetchChanged) {
      this._pfLive = live;
      this._pf(a);
    }
    if (a.media_title !== this._pt) { this._pt = a.media_title; this._skips = 0; if (this._carry) { this._nx = this._carry.length ? this._carry : null; this._carry = null; this._root.classList.toggle("n", !!this._nx); } }   // until the fresh prefetch arrives, the tracks after the confirmed one
    const sub2 = ap && !c.keep_name ? "" : sub; this._t.textContent = title; this._s.textContent = sub2; this._s.classList.toggle("hide", !sub2);
    this._playing = play; this._syncHint();
    this._pp.setAttribute("d", play ? ICON.pause : ICON.play); this._ppb.setAttribute("aria-label", play ? "Pause" : "Play"); this._root.setAttribute("aria-label", title || "Media player");
    this._root.classList.toggle("app", !!ap); if (ap) this._root.style.setProperty("--lw", (ap.w || 120) + "px"); this._root.classList.toggle("idle", !live); this._root.classList.toggle("noctl", c.idle_controls === false);   // nothing playing (idle / off / standby / unavailable): the buttons stay, the bottom left would be empty otherwise; idle_controls: false = hidden
    if (ap) {   // app look: its own background + logo / name, no artwork
      this._root.style.removeProperty("--tsh");
      this._root.style.setProperty("--bg", (this._light && ap.bg_light) || ap.bg || ""); this._root.style.setProperty("--fg", (this._light && ap.bg_light ? ap.fg_light || "#1c1c28" : ap.fg) || "#fff");   // app backgrounds are dark: light text (a light theme gave dark text on black)
      if (ap.logo) {   // a logo that exists (the user's or a shipped one), else the name as text: never a request for a missing file
        const key = ap.logo + "|" + (ap.w || 120) + "|" + (ap.h || 40);
        if (this._lgKey !== key) { this._lgKey = key; this._lg.style.cssText = `width:${ap.w || 120}px;height:${ap.h || 40}px`; this._lg.textContent = "";
          window.__appLogoUrl(ap.logo).then((u) => { if (this._lgKey !== key) return; if (u) this._lg.style.backgroundImage = `url('${u}')`; else { this._lg.style.cssText = ""; this._lg.textContent = ap.text || ap.match || ""; } }); }
      } else { this._lgKey = ""; this._lg.style.cssText = ""; this._lg.textContent = ap.text || ""; }
    }
    const ia = none && !c.nobg && !ap && IDLE_ART[c.idle_art] ? c.idle_art : null;   // idle_art: the speaker drawn on the idle card
    // a player without artwork or a look of its own (Music Assistant / Sonos): the equalizer glyph where the TV / Apple TV show theirs (same watermark element)
    const bar = (tvin && !c.nobg && c.tv_icon !== "input") || ia === "soundbar", wmp = ia ? ia + (this._light ? ":l" : ":d") : bar ? (this._light ? "barl" : "bar") : tvin && !c.nobg ? TV_ICONS[tvk] : c.watermark || (!pic && !ap && !tvin && !c.bg && !c.nobg && !c.noeq ? EQ_ICON : ""); this._wm.classList.toggle("bar", bar); this._wm.classList.toggle("ia", !!ia); this._wm.classList.toggle("amp", ia === "amp"); this._root.classList.toggle("ia-amp", ia === "amp"); this._root.classList.toggle("ia-bar", ia === "soundbar");   // soundbar: the same look as the TV input (blue, the bar, play only)   // TV input: a big television icon on the blue gradient (icon follows the input: broadcast TV / HDMI / Apple TV / Spotify / Bluetooth / cast / game / generic TV)
    if (this._wmp !== wmp) { this._wmp = wmp; this._wm.style.backgroundImage = wmp ? `url("data:image/svg+xml;utf8,${encodeURIComponent(ia ? IDLE_ART[ia][this._light ? 1 : 0] : bar ? (this._light ? SOUNDBAR_LT : SOUNDBAR_DK) : `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path fill='white' d='${wmp}'/></svg>`)}")` : ""; }
    this._wm.classList.toggle("on", !!wmp && !ap && !(pic && !c.nobg));
    this._ia = ia; this._placeArt(); requestAnimationFrame(() => this._placeArt());
    this._wm.classList.toggle("eq", wmp === EQ_ICON && play);   // playing without artwork: the three bars stand still (CSS only, no timers)
    this._root.classList.toggle("noart", !pic && !ap && !c.nobg && !c.bg);
    if (!c.nobg && !ap) {
      if (pic) { const ap = this._artUrl(pic); this._art.style.backgroundImage = `url("${String(ap).replace(/"/g, "%22")}")`; this._crop(ap); palette(ap, p => { if (this._k !== k) return; this._root.style.setProperty("--bg", p ? (this._light ? p.bgl : p.bg) : ""); this._root.style.setProperty("--fg", p ? (this._light ? p.fgl : p.fg) : ""); this._root.style.setProperty("--tsh", p ? (this._light ? p.shl : p.sh) || "none" : ""); }); }
      else { this._art.style.backgroundImage = ""; this._root.style.removeProperty("--bg"); this._root.style.removeProperty("--tsh"); const lb = this._light && c.bg_light; this._root.style.setProperty("--cbg", (lb || c.bg) || ""); if (lb) this._root.style.setProperty("--fg", c.fg_light || "#1c1c28"); else if (c.bg) this._root.style.setProperty("--fg", c.fg || "#fff"); else this._root.style.removeProperty("--fg"); }   // own bg: its text colour (bg_light / fg_light in a light theme)
    }
    this._srA(); this._prog();
  }
}
if (!customElements.get("advanced-media-card")) customElements.define("advanced-media-card", AdvancedMediaCard);
// visual editor: every option; keys it does not know (styles, grid_options ...) are kept, untouched defaults are not written
const MP = { entity: { domain: "media_player" } }, TXT = { text: {} }, BOOL = { boolean: {} }, OBJ = { object: {} };
const AMC_SCHEMA = [
  { name: "entity", required: true, selector: MP }, { name: "name", selector: TXT },
  { type: "expandable", title: "Players", icon: "mdi:speaker", schema: [
    { name: "ctl", selector: MP }, { name: "ps", selector: MP }, { name: "skip", selector: MP }, { name: "alt", selector: MP },
    { name: "control_entity", selector: { select: { mode: "dropdown", custom_value: true, options: [{ value: "auto", label: "Automatic (the speaker behind it)" }, { value: "ma", label: "Music Assistant player" }] } } }, { name: "native_entity", selector: { entity: { domain: "media_player", integration: "sonos" } } }, { name: "native_off", selector: BOOL },
    { name: "auto_native", selector: { select: { mode: "dropdown", options: [{ value: "ask", label: "Ask" }, { value: "auto", label: "Move at once" }, { value: "off", label: "Off" }] } } },
    { name: "ma_entity", selector: { entity: { domain: "media_player", integration: "music_assistant" } } }, { name: "queue", selector: BOOL }, { name: "stale", selector: { entity: { domain: "binary_sensor" } } } ] },
  { type: "expandable", title: "Controls", icon: "mdi:gesture-tap", schema: [
    { name: "tap_action", selector: { ui_action: {} } }, { name: "hold_action", selector: { ui_action: {} } },
    { name: "hide", selector: { select: { multiple: true, options: [["prev", "Previous button"], ["play", "Play / pause button"], ["next", "Next button"], ["seek", "Progress bar"], ["title", "Song title"], ["artist", "Artist"], ["shuf", "Shuffle button"], ["rep", "Repeat button"], ["se", "Speech enhancement button (Sonos TV input)"], ["xf", "Crossfade button"]].map(([value, label]) => ({ value, label })) } } },
    { name: "repeat", selector: BOOL }, { name: "idle_controls", selector: BOOL }, { name: "seek_hold", selector: { number: { min: 0, max: 2000, step: 50, mode: "box", unit_of_measurement: "ms" } } },
    { name: "tap_to_seek", selector: BOOL }, { name: "seek_hint", selector: TXT }, { name: "seek_hint_off", selector: BOOL } ] },
  { type: "expandable", title: "Look", icon: "mdi:palette", schema: [
    { name: "nobg", selector: BOOL }, { name: "noart", selector: BOOL }, { name: "noeq", selector: BOOL }, { name: "bg", selector: TXT }, { name: "bg_light", selector: TXT }, { name: "fg", selector: TXT }, { name: "fg_light", selector: TXT },
    { name: "watermark", selector: TXT }, { name: "idle_art", selector: { select: { mode: "dropdown", options: [{ value: "", label: "None" }, { value: "soundbar", label: "Soundbar" }, { value: "amp", label: "Amp" }, { value: "one", label: "Sonos One / Play:1" }, { value: "era100", label: "Era 100" }, { value: "era300", label: "Era 300" }, { value: "five", label: "Five / Play:5" }, { value: "move", label: "Move" }, { value: "roam", label: "Roam" }, { value: "homepod", label: "HomePod" }, { value: "homepodmini", label: "HomePod mini" }, { value: "echodot", label: "Echo Dot" }, { value: "echo", label: "Echo" }, { value: "echoshow", label: "Echo Show" }, { value: "echostudio", label: "Echo Studio" }, { value: "nestmini", label: "Nest Mini" }, { value: "nestaudio", label: "Nest Audio" }, { value: "nesthub", label: "Nest Hub" }, { value: "symshelf", label: "Symfonisk shelf" }, { value: "symlamp", label: "Symfonisk lamp" }, { value: "symframe", label: "Symfonisk frame" }, { value: "receiver", label: "AV receiver" }, { value: "streamer", label: "Streamer box" }, { value: "sony", label: "Sony speaker" }, { value: "generic", label: "Speaker" }] } } },
    { name: "show_fav", selector: BOOL }, { name: "show_source", selector: BOOL }, { name: "source_pos", selector: { select: { mode: "dropdown", options: [{ value: "top", label: "Top left, above the title" }, { value: "controls", label: "After the buttons" }] } } },
    { name: "keep_name", selector: BOOL }, { name: "state_text", selector: BOOL }, { name: "idle_text", selector: TXT },
    { name: "sub_attrs", selector: { select: { multiple: true, custom_value: true, options: ["app_name", "source", "media_album_name"] } } }, { name: "apps", selector: OBJ } ] },
  { type: "expandable", title: "TV input", icon: "mdi:television", schema: [
    { name: "tv", selector: MP }, { name: "tv_inputs", selector: OBJ }, { name: "tv_apps", selector: OBJ },
    { name: "tv_icon", selector: { select: { mode: "dropdown", options: [{ value: "soundbar", label: "Soundbar" }, { value: "input", label: "Follow the input" }] } } } ] },
];
const AMC_LABELS = {
  entity: ["Player", "The media player shown"], name: ["Name", "Title when nothing plays"],
  ctl: ["Player for the buttons", "The player the buttons and the seek bar control. Empty: the player of this card."], ps: ["Player that shows playing", "The player whose state decides whether the card shows playing or paused (for example your Sonos). Empty: the player of this card."],
  skip: ["Player for play, next and seek", "The player that gets play, pause, previous, next and seek. Empty: chosen automatically."], alt: ["Second player", "Shown while it plays and the main player does not (for example the HomePod itself)."],
  control_entity: ["Where the buttons go", "Automatic: play, pause, next and previous go to the speaker that really plays (for example your Sonos), or to Music Assistant when that is not possible. Music Assistant player: always to Music Assistant. Or type the name of any player."],
  native_entity: ["Linked Sonos speaker", "The Sonos speaker behind this Music Assistant player. Only needed to override it: empty = found automatically."], native_off: ["Never switch to the Sonos itself", "On: the card always shows the Music Assistant player, even while something plays on the Sonos directly (for example Apple Music). Off: it follows what really plays."],
  auto_native: ["When the other speakers leave the group", "When only Sonos speakers are left in the group, move the music back to the Sonos itself: Ask first, Move at once, or Off (do nothing). Saved for this speaker on the server at once, not with Save, so Move at once also works when no screen is open."],
  ma_entity: ["Music Assistant player", "The Music Assistant player of this speaker. Only needed to override it: empty = found automatically."],
  repeat: ["Repeat button", "On: shows a repeat button when the player supports it. The shuffle button always shows when the player supports it; to leave it off, pick it under Hide parts."],
  queue: ["Up next list", "Adds a small arrow that opens the songs coming next. Needs Music Assistant."], stale: ["Radio song info is old", "A sensor that is on while the song shown for a radio station is out of date. The card then shows the station instead of the song."],
  tap_action: ["Tap action"], hold_action: ["Hold action"], hide: ["Hide parts", "Pick the buttons and texts to leave off the card, for example the previous and next buttons for a play-only card. Empty: show everything."], idle_controls: ["Buttons while idle"],
  seek_hold: ["Hold time before sliding the progress bar (touch)", "How long to hold a finger on the progress bar before sliding moves the song, in milliseconds. Empty: 350."], tap_to_seek: ["A tap on the bar seeks"], seek_hint: ["Progress bar hint", "The text shown when someone slides the progress bar without holding it first."], seek_hint_off: ["No progress bar hint", "On: no text when someone slides the progress bar without holding it first."],
  nobg: ["Transparent", "On: the card has no background of its own, for example when a banner card sits behind it."], noart: ["Ignore the cover picture", "On: never show the cover art, only the background."], noeq: ["No equalizer", "Hide the bouncing bars shown while playing without a picture"], bg: ["Background", "The background when there is no cover picture, written as CSS (for example a colour or a gradient)."], bg_light: ["Background (light theme)"],
  fg: ["Text colour"], fg_light: ["Text colour (light theme)"], watermark: ["Watermark", "A faint logo on the right of the card, written as an SVG path."], idle_art: ["Idle drawing"],
  show_fav: ["Show favorite star", "Star next to the song title: filled when the song is a Music Assistant favorite, tap to change."],
  show_source: ["Show where it plays from", "Small badge: the speaker plays by itself (for example Sonos) or through Music Assistant."], source_pos: ["Source badge position"],
  keep_name: ["Title is always the name", "On: the title is always the name of the card, and the line below it shows the app or source that plays."], state_text: ["Show the state"], idle_text: ["Idle subtitle"],
  sub_attrs: ["Second line when there is no artist", "Attributes of the player to show on the second line when there is no artist. The first one that has a value is shown."], apps: ["App looks", "For experts: a list of looks per app, for example its own background and logo. Each entry has a match (part of the app name) and bg, fg, logo or text."],
  tv: ["TV", "The TV that is connected to this speaker."], tv_inputs: ["TV inputs", "For experts: which player to show per TV input. Each entry is part of the input name and the media player to show for it."], tv_apps: ["TV app looks"], tv_icon: ["TV input icon"],
};
const AMC_FIELDS = AMC_SCHEMA.flatMap(x => x.schema || [x]).map(x => x.name).filter(n => !["native_entity", "native_off", "seek_hint_off"].includes(n));
// album art cache (cards/sonos_cards/art_cache.py) part of a music card's settings: one size limit for the whole server, stored there (not in a card's YAML),
// its size now and Clear. Shown by this card's editor and by YADASH edit mode's player dialog (window.__amcArtCache(hass) -> element)
window.__amcArtCache = h => {
  const box = document.createElement("div"); box.style.cssText = "margin-top:16px";
  const f = document.createElement("ha-form"), line = document.createElement("div"), ws = m => h.connection.sendMessagePromise({ type: "yadash/art_cache", ...m });
  f.schema = [{ name: "mb", selector: { number: { min: 0, max: 5000, step: 1, mode: "box", unit_of_measurement: "MB" } } }];
  f.computeLabel = () => "Album art cache (whole server)";
  f.computeHelper = () => "Home Assistant keeps album covers on its disk, so every phone and browser loads them fast. When the cache is full, the covers used longest ago go first. 0 turns the cache off. It is saved for all music cards as soon as you leave the field or press Enter, not with this card's Save, and Cancel does not undo it.";
  line.style.cssText = "font-size:12px;color:var(--secondary-text-color);margin:2px 0 0;display:flex;gap:12px;flex-wrap:wrap;align-items:baseline";
  let saved = null, pend = null, note = "";
  const show = r => {
    saved = r.max_mb; pend = null; f.hass = h; f.data = { mb: r.max_mb }; f.disabled = !r.admin;
    line.replaceChildren((note ? note + " " : "") + "Now: " + (r.bytes / 1048576).toFixed(1) + " MB, " + r.files + (r.files === 1 ? " cover" : " covers") + (r.admin ? "" : " (only an administrator can change this)"));
    if (r.admin && r.files) { const a = document.createElement("a"); a.href = "#"; a.textContent = "Clear cache"; a.style.color = "var(--primary-color)"; a.onclick = e => { e.preventDefault(); ws({ clear: true }).then(show).catch(() => {}); }; line.append(a); }
  };
  f.addEventListener("value-changed", e => {   // only remembered while typing: 150 typed with a pause after the 1 must never set 1 MB (the server trims at once)
    e.stopPropagation(); const v = (e.detail.value || {}).mb; if (v === undefined || v === "" || !Number.isFinite(+v)) { pend = null; return; }   // an empty box: nothing to send
    pend = Math.min(5000, Math.max(0, Math.round(+v))); f.data = { mb: pend };
  });
  const send = () => { if (pend === null || pend === saved) return; const mb = pend; pend = null; ws({ mb }).then(r => { note = "Saved for all music cards."; show(r); }).catch(() => {}); };   // on leaving the field or Enter
  f.addEventListener("focusout", send);
  f.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); send(); } });   // Enter saves the size only, not the dialog around it
  box.append(f, line);
  ws({}).then(show).catch(() => box.remove());   // no Sonos cards server part (older version): no section
  return box;
};
// "When the other speakers leave" for YADASH edit mode's player dialog (window.__amcAutoNative(hass, player) -> element | null): saved on the server at once
window.__amcAutoNative = (h, entity) => {
  const ma = h && h.connection && maOfEntity(h, entity); if (!ma) return null;
  const box = document.createElement("div"); box.style.cssText = "margin-top:16px";
  const f = document.createElement("ha-form"); f.hass = h; f.data = { auto_native: "ask" }; f.disabled = true;
  f.schema = [AMC_SCHEMA.flatMap(x => x.schema || [x]).find(x => x.name === "auto_native")];
  f.computeLabel = () => AMC_LABELS.auto_native[0]; f.computeHelper = () => AMC_LABELS.auto_native[1];
  anAsk(h, ma).then(r => { if (!r || !r.available) { box.remove(); return; } f.data = { auto_native: r.mode || "ask" }; f.disabled = !r.admin; }, () => box.remove());   // an older server: no section
  f.addEventListener("value-changed", e => { e.stopPropagation(); const m = (e.detail.value || {}).auto_native; if (!m) return; f.data = { auto_native: m }; anSet(h, ma, m).catch(() => {}); });
  box.append(f); return box;
};
class AdvancedMediaCardEditor extends HTMLElement {
  setConfig(c) { this._c = { ...c }; this._render(); }
  set hass(h) { this._hass = h; if (this._f) this._f.hass = h; this._art(); this._anLoad(); }
  _anLoad() {   // the server's "When the other speakers leave" for this card's Music Assistant player (sonos_cards/auto_native)
    const h = this._hass, c = this._c || {}; if (!h || !h.connection) return;
    const ma = c.ma_entity || maOfEntity(h, c.entity); if (!ma || (this._an && this._an.ma === ma)) return;
    const an = this._an = { ma, available: false, mode: null };
    anAsk(h, ma).then(r => {
      if (this._an !== an || !r || !r.available) return;
      Object.assign(an, { available: true, mode: r.mode || null });
      if (!r.mode && c.auto_native && r.admin) anSet(h, ma, c.auto_native).then(x => { an.mode = x.mode; }).catch(() => {});   // the old card option, once
      this._render();
    }, () => {});
  }
  _art() {   // album art cache part (window.__amcArtCache): under the card fields
    if (this._ab || !this._hass || !this._hass.connection) return;
    this._ab = window.__amcArtCache(this._hass); this.appendChild(this._ab);
  }
  _render() {
    if (!this._f) {
      const f = (this._f = document.createElement("ha-form")); f.schema = AMC_SCHEMA;
      f.computeLabel = x => (AMC_LABELS[x.name] || [x.title || x.name])[0]; f.computeHelper = x => (AMC_LABELS[x.name] || [])[1] || "";
      f.addEventListener("value-changed", e => { e.stopPropagation(); this._changed(e.detail.value || {}); }); this.appendChild(f); if (this._ab) this.appendChild(this._ab);   // the art cache part stays under the card fields
    }
    const c = this._c;
    this._f.data = { ...c, native_entity: typeof c.native === "string" ? c.native : "", native_off: c.native === false, control_entity: c.control_entity || "auto", auto_native: (this._an && this._an.available && this._an.mode) || c.auto_native || "ask", idle_controls: c.idle_controls !== false,
      seek_hold: c.seek_hold ?? 350, seek_hint: typeof c.seek_hint === "string" ? c.seek_hint : "", seek_hint_off: c.seek_hint === false, tv_icon: c.tv_icon || "soundbar", idle_art: c.idle_art || "", show_fav: c.show_fav !== false, show_source: c.show_source !== false, source_pos: c.source_pos || "top" };
    if (this._hass) this._f.hass = this._hass;
  }
  _changed(v) {
    const c = this._c, out = { ...c, type: c.type || "custom:advanced-media-card" }, empty = x => x === undefined || x === "" || x === null || x === false || (Array.isArray(x) && !x.length) || (typeof x === "object" && !Array.isArray(x) && !Object.keys(x).length);
    AMC_FIELDS.forEach(k => { const x = v[k]; if (empty(x)) delete out[k]; else out[k] = x; });
    if (v.native_off) out.native = false; else if (v.native_entity) out.native = v.native_entity; else delete out.native;
    for (const [k, d] of [["control_entity", "auto"], ["auto_native", "ask"], ["seek_hold", 350], ["tv_icon", "soundbar"], ["source_pos", "top"]]) if (out[k] === d && !(k in c)) delete out[k];
    if (v.seek_hint_off) out.seek_hint = false;
    const an = this._an; if (an && an.available) {   // saved on the server at once (not in the card): the server moves the music for Move at once
      const m = v.auto_native || "ask"; if (m !== (an.mode || c.auto_native || "ask")) { an.mode = m; anSet(this._hass, an.ma, m).catch(() => {}); }
      delete out.auto_native;
    }
    if (v.idle_controls === false) out.idle_controls = false; else delete out.idle_controls;
    if (v.show_fav === false) out.show_fav = false; else delete out.show_fav;
    if (v.show_source === false) out.show_source = false; else delete out.show_source;
    this._c = out; this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: out }, bubbles: true, composed: true }));
  }
}
if (!customElements.get("advanced-media-card-editor")) customElements.define("advanced-media-card-editor", AdvancedMediaCardEditor);

if (!customElements.get("sonos-player")) customElements.define("sonos-player", class extends AdvancedMediaCard {});   // old card type name: existing dashboards keep working
window.customCards = window.customCards || [];
window.customCards.push({ type: "advanced-media-card", name: "Advanced media card", description: "Media player card for Music Assistant players (Sonos, HomePod ...) and plain players (TV, Apple TV)" });
