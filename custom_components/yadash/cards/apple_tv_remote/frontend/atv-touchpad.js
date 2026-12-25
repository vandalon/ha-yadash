/* atv-touchpad: touchpad remote card for an Apple TV (core "Apple TV" integration).
   type: custom:atv-touchpad
   entity: media_player.living_room_apple_tv   # required: the Apple TV media player (its remote entity is found automatically)
   sources: true                     # a tile per app the Apple TV reports (source_list; the last list is kept while it is off); false hides them
   hide_sources: [App Store]         # app names to leave out
   source_order: [Netflix, YouTube]  # show ONLY these tiles, in this order; empty = all apps
   source_style: tiles               # tiles (icon + name) or chips (name only)
   source_colors: true               # brand colour for known apps, a stable own colour for every other app; false = neutral
   source_rows: 1                    # lines of tiles; more tiles than fit (tiles_across x lines) go on pages: the first ones in view, a swipe moves one page; 0 = as many lines as needed
   source_icons:                     # optional: icon (and colour) per app name, overrides the built-in recognition
     Plex: mdi:plex
     My app: { icon: mdi:rocket, color: "#107c10" }
   source_names: {}                  # your own name per app tile, app name -> name (set in the YAML / visual editor only)
   app_switcher: true                # button: double-press of the TV/home key (app switcher)
   settings_button: true             # a cogwheel on the pad with quick settings (swipe sensitivity, circle speed, skip seconds, volume hold, haptics, which apps show), saved in the card config
   skip_seconds: 10                  # player buttons: seconds per skip
   volume_entity: media_player.x     # optional: the media player for volume (soundbar, TV): its volume shows in the volume slider
   volume_slider: true               # one volume button that opens a full-screen volume slider (needs a volume level). Default: on when volume_entity is set, else the - / + buttons
   volume_repeat: true               # hold volume - / + to keep stepping the volume until you let go (only with mute_hold off)
   volume_repeat_delay: 400          # volume hold: ms before the repeat starts
   volume_repeat_ms: 200             # volume hold: ms between two repeats
   volume_repeat_steps: 1            # volume hold: volume key presses per repeat (bigger jumps)
   mute_hold: false                  # hold volume down = mute, as the mute button (then neither volume button repeats)
   mute_button: true                 # a mute button in the volume row (mutes the Apple TV, or mute_entity when set)
   mute_entity: media_player.x       # optional: what mute acts on: a media player (soundbar, TV: mute toggles), a remote (sends mute_command), a button / script (pressed / run)
                                     # or a switch / input_boolean (toggled). Empty = the Apple TV: the Siri Remote's mute key (needs the integration)
   mute_command: mute                # with a remote as mute_entity: the command it sends (for example KEY_MUTE, MUTE)
   volume_row: bottom                # bottom: the volume row is the last row; top: it sits just above the touchpad
   nav_order: [back, home, play]     # order of the back, TV / Home and play / pause buttons
   button_rows:                      # which button sits in which row (cogwheel and card editor: "Button rows"); a button you leave out is not shown. "pad" = the touchpad. Not set = the standard rows
     - pad                           #   buttons: power back home play | vdown vol (volume slider) mute vup switcher; replaces volume_row, nav_order and power_position
     - [power, back, home, play]
     - [vdown, vol, mute, vup, switcher]
   power_position: top               # top: power is the first button of the top row; bottom: the last of the volume row, in place of the app switcher
   volume: true                      # volume - / + buttons (Apple TV controls the TV or soundbar it is set up for)
   keyboard: true                    # keyboard button on the pad; the text box also opens by itself when a text field has focus
   keyboard_sensor: binary_sensor.x  # optional: the "Keyboard focus" sensor (found automatically)
   remote: remote.x                  # optional: the remote entity (found automatically)
   swipe_hold: true                  # swipe sideways and keep the finger down: the arrow key is held until you lift (fast forward / rewind, like holding the ring of the Siri Remote). Not while Seek is on
   hold_swipe: 30                    # swipe and hold: px of sideways movement after which resting the finger starts the hold
   swipe_hold_ms: 300                # swipe and hold: ms the finger has to rest before the hold starts
   hold_notch: 40                    # swipe and hold: px the finger moves outward / inward for one step faster / slower
   hold_profiles: {}                 # swipe and hold: what a step means per app, app name -> cycle | smooth | step | hold. Built in: TV: cycle, YouTube: smooth, Netflix: step; other apps: hold
   idle_paused_apps: [Netflix]       # apps that report "idle" while a video is paused: the card treats that as paused (play button, scrubbing)
   screen_corners: true              # on a phone with rounded screen corners (iOS), the bottom button row's outer corners follow the screen's curve when the row sits in them
   screen_radius: {}                 # the screen's corner radius in px: one number for all, or per screen size {"402x874": 62}; default: built in per iPhone screen size (the cogwheel slider sets it for the phone you use)
   show_time: true                   # the video's time (position / length) at the top of the touchpad, while the app reports them
   progress_bar: true                # a progress bar between the touchpad and the buttons below it, only while the app reports a real position and
                                     # length (drag it to jump there); hidden in apps that do not (YouTube, Netflix) or that ignore the jump
   player_buttons: false             # a row of player buttons at the bottom of the pad: 10 s back, info, 10 s forward (makes the pad taller). Needs the integration
   stock_tiles: /local/app-logos/tvos   # app tiles: folder (in your config's www) with whole-tile images for Apple's own apps (Apple-TV.svg, Music.svg, Photos.svg ...); used when the file is there; false = off
   apple_app_icons: false            # app tiles: Apple's own apps with an iPhone version (TV, Music, Podcasts, Fitness, Photos) show that square iPhone icon; off = the card's colour plate (or your own image in source_icons)
   app_names: true                   # app tiles: show the app's name under the tile (false = icons only)
   tiles_across: 4                   # app tiles (tvOS shape): this many fill the card's width; more scroll sideways
   side_padding: 12                  # px of space at the card's left and right edge (0 = edge to edge)
   top_padding: 12                   # px of space above the first row
   bottom_padding: 12                # px of space below the last row (with screen_corners: as much as at the sides makes the corner curve concentric)
   app_icons: true                   # app tiles: the real icon of App Store apps (looked up by the integration on Apple's App Store) and colour plates for Apple's own apps; false = plain symbols
   logo_text: ''                     # a word after the Apple logo on the pad, for example tv
   circle_scrub: true                # go round with your finger on the pad to scrub: clockwise = forward, as long as you keep turning (a ring round the logo shows it is on). Needs the integration
   ring_hold: 350                    # circle: ms the finger rests before circling to use the jog ring of Apple's player (the Apple TV app); a circle drawn right away is a sideways swipe
   ring_resume: true                 # circle: letting go after the jog ring plays the video again
   ring_pause: true                  # circle: holding for the jog ring pauses a playing video first
   circle_native_apps: []            # circle: apps where even a plain circle uses the jog ring (* = every app)
   circle_turn: 1000                 # circle: in those other apps, the swipe distance of one turn (1000 = across the whole touch surface)
   circle_accel: 1                   # circle: in those other apps a fast turn scrubs further than a slow one (1 = proportional to speed, up to 3x; 0 = off)
   circle_sweep_apps: [Netflix]      # circle: apps that ignore short quick swipes; there the circle becomes calm swipes from edge to edge with a pause between (* = every app)
   circle_turn_apps: {}              # circle: circle_turn per app, app name -> units per turn. Built in: Netflix: 2700
   circle_speed: 1                   # circle: speed multiplier (also under the cogwheel); circle_speed_apps: {} the same per app, app name -> multiplier
   circle_accel_apps: {}             # circle: circle_accel per app, app name -> value (also under the cogwheel)
   swipe_sensitivity: 1              # swipes: multiplier (also under the cogwheel); 2 = half the swipe distance per step
   swipe_slow: 96                    # px of dragging per item when you swipe slowly
   swipe_fast: 22                    # px per item when you swipe fast
   command_gap: 140                  # ms between two pad commands (the Apple TV drops commands that arrive faster)
   haptics: true                     # buzz on taps (HA app haptic event / navigator.vibrate)
   keep_screen_on: true              # phone/tablet screen stays on while the card is shown and the device is on (Screen Wake Lock)
   style: card                       # card | flat (no border / shadow) | transparent (no background, see-through buttons: blends into a pop-up)
   height: auto                      # auto (default) = content-sized; or any CSS height (70vh, 100%): the pad then takes the spare space
   pad_ratio: 1.3                    # touchpad width : height when height is auto
   Swipe = arrow keys (keeps repeating while you drag), tap anywhere = select.
   Power: short press = control centre (the TV key held for 1 s), long press = sleep. The Apple TV has no mute key: mute (mute_button / mute_hold) sends the Siri Remote's mute key, or mutes mute_entity. */
// Built-in recognition of apps by name (first hit wins, English and Dutch names). Everything else gets a neutral icon.
// MDI 7 dropped several brand icons (AirPlay, Amazon), so AirPlay is an inline path; everything else is a built-in mdi icon.
const AIRPLAY = "M6,22H18L12,16M21,3H3A2,2 0 0,0 1,5V17A2,2 0 0,0 3,19H7V17H3V5H21V17H17V19H21A2,2 0 0,0 23,17V5A2,2 0 0,0 21,3Z";
const KNOWN = [   // [name regex, mdi icon, colour (null = own palette colour), optional inline svg path]
  [/netflix/i, "mdi:netflix", "#e50914"], [/youtube/i, "mdi:youtube", "#ff0000"], [/spotify/i, "mdi:spotify", "#1db954"],
  [/prime|amazon/i, "mdi:play-box", "#00a8e1"], [/disney/i, "mdi:castle", "#3b6cf0"], [/hbo|\bmax\b/i, "mdi:movie-open", "#8b5cf6"],
  [/^tv$|apple\s*tv|^atv$/i, "mdi:apple", "#a2aaad"], [/airplay/i, "mdi:cast", "#2a6df4", AIRPLAY],
  [/twitch/i, "mdi:twitch", "#9146ff"], [/plex/i, "mdi:plex", "#e5a00d"], [/kodi/i, "mdi:kodi", "#17b2e7"], [/steam/i, "mdi:steam", "#66c0f4"],
  [/music|muziek/i, "mdi:music", "#fa2d48"], [/podcast/i, "mdi:podcast", "#9b59d0"], [/photo|foto/i, "mdi:image-multiple", "#f5a623"],
  [/app\s*store/i, "mdi:store", "#1c8ef9"], [/arcade/i, "mdi:gamepad-variant", "#ff4f81"], [/setting|instelling/i, "mdi:cog", null],
  [/computer/i, "mdi:laptop", null], [/facetime/i, "mdi:video", "#34c759"], [/^(search|zoek)/i, "mdi:magnify", null],
  [/fitness|conditie/i, "mdi:run", "#b4e50d"], [/npo|nos\b|rtl|kijk|videoland|ziggo|\bard\b|zdf|arte|bbc|itv|channel\s*4|viki|f1/i, "mdi:television-play", null],
  [/game|spel/i, "mdi:controller", null], [/browser|web|safari/i, "mdi:web", null],
];
// Apps without a brand colour get their own stable colour from this palette (same name = same colour; neighbours never share one).
// Card look (option style): card = normal HA card; flat = no border / shadow; transparent = no card background either, with see-through
// controls so the card blends into a pop-up or blurred background. --rs = control surface; a theme or card_mod can set --remote-surface.
const cardStyle = c => ["card", "flat", "transparent"].includes(c.style) ? c.style : (c.show_border === false ? "flat" : "card");   // show_border: false = legacy flat
const STYLE_CSS = {
  card: "--rs:var(--remote-surface,var(--secondary-background-color));",
  flat: "border:none !important;box-shadow:none !important;--ha-card-border-width:0px;--rs:var(--remote-surface,var(--secondary-background-color));",
  transparent: "background:none !important;border:none !important;box-shadow:none !important;border-radius:0 !important;--ha-card-border-width:0px;-webkit-backdrop-filter:none;backdrop-filter:none;--rs:var(--remote-surface,rgba(127,127,127,.14));",
};
const PALETTE = ["#ef5350", "#ff7043", "#ffa726", "#ffca28", "#9ccc65", "#26a69a", "#26c6da", "#42a5f5", "#5c6bc0", "#7e57c2", "#ab47bc", "#ec407a"];
const hash = n => { let h = 5381; for (const ch of n) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0; return h; };
const norm = n => String(n == null ? "" : n).replace(/ /g, " ").replace(/\s+/g, " ").trim();   // app names may contain non-breaking spaces
const APPLE_APPS = /^(tv|apple\s*tv|music|muziek|podcasts?|photos?|foto['’‘`]?s|app\s*store|arcade|settings|instellingen|computers|search|zoek(en)?|fitness|conditie|facetime|tv-aanbieder|tv provider)$/i;   // Apple's own apps: not in the App Store, so no real icon to fetch
// Your own logos, built in: app name -> { image: "/local/...", color }. Filled by scripts/atv_logos.py (only paths: the images stay in your
// config's www folder). source_icons in a card still wins over these; these win over the built-in symbols and the App Store icons.
const OWN_LOGOS = {
  // atv-logos:start
  // atv-logos:end
};
// Whole-tile images for Apple's own apps, used by default when you have them: file names in the stock_tiles folder of your config's www
// (default /local/app-logos/tvos). The card ships only these names, no images; a missing file falls back to the card's own tile.
// [app name (English / Dutch, the fallback), file, app ID]: matched first by the app's ID, which is the same in every language of the Apple TV
const STOCK_TILES = [[/^(tv|apple\s*tv\+?)$/i, "Apple-TV.svg", /^com\.apple\.TVWatchList$/i], [/^(music|muziek)$/i, "Music.svg", /^com\.apple\.TVMusic$/i],
  [/^(photos?|foto['’‘`]?s)$/i, "Photos.svg", /^com\.apple\.TVPhotos$/i], [/^(apple\s*)?arcade$/i, "Apple-Arcade.svg", /^com\.apple\.(TV)?Arcade$/i],
  [/^(fitness|conditie)$/i, "Fitness.svg", /^com\.apple\.(TV)?Fitness$/i], [/^app\s*store$/i, "App-Store.svg", /^com\.apple\.TVAppStore$/i],
  [/^podcasts?$/i, "Podcasts.svg", /^com\.apple\.(TV)?podcasts$/i], [/^facetime$/i, "FaceTime.svg", /^com\.apple\.(TV)?facetime$/i],
  [/^(settings|instellingen)$/i, "Settings.svg", /^com\.apple\.TVSettings$/i], [/^(search|zoek(en)?)$/i, "Search.svg", /^com\.apple\.TVSearch$/i],
  [/^(apple\s*music\s*)?(sing|zing)$/i, "Apple-Music-Sing.svg", /^com\.apple\.\w*sing\w*$/i], [/^(computers|home\s*sharing|thuisdeling)$/i, "Home-Sharing.svg", /^com\.apple\.TVHomeSharing$/i]];
// Embedded stock tiles: file name (as in STOCK_TILES) -> image (a URL served by this integration from frontend/stock/, loaded only when a tile shows; or a data URI). Empty in the repository; scripts/atv_logos.py --embed-stock fills it
// from a folder, so the tiles ship inside the card and are the default for everyone who installs that build. Wins over the stock_tiles folder.
const STOCK_EMBED = {
  // atv-stock:start
  "Apple-TV.svg": "/apple_tv_remote/stock/Apple-TV.svg",
  "Music.svg": "/apple_tv_remote/stock/Music.svg",
  "Photos.svg": "/apple_tv_remote/stock/Photos.svg",
  "Apple-Arcade.svg": "/apple_tv_remote/stock/Apple-Arcade.svg",
  "Fitness.svg": "/apple_tv_remote/stock/Fitness.svg",
  "App-Store.svg": "/apple_tv_remote/stock/App-Store.svg",
  "Podcasts.svg": "/apple_tv_remote/stock/Podcasts.svg",
  "FaceTime.svg": "/apple_tv_remote/stock/FaceTime.svg",
  "Settings.svg": "/apple_tv_remote/stock/Settings.svg",
  "Search.svg": "/apple_tv_remote/stock/Search.svg",
  "Apple-Music-Sing.svg": "/apple_tv_remote/stock/Apple-Music-Sing.svg",
  "Home-Sharing.svg": "/apple_tv_remote/stock/Home-Sharing.svg",
  // atv-stock:end
};
const iconFor = (name, over, dir, id) => {
  const same = (x, y) => norm(x).toLowerCase().replace(/[’‘`]/g, "'") === norm(y).toLowerCase().replace(/[’‘`]/g, "'"), ok = over && Object.keys(over).find(x => same(x, name)), o = ok && over[ok];   // same match as the tiles (Foto's / Foto’s)
  const img = v => typeof v === "string" && /^(\/|https?:\/\/|data:image\/)/.test(v);   // an image of your own: /local/... or a URL
  if (o) return typeof o === "string" ? (img(o) ? { icon: "mdi:application-outline", color: null, image: o } : { icon: o, color: null }) : { icon: o.icon || "mdi:application-outline", color: o.color || null, image: img(o.image) ? o.image : null, fill: o.fill === true };
  const lk = Object.keys(OWN_LOGOS).find(x => same(x, name)), lg = lk && OWN_LOGOS[lk], kn = KNOWN.find(([re]) => re.test(name));
  if (lg && img(lg.image)) return { icon: kn ? kn[1] : "mdi:application-outline", color: lg.color || null, image: lg.image, fill: lg.fill === true };
  const st = dir && ((id && STOCK_TILES.find(t => t[2].test(id))) || STOCK_TILES.find(([re]) => re.test(norm(name))));   // by ID (any language), else by name
  if (st) return { icon: kn ? kn[1] : "mdi:application-outline", color: kn ? kn[2] : null, image: (/^(\/|data:[^,]+,.{16})/.test(STOCK_EMBED[st[1]] || "") && STOCK_EMBED[st[1]]) || dir.replace(/\/+$/, "") + "/" + st[1], fill: true, stock: true };
  const k = kn;
  return k ? { icon: k[1], color: k[2], path: k[3] } : { icon: "mdi:application-outline", color: null };
};
// A touch that lands on the drawn ring: circle or straight swipe? "wait" (not clear yet), "circle" or "swipe".
// First RING_ZONE.first px: a move mostly towards / away from the ring's centre is a swipe. Then, until the finger has gone RING_ZONE.decide rad
// round the centre (or RING_ZONE.far px): leaving the ring's radius by RING_ZONE.off is a swipe; at the end the path has to bend with the ring
// (a circle's chord turns about half as far as it goes round, a straight line not at all: at least RING_ZONE.follow of the way round).
const RING_ZONE = { first: 8, radial: 0.8, decide: 0.4, far: 70, off: 0.25, follow: 0.22 };
function ringZone(circ, el, sx, sy, x, y) {
  let z = circ.rz;
  if (!z) { const rw = el.querySelector(".ringw").getBoundingClientRect(), cx = rw.left + rw.width / 2, cy = rw.top + rw.height / 2; z = circ.rz = { cx, cy, a0: Math.atan2(sy - cy, sx - cx), r0: Math.hypot(sx - cx, sy - cy) || 1, p1: null }; }
  const wrap = d => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
  const dist = Math.hypot(x - sx, y - sy);
  if (!z.p1) {
    if (dist < RING_ZONE.first) return "wait";
    const ux = sx - z.cx, uy = sy - z.cy, mx = x - sx, my = y - sy, rad = Math.abs((mx * ux + my * uy) / z.r0), tan = Math.abs((mx * uy - my * ux) / z.r0);
    if (rad > RING_ZONE.radial * tan) return "swipe";   // towards or away from the centre
    z.p1 = [x, y]; z.h1 = Math.atan2(y - sy, x - sx); return "wait";
  }
  if (Math.abs(Math.hypot(x - z.cx, y - z.cy) / z.r0 - 1) > RING_ZONE.off) return "swipe";   // left the ring
  const round = wrap(Math.atan2(y - z.cy, x - z.cx) - z.a0);
  if (Math.abs(round) < RING_ZONE.decide && dist < RING_ZONE.far) return "wait";
  if (Math.hypot(x - z.p1[0], y - z.p1[1]) < 8) return "swipe";
  const turn = wrap(Math.atan2(y - z.p1[1], x - z.p1[0]) - z.h1);
  z.round = round;
  return Math.sign(turn) === Math.sign(round) && Math.abs(turn) >= RING_ZONE.follow * Math.abs(round) ? "circle" : "swipe";
}
const BAR_LIVE = 300;   // progress bar: ms between the jumps the TV makes while you drag
// Swipe step in px for a finger speed in px/ms: slow = one item per `slow` px, fast = one item every `fast` px.
const stepFor = (v, slow, fast) => Math.max(fast, slow - (slow - fast) * Math.min(1, v));
// The tiles: every app the Apple TV lists (names cleaned of non-breaking spaces; `raw` is what select_source needs).
// A non-empty `source_order` shows only those tiles, in that order; empty = all, in the order the Apple TV gives.
const appLabel = (c, n) => { const m = c.source_names || {}, k = Object.keys(m).find(x => norm(x).toLowerCase() === n.toLowerCase()); return k && String(m[k]).trim() ? String(m[k]).trim() : n; };   // source_names: your own name for an app tile
const stableJson = v => JSON.stringify(v, (k, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, y) => (o[y] = x[y], o), {}) : x);   // JSON with sorted keys (to compare options)
// The Apple TV reports no apps while it is off / asleep / not connected: keep showing the last list it gave (per entity, in this browser); a tile wakes it first
function sourceList(st) {
  const id = st && st.entity_id, l = st && Array.isArray(st.attributes.source_list) ? st.attributes.source_list : [];
  try {
    const k = "atvSources:" + id;
    if (l.length) { const v = JSON.stringify(l); if (id && localStorage.getItem(k) !== v) localStorage.setItem(k, v); return l; }
    const c = id ? JSON.parse(localStorage.getItem(k) || "null") : null; return Array.isArray(c) ? c : [];
  } catch (e) { return l; }
}
function buildItems(c, st) {
  const list = c.sources !== false ? sourceList(st) : [];
  const hide = (c.hide_sources || []).map(x => norm(x).toLowerCase()), seen = new Set(), items = [];
  list.forEach(raw => { const name = norm(raw), k = name.toLowerCase(); if (!name || seen.has(k) || hide.includes(k)) return; seen.add(k); items.push({ name, raw }); });
  const order = (Array.isArray(c.source_order) ? c.source_order : []).map(x => norm(x).toLowerCase()).filter(Boolean);
  const base = order.length ? order.map(o => items.find(i => i.name.toLowerCase() === o)).filter(Boolean) : items;
  const ap = c._appPrefs; if (!ap) return base;
  // quick settings (per browser): apps shown / hidden and their order, on top of hide_sources / source_order
  const all = [], seen2 = new Set(); list.forEach(raw => { const name = norm(raw), k = name.toLowerCase(); if (name && !seen2.has(k)) { seen2.add(k); all.push({ name, raw }); } });
  const shown = new Set(base.map(i => i.name.toLowerCase())), vis = i => { const k = i.name.toLowerCase(); return ap.apps[k] === true || (ap.apps[k] !== false && shown.has(k)); };
  const rank = i => { const k = i.name.toLowerCase(), a = ap.order.indexOf(k), b = base.findIndex(x => x.name.toLowerCase() === k); return a >= 0 ? a : ap.order.length + (b >= 0 ? b : base.length + all.indexOf(i)); };
  return all.filter(vis).sort((x, y) => rank(x) - rank(y));
}
// Seeking: the live position of a media player (media_position is a snapshot, so it is advanced while playing).
const posNow = (st, now) => {
  const a = st && st.attributes || {}; if (typeof a.media_position !== "number") return null;
  const t = a.media_position_updated_at ? Date.parse(a.media_position_updated_at) : NaN;
  return st.state === "playing" && Number.isFinite(t) ? a.media_position + Math.max(0, (now - t) / 1000) : a.media_position;
};
const fmtT = sec => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0"); };
// Circular scrubbing (circle_scrub): a finger that goes round on the pad scrubs, clockwise = forward, as long as it keeps turning. The tracker follows the
// direction the finger moves in: a straight swipe keeps its direction, a circle keeps changing it the same way. `turn` = how far the direction turned
// over the last stretch of the path (radians, clockwise positive); once the gesture is a circle, `total` = how far it has turned since.
const CIRCLE = { sample: 8, sharp: 1.2, window: 600, hint: 0.5, start: 1.6, back: 0.3, late: 500 };   // late: ms after touching down by which a circle has to have started bending (hint), else the swipe stays a swipe   // px between samples; a bend sharper than this (rad) is a reversal, not a curve; px of path looked back on; turn that holds back arrow keys; turn that makes it a circle
function circleTrack(t, x, y) {   // t: the tracker (start with { x, y }); returns it
  const dx = x - t.x, dy = y - t.y, d = Math.hypot(dx, dy);
  if (d < CIRCLE.sample) return t;
  const h = Math.atan2(dy, dx); t.x = x; t.y = y;
  if (t.h !== undefined) {
    let dh = h - t.h; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
    if (Math.abs(dh) > CIRCLE.sharp) { if (!t.on) { t.seg = []; t.turn = 0; } }   // turned around on the spot: the path starts again (a circle that is running just carries on from the new direction)
    else if (t.on) t.total += dh;
    else {
      (t.seg = t.seg || []).push([d, dh]);
      let len = 0, i = t.seg.length; t.turn = 0;
      while (i > 0 && len < CIRCLE.window) { i--; len += t.seg[i][0]; t.turn += t.seg[i][1]; }
      t.seg = t.seg.slice(i);
      if (Math.abs(t.turn) >= CIRCLE.start) { t.on = true; t.total = 0; t.at = h - Math.sign(t.turn) * Math.PI / 2; }   // at = where on its circle the finger is (angle, 0 = right-hand side)
    }
  }
  t.h = h; return t;
}
// The pad's logo: the Apple logo (MDI apple), optionally with a word after it (logo_text), drawn as one SVG so the word sits on the apple's baseline
// on every device. Without a word the view is centred on the apple's visual centre (the leaf makes its box sit higher than its body).
const APPLE_PATH = "M18.71,19.5C17.88,20.74 17,21.95 15.66,21.97C14.32,22 13.89,21.18 12.37,21.18C10.84,21.18 10.37,21.95 9.1,22C7.79,22.05 6.8,20.68 5.96,19.47C4.25,17 2.94,12.45 4.7,9.39C5.57,7.87 7.13,6.91 8.82,6.88C10.1,6.86 11.32,7.75 12.11,7.75C12.89,7.75 14.37,6.68 15.92,6.84C16.57,6.87 18.39,7.1 19.56,8.82C19.47,8.88 17.39,10.1 17.41,12.63C17.44,15.65 20.06,16.66 20.09,16.67C20.06,16.74 19.67,18.11 18.71,19.5M13,3.5C13.73,2.67 14.94,2.04 15.94,2C16.07,3.17 15.6,4.35 14.9,5.19C14.21,6.04 13.07,6.7 11.95,6.61C11.8,5.46 12.36,4.26 13,3.5Z";
const TV_WORD = '<path d="M24.9 4.3V18Q24.9 20.55 27.5 20.55H29.4M21.6 9.2H29.4" fill="none" stroke="currentColor" stroke-width="3"/><path d="M31.2 7.7H34.8L37.45 16.4L40.1 7.7H43.7L39.15 21.8H35.75Z" fill="currentColor"/>';   // "tv" as shapes (no font: the same on every device), measured on the Apple TV wordmark
function logoSvg(svg, text) {
  const tv = /^tv$/i.test(String(text)), n = String(text).length, w = tv ? 20.4 : 11.6 * n;   // other words: SVG text squeezed or stretched to 11.6 apple units per letter (24 = the apple's box)
  svg.classList.toggle("txt", !!n);
  svg.setAttribute("viewBox", n ? `3.4 1.5 ${20.4 + w} 22` : "-0.26 1.72 24 24");
  svg.innerHTML = `<path fill="currentColor" d="${APPLE_PATH}"/>` + (tv ? TV_WORD : n ? `<text x="22" y="22.05" font-size="21.5" font-weight="600" font-family="-apple-system,system-ui,'Helvetica Neue',Arial,sans-serif" textLength="${w}" lengthAdjust="spacingAndGlyphs" fill="currentColor"></text>` : "");
  if (n && !tv) svg.querySelector("text").textContent = text;
}

// Screen corner radius (pt = CSS px) per iPhone screen size ("short x long side", "@density" where two models share a size). A page cannot
// read the model or its corner radius, but the screen size tells the family. Approximate; the cogwheel slider corrects it per screen size.
const SCREEN_RADII = { "375x812": 41, "414x896@2": 41.5, "414x896@3": 39, "390x844": 47.33, "428x926": 53.33, "393x852": 55, "430x932": 55, "402x874": 62, "440x956": 62 };
const screenKey = () => { const a = Math.round(Math.min(screen.width, screen.height)), b = Math.round(Math.max(screen.width, screen.height)); return a + "x" + b; };
// Apple's continuous ("squircle") corner of radius 1, as UIKit draws it: three cubic Beziers from the side to the bottom edge.
// Each point is [distance up from the corner along the side, distance along the bottom].
const CONT = [
  [[1.52866483, 0], [1.08849296, 0], [0.86840694, 0], [0.63149379, 0.07491139]],
  [[0.63149379, 0.07491139], [0.37282383, 0.16905956], [0.16905956, 0.37282383], [0.07491139, 0.63149379]],
  [[0.07491139, 0.63149379], [0, 0.86840694], [0, 1.08849296], [0, 1.52866483]]];
// Button rows (button_rows): which button sits in which row. Shared by the cogwheel and the card editor: drag the buttons
// drag it to another place in its row, into another row, between rows (a row of its own) or into "Not shown" (hidden). "pad" is the touchpad.
const BTN_ROWS = { power: ["mdi:power", "Power"], back: ["mdi:chevron-left", "Back"], home: ["mdi:television", "TV / Home"], play: ["mdi:play-pause", "Play / pause"],
  vdown: ["mdi:volume-minus", "Volume down"], vol: ["mdi:volume-high", "Volume slider"], mute: ["mdi:volume-mute", "Mute"], vup: ["mdi:volume-plus", "Volume up"], switcher: ["mdi:card-multiple-outline", "App switcher"], pad: ["mdi:gesture-swipe", "Touchpad"] };
const DEFAULT_ROWS = ["pad", ["power", "back", "home", "play"], ["vdown", "vol", "mute", "vup", "switcher"]];
function btnMeta(slider) {   // the buttons the card can show: the volume slider button or volume - / +, by the volume_slider setting
  const m = { ...BTN_ROWS }; if (slider) { delete m.vdown; delete m.vup; } else delete m.vol; return m;
}
function rowsOf(c) {   // the rows the card shows now (from volume_row, nav_order and power_position): where the button rows editor starts
  const pb = c.power_position === "bottom", nav = [].concat(c.nav_order || ["back", "home", "play"]).join(",").split(",").map(k => k.trim()).filter(k => ["back", "home", "play"].includes(k));
  ["back", "home", "play"].forEach(k => { if (!nav.includes(k)) nav.push(k); });
  const a = (pb ? [] : ["power"]).concat(nav), b = ["vdown", "vol", "mute", "vup", pb ? "power" : "switcher"];
  return c.volume_row === "top" ? [b, "pad", a] : ["pad", a, b];
}
// Press-and-hold drag for the settings. A finger must rest 300 ms before an item lifts, so a swipe over the settings only scrolls them; a mouse starts after a small move.
// Every listener sits on the window and lives for one gesture only. Once lifted, the moves are stopped there (the pop-up / page behind never hears them) and touchmove is cancelled (no native scroll).
// o = { cap: element that keeps the pointer, buzz, lift(pt), move(pt), end(ok) }; touch-action on the handle must allow panning (pan-y), the cancelled touchmove stops it after the lift.
const hbuzz = () => { try { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); } catch (x) {} try { navigator.vibrate && navigator.vibrate(8); } catch (x) {} };
function holdDrag(e, o) {
  const pid = e.pointerId, touch = e.pointerType !== "mouse", x0 = e.clientX, y0 = e.clientY; let pt = { clientX: x0, clientY: y0 }, up = false, done = false, hold = 0;
  const lift = () => { if (up || done) return; up = true; clearTimeout(hold); try { o.cap && o.cap.setPointerCapture(pid); } catch (x) {} (o.buzz || hbuzz)(); o.lift && o.lift(pt); o.move(pt); };
  const onMove = ev => {
    if (ev.pointerId !== pid) return; pt = { clientX: ev.clientX, clientY: ev.clientY };
    if (!up) { if (!touch && !ev.buttons) { end(false); return; } if (Math.hypot(pt.clientX - x0, pt.clientY - y0) < 8) return; if (touch) { end(false); return; } lift(); }   // a finger that moved before the hold is a scroll of the settings: hands off
    else o.move(pt);
    ev.stopPropagation();
  };
  const onTouch = ev => { if (!up) return; ev.stopPropagation(); if (ev.cancelable) ev.preventDefault(); };
  const onUp = ev => { if (ev.pointerId === pid) end(true); }, onCancel = ev => { if (ev.pointerId === pid) end(false); }, onKey = ev => { if (ev.key === "Escape" && up) { ev.stopPropagation(); end(false); } }, onMenu = ev => ev.preventDefault();
  const end = ok => {
    if (done) return; done = true; clearTimeout(hold);
    window.removeEventListener("pointermove", onMove, true); window.removeEventListener("touchmove", onTouch, true); window.removeEventListener("pointerup", onUp, true); window.removeEventListener("pointercancel", onCancel, true); window.removeEventListener("keydown", onKey, true); window.removeEventListener("contextmenu", onMenu, true);
    try { o.cap && o.cap.releasePointerCapture(pid); } catch (x) {}
    if (up) o.end(ok);
  };
  window.addEventListener("pointermove", onMove, { capture: true, passive: false }); window.addEventListener("touchmove", onTouch, { capture: true, passive: false });   // added on the press, before the touchstart, so the browser knows a touchmove may be cancelled
  window.addEventListener("pointerup", onUp, true); window.addEventListener("pointercancel", onCancel, true); window.addEventListener("keydown", onKey, true); window.addEventListener("contextmenu", onMenu, true);
  if (touch) hold = setTimeout(lift, 300);
}
function rowsEditor(host, layout, def, meta, onChange, st, buzz) {
  const copy = l => l.map(r => Array.isArray(r) ? r.slice() : r);
  let L = copy(layout);
  const at = k => { for (let i = 0; i < L.length; i++) if (Array.isArray(L[i]) && L[i].includes(k)) return true; return false; };
  const done = () => { L = L.filter(r => r === "pad" || r.length); if (!L.includes("pad")) L.unshift("pad"); const sc = scroller(), top = sc ? sc.scrollTop : 0; onChange(copy(L)); draw(); if (sc) { sc.scrollTop = top; requestAnimationFrame(() => { sc.scrollTop = top; }); } };   // saving the layout must not make the page jump
  const scroller = () => { let n = host; while (n) { if (n.nodeType === 1 && n.scrollHeight > n.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) return n; n = n.parentElement || (n.getRootNode && n.getRootNode().host) || null; } return null; };
  const target = (bre, x, y, k) => {   // where the pointer is: { hide } the "Not shown" box, { row, idx } inside a row, { gap } between rows
    const all = s => [...bre.querySelectorAll(s)], inside = b => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
    if (k !== "pad") {
      const pl = bre.querySelector(".pool"); if (inside(pl.getBoundingClientRect())) return { hide: 1, el: pl };
      for (const r of all(".rr:not(.pool)")) if (!r.querySelector('[data-k="pad"]') && inside(r.getBoundingClientRect())) {
        let idx = 0; r.querySelectorAll(".ch:not(.drag)").forEach(c => { const cb = c.getBoundingClientRect(); if (x > cb.left + cb.width / 2) idx++; });
        return { row: r, idx };
      }
    }
    let best = null, bd = 1e9; all(".gp").forEach(g => { const b = g.getBoundingClientRect(), d = Math.abs(y - (b.top + b.height / 2)); if (d < bd) { bd = d; best = g; } });
    return best && (k === "pad" || bd <= 14) ? { gap: best } : null;
  };
  const draw = () => {
    const sc = scroller(), top = sc ? sc.scrollTop : 0; host.style.minHeight = host.offsetHeight + "px";   // a redraw must not make the page jump
    const pool = Object.keys(meta).filter(k => k !== "pad" && !at(k));
    const chip = k => `<button class="ch${k === "pad" ? " pd" : ""}" data-k="${k}" title="${meta[k][1]}"><ha-icon icon="${meta[k][0]}"></ha-icon><span>${meta[k][1]}</span></button>`;
    host.innerHTML = `<style>.bre{display:flex;flex-direction:column;margin:6px 0}.bre>*{flex:none}#pad .bre ha-icon{position:static;opacity:1}.bre ha-icon{--mdc-icon-size:20px;position:static;width:20px;height:20px;margin:0;display:flex;flex:none}
.rr{display:flex;gap:6px;border-radius:10px}.rr.w{flex-wrap:wrap}.rr.w .ch{flex:0 0 calc(25% - 5px)}.rr:empty:not(.pool){display:none}
.gp{height:6px;border-radius:4px}.bre.dragging .gp{height:12px}
.bre .ch{flex:1;min-width:0;min-height:52px;justify-content:center;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 2px;border:1px solid transparent;border-radius:10px;background:var(--secondary-background-color,#2a2a2a);color:var(--primary-text-color);font:inherit;font-size:10px;cursor:grab;touch-action:pan-y;user-select:none;-webkit-user-select:none}
.ch span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bre .ch.drag{opacity:.35;border:1px dashed var(--primary-color)}
.ch.pd{border-style:dashed;border-color:var(--divider-color,#888);padding:10px}.pl{font-size:11px;opacity:.7;margin:8px 0 4px}
.pool{min-height:52px;border:1px dashed var(--divider-color,#888);padding:4px;box-sizing:border-box}.pool.hot{background:color-mix(in srgb,var(--primary-color) 25%,transparent)}.hint{font-size:11px;opacity:.7;margin-bottom:6px}
.bre .rs{align-self:flex-end;margin-top:8px;padding:8px 10px;font-size:12px;border:0;border-radius:10px;background:var(--secondary-background-color,#2a2a2a);color:var(--primary-text-color);cursor:pointer}</style><div class="bre"><div class="hint">Drag a button to move it. Drop it between rows for a row of its own, or in "Not shown" to hide it.</div>` +
      L.filter(r => r === "pad" || !r.length || r.some(k => meta[k])).map((r, i) => `<div class="gp"></div><div class="rr">${(r === "pad" ? ["pad"] : r.filter(k => meta[k])).map(chip).join("")}</div>`).join("") + `<div class="gp"></div>` +
      `<div class="pl">Not shown</div><div class="rr w pool">${pool.map(chip).join("")}</div><button class="rs" data-a="reset" title="Back to the standard rows">Reset</button></div>`;
    if (sc) sc.scrollTop = top; host.style.minHeight = "";
    const bre = host.querySelector(".bre");
    host.querySelector(".rs").onclick = () => { L = copy(def); onChange(null); draw(); };
    host.querySelectorAll(".ch").forEach(b => b.onpointerdown = e => {
      if (e.button) return;
      const k = b.dataset.k, pool = bre.querySelector(".pool"); let ghost = null;
      const move = t => {   // the button itself moves to the new place, the others make room
        if (t.hide) { if (b.parentElement !== pool) pool.appendChild(b); return; }
        if (k === "pad") { const row = b.parentElement; if (t.gap.nextElementSibling !== row && t.gap !== row.nextElementSibling) t.gap.after(row); return; }
        if (t.row) { const ref = [...t.row.querySelectorAll(".ch:not(.drag)")][t.idx] || null; if (b.parentElement !== t.row || b.nextElementSibling !== ref) t.row.insertBefore(b, ref); return; }
        const cur = b.parentElement; if (cur.classList.contains("tmp") && cur.previousElementSibling === t.gap) return;
        const tmp = document.createElement("div"); tmp.className = "rr tmp"; t.gap.after(tmp); tmp.appendChild(b);
      };
      const mv = ev => {
        if (!ghost) {
          const cs = getComputedStyle(b); ghost = b.cloneNode(true);
          Object.assign(ghost.style, { position: "fixed", zIndex: 2147483647, pointerEvents: "none", margin: 0, width: b.offsetWidth + "px", height: b.offsetHeight + "px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "2px", boxSizing: "border-box", background: cs.backgroundColor, color: cs.color, border: "1px solid " + cs.color, borderRadius: "10px", fontSize: "10px", opacity: .95, boxShadow: "0 6px 18px rgba(0,0,0,.55)" });
          document.body.appendChild(ghost); b.classList.add("drag"); bre.classList.add("dragging");
        }
        ghost.style.left = ev.clientX - ghost.offsetWidth / 2 + "px"; ghost.style.top = ev.clientY - ghost.offsetHeight / 2 + "px";
        const t = target(bre, ev.clientX, ev.clientY, k);
        if (t) { const all = [...bre.querySelectorAll(".ch")], old = new Map(all.map(c => [c, c.getBoundingClientRect()])); const pp = b.parentElement, ns = b.nextElementSibling; move(t); if (b.parentElement !== pp || b.nextElementSibling !== ns) (buzz || hbuzz)();   // the other buttons slide aside; a tick for every new place
          all.forEach(c => { const n = c.getBoundingClientRect(), o = old.get(c), mx = o.left - n.left, my = o.top - n.top; if (!mx && !my) return; c.style.transition = "none"; c.style.transform = "translate(" + mx + "px," + my + "px)"; void c.offsetWidth; c.style.transition = "transform .18s ease"; c.style.transform = ""; }); }
        bre.querySelectorAll(".rr.tmp:empty").forEach(r => r.remove()); pool.classList.toggle("hot", !!t && !!t.hide);
      };
      const end = ok => {
        if (!ghost) return; ghost.remove();
        if (!ok) { draw(); return; }
        const hid = []; L.forEach(r => Array.isArray(r) && r.forEach(k => { if (!meta[k]) hid.push(k); }));   // buttons that are not offered now (the slider or the volume - / + while the other is shown) keep their place in the layout
        L = [...bre.querySelectorAll(".rr:not(.pool)")].map(r => r.querySelector('[data-k="pad"]') ? "pad" : [...r.querySelectorAll(".ch")].map(c => c.dataset.k)); const rowOf = k => L.findIndex(r => Array.isArray(r) && r.includes(k)), rest = [];
        hid.forEach(k => {   // the volume buttons stay in the row of their twin (slider button <-> volume - / +); anything else hidden gets its own row under the pad
          if (k === "vdown" || k === "vup") { const i = rowOf("vol"); if (i >= 0) { const r = L[i], p = r.indexOf("vol"); r.splice(k === "vdown" ? p : p + 1, 0, k); return; } }
          else if (k === "vol") { const j = rowOf("vdown"), i = j >= 0 ? j : rowOf("vup"); if (i >= 0) { const r = L[i], p = r.indexOf("vdown") >= 0 ? r.indexOf("vdown") + 1 : r.indexOf("vup"); r.splice(p, 0, k); return; } }
          rest.push(k); });
        if (rest.length) L.splice(Math.max(0, L.indexOf("pad")) + 1, 0, rest); done();   // the new layout is what the screen shows
      };
      holdDrag(e, { cap: bre, buzz, move: mv, end });   // a finger needs a 300 ms hold; the window listens (the cogwheel stops pointer events at the pad)
    });
  };
  draw();
}
// A mouse cannot swipe the paged tile strip like a finger: a sideways mouse drag of more than 8 px moves it, and on release it goes to the
// previous / next page (a drag over 30 px) or back. The click that follows such a drag is swallowed (no app starts). skip(): another gesture owns the strip.
function mousePages(strip, skip) {
  strip.addEventListener("pointerdown", e => {
    if (e.pointerType !== "mouse" || e.button || skip() || !strip.classList.contains("paged")) return;
    const x0 = e.clientX, sl0 = strip.scrollLeft; let on = false;
    const starts = () => { const sr = strip.getBoundingClientRect(); return [...strip.querySelectorAll(".pgs")].map(t => t.getBoundingClientRect().left - sr.left + strip.scrollLeft).sort((a, b) => a - b); };
    const move = ev => {
      const dx = ev.clientX - x0;
      if (!on && Math.abs(dx) < 8) return;
      if (!on) { on = true; strip.style.scrollSnapType = "none"; }
      ev.preventDefault(); ev.stopPropagation(); strip.scrollLeft = sl0 - dx;
    };
    const up = ev => {
      window.removeEventListener("pointermove", move, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true);
      if (!on) return;
      ev.stopPropagation();
      const dx = ev.clientX - x0, s0 = starts(), s = s0.map(x => x - (s0[0] || 0)), k = s.reduce((m, x, i) => Math.abs(x - sl0) < Math.abs(s[m] - sl0) ? i : m, 0);
      const n = Math.max(0, Math.min(s.length - 1, k + (dx < -30 ? 1 : dx > 30 ? -1 : 0)));
      strip.style.scrollSnapType = ""; strip.scrollTo({ left: s[n] || 0, behavior: "smooth" });
      const eat = c => { c.stopPropagation(); c.preventDefault(); }; window.addEventListener("click", eat, true); setTimeout(() => window.removeEventListener("click", eat, true), 0);
    };
    window.addEventListener("pointermove", move, { capture: true, passive: false }); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
  });
}
class AtvTouchpad extends HTMLElement {
  setConfig(c) {
    if (!c || !c.entity) throw new Error("entity (the Apple TV media player) is required");
    if (this._raw && this._c && stableJson(c) === stableJson(this._raw)) return;   // the dashboard handing back what the cogwheel just saved: nothing to rebuild
    if (this._c?.entity !== c.entity || this._c?.remote !== c.remote) this._resetRemoteInfo();
    if (this._c && (this._c.entity !== c.entity || (this._c.apple_app_icons === true) !== (c.apple_app_icons === true) ||
        (this._c.app_icons !== false) !== (c.app_icons !== false))) this._resetIcons();
    this._raw = JSON.parse(JSON.stringify(c)); this._saved = JSON.parse(JSON.stringify(c));
    this._merge(c); this._build();
    if (this.isConnected) { this._resolve(); this._loadIcons(); }
  }
  _merge(c) {   // the card's options with their defaults (this._c), from the raw options
    this._c = { sources: true, app_switcher: true, volume: true, keyboard: true, haptics: true, keep_screen_on: true, mute_hold: false, volume_repeat: true, mute_button: true, ring_pause: true, ring_resume: true, app_icons: true, app_names: true, settings_button: true, swipe_hold: true, source_style: "tiles", source_colors: true, source_rows: 1, source_icons: {}, hide_sources: [], source_order: [], swipe_slow: 96, swipe_fast: 22, command_gap: 140, height: "auto", pad_ratio: 1.3, ...c };
    if (Array.isArray(this._c.source_icons)) {   // list form from the visual editor -> map by app name
      const m = {}; this._c.source_icons.forEach(i => { if (i && i.name && (i.icon || i.color)) m[i.name] = { icon: i.icon || undefined, color: i.color || undefined }; });
      this._c = { ...this._c, source_icons: m };
    }
    this._info = this._info || null; this._infoFor = this._infoFor || null;
    this._cfg = this._c; this._applyPrefs();
  }
  // Quick settings (the cogwheel on the pad, settings_button): they change the card's own options in the dashboard (saved a moment after the
  // last change; needs an administrator). swipe = swipe_sensitivity (divides swipe_slow / swipe_fast), circle / accel = circle_speed / circle_accel
  // (per app: circle_speed_apps / circle_accel_apps), skip = skip_seconds, vdelay / vms / vsteps = volume_repeat_delay / _ms / _steps, rows = source_rows, labels = app_names, apps / order / names =
  // source_order, hide_sources and source_names
  _prefs(p) {
    const r = this._raw || {}, lc = o => { const m = {}; Object.keys(o || {}).forEach(k => { m[norm(k).toLowerCase()] = o[k]; }); return m; };
    if (p === undefined) {
      const byApp = {}, sp = lc(r.circle_speed_apps), ac = lc(r.circle_accel_apps);
      Object.keys(sp).forEach(k => { byApp[k] = { ...(byApp[k] || {}), circle: sp[k] }; }); Object.keys(ac).forEach(k => { byApp[k] = { ...(byApp[k] || {}), accel: ac[k] }; });
      return { radius: this._radiusOwn(), swipe: r.swipe_sensitivity, circle: r.circle_speed, accel: r.circle_accel, skip: r.skip_seconds, hold: r.swipe_hold_ms, vdelay: r.volume_repeat_delay, vms: r.volume_repeat_ms, vsteps: r.volume_repeat_steps, haptics: r.haptics, rows: r.source_rows, labels: r.app_names, byApp, names: lc(r.source_names), apps: {}, order: [] };
    }
    const n = { ...r }, set = (k, v, dflt) => { if (v === undefined || v === null || v === dflt) delete n[k]; else n[k] = v; };
    set("swipe_sensitivity", p.swipe, 1); set("circle_speed", p.circle, 1); set("circle_accel", p.accel); set("skip_seconds", p.skip, 10); set("swipe_hold_ms", p.hold, 300);
    set("volume_repeat_delay", p.vdelay, 400); set("volume_repeat_ms", p.vms, 200); set("volume_repeat_steps", p.vsteps, 1);
    if (p.vslider !== undefined) n.volume_slider = p.vslider;   // volume slider button instead of volume - / +
    set("haptics", p.haptics, true); set("source_rows", p.rows); if (p.radius !== this._radiusOwn()) {   // per screen size (other phones keep theirs); null = automatic by model
      const m = r.screen_radius && typeof r.screen_radius === "object" ? { ...r.screen_radius } : {}, k = screenKey();
      Object.keys(m).forEach(x => { if (x === k || x.startsWith(k + "@")) delete m[x]; });
      if (p.radius !== null && p.radius !== undefined) m[k] = Number(p.radius);
      if (Object.keys(m).length) n.screen_radius = m; else delete n.screen_radius; } set("app_names", p.labels, true);
    const sp = {}, ac = {}; Object.keys(p.byApp || {}).forEach(k => { const v = p.byApp[k] || {}; if (v.circle !== undefined) sp[this._appName(k)] = v.circle; if (v.accel !== undefined) ac[this._appName(k)] = v.accel; });
    set("circle_speed_apps", Object.keys(sp).length ? sp : undefined); set("circle_accel_apps", Object.keys(ac).length ? ac : undefined);
    const nm = {}; Object.keys(p.names || {}).forEach(k => { if (p.names[k]) nm[this._appName(k)] = p.names[k]; }); set("source_names", Object.keys(nm).length ? nm : undefined);
    if (Object.keys(p.apps || {}).length || (p.order || []).length) {   // tiles shown and their order -> source_order (shown apps, in order); unhidden apps leave hide_sources
      let rows = this._appRows(); if ((p.order || []).length) rows = p.order.map(k => rows.find(x => x.k === k)).filter(Boolean).concat(rows.filter(x => !p.order.includes(x.k)));
      const vis = x => (p.apps && typeof p.apps[x.k] === "boolean") ? p.apps[x.k] : x.vis, shown = rows.filter(vis);
      if (!shown.length) { this._say("At least one app must stay shown"); return false; }   // an empty source_order would mean all apps
      n.source_order = shown.map(x => x.name);
      if (Array.isArray(n.hide_sources)) { const sk = shown.map(x => x.k); n.hide_sources = n.hide_sources.filter(h => !sk.includes(norm(h).toLowerCase())); if (!n.hide_sources.length) delete n.hide_sources; }
    }
    if (p.brows !== undefined) { if (p.brows === null) delete n.button_rows; else n.button_rows = p.brows; }   // button rows from the cogwheel (null = back to the standard rows)
    this._raw = n; this._merge(n); if (p.brows) this._applyRows(); this._refresh(); this._saveSoon();
  }
  _applyPrefs() {   // values the options imply
    const b = this._cfg, c = { ...b }, sw = Number(b.swipe_sensitivity) > 0 ? Number(b.swipe_sensitivity) : 1;
    c.swipe_slow = (Number(b.swipe_slow) || 96) / sw; c.swipe_fast = (Number(b.swipe_fast) || 22) / sw;
    c.circle_mult = Number(b.circle_speed) > 0 ? Number(b.circle_speed) : 1;
    c.skip_seconds = Number(b.skip_seconds) > 0 ? Number(b.skip_seconds) : 10;
    c._appPrefs = null;
    this._c = c;
  }
  _appName(k) { const st = this._st(), l = sourceList(st); return norm(l.find(x => norm(x).toLowerCase() === k) || k); }   // the app's own name for a lower-case key
  _hideApp(k) {   // the x on a tile: the same as unchecking the app in the cogwheel list
    const sc = this.shadowRoot.querySelector("#src"), sl = sc ? sc.scrollLeft : 0, q = this._prefs(); q.apps = { ...(q.apps || {}), [k]: false }; this._prefs(q);
    if (sc) sc.scrollLeft = sl;   // the strip stays on its page
    const box = this.shadowRoot.querySelector("#prefs"), top = box.scrollTop; this._prefsOpen(true); box.scrollTop = top;
  }
  _tilesDrag(strip) {   // while the cogwheel is open the tiles at the top can be dragged into a new order (the same order as the list in the cogwheel)
    // One gesture = one closure: pressed -> (hold 350 ms for a finger, 8 px for a mouse) -> lifted -> dropped / cancelled. All listeners of a gesture are added on the press and removed in end(): nothing permanent but three harmless guards.
    // While a tile is lifted, the moves are taken at the very top (window, capture) and stopped there: the pop-up / page behind never hears them (its own handlers sit on document and below), and the strip is made non-scrollable.
    strip.addEventListener("contextmenu", e => { if (this._panelOn()) e.preventDefault(); });   // a long press on a touchscreen must not open the image menu / preview
    strip.addEventListener("dragstart", e => e.preventDefault());   // the browser's own image drag would swallow the mouse moves
    strip.addEventListener("selectstart", e => { if (this._panelOn()) e.preventDefault(); });
    let busy = false;
    strip.addEventListener("pointerdown", e => {
      if (busy || !this._panelOn() || e.button || e.isPrimary === false) return;
      const b = e.target.closest && e.target.closest("button[data-k]"); if (!b || b.parentElement !== strip) return;
      busy = true;
      const pid = e.pointerId, touch = e.pointerType !== "mouse", x0 = e.clientX, y0 = e.clientY, sl0 = strip.scrollLeft;
      if (!touch) e.preventDefault();
      let lx = x0, ly = y0, wrap = null, dx = 0, dy = 0, ox = 0, oy = 0, timer = 0, dwell = 0, flipUntil = 0, lastSl = sl0, anim = null, done = false;
      const tiles = [...strip.querySelectorAll("button[data-k]")], cells = tiles.map(t => [t.style.gridRow, t.style.gridColumn, t.classList.contains("pgs")]);
      const sr0 = strip.getBoundingClientRect();
      const slots = tiles.map(t => { const r = t.getBoundingClientRect(); return { left: r.left - sr0.left + sl0, top: r.top - sr0.top, width: r.width, height: r.height }; });   // the places, measured once in strip CONTENT coordinates (valid after the strip scrolls to another page); only transforms change while dragging
      const starts = cells.map((c, n) => c[2] ? slots[n].left : -1).filter(x => x >= 0);   // where the pages begin (the first tile of a page)
      const from = tiles.indexOf(b); let cur = from, order = tiles.slice();
      const lift = () => {   // picked up: the tile comes loose (bigger, a shadow, a little above the finger) with a buzz
        if (wrap || done) return; this._buzz && this._buzz();
        const r = b.getBoundingClientRect(); dx = lx - r.left; dy = ly - r.top;
        wrap = document.createElement("div"); wrap.className = strip.className;
        wrap.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;margin:0;padding:0;display:block;overflow:visible;opacity:.92;box-shadow:0 10px 24px rgba(0,0,0,.55);transform-origin:50% 60%;width:" + r.width + "px;height:" + r.height + "px;left:" + (lx - dx) + "px;top:" + (ly - dy - 10) + "px";
        gh = b.cloneNode(true); gh.style.cssText = "width:" + r.width + "px;height:" + r.height + "px;margin:0"; wrap.appendChild(gh); this.shadowRoot.appendChild(wrap);
        const g = wrap.getBoundingClientRect(); ox = g.left - (lx - dx); oy = g.top - (ly - dy - 10);   // a pop-up / transformed parent makes "fixed" relative to it: measure that shift once (before the scale is on) and cancel it, so the tile stays under the finger
        wrap.style.transform = "scale(1.12)"; move();
        b.style.opacity = ".35"; b.style.outline = "2px dashed var(--primary-color)"; b.style.outlineOffset = "-2px";   // the dimmed place the tile came from
        strip.style.scrollSnapType = "none"; strip.style.overflowX = "hidden";   // no snapping while we scroll by hand; and the strip can no longer be scrolled by the finger (our own scrollLeft steps still work)
        try { strip.setPointerCapture(pid); } catch (x) {}
        timer = setInterval(edge, 16);
      };
      let gh = null;
      const move = () => { wrap.style.left = lx - dx - ox + "px"; wrap.style.top = ly - dy - oy - 10 + "px"; };
      const tick = n => { if (this._c.haptics === false) return; for (let i = 0; i < Math.min(n, 3); i++) setTimeout(() => { try { window.dispatchEvent(new CustomEvent("haptic", { detail: "medium" })); } catch (e) {} try { navigator.vibrate && navigator.vibrate(14); } catch (e) {} }, i * 50); };   // a firm tick for every place a tile moves aside (one per place when the finger jumps over several), stronger than a button tap
      const place = () => {   // the slot nearest to the finger is where the tile will land; the tiles in between slide one place over
        const r = strip.getBoundingClientRect(), fx = lx - r.left + strip.scrollLeft, fy = ly - r.top; let ti = 0, best = 1e9;
        slots.forEach((q, n) => { const d = Math.hypot(fx - (q.left + q.width / 2), fy - (q.top + q.height / 2)); if (d < best) { best = d; ti = n; } });
        if (ti === cur) return; const steps = Math.abs(ti - cur); cur = ti; tick(steps); order = tiles.filter(t => t !== b); order.splice(ti, 0, b);
        order.forEach((t, n) => { const o = slots[tiles.indexOf(t)], q = slots[n]; t.style.transition = "transform .18s ease"; t.style.transform = "translate(" + (q.left - o.left) + "px," + (q.top - o.top) + "px)"; });
      };
      const edge = () => {   // the finger rests near the left / right edge of the VISIBLE strip (also past it, above or below it): the previous / next page, like a swipe, and again after the next rest
        const sb = strip.getBoundingClientRect(), vw = document.documentElement.clientWidth || innerWidth, r = { left: Math.max(sb.left, 0), right: Math.min(sb.right, vw) }, z = Math.min(48, (r.right - r.left) / 4), now = Date.now(), dir = lx < r.left + z ? -1 : lx > r.right - z ? 1 : 0;
        if (anim) { const q = Math.min(1, (now - anim.t0) / 260); strip.scrollLeft = anim.from + (anim.to - anim.from) * (1 - Math.pow(1 - q, 3)); if (q >= 1) anim = null; }   // our own timed steps: a browser's smooth scroll is cut short while a finger is down
        if (strip.scrollLeft !== lastSl) { lastSl = strip.scrollLeft; place(); }   // the tiles slide along while the page moves
        if (!dir || anim || now < flipUntil || starts.length < 2) { if (!dir) dwell = 0; return; }
        if (!dwell) dwell = now; if (now - dwell < 350) return; dwell = 0;
        const sl = strip.scrollLeft, k = starts.reduce((m, x, i) => Math.abs(x - sl) < Math.abs(starts[m] - sl) ? i : m, 0), n = Math.max(0, Math.min(starts.length - 1, k + dir));   // the page we are on = the NEAREST page start (a swiped page rests a few px off its computed start)
        if (n === k) return;
        anim = { from: sl, to: starts[n], t0: now }; flipUntil = now + 450; this._buzz && this._buzz();
      };
      const onMove = ev => {
        if (ev.pointerId !== pid) return;
        lx = ev.clientX; ly = ev.clientY;
        if (!wrap) {
          if (!touch && !ev.buttons) { end(false); return; }
          if (Math.hypot(lx - x0, ly - y0) < 8) return;
          if (touch) { end(false); return; }   // a finger that moved before the hold is a normal swipe (pages, pop-up): hands off
          clearTimeout(hold); lift();
        }
        ev.stopPropagation(); move(); place();
      };
      const onTouch = ev => { if (!wrap) return; ev.stopPropagation(); if (ev.cancelable) ev.preventDefault(); };   // lifted: the finger only drags the tile (no scroll of strip, pop-up or page)
      const onUp = ev => { if (ev.pointerId === pid) end(true); }, onCancel = ev => { if (ev.pointerId === pid) end(false); }, onKey = ev => { if (ev.key === "Escape" && wrap) { ev.stopPropagation(); end(false); } };
      const hold = setTimeout(() => { if (touch) lift(); }, 300);   // a press and hold picks the tile up; a finger that moves before that is a swipe
      const end = ok => {
        if (done) return; done = true; busy = false;
        clearTimeout(hold); clearInterval(timer);
        window.removeEventListener("pointermove", onMove, true); window.removeEventListener("touchmove", onTouch, true); window.removeEventListener("pointerup", onUp, true); window.removeEventListener("pointercancel", onCancel, true); window.removeEventListener("keydown", onKey, true);
        try { strip.releasePointerCapture(pid); } catch (x) {}
        strip.style.scrollSnapType = ""; strip.style.overflowX = "";
        if (!wrap) return;
        tiles.forEach(t => { t.style.transition = "none"; t.style.transform = ""; }); void strip.offsetWidth; tiles.forEach(t => { t.style.transition = ""; });
        wrap.remove(); wrap = null; b.style.opacity = ""; b.style.outline = ""; b.style.outlineOffset = "";
        const stop = ev => ev.stopPropagation(), off = () => strip.removeEventListener("click", stop, true); strip.addEventListener("click", stop, { capture: true, once: true }); setTimeout(off, 400);   // the drop must not open the app
        if (!ok || tiles.some(t => t.parentElement !== strip)) { strip.scrollLeft = sl0; return; }   // cancelled, or the strip was rebuilt meanwhile (the old tiles are gone): nothing changes   // cancelled: nothing changed, back on the page it started on
        const settle = () => { const tl = slots[cur].left + 1, s = starts.filter(x => x <= tl).pop(); if (s !== undefined) strip.scrollLeft = s; };   // the page the tile landed on: the snap then rests there
        if (cur !== from) {
          order.forEach((t, n) => { strip.appendChild(t); t.style.gridRow = cells[n][0]; t.style.gridColumn = cells[n][1]; t.classList.toggle("pgs", cells[n][2]); });   // the tiles take the places of the list in their new order
          settle();
          const keys = [...strip.querySelectorAll("button[data-k]")].map(t => t.dataset.k), rest = this._appRows().map(r => r.k).filter(k => !keys.includes(k));
          const q = this._prefs(); q.order = keys.concat(rest); this._prefs(q);
          const box = this.shadowRoot.querySelector("#prefs"), top = box.scrollTop; this._prefsOpen(true); box.scrollTop = top;
        }
        settle();
      };
      window.addEventListener("pointermove", onMove, { capture: true, passive: false }); window.addEventListener("touchmove", onTouch, { capture: true, passive: false });   // added on the press, before the touchstart is dispatched, so the browser knows a touchmove may be cancelled
      window.addEventListener("pointerup", onUp, true); window.addEventListener("pointercancel", onCancel, true); window.addEventListener("keydown", onKey, true);
    });
  }
  _isAdmin() { return !!(this._hass && this._hass.user && this._hass.user.is_admin); }
  // Saving the dashboard makes Home Assistant redraw it (the card is rebuilt, the settings panel would close), so changes made in the
  // settings panel are kept and saved when it closes, or when the card goes away (other page, tab hidden) with changes still unsaved.
  _saveSoon() { clearTimeout(this._saveT); this._unsaved = true; if (this._panelOn()) return; this._saveT = setTimeout(() => this._saveNow(), 700); }
  _saveNow() { clearTimeout(this._saveT); if (!this._unsaved) return; this._unsaved = false; this._saveDashboard(); }
  _panelOn() { const b = this.shadowRoot && this.shadowRoot.querySelector("#prefs"); return !!(b && b.classList.contains("on")); }
  // screen_corners: when the card's bottom button row sits in the bottom corners of a phone screen with rounded corners (iOS: there is a
  // home-indicator area, env(safe-area-inset-bottom) > 0), the outer bottom corners of its first and last button follow the screen's curve
  // (screen_radius, px; the page cannot read it: about 55 on recent iPhones, 39 on the X / XS / 11 Pro), round the same centre as the screen's corner (see below).
  // screen_radius: one number for every screen, or per screen size {"402x874": 62, ...} (what the cogwheel slider stores); else SCREEN_RADII, else 55
  _radiusOwn() {   // the value set for this screen (a number for all screens counts too); null = automatic (by model)
    const o = this._c.screen_radius, k = screenKey(), kd = k + "@" + Math.round(window.devicePixelRatio || 1);
    if (Number(o) > 0) return Number(o);
    if (o && typeof o === "object") { const v = Number(o[kd] ?? o[k]); if (v > 0) return v; }
    return null;
  }
  _radius() {
    const o = this._c.screen_radius, k = screenKey(), kd = k + "@" + Math.round(window.devicePixelRatio || 1);
    if (Number(o) > 0) return Number(o);
    if (o && typeof o === "object") { const v = Number(o[kd] ?? o[k]); if (v > 0) return v; }
    return SCREEN_RADII[kd] || SCREEN_RADII[k] || (Math.min(screen.width, screen.height) > 500 ? 18 : 55);   // unknown: a tablet (iPad corners are about 18) or a newer phone
  }
  // A rounded container round the card (a pop-up floating on a desktop or tablet, a dialog): the nearest one whose bottom corners are rounded and
  // hold the bottom row. Its corner is a plain CSS rounding (a quarter ellipse rx x ry); the outer button gets the rounding round the same centre:
  // rx - gap x ry - gap. Only while the button sits in that corner (both gaps under 0.6 of the radius, about equal), as with the screen.
  _containerCorners(rb, bs, reset) {
    for (let n = this.parentElement || (this.getRootNode() && this.getRootNode().host); n && n !== document.documentElement; n = n.parentElement || (n.getRootNode && n.getRootNode().host)) {
      if (n.nodeType !== 1) continue;
      const cs = getComputedStyle(n), rad = v => { const a = String(v).split(" ").map(parseFloat); return [a[0] || 0, a.length > 1 ? a[1] || 0 : a[0] || 0]; };
      const bl = rad(cs.borderBottomLeftRadius), br = rad(cs.borderBottomRightRadius);
      if (!(bl[0] > 0 || br[0] > 0)) continue;
      const cr = n.getBoundingClientRect();
      if (cr.bottom >= window.innerHeight - 1) return false;   // reaches the screen's bottom edge (a bottom sheet): the screen's corners count
      if (cr.bottom < rb.bottom - 1 || cr.left > rb.left + 1 || cr.right < rb.right - 1 || cr.bottom - rb.bottom > 60) continue;   // not round the bottom row
      const fit = (r, gx, gy) => r[0] > 0 && gx >= -1 && gy >= -1 && gx < r[0] * 0.6 && gy < r[1] * 0.6 && Math.abs(gx - gy) <= Math.max(6, 0.2 * Math.min(r[0], r[1]))
        ? Math.round(Math.max(12, r[0] - gx)) + "px " + Math.round(Math.max(12, r[1] - gy)) + "px" : "";
      const f = bs[0].getBoundingClientRect(), l = bs[bs.length - 1].getBoundingClientRect(), g = [f.left - cr.left, cr.bottom - f.bottom, cr.right - l.right, cr.bottom - l.bottom];
      if (g.every(v => Math.abs(v) < 2)) continue;   // a wrapper flush round the card (a stack, a grid cell): the corner that counts is further out
      const left = fit(bl, g[0], g[1]), right = fit(br, g[2], g[3]);
      if (!left && !right) continue;   // not in this one's corner: perhaps in an outer one
      reset(); bs[0].style.borderBottomLeftRadius = left; bs[bs.length - 1].style.borderBottomRightRadius = right;
      return true;
    }
    return false;
  }
  _onFixed() {   // inside something fixed to the screen (a pop-up / bottom sheet)? On a scrolling page the row only passes the corners now and then
    for (let n = this; n && n !== document.documentElement; n = n.parentElement || (n.getRootNode && n.getRootNode().host)) {
      if (n.nodeType === 1 && getComputedStyle(n).position === "fixed") return true;
    }
    return false;
  }
  _corners() {
    const sr = this.shadowRoot, card = sr && sr.querySelector("ha-card"); if (!card) return;
    const rows = [...sr.querySelectorAll(".row")].filter(r => r.offsetParent && r.getBoundingClientRect().height);
    this._cornOn = false;
    const reset = () => sr.querySelectorAll(".row > button").forEach(b => { if (b.style.borderBottomLeftRadius || b.style.borderBottomRightRadius || b.style.clipPath) { b.style.borderBottomLeftRadius = b.style.borderBottomRightRadius = b.style.clipPath = ""; } });
    if (this._c.screen_corners === false || !rows.length) { reset(); return; }
    let probe = sr.querySelector("#safeb"); if (!probe) { probe = document.createElement("div"); probe.id = "safeb"; probe.style.cssText = "position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom,0px);pointer-events:none;visibility:hidden"; sr.appendChild(probe); }
    const safe = probe.offsetHeight, row = rows.reduce((a, b) => b.getBoundingClientRect().bottom > a.getBoundingClientRect().bottom ? b : a), rb = row.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth, vh = window.innerHeight, gy = vh - rb.bottom;
    const bs = [...row.querySelectorAll(":scope > button")].filter(b => !b.hidden && b.offsetParent);
    if (bs.length >= 2 && this._containerCorners(rb, bs, reset)) return;   // a rounded pop-up / dialog round the card: follow its corners
    if (!(safe > 0) || gy < -2 || gy > safe + 40 || bs.length < 2 || !this._onFixed()) { reset(); return; }
    // iPhone screen corners are Apple's "continuous" curve (not a circle): it starts 1.5287 R from the corner and bends gently. Its shape is
    // the one UIKit uses for continuous rounded rectangles: three cubic Beziers (control points in units of R, measured from the corner, see
    // CONT below). That curve is moved inward by the gap and the outer button is cut to it (clip-path polygon), so its edge runs parallel to
    // the screen's. Only while the button sits in the screen's corner (both gaps small and about equal).
    const R = this._radius();
    reset();
    const cut = (b, right) => {
      const r = b.getBoundingClientRect(), gx = right ? vw - r.right : r.left; if (!(gx <= R * 0.35 && gy <= R * 0.35 && Math.abs(gx - gy) <= Math.max(6, R * 0.15))) return;   // really in the corner: close to both edges, about as close to each (else the cut looks wrong)
      const d = (gx + gy) / 2, w = r.width, h = r.height, pts = [];
      // the screen's bottom-left corner, corner at (0, vh); mirrored for the right side. CONT points are (along the side, along the bottom)
      for (const seg of CONT) for (let n = (seg === CONT[0] ? 0 : 1); n <= 10; n++) {
        const P = seg.map(([up, along]) => [along * R, vh - up * R]);
        const t = n / 10, u = 1 - t, b0 = u * u * u, b1 = 3 * u * u * t, b2 = 3 * u * t * t, b3 = t * t * t;
        const x = b0 * P[0][0] + b1 * P[1][0] + b2 * P[2][0] + b3 * P[3][0], y = b0 * P[0][1] + b1 * P[1][1] + b2 * P[2][1] + b3 * P[3][1];
        const dx = 3 * u * u * (P[1][0] - P[0][0]) + 6 * u * t * (P[2][0] - P[1][0]) + 3 * t * t * (P[3][0] - P[2][0]), dy = 3 * u * u * (P[1][1] - P[0][1]) + 6 * u * t * (P[2][1] - P[1][1]) + 3 * t * t * (P[3][1] - P[2][1]), len = Math.hypot(dx, dy) || 1;
        const ox = x + d * dy / len, oy = y - d * dx / len;   // inward normal (the screen's inside is up and to the right)
        const sx = right ? vw - ox : ox, lx = Math.max(0, Math.min(w, sx - r.left)), ly = Math.max(0, Math.min(h, oy - r.top));
        pts.push(lx.toFixed(1) + "px " + ly.toFixed(1) + "px");
      }
      // the curve runs from the side (top) to the bottom; the polygon goes round the rest of the button
      const rest = right ? [`${w}px 0px`, `0px 0px`, `0px ${h}px`] : [`0px 0px`, `${w}px 0px`, `${w}px ${h}px`];
      b.style[right ? "borderBottomRightRadius" : "borderBottomLeftRadius"] = "0px";
      b.style.clipPath = `polygon(${rest.join(",")},${pts.slice().reverse().join(",")})`;   // from the bottom along the curve up the outer side
    };
    cut(bs[0], false); cut(bs[bs.length - 1], true); this._cornOn = !!(bs[0].style.clipPath || bs[bs.length - 1].style.clipPath);
  }
  // keep_screen_on: Screen Wake Lock while the card is on screen and the device is on (the OS drops it when the app hides; re-asked on the next check)
  _wake() {
    const st = this._st(), r = this.isConnected && this.getBoundingClientRect();
    const want = !!this._c && this._c.keep_screen_on !== false && "wakeLock" in navigator && document.visibilityState === "visible" && !!r && r.width > 0 && r.bottom > 0 && r.top < innerHeight
      && !!st && !["off", "standby", "unavailable", "unknown"].includes(st.state);
    if (!want) return this._wakeOff();
    if (this._wl || Date.now() - (this._wlFail || 0) < 10000) return;   // held / being asked for / refused just now
    const tok = this._wl = {};
    navigator.wakeLock.request("screen").then(l => {
      if (this._wl !== tok) { l.release().catch(() => {}); return; }   // no longer wanted while asking
      this._wl = l; l.addEventListener("release", () => { if (this._wl === l) this._wl = null; });
    }).catch(() => { if (this._wl === tok) this._wl = null; this._wlFail = Date.now(); });
  }
  _wakeOff() { const l = this._wl; this._wl = null; if (l && l.release) l.release().catch(() => {}); }
  // While a remote is on screen the dashboard's floating settings gear (YADASH) steps aside, so the remote needs no empty room under it: body class
  // hd-remote, set while at least one remote card is visible (window.__hdRemotes is shared by the remote cards; a closed, hidden or faded-out pop-up does not count)
  _gearSeen(io) {
    if (io !== undefined) this._gearIo = io;
    let on = false;   // only in a pop-up that is open now: its hash is the page's hash (not its fade in / out, which lags behind)
    if (this.isConnected) for (let n = this; n; n = n.parentNode || n.host) if (n.nodeType === 1 && n.localName === "popup-card") { const h = (n._config || n.config || {}).hash; on = typeof h === "string" && h === location.hash && this._gearUnder(n); break; }
    const s = window.__hdRemotes = window.__hdRemotes || new Set();
    if (on) s.add(this); else s.delete(this);
    if (document.body) document.body.classList.toggle("hd-remote", s.size > 0);
  }
  _gearUnder(pop) {   // does the open pop-up's panel cover the gear (bottom right)? A wide screen with the remote in the middle: no, the gear stays
    const p = pop.shadowRoot && pop.shadowRoot.querySelector(".panel"); if (!p) return true;
    const q = p.getBoundingClientRect(); if (!(q.width > 0)) return true;
    const c = document.querySelector(".hd-cog"), cr = c && c.getBoundingClientRect(), m = 8;
    const g = cr && cr.width ? cr : { left: innerWidth - 60, top: innerHeight - 60, right: innerWidth - 16, bottom: innerHeight - 16 };   // hidden now: its usual place (right 16, bottom 16, 44 px)
    return q.left < g.right + m && q.right > g.left - m && q.top < g.bottom + m && q.bottom > g.top - m;
  }
  _gearWatch(on) {   // connected: watch the card (on screen + pop-up opened / closed); disconnected: stop and no longer count it
    if (this._gearOff) { this._gearOff(); this._gearOff = null; }
    if (!on || typeof IntersectionObserver !== "function") { this._gearSeen(false); return; }
    const io = new IntersectionObserver((es) => this._gearSeen(es[es.length - 1].isIntersecting)); io.observe(this);
    let t = 0; const ev = () => { this._gearSeen(); clearTimeout(t); t = setTimeout(() => this._gearSeen(), 450); };   // a pop-up fading in or out: once now, once after its animation
    const evs = ["popup-card-opened", "popup-card-closed", "hashchange", "location-changed", "popstate", "resize"]; evs.forEach((k) => window.addEventListener(k, ev));
    this._gearOff = () => { io.disconnect(); clearTimeout(t); evs.forEach((k) => window.removeEventListener(k, ev)); };
  }
  connectedCallback() { this._poll(false); this._gearWatch(true); this._resolve(); this._loadIcons();
    const run = () => { this._wake(); this._corners(); };   // the card moves (pop-up sliding in, scrolling): checked now and then, only reads positions, and only while the card is on screen (a closed pop-up polls nothing)
    if (typeof IntersectionObserver === "function") { this._io && this._io.disconnect(); this._io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { run(); this._poll(true, run); } else { this._poll(false); this._wakeOff(); } }); this._io.observe(this); }
    else this._poll(true, run);
    this._popupClosed = e => {
      for (let n = this; n; n = n.parentNode || n.host) if (n.localName === "popup-card") {
        if ((n._config || n._c)?.hash === e.detail?.hash) { this._stopHolds(); this._volClose(); }
        break;
      }
    };
    window.addEventListener("popup-card-closed", this._popupClosed);
    if (!this._onHide) this._onHide = () => { if (document.visibilityState === "hidden") { this._stopHolds(); this._saveNow(); } }; document.addEventListener("visibilitychange", this._onHide); }
  _poll(on, fn) { clearInterval(this._cornT); this._cornT = on ? setInterval(fn, 600) : 0; }
  disconnectedCallback() { window.removeEventListener("popup-card-closed", this._popupClosed); clearTimeout(this._iconRetry); this._iconRetry = null; this._iconRequest = this._infoRequest = null; this._gearWatch(false); this._stopHolds(); this._volClose(); this._poll(false); if (this._io) { this._io.disconnect(); this._io = null; } this._wakeOff(); document.removeEventListener("visibilitychange", this._onHide); this._saveNow(); clearInterval(this._barT); this._barT = null; }
  async _saveDashboard() {   // write this card's options into the dashboard it is on (the card that had the options as last saved)
    if (!this._isAdmin()) { this._say("Only an administrator can change the card's settings"); return; }
    const conn = this._hass.connection, seg = (location.pathname.split("/")[1] || "").trim(), url = !seg || seg === "lovelace" ? null : seg;
    try {
      if (this._raw.yadash_remote_id && url) {
        const result = await conn.sendMessagePromise({
          type: "yadash/edit/remote/set", url_path: url, remote_id: this._raw.yadash_remote_id,
          before: this._saved, card: this._raw,
        });
        this._saved = result.card;
        return;
      }
      const conf = await conn.sendMessagePromise({ type: "lovelace/config", url_path: url, force: false });
      const before = stableJson(conf), want = stableJson(this._saved || {}), hits = [];
      const walk = o => { if (Array.isArray(o)) { o.forEach(walk); return; } if (!o || typeof o !== "object") return;
        if (o.type === "custom:atv-touchpad" && o.entity === this._raw.entity) hits.push(o); Object.values(o).forEach(walk); };
      walk(conf);
      const same = hits.filter(h => stableJson(h) === want), target = same.length === 1 ? same : [];
      if (!target.length) { this._say("Could not find this card in the dashboard to save"); return; }
      target.forEach(h => { Object.keys(h).forEach(k => delete h[k]); Object.assign(h, JSON.parse(JSON.stringify(this._raw))); });
      // version check: Home Assistant has no revision number, so read the dashboard once more right before the save and stop if anything changed meanwhile (another tab, YADASH edit mode)
      const now = await conn.sendMessagePromise({ type: "lovelace/config", url_path: url, force: false });
      if (stableJson(now) !== before) { this._say("The dashboard changed meanwhile, the settings were not saved. Try again"); this._unsaved = true; return; }
      await conn.sendMessagePromise({ type: "lovelace/config/save", url_path: url, config: conf });
      this._saved = JSON.parse(JSON.stringify(this._raw));
    } catch (e) { this._say("Saving the card's settings failed: " + (e && e.message || e)); }
  }
  _appRows() {   // every app the Apple TV lists, in tile order (shown first, then hidden)
    const st = this._st(), c = this._c, all = buildItems({ ...c, source_order: [], hide_sources: [], _appPrefs: null }, st), shown = buildItems(c, st), ks = shown.map(i => i.name.toLowerCase());
    const ord = (c._appPrefs && c._appPrefs.order) || [];
    const hidden = all.filter(i => !ks.includes(i.name.toLowerCase())).sort((x, y) => { const a = ord.indexOf(x.name.toLowerCase()), b = ord.indexOf(y.name.toLowerCase()); return (a < 0 ? 1e9 : a) - (b < 0 ? 1e9 : b); });
    return shown.map(i => ({ name: i.name, k: i.name.toLowerCase(), vis: true })).concat(hidden.map(i => ({ name: i.name, k: i.name.toLowerCase(), vis: false })));
  }
  // circle speed / acceleration per app (quick settings byApp, lower-case app name), else the general value. No app on screen = the general value
  _sweepApp() { const a = [].concat(this._c.circle_sweep_apps === undefined ? ["Netflix"] : this._c.circle_sweep_apps).join(",").split(",").map(x => norm(x).toLowerCase()).filter(Boolean), app = this._app().toLowerCase(); return !!app && (a.includes("*") || a.includes(app)); }
  _appId(n) { return (this._ids && this._ids[norm(n).toLowerCase()]) || null; }   // the app's bundle ID (from the integration), for matching in any language
  _stockDir() { const d = this._c.stock_tiles; return this._c.app_icons === false || d === false || d === "" ? null : typeof d === "string" ? d : "/local/app-logos/tvos"; }   // stock_tiles: folder of whole-tile images for Apple's apps
  _circlePref(k) {
    if (this._sweepApp()) return k === "circle" ? 1 : 0;   // Netflix: its own fixed pace (faster swipes are not followed), no speed setting
    const p = this._prefs(), app = norm(this._app()).toLowerCase(), own = app && p.byApp && p.byApp[app] && p.byApp[app][k];
    if (own !== undefined && own !== null && own !== "") return Number(own);
    return k === "circle" ? (this._c.circle_mult || 1) : (this._c.circle_accel === undefined ? 1 : Number(this._c.circle_accel) || 0);
  }
  _prefsOpen(open) {
    const box = this.shadowRoot.querySelector("#prefs"); box.classList.toggle("on", open); this.classList.toggle("pedit", open); if (!open) { this._saveNow(); return; }
    const p = this._prefs(), c = this._c;
    const row = (k, label, min, max, step, val, fmt) => `<label>${label}<span id="pv-${k}">${fmt(val)}</span><input type="range" data-pk="${k}" min="${min}" max="${max}" step="${step}" value="${val}"></label>`;
    box.innerHTML = `<div class="ph">Settings<button class="pclose" title="Close"><ha-icon icon="mdi:check"></ha-icon></button></div>` +
      row("swipe", "Swipe sensitivity", 0.5, 2, 0.1, Number(p.swipe) || 1, v => "x" + Number(v).toFixed(1)) +
      (() => {   // circle sliders: for the app on screen (its own value), or with no app open for all apps (the general value)
        const app = this._app(), esc = t => String(t).replace(/[&<>"]/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m]), own = app && p.byApp && p.byApp[app.toLowerCase()];
        const who = app ? "for " + esc(app) : "for all apps";
        if (this._sweepApp()) return `<div class="pnote">${esc(app)} scrubs at its own pace: circle speed and acceleration do not apply.</div>`;
        return row("circle", `Circle scrub speed ${who}`, 0.5, 3, 0.1, this._circlePref("circle"), v => "x" + Number(v).toFixed(1)) +
          row("accel", `Circle acceleration ${who} (0 = off)`, 0, 2, 0.1, this._circlePref("accel"), v => Number(v).toFixed(1)) +
          (own ? `<button class="pgen">${esc(app)}: same as the other apps</button>` : "");
      })() +
      row("skip", "Skip buttons", 5, 30, 5, c.skip_seconds, v => v + " s") +
      row("hold", `<div style="display:flex;align-items:center;gap:2px">Swipe and hold&nbsp;(<ha-icon icon="mdi:rewind" style="--mdc-icon-size:18px;color:inherit;display:inline-flex;position:static;opacity:1;pointer-events:none"></ha-icon><ha-icon icon="mdi:fast-forward" style="--mdc-icon-size:18px;color:inherit;display:inline-flex;position:static;opacity:1;pointer-events:none"></ha-icon>)</div>`, 150, 1500, 50, Number(c.swipe_hold_ms) > 0 ? Number(c.swipe_hold_ms) : 300, v => v + " ms") +
      (c.volume !== false && c.volume_repeat !== false && c.mute_hold !== true ? `<div class="psec">Volume hold</div>` +
        row("vdelay", "Hold before repeating", 150, 1500, 50, Number(c.volume_repeat_delay) || 400, v => v + " ms") +
        row("vms", "Time between repeats", 80, 1000, 10, Number(c.volume_repeat_ms) || 200, v => v + " ms") +
        row("vsteps", "Steps per repeat", 1, 10, 1, Number(c.volume_repeat_steps) || 1, v => String(v)) :
        c.volume !== false && c.mute_hold === true ? `<div class="psec">Volume hold</div><div class="pnote">Holding volume down mutes, so holding volume does not repeat: you can't have both. Turn off hold to mute in the card's settings for hold to repeat.</div>` : "") +
      (this._cornOn ? `<label class="pt">Screen corner automatic (by phone model)<input type="checkbox" data-pk="rauto" ${this._radiusOwn() === null ? "checked" : ""}></label>` +
        (this._radiusOwn() !== null ? row("radius", `Screen corner for this phone (${screenKey()}): match the buttons below to the screen's curve`, 30, 80, 1, this._radius(), v => v + " px") : "") : "") +
      `<label class="pt">Haptics<input type="checkbox" data-pk="haptics" ${c.haptics ? "checked" : ""}></label>` +
      (c.volume !== false && (this._volLevel() !== null || this._volOwn()) ? `<label class="pt">Volume slider button (instead of volume - / +)<input type="checkbox" data-pk="vslider" ${this._sliderOn() ? "checked" : ""}></label>` : "") +
      `<div class="psec">Button rows</div><div id="brows"></div>` +
      (() => {   // the app tiles: show / hide, order (arrows) and name of each app the Apple TV lists
        const rows = this._appRows(); if (!rows.length) return "";
        const esc = t => String(t).replace(/[&<>"]/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m]);
        const nr = Math.max(0, Math.floor(Number(c.source_rows))) || 0;
        return `<div class="psec">Apps</div>` + row("rows", "Rows of app tiles", 0, 4, 1, nr, v => Number(v) ? String(v) : "all") + `<label class="pt">App names under the tiles<input type="checkbox" data-pk="labels" ${c.app_names !== false ? "checked" : ""}></label>` + rows.map((r, n) => `<div class="papp${r.vis ? "" : " off"}"><input type="checkbox" data-app="${esc(r.k)}" ${r.vis ? "checked" : ""}><span class="pname">${esc(r.name)}</span><span class="pdrag" title="Hold and drag to reorder"><ha-icon icon="mdi:drag-horizontal-variant"></ha-icon></span></div>`).join("");
      })() +
      (this._isAdmin() ? `<div class="pnote">Changes are saved in the card's settings on this dashboard, for everyone.</div>` : `<div class="pnote">Only an administrator can change the card's settings.</div>`);
    box.querySelectorAll('input[data-pk="circle"], input[data-pk="accel"]').forEach(i => i.onchange = () => { if (this._app() && !box.querySelector(".pgen")) { const top = box.scrollTop; this._prefsOpen(true); box.scrollTop = top; } });   // after letting go: show the "same as the other apps" link
    this._brSt = this._brSt || {};   // button rows: drag the buttons; the selection survives a redraw
    rowsEditor(box.querySelector("#brows"), Array.isArray(c.button_rows) && c.button_rows.length ? c.button_rows : rowsOf(c), rowsOf(c), btnMeta(this._sliderOn() && this._volLevel() !== null), L => {
      const q = this._prefs(); q.brows = L; this._prefs(q);
      if (L === null) { this._build(); const top = box.scrollTop; this._prefsOpen(true); box.scrollTop = top; }   // standard rows again: build the card afresh
    }, this._brSt, () => this._buzz());
    box.querySelectorAll("input[type=range]").forEach(i => i.oninput = () => { const k = i.dataset.pk, q = this._prefs(), app = this._app().toLowerCase();
      if ((k === "circle" || k === "accel") && app) { q.byApp = { ...(q.byApp || {}) }; q.byApp[app] = { ...(q.byApp[app] || {}), [k]: Number(i.value) }; } else q[k] = Number(i.value);
      this._prefs(q); if (k === "radius") this._corners(); box.querySelector("#pv-" + k).textContent = k === "rows" ? (Number(i.value) ? i.value : "all") : k === "skip" ? i.value + " s" : k === "radius" ? i.value + " px" : k === "vdelay" || k === "vms" || k === "hold" ? i.value + " ms" : k === "vsteps" ? i.value : k === "accel" ? Number(i.value).toFixed(1) : "x" + Number(i.value).toFixed(1); });
    const ra = box.querySelector('input[data-pk="rauto"]'); if (ra) ra.onchange = () => { const q = this._prefs(); q.radius = ra.checked ? null : this._radius(); this._prefs(q); this._corners(); const top = box.scrollTop; this._prefsOpen(true); box.scrollTop = top; };   // automatic: no slider
    const vsl = box.querySelector('input[data-pk="vslider"]'); if (vsl) vsl.onchange = e => { const q = this._prefs(); q.vslider = e.target.checked; this._prefs(q); const top = box.scrollTop; this._prefsOpen(true); box.scrollTop = top; };   // the button rows below follow the setting
    box.querySelector('input[data-pk="haptics"]').onchange = e => { const q = this._prefs(); q.haptics = e.target.checked; this._prefs(q); };
    const nmb = box.querySelector('input[data-pk="labels"]'); if (nmb) nmb.onchange = e => { const q = this._prefs(); q.labels = e.target.checked; this._prefs(q); };
    box.querySelectorAll(".papp").forEach(r => r.onclick = e => { if (e.target.closest(".pdrag") || e.target.closest("input")) return; const i = r.querySelector("input[data-app]"); if (i) { i.checked = !i.checked; i.dispatchEvent(new Event("change")); } });   // a tap anywhere on the app's line switches it (the handle on the right is for dragging)
    box.querySelectorAll("input[data-app]").forEach(i => i.onchange = () => { const q = this._prefs(); q.apps = { ...(q.apps || {}), [i.dataset.app]: i.checked }; if (this._prefs(q) === false) { i.checked = true; return; } i.closest(".papp").classList.toggle("off", !i.checked); });
    const apps = [...box.querySelectorAll(".papp")], EASE = "cubic-bezier(.2,.8,.2,1)", GAP = 12;
    apps.forEach(row => {   // grab the handle and drag: the row lifts, follows the finger, the others flow aside; on release the order is stored (shown and hidden apps)
      const h = row.querySelector(".pdrag"); let st = null;
      const place = () => {
        const dy = st.y - st.y0 + box.scrollTop - st.s0;
        row.style.transform = "translateY(" + dy + "px) scale(1.03)";
        const dc = st.c[st.i] + dy; let to = st.i;
        if (dy > 0) { for (let k = st.i + 1; k < st.c.length; k++) if (st.c[k] <= dc) to = k; } else { for (let k = st.i - 1; k >= 0; k--) if (st.c[k] >= dc) to = k; }
        if (to === st.to) return; st.to = to; this._buzz();
        apps.forEach((x, k) => { if (x === row) return; const sh = to > st.i && k > st.i && k <= to ? -(st.h[st.i] + GAP) : to < st.i && k >= to && k < st.i ? st.h[st.i] + GAP : 0; x.style.transform = sh ? "translateY(" + sh + "px)" : ""; });
      };
      h.addEventListener("pointerdown", e => {
        if (e.button || st) return; if (e.pointerType === "mouse") e.preventDefault(); e.stopPropagation();
        holdDrag(e, { cap: h, buzz: () => this._buzz(), move: pt => { if (st) { st.y = pt.clientY; place(); } }, end: ok => drop(ok), lift: pt => {
        st = { i: apps.indexOf(row), y0: pt.clientY, y: pt.clientY, s0: box.scrollTop, h: apps.map(x => x.offsetHeight), c: apps.map(x => x.offsetTop + x.offsetHeight / 2) }; st.to = st.i;
        apps.forEach(x => { if (x !== row) x.style.transition = "transform .22s " + EASE; });
        row.classList.add("lift"); row.style.transition = "transform .18s " + EASE; row.style.transform = "scale(1.03)";
        st.timer = setInterval(() => { const rb = box.getBoundingClientRect(); if (st.y > rb.bottom - 50) box.scrollTop += 10; else if (st.y < rb.top + 50) box.scrollTop -= 10; else return; place(); }, 16);   // near the edge the list scrolls along
        } });
      });
      const drop = ok => {
        if (!st) return; const s = st; st = null; clearInterval(s.timer); if (ok === false) s.to = s.i;   // cancelled: back in its place, nothing stored
        let off = 0; if (s.to > s.i) for (let k = s.i + 1; k <= s.to; k++) off += s.h[k] + GAP; else for (let k = s.to; k < s.i; k++) off -= s.h[k] + GAP;
        row.style.transition = "transform .22s " + EASE; row.style.transform = "translateY(" + off + "px) scale(1)";
        setTimeout(() => {
          if (s.to !== s.i) { const ks = this._appRows().map(r => r.k), [it] = ks.splice(s.i, 1); ks.splice(s.to, 0, it); const q = this._prefs(); q.order = ks; this._prefs(q); }
          const top = box.scrollTop; this._prefsOpen(true); box.scrollTop = top;
        }, 240);
      };
    });
    box.querySelector(".pclose").onclick = () => this._prefsOpen(false);
    const gen = box.querySelector(".pgen"); if (gen) gen.onclick = () => { const q = this._prefs(), b = { ...(q.byApp || {}) }; delete b[this._app().toLowerCase()]; q.byApp = b; this._prefs(q); const top = box.scrollTop; this._prefsOpen(true); box.scrollTop = top; };
    if (!this._isAdmin()) box.querySelectorAll("input, .pdrag").forEach(x => { x.disabled = true; x.style.pointerEvents = "none"; x.style.opacity = ".5"; });
  }
  set hass(h) {
    if (this._hass?.connection !== h?.connection) { this._resetRemoteInfo(); this._resetIcons(); }
    this._hass = h;
    if (!this._c) return;
    const st = this._st(), now = st && st.state;
    if (this._pst !== undefined && ["unavailable", "unknown"].includes(this._pst) !== ["unavailable", "unknown"].includes(now) && !["unavailable", "unknown"].includes(now)) { this._infoFor = null; this._touchBroken = 0; }   // back after a reconnect: ask anew
    this._pst = now;
    this._resolve(); this._loadIcons();
    // Home Assistant sends a new hass for every entity change in the house: redraw only when a state this card shows changed (identity of the state objects),
    // else at most every 30 s (the "Apple TV looks off: reconnect" check is time based)
    const hs = h.states, rel = [st, hs[this._remote()], hs[this._volEnt()], hs[this._muteEnt()], hs[this._kbSensor()]], old = this._rel;
    if (old && Date.now() - (this._relAt || 0) < 30000 && rel.every((x, i) => x === old[i])) return;
    this._rel = rel; this._relAt = Date.now(); this._refresh();
  }
  getCardSize() { return 6; }
  static getConfigElement() { return document.createElement("atv-touchpad-editor"); }
  static getStubConfig(hass) {
    const ids = Object.keys(hass.states).filter(i => i.startsWith("media_player."));
    const e = ids.find(i => hass.entities && hass.entities[i] && hass.entities[i].platform === "apple_tv") || ids.find(i => /atv|apple/i.test(i)) || ids.find(i => hass.states[i].attributes.source_list);
    return { entity: e || "media_player.apple_tv" };
  }

  // Hold-repeat timers (skip hold, volume hold, pad hold / circle keep-alive) register a stop function here; it runs when the card is
  // removed, rebuilt or the tab is hidden, so a held key never keeps repeating on the Apple TV after the finger is gone.
  _regHold(f) { (this._holdStops || (this._holdStops = new Set())).add(f); }
  _stopHolds() { (this._holdStops || []).forEach(f => { try { f(); } catch (e) {} }); }
  _build() {
    this.classList.remove("pedit");   // a rebuild closes the settings panel: the edit-mode look (x on the tiles) goes with it
    this._stopHolds(); this._holdStops = new Set(); this._rel = null;
    this._volClose(); this._vp = null;
    const c = this._c;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `
<style>
ha-card{${STYLE_CSS[cardStyle(c)]}padding:${Number(c.top_padding) >= 0 && c.top_padding !== "" && c.top_padding !== null && c.top_padding !== undefined ? Number(c.top_padding) : 12}px ${Number(c.side_padding) >= 0 && c.side_padding !== "" && c.side_padding !== null ? Number(c.side_padding) : 12}px ${Number(c.bottom_padding) >= 0 && c.bottom_padding !== "" && c.bottom_padding !== null && c.bottom_padding !== undefined ? Number(c.bottom_padding) : 12}px;display:flex;flex-direction:column;gap:10px;height:${c.height};box-sizing:border-box;overflow:hidden;position:relative;--ratio:${Number(c.pad_ratio) > 0 ? Number(c.pad_ratio) : 1.3}}
button{cursor:pointer;-webkit-tap-highlight-color:transparent;border:0;color:var(--primary-text-color);font:500 13px var(--paper-font-body1_-_font-family,system-ui)}
.src{display:grid;grid-template-columns:repeat(var(--cols,1),max-content);justify-content:start;align-content:start;gap:8px;overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;touch-action:pan-x pan-y;scrollbar-width:none;flex:0 0 auto}   /* source_rows lines, evenly filled; a line wider than the card scrolls sideways (all lines together) */
.src.tiles{grid-template-columns:repeat(var(--cols,1),78px)}.src.paged{scroll-snap-type:x mandatory}.src.paged .pgs{scroll-snap-align:start;scroll-snap-stop:always}
.src.all{overflow:visible}
.src.center{justify-content:center}   /* everything fits: centred */
.src:empty{display:none}
.src button{flex:0 0 auto;border-radius:12px;padding:9px 14px;background:var(--rs)}
.src.tiles button{width:78px;height:64px;box-sizing:border-box;justify-content:center;padding:6px 4px;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;line-height:1.15}
.src.tiles ha-icon{--mdc-icon-size:28px;color:var(--ic,var(--secondary-text-color))}
.src.tiles.col button{background:color-mix(in srgb,var(--ic) 16%,var(--rs))}
.src.tiles.col button.on{background:color-mix(in srgb,var(--ic) 30%,var(--rs))}
.src.tiles .appimg,.src.tiles .plate{width:58px;height:35px;border-radius:7px;object-fit:cover;flex:none;box-shadow:0 1px 3px rgba(0,0,0,.35)}.src.tiles .plate{display:flex;align-items:center;justify-content:center;background:linear-gradient(160deg,color-mix(in srgb,var(--pc) 75%,#fff),var(--pc) 55%,color-mix(in srgb,var(--pc) 70%,#000))}.src.tiles .plate ha-icon{--mdc-icon-size:22px;color:#fff}.src.tiles .plate.logo{background:var(--pc);isolation:isolate}.src.tiles .plate.logo img{isolation:isolate}   /* an image that blends its parts (mix-blend-mode) must not blend with the plate: on iOS that turned it white on a white plate */.src.tiles .plate.logo img{max-width:72%;max-height:72%;object-fit:contain}.src.tiles .plate.logo.full{overflow:hidden}.src.tiles .plate.logo.full img{width:100%;height:100%;max-width:none;max-height:none;object-fit:cover}.src.tiles .plate.sq img{height:82%;aspect-ratio:1;border-radius:22%;box-shadow:0 1px 4px rgba(0,0,0,.35)}.src.tiles .plate.dark{background:#000;gap:1px}.src.tiles .plate.dark b{color:#fff;font:600 calc(var(--tw,92px) * .2)/1 -apple-system,system-ui,sans-serif;letter-spacing:-.5px}.src.tiles .plate.dark ha-icon{--mdc-icon-size:calc(var(--tw,92px) * .22)}.src.tiles button.img{gap:5px;padding-top:7px}   /* app_icons */
.src.tiles.tv{grid-template-columns:repeat(var(--cols,1),var(--tw,92px))}.src.tiles.tv button,.src.tiles.tv.col button{width:var(--tw,92px);height:auto;padding:0 0 2px;gap:5px;background:none;box-shadow:none}.src.tiles.tv .appimg,.src.tiles.tv .plate{width:var(--tw,92px);height:calc(var(--tw,92px) * .6);border-radius:10px}.src.tiles.tv .plate ha-icon{--mdc-icon-size:26px}.src.tiles.tv button.on .appimg,.src.tiles.tv button.on .plate{box-shadow:0 0 0 2px var(--primary-color),0 4px 12px rgba(0,0,0,.4)}.src.tiles.tv button.on{background:none;box-shadow:none}.src.tiles.tv{padding:3px;margin:-${Math.min(3, Number(c.top_padding) >= 0 && c.top_padding !== "" && c.top_padding !== null && c.top_padding !== undefined ? Number(c.top_padding) : 12)}px 0 -3px;scroll-padding-inline:3px}   /* tvOS proportions: 5:3 icons with the name under them */
.src.tiles.nonames span:not(.plate){display:none}   /* app_names: false = icons only */
.src.tiles span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.src button.on{background:color-mix(in srgb,var(--primary-color) 22%,var(--rs));box-shadow:inset 0 0 0 2px var(--primary-color)}
.src.chips button.on{background:var(--primary-color);color:var(--text-primary-color,#fff);box-shadow:none}
#pad{position:relative;flex:1 1 0;min-height:110px;border-radius:20px;background:var(--rs);touch-action:none;user-select:none;-webkit-user-select:none;overflow:hidden}
ha-card.auto #pad{flex:none;aspect-ratio:var(--ratio)}   /* height: auto = content-sized card; _sizePad keeps the size constant when the text box shows */
#pad ha-icon{position:absolute;opacity:.25;--mdc-icon-size:26px;pointer-events:none}
#pad .logo{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:rgba(0,0,0,.3);filter:var(--atv-engrave);pointer-events:none;display:block;height:140px}#pad .logo.txt{height:64px}   /* one SVG: the apple, and logo_text on its baseline */
#pad{--atv-engrave:drop-shadow(0 1px 0 rgba(255,255,255,.16)) drop-shadow(0 -1px 0 rgba(0,0,0,.45))}   /* the logo looks engraved: darker than the pad, a light edge below, a dark edge above */
#pad .ringw{display:none;position:absolute;left:50%;top:50%;height:min(230px,86%);aspect-ratio:1;transform:translate(-50%,-50%);pointer-events:none}#pad.circle .ringw{display:block}#pad.armed .ring{opacity:.35;background:var(--primary-color)}#pad.scrub .ring{opacity:.35;background:#34c759}   /* blue = the jog ring of Apple's player, green = scrubbing by a sideways touch */
#pad .ring{width:100%;height:100%;border-radius:50%;background:conic-gradient(from 90deg,transparent,var(--primary-text-color));opacity:.12;-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3.5px));mask:radial-gradient(farthest-side,transparent calc(100% - 4px),#000 calc(100% - 3.5px))}   /* circle_scrub: a ring that fades in clockwise (a turning dial) shows that circling scrubs */
#pad.flash{background:color-mix(in srgb,var(--primary-color) 25%,var(--rs))}
.tg{position:absolute;top:8px;right:8px;width:38px;height:38px;border-radius:50%;background:rgba(127,127,127,.15);opacity:.75;display:none;align-items:center;justify-content:center;padding:0}
#pbar{display:flex;margin:-6px 0;touch-action:none;user-select:none;-webkit-user-select:none}#pbar[hidden]{display:none}
#pbar .tr{position:relative;flex:1;height:20px;cursor:pointer}#pbar .tr::before{content:"";position:absolute;left:0;right:0;top:9px;height:2px;border-radius:1px;background:rgba(127,127,127,.25)}
#pbar .fi{position:absolute;left:0;top:9px;height:2px;border-radius:1px;background:var(--primary-color);opacity:.35;width:var(--p,0%);transition:height .15s,top .15s,opacity .15s}   /* the colour of the held (jog) ring */
#pbar.drag .fi{opacity:.7;top:8px;height:4px;border-radius:2px}
#pbar .tip{display:none;position:absolute;bottom:22px;left:clamp(34px,var(--p,0%),calc(100% - 34px));transform:translateX(-50%);padding:3px 8px;border-radius:8px;background:rgba(0,0,0,.72);color:#fff;font:600 12px var(--paper-font-body1_-_font-family,inherit);font-variant-numeric:tabular-nums;white-space:nowrap;pointer-events:none;z-index:3}#pbar.drag .tip{display:block}
#seekinfo{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:8px 14px;border-radius:12px;background:rgba(0,0,0,.65);color:#fff;font:600 16px var(--paper-font-body1_-_font-family,system-ui);pointer-events:none;display:none;white-space:nowrap}
.tg.on{background:var(--primary-color);color:var(--text-primary-color,#fff);opacity:1}
#pad .tg ha-icon{position:static;opacity:1;--mdc-icon-size:22px}
#ptime{position:absolute;top:calc(25% - min(230px,86%) / 4);left:50%;transform:translate(-50%,-50%);display:flex;align-items:center;font:400 11px var(--paper-font-body1_-_font-family,inherit);letter-spacing:.3px;font-variant-numeric:tabular-nums;color:var(--secondary-text-color);opacity:.55;pointer-events:none;white-space:nowrap;z-index:1}#ptime[hidden]{display:none}#pad.prow #ptime{top:calc((50% - 26px - min(230px,calc(86% - 52px)) / 2) / 2)}   /* halfway between the pad's top and the ring's top */
#cog{left:8px;right:auto}
#prefs{display:none;position:absolute;inset:0;z-index:3;padding:12px 16px;box-sizing:border-box;overflow:auto;background:var(--card-background-color,#1c1c1c);border-radius:20px;flex-direction:column;gap:12px;font-size:14px;color:var(--primary-text-color);touch-action:auto;user-select:auto}#prefs.on{display:flex}   /* settings_button: quick settings */
#prefs .ph{display:flex;align-items:center;justify-content:space-between;font-weight:600;font-size:16px}#prefs .pclose{border:0;background:rgba(127,127,127,.15);color:inherit;width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center}
#prefs label{display:grid;grid-template-columns:1fr auto;gap:4px 8px}#prefs label input[type=range]{grid-column:1 / 3;width:100%;accent-color:var(--primary-color)}#prefs label.pt{align-items:center}#prefs span{opacity:.7}
#prefs .psec{margin-top:6px;font-weight:600;opacity:.8}#prefs .papp{display:grid;grid-template-columns:auto 1fr 40px;gap:6px;align-items:center;border-radius:10px;background:var(--card-background-color,#1c1c1c);position:relative}#prefs .papp.lift{z-index:3;box-shadow:0 10px 28px rgba(0,0,0,.5);background:color-mix(in srgb,var(--primary-color) 10%,var(--card-background-color,#1c1c1c))}#prefs .pdrag{display:flex;align-items:center;justify-content:center;height:34px;cursor:grab;touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;opacity:.7}#prefs .papp.off .pname{opacity:.45}
#prefs .papp .pname{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:8px 0;cursor:pointer}#prefs .papp input[type=text]{min-width:0;border:0;border-radius:8px;padding:7px 9px;background:var(--secondary-background-color);color:var(--primary-text-color);font:inherit}#prefs .papp button{border:0;border-radius:8px;height:32px;background:rgba(127,127,127,.15);color:inherit;display:flex;align-items:center;justify-content:center;padding:0}#prefs .papp button:disabled{opacity:.25}#prefs .papp ha-icon{--mdc-icon-size:20px}#prefs .pnote{font-size:13px;opacity:.65}#prefs .pgen{margin:-4px 0 0;align-self:flex-start;padding:2px 0;border:0;background:none;color:var(--primary-color);font-size:13px}#prefs .preset{margin-top:auto;border:0;background:none;color:var(--primary-color);font-size:13px;padding:6px}
#prow{display:none;position:absolute;left:4%;right:4%;bottom:8px;justify-content:space-between}#pad.prow #prow{display:flex}   /* player_buttons: the bottom row of Apple's Remote app */
#prow .tg{position:static;display:flex;width:48px;height:48px;background:none;opacity:.7}#prow .tg:active{background:rgba(127,127,127,.2)}#prow svg{width:30px;height:30px}#prow .tg ha-icon{--mdc-icon-size:28px}
#pad.prow .logo,#pad.prow .ringw{top:calc(50% - 26px)}#pad.prow .ringw{height:min(230px,calc(86% - 52px))}
#kb{display:none;flex:0 0 auto}
#kb.on{display:block}
#kb input{width:100%;box-sizing:border-box;height:44px;border:0;border-radius:12px;padding:0 14px;background:var(--rs);color:var(--primary-text-color);font:16px var(--paper-font-body1_-_font-family,system-ui);outline:2px solid var(--primary-color)}
.row{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
#vpop{position:fixed;inset:0;width:100%;height:100%;margin:0;border:0;padding:0;background:rgba(0,0,0,.18);backdrop-filter:var(--yadash-lite-blur,blur(6px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(6px));color:#fff;font:600 14px system-ui,sans-serif;text-align:center;overflow:hidden;transition:opacity .4s;touch-action:none;user-select:none;-webkit-user-select:none}
#vpop .b{position:absolute;left:50%;transform:translateX(-50%);width:min(60vw,calc(76vh * .47));top:12%;height:76%;border-radius:32px;background:rgba(46,51,60,.6);backdrop-filter:var(--yadash-lite-blur,blur(10px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(10px));box-shadow:0 4px 18px rgba(0,0,0,.45);overflow:hidden}
#vpop .f{position:absolute;left:0;right:0;bottom:0;height:0;background:linear-gradient(rgba(125,190,255,.6),rgba(60,130,240,.6))}
#vpop .n{position:absolute;left:0;right:0;top:14px;text-shadow:0 1px 4px #000;padding:0 12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#vpop .v{position:absolute;left:0;right:0;bottom:16px;text-shadow:0 1px 5px #000;font-size:44px;font-variant-numeric:tabular-nums}
.row button{border-radius:12px;background:var(--rs);padding:12px 4px;display:flex;align-items:center;justify-content:center;transition:background .25s,color .25s}
.row button.paused{background:color-mix(in srgb,var(--primary-color) 22%,var(--rs));color:var(--primary-color)}
.row button:active,.row button.on{filter:brightness(1.4)}
#rowa button{padding:17px 4px}
.drow button{padding:15px 4px}
.src button{position:relative}.src button .tx{display:none}:host(.pedit) .src button .tx{display:flex;position:absolute;top:4px;right:4px;width:22px;height:22px;box-sizing:border-box;border-radius:50%;align-items:center;justify-content:center;background:rgba(20,20,20,.78);border:1.5px solid rgba(255,255,255,.85);z-index:2;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.45)}:host(.pedit) .src button .tx ha-icon{--mdc-icon-size:13px;width:13px;height:13px;color:#fff !important;opacity:1 !important;filter:none;pointer-events:none;position:static;display:flex}:host(.pedit) .src button{cursor:grab;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}:host(.pedit) .src img,:host(.pedit) .src ha-icon{-webkit-user-drag:none;-webkit-touch-callout:none;pointer-events:none}
.row button.off{color:var(--error-color)}
button[hidden]{display:none !important}
</style>
<ha-card class="${String(c.height).trim() === "auto" ? "auto" : ""}">
  <div class="src" id="src"></div>
  <div id="pad">
    <div id="seekinfo"></div>
    <div id="ptime" hidden></div>
    <button class="tg" id="cog" title="Settings"><ha-icon icon="mdi:cog-outline"></ha-icon></button>
    <div id="prefs"></div>
    <button class="tg" id="kbbtn" title="Keyboard"><ha-icon icon="mdi:keyboard"></ha-icon></button>
    <svg class="logo"></svg>
    <div class="ringw"><div class="ring"></div></div>
    <div id="prow"><button class="tg" data-p="back" title="Skip back (hold = rewind)"><ha-icon icon="mdi:rewind"></ha-icon></button><button class="tg" data-p="info" title="Info"><ha-icon icon="mdi:information-outline"></ha-icon></button><button class="tg" data-p="fwd" title="Skip forward (hold = fast forward)"><ha-icon icon="mdi:fast-forward"></ha-icon></button></div>
  </div>
  <div id="pbar" hidden><div class="tr"><div class="fi"></div><div class="tip"></div></div></div>
  <div id="kb"><input type="text" placeholder="Type to the Apple TV" autocomplete="off" autocapitalize="off" enterkeyhint="done"></div>
  <div class="row" id="rowa">
    <button id="pwr" title="Power: tap = control centre, hold = sleep, wakes the Apple TV when it is asleep"><ha-icon icon="mdi:power"></ha-icon></button>
    <button data-k="back" title="Back"><ha-icon icon="mdi:chevron-left"></ha-icon></button>
    <button data-k="home" title="TV / Home"><ha-icon icon="mdi:television"></ha-icon></button>
    <button data-k="play" title="Play / pause"><ha-icon icon="mdi:play-pause"></ha-icon></button>
  </div>
  <div class="row" id="rowb">
    <button data-k="vdown" title="Volume down"><ha-icon icon="mdi:volume-minus"></ha-icon></button>
    <button id="vol" title="Volume"><ha-icon icon="mdi:volume-high"></ha-icon></button>
    <button id="mute" title="Mute"><ha-icon icon="mdi:volume-mute"></ha-icon></button>
    <button data-k="vup" title="Volume up"><ha-icon icon="mdi:volume-plus"></ha-icon></button>
    <button data-k="switcher" title="App switcher (double-press TV / Home)"><ha-icon icon="mdi:card-multiple-outline"></ha-icon></button>
  </div>
</ha-card>`;
    const $ = s => this.shadowRoot.querySelector(s);
    this.shadowRoot.querySelectorAll("[data-p]").forEach(b => {   // skip buttons: tap = skip skip_seconds, hold = rewind / fast forward (the arrow key held, as on the Siri Remote) until you let go
      const key = { back: "left", fwd: "right" }[b.dataset.p]; let t = null, beat = null, held = false;
      const send = down => { try { this._hass.connection.sendMessagePromise({ type: "apple_tv_remote/key", entity_id: this._c.entity, key, down }).catch(() => {}); } catch (e) {} };
      const stop = () => { clearTimeout(t); t = null; if (beat != null) { clearInterval(beat); beat = null; send(false); b.classList.remove("on"); } };
      this._regHold(stop);
      if (key) {
        b.onpointerdown = e => { if (!e.isPrimary || e.button !== 0) return; stop(); held = false; t = setTimeout(() => { held = true; this._buzz(); b.classList.add("on"); send(true); beat = setInterval(() => send(true), 1000); }, 450); };
        b.onpointerup = b.onpointerleave = b.onpointercancel = e => { if (e.isPrimary) stop(); };
      }
      b.onclick = () => { if (held) { held = false; return; } this._buzz(); this._player(b.dataset.p); };
    });
    this.shadowRoot.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { this._buzz(); this._send(b.dataset.k); });
    // power: tap = control centre (TV key held 1 s) or wake; hold = sleep
    const pw = $("#pwr"); let pt = null, long = false;
    pw.onpointerdown = () => { long = false; clearTimeout(pt); pt = setTimeout(() => { long = true; this._buzz(); this._power(true); }, 600); };
    pw.onpointerup = pw.onpointerleave = pw.onpointercancel = () => clearTimeout(pt);
    pw.onclick = () => { if (!long) { this._buzz(); this._power(false); } };
    // volume - / +: volume down held = mute (mute_hold, as the mute button); without hold to mute, held = keep stepping (volume_repeat). Never both
    ["vdown", "vup"].forEach(k => {
      const b = $(`[data-k="${k}"]`); let held = false, t = null, beat = null;
      const stop = () => { clearTimeout(t); clearInterval(beat); t = beat = null; b.classList.remove("on"); };
      this._regHold(stop);
      b.onpointerdown = () => {
        held = false; stop();
        if (k === "vdown" && this._c.mute_hold === true) t = setTimeout(() => { held = true; this._buzz(); this._mute(); }, 600);
        else if (this._c.volume_repeat !== false && this._c.mute_hold !== true) {   // hold to repeat only without hold to mute (not both)
          const n = Math.max(1, Math.round(+this._c.volume_repeat_steps || 1)), step = () => n > 1 ? this._cmd(k === "vup" ? "volume_up" : "volume_down", { num_repeats: n, delay_secs: 0.05 }) : this._send(k);
          t = setTimeout(() => { held = true; b.classList.add("on"); this._buzz(); step(); beat = setInterval(step, Math.max(80, +this._c.volume_repeat_ms || 200)); }, Math.max(150, +this._c.volume_repeat_delay || 400));
        }
      };
      b.onpointerup = b.onpointerleave = b.onpointercancel = e => { if (e.isPrimary) stop(); };
      b.onclick = () => { if (held) { held = false; return; } this._buzz(); this._send(k); };
    });
    $("#mute").onclick = () => { this._buzz(); this._mute(); };
    $("#vol").onclick = () => { this._buzz(); this._volOpen(); };
    // keyboard: typing is mirrored to the focused text field (apple_tv.set_keyboard_text)
    const kbi = $("#kb input");
    kbi.addEventListener("input", () => this._text(kbi.value));
    kbi.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter") { kbi.blur(); this._send("ok"); } });
    $("#kbbtn").onclick = () => { this._buzz(); const shown = $("#kb").classList.contains("on"); this._kbMode = shown ? "hide" : "show"; this._refresh(); if (!shown) setTimeout(() => kbi.focus(), 50); };   // toggles the text box, also while it opened by itself
    $("#cog").onclick = () => { this._buzz(); this._prefsOpen(!$("#prefs").classList.contains("on")); };
    this._pad($("#pad"));
    // the tile strip scrolls sideways on its own: while it can scroll, a sideways drag on it must not reach page / pop-up gestures (side swipes).
    // A vertical drag is not the strip's business and passes, so swiping down on it closes a pop-up like anywhere else
    const strip = $("#src"); let gx = 0, gy = 0, gax = null;
    const gpt = e => (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e;
    ["touchstart", "pointerdown"].forEach(t => strip.addEventListener(t, e => { const q = gpt(e); gx = q.clientX; gy = q.clientY; gax = null; }, { passive: true }));
    ["touchmove", "pointermove"].forEach(t => strip.addEventListener(t, e => {
      const q = gpt(e), dx = Math.abs(q.clientX - gx), dy = Math.abs(q.clientY - gy);
      if (!gax && Math.max(dx, dy) > 6) gax = dx >= dy ? "h" : "v";
      if (gax === "h" && strip.scrollWidth > strip.clientWidth + 1) e.stopPropagation();
    }, { passive: true }));
    ["touchend", "touchcancel", "pointerup"].forEach(t => strip.addEventListener(t, e => { if (gax === "h" && strip.scrollWidth > strip.clientWidth + 1) e.stopPropagation(); }, { passive: true }));
    strip.addEventListener("wheel", e => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && strip.scrollWidth > strip.clientWidth + 1) e.stopPropagation(); }, { passive: true });
    if (this._ro) this._ro.disconnect();
    if (window.ResizeObserver) { this._ro = new ResizeObserver(() => { const w = $("ha-card").clientWidth; if (w === this._lw) return; this._lw = w; this._layout(); this._sizePad(); }); this._ro.observe($("ha-card")); }
    this._tilesDrag(this.shadowRoot.querySelector("#src"));
    mousePages(this.shadowRoot.querySelector("#src"), () => this._panelOn());   // a mouse drags the app pages like a finger swipes them
    this._btn = null; this._applyRows();
    this._refresh();
  }
  _applyRows() {   // button_rows: put the buttons in the rows you chose (the buttons keep their handlers; the ones left out wait in a hidden box)
    const sr = this.shadowRoot, q = s => sr.querySelector(s), br = this._c.button_rows;
    if (!this._btn) this._btn = { power: q("#pwr"), back: q('[data-k="back"]'), home: q('[data-k="home"]'), play: q('[data-k="play"]'), vdown: q('[data-k="vdown"]'), vol: q("#vol"), mute: q("#mute"), vup: q('[data-k="vup"]'), switcher: q('[data-k="switcher"]') };
    this._dyn = Array.isArray(br) && br.length > 0;
    if (!this._dyn) return;
    const card = q("ha-card"), L = br.filter(r => r === "pad" || Array.isArray(r)).map(r => Array.isArray(r) ? r.slice() : r); if (!L.includes("pad")) L.unshift("pad");   // a copy: the saved layout is not changed by what the card adapts here
    { const iv = L.findIndex(r => Array.isArray(r) && r.includes("vol"));   // volume - / + that sit in another row than the slider button (an older save) join it
      if (iv >= 0) ["vdown", "vup"].forEach(k => { const j = L.findIndex(r => Array.isArray(r) && r.includes(k)); if (j >= 0 && j !== iv) { L[j] = L[j].filter(x => x !== k); const r = L[iv], p = r.indexOf("vol"); r.splice(k === "vdown" ? p : p + 1, 0, k); } });
      for (let i = L.length - 1; i >= 0; i--) if (Array.isArray(L[i]) && !L[i].length) L.splice(i, 1); }
    { const vs = this._vsOn(), keys = L.flatMap(r => Array.isArray(r) ? r : []), has = k => keys.includes(k);   // a layout saved with the slider button has no volume - / + (and the other way round): swap them, so the volume is always on the card
      L.forEach((r, i) => { if (!Array.isArray(r)) return;
        if (!vs && !has("vdown") && !has("vup") && r.includes("vol")) L[i] = r.flatMap(k => k === "vol" ? ["vdown", "vup"] : [k]);
        else if (vs && !has("vol") && (r.includes("vdown") || r.includes("vup"))) { let put = false; L[i] = r.flatMap(k => k === "vdown" || k === "vup" ? (put ? [] : (put = true, ["vol"])) : [k]); } }); }
    sr.querySelectorAll(".drow").forEach(r => r.remove());
    card.querySelectorAll(":scope > .row").forEach(r => r.remove());
    let hold = q("#bhold"); if (!hold) { hold = document.createElement("div"); hold.id = "bhold"; hold.hidden = true; card.appendChild(hold); }
    const frag = document.createDocumentFragment(), used = new Set();
    L.forEach(r => {
      if (r === "pad") { ["#pad", "#pbar", "#kb"].forEach(s => frag.appendChild(q(s))); return; }
      const d = document.createElement("div"); d.className = "row drow";
      r.forEach(k => { const b = this._btn[k]; if (b && !used.has(k)) { used.add(k); d.appendChild(b); } });
      if (d.children.length) frag.appendChild(d);
    });
    Object.keys(this._btn).forEach(k => { if (!used.has(k)) hold.appendChild(this._btn[k]); });
    q("#src").after(frag);
  }
  _fitRows() {   // a row shows only its visible buttons, evenly; a row with none is gone
    this.shadowRoot.querySelectorAll(".drow").forEach(r => { const n = [...r.children].filter(b => !b.hidden && b.style.display !== "none").length; r.style.display = n ? "" : "none"; r.style.gridTemplateColumns = "repeat(" + (n || 1) + ",1fr)"; });
  }

  _buzz() {
    if (!this._c.haptics) return;
    try { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); } catch (e) {}
    try { navigator.vibrate && navigator.vibrate(8); } catch (e) {}
  }
  // The player's state. Apps in idle_paused_apps (default Netflix) report nothing while paused: the Apple TV then says "idle", or shows the
  // paused music session it still has (a Music song, with its length). Both are read as that app being paused.
  _st() {
    const st = this._hass && this._hass.states[this._c.entity]; if (!st) return st;
    const a = st.attributes || {}, app = norm(a.source || a.app_name || a.app || ""), lc = app.toLowerCase();
    const list = [].concat(this._c.idle_paused_apps === undefined ? ["Netflix"] : this._c.idle_paused_apps).join(",").split(",").map(x => norm(x).toLowerCase()).filter(Boolean), quiet = n => !!n && (list.includes("*") || list.includes(n.toLowerCase()));
    if (this._seen !== st) {   // decided once per state HA reports: a paused session of another app right after Netflix (playing / idle) is a left-over
      const prev = this._seenSt; this._seen = st; this._seenSt = st;
      if (st.state !== "paused") this._left = null;
      // only a music session (a paused video of another app is real: you switched apps)
      else if (prev && prev.state !== "paused" && !this._left && a.media_content_type === "music") { const pa = prev.attributes || {}, papp = norm(pa.source || pa.app_name || pa.app || ""); if (papp && papp.toLowerCase() !== lc && quiet(papp)) this._left = { app: papp, id: pa.app_id }; }
    }
    let fake = null;
    if (st.state === "idle" && quiet(app)) fake = { ...st, state: "paused" };
    else if (st.state === "paused" && this._left)   // stays so until the Apple TV reports something else than paused
      fake = { ...st, state: "paused", attributes: { friendly_name: a.friendly_name, supported_features: a.supported_features, app_name: this._left.app, app_id: this._left.id } };
    if (!fake) return st;
    if (this._stRaw !== st) { this._stRaw = st; this._stFake = fake; }   // the same object while HA's state is unchanged
    return this._stFake;
  }

  // The remote entity, the config entry and the keyboard sensor are found from the media player: first in the frontend's entity list
  // (same device), and the integration answers the rest (config entry id) over a websocket command. Options win when set.
  _resetRemoteInfo() {
    this._info = this._infoFor = this._infoRequest = this._remoteId = this._remoteFor = null;
    this._touchBroken = 0;
  }
  _resetIcons() {
    this._icons = this._ids = this._iconsFor = this._iconRequest = null;
    clearTimeout(this._iconRetry); this._iconRetry = null;
  }
  _resolve() {
    const c = this._c, h = this._hass; if (!c || !h) return;
    if ((!this._remoteId && Date.now() - (this._remoteAt || 0) > 10000) || this._remoteFor !== c.entity) {   // no remote found: look again only every 10 s (the scan walks every registry entry)
      this._remoteFor = c.entity; this._remoteAt = Date.now();
      let r = c.remote || (c.entity.startsWith("remote.") ? c.entity : null);
      const reg = h.entities && h.entities[c.entity];
      if (!r && reg && reg.device_id) r = Object.keys(h.entities).find(i => i.startsWith("remote.") && h.entities[i].device_id === reg.device_id && h.entities[i].platform === reg.platform) || null;
      this._remoteId = r;
    }
    // ask again when the answer was "no" (or failed) and is older than 15 s: switching profiles or a reconnect drops the Apple TV's connection
    // for a moment, and an answer from that moment switched touch off until the card was opened anew
    const stale = this._infoFor === c.entity && (!this._info || this._info.touch === false) && Date.now() - (this._infoAt || 0) > 15000;
    if ((this._infoFor !== c.entity || stale) && h.connection && this.isConnected && !this._infoRequest) {
      const request = this._infoRequest = {};
      this._infoAt = Date.now();
      h.connection.sendMessagePromise({ type: "apple_tv_remote/info", entity_id: c.entity })
        .then(r => {
          if (this._infoRequest !== request) return;
          this._info = r; this._infoFor = c.entity;
          if (!this._remoteId && r.remote) this._remoteId = this._c.remote || r.remote;
        })
        .catch(() => { if (this._infoRequest === request) { this._info = null; this._infoFor = c.entity; } })
        .finally(() => { if (this._infoRequest === request) { this._infoRequest = null; this._refresh(); } });
    }
  }
  _remote() { return this._c.remote || this._remoteId || (this._info && this._info.remote) || null; }
  _kbSensor() { return this._c.keyboard_sensor || (this._info && this._info.keyboard_sensor) || null; }
  _awake() {   // the remote entity is "on" while the Apple TV is awake; without it use the media player
    const h = this._hass, r = this._remote(), rs = r && h && h.states[r], ms = this._st();
    if (rs && !["unavailable", "unknown"].includes(rs.state)) return rs.state === "on";
    return !!ms && !["off", "standby", "unavailable", "unknown"].includes(ms.state);
  }
  _cmd(command, extra = {}) {
    const r = this._remote(); if (!this._hass || !r) return;
    this._hass.callService("remote", "send_command", { entity_id: r, command, ...extra }).catch(e => this._say("Apple TV: " + (e && e.message || "command failed")));
  }
  _text(text) {
    const id = this._info && this._info.config_entry_id; if (!this._hass || !id) return;
    const hass = this._hass;
    this._pendingText = { hass, id, text };
    if (this._textRunning) return;
    this._textRunning = true;
    const send = async () => {
      try {
        while (this._pendingText) {
          const next = this._pendingText;
          this._pendingText = null;
          if (!this.isConnected || this._info?.config_entry_id !== next.id) continue;
          await next.hass.callService("apple_tv", "set_keyboard_text", { config_entry_id: next.id, text: next.text }).catch(() => {});
        }
      } finally { this._textRunning = false; }
    };
    send();
  }
  // player_buttons: the bottom row of Apple's Remote app. Skip = 10 s back / forward (pyatv), info = Down (opens the player's info panel),
  // (no subtitle button: the Apple TV's subtitle setting does not switch the subtitles of the video playing). Needs the integration
  // volume pop-up (volume_slider): a full-screen vertical slider in the top layer, as the media players' volume slider. Drag up / down from the
  // current level (where you touch does not matter); a tap beside the bar closes it, and it closes 5 s after the last touch
  _volOpen() {
    const sr = this.shadowRoot; let p = this._vp;
    if (!p) {
      const el = document.createElement("div"); el.id = "vpop"; el.setAttribute("popover", "manual");
      el.innerHTML = '<div class="b"><div class="f"></div><div class="n"></div><div class="v"></div></div>'; sr.appendChild(el);
      const bar = el.querySelector(".b");
      p = this._vp = { el, open: false, drag: false, last: 0, cur: 0, want: null, pend: null };
      p.draw = v => { p.cur = Math.min(1, Math.max(0, v)); el.querySelector(".f").style.height = p.cur * 100 + "%"; el.querySelector(".v").textContent = Math.round(p.cur * 100) + "%"; };
      const go = again => {   // plain throttle while moving; on release the final level goes again shortly after (a call that lands mid-change can be dropped)
        p.pend = null; if (p.want === null) return; const v = p.want, e = this._volEnt(); p.last = Date.now();
        this._hass.callService("media_player", "volume_set", { entity_id: e, volume_level: v }).catch(() => {});
        if (again) setTimeout(() => this._hass.callService("media_player", "volume_set", { entity_id: e, volume_level: v }).catch(() => {}), 600); else p.want = null;
      };
      const set = (v, fin) => {
        p.draw(v); p.want = Math.round(p.cur * 1000) / 1000;
        if (fin) { clearTimeout(p.pend); p.pend = null; go(true); p.want = null; }
        else if (Date.now() - p.last > 260) go(); else if (!p.pend) p.pend = setTimeout(go, Math.max(20, 260 - (Date.now() - p.last)));
      };
      p.arm = () => { clearTimeout(p.t); p.t = setTimeout(() => this._volClose(), 5000); };
      let y0 = 0, p0 = 0, out = false, tick = -1;
      el.onpointerdown = ev => {
        ev.preventDefault(); ev.stopPropagation(); clearTimeout(p.t);
        if (!ev.composedPath().includes(bar)) { out = true; return; }   // close after the tap's click
        out = false; p.drag = true; y0 = ev.clientY; p0 = p.cur; try { bar.setPointerCapture(ev.pointerId); } catch (x) {}
      };
      el.onpointermove = ev => { if (!p.drag) return; ev.preventDefault(); set(p0 + (y0 - ev.clientY) / bar.getBoundingClientRect().height);
        const pc = Math.round(p.cur * 100); if (pc !== tick && pc % 5 === 0) this._buzz(); tick = pc; };   // a light tick every 5 %
      el.onpointerup = el.onpointercancel = ev => { ev.preventDefault(); ev.stopPropagation(); if (ev.type === "pointercancel") out = false; if (p.drag) { p.drag = false; set(p.cur, true); } p.arm(); };
      el.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); if (out && ev.target === el) this._volClose(); out = false; };
      ["touchstart", "touchmove", "touchend"].forEach(t => el.addEventListener(t, ev => { ev.stopPropagation(); if (t === "touchmove" || (t === "touchend" && !out)) ev.preventDefault(); }, { passive: false }));   // keep the backdrop click, block page gestures
      let wT;   // mouse wheel / trackpad scroll sets the volume, as in the media player card: up = louder, about 2 % per wheel notch; the final level goes 400 ms after the last scroll
      el.addEventListener("wheel", ev => {
        ev.preventDefault(); ev.stopPropagation(); if (p.drag) return;
        const dy = ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaMode === 2 ? ev.deltaY * 400 : ev.deltaY;
        clearTimeout(p.t); set(p.cur - (ev.webkitDirectionInvertedFromDevice ? -dy : dy) * 0.0002);   // natural scrolling (Safari tells)
        clearTimeout(wT); wT = setTimeout(() => { set(p.cur, true); p.arm(); }, 400);
      }, { passive: false });
    }
    const s = this._hass && this._hass.states[this._volEnt()];
    p.el.querySelector(".n").textContent = (s && s.attributes.friendly_name) || this._volEnt();
    p.draw(this._volLevel() || 0); clearTimeout(p.hideT);
    try { if (!p.el.matches(":popover-open")) p.el.showPopover(); } catch (x) {}
    p.el.style.opacity = "1"; p.el.style.pointerEvents = ""; p.open = true; p.arm();
  }
  _volClose() {
    const p = this._vp; if (!p || !p.open) return; p.open = false; p.drag = false; clearTimeout(p.t); p.el.style.opacity = "0"; p.el.style.pointerEvents = "none";
    p.hideT = setTimeout(() => { try { if (!p.open && p.el.matches(":popover-open")) p.el.hidePopover(); } catch (x) {} }, 400);   // fades out, then leaves the top layer
  }
  _vsOn() { return this._c.volume !== false && this._sliderOn() && this._volLevel() !== null; }   // the slider button is what shows now (setting on and the player reports a level)
  _sliderOn() { const v = this._c.volume_slider; return v === undefined || v === null ? !!this._volOwn() : v !== false; }   // default: on with a volume player of its own
  _volOwn() { const e = this._c.volume_entity; return typeof e === "string" && e.includes(".") ? e : null; }
  _volEnt() { const e = this._c.volume_entity; return typeof e === "string" && e.includes(".") ? e : this._c.entity; }   // the media player the volume slider shows and sets
  _volLevel() { const s = this._hass && this._hass.states[this._volEnt()], v = s && s.attributes.volume_level; return typeof v === "number" && !["off", "unavailable", "unknown"].includes(s.state) ? v : null; }
  _muteEnt() { const e = this._c.mute_entity; return typeof e === "string" && e.includes(".") ? e : this._volOwn(); }   // mute acts on mute_entity, else on the volume player (one device for volume and mute)
  async _mute() {
    const e = this._muteEnt(), h = this._hass;
    if (e && h) {   // mute_entity: mute what it is (soundbar / TV / its remote / a button, script or switch)
      const d = e.split(".")[0], s = h.states[e];
      try {
        if (d === "media_player") { const m = !(s && s.attributes.is_volume_muted); await h.callService("media_player", "volume_mute", { entity_id: e, is_volume_muted: m }); this._say(m ? "Muted" : "Sound on"); }
        else if (d === "remote") await h.callService("remote", "send_command", { entity_id: e, command: this._c.mute_command || "mute" });
        else if (d === "button" || d === "input_button") await h.callService(d, "press", { entity_id: e });
        else if (d === "script" || d === "scene") await h.callService(d, "turn_on", { entity_id: e });
        else await h.callService("homeassistant", "toggle", { entity_id: e });
      } catch (err) { this._say("Mute failed: " + (err && err.message || err)); }
      return;
    }
    try { const r = await this._hass.connection.sendMessagePromise({ type: "apple_tv_remote/player", entity_id: this._c.entity, action: "mute" }); if (!r.key) this._say(r.muted ? "Muted" : "Sound on"); }   // key: the remote's own mute key (the TV shows it)
    catch (e) { this._say("Mute not available"); }
  }
  async _player(what) {
    if (what === "info") { this._send("down"); return; }
    const ws = d => this._hass.connection.sendMessagePromise({ type: "apple_tv_remote/player", entity_id: this._c.entity, ...d });
    try {
      await ws({ action: "skip", seconds: (what === "back" ? -1 : 1) * this._c.skip_seconds });
    } catch (e) { this._say("Not available: " + (e && e.message || e)); }
  }
  _send(k) {
    const map = { up: "up", down: "down", left: "left", right: "right", ok: "select", back: "menu", home: "home", play: "play_pause", vup: "volume_up", vdown: "volume_down" };
    if (k === "switcher") return this._cmd("home", { num_repeats: 2, delay_secs: 0.2 });   // double-press of the TV / Home key
    if (map[k]) this._cmd(map[k]);   // the Apple TV has no mute key
  }
  // The core integration can stay "not connected" (Apple TV slept through a restart): every command then fails, turn_on too.
  // Ask the integration to reconnect first (it reloads the Apple TV's entry only when it really is not connected; old integration: no-op).
  async _reconnect() {
    const h = this._hass, id = this._mp() || this._remote(); if (!h || !id || !h.callWS) return false;
    if (this._recoP) return this._recoP;
    this._recoP = h.callWS({ type: "apple_tv_remote/reconnect", entity_id: id }).then(r => !!(r && r.reloaded), () => false);
    try { return await this._recoP; } finally { this._recoP = null; }
  }
  async _power(long) {
    const h = this._hass, r = this._remote(); if (!h || !r) return;
    try {
      if (!this._awake()) {
        if (await this._reconnect()) await new Promise(res => setTimeout(res, 1500));
        await h.callService("remote", "turn_on", { entity_id: r });
      } else if (long) await h.callService("remote", "turn_off", { entity_id: r });
      else this._cmd("home", { hold_secs: 1 });
    } catch (e) { this._say("Apple TV: " + (e?.message || "power command failed")); }
  }
  _mp() { return this._c.entity.startsWith("media_player.") ? this._c.entity : (this._info && this._info.media_player); }
  _app() { const st = this._st(); return st ? norm(st.attributes.source || st.attributes.app_name || st.attributes.app || "") : ""; }
  _ls(k, v) {   // browser storage, with an in-memory fallback when storage is not available (private mode, restricted frames)
    this._mem = this._mem || {};
    try { if (v === undefined) return localStorage.getItem(k) ?? this._mem[k] ?? null; localStorage.setItem(k, v); } catch (e) {}
    if (v !== undefined) this._mem[k] = v; else return this._mem[k] ?? null;
  }
  _seekTo(target) {   // one media_seek (progress bar); then check that the app really jumped, else the bar is hidden for that app
    const id = this._mp(); if (!this._hass || !id) return;
    const app = this._app(), t0 = Date.now(), p0 = posNow(this._st(), t0); this._hass.callService("media_player", "media_seek", { entity_id: id, seek_position: Math.round(target) }).catch(e => this._say("Apple TV: " + (e?.message || "seek failed")));
    setTimeout(() => {
      const st = this._st(), p = posNow(st, Date.now()), at = st && Date.parse(st.attributes.media_position_updated_at);
      if (!app || !st || p === null || !(at >= t0 - 500)) return;   // no verdict without a position reported after the jump (the Apple TV reports it only now and then)
      // "cannot jump" only when the position stayed where it was (a position in between, from the live jumps while dragging, says nothing)
      const playing = st.state === "playing" ? (Date.now() - t0) / 1000 : 0;
      if (Math.abs(p - target) > 20 && p0 !== null && Math.abs(p - (p0 + playing)) < 15 && Math.abs(target - p0) > 30) { this._ls("atvSeekStuck:" + app, "1"); this._say(app + " does not support jumping from here"); this._refresh(); } else this._ls("atvSeekStuck:" + app, "0");
    }, 5000);
  }
  // Progress bar (progress_bar): only while the player reports a real length and position and the app takes a jump (media_seek).
  // YouTube reports a made-up 20 s length, Netflix none; an app that ignored a jump (atvSeekNo, see _seekTo) loses the bar.
  _timeInfo() {   // a real position and length (YouTube reports a made-up 20 s, Netflix none)
    const st = this._st(), a = st && st.attributes || {};
    if (!st || !["playing", "paused"].includes(st.state) || !(a.media_duration > 20) || typeof a.media_position !== "number") return null;
    return { st, dur: a.media_duration };
  }
  _barInfo() {
    const st = this._st(), a = st && st.attributes || {}, app = this._app();
    if (this._c.progress_bar === false || !st || !["playing", "paused"].includes(st.state)) return null;
    if (!(a.media_duration > 20) || typeof a.media_position !== "number" || ((a.supported_features | 0) & 2) !== 2) return null;
    if (app && this._ls("atvSeekStuck:" + app) === "1") return null;
    return { st, dur: a.media_duration };
  }
  _bar() {
    const el = this.shadowRoot && this.shadowRoot.querySelector("#pbar"); if (!el) return;
    if (!el._wired) this._barWire(el);
    const i = this._barInfo(), ti = this._c.show_time !== false && this._timeInfo(); el.hidden = !i; this.shadowRoot.querySelector("#ptime").hidden = !ti;
    if (!i && !ti) { clearInterval(this._barT); this._barT = null; return; }
    if (!this._barT) this._barT = setInterval(() => this._barDraw(), 500);
    this._barDraw();
  }
  _barDraw(at) {   // at = the dragged position (seconds), else the live one
    const el = this.shadowRoot.querySelector("#pbar"), tm = this.shadowRoot.querySelector("#ptime"), ti = this._c.show_time !== false && this._timeInfo();
    if (ti && at === undefined && !el._drag) { const j = this._barJump, pos = j && Date.now() - j.at < 5000 ? j.t + (ti.st.state === "playing" ? (Date.now() - j.at) / 1000 : 0) : posNow(ti.st, Date.now()); tm.textContent = fmtT(Math.min(ti.dur, pos)) + " / " + fmtT(ti.dur); }
    if (ti && at !== undefined) tm.textContent = fmtT(at) + " / " + fmtT(ti.dur);   // while dragging the bar: where it would go
    const i = this._barInfo(); if (!i) { if (!ti) this._bar(); return; }
    if (at === undefined && el._drag) return;
    let live = posNow(i.st, Date.now()); const j = this._barJump;   // right after a jump the player still reports the old position for a moment
    if (at === undefined && j && Date.now() - j.at < 5000) { const want = j.t + (i.st.state === "playing" ? (Date.now() - j.at) / 1000 : 0); if (Math.abs(live - want) > 5) live = want; else this._barJump = null; }
    const p = Math.max(0, Math.min(i.dur, at !== undefined ? at : live));
    el.style.setProperty("--p", (p / i.dur * 100).toFixed(2) + "%");
    el.title = fmtT(p) + " / " + fmtT(i.dur); if (at !== undefined) el.querySelector(".tip").textContent = fmtT(p) + " / " + fmtT(i.dur);   // while dragging: the time above the finger
  }
  _barWire(el) {   // BAR_LIVE: ms between live jumps while dragging
    el._wired = true;
    // the bar owns its swipes: no pop-up / view swipe, no pad (the same flag and stops as the pad, see there)
    el.__ptzOn = true;
    ["touchstart", "touchmove", "touchend", "touchcancel", "mousedown", "mousemove", "mouseup", "pointerdown", "pointermove", "pointerup", "pointercancel", "wheel"].forEach(t => el.addEventListener(t, e => e.stopPropagation(), { passive: true }));
    el.addEventListener("touchmove", e => { if (e.cancelable) e.preventDefault(); }, { passive: false });   // no page scroll / browser back-swipe either
    const tr = el.querySelector(".tr"), at = e => { const r = tr.getBoundingClientRect(), i = this._barInfo(); return i ? Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))) * i.dur : null; };
    tr.addEventListener("pointerdown", e => { const t = at(e); if (t === null) return; el._drag = e.pointerId; el._lastAt = 0; el._lastT = null; el.classList.add("drag"); try { tr.setPointerCapture(e.pointerId); } catch (err) {} this._buzz(); this._barDraw(t); e.preventDefault(); e.stopPropagation(); });
    // live: while dragging, the TV follows (a media_seek at most every BAR_LIVE ms, when the spot moved at least a second); the release sends the last one
    const live = t => { const now = Date.now(); if (now - (el._lastAt || 0) < BAR_LIVE || Math.abs(t - (el._lastT ?? -1e9)) < 1) return; el._lastAt = now; el._lastT = t; const id = this._mp(); if (id) this._hass.callService("media_player", "media_seek", { entity_id: id, seek_position: Math.round(t) }).catch(() => {}); };
    tr.addEventListener("pointermove", e => { if (el._drag !== e.pointerId) return; const t = at(e); if (t !== null) { this._barDraw(t); live(t); } });
    const end = (e, go) => { if (el._drag !== e.pointerId) return; el._drag = null; el.classList.remove("drag"); const t = at(e); if (go && t !== null) { this._barDraw(t); this._barJump = { t, at: Date.now() }; this._seekTo(t); } else this._barDraw(); };
    tr.addEventListener("pointerup", e => end(e, true)); tr.addEventListener("pointercancel", e => end(e, false));
  }
  _say(t) { const el = this.shadowRoot.querySelector("#seekinfo"); el.textContent = t; el.style.display = "block"; clearTimeout(this._sayT); this._sayT = setTimeout(() => { el.style.display = "none"; }, 3500); }
  // Touch events (circles, the jog ring): like the Siri Remote and Apple's Remote app the finger goes to the Apple TV as touch events (press, moves,
  // release; coordinates 0..1000) via the integration (websocket apple_tv_remote/touch). When that fails, circles are off for a while.
  _touchFail(e, more = "") {   // touch failed: not connected (a profile switch, a reconnect) = try again in 5 s and ask the integration anew; otherwise off for 60 s
    const lost = e && e.code === "not_connected", now = Date.now();
    if (this._touchBroken && now - this._touchBroken < 60000) return;
    this._touchBroken = lost ? now - 55000 : now;
    if (lost) { this._infoFor = null; this._say("Apple TV not connected, trying again"); } else this._say("Touch scrubbing is not available" + more);
  }
  _touchOk() { return !!this._info && this._info.touch !== false && !(this._touchBroken && Date.now() - this._touchBroken < 60000); }
  // Circular scrubbing. A circle drawn right away becomes an ordinary sideways touch, `circle_turn` touch units per turn (default 1000 = one swipe across
  // the whole surface): that scrubs in every app. Put the finger down and hold it still for ring_hold ms (default 350) first, and the touch goes to the
  // rim of the Apple TV's touch surface and rests there: apps with Apple's own player then show their jog ring, and going round the drawn ring's centre
  // turns it (the finger's angle round the centre is the touch's place on the rim). circle_native_apps: apps where a plain circle uses the ring too
  _loadIcons() {
    const c = this._c, connection = this._hass?.connection;
    if (!c || c.app_icons === false || !connection || !this.isConnected) return;
    const entity = c.entity, apple = c.apple_app_icons === true;
    const key = JSON.stringify([entity, apple]);
    if (this._iconsFor === key || this._iconRequest?.key === key || this._iconRetry) return;
    const request = this._iconRequest = { key };
    const current = () => this._iconRequest === request && this.isConnected && this._c.entity === entity &&
      (this._c.apple_app_icons === true) === apple && this._c.app_icons !== false;
    const retry = () => {
      if (!current()) return;
      this._iconRetry = setTimeout(() => { this._iconRetry = null; this._loadIcons(); }, 15000);
    };
    connection.sendMessagePromise({ type: "apple_tv_remote/app_icons", entity_id: entity, apple }).then(r => {
      if (!current()) return;
      const normalized = obj => Object.fromEntries(Object.entries(obj || {}).map(([n, v]) => [norm(n).toLowerCase(), v]));
      this._icons = normalized(r.icons); this._ids = normalized(r.ids);
      if (r.retry) retry(); else this._iconsFor = key;
      const el = this.shadowRoot?.querySelector("#src");
      if (el) el.dataset.k = "";
      this._refresh();
    }).catch(retry).finally(() => { if (this._iconRequest === request) this._iconRequest = null; });
  }
  _onRing(el, x, y) {   // the finger lands on the ring drawn round the logo (a band either side of it)
    const w = el.querySelector(".ringw"), rw = w && w.getBoundingClientRect(); if (!rw || !rw.width) return false;
    const r = rw.width / 2, d = Math.hypot(x - (rw.left + r), y - (rw.top + r)); return d >= r * 0.6 && d <= r * 1.2;
  }
  _circleOn() { return this._c.circle_scrub !== false && this._touchOk(); }
  _circlePer() {   // touch units per turn for the app on screen: circle_turn_apps (built in: Netflix 2700, it scrubs less per unit), else circle_turn
    const m = { netflix: 2700 }, o = this._c.circle_turn_apps || {}; Object.keys(o).forEach(n => { m[norm(n).toLowerCase()] = Number(o[n]); });
    const v = m[this._app().toLowerCase()]; return (v > 0 ? v : Number(this._c.circle_turn) > 0 ? Number(this._c.circle_turn) : 1000) * this._circlePref("circle");
  }
  _circleTick(g) {   // haptics while going round: a light tick every 1/24 turn, like the detents of a dial
    const n = Math.floor(g.total / (Math.PI / 12)); if (n === g.tick) return; g.tick = n;
    if (!this._c.haptics) return;
    try { window.dispatchEvent(new CustomEvent("haptic", { detail: "selection" })); } catch (e) {}
    try { navigator.vibrate && navigator.vibrate(4); } catch (e) {}
  }
  _circleStart(t, el, x, y) {
    const apps = [].concat(this._c.circle_native_apps || []).join(",").split(",").map(a => norm(a).toLowerCase()).filter(Boolean);
    const ring = apps.includes("*") || apps.includes(this._app().toLowerCase()), per = this._circlePer();
    const sweepApps = [].concat(this._c.circle_sweep_apps === undefined ? ["Netflix"] : this._c.circle_sweep_apps).join(",").split(",").map(a => norm(a).toLowerCase()).filter(Boolean);
    const g = { ring, sweep: !ring && (sweepApps.includes("*") || sweepApps.includes(this._app().toLowerCase())), at: t.at, per, chain: Promise.resolve(), holdQueued: false, total: 0, tick: 0, pos: 0, lastT: 0, lastAt: performance.now(), w: 0 };
    const rw = el && el.querySelector(".ringw").getBoundingClientRect();   // going round the ring drawn on the pad: follow the finger's angle round its centre (smooth and exact, like the
    if (rw && rw.width) { const cx = rw.left + rw.width / 2, cy = rw.top + rw.height / 2; if (Math.hypot(x - cx, y - cy) >= rw.width * 0.18) { g.maybe = [cx, cy]; g.la = Math.atan2(y - cy, x - cx); g.ca = 0; g.ht = t.total || 0; } }   // jog ring), once the first part of the turn shows the finger really goes round that centre
    this._buzz(); this._circleSend(g, "press"); g.ka = setInterval(() => this._circleSend(g, "hold"), 1000); return g;   // keep-alive: a finger resting on the pad must not let the touch go (the integration lets go after 2 s without news)
  }
  _ringStart(el, x, y) {   // finger held still: a touch on the rim at the finger's angle round the pad's centre (the jog ring of Apple's player)
    const rw = el.querySelector(".ringw").getBoundingClientRect(), r = rw.width ? rw : el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, a = Math.atan2(y - cy, x - cx);
    const g = { ring: true, centre: [cx, cy], la: a, at: a, per: this._circlePer(), chain: Promise.resolve(), holdQueued: false, total: 0, tick: 0 };
    el.classList.add("armed"); this._buzz();
    const st = this._st();   // ring_pause: a playing video pauses first (the jog ring only shows on a paused video)
    if (this._c.ring_pause !== false && st && st.state === "playing") g.chain = Promise.resolve().then(() => this._hass.callService("media_player", "media_pause", { entity_id: this._c.entity })).catch(() => {}).then(() => new Promise(r => setTimeout(r, 300)));
    this._circleSend(g, "press"); g.ka = setInterval(() => this._circleSend(g, "hold"), 1000); return g;
  }
  _circleSend(g, action, total) {
    if (action === "release") clearInterval(g.ka);   // total = how far the finger has turned (radians, clockwise positive); moves are coalesced like in _touchSend
    if (total !== undefined) {
      if (!g.ring) {   // apps without the jog ring: turning faster scrubs further per turn (circle_accel; 0 = the same distance at any speed)
        const now = performance.now(), d = total - g.lastT; g.lastT = total; g.lastAt = now;
        (g.hist = g.hist || []).push([now, total]); while (g.hist.length > 2 && now - g.hist[0][0] > 200) g.hist.shift();   // turning speed over the last 0.2 s (rad/s): per event it spiked, and every spike was a jump
        g.w = Math.abs(total - g.hist[0][1]) / Math.max(0.05, (now - g.hist[0][0]) / 1000);
        const a = this._circlePref("accel"), gain = a ? Math.min(3, Math.max(0.1, Math.pow(g.w / 5, a))) : 1;   // 5 rad/s (a turn in 1.3 s) = the plain distance
        let step = d;   // direction lock: a slow finger wobbles, and every wobble back made the scrub twitch left and right. Turning back counts once it adds up to CIRCLE.back
        if (!g.dir && d) g.dir = Math.sign(d);
        if (d * g.dir < 0) { g.back = (g.back || 0) + d; step = 0; if (Math.abs(g.back) >= CIRCLE.back) { g.dir = -g.dir; step = d; g.back = 0; } }   // turned back for real: go back from here (the held-back wobble is not made up, that was a jump)
        else if (g.back) { const r = g.back + d; if (Math.sign(r) === Math.sign(g.back)) { g.back = r; step = 0; } else { g.back = 0; step = r; } }   // going on again: first win back the wobble
        g.pos += step / (2 * Math.PI) * g.per * gain;
      }
      g.total = total; this._circleTick(g);
    }
    if (action === "hold") { if (g.holdQueued) return; g.holdQueued = true; }
    g.chain = g.chain.then(async () => {
      if (action === "hold") g.holdQueued = false;
      const send = (act, start) => { const turned = start ? 0 : g.total; const msg = g.ring ? { axis: "ring", x: Math.round((g.at + turned) * 440), y: 500 } : { ...(g.sweep ? { axis: "sweep", ...(act === "press" && this._circlePref("circle") !== 1 ? { pace: this._circlePref("circle") } : {}) } : {}), x: Math.round(500 + (start ? 0 : g.pos)), y: 500 }; return this._hass.connection.sendMessagePromise({ type: "apple_tv_remote/touch", entity_id: this._c.entity, action: act, ...msg }); };   // 440 = the radius of the rim in touch units
      try { await send(action, action === "press"); }
      catch (e) {
        const fatal = e && (e.code === "not_supported" || e.code === "not_connected");   // only these mean touch does not work; anything else (the touch was let go after a rest, a hiccup) starts a new touch where the finger is
        if (!fatal && action === "hold") { try { await send("press", false); return; } catch (e2) { if (!(e2 && (e2.code === "not_supported" || e2.code === "not_connected"))) return; } }
        else if (!fatal) return;
        this._touchFail(e);
      }
    });
  }
  async _tile(it) {
    const h = this._hass, id = this._c.entity.startsWith("media_player.") ? this._c.entity : (this._info && this._info.media_player); if (!h || !id) return;
    const off = () => ["off", "standby"].includes(this._hass?.states[id]?.state);
    if (off() && await this._reconnect()) await new Promise(res => setTimeout(res, 1500));   // reconnected: give the state a moment
    try {
      if (off()) {
        await h.callService("media_player", "turn_on", { entity_id: id });
        for (let i = 0; i < 20 && off(); i++) await new Promise(r => setTimeout(r, 300));
      }
      await h.callService("media_player", "select_source", { entity_id: id, source: it.raw });
    } catch (e) { this._say("Apple TV: " + (e?.message || "could not open the app")); }
  }

  _refresh() {
    if (!this.shadowRoot || !this._c) return;
    const c = this._c, st = this._st(), $ = s => this.shadowRoot.querySelector(s);
    if (!this._awake() && this.offsetWidth > 0 && Date.now() - (this._recoT || 0) > 60000) { this._recoT = Date.now(); this._reconnect(); }   // remote on screen, Apple TV looks off: make sure the integration is connected
    const pb = !this._dyn && c.power_position === "bottom", vol = c.volume !== false, sw = c.app_switcher !== false && !pb;   // power at the bottom takes the app switcher's place
    if (!this._dyn && pb !== ($("#pwr").parentElement.id === "rowb")) { if (pb) $("#rowb").appendChild($("#pwr")); else $("#rowa").insertBefore($("#pwr"), $("#rowa").firstChild); }
    const mb = vol && c.mute_button !== false;   // mute button: the Siri Remote's mute key or mute_entity
    const lvl = this._volLevel(), vs = vol && this._sliderOn() && lvl !== null;   // volume slider: only when the volume player reports its level
    if (this._dyn && this._vsLast !== vs) { this._vsLast = vs; this._applyRows(); }   // button_rows: the layout follows the slider / volume - + choice
    $('[data-k="vdown"]').hidden = $('[data-k="vup"]').hidden = !vol || vs; $("#vol").hidden = !vs; $('[data-k="switcher"]').hidden = !sw; $("#mute").hidden = !mb;
    { const pct = Math.round((lvl || 0) * 100), ic = pct === 0 ? "mdi:volume-off" : pct < 34 ? "mdi:volume-low" : pct < 67 ? "mdi:volume-medium" : "mdi:volume-high", h = $("#vol ha-icon");
      if (h.getAttribute("icon") !== ic) h.setAttribute("icon", ic);
      if (!vs) this._volClose(); else if (this._vp && this._vp.open && !this._vp.drag && Date.now() - (this._vp.last || 0) > 1500) this._vp.draw(lvl); }   // the pop-up follows the player's level
    { const me = this._muteEnt(), ms = me && this._hass && this._hass.states[me], m = !!(ms && ms.attributes.is_volume_muted);   // a muted media player shows on the button
      $("#mute").classList.toggle("paused", m); const mi = $("#mute ha-icon"), ic = m ? "mdi:volume-off" : "mdi:volume-mute"; if (mi.getAttribute("icon") !== ic) mi.setAttribute("icon", ic); }
    this._bar();
    { // play / pause button: shows what a press does (pause while playing, play while paused), tinted while paused; unknown = both
      const b = $('[data-k="play"]'), s0 = st && st.state, ic = s0 === "playing" ? "mdi:pause" : s0 === "paused" ? "mdi:play" : "mdi:play-pause", hi = b.querySelector("ha-icon");
      if (hi.getAttribute("icon") !== ic) hi.setAttribute("icon", ic);
      b.classList.toggle("paused", s0 === "paused"); b.title = s0 === "playing" ? "Pause" : s0 === "paused" ? "Play" : "Play / pause"; }
    const vt = c.volume_row === "top"; if (!this._dyn && vt !== ($("#rowb").nextElementSibling === $("#pad"))) { if (vt) $("#pad").before($("#rowb")); else $("#rowa").after($("#rowb")); }   // volume_row top: the volume row sits above the pad
    const nav = [].concat(c.nav_order || ["back", "home", "play"]).join(",").split(",").map(k => k.trim()).filter(k => ["back", "home", "play"].includes(k));   // nav_order: order of back, TV / Home and play / pause
    ["back", "home", "play"].filter(k => !nav.includes(k)).concat([]).forEach(k => nav.push(k)); if (!this._dyn) nav.forEach(k => $("#rowa").appendChild($(`#rowa [data-k="${k}"]`)));
    if (this._dyn) this._fitRows(); else {
    $("#rowa").style.gridTemplateColumns = "repeat(" + (pb ? 3 : 4) + ",1fr)";
    $("#rowb").style.display = vol || sw || pb ? "" : "none";
    $("#rowb").style.gridTemplateColumns = "repeat(" + ((vol ? (vs ? 1 : 2) : 0) + (mb ? 1 : 0) + (sw ? 1 : 0) + (pb ? 1 : 0) || 1) + ",1fr)";
    }
    $("#pwr").classList.toggle("off", !this._awake());
    $("#pad").classList.toggle("circle", this._circleOn());
    $("#cog").style.display = c.settings_button === false ? "none" : "flex"; $("#pad").classList.toggle("cog", c.settings_button !== false);
    if ($("#pad").classList.contains("prow") !== (c.player_buttons === true)) { $("#pad").classList.toggle("prow", c.player_buttons === true); this._sizePad(); }
    if (this._logoFor !== (c.logo_text || "") || !$("#pad .logo").firstChild) { this._logoFor = c.logo_text || ""; logoSvg($("#pad .logo"), this._logoFor); }
    const ks = this._kbSensor(), kst = ks && this._hass && this._hass.states[ks];
    const hasEntry = !!(this._info && this._info.config_entry_id), focus = !!kst && kst.state === "on" && hasEntry;
    if (focus !== this._lastFocus) { this._lastFocus = focus; this._kbMode = null; }   // the Apple TV opening / closing a text field resets your choice
    const kbOn = hasEntry && (this._kbMode === "hide" ? false : this._kbMode === "show" ? c.keyboard !== false : focus);
    $("#kbbtn").style.display = c.keyboard !== false && hasEntry ? "flex" : "none";
    $("#kbbtn").classList.toggle("on", kbOn);
    if (kbOn !== $("#kb").classList.contains("on")) { $("#kb").classList.toggle("on", kbOn); if (!kbOn) $("#kb input").value = ""; this._sizePad(); }
    this._items(st);
    this._layout();
    const cur = norm(st && (st.attributes.source || st.attributes.app_name || st.attributes.app));
    $("#src").querySelectorAll("button").forEach(b => b.classList.toggle("on", !!cur && b.dataset.s === cur));
  }
  _items(st) {
    const c = this._c, el = this.shadowRoot.querySelector("#src");
    const items = buildItems(c, st), tiles = c.source_style !== "chips", rows = Math.max(0, Math.floor(Number(c.source_rows))) || 0, col = tiles && c.source_colors !== false;
    const key = tiles + "|" + col + "|" + rows + "|" + (c.app_names === false) + "|" + JSON.stringify(this._ids || {}) + "|" + JSON.stringify(c.source_icons) + "|" + JSON.stringify(this._icons || {}) + "|" + JSON.stringify(c.source_names || {}) + "|" + JSON.stringify(items);
    if (el.dataset.k === key) return;   // only rebuilt when the tiles change, never on every hass update (that reset the scroll position)
    el.dataset.k = key; el.textContent = ""; el.className = "src " + (tiles ? "tiles" + (c.app_icons !== false ? " tv" : "") + (c.app_names === false ? " nonames" : "") : "chips") + (rows ? "" : " all") + (col ? " col" : ""); this._n = items.length; this._rowsCfg = rows; this._tilesMode = tiles; this._laySig = "";
    const taken = new Set(), own = {};   // own colours: probe from the name's hash to the next free palette slot (alphabetical order keeps it stable)
    if (col) [...items].sort((x, y) => x.name.localeCompare(y.name)).forEach(it => {
      const i = iconFor(it.name, c.source_icons, this._stockDir(), this._appId(it.name)); if (i.color) { taken.add(i.color); return; }
      let k = hash(it.name) % PALETTE.length; for (let j = 0; j < PALETTE.length && taken.has(PALETTE[k]); j++) k = (k + 1) % PALETTE.length;
      own[it.name] = PALETTE[k]; taken.add(PALETTE[k]);
    });
    items.forEach(it => {
      const n = it.name, lab = appLabel(c, n), b = document.createElement("button"); b.title = lab; b.dataset.s = n; b.dataset.k = n.toLowerCase();
      if (tiles) {
        const i = iconFor(n, c.source_icons, this._stockDir(), this._appId(n)), t = document.createElement("span");
        if (col) i.color = i.color || own[n];
        if (i.color) b.style.setProperty("--ic", i.color);
        let ic;
        const real0 = c.app_icons !== false && this._icons && this._icons[n.toLowerCase()], real = real0 && /(\d+)x\1bb\./.test(real0) && c.apple_app_icons !== true ? null : real0, plate = c.app_icons !== false && !real;   // tvOS look: every tile a 5:3 icon; without a real one a colour plate with the symbol
        if (i.image && c.app_icons !== false) {   // source_icons with an image of your own (for example /local/app-logos/photos.svg): on a plate in the tile's shape
          ic = document.createElement("span"); ic.className = "plate logo" + (i.fill ? " full" : ""); ic.style.setProperty("--pc", i.color || "#000");   // fill: a whole tile image (5:3) covers the plate
          const im = document.createElement("img"); im.alt = ""; im.src = i.image; im.onerror = () => { if (i.stock) { ic.className = "plate"; ic.style.setProperty("--pc", i.color || own[n] || "#8e8e93"); im.replaceWith(Object.assign(document.createElement("ha-icon"), { icon: i.icon })); } else im.replaceWith(Object.assign(document.createElement("ha-icon"), { icon: "mdi:application-outline" })); }; ic.appendChild(im); b.classList.add("img");   // a stock tile you do not have: the card's own plate
        }
        else if (real && /\d+x\d+bb\.\w+$/.test(real) && /(\d+)x\1bb\./.test(real)) {   // a square (iPhone) icon, for Apple's own apps: centred on a 5:3 plate in the app's colour
          ic = document.createElement("span"); ic.className = "plate sq"; ic.style.setProperty("--pc", i.color || own[n] || "#3a3a3c");
          const im = document.createElement("img"); im.alt = ""; im.loading = "lazy"; im.referrerPolicy = "no-referrer"; im.src = real; im.onerror = () => { im.replaceWith(Object.assign(document.createElement("ha-icon"), { icon: i.icon })); }; ic.appendChild(im); b.classList.add("img");
        }
        else if (real) { ic = document.createElement("img"); ic.className = "appimg"; ic.alt = ""; ic.loading = "lazy"; ic.referrerPolicy = "no-referrer"; ic.src = real; ic.onerror = () => { ic.replaceWith(Object.assign(document.createElement("ha-icon"), { icon: i.icon })); }; b.classList.add("img"); }   // the app's real icon (App Store), shown from Apple's image server
        else if (plate && /^(tv|apple\s*tv\+?)$/i.test(n)) { ic = document.createElement("span"); ic.className = "plate dark"; const g = document.createElement("ha-icon"); g.setAttribute("icon", "mdi:apple"); const w = document.createElement("b"); w.textContent = "tv"; ic.append(g, w); b.classList.add("img"); }   // the TV app: black plate, Apple symbol and "tv"
        else if (plate) { ic = document.createElement("span"); ic.className = "plate"; ic.style.setProperty("--pc", i.color || own[n] || "#8e8e93"); const g = document.createElement("ha-icon"); g.setAttribute("icon", i.icon); ic.appendChild(g); b.classList.add("img"); }   // Apple's own apps: a colour plate with a symbol (the card's own design)
        else if (i.path) { ic = document.createElementNS("http://www.w3.org/2000/svg", "svg"); ic.setAttribute("viewBox", "0 0 24 24"); ic.setAttribute("width", "28"); ic.setAttribute("height", "28"); ic.innerHTML = `<path fill="currentColor" d="${i.path}"/>`; ic.style.color = i.color || "var(--secondary-text-color)"; }
        else { ic = document.createElement("ha-icon"); ic.setAttribute("icon", i.icon); }
        t.textContent = lab; b.append(ic, t);
      } else b.textContent = lab;
      b.onclick = () => { if (this._panelOn()) return; this._buzz(); this._tile(it); };   // in the cogwheel (edit) mode a tap on a tile must not start the app (it would wake the TV)
      { const x = document.createElement("span"); x.className = "tx"; x.title = "Hide this app"; const g = document.createElement("ha-icon"); g.setAttribute("icon", "mdi:close"); x.appendChild(g); x.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); if (this._panelOn()) this._hideApp(b.dataset.k); }; b.appendChild(x); }   // edit mode: an x on the tile hides the app (the cogwheel list brings it back)
      el.appendChild(b);
    });
  }
  // Tiles fill source_rows lines (10 tiles: 2 lines = 5+5, 3 lines = 4+4+2); fewer lines when everything fits; more than fit in view scroll sideways, page by page.
  _layout() {
    const el = this.shadowRoot && this.shadowRoot.querySelector("#src"); if (!el || !this._n) return;
    const rows = this._rowsCfg || 0, w = el.clientWidth, sig = this._n + "|" + rows + "|" + w + "|" + (this._tilesMode ? 1 : 0) + "|" + el.className + "|" + this._c.tiles_across;
    if (sig === this._laySig || !w) return;   // only when the tiles or the width change: it must not disturb a scroll in progress
    this._laySig = sig;
    const tv = el.classList.contains("tv"), across = Math.max(1, Math.round(Number(this._c.tiles_across)) || 4);   // tvOS tiles: tiles_across of them fill the width
    if (tv) el.style.setProperty("--tw", Math.max(56, Math.floor((w - 6 - (across - 1) * 8) / across)) + "px");   // 6 = the strip's side room for the active tile's ring
    const fits = tv ? across : Math.max(1, Math.floor((w + 8) / ((this._tilesMode ? 78 : 96) + 8))), need = Math.ceil(this._n / fits);
    const lines = Math.max(1, rows ? Math.min(rows, need) : need), page = lines * fits, pages = Math.ceil(this._n / page);
    // Page by page: the tiles in view first, left to right and top to bottom (24 tiles, 3 rows of 4: 1-12 in view, 13-24 on the next page).
    // Every page fills the same way, the last one from the top; a swipe moves one whole page (scroll snap). One page = evenly filled lines.
    const per = pages > 1 ? fits : Math.ceil(this._n / lines), cols = pages > 1 ? pages * fits : per;
    [...el.children].forEach((b, i) => {
      const pg = Math.floor(i / page), j = i - pg * page;
      b.style.gridRow = String(Math.floor(j / per) + 1); b.style.gridColumn = String(pg * fits + (j % per) + 1);
      b.classList.toggle("pgs", pages > 1 && j === 0);   // snap point: first tile of a page
    });
    el.classList.toggle("paged", pages > 1 && !!this._tilesMode);
    if (el.style.getPropertyValue("--cols") !== String(cols)) el.style.setProperty("--cols", cols);
    el.classList.remove("center");   // measure left-aligned: when nothing needs to scroll the tiles are centred instead
    if (el.scrollWidth <= el.clientWidth + 1) el.classList.add("center");
  }
  // Constant card size: with height auto the pad has the same size with and without the text box (it gives up the box's height).
  _sizePad() {
    const sr = this.shadowRoot, card = sr && sr.querySelector("ha-card"); if (!card || !card.classList.contains("auto")) return;
    const w = card.clientWidth - 24; if (w <= 0) return;
    const kb = (sr.querySelector("#kb").classList.contains("on") ? 54 : 0) - (this._c.player_buttons === true ? 56 : 0), ratio = Number(this._c.pad_ratio) > 0 ? Number(this._c.pad_ratio) : 1.3;
    const pad = sr.querySelector("#pad"); pad.style.aspectRatio = "auto"; pad.style.height = Math.max(110, Math.round(w / ratio) - kb) + "px";
  }

  _pad(el) {
    let id = null, x0 = 0, y0 = 0, sx = 0, sy = 0, t0 = 0, moved = 0, lx = 0, ly = 0, ls = 0, sv = 0, lsend = 0, circ = null, cg = null, ringT = null, holdT = null, held = null, beat = null, hk = null, hx = 0, hy = 0;
    // swipe and hold: after a sideways swipe (an arrow press) the finger stays down and still -> the arrow key is held on the Apple TV until the finger lifts
    // (fast forward / rewind in a video, repeat in a menu). Needs the integration (key down / up); swipe_hold: false = off
    // While the key is held the finger is a joystick around the spot where it rested: every `hold_notch` px outward is one step faster, back inward one step
    // slower. What "faster" means differs per app (hold_profiles, app name -> profile):
    //   cycle  (Apple TV app): fast forward keeps running by itself and each arrow press steps its speed up, the opposite arrow steps it down and on into rewind (range -5 .. 4)
    //   smooth (YouTube): the app speeds up by itself while the key is held; a step slower = let go and press again, which starts slow again
    //   step   (Netflix): the app moves in steps; the card sends the presses itself, more per second with every step
    //   hold   (any other app): the key is simply held
    const RATE = [900, 500, 330, 220, 160, 120];   // step profile: ms between presses for level -1 .. 4
    let lvl = 0, prof = "hold", keyDown = false, stepT = null, upT = null;
    const profile = () => { const m = { tv: "cycle", youtube: "smooth", netflix: "step" }, o = this._c.hold_profiles || {}; Object.keys(o).forEach(n => { m[norm(n).toLowerCase()] = String(o[n]); }); return m[this._app().toLowerCase()] || "hold"; };
    const holdKey = (k, down) => { keyDown = down; try { this._hass.connection.sendMessagePromise({ type: "apple_tv_remote/key", entity_id: this._c.entity, key: k, down }).catch(() => {}); } catch (err) {} };
    const showLvl = () => {   // cycle: stepping back past the start runs on into the other direction, so the arrows turn around there
      if (prof === "hold") return;
      const fwd = (held === "right") === (prof !== "cycle" || lvl >= 0);
      this._say((fwd ? "▶▶ " : "◀◀ ") + (prof === "cycle" && lvl < 0 ? -lvl : (lvl > 0 ? "+" + lvl : lvl)));
    };
    const startHold = k => {
      held = k; lvl = 0; prof = profile(); this._buzz();
      if (prof === "step") { const tick = () => { if (held !== k) return; this._send(k, true); stepT = setTimeout(tick, RATE[lvl + 1]); }; tick(); return; }
      holdKey(k, true); beat = setInterval(() => { if (keyDown) holdKey(k, true); }, 1000);
      if (prof === "cycle") upT = setTimeout(() => { if (held === k && keyDown) holdKey(k, false); }, 800);   // fast forward runs on by itself; from here on presses step the speed
    };
    const joy = x => {   // the finger moved while holding
      const n = Math.max(prof === "cycle" ? -5 : -1, Math.min(4, Math.round((x - hx) * (held === "right" ? 1 : -1) / (Number(this._c.hold_notch) > 0 ? Number(this._c.hold_notch) : 40))));
      if (n === lvl) return;
      while (lvl !== n) {
        const up = n > lvl; lvl += up ? 1 : -1;
        if (prof === "cycle") { if (keyDown) { clearTimeout(upT); holdKey(held, false); } this._send(up ? held : (held === "right" ? "left" : "right"), true); }
        else if (prof === "smooth" && !up) { const k = held; holdKey(k, false); setTimeout(() => { if (held === k) holdKey(k, true); }, 150); }
      }
      this._buzz(); showLvl();
    };
    const armHold = (k, x, y) => { clearTimeout(holdT); hk = k; hx = x; hy = y; holdT = setTimeout(() => { holdT = null; if (id === null) return; startHold(k); }, Number(this._c.swipe_hold_ms) > 0 ? Number(this._c.swipe_hold_ms) : 300); };   // 300 ms rest (500 felt slow, 2026-12-10)
    const endHold = () => { clearTimeout(holdT); holdT = null; if (!held) return false; clearInterval(beat); clearTimeout(stepT); clearTimeout(upT); if (keyDown) holdKey(held, false); held = null; return true; };
    const flash = () => { el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 90); };
    el.addEventListener("pointerdown", e => {
      if (id !== null || !e.isPrimary || e.button !== 0) return;
      if (e.target.closest && (e.target.closest(".tg") || e.target.closest("#prefs"))) return;
      id = e.pointerId; x0 = sx = lx = e.clientX; y0 = sy = ly = e.clientY; t0 = Date.now(); moved = 0; ls = 0; sv = 0; cg = null; circ = this._circleOn() ? { x: sx, y: sy, zone: this._onRing(el, sx, sy) } : null; endHold();
      clearTimeout(ringT); ringT = circ && circ.zone ? setTimeout(() => { ringT = null; if (id !== null && !cg && !held) { clearTimeout(holdT); holdT = null; cg = this._ringStart(el, lx, ly); } }, Number(this._c.ring_hold) > 0 ? Number(this._c.ring_hold) : 350) : null;   // held still on (or very near) the drawn ring: the jog ring; a hold elsewhere on the pad does not start it (owner 2026-12-10)
      try { el.setPointerCapture(id); } catch (err) {}
      e.preventDefault();
    });
    el.addEventListener("pointermove", e => {
      if (e.pointerId !== id) return;
      if (ringT && Math.hypot(e.clientX - sx, e.clientY - sy) > 8) { clearTimeout(ringT); ringT = null; }   // moving: no ring hold
      if (cg && cg.centre) { const a = Math.atan2(e.clientY - cg.centre[1], e.clientX - cg.centre[0]); let d = a - cg.la; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; cg.la = a;
        if (cg.debt && d && Math.sign(d) === Math.sign(cg.debt)) { const x = Math.sign(d) * Math.min(Math.abs(cg.debt), Math.abs(d)); d += x; cg.debt -= x; }   // making up the start (at most double speed)
        this._circleSend(cg, "hold", cg.total + d); return; }   // the ring: round the pad's centre
      if (cg && cg.maybe) {   // a plain circle: does it go round the drawn ring? Both measures run for the first radian; when they agree the ring's centre takes over
        const a = Math.atan2(e.clientY - cg.maybe[1], e.clientX - cg.maybe[0]); let d = a - cg.la; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; cg.la = a; cg.ca += d;
        circleTrack(circ, e.clientX, e.clientY); const ht = circ.total - cg.ht;
        if (Math.abs(ht) >= 0.6) { const r = cg.ca / ht; if (r > 0.6 && r < 1.6) cg.centre = cg.maybe; cg.maybe = null; }
        this._circleSend(cg, "hold", circ.total); return;
      }
      if (cg) { circleTrack(circ, e.clientX, e.clientY); this._circleSend(cg, "hold", circ.total); return; }   // going round: scrubbing
      if (held) { joy(e.clientX); return; }   // the key is held: the finger steers the speed
      if (circ && circ.zone) {   // started on the drawn ring: going round it scrubs (resting first = the jog ring, see ringT); a straight swipe is a swipe
        const z = ringZone(circ, el, sx, sy, e.clientX, e.clientY);
        if (z === "wait") { const dt = Math.max(1, e.timeStamp - (ls || e.timeStamp - 16)); sv = 0.6 * sv + 0.4 * Math.hypot(e.clientX - lx, e.clientY - ly) / dt; ls = e.timeStamp; lx = e.clientX; ly = e.clientY; return; }   // not clear yet: nothing sent (the finger's speed is kept for a swipe)
        if (z === "circle") {
          clearTimeout(holdT); holdT = null; clearTimeout(ringT); ringT = null;
          cg = this._circleStart({ at: circ.rz.a0, total: 0 }, el, sx, sy); if (cg.maybe) { cg.centre = cg.maybe; cg.maybe = null; }
          if (!cg.ring) el.classList.add("scrub");
          cg.la = Math.atan2(e.clientY - circ.rz.cy, e.clientX - circ.rz.cx); cg.debt = circ.rz.round || 0; this._circleSend(cg, "hold", 0); return;   // the turn before the decision is made up gradually (at once it was a jump)
        }
        circ.zone = false;   // "swipe": handled below as a normal swipe from where the finger landed
      }
      if (circ && !circ.zone && Date.now() - t0 > CIRCLE.late && Math.abs(circ.turn || 0) < CIRCLE.hint) circ = null;   // not bending yet half a second after touching down: a swipe, and it stays one even if it bends later
      if (circ) {   // perhaps the start of a circle
        circleTrack(circ, e.clientX, e.clientY);
        if (circ.on) { clearTimeout(holdT); holdT = null; cg = this._circleStart(circ, el, e.clientX, e.clientY); if (!cg.ring) el.classList.add("scrub"); return; }
        if (Math.abs(circ.turn || 0) >= CIRCLE.hint) return;   // bending: no arrow keys until it is clear whether this becomes a circle
      }
      if (holdT && Math.hypot(e.clientX - hx, e.clientY - hy) > 14) armHold(hk, e.clientX, e.clientY);   // still moving: the hold starts when the finger rests
      const c = this._c, dx = e.clientX - x0, dy = e.clientY - y0;
      moved = Math.max(moved, Math.hypot(e.clientX - sx, e.clientY - sy));
      // acceleration: slow drags step one item at a time, fast swipes repeat quickly
      const dtm = Math.max(1, e.timeStamp - (ls || e.timeStamp - 16)), v = Math.hypot(e.clientX - lx, e.clientY - ly) / dtm;
      const px0 = lx; sv = 0.6 * sv + 0.4 * v; ls = e.timeStamp; lx = e.clientX; ly = e.clientY;
      const step = stepFor(sv, Number(c.swipe_slow) || 96, Number(c.swipe_fast) || 22);
      if (c.swipe_hold !== false && !holdT) {   // a short sideways move is enough to arm the hold: it does not need a full swipe (an arrow press) first
        const mx = e.clientX - sx, my = e.clientY - sy;
        if (Math.abs(mx) >= (Number(c.hold_swipe) > 0 ? Number(c.hold_swipe) : 30) && Math.abs(mx) > 1.5 * Math.abs(my)) armHold(mx > 0 ? "right" : "left", e.clientX, e.clientY);
      }
      if (Math.abs(dx) < step && Math.abs(dy) < step) return;
      if (e.timeStamp - lsend < (Number(c.command_gap) || 140)) return;   // the Apple TV drops commands that arrive too fast; the drag keeps accumulating and fires on the next move after the gap
      const k = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
      lsend = e.timeStamp; this._buzz(); flash(); this._send(k);
      if ((k === "left" || k === "right") && c.swipe_hold !== false) armHold(k, e.clientX, e.clientY);
      x0 = e.clientX; y0 = e.clientY;   // restart so that keeping the drag repeats the key
    });
    el.addEventListener("pointerup", e => {
      if (e.pointerId !== id) return;
      const tap = moved < 12 && Date.now() - t0 < 350; id = null;
      clearTimeout(ringT); ringT = null; el.classList.remove("armed", "scrub");
      if (cg) { const g = cg; cg = null; endHold(); this._circleSend(g, "release"); if (g.ring && this._c.ring_resume !== false) g.chain = g.chain.then(() => new Promise(r => setTimeout(r, 300))).then(() => this._hass.callService("media_player", "media_play", { entity_id: this._c.entity })).catch(() => {}); return; }   // ring_resume: after the jog ring the video plays on
      if (endHold()) return;
      if (!tap) return;
      this._buzz(); flash(); this._send("ok");   // a tap anywhere = select (navigate by swiping)
    });
    const cancelAll = () => { endHold(); clearTimeout(ringT); ringT = null; el.classList.remove("armed", "scrub"); if (cg) { this._circleSend(cg, "release"); cg = null; } id = null; };
    for (const type of ["pointercancel", "lostpointercapture"]) el.addEventListener(type, e => { if (e.pointerId === id) cancelAll(); });
    this._regHold(cancelAll);
    // A pop-up around the card must not react to swipes on the pad: custom_components/tv_touchpad (swipe down to close, side swipes) skips gestures that
    // start on an element flagged __ptzOn, and the touch/pointer events stay on the pad for handlers further up. Harmless without that component.
    el.__ptzOn = true;
    ["touchstart", "touchmove", "touchend", "touchcancel", "mousedown", "mousemove", "mouseup", "pointerdown", "pointermove", "pointerup", "wheel"].forEach(t => el.addEventListener(t, e => e.stopPropagation(), { passive: true }));
  }
}
if (!customElements.get("atv-touchpad")) customElements.define("atv-touchpad", AtvTouchpad);

// ---- Visual editor (card picker / "Edit card"): ha-form with selectors, plus our own app list (drag to reorder, eye = hide, select mode) ----
const DEFAULTS = { circle_scrub: true, screen_corners: true, show_time: true, progress_bar: true, sources: true, app_switcher: true, volume: true, keyboard: true, haptics: true, keep_screen_on: true, mute_hold: false, volume_repeat: true, mute_button: true, ring_pause: true, ring_resume: true, app_icons: true, app_names: true, settings_button: true, style: "card", circle_turn: 1000, circle_accel: 1, ring_hold: 350, skip_seconds: 10, swipe_hold: true, source_style: "tiles", source_colors: true, source_rows: 1, swipe_slow: 96, swipe_fast: 22, command_gap: 140, height: "auto", pad_ratio: 1.3 };
const FIELD_LABELS = { name: "App name", icon: "Icon", color: "Colour (for example #e50914)" };
const LABELS = {
  circle_turn: ["Circle: distance per turn", "In apps without Apple's jog ring: how far one turn scrubs (1000 = one swipe across the whole touch surface). Netflix gets 2.7x (circle_turn_apps in YAML)."],
  circle_accel: ["Circle: acceleration", "A fast turn scrubs further than a slow one: 1 = with the speed (0.1x to 3x), higher = stronger, 0 = off."],
  ring_hold: ["Circle: rest for the jog ring", "Milliseconds the finger rests before circling to use the jog ring of Apple's player; the ring on the pad lights up."],
  ring_resume: ["Circle: play after the jog ring", "Letting go after scrubbing with the jog ring plays the video again."],
  ring_pause: ["Circle: pause for the jog ring", "Resting for the jog ring pauses a playing video first."],
  circle_sweep_apps: ["Circle: apps with calm swipes", "Comma-separated app names that ignore short quick swipes (Netflix): there a circle becomes calm swipes from edge to edge."],
  circle_native_apps: ["Circle: apps that always use the ring", "Comma-separated app names where even a plain circle turns the jog ring (* = every app)."],
  idle_paused_apps: ["Apps where idle means paused", "Comma-separated app names that report idle while a video is paused (default Netflix); the card treats that as paused: play button, scrubbing."],
  screen_corners: ["Follow the screen's corners", "On a phone with rounded screen corners (iOS), when the bottom button row sits in the bottom corners of the screen (a pop-up), its outer buttons get the screen's curve."],
  screen_radius: ["Screen corner radius (px)", "Usually leave empty: the card knows the iPhone screen sizes, and the cogwheel slider sets it for the phone you use. One number = for every screen; or per screen size, for example 402x874: 62."],
  show_time: ["Time on the touchpad", "Position and length of what is playing, at the top of the touchpad. Only while the app reports them (not YouTube or Netflix)."],
  progress_bar: ["Progress bar", "Between the touchpad and the buttons below it: where the video is, drag it to jump. Only shown while the app reports a real position and length and accepts the jump (the Apple TV app does; YouTube and Netflix do not)."],
  skip_seconds: ["Skip buttons (seconds)", "Seconds per press of the player buttons' skip back / forward."],
  entity: ["Apple TV", "The Apple TV media player (core Apple TV integration). Its remote is found automatically."],
  height: ["Card height", "auto = as tall as the content (default). Or any CSS value, for example 70vh or 100% to fill a pop-up; the touchpad then takes the spare space."],
  pad_ratio: ["Touchpad shape (width / height)", "Only with height auto. Higher = flatter touchpad, lower = taller."],
  sources: ["App tiles", "Show a tile for every app the Apple TV reports."],
  settings_button: ["Settings button", "A cogwheel on the pad with quick settings (swipe sensitivity, circle speed, skip seconds, volume hold, haptics, which apps show), saved in the card config."],
  volume_repeat: ["Hold volume to repeat", "Holding volume up / down keeps stepping the volume until you let go. You can't have both: only available while hold to mute is off."],
  volume_repeat_delay: ["Volume hold: delay", "Milliseconds you hold before the repeat starts (a shorter press is one step)."],
  volume_repeat_ms: ["Volume hold: interval", "Milliseconds between two repeats: lower = faster. The Apple TV may drop keys that come too fast."],
  volume_repeat_steps: ["Volume hold: steps per repeat", "Volume key presses per repeat: higher = bigger jumps. The size of one step is set by the TV or soundbar."],
  mute_hold: ["Hold volume down to mute", "Holding volume down mutes, the same as the mute button; holding it again brings the sound back. You can't have both: while this is on, hold to repeat volume is off (turn this off to get the repeat options)."],
  mute_button: ["Mute button", "A mute button in the volume row. The Siri Remote's mute key, or the mute entity when set."],
  mute_entity: ["Mute entity", "What mute acts on: a soundbar or TV media player (mute toggles), a remote (sends the mute command), a button or script (pressed / run) or a switch (toggled). Empty = the Apple TV: the mute key of the Siri Remote (the Apple TV passes it on to the TV or soundbar; needs the integration)."],
  mute_command: ["Mute command", "Only for a remote as mute entity: the command it sends, for example mute, KEY_MUTE or MUTE."],
  volume_row: ["Volume row", "Bottom: the last row of the card. Top: just above the touchpad."],
  nav_order: ["Button order", "Order of back, home and play, for example home, back, play."],
  power_position: ["Power button", "Top: first button of the top row. Bottom: last button of the volume row, in place of the app switcher."],
  app_switcher: ["App switcher button", "Double-presses the TV / Home key, which opens the app switcher."],
  volume: ["Volume buttons", "Volume down / up. The Apple TV passes them on to the TV or soundbar it is set up to control."],
  volume_slider: ["Volume slider", "One volume button that opens a full-screen volume slider (drag up / down, tap beside it to close), when the volume player reports its volume. Default: on when a volume player is set, else the volume down / up buttons."],
  volume_entity: ["Volume player", "The media player for volume, for example the soundbar or TV: the volume slider shows and sets its volume. Empty = the Apple TV (most only report a volume with HomePods or AirPlay speakers)."],
  keyboard: ["Keyboard button", "A keyboard button on the touchpad. The text box also opens by itself when a text field on the Apple TV has focus."],
  style: ["Card style", "Card = normal card. Flat = no border or shadow (for a pop-up or stack with its own frame). Transparent = no card background and see-through buttons, so the remote blends into a pop-up or blurred background."],
  haptics: ["Haptics", "Vibrate on taps (HA app haptics or the browser vibration)."],
  keep_screen_on: ["Keep screen on", "The phone or tablet screen stays on while this card is shown and the device is on."],
  source_style: ["App style", "Tiles = icon and name (known apps get their icon and colour, the rest a neutral icon), chips = name only."],
  source_rows: ["Tile rows", "How many lines of tiles. More tiles than fit go on pages: the first ones in view, left to right and top to bottom; a swipe moves one page. 0 = as many lines as needed."],
  source_colors: ["Colour the tiles", "On: brand colour for known apps, a stable own colour for every other app. Off: neutral tiles."],
  source_icons: ["App icons", "Give an app (by name) its own icon and/or colour. Overrides the built-in recognition."],
  swipe_hold: ["Swipe and hold", "Swipe sideways and keep your finger on the pad: the arrow key stays pressed until you lift, which fast forwards or rewinds a video (like holding the ring of the Siri Remote). While holding, move the finger further out to go faster and back in to go slower. Not while Seek is on."],
  player_buttons: ["Player buttons", "A row at the bottom of the pad: 10 seconds back, info, 10 seconds forward. Makes the pad taller."],
  stock_tiles: ["Tiles for Apple's apps (folder)", "Folder in your config's www (as /local/...) with whole-tile images for Apple's own apps: Apple-TV.svg, Music.svg, Photos.svg, Apple-Arcade.svg, Fitness.svg, App-Store.svg, Podcasts.svg, FaceTime.svg, Settings.svg, Search.svg, Apple-Music-Sing.svg, Home-Sharing.svg. A missing file shows the card's own tile."],
  apple_app_icons: ["iPhone icons for Apple's apps", "TV, Music, Podcasts, Fitness and Photos show their square iPhone icon from the App Store. Off: a colour plate, or your own image in source_icons."],
  app_names: ["App names", "Show the name under each app tile. Off: icons only."],
  tiles_across: ["App tiles across", "How many app tiles (tvOS shape) fill the card's width; more scroll sideways."],
  side_padding: ["Side margin (px)", "Space at the card's left and right edge; 0 = edge to edge."],
  top_padding: ["Top margin (px)", "Space above the first row (the app tiles); 0 = none."],
  bottom_padding: ["Bottom margin (px)", "Space below the last row of buttons; 0 = none."],
  app_icons: ["Real app icons", "App Store apps show their real icon (looked up on Apple's App Store by the integration), Apple's own apps a colour plate. Off: plain symbols."],
  logo_text: ["Logo text", "A word after the Apple logo on the pad, for example tv"],
  circle_scrub: ["Circle to scrub", "Go round with your finger on the pad to scrub through a video: clockwise is forward, the other way is back, for as long as you keep turning. In the Apple TV app this turns the player's own jog ring; in other apps it becomes a long sideways swipe. Needs the integration."],
  swipe_slow: ["Slow swipe distance (px)", "How far you drag for one step when you swipe slowly. Higher = less sensitive."],
  swipe_fast: ["Fast swipe distance (px)", "How far you drag for one step when you swipe fast. Lower = faster scrolling."],
  command_gap: ["Time between commands (ms)", "The Apple TV ignores commands that arrive faster than about every 140 ms."],
  hide_sources: ["Apps to hide", "Leave these apps out of the tiles (when no tiles are picked in the list above)."],
  source_names: ["Own app names", "App name -> the name shown under its tile, for example YouTube: YT."],
  swipe_sensitivity: ["Swipe sensitivity", "Multiplier for swipes: 2 = half the distance per step (more sensitive), 0.5 = twice as far. Also under the cogwheel."],
  circle_speed: ["Circle: speed", "How far a turn scrubs, as a multiplier. Also under the cogwheel."],
  circle_speed_apps: ["Circle: speed per app", "App name -> speed multiplier, for example Plex: 1.5. Set from the cogwheel while the app is open."],
  circle_accel_apps: ["Circle: acceleration per app", "App name -> acceleration, for example YouTube: 0.5. Set from the cogwheel while the app is open."],
  circle_turn_apps: ["Circle: distance per turn, per app", "App name -> units per turn (1000 = one swipe across the touch surface). Built in: Netflix: 2700."],
  hold_swipe: ["Swipe and hold: distance (px)", "Sideways movement after which resting the finger starts the hold."],
  swipe_hold_ms: ["Swipe and hold: rest (ms)", "How long the finger rests before the hold starts."],
  hold_notch: ["Swipe and hold: step (px)", "How far the finger moves outward / inward for one step faster / slower."],
  hold_profiles: ["Swipe and hold: per app", "App name -> cycle, smooth, step or hold. Built in: TV cycle, YouTube smooth, Netflix step; others hold."],
  remote: ["Remote entity", "Only needed when the remote is not found automatically."],
  keyboard_sensor: ["Keyboard focus sensor", "Only needed when it is not found automatically: the binary sensor that is on while a text field has focus."],
};
const btnCss = "padding:8px 14px;border-radius:8px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);cursor:pointer;font:inherit";
class AtvTouchpadEditor extends HTMLElement {
  _sliderShown() {   // the card shows its volume slider button only when the setting is on and the volume player reports a level
    const c = this._c, on = c.volume_slider === undefined || c.volume_slider === null ? !!c.volume_entity : c.volume_slider !== false;
    const ent = typeof c.volume_entity === "string" && c.volume_entity.includes(".") ? c.volume_entity : c.entity, s = this._hass && this._hass.states[ent], v = s && s.attributes.volume_level;
    return on && typeof v === "number" && !["off", "unavailable", "unknown"].includes(s.state);
  }
  setConfig(c) { this._c = c || {}; this._render(); }
  set hass(h) {
    this._hass = h;
    if (!this._form) return this._render();
    this._form.hass = this._formB.hass = h;
    const sig = JSON.stringify(this._appNames());   // the app list can arrive after setConfig
    if (sig !== this._sig) { this._sig = sig; this._renderList(); }
  }
  _appNames() { const st = this._hass && this._c && this._hass.states[this._c.entity]; return buildItems({ ...DEFAULTS, ...this._c, source_order: [], hide_sources: [] }, st).map(i => i.name); }
  // rows of the app list: first the apps of source_order (shown), then all other apps (shown when source_order is empty, else hidden)
  _rows() {
    const all = this._appNames(), order = (Array.isArray(this._c.source_order) ? this._c.source_order : []).map(norm).filter(Boolean), rows = [];
    order.forEach(n => { const m = all.find(a => a.toLowerCase() === n.toLowerCase()); rows.push({ name: m || n, shown: true, missing: !m }); });
    all.forEach(n => { if (!rows.some(r => r.name.toLowerCase() === n.toLowerCase())) rows.push({ name: n, shown: !order.length }); });
    return rows;
  }
  _commit(rows) {   // write source_order: empty (= all apps) while everything is shown in the natural order
    const all = this._appNames(), shown = rows.filter(r => r.shown).map(r => r.name), same = shown.length === all.length && shown.every((n, i) => n === all[i]);
    if (!shown.length && all.length) { this._renderList(); this._status("At least one app must stay shown"); return; }
    const out = { ...this._c }; if (same) delete out.source_order; else out.source_order = shown;
    this._c = out; this._rows_ = null; this._emit(out); this._renderList();
  }
  _buzz() { try { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); } catch (e) {} try { navigator.vibrate && navigator.vibrate(8); } catch (e) {} }
  _emit(out) { this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: out }, bubbles: true, composed: true })); }
  _status(t) { if (this._stat) this._stat.textContent = t || ""; }
  _listUi() {
    const box = document.createElement("div"); box.style.cssText = "margin:16px 4px 8px;display:flex;flex-direction:column;gap:8px";
    const head = document.createElement("div"); head.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px";
    const title = document.createElement("div"); title.textContent = "App tiles"; title.style.cssText = "font-weight:500";
    const mkBtn = (label, fn) => { const b = customElements.get("ha-button") ? document.createElement("ha-button") : document.createElement("button"); b.textContent = label; if (b.tagName === "BUTTON") b.style.cssText = btnCss; b.addEventListener("click", fn); return b; };
    this._selBtn = mkBtn("Select", () => { this._selMode = !this._selMode; this._sel = new Set(); if (this._filter) this._filter.value = ""; this._renderList(); });
    head.append(title, this._selBtn);
    const help = document.createElement("div"); help.textContent = "The apps your Apple TV reports. Drag to reorder, the eye hides an app (hidden apps are greyed out). Select hides or shows many at once. Without any change all apps are shown in the order the Apple TV gives."; help.style.cssText = "font-size:12px;opacity:.7";
    this._bar = document.createElement("div"); this._bar.style.cssText = "display:none;flex-direction:column;gap:6px;padding:8px;border:1px solid var(--divider-color);border-radius:10px";
    this._filter = document.createElement("input"); this._filter.type = "search"; this._filter.placeholder = "Filter by name";
    this._filter.style.cssText = "padding:8px 10px;border-radius:8px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;min-width:0;box-sizing:border-box;width:100%";
    this._filter.addEventListener("input", () => this._applyFilter());
    const mk = (label, fn) => { const b = document.createElement("button"); b.textContent = label; b.style.cssText = btnCss + ";padding:6px 10px;font-size:13px"; b.addEventListener("click", fn); return b; };
    const r1 = document.createElement("div"); r1.style.cssText = "display:flex;flex-wrap:wrap;gap:6px";
    r1.append(mk("Select shown", () => { this._visible().forEach(r => this._sel.add(r._row)); this._renderList(); }), mk("Select none", () => { this._sel = new Set(); this._renderList(); }),
      mk("Hide selected", () => this._bulk(false)), mk("Show selected", () => this._bulk(true)));
    this._count = document.createElement("div"); this._count.style.cssText = "font-size:12px;opacity:.7";
    this._bar.append(this._filter, r1, this._count);
    this._lRows = document.createElement("div"); this._lRows.style.cssText = "display:flex;flex-direction:column;gap:4px";
    const tools = document.createElement("div"); tools.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin-top:6px";
    tools.append(mkBtn("Show all apps again", () => this._resetOrder()), mkBtn("Check setup", () => this._check()));
    this._stat = document.createElement("div"); this._stat.style.cssText = "font-size:13px;min-height:18px;color:var(--primary-color)";
    const note = document.createElement("div"); note.textContent = "Check setup looks up the remote, the config entry (needed for the keyboard) and the keyboard focus sensor of this Apple TV."; note.style.cssText = "font-size:12px;opacity:.7";
    box.append(head, help, this._bar, this._lRows, tools, this._stat, note);
    return box;
  }
  _resetOrder() {
    if (!window.confirm("Show all apps again in the order the Apple TV gives?")) return;
    const out = { ...this._c }; delete out.source_order; this._c = out; this._emit(out); this._renderList(); this._status("All apps are shown again");
  }
  async _check() {
    const e = this._c && this._c.entity; if (!e || !this._hass) return this._status("Pick the Apple TV first.");
    this._status("Checking...");
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "apple_tv_remote/info", entity_id: e });
      this._status("Remote: " + (r.remote || "not found") + ". Config entry: " + (r.config_entry_id ? "found" : "not found") + ". Keyboard focus sensor: " + (r.keyboard_sensor || "not found (the keyboard button still works)") + ".");
    } catch (err) {
      this._status(err && (err.code === "unknown_command" || /unknown/i.test(String(err.message || ""))) ? "The integration has not been updated yet. Restart Home Assistant (Settings > System > Restart) and try again." : "This entity is not an Apple TV of the core Apple TV integration.");
    }
  }
  _scrollParent(el) { for (let n = el.parentElement || (el.getRootNode() && el.getRootNode().host); n; n = n.parentElement || (n.getRootNode && n.getRootNode().host)) { const cs = getComputedStyle(n); if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1) return n; } return document.scrollingElement; }
  _visible() { return [...this._lRows.children].filter(r => r._row && r.style.display !== "none"); }
  _applyFilter() { const q = (this._filter.value || "").trim().toLowerCase(); [...this._lRows.children].forEach(r => { if (r._row) r.style.display = !q || r._row.name.toLowerCase().includes(q) ? "flex" : "none"; }); this._info(); }
  _info() { if (this._count) this._count.textContent = this._sel.size + " selected, " + this._visible().length + " shown"; }
  _bulk(show) { if (!this._sel.size) return; const rows = this._model; this._sel.forEach(r => { r.shown = show; }); this._sel = new Set(); this._commit(rows); }
  _renderList() {
    if (!this._lRows) return;
    this._sel = this._sel || new Set();
    const rows = this._lRows; rows.textContent = ""; this._model = this._rows();
    this._bar.style.display = this._selMode ? "flex" : "none"; this._selBtn.textContent = this._selMode ? "Done" : "Select";
    if (!this._model.length) { const d = document.createElement("div"); d.textContent = "No apps yet. The Apple TV has not reported its app list (is it on, and is the Apple TV picked above?)."; d.style.cssText = "font-size:13px;opacity:.7"; rows.appendChild(d); return; }
    const iconBtn = (icon, title, fn) => { const b = document.createElement("button"); const ic = document.createElement("ha-icon"); ic.setAttribute("icon", icon); ic.style.setProperty("--mdc-icon-size", "20px"); b.appendChild(ic); b.title = title; b.style.cssText = "flex:none;width:30px;height:30px;border:0;background:none;color:var(--secondary-text-color);cursor:pointer;padding:0;border-radius:50%;display:inline-flex;align-items:center;justify-content:center"; if (fn) b.addEventListener("click", fn); return b; };
    this._model.forEach(r => {
      const row = document.createElement("div"); row._row = r; row.style.cssText = "display:flex;align-items:center;gap:2px;padding:0 6px;border:1px solid var(--divider-color);border-radius:10px;min-height:34px;background:var(--card-background-color);box-sizing:border-box";
      if (!r.shown || r.missing) row.style.opacity = ".4";
      let handle;
      if (this._selMode) {
        const cell = document.createElement("div"); cell.style.cssText = "flex:none;width:46px;height:34px;display:flex;align-items:center;justify-content:center";
        const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = this._sel.has(r); cb.style.cssText = "width:20px;height:20px;margin:0;pointer-events:none;accent-color:var(--primary-color)"; cell.appendChild(cb); handle = cell;
        row.style.cursor = "pointer"; row.addEventListener("click", () => { if (this._sel.has(r)) this._sel.delete(r); else this._sel.add(r); cb.checked = this._sel.has(r); this._info(); });
      } else { handle = iconBtn("mdi:drag-horizontal-variant", "Drag to reorder"); handle.style.cursor = "grab"; handle.style.touchAction = "pan-y"; handle.style.userSelect = "none"; handle.style.webkitUserSelect = "none"; handle.style.webkitTouchCallout = "none"; }
      const nm = document.createElement("span"); nm.textContent = r.name + (r.missing ? " (not on this Apple TV)" : ""); nm.style.cssText = "flex:1;min-width:0;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
      row.append(handle, nm);
      if (!this._selMode) row.append(iconBtn(r.shown ? "mdi:eye" : "mdi:eye-off", r.shown ? "Hide this app" : "Hidden: show this app", () => { r.shown = !r.shown; this._commit(this._model); }));
      if (!this._selMode) {   // drag by the handle: the row lifts (scale + shadow), follows the finger and the others flow out of its way; it settles into its slot on release
        const EASE = "cubic-bezier(.2,.8,.2,1)", GAP = 4;
        let st = null;
        const place = () => {   // the lifted row follows the pointer; the rows it has passed flow aside by its height
          if (!st) return;
          const dy = st.y - st.y0 + (st.scroller ? st.scroller.scrollTop - st.s0 : 0);
          if (!st.moved && Math.abs(dy) > 2) { st.moved = true; row.style.transition = "box-shadow .18s"; }
          row.style.transform = "translateY(" + dy + "px) scale(1.03)";
          const dc = st.c[st.i] + dy; let to = st.i;
          if (dy > 0) { for (let k = st.i + 1; k < st.c.length; k++) if (st.c[k] <= dc) to = k; } else { for (let k = st.i - 1; k >= 0; k--) if (st.c[k] >= dc) to = k; }
          if (to === st.to) return;
          st.to = to; this._buzz();
          st.els.forEach((x, k) => { if (x === row) return; const sh = to > st.i && k > st.i && k <= to ? -(st.h[st.i] + GAP) : to < st.i && k >= to && k < st.i ? st.h[st.i] + GAP : 0; x.style.transform = sh ? "translateY(" + sh + "px)" : ""; });
        };
        handle.addEventListener("pointerdown", e => {
          if (e.button || st) return; if (e.pointerType === "mouse") e.preventDefault();
          holdDrag(e, { cap: handle, buzz: () => this._buzz(), move: pt => { if (st) { st.y = pt.clientY; place(); } }, end: ok => drop(ok), lift: pt => {
          const els = [...rows.children].filter(x => x._row), scroller = this._scrollParent(rows);
          st = { els, i: els.indexOf(row), y0: pt.clientY, y: pt.clientY, scroller, s0: scroller ? scroller.scrollTop : 0, moved: false, h: els.map(x => x.offsetHeight), c: els.map(x => x.offsetTop + x.offsetHeight / 2) };
          st.to = st.i;
          els.forEach(x => { if (x !== row) x.style.transition = "transform .22s " + EASE; });
          row.style.cssText += ";position:relative;z-index:3;cursor:grabbing;box-shadow:0 10px 28px rgba(0,0,0,.5);background:color-mix(in srgb,var(--primary-color) 10%,var(--card-background-color))";
          row.style.transition = "transform .18s " + EASE + ", box-shadow .18s"; row.style.transform = "scale(1.03)";   // pops up on grab
          st.timer = setInterval(() => {   // near the top / bottom edge the list scrolls along
            if (!st.scroller) return;
            const rb = st.scroller === document.scrollingElement ? { top: 0, bottom: innerHeight } : st.scroller.getBoundingClientRect();
            if (st.y > rb.bottom - 70) st.scroller.scrollTop += 12; else if (st.y < rb.top + 70) st.scroller.scrollTop -= 12; else return;
            place();
          }, 16);
          } });
        });
        const drop = ok => {
          if (!st) return; const s = st; st = null; clearInterval(s.timer); if (ok === false) s.to = s.i;
          let off = 0; if (s.to > s.i) for (let k = s.i + 1; k <= s.to; k++) off += s.h[k] + GAP; else for (let k = s.to; k < s.i; k++) off -= s.h[k] + GAP;
          row.style.transition = "transform .22s " + EASE + ", box-shadow .22s"; row.style.boxShadow = "0 0 0 transparent";
          row.style.transform = "translateY(" + off + "px) scale(1)";   // settles into its slot
          setTimeout(() => { if (s.to !== s.i) { const m = this._model, [it] = m.splice(s.i, 1); m.splice(s.to, 0, it); this._commit(m); } else this._renderList(); }, 240);
        };
      }
      rows.appendChild(row);
    });
    if (this._selMode) this._applyFilter();
  }
  _schema() {
    const rep = !this._c || this._c.mute_hold !== true;   // hold to mute and hold to repeat exclude each other: the repeat options only without hold to mute
    return [
      { name: "entity", required: true, selector: { entity: { filter: [{ integration: "apple_tv", domain: "media_player" }] } } },
      { name: "style", selector: { select: { mode: "dropdown", options: [{ value: "card", label: "Card" }, { value: "flat", label: "Flat (no border)" }, { value: "transparent", label: "Transparent (blends in)" }] } } },
      { name: "height", selector: { text: {} } },
      { name: "pad_ratio", selector: { number: { min: 0.8, max: 2.5, step: 0.05, mode: "slider" } } },
      { name: "", type: "grid", schema: [{ name: "sources", selector: { boolean: {} } }, { name: "app_switcher", selector: { boolean: {} } },
                                         { name: "volume", selector: { boolean: {} } }, { name: "keyboard", selector: { boolean: {} } }, { name: "haptics", selector: { boolean: {} } }, { name: "keep_screen_on", selector: { boolean: {} } },] },
      { name: "settings_button", selector: { boolean: {} } },
      { name: "volume_entity", selector: { entity: { filter: [{ domain: "media_player" }] } } },
      ...(this._c.volume_entity ? [{ name: "volume_slider", selector: { boolean: {} } }] : []),   // the slider needs a player that reports a volume: offered once a volume player is set
      { name: "", type: "grid", schema: [...(rep ? [{ name: "volume_repeat", selector: { boolean: {} } }] : []), { name: "mute_hold", selector: { boolean: {} } }, { name: "mute_button", selector: { boolean: {} } }] },
      ...(rep && this._c.volume_repeat !== false ? [{ name: "", type: "grid", schema: [{ name: "volume_repeat_delay", selector: { number: { min: 150, max: 1500, step: 50, mode: "box", unit_of_measurement: "ms" } } }, { name: "volume_repeat_ms", selector: { number: { min: 80, max: 1000, step: 10, mode: "box", unit_of_measurement: "ms" } } }, { name: "volume_repeat_steps", selector: { number: { min: 1, max: 10, step: 1, mode: "box" } } }] }] : []),
      ...(this._c.mute_entity ? [{ name: "mute_entity", selector: { entity: { filter: [{ domain: ["media_player", "remote", "button", "input_button", "script", "scene", "switch", "input_boolean"] }] } } }] : []),   // only for a card that already has one: the mute button follows the volume entity
      { name: "mute_command", selector: { text: {} } },
      { name: "volume_row", selector: { select: { mode: "dropdown", options: [{ value: "bottom", label: "Below the buttons" }, { value: "top", label: "Above the touchpad" }] } } },
      { name: "nav_order", selector: { select: { mode: "dropdown", options: [{ value: "back,home,play", label: "Back, home, play" }, { value: "home,back,play", label: "Home, back, play" }, { value: "back,play,home", label: "Back, play, home" }, { value: "home,play,back", label: "Home, play, back" }, { value: "play,back,home", label: "Play, back, home" }, { value: "play,home,back", label: "Play, home, back" }] } } },
      { name: "power_position", selector: { select: { mode: "dropdown", options: [{ value: "top", label: "Top row" }, { value: "bottom", label: "Volume row" }] } } },
      { type: "expandable", title: "App tiles", icon: "mdi:apps", schema: [
        { name: "source_style", selector: { select: { mode: "dropdown", options: [{ value: "tiles", label: "Tiles (icon + name)" }, { value: "chips", label: "Chips (name only)" }] } } },
        { name: "source_rows", selector: { number: { min: 0, max: 6, step: 1, mode: "slider" } } },
        { name: "source_colors", selector: { boolean: {} } },
        { name: "app_icons", selector: { boolean: {} } },
        { name: "stock_tiles", selector: { text: {} } },
        { name: "apple_app_icons", selector: { boolean: {} } },
        { name: "app_names", selector: { boolean: {} } },
        { name: "tiles_across", selector: { number: { min: 2, max: 8, step: 1, mode: "slider" } } },
        { name: "side_padding", selector: { number: { min: 0, max: 24, step: 1, mode: "slider", unit_of_measurement: "px" } } },
        { name: "top_padding", selector: { number: { min: 0, max: 24, step: 1, mode: "slider", unit_of_measurement: "px" } } },
        { name: "bottom_padding", selector: { number: { min: 0, max: 24, step: 1, mode: "slider", unit_of_measurement: "px" } } },
        { name: "hide_sources", selector: { select: { multiple: true, custom_value: true, mode: "dropdown", options: this._appNames() } } },
        { name: "source_names", selector: { object: {} } },
        { name: "source_icons", selector: { object: { multiple: true, label_field: "name", description_field: "icon", fields: {
          name: { required: true, selector: { text: {} } }, icon: { selector: { icon: {} } }, color: { selector: { text: {} } } } } } }] },
      { type: "expandable", title: "Touchpad", icon: "mdi:gesture-swipe", schema: [
        { name: "swipe_hold", selector: { boolean: {} } },
        { name: "hold_swipe", selector: { number: { min: 10, max: 120, step: 5, mode: "slider", unit_of_measurement: "px" } } },
        { name: "swipe_hold_ms", selector: { number: { min: 150, max: 1500, step: 50, mode: "slider", unit_of_measurement: "ms" } } },
        { name: "hold_notch", selector: { number: { min: 10, max: 120, step: 5, mode: "slider", unit_of_measurement: "px" } } },
        { name: "hold_profiles", selector: { object: {} } },
        { name: "player_buttons", selector: { boolean: {} } },
        { name: "progress_bar", selector: { boolean: {} } },
        { name: "show_time", selector: { boolean: {} } },
        { name: "screen_corners", selector: { boolean: {} } },
        { name: "screen_radius", selector: { object: {} } },
        { name: "idle_paused_apps", selector: { text: {} } },
        { name: "logo_text", selector: { text: {} } },
        { name: "circle_scrub", selector: { boolean: {} } },
        { name: "circle_turn", selector: { number: { min: 200, max: 4000, step: 100, mode: "slider" } } },
        { name: "circle_turn_apps", selector: { object: {} } },
        { name: "circle_speed", selector: { number: { min: 0.3, max: 3, step: 0.1, mode: "slider" } } },
        { name: "circle_speed_apps", selector: { object: {} } },
        { name: "circle_accel", selector: { number: { min: 0, max: 2, step: 0.1, mode: "slider" } } },
        { name: "circle_accel_apps", selector: { object: {} } },
        { name: "ring_hold", selector: { number: { min: 150, max: 1000, step: 50, mode: "slider", unit_of_measurement: "ms" } } },
        { name: "ring_pause", selector: { boolean: {} } },
        { name: "ring_resume", selector: { boolean: {} } },
        { name: "circle_native_apps", selector: { text: {} } },
        { name: "circle_sweep_apps", selector: { text: {} } },
        { name: "skip_seconds", selector: { number: { min: 5, max: 60, step: 5, mode: "slider", unit_of_measurement: "s" } } },
        { name: "swipe_sensitivity", selector: { number: { min: 0.5, max: 2, step: 0.1, mode: "slider" } } },
        { name: "swipe_slow", selector: { number: { min: 30, max: 200, step: 1, mode: "slider" } } },
        { name: "swipe_fast", selector: { number: { min: 10, max: 100, step: 1, mode: "slider" } } },
        { name: "command_gap", selector: { number: { min: 60, max: 400, step: 10, mode: "slider" } } }] },
      { type: "expandable", title: "Advanced", icon: "mdi:tune", schema: [
        { name: "remote", selector: { entity: { filter: [{ integration: "apple_tv", domain: "remote" }] } } },
        { name: "keyboard_sensor", selector: { entity: { filter: [{ integration: "apple_tv", domain: "binary_sensor" }] } } }] },
    ];
  }
  _mkForm(onChange) {
    const f = document.createElement("ha-form");
    f.computeLabel = s => (LABELS[s.name] || [FIELD_LABELS[s.name] || s.title || s.name])[0];
    f.computeHelper = s => (LABELS[s.name] || [])[1] || "";
    f.addEventListener("value-changed", onChange); return f;
  }
  _panel(title, icon) {   // like the expandable sections of ha-form
    let panel;
    if (customElements.get("ha-expansion-panel")) {
      panel = document.createElement("ha-expansion-panel"); panel.header = title; panel.outlined = true; panel.setAttribute("outlined", ""); panel.leftChevron = true;
      const ic = document.createElement("ha-icon"); ic.setAttribute("slot", "icons"); ic.setAttribute("icon", icon); panel.appendChild(ic);
    } else { panel = document.createElement("details"); const sm = document.createElement("summary"); sm.textContent = title; sm.style.cssText = "cursor:pointer;padding:12px 4px;font-weight:500"; panel.appendChild(sm); }
    panel.style.cssText = "display:block;margin:8px 0";
    return panel;
  }
  _render() {
    if (!this._c) return;
    if (!this._form) {
      const onChange = e => {
        e.stopPropagation();
        const v = { ...e.detail.value }, out = { type: this._c.type || "custom:atv-touchpad" };
        Object.keys(v).forEach(k => { if (v[k] !== undefined && v[k] !== "" && !(Array.isArray(v[k]) && !v[k].length) && !(k in DEFAULTS && v[k] === DEFAULTS[k] && !(k in this._c))) out[k] = v[k]; });   // keep the YAML short: untouched defaults are not written
        if (!("volume_slider" in this._c) && out.volume_slider === !!out.volume_entity) delete out.volume_slider;   // derived default (on with a volume player): not written untouched
        if ("volume_slider" in out && !("volume_slider" in this._c) && this._prevVS !== undefined && out.volume_slider === this._prevVS) delete out.volume_slider;   // the shown default followed the volume player
        delete out.show_border;   // replaced by style (cardStyle maps a legacy show_border: false to flat)
        this._c = out; this._emit(out);
        const rs = [out.mute_hold, out.volume_repeat, !!out.volume_entity].join(); if (rs !== this._repSig) { this._repSig = rs; const a = this._schema(); this._form.schema = a.slice(0, a.findIndex(x => x.title === "App tiles")); }   // show / hide the repeat options
        if (this._sigE !== out.entity) { this._sigE = out.entity; this._renderList(); }
      };
      const all = this._schema(), i = all.findIndex(x => x.title === "App tiles"); this._repSig = [this._c.mute_hold, this._c.volume_repeat, !!this._c.volume_entity].join();
      this._form = this._mkForm(onChange); this._formB = this._mkForm(onChange);
      this._form.schema = all.slice(0, i); this._formB.schema = all.slice(i + 1);
      const sectionForm = this._mkForm(onChange); sectionForm.schema = all[i].schema; this._formS = sectionForm;
      const panel = this._panel("App tiles", "mdi:apps"), inner = document.createElement("div"); inner.style.cssText = "padding:4px 8px 8px";
      inner.append(sectionForm, this._listUi()); panel.appendChild(inner);
      const rp = this._panel("Button rows", "mdi:view-sequential"); this._rowsBox = document.createElement("div"); this._rowsBox.style.cssText = "padding:4px 8px 8px"; rp.appendChild(this._rowsBox);
      this.append(this._form, panel, this._formB, rp);
    }
    this._brSt = this._brSt || {};   // button rows: drag the buttons (the same editor as in the card's cogwheel)
    rowsEditor(this._rowsBox, Array.isArray(this._c.button_rows) && this._c.button_rows.length ? this._c.button_rows : rowsOf(this._c), rowsOf(this._c), btnMeta(this._sliderShown()), L => {
      const out = { ...this._c }; if (L === null) delete out.button_rows; else out.button_rows = L;
      this._c = out; this._emit(out);
    }, this._brSt, () => this._buzz());
    if (this._hass) this._form.hass = this._formS.hass = this._formB.hass = this._hass;
    this._sig = JSON.stringify(this._appNames()); this._sigE = this._c.entity;
    this._renderList();
    const d = { ...DEFAULTS, ...this._c };
    if (d.volume_slider === undefined) d.volume_slider = !!d.volume_entity; this._prevVS = d.volume_slider;   // shown default of the slider follows the volume player
    d.style = cardStyle(this._c);
    if (d.source_icons && !Array.isArray(d.source_icons)) d.source_icons = Object.entries(d.source_icons).map(([name, v]) => typeof v === "string" ? { name, icon: v } : { name, ...v });
    if (!Array.isArray(d.source_icons)) d.source_icons = [];
    this._form.data = this._formS.data = this._formB.data = d;
  }
}
if (!customElements.get("atv-touchpad-editor")) customElements.define("atv-touchpad-editor", AtvTouchpadEditor);
window.customCards = window.customCards || [];
window.customCards.push({ type: "atv-touchpad", name: "Apple TV remote", description: "Touchpad remote with app tiles for an Apple TV" });
