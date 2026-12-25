/* webos-touchpad: touchpad + motion (air pointer) remote card for an LG webOS TV (core "LG webOS TV" integration).
   type: custom:webos-touchpad
   entity: media_player.lg_tv        # required, the webostv media player
   pointer: true                     # show the Magic Remote pointer toggle (drag = move cursor, tap = click)
   air_pointer: true                 # show the "point with the phone" (gyro) toggle in pointer mode
   sources: true                     # show a tile per input/app the TV reports (source_list; the last list is remembered for when the TV is off, a tap then turns it on first); false hides them
   hide_sources: [Live TV]           # source names to leave out
   top_padding: 12                   # px of space above the first row
   bottom_padding: 12                # px of space below the last row
   screen_corners: true              # on a phone with rounded screen corners (iOS), the bottom row's outer buttons follow the screen's curve when the row sits in them
   screen_radius: {}                 # the screen's corner radius in px: one number for all, or per screen size {"402x874": 62}; default: built in per iPhone screen size (cogwheel)
   settings_button: true             # a cogwheel on the pad: pointer / motion / swipe speed, haptics, tile rows, which tiles and their order (saved in these options; administrators)
   side_padding: 12                  # px of space at the card's left and right edge (0 = edge to edge)
   source_order: [HDMI 1, Netflix]   # show ONLY these tiles, in this order (names as shown, or "HDMI n"); empty = all tiles
   live_tv: true                     # a "Live TV" button (normal TV mode); false = hide it
   hdmi_inputs: 3                    # HDMI 1..N tiles (the TV only lists the active input, so they are always added); 0 = none
   inputs:                           # optional extra inputs the TV does not list (AV, component, ...): pick them in the editor, or set app_id (name/icon optional)
     - { name: Live TV, app_id: com.webos.app.livetv, icon: mdi:antenna }
     - { name: AV, app_id: com.webos.app.externalinput.av1 }
   tv_controls: auto                 # live-TV controls (channel +/-, recall, guide, zap channels, keypad): auto = only while Live TV is on, always, never
   channels: [News 1, { name: Sports 2, number: 4 }]   # zap buttons: tap = switch to that channel (by name or number as the TV knows it)
   channel_sort: manual              # manual (default): the order of your channel list (never reordered automatically; use "Sort by number" in the editor); number: always show the buttons sorted by number
   # The zap buttons come from YOUR channel list, stored in Home Assistant per TV (fill it with "Scan now" in the card editor
   # and edit it there). `channels` below is an optional fixed list that is shown first.
   keypad: true                      # number keypad toggle (digits 0-9) in the live-TV controls
   source_style: tiles               # tiles (icon + name) or chips (name only)
   source_colors: true               # colour every tile (brand colour, or a stable own colour per source); false = neutral
   source_rows: 1                    # lines of source tiles, filled evenly (10 tiles: 2 lines = 5+5, 3 lines = 4+4+2); tiles stretch so only whole tiles show, more scroll sideways a page at a time; 0 = as many lines as needed, no scrolling
   source_icons:                     # optional: icon (and colour) per source name, overrides the built-in recognition
     Plex: mdi:plex
     Game console: { icon: mdi:controller, color: "#107c10" }
   side_port: 8124                   # port of the optional low-latency side channel (see README); 0 = never use it
   # sensitivity / direction (all optional)
   pointer_speed: 1                  # touch pointer speed multiplier (0.5 = half, 2 = double)
   pointer_invert_x: false           # flip the touch pointer left/right
   pointer_invert_y: false           # flip the touch pointer up/down
   air_speed: 1                      # air pointer (phone motion) speed multiplier
   air_invert_x: false               # flip the air pointer left/right
   air_invert_y: false               # flip the air pointer up/down
   air_swap_axes: false              # swap turn/tilt (use when the phone is held in a different orientation)
   air_deadzone: 1                   # deg/s of rotation ignored (hand tremor); raise it if the cursor drifts
   swipe_step: 46                    # px of dragging per arrow press in arrow mode (lower = more sensitive)
   volume_entity: media_player.x     # the player whose volume and mute the buttons change, for example the soundbar or receiver the TV's sound goes to (ARC); empty = the TV itself
   volume_slider: true               # one volume button that opens a full-screen volume slider (drag up / down, mouse wheel / trackpad scroll too); needs a volume player that reports its level. Default: on when volume_entity is set
   volume_repeat: true               # hold volume - / + to keep stepping the volume until you let go
   volume_repeat_delay: 400          # volume hold: ms before the repeat starts
   volume_repeat_ms: 200             # volume hold: ms between two repeats
   volume_repeat_steps: 1            # volume hold: volume key presses per repeat (bigger jumps)
   button_rows:                      # which button sits in which row (cogwheel and card editor: "Button rows"); a button you leave out is not shown. "pad" = the touchpad. Not set = the standard rows
     - [vdown, vup, mute, menu]      #   buttons: vdown vup mute menu | chdown chup recall guide keypad (live TV only) | power back home play
     - pad
     - [chdown, chup, recall, guide, keypad]
     - [power, back, home, play]
   haptics: true                     # buzz on taps (HA app haptic event / navigator.vibrate)
   keep_screen_on: true              # phone/tablet screen stays on while the card is shown and the device is on (Screen Wake Lock)
   style: card                       # card | flat (no border / shadow) | transparent (no background, see-through buttons: blends into a pop-up)
   height: auto                      # auto (default): the card is as tall as its content and the pad keeps the ratio below;
                                     # or any CSS height (70vh, 100% = fill the pop-up/section): then the pad takes the spare space
   pad_ratio: 1.3                    # touchpad / keypad width : height ratio when height is auto
   pad_extra: 0                      # px added to that height (e.g. 56 = the same pad as the Apple TV card with player_buttons)
   Swipe = arrow keys (keeps repeating while you drag), tap = OK, tap near an edge = that arrow. */
// Built-in recognition of the big services and input types (matched on the source name, first hit wins). Everything else gets a neutral icon.
// MDI 7 dropped several brand icons (AirPlay, Amazon), so AirPlay is an inline path; everything else is a built-in mdi icon.
const AIRPLAY = "M6,22H18L12,16M21,3H3A2,2 0 0,0 1,5V17A2,2 0 0,0 3,19H7V17H3V5H21V17H17V19H21A2,2 0 0,0 23,17V5A2,2 0 0,0 21,3Z";
const KNOWN = [   // [name regex, mdi icon, colour (null = neutral), optional inline svg path]
  [/netflix/i, "mdi:netflix", "#e50914"], [/youtube/i, "mdi:youtube", "#ff0000"], [/spotify/i, "mdi:spotify", "#1db954"],
  [/prime|amazon/i, "mdi:play-box", "#00a8e1"], [/disney/i, "mdi:castle", "#3b6cf0"], [/hbo|max\b/i, "mdi:movie-open", "#8b5cf6"],
  [/apple\s*tv|\batv\b/i, "mdi:apple", "#a2aaad"], [/airplay/i, "mdi:cast", "#2a6df4", AIRPLAY],
  [/twitch/i, "mdi:twitch", "#9146ff"], [/plex/i, "mdi:plex", "#e5a00d"], [/kodi/i, "mdi:kodi", "#17b2e7"], [/steam/i, "mdi:steam", "#66c0f4"],
  [/npo|nos\b|rtl|kijk|videoland|ziggo|\bard\b|zdf|arte|bbc|itv|channel\s*4/i, "mdi:television-play", null],
  [/hdmi/i, "mdi:hdmi-port", null], [/live\s*tv|tv\s*plus|antenn|tuner/i, "mdi:antenna", null], [/browser|web/i, "mdi:web", null],
  [/cast|screen\s*share|miracast/i, "mdi:cast", null], [/usb|photo|media/i, "mdi:usb-flash-drive", null], [/av\b|composite|component|scart/i, "mdi:video-input-component", null],
  [/setting|menu/i, "mdi:cog", null], [/music|audio/i, "mdi:music", null], [/game/i, "mdi:controller", null],
];
// Sources without a brand colour get their own stable colour from this palette (same name = same colour; neighbours never share one).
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
const iconFor = (name, over) => {
  const o = over && over[name];
  if (o) return typeof o === "string" ? { icon: o, color: null } : { icon: o.icon || "mdi:application-outline", color: o.color || null };
  const k = KNOWN.find(([re]) => re.test(name));
  return k ? { icon: k[1], color: k[2], path: k[3] } : { icon: "mdi:application-outline", color: null };
};
// Typical webOS ids of inputs/system apps the TV does not list as sources (the editor offers them by name; custom ids stay possible).
const KNOWN_INPUTS = [
  { name: "AV 1 (composite)", id: "com.webos.app.externalinput.av1", icon: "mdi:audio-video" },
  { name: "AV 2 (composite)", id: "com.webos.app.externalinput.av2", icon: "mdi:audio-video" },
  { name: "Component", id: "com.webos.app.externalinput.component", icon: "mdi:video-input-component" },
  { name: "TV home screen", id: "com.webos.app.home", icon: "mdi:home-variant" },
  { name: "Web browser", id: "com.webos.app.browser", icon: "mdi:web" },
  { name: "Photos and videos (USB)", id: "com.webos.app.mediadiscovery", icon: "mdi:usb-flash-drive" },
];
const knownInput = id => KNOWN_INPUTS.find(k => k.id === id);
// The tiles of the source strip: HDMI inputs (always added), extra inputs, then the apps the TV lists. A non-empty `source_order` shows only
// those tiles, in that order; empty = all tiles in the default order.
const learnedNames = (c, ls) => { try { return JSON.parse(ls("webosTouchpadHdmi:" + c.entity) || "{}"); } catch (e) { return {}; } };
// The TV reports no source_list while it is off: the last list seen (per entity, in this browser) stands in, so the tiles stay while it is off.
const withSources = (c, st, ls) => {
  const k = "webosTouchpadSources:" + c.entity, l = st && st.attributes.source_list;
  if (Array.isArray(l) && l.length) { const j = JSON.stringify(l); if (ls(k) !== j) ls(k, j); return st; }
  let m; try { m = JSON.parse(ls(k) || "null"); } catch (e) {}
  return Array.isArray(m) && m.length ? { ...(st || {}), attributes: { ...((st && st.attributes) || {}), source_list: m } } : st;
};
function buildItems(c, st, names) {
  const apps = c.sources && st && Array.isArray(st.attributes.source_list) ? st.attributes.source_list.filter(s => !(c.hide_sources || []).includes(s)) : [];
  if (c.live_tv === false) { for (let k = apps.length - 1; k >= 0; k--) if (/^live\s*tv$/i.test(apps[k])) apps.splice(k, 1); }   // switched off: also hide a "Live TV" source that the TV lists itself
  const items = [], used = new Set();
  const order = (Array.isArray(c.source_order) ? c.source_order : []).map(x => String(x).trim().toLowerCase()).filter(Boolean);
  const wanted = Math.max(0, ...order.map(x => (/^hdmi\s*(\d)$/.exec(x) || [0, 0])[1] | 0));   // a listed "HDMI n" is always available
  for (let n = 1; n <= Math.min(8, Math.max(wanted, Math.max(0, Math.floor(Number(c.hdmi_inputs)) || 0))); n++) {
    const nm = names[n], listed = nm && apps.includes(nm);
    if (listed) used.add(nm);
    items.push({ name: nm || "HDMI " + n, alias: "HDMI " + n, app: "com.webos.app.hdmi" + n, via: listed ? "source" : "launch", dflt: "mdi:hdmi-port" });
  }
  const extra = Array.isArray(c.inputs) ? c.inputs : [];
  if (c.live_tv !== false && !extra.some(i => i && i.app_id === "com.webos.app.livetv")) {   // the TV does not list Live TV as a source, so it gets its own button
    items.push({ name: "Live TV", app: "com.webos.app.livetv", via: "launch", dflt: "mdi:antenna" });
    for (let k = apps.length - 1; k >= 0; k--) if (/^live\s*tv$/i.test(apps[k])) apps.splice(k, 1);   // avoid a duplicate when it is listed after all
  }
  extra.forEach(i => { if (i && i.app_id) { const k = knownInput(i.app_id); items.push({ name: i.name || (k && k.name.replace(/ \(.*\)$/, "")) || i.app_id, app: i.app_id, via: "launch", dflt: i.icon || (k && k.icon) || "mdi:video-input-component" }); } });
  apps.forEach(n => { if (!used.has(n)) items.push({ name: n, via: "source", dflt: "mdi:application-outline" }); });
  const rank = it => { const r = [it.name, it.alias].filter(Boolean).map(x => order.indexOf(x.toLowerCase())).filter(i => i >= 0); return r.length ? Math.min(...r) : order.length; };
  const out = items.map((it, i) => [it, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
  return order.length ? out.filter(it => rank(it) < order.length) : out;   // a non-empty list is also a filter: only these tiles, in this order
}
const EDGE = 56;   // width (px) of the edge zone where a tap sends an arrow

const fetchChannels = async (hass, entity) => {
  const r = await hass.connection.sendMessagePromise({ type: "webos_pointer/channels", entity_id: entity });
  return { list: r.list || [], tv: r.tv_channels || [], numbers: Object.fromEntries((r.tv_channels || []).filter(c => c.number).map(c => [c.name.toLowerCase(), c.number])) };
};
const stableJson = v => JSON.stringify(v, (k, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, y) => (o[y] = x[y], o), {}) : x);   // JSON with sorted keys (to compare options)
const esc = t => String(t).replace(/[&<>"]/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m]);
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
const BTN_ROWS = { vdown: ["mdi:volume-minus", "Volume down"], vup: ["mdi:volume-plus", "Volume up"], vol: ["mdi:volume-high", "Volume slider"], mute: ["mdi:volume-variant-off", "Mute"], menu: ["mdi:menu", "Menu"],
  chdown: ["mdi:chevron-down-circle-outline", "Channel down"], chup: ["mdi:chevron-up-circle-outline", "Channel up"], recall: ["mdi:undo-variant", "Previous channel"], guide: ["mdi:television-guide", "TV guide"], keypad: ["mdi:dialpad", "Keypad"],
  power: ["mdi:power", "Power"], back: ["mdi:arrow-left", "Back"], home: ["mdi:home", "Home"], play: ["mdi:play-pause", "Play / pause"], pad: ["mdi:gesture-swipe", "Touchpad"] };
const TV_BTNS = ["chdown", "chup", "recall", "guide", "keypad"];   // live-TV buttons: only shown while the live-TV controls are
function btnMeta(slider, tv) {   // the buttons the card can show: the volume slider button or volume - / +, by the volume_slider setting; no live-TV buttons when live-TV controls are never
  const m = { ...BTN_ROWS }; if (slider) { delete m.vdown; delete m.vup; } else delete m.vol; if (tv === false) TV_BTNS.forEach(k => delete m[k]); return m;
}
const DEFAULT_ROWS = [["vdown", "vol", "vup", "mute", "menu"], "pad", ["chdown", "chup", "recall", "guide", "keypad"], ["power", "back", "home", "play"]];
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
        const hid = []; L.forEach(r => Array.isArray(r) && r.forEach(k => { if (!meta[k]) hid.push(k); }));   // buttons that are not offered now (live-TV buttons while they are never shown) keep their place in the layout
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
// the port the side channel really runs on, asked once per page (0: switched off or not started, so no card connects; until the answer: none)
let SIDE_Q = null, SIDE_PORT;
function sidePort(hass) {
  if (!SIDE_Q && hass && hass.connection) SIDE_Q = hass.connection.sendMessagePromise({ type: "webos_pointer/side" }).then(r => { SIDE_PORT = (r && r.port) || 0; }, () => { SIDE_PORT = 0; });
  return SIDE_PORT;
}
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
class WebosTouchpad extends HTMLElement {
  setConfig(c) {
    if (!c || !c.entity) throw new Error("entity (the LG webOS media player) is required");
    if (this._raw && this._c && stableJson(c) === stableJson(this._raw)) return;   // the dashboard handing back what the cogwheel just saved: nothing to rebuild
    this._raw = JSON.parse(JSON.stringify(c)); this._saved = JSON.parse(JSON.stringify(c));
    this._merge(c); this._build();
  }
  _merge(c) {   // the card's options with their defaults
    this._c = { settings_button: true, pointer: true, air_pointer: true, sources: true, haptics: true, keep_screen_on: true, side_port: 8124, live_tv: true, tv_controls: "auto", channels: [], channel_sort: "manual", keypad: true, hdmi_inputs: 3, inputs: [], source_order: [], source_style: "tiles", source_colors: true, source_rows: 1, source_icons: {}, pointer_speed: 1, pointer_invert_x: false, pointer_invert_y: false, air_speed: 1, air_invert_x: false, air_invert_y: false, air_swap_axes: false, air_deadzone: 1, swipe_step: 46, height: "auto", pad_ratio: 1.3, hide_sources: [], ...c };
    if (Array.isArray(this._c.source_icons)) {   // list form from the visual editor -> map by source name
      const m = {}; this._c.source_icons.forEach(i => { if (i && i.name && (i.icon || i.color)) m[i.name] = { icon: i.icon || undefined, color: i.color || undefined }; });
      this._c = { ...this._c, source_icons: m };
    }
  }
  set hass(h) { this._hass = h; this._refresh(); }
  getCardSize() { return 6; }
  static getConfigElement() { return document.createElement("webos-touchpad-editor"); }
  static getStubConfig(hass) {
    const e = Object.keys(hass.states).find(i => i.startsWith("media_player.") && hass.states[i].attributes.source_list);
    return { entity: e || "media_player.lg_tv" };
  }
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
    const reset = () => sr.querySelectorAll(".row button").forEach(b => { if (b.style.borderBottomLeftRadius || b.style.borderBottomRightRadius || b.style.clipPath) { b.style.borderBottomLeftRadius = b.style.borderBottomRightRadius = b.style.clipPath = ""; } });
    if (this._c.screen_corners === false || !rows.length) { reset(); return; }
    let probe = sr.querySelector("#safeb"); if (!probe) { probe = document.createElement("div"); probe.id = "safeb"; probe.style.cssText = "position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom,0px);pointer-events:none;visibility:hidden"; sr.appendChild(probe); }
    const safe = probe.offsetHeight, row = rows.reduce((a, b) => b.getBoundingClientRect().bottom > a.getBoundingClientRect().bottom ? b : a), rb = row.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth, vh = window.innerHeight, gy = vh - rb.bottom;
    const bs = [...row.querySelectorAll("button")].filter(b => !b.hidden && b.offsetParent);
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
  connectedCallback() { this._poll(false); this._gearWatch(true);
    const run = () => { this._wake(); this._corners(); this._side(); };   // the card moves (pop-up sliding in): checked now and then, only reads positions, and only while the card is on screen (a closed pop-up polls nothing)
    if (typeof IntersectionObserver === "function") { this._io && this._io.disconnect(); this._io = new IntersectionObserver(es => { const on = es.some(e => e.isIntersecting); if (on) { run(); this._poll(true, run); } else { this._poll(false); this._wakeOff(); this._dropSide(); } }); this._io.observe(this); }
    else this._poll(true, run);
    // app suspended (iOS): the side-channel socket dies silently but still reads OPEN, so pointer moves vanish until the card is rebuilt -> drop it on every hide/resume
    this._popupClosed = e => {
      for (let n = this; n; n = n.parentNode || n.host) if (n.localName === "popup-card") {
        if ((n._config || n._c)?.hash === e.detail?.hash) {
          this._stopHolds(); this._volClose(); this._dropSide(); this._setAir(false);
        }
        break;
      }
    };
    window.addEventListener("popup-card-closed", this._popupClosed);
    if (!this._onHide) this._onHide = () => { if (document.visibilityState === "hidden") { this._stopHolds(); this._saveNow(); } this._dropSide(); };
    document.addEventListener("visibilitychange", this._onHide); window.addEventListener("pageshow", this._onHide); }
  // pointer traffic prefers the optional side channel (ws(s)://<host>:<side_port>/pointer as the page is http(s), own thread on HA); falls back to the HA websocket.
  // Opened only while the card is on screen (a remote pop-up that is open), closed when it leaves: no tries at all while no remote shows.
  // A dropped or failed connection is tried again soon (1.5 s), never minutes later.
  async _side() {
    const port = this._raw && this._raw.side_port != null ? this._raw.side_port : sidePort(this._hass), auth = this._hass && this._hass.auth;   // a port set in the card wins; else the one the server reports
    if (!port || !auth || this._sideBusy || document.visibilityState === "hidden" || (this._sideWs && this._sideWs.readyState <= 1) || (this._sideFail && Date.now() - this._sideFail < (this._sideRetry || 1500))) return;
    const r = this.getBoundingClientRect(); if (!this.isConnected || !r.width || !r.height || r.bottom <= 0 || r.top >= innerHeight) return;   // not on screen (a closed pop-up): no socket
    this._sideBusy = true;
    try {
      if (auth.expired) await auth.refreshAccessToken();   // after a long sleep the token is old: the server would refuse it
      const token = auth.data && auth.data.access_token;
      if (!token || !this.isConnected || document.visibilityState === "hidden") return;
      const ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.hostname + ":" + port + "/pointer"); this._sideWs = ws; this._sideReady = false;
      ws.onopen = () => ws.send(JSON.stringify({ auth: token, entity_id: this._c.entity }));
      let done = false;
      ws.onmessage = e => { if (e.data === "ready" && this._sideWs === ws) { this._sideReady = true; this._sideFail = this._sideRetry = 0; this._sideMark(); } };
      ws.onclose = ws.onerror = () => { if (done) return; done = true; if (!ws._dropped) this._sideFailure(); if (this._sideWs === ws) { this._sideReady = false; this._sideWs = null; this._sideMark(); } };
    } catch (e) { this._sideFailure(); }
    finally { this._sideBusy = false; }
  }
  _sideFailure() { this._sideFail = Date.now(); this._sideRetry = this._sideRetry ? Math.min(30000, 2 * this._sideRetry) : 1500; }
  _dropSide() { const w = this._sideWs; this._sideWs = null; this._sideReady = false; if (w) { if (w.readyState === 0) { w._dropped = true; w.onopen = () => w.close(); } else { w.onclose = w.onerror = null; try { w.close(); } catch (e) {} } } this._sideMark(); }   // a socket still connecting closes once open (closing it now logs "closed before the connection is established")
  _sideMark() { const i = this.shadowRoot && this.shadowRoot.querySelector("#sidei"); if (i) i.classList.toggle("on", !!this._sideReady); }   // lightning bolt: only while the side channel is connected
  _poll(on, fn) { clearInterval(this._cornT); this._cornT = on ? setInterval(fn, 600) : 0; }
  disconnectedCallback() { this._stopHolds(); window.removeEventListener("popup-card-closed", this._popupClosed); this._gearWatch(false); this._poll(false); if (this._io) { this._io.disconnect(); this._io = null; } this._wakeOff(); this._volClose(); if (this._air) this._setAir(false); document.removeEventListener("visibilitychange", this._onHide); window.removeEventListener("pageshow", this._onHide); this._dropSide(); this._saveNow(); }
  // Quick settings (the cogwheel on the pad, settings_button): they change the card's own options in the dashboard, saved when the panel
  // closes (saving redraws the dashboard, which would close the panel). Needs an administrator. pointer / air / swipe = pointer_speed,
  // air_speed, swipe_step; rows = source_rows; the tiles shown and their order = source_order (and hide_sources).
  _prefs(p) {
    const r = this._raw || {};
    if (p === undefined) return { radius: this._radiusOwn(), pointer: r.pointer_speed, air: r.air_speed, swipe: r.swipe_step, vdelay: r.volume_repeat_delay, vms: r.volume_repeat_ms, vsteps: r.volume_repeat_steps, haptics: r.haptics, tvc: r.tv_controls, rows: r.source_rows, apps: {}, order: [] };
    const n = { ...r }, set = (k, v, dflt) => { if (v === undefined || v === null || v === dflt) delete n[k]; else n[k] = v; };
    set("pointer_speed", p.pointer, 1); set("air_speed", p.air, 1); set("swipe_step", p.swipe, 46); set("volume_repeat_delay", p.vdelay, 400); set("volume_repeat_ms", p.vms, 200); set("volume_repeat_steps", p.vsteps, 1); set("haptics", p.haptics, true); set("tv_controls", p.tvc, "auto"); set("source_rows", p.rows);
    if (p.radius !== undefined && p.radius !== this._radiusOwn()) {   // per screen size (other phones keep theirs); null = automatic by model
      const m = r.screen_radius && typeof r.screen_radius === "object" ? { ...r.screen_radius } : {}, k = screenKey();
      Object.keys(m).forEach(x => { if (x === k || x.startsWith(k + "@")) delete m[x]; });
      if (p.radius !== null) m[k] = Number(p.radius);
      if (Object.keys(m).length) n.screen_radius = m; else delete n.screen_radius; }
    if (Object.keys(p.apps || {}).length || (p.order || []).length) {   // tiles shown and their order -> source_order (shown tiles, in order); shown TV sources leave hide_sources
      let rows = this._tileRows(); if ((p.order || []).length) rows = p.order.map(k => rows.find(x => x.k === k)).filter(Boolean).concat(rows.filter(x => !p.order.includes(x.k)));
      const vis = x => (p.apps && typeof p.apps[x.k] === "boolean") ? p.apps[x.k] : x.vis, shown = rows.filter(vis);
      if (!shown.length) { this._say("At least one app must stay shown"); return false; }   // an empty source_order would mean all apps
      n.source_order = shown.map(x => x.key);
      if (Array.isArray(n.hide_sources)) { const sk = shown.map(x => x.name.toLowerCase()); n.hide_sources = n.hide_sources.filter(h => !sk.includes(String(h).toLowerCase())); if (!n.hide_sources.length) delete n.hide_sources; }
    }
    if (p.vslider !== undefined) n.volume_slider = p.vslider;   // volume slider button instead of volume - / +
    if (p.brows !== undefined) { if (p.brows === null) delete n.button_rows; else n.button_rows = p.brows; }   // button rows from the cogwheel (null = back to the standard rows)
    this._raw = n; this._merge(n); if (p.brows) this._applyRows(); this._refresh(); this._saveSoon();
  }
  _tileRows() {   // every tile (shown first, in order, then the hidden ones); key = what source_order stores (HDMI tiles by "HDMI n", they keep it when the TV renames them)
    const st = withSources(this._c, this._st(), this._ls.bind(this)), names = learnedNames(this._c, this._ls.bind(this)), all = buildItems({ ...this._c, source_order: [], hide_sources: [] }, st, names), shown = buildItems(this._c, st, names);
    const row = (i, vis) => ({ name: i.name, key: i.alias || i.name, k: (i.alias || i.name).toLowerCase(), vis }), ks = shown.map(i => (i.alias || i.name).toLowerCase());
    return shown.map(i => row(i, true)).concat(all.filter(i => !ks.includes((i.alias || i.name).toLowerCase())).map(i => row(i, false)));
  }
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
  _say(t) { this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message: t }, bubbles: true, composed: true })); }
  _saveSoon() { clearTimeout(this._saveT); this._unsaved = true; if (this._panelOn()) return; this._saveT = setTimeout(() => this._saveNow(), 700); }
  _saveNow() { clearTimeout(this._saveT); if (!this._unsaved) return; this._unsaved = false; this._saveDashboard(); }
  _panelOn() { const b = this.shadowRoot && this.shadowRoot.querySelector("#prefs"); return !!(b && b.classList.contains("on")); }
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
        if (o.type === "custom:webos-touchpad" && o.entity === this._raw.entity) hits.push(o); Object.values(o).forEach(walk); };
      walk(conf);
      const same = hits.filter(h => stableJson(h) === want), target = same.length === 1 ? same : [];
      if (!target.length) { this._say("Could not find this card in the dashboard to save"); return; }
      target.forEach(h => { Object.keys(h).forEach(k => delete h[k]); Object.assign(h, JSON.parse(JSON.stringify(this._raw))); });
      const current = await conn.sendMessagePromise({ type: "lovelace/config", url_path: url, force: false });
      if (stableJson(current) !== before) { this._unsaved = true; this._say("The dashboard changed. Reopen the remote and try again."); return; }
      await conn.sendMessagePromise({ type: "lovelace/config/save", url_path: url, config: conf });
      this._saved = JSON.parse(JSON.stringify(this._raw));
    } catch (e) { this._unsaved = true; this._say("Saving the card's settings failed: " + (e && e.message || e)); }
  }
  _prefsOpen(open) {
    const box = this.shadowRoot.querySelector("#prefs"); box.classList.toggle("on", open); this.classList.toggle("pedit", open); if (!open) { this._saveNow(); return; }
    const c = this._c;
    const row = (k, label, min, max, step, val, fmt) => `<label>${label}<span id="pv-${k}">${fmt(val)}</span><input type="range" data-pk="${k}" min="${min}" max="${max}" step="${step}" value="${val}"></label>`;
    const x1 = v => "x" + Number(v).toFixed(1), FMT = { pointer: x1, air: x1, swipe: v => v + " px", vdelay: v => v + " ms", vms: v => v + " ms", vsteps: v => String(v), rows: v => Number(v) ? String(v) : "all", radius: v => v + " px" };
    const rows = this._tileRows(), nr = Math.max(0, Math.floor(Number(c.source_rows))) || 0;
    box.innerHTML = `<div class="ph">Settings<button class="pclose" title="Close"><ha-icon icon="mdi:check"></ha-icon></button></div>` +
      (c.pointer ? row("pointer", "Pointer speed", 0.2, 4, 0.1, Number(c.pointer_speed) || 1, FMT.pointer) : "") +
      (c.pointer && c.air_pointer ? row("air", "Motion pointer speed", 0.2, 4, 0.1, Number(c.air_speed) || 1, FMT.air) : "") +
      row("swipe", "Swipe distance per arrow (lower = more sensitive)", 15, 120, 1, Number(c.swipe_step) || 46, FMT.swipe) +
      (c.volume_repeat !== false ? `<div class="psec">Volume hold</div>` +
        row("vdelay", "Hold before repeating", 150, 1500, 50, Number(c.volume_repeat_delay) || 400, FMT.vdelay) +
        row("vms", "Time between repeats", 80, 1000, 10, Number(c.volume_repeat_ms) || 200, FMT.vms) +
        row("vsteps", "Steps per repeat", 1, 10, 1, Number(c.volume_repeat_steps) || 1, FMT.vsteps) : "") +
      `<label class="pt">Haptics<input type="checkbox" data-pk="haptics" ${c.haptics ? "checked" : ""}></label>` +
      `<label class="pt">Live TV buttons<select data-pk="tvc" style="font:inherit;background:var(--rs,#333);color:inherit;border:0;border-radius:8px;padding:6px">${[["auto", "Only on Live TV"], ["always", "Always"], ["never", "Never"]].map(([v, t]) => `<option value="${v}" ${(c.tv_controls || "auto") === v ? "selected" : ""}>${t}</option>`).join("")}</select></label>` +
      ((this._volLevel() !== null || this._volOwn()) ? `<label class="pt">Volume slider button (instead of volume - / +)<input type="checkbox" data-pk="vslider" ${this._sliderOn() ? "checked" : ""}></label>` : "") +
      `<div class="psec">Button rows</div><div id="brows"></div>` +
      (this._cornOn ? `<label class="pt">Screen corner automatic (by phone model)<input type="checkbox" data-pk="rauto" ${this._radiusOwn() === null ? "checked" : ""}></label>` +
        (this._radiusOwn() !== null ? row("radius", `Screen corner for this phone (${screenKey()}): match the buttons below to the screen's curve`, 30, 80, 1, this._radius(), FMT.radius) : "") : "") +
      (rows.length && c.sources ? `<div class="psec">Sources</div>` + row("rows", "Rows of tiles", 0, 4, 1, nr, FMT.rows) +
        rows.map(r => `<div class="papp${r.vis ? "" : " off"}"><input type="checkbox" data-app="${esc(r.k)}" ${r.vis ? "checked" : ""}><span class="pname">${esc(r.name)}</span><span class="pdrag" title="Hold and drag to reorder"><ha-icon icon="mdi:drag-horizontal-variant"></ha-icon></span></div>`).join("") : "") +
      (this._isAdmin() ? `<div class="pnote">Changes are saved in the card's settings on this dashboard, for everyone.</div>` : `<div class="pnote">Only an administrator can change the card's settings.</div>`);
    this._brSt = this._brSt || {};   // button rows: drag the buttons; the selection survives a redraw
    rowsEditor(box.querySelector("#brows"), Array.isArray(c.button_rows) && c.button_rows.length ? c.button_rows : DEFAULT_ROWS, DEFAULT_ROWS, btnMeta(this._sliderOn() && this._volLevel() !== null, (c.tv_controls || "auto") !== "never"), L => {
      const q = this._prefs(); q.brows = L; this._prefs(q);
      if (L === null) { this._build(); const top = box.scrollTop; this._prefsOpen(true); box.scrollTop = top; }   // standard rows again: build the card afresh
    }, this._brSt, () => this._buzz());
    box.querySelectorAll("input[type=range]").forEach(i => i.oninput = () => { const k = i.dataset.pk, q = this._prefs(); q[k] = Number(i.value); this._prefs(q); if (k === "radius") this._corners(); box.querySelector("#pv-" + k).textContent = FMT[k](i.value); });
    const ra = box.querySelector('input[data-pk="rauto"]'); if (ra) ra.onchange = () => { const q = this._prefs(); q.radius = ra.checked ? null : this._radius(); this._prefs(q); this._corners(); const top = box.scrollTop; this._prefsOpen(true); box.scrollTop = top; };   // automatic: no slider
    box.querySelector('select[data-pk="tvc"]').onchange = e => { const q = this._prefs(); q.tvc = e.target.value; this._prefs(q); const top = box.scrollTop; this._prefsOpen(true); box.scrollTop = top; };   // the Button rows list follows: no live-TV buttons while they are never shown
    const vsl = box.querySelector('input[data-pk="vslider"]'); if (vsl) vsl.onchange = e => { const q = this._prefs(); q.vslider = e.target.checked; this._prefs(q); const top = box.scrollTop; this._prefsOpen(true); box.scrollTop = top; };   // the button rows below follow the setting
    box.querySelector('input[data-pk="haptics"]').onchange = e => { const q = this._prefs(); q.haptics = e.target.checked; this._prefs(q); };
    box.querySelectorAll(".papp").forEach(r => r.onclick = e => { if (e.target.closest(".pdrag") || e.target.closest("input")) return; const i = r.querySelector("input[data-app]"); if (i) { i.checked = !i.checked; i.dispatchEvent(new Event("change")); } });   // a tap anywhere on the tile's line switches it (the handle on the right is for dragging)
    box.querySelectorAll("input[data-app]").forEach(i => i.onchange = () => { const q = this._prefs(); q.apps = { ...(q.apps || {}), [i.dataset.app]: i.checked }; if (this._prefs(q) === false) { i.checked = true; return; } i.closest(".papp").classList.toggle("off", !i.checked); });
    const apps = [...box.querySelectorAll(".papp")], EASE = "cubic-bezier(.2,.8,.2,1)", GAP = 12;
    apps.forEach(rowEl => {   // grab the handle and drag: the row lifts, follows the finger, the others flow aside; on release the order is stored
      const h = rowEl.querySelector(".pdrag"); let st = null;
      const place = () => {
        const dy = st.y - st.y0 + box.scrollTop - st.s0;
        rowEl.style.transform = "translateY(" + dy + "px) scale(1.03)";
        const dc = st.c[st.i] + dy; let to = st.i;
        if (dy > 0) { for (let k = st.i + 1; k < st.c.length; k++) if (st.c[k] <= dc) to = k; } else { for (let k = st.i - 1; k >= 0; k--) if (st.c[k] >= dc) to = k; }
        if (to === st.to) return; st.to = to; this._buzz();
        apps.forEach((x, k) => { if (x === rowEl) return; const sh = to > st.i && k > st.i && k <= to ? -(st.h[st.i] + GAP) : to < st.i && k >= to && k < st.i ? st.h[st.i] + GAP : 0; x.style.transform = sh ? "translateY(" + sh + "px)" : ""; });
      };
      h.addEventListener("pointerdown", e => {
        if (e.button || st) return; if (e.pointerType === "mouse") e.preventDefault(); e.stopPropagation();
        holdDrag(e, { cap: h, buzz: () => this._buzz(), move: pt => { if (st) { st.y = pt.clientY; place(); } }, end: ok => drop(ok), lift: pt => {
        st = { i: apps.indexOf(rowEl), y0: pt.clientY, y: pt.clientY, s0: box.scrollTop, h: apps.map(x => x.offsetHeight), c: apps.map(x => x.offsetTop + x.offsetHeight / 2) }; st.to = st.i;
        apps.forEach(x => { if (x !== rowEl) x.style.transition = "transform .22s " + EASE; });
        rowEl.classList.add("lift"); rowEl.style.transition = "transform .18s " + EASE; rowEl.style.transform = "scale(1.03)";
        st.timer = setInterval(() => { const rb = box.getBoundingClientRect(); if (st.y > rb.bottom - 50) box.scrollTop += 10; else if (st.y < rb.top + 50) box.scrollTop -= 10; else return; place(); }, 16);   // near the edge the list scrolls along
        } });
      });
      const drop = ok => {
        if (!st) return; const s = st; st = null; clearInterval(s.timer); if (ok === false) s.to = s.i;   // cancelled: back in its place, nothing stored
        let off = 0; if (s.to > s.i) for (let k = s.i + 1; k <= s.to; k++) off += s.h[k] + GAP; else for (let k = s.to; k < s.i; k++) off -= s.h[k] + GAP;
        rowEl.style.transition = "transform .22s " + EASE; rowEl.style.transform = "translateY(" + off + "px) scale(1)";
        setTimeout(() => {
          if (s.to !== s.i) { const ks = this._tileRows().map(r => r.k), [it] = ks.splice(s.i, 1); ks.splice(s.to, 0, it); const q = this._prefs(); q.order = ks; this._prefs(q); }
          const top = box.scrollTop; this._prefsOpen(true); box.scrollTop = top;
        }, 240);
      };
    });
    box.querySelector(".pclose").onclick = () => this._prefsOpen(false);
    if (!this._isAdmin()) box.querySelectorAll("input, .pdrag").forEach(x => { x.disabled = true; x.style.pointerEvents = "none"; x.style.opacity = ".5"; });
  }

  _stopHolds() { for (const stop of this._holdStops || []) stop(); }
  _build() {
    this._stopHolds(); this._holdStops = [];
    this._volClose(); this._vp = null;
    this.classList.remove("pedit");   // a rebuild closes the settings panel: the edit-mode look (x on the tiles) goes with it
    const c = this._c;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `
<style>
ha-card{${STYLE_CSS[cardStyle(c)]}padding:${Number(c.top_padding) >= 0 && c.top_padding !== "" && c.top_padding !== null && c.top_padding !== undefined ? Number(c.top_padding) : 12}px ${Number(c.side_padding) >= 0 && c.side_padding !== "" && c.side_padding !== null && c.side_padding !== undefined ? Number(c.side_padding) : 12}px ${Number(c.bottom_padding) >= 0 && c.bottom_padding !== "" && c.bottom_padding !== null && c.bottom_padding !== undefined ? Number(c.bottom_padding) : 12}px;display:flex;flex-direction:column;gap:10px;height:${c.height};box-sizing:border-box;overflow:hidden;position:relative;--ratio:${Number(c.pad_ratio) > 0 ? Number(c.pad_ratio) : 1.3}}
ha-card.auto #pad,ha-card.auto #keys{flex:none;min-height:0;aspect-ratio:var(--ratio)}   /* height: auto = content-sized card, pad and keypad share one ratio-based box */
button{cursor:pointer;-webkit-tap-highlight-color:transparent;border:0;color:var(--primary-text-color);font:500 13px var(--paper-font-body1_-_font-family,system-ui)}
.src{display:grid;grid-template-columns:repeat(var(--cols,1),max-content);justify-content:start;align-content:start;gap:8px;overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;touch-action:pan-x pan-y;scrollbar-width:none;flex:0 0 auto}   /* source_rows lines, evenly filled; more tiles than fit scroll sideways, a whole page at a time */
.src.tiles{grid-template-columns:repeat(var(--cols,1),var(--tw,78px))}.src.paged{scroll-snap-type:x mandatory}.src.paged .pgs{scroll-snap-align:start;scroll-snap-stop:always}
.src.all{overflow:visible}
.src.center{justify-content:center}   /* everything fits: centred */
.src:empty{display:none}
.src button{flex:0 0 auto;border-radius:12px;padding:9px 14px;background:var(--rs)}
.src.tiles button{width:var(--tw,78px);height:64px;box-sizing:border-box;justify-content:center;padding:6px 4px;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;line-height:1.15}
.src.tiles ha-icon{--mdc-icon-size:28px;color:var(--ic,var(--secondary-text-color))}
.src.tiles.col button{background:color-mix(in srgb,var(--ic) 16%,var(--rs))}
.src.tiles.col button.on{background:color-mix(in srgb,var(--ic) 30%,var(--rs))}
.src.tiles span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.src button.on{background:color-mix(in srgb,var(--primary-color) 22%,var(--rs));box-shadow:inset 0 0 0 2px var(--primary-color)}
.src.chips button.on{background:var(--primary-color);color:var(--text-primary-color,#fff);box-shadow:none}
#pad{position:relative;flex:1 1 0;min-height:110px;border-radius:20px;background:var(--rs);touch-action:none;user-select:none;-webkit-user-select:none;overflow:hidden}
#pad ha-icon{position:absolute;opacity:.25;--mdc-icon-size:26px;pointer-events:none}
#pad ha-icon.logo{left:50%;top:50%;margin:-70px 0 0 -70px;--mdc-icon-size:140px;opacity:.07}
#pad .u{top:10px;left:50%;margin-left:-13px}#pad .d{bottom:10px;left:50%;margin-left:-13px}
#pad .l{left:10px;top:50%;margin-top:-13px}#pad .r{right:10px;top:50%;margin-top:-13px}
#pad.flash{background:color-mix(in srgb,var(--primary-color) 25%,var(--rs))}
#pad #sidei{left:10px;bottom:10px;--mdc-icon-size:12px;width:12px;height:12px;display:none}#pad #sidei.on{display:flex}
#pad.ptr .u,#pad.ptr .d,#pad.ptr .l,#pad.ptr .r{opacity:0}
.tg{position:absolute;top:8px;width:38px;height:38px;border-radius:50%;background:rgba(127,127,127,.15);opacity:.75;display:none;align-items:center;justify-content:center;padding:0}
#ptr{right:8px}#air{right:54px}#cog{left:8px}
#prefs{display:none;position:absolute;inset:0;z-index:3;padding:12px 16px;box-sizing:border-box;overflow:auto;background:var(--card-background-color,#1c1c1c);border-radius:20px;flex-direction:column;gap:12px;font-size:14px;color:var(--primary-text-color);touch-action:auto;user-select:auto}#prefs.on{display:flex}   /* settings_button: quick settings */
#prefs .ph{display:flex;align-items:center;justify-content:space-between;font-weight:600;font-size:16px}#prefs .pclose{border:0;background:rgba(127,127,127,.15);color:inherit;width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center}
#prefs label{display:grid;grid-template-columns:1fr auto;gap:4px 8px}#prefs label input[type=range]{grid-column:1 / 3;width:100%;accent-color:var(--primary-color)}#prefs label.pt{align-items:center}#prefs span{opacity:.7}
#prefs .psec{margin-top:6px;font-weight:600;opacity:.8}#prefs .papp{display:grid;grid-template-columns:auto 1fr 40px;gap:6px;align-items:center;border-radius:10px;background:var(--card-background-color,#1c1c1c);position:relative;min-height:36px}#prefs .papp.lift{z-index:3;box-shadow:0 10px 28px rgba(0,0,0,.5);background:color-mix(in srgb,var(--primary-color) 10%,var(--card-background-color,#1c1c1c))}#prefs .pdrag{display:flex;align-items:center;justify-content:center;height:34px;cursor:grab;touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;opacity:.7}#prefs .pname{opacity:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#prefs .papp.off .pname{opacity:.45}#prefs .papp ha-icon{--mdc-icon-size:20px}#prefs .pnote{font-size:13px;opacity:.65}
.tg.on{background:var(--primary-color);color:var(--text-primary-color,#fff);opacity:1}
.tv{display:none;flex-direction:column;gap:8px;flex:0 0 auto}
.tv.on{display:flex}
#chn{min-height:18px;line-height:18px;font:600 13px var(--paper-font-body1_-_font-family,system-ui);text-align:center;opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#zap{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none}
#zap:empty{display:none}
#zap button{flex:0 0 auto;border-radius:12px;padding:9px 14px;background:var(--rs);display:flex;gap:6px;align-items:baseline}
#zap button b{font-weight:700;opacity:.55;font-size:12px}
#keys{display:none;flex:1 1 0;min-height:110px;grid-template-columns:repeat(3,1fr);grid-auto-rows:1fr;gap:8px}   /* the keypad takes the place of the touchpad */
#keys.on{display:grid}
#keys button{border-radius:14px;background:var(--rs);padding:0;font-size:24px;display:flex;align-items:center;justify-content:center}
#keys button:active,.tv .row button:active{filter:brightness(1.4)}
#kpbtn.on{background:var(--primary-color)!important;color:var(--text-primary-color,#fff)}
.row{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.row button{border-radius:12px;background:var(--rs);padding:12px 4px;display:flex;align-items:center;justify-content:center}
.row button:active{filter:brightness(1.4)}
.row button.off{color:var(--error-color)}
.row button[hidden]{display:none}
.src button{position:relative}.src button .tx{display:none}:host(.pedit) .src button .tx{display:flex;position:absolute;top:4px;right:4px;width:22px;height:22px;box-sizing:border-box;border-radius:50%;align-items:center;justify-content:center;background:rgba(20,20,20,.78);border:1.5px solid rgba(255,255,255,.85);z-index:2;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.45)}:host(.pedit) .src button .tx ha-icon{--mdc-icon-size:13px;width:13px;height:13px;color:#fff !important;opacity:1 !important;filter:none;pointer-events:none;position:static;display:flex}:host(.pedit) .src button{cursor:grab;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}:host(.pedit) .src img,:host(.pedit) .src ha-icon{-webkit-user-drag:none;-webkit-touch-callout:none;pointer-events:none}
#vpop{position:fixed;inset:0;width:100%;height:100%;margin:0;border:0;padding:0;background:rgba(0,0,0,.18);backdrop-filter:var(--yadash-lite-blur,blur(6px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(6px));color:#fff;font:600 14px system-ui,sans-serif;text-align:center;overflow:hidden;transition:opacity .4s;touch-action:none;user-select:none;-webkit-user-select:none}
#vpop .b{position:absolute;left:50%;transform:translateX(-50%);width:min(60vw,calc(76vh * .47));top:12%;height:76%;border-radius:32px;background:rgba(46,51,60,.6);backdrop-filter:var(--yadash-lite-blur,blur(10px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(10px));box-shadow:0 4px 18px rgba(0,0,0,.45);overflow:hidden}
#vpop .f{position:absolute;left:0;right:0;bottom:0;height:0;background:linear-gradient(rgba(125,190,255,.6),rgba(60,130,240,.6))}
#vpop .n{position:absolute;left:0;right:0;top:14px;text-shadow:0 1px 4px #000;padding:0 12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#vpop .v{position:absolute;left:0;right:0;bottom:16px;text-shadow:0 1px 5px #000;font-size:44px;font-variant-numeric:tabular-nums}
</style>
<ha-card class="${String(c.height).trim() === "auto" ? "auto" : ""}">
  <div id="chn"></div>
  <div class="src" id="src"></div>
  <div class="row" id="vrow">
    <button data-k="vdown" title="Volume down"><ha-icon icon="mdi:volume-minus"></ha-icon></button>
    <button id="vol" title="Volume" hidden><ha-icon icon="mdi:volume-high"></ha-icon></button>
    <button data-k="vup" title="Volume up"><ha-icon icon="mdi:volume-plus"></ha-icon></button>
    <button data-k="mute" title="Mute"><ha-icon icon="mdi:volume-variant-off"></ha-icon></button>
    <button data-k="menu" title="Menu"><ha-icon icon="mdi:menu"></ha-icon></button>
  </div>
  <div id="pad">
    <button class="tg" id="ptr" title="Pointer"><ha-icon icon="mdi:cursor-default"></ha-icon></button>
    <button class="tg" id="air" title="Point with the phone"><ha-icon icon="mdi:cellphone-wireless"></ha-icon></button>
    <button class="tg" id="cog" title="Settings"><ha-icon icon="mdi:cog-outline"></ha-icon></button>
    <div id="prefs"></div>
    <ha-icon class="u" icon="mdi:chevron-up"></ha-icon><ha-icon class="d" icon="mdi:chevron-down"></ha-icon>
    <ha-icon class="l" icon="mdi:chevron-left"></ha-icon><ha-icon class="r" icon="mdi:chevron-right"></ha-icon>
    <ha-icon class="logo" icon="mdi:television-classic"></ha-icon>
    <ha-icon id="sidei" icon="mdi:lightning-bolt"></ha-icon>
  </div>
  <div id="keys"></div>
  <div class="tv" id="tv">
    <div id="zap"></div>
    <div class="row" id="tvrow">
      <button data-b="CHANNELDOWN" title="Channel down"><ha-icon icon="mdi:chevron-down-circle-outline"></ha-icon></button>
      <button data-b="CHANNELUP" title="Channel up"><ha-icon icon="mdi:chevron-up-circle-outline"></ha-icon></button>
      <button data-b="FLASHBACK" title="Previous channel"><ha-icon icon="mdi:undo-variant"></ha-icon></button>
      <button data-b="GUIDE" title="TV guide"><ha-icon icon="mdi:television-guide"></ha-icon></button>
      <button id="kpbtn" title="Number keypad"><ha-icon icon="mdi:dialpad"></ha-icon></button>
    </div>
  </div>
  <div class="row">
    <button id="pwr" title="Power"><ha-icon icon="mdi:power"></ha-icon></button>
    <button data-k="back" title="Back"><ha-icon icon="mdi:arrow-left"></ha-icon></button>
    <button data-k="home" title="Home"><ha-icon icon="mdi:home"></ha-icon></button>
    <button data-k="play" title="Play / pause"><ha-icon icon="mdi:play-pause"></ha-icon></button>
  </div>
</ha-card>`;
    const $ = s => this.shadowRoot.querySelector(s);
    this.shadowRoot.querySelectorAll("[data-k]").forEach(b => {
      const k = b.dataset.k;
      if (k !== "vup" && k !== "vdown") { b.onclick = () => { this._buzz(); this._send(k); }; return; }
      let t1, t2; const stop = () => { clearTimeout(t1); clearInterval(t2); t1 = t2 = null; };   // volume: hold = repeat (volume_repeat, _delay, _ms, _steps)
      this._holdStops.push(stop);
      const num = (v, d, lo, hi) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
      b.onpointerdown = e => {
        if (e.button || !e.isPrimary) return; this._buzz(); this._send(k); stop();
        const c = this._c || {}; if (c.volume_repeat === false) return;
        const steps = Math.round(num(c.volume_repeat_steps, 1, 1, 10)), ms = num(c.volume_repeat_ms, 200, 50, 2000);
        t1 = setTimeout(() => { t2 = setInterval(() => { for (let i = 0; i < steps; i++) this._send(k); }, ms); }, num(c.volume_repeat_delay, 400, 100, 3000));
      };
      ["pointerup", "pointerleave", "pointercancel"].forEach(ev => b.addEventListener(ev, e => { if (e.isPrimary) stop(); }));
      b.onclick = e => { if (e.detail === 0) { this._buzz(); this._send(k); } };   // keyboard (Enter / Space): one step; a pointer press was already sent on pointerdown
      b.oncontextmenu = e => e.preventDefault();
    });
    this.shadowRoot.querySelectorAll("[data-b]").forEach(b => b.onclick = () => { this._buzz(); this._svc("webostv", "button", { button: b.dataset.b }); });
    const keys = $("#keys");
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "DASH", "0", "ENTER"].forEach(d => {   // phone-style keypad: - (sub-channel dash), 0, OK in the bottom row
      const b = document.createElement("button");
      if (d === "DASH") { b.textContent = "–"; b.title = "Dash"; } else if (d === "ENTER") { b.innerHTML = '<ha-icon icon="mdi:check"></ha-icon>'; b.title = "OK"; } else b.textContent = d;
      b.onclick = () => { this._buzz(); this._svc("webostv", "button", { button: d }); }; keys.appendChild(b);
    });
    $("#vol").onclick = () => { this._buzz(); this._volOpen(); };
    $("#kpbtn").onclick = () => { this._buzz(); this._keys = !this._keys; this._refresh(); };
    $("#pwr").onclick = () => { this._buzz(); const on = this._st() && this._st().state !== "off"; this._svc("media_player", on ? "turn_off" : "turn_on"); };
    this._ptrPref = this._ls("webosTouchpadPointer") === "1";
    $("#ptr").onclick = () => { this._buzz(); this._setPtr(!this._ptr); if (!this._ptr) this._setAir(false); };
    $("#air").onclick = () => { this._buzz(); this._setAir(!this._air); };
    $("#cog").onclick = () => { this._buzz(); this._prefsOpen(!$("#prefs").classList.contains("on")); };
    // The tile strip scrolls on its own: while it can scroll, its touch/wheel events must not reach the page / pop-up gestures
    // (swipe to close, two-finger gestures, ...), otherwise both react at once. At the ends the browser hands the scroll to the page.
    const strip = $("#src");
    ["touchstart", "touchmove", "touchend", "touchcancel", "pointerdown", "pointermove", "pointerup", "wheel"].forEach(t =>
      strip.addEventListener(t, e => { if (strip.scrollWidth > strip.clientWidth + 1) e.stopPropagation(); }, { passive: true }));
    this._pad($("#pad"));
    this._sideMark();
    if (this._ro) this._ro.disconnect();
    if (window.ResizeObserver) { this._ro = new ResizeObserver(() => { const w = this.shadowRoot.querySelector("ha-card").clientWidth; if (w === this._lw) return; this._lw = w; this._layout(); this._sizePad(this.shadowRoot.querySelector("#tv").classList.contains("on")); }); this._ro.observe(this.shadowRoot.querySelector("ha-card")); }
    this._tilesDrag(this.shadowRoot.querySelector("#src"));
    mousePages(this.shadowRoot.querySelector("#src"), () => this._panelOn());   // a mouse drags the app pages like a finger swipes them
    this._btn = null; this._applyRows();
    this._refresh();
  }
  _applyRows() {   // button_rows: put the buttons in the rows you chose (the buttons keep their handlers; the ones left out wait in a hidden box)
    const sr = this.shadowRoot, q = s => sr.querySelector(s), br = this._c.button_rows;
    if (!this._btn) this._btn = { vdown: q('[data-k="vdown"]'), vol: q("#vol"), vup: q('[data-k="vup"]'), mute: q('[data-k="mute"]'), menu: q('[data-k="menu"]'), chdown: q('[data-b="CHANNELDOWN"]'), chup: q('[data-b="CHANNELUP"]'), recall: q('[data-b="FLASHBACK"]'), guide: q('[data-b="GUIDE"]'), keypad: q("#kpbtn"), power: q("#pwr"), back: q('[data-k="back"]'), home: q('[data-k="home"]'), play: q('[data-k="play"]') };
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
    q("#tvrow").style.display = "none";
    const frag = document.createDocumentFragment(), used = new Set();
    L.forEach(r => {
      if (r === "pad") { ["#pad", "#keys", "#tv"].forEach(s => frag.appendChild(q(s))); return; }
      const d = document.createElement("div"); d.className = "row drow";
      r.forEach(k => { const b = this._btn[k]; if (b && !used.has(k)) { used.add(k); d.appendChild(b); } });
      if (d.children.length) frag.appendChild(d);
    });
    Object.keys(this._btn).forEach(k => { const b = this._btn[k]; b.toggleAttribute("data-tv", TV_BTNS.includes(k)); if (!used.has(k)) hold.appendChild(b); });
    q("#src").after(frag);
  }
  _fitRows() {   // a row shows only its visible buttons, evenly; a row with none is gone
    this.shadowRoot.querySelectorAll(".drow").forEach(r => { const n = [...r.children].filter(b => !b.hidden && b.style.display !== "none").length; r.style.display = n ? "" : "none"; r.style.gridTemplateColumns = "repeat(" + (n || 1) + ",1fr)"; });
  }

  _ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} }
  _st() { return this._hass && this._hass.states[this._c.entity]; }
  // Run fn now when the TV is on; when it is off, turn it on first and run fn once it reports on (gives up after 20 s).
  _whenOn(fn) {
    const on = () => { const s = this._st(); return s && s.state !== "off" && s.state !== "unavailable"; };
    clearInterval(this._onWait);
    if (on()) return fn();
    this._svc("media_player", "turn_on");
    const t0 = Date.now();
    this._onWait = setInterval(() => { if (on()) { clearInterval(this._onWait); setTimeout(fn, 1500); } else if (Date.now() - t0 > 20000) clearInterval(this._onWait); }, 500);
  }
  _svc(d, s, data = {}) {
    this._hass?.callService(d, s, { entity_id: this._c.entity, ...data }).catch(e => {
      if (Date.now() - (this._serviceErrorAt || 0) < 3000) return;
      this._serviceErrorAt = Date.now();
      this._say("LG TV: " + (e?.message || "command failed"));
    });
  }
  _buzz() {
    if (!this._c.haptics) return;
    try { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); } catch (e) {}
    try { navigator.vibrate && navigator.vibrate(8); } catch (e) {}
  }

  _setPtr(on, save = true) {
    this._ptr = on; const $ = s => this.shadowRoot.querySelector(s);
    $("#ptr").classList.toggle("on", on); $("#pad").classList.toggle("ptr", on);
    if (save) { this._ptrPref = on; this._ls("webosTouchpadPointer", on ? "1" : "0"); }
  }

  // air pointer: turning the phone moves the cursor (gyro rotation speed)
  async _setAir(on) {
    if (on && typeof DeviceMotionEvent === "undefined") on = false;
    if (on && typeof DeviceMotionEvent.requestPermission === "function") {   // iOS asks once (needs this tap)
      try { if (await DeviceMotionEvent.requestPermission() !== "granted") on = false; } catch (e) { on = false; }
    }
    this._air = on; this.shadowRoot.querySelector("#air").classList.toggle("on", on);
    if (on && !this._ptr) this._setPtr(true);
    if (on && !this._airH) { this._airH = e => this._gyro && this._gyro(e); window.addEventListener("devicemotion", this._airH); }
    if (!on && this._airH) { window.removeEventListener("devicemotion", this._airH); this._airH = null; }
    if (this._airIO) { this._airIO.disconnect(); this._airIO = null; }   // motion off again when the card scrolls out of view
    if (on) { this._airIO = new IntersectionObserver(en => { if (!en[en.length - 1].isIntersecting) this._setAir(false); }); this._airIO.observe(this); }
  }

  _refresh() {
    if (!this.shadowRoot || !this._c) return;
    const c = this._c, st = this._st(), $ = s => this.shadowRoot.querySelector(s);
    const show = !!c.pointer;
    $("#ptr").style.display = show ? "flex" : "none";
    $("#cog").style.display = c.settings_button !== false ? "flex" : "none";
    $("#air").style.display = show && c.air_pointer ? "flex" : "none";
    if (!show && this._air) this._setAir(false);
    const want = show && this._ptrPref;
    this._setPtr(want, false);
    $("#air").classList.toggle("on", !!this._air);
    $("#pwr").classList.toggle("off", !!st && st.state === "off");
    { const lvl = this._volLevel(), vs = this._sliderOn() && lvl !== null;   // volume slider button instead of volume - / +
    if (this._dyn && this._vsLast !== vs) { this._vsLast = vs; this._applyRows(); }   // button_rows: the layout follows the slider / volume - + choice
      $('[data-k="vdown"]').hidden = $('[data-k="vup"]').hidden = vs; $("#vol").hidden = !vs;
      if (!this._dyn) $("#vrow").style.gridTemplateColumns = "repeat(" + (vs ? 3 : 4) + ",1fr)";
      const pct = Math.round((lvl || 0) * 100), ic = pct === 0 ? "mdi:volume-off" : pct < 34 ? "mdi:volume-low" : pct < 67 ? "mdi:volume-medium" : "mdi:volume-high", h = $("#vol ha-icon");
      if (h.getAttribute("icon") !== ic) h.setAttribute("icon", ic);
      if (!vs) this._volClose(); else if (this._vp && this._vp.open && !this._vp.drag && Date.now() - (this._vp.last || 0) > 1500) this._vp.draw(lvl); }
    // live-TV controls
    const live = !!st && st.attributes.app_id === "com.webos.app.livetv", mode = c.tv_controls || "auto";
    const tvOn = mode === "always" || (mode !== "never" && mode !== false && live);
    $("#tv").classList.toggle("on", tvOn);
    $("#kpbtn").style.display = c.keypad === false ? "none" : "";
    $("#tvrow").style.gridTemplateColumns = "repeat(" + (c.keypad === false ? 4 : 5) + ",1fr)";
    if (this._dyn) { this.shadowRoot.querySelectorAll("[data-tv]").forEach(b => b.hidden = !tvOn); this._fitRows(); }   // button_rows: the live-TV buttons follow the live-TV controls
    const keysOn = tvOn && c.keypad !== false && !!this._keys;
    $("#keys").classList.toggle("on", keysOn);
    $("#pad").style.display = keysOn ? "none" : "";   // keypad and touchpad share the space
    $("#kpbtn").classList.toggle("on", !!this._keys);
    $("#chn").textContent = live && st.attributes.media_title ? st.attributes.media_title : "";
    $("#chn").style.display = $("#chn").textContent ? "" : "none";   // _sizePad gives its space to the touchpad while it is hidden
    // zap buttons: the configured channels first (pinned), then your channel list
    if (!this._srv) this._fetchSrv();   // your channel list lives on the server (shared by all devices; filled by the scan, edited in the editor)
    const pinned = (Array.isArray(c.channels) ? c.channels : []).map(x => typeof x === "string" || typeof x === "number" ? { name: String(x) } : x).filter(x => x && (x.name || x.number));
    const have = new Set(pinned.map(x => String(x.name || "").toLowerCase()));
    const mine = ((this._srv && this._srv.list) || []).filter(x => x.name && x.enabled !== false && !have.has(x.name.toLowerCase())).map(x => ({ name: x.name, number: x.number || "", own: true }));
    const num = n => this._srv && this._srv.numbers[String(n || "").toLowerCase()];   // channel numbers from the TV's own list, when it has one
    pinned.forEach(p => { if (!p.number && p.name && num(p.name)) p.number = num(p.name); });
    mine.forEach(l => { if (!l.number && num(l.name)) l.number = num(l.name); });
    let zl = pinned.concat(mine);
    if (c.channel_sort !== "manual") {   // default: ascending by channel number; channels without a number follow in list order
      const n = x => { const v = parseFloat(String(x.number || "").replace(",", ".")); return Number.isFinite(v) ? v : Infinity; };
      zl = zl.map((x, i) => [x, i]).sort((a, b) => n(a[0]) - n(b[0]) || a[1] - b[1]).map(x => x[0]);
    }
    const zk = JSON.stringify(zl), zap = $("#zap");
    if (zap.dataset.k !== zk) {
      zap.dataset.k = zk; zap.textContent = "";
      zl.forEach(z => {
        const b = document.createElement("button"); b.title = z.name || String(z.number); if (z.own) b.title += " (hold to hide)";
        b.innerHTML = (z.number ? "<b></b>" : "") + "<span></span>"; if (z.number) b.firstChild.textContent = z.number; b.lastChild.textContent = z.name || "";
        let hold = null, held = false;
        if (z.own) {   // a long press hides a channel (it stays in your list, switched off)
          b.onpointerdown = () => { held = false; hold = setTimeout(() => { held = true; this._buzz(); this._disableChannel(z.name); }, 700); };
          b.onpointerup = b.onpointerleave = b.onpointercancel = () => clearTimeout(hold);
        }
        b.onclick = () => { if (held) return; this._buzz(); this._svc("media_player", "play_media", { media_content_type: "channel", media_content_id: String(z.number || z.name) }); };
        zap.appendChild(b);
      });
    }
    this._sizePad(tvOn);
    const el = $("#src");
    // Inputs: the TV only lists the active input in source_list, so HDMI 1..hdmi_inputs are always added and launched by app id.
    // The label the TV gives an input (e.g. "ATV") is learned while that input is active and remembered in this browser.
    const lsKey = "webosTouchpadHdmi:" + c.entity;
    const names = learnedNames(c, (k, v) => this._ls(k, v));
    const hm = st && /com\.webos\.app\.hdmi(\d)/.exec(st.attributes.app_id || ""), curSrc = st && st.attributes.source;
    if (hm && curSrc && names[hm[1]] !== curSrc) { names[hm[1]] = curSrc; this._ls(lsKey, JSON.stringify(names)); }
    const items = buildItems(c, withSources(c, st, (k, v) => this._ls(k, v)), names);
    const tiles = c.source_style !== "chips", rows = Math.max(0, Math.floor(Number(c.source_rows))) || 0, col = tiles && c.source_colors !== false;
    const key = tiles + "|" + col + "|" + rows + "|" + JSON.stringify(c.source_icons) + "|" + JSON.stringify(items);
    if (el.dataset.k !== key) {
      el.dataset.k = key; el.textContent = ""; el.className = "src " + (tiles ? "tiles" : "chips") + (rows ? "" : " all") + (col ? " col" : ""); this._n = items.length; this._rowsCfg = rows; this._tilesMode = tiles; this._laySig = ""; this._layout();
      const look = it => { const i = iconFor(it.name, c.source_icons); if (i.icon === "mdi:application-outline" && !i.path && !(c.source_icons && c.source_icons[it.name])) i.icon = it.dflt; return i; };
      const taken = new Set(), own = {};   // own colours: probe from the name's hash to the next free palette slot (alphabetical order keeps it stable)
      if (col) [...items].sort((x, y) => x.name.localeCompare(y.name)).forEach(it => {
        const i = look(it); if (i.color) { taken.add(i.color); return; }
        let k = hash(it.name) % PALETTE.length; for (let j = 0; j < PALETTE.length && taken.has(PALETTE[k]); j++) k = (k + 1) % PALETTE.length;
        own[it.name] = PALETTE[k]; taken.add(PALETTE[k]);
      });
      items.forEach(it => {
        const n = it.name, b = document.createElement("button"); b.title = n; b.dataset.s = n; b.dataset.k = (it.alias || it.name).toLowerCase(); if (it.app) b.dataset.app = it.app;
        if (tiles) {
          const i = look(it), t = document.createElement("span");
          if (col) i.color = i.color || own[n];
          if (i.color) b.style.setProperty("--ic", i.color);
          let ic;
          if (i.path) { ic = document.createElementNS("http://www.w3.org/2000/svg", "svg"); ic.setAttribute("viewBox", "0 0 24 24"); ic.setAttribute("width", "28"); ic.setAttribute("height", "28"); ic.innerHTML = i.path.startsWith("<") ? `<g fill="currentColor">${i.path}</g>` : `<path fill="currentColor" d="${i.path}"/>`; ic.style.color = i.color || "var(--secondary-text-color)"; }
          else { ic = document.createElement("ha-icon"); ic.setAttribute("icon", i.icon); }
          t.textContent = n; b.append(ic, t);
        } else b.textContent = n;
        b.onclick = () => {
          if (this._panelOn()) return;   // in the cogwheel (edit) mode a tap on a tile must not start the app (it would switch the TV on)
          this._buzz();
          this._whenOn(() => { if (it.via === "launch") this._svc("webostv", "command", { command: "system.launcher/launch", payload: { id: it.app } });
            else this._svc("media_player", "select_source", { source: n }); });
        };
        { const x = document.createElement("span"); x.className = "tx"; x.title = "Hide this app"; const g = document.createElement("ha-icon"); g.setAttribute("icon", "mdi:close"); x.appendChild(g); x.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); if (this._panelOn()) this._hideApp(b.dataset.k); }; b.appendChild(x); }   // edit mode: an x on the tile hides the app (the cogwheel list brings it back)
        el.appendChild(b);
      });
    }
    this._layout();
    const curApp = st && st.attributes.app_id;
    el.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.app ? b.dataset.app === curApp : b.dataset.s === curSrc));
  }

  // Your channel list: stored per TV in Home Assistant by the integration (ordered, editable, shared by all devices). The integration can
  // append the channels you watch automatically (switch in the card editor); the TV's own channel list supplies the channel numbers.
  async _fetchSrv(force) {
    const now = Date.now(); if (!this._hass || (!force && this._srvT && now - this._srvT < 20000)) return; this._srvT = now;
    try { this._srv = await fetchChannels(this._hass, this._c.entity); this._refresh(); } catch (e) { this._srv = null; }
  }
  async _disableChannel(name) {   // switch a channel off: it stays in the list (turn it on again in the editor)
    if (!this._srv) return;
    this._srv.list = this._srv.list.map(x => x.name === name ? { ...x, enabled: false } : x); this._refresh();
    try { await this._hass.connection.sendMessagePromise({ type: "webos_pointer/set_channels", entity_id: this._c.entity, list: this._srv.list }); } catch (e) {}
  }

  // Constant card size: with height auto the card is as tall as it is on Live TV. When the live-TV block is hidden (other inputs / apps)
  // the touchpad and keypad grow by exactly that block's height instead, so nothing below or above jumps.
  _sizePad(tvOn) {
    const sr = this.shadowRoot, card = sr && sr.querySelector("ha-card"); if (!card || !card.classList.contains("auto")) return;
    const pad = sr.querySelector("#pad"), keys = sr.querySelector("#keys"), tv = sr.querySelector("#tv");
    const w = card.clientWidth - 24; if (w <= 0) return;
    let t = 0;
    if (!tvOn && (this._c.tv_controls || "auto") !== "never") {   // measure the hidden block (and the gap that goes with it)
      const keep = tv.style.cssText; tv.style.cssText = "display:flex;position:absolute;visibility:hidden;width:" + w + "px";
      t = tv.offsetHeight + 10; tv.style.cssText = keep;
    }
    const chnShown = sr.querySelector("#chn").style.display !== "none";
    if (!chnShown && (this._c.tv_controls || "auto") !== "never") t += 28;   // the channel name line (18 px + gap) is hidden too
    const h = Math.round(w / (Number(this._c.pad_ratio) > 0 ? Number(this._c.pad_ratio) : 1.3) + t + (Number(this._c.pad_extra) || 0));
    [pad, keys].forEach(e => { e.style.aspectRatio = "auto"; e.style.height = h + "px"; });
  }

  // Line by line: tiles fill a line left to right and wrap to the next line (flex-wrap). The strip shows at most `source_rows` lines;
  // more tiles scroll vertically, with a peek of the next line so you can see there is more. 0 = show everything.
  _layout() {
    const el = this.shadowRoot && this.shadowRoot.querySelector("#src"); if (!el || !this._n) return;
    const rows = this._rowsCfg || 0, w = el.clientWidth, sig = this._n + "|" + rows + "|" + w + "|" + (this._tilesMode ? 1 : 0);
    if (sig === this._laySig || !w) return;   // only when the tiles or the width change: this runs on every hass update and must not disturb a scroll in progress
    this._laySig = sig;
    // source_rows = number of lines, filled evenly (10 tiles: 2 lines = 5 + 5, 3 lines = 4 + 4 + 2). Fewer lines are used when everything fits
    // in fewer (a few tiles stay on one line); a line wider than the card scrolls sideways. 0 = as many lines as needed, nothing scrolls.
    // Tiles stretch so a whole number of them fills the width (no tile cut off at the edge); more than fit scroll a whole page at a time.
    const fits = Math.max(1, Math.floor((w + 8) / ((this._tilesMode ? 78 : 96) + 8))), need = Math.ceil(this._n / fits);
    const lines = Math.max(1, rows ? Math.min(rows, need) : need), page = lines * fits, pages = Math.ceil(this._n / page);
    if (this._tilesMode) el.style.setProperty("--tw", (pages > 1 || need > 1 ? Math.floor((w - (fits - 1) * 8) / fits) : 78) + "px");
    // Page by page: the tiles in view first, left to right and top to bottom; every page fills the same way.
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
  _vsOn() { return this._sliderOn() && this._volLevel() !== null; }   // the slider button is what shows now (setting on and the player reports a level)
  _sliderOn() { const v = this._c.volume_slider; return v === undefined || v === null ? !!this._volOwn() : v !== false; }   // default: on with a volume player of its own
  _volOwn() { const e = this._c.volume_entity; return typeof e === "string" && e.includes(".") ? e : null; }
  _volEnt() { const e = this._c.volume_entity; return typeof e === "string" && e.includes(".") ? e : this._c.entity; }   // the media player the volume slider shows and sets
  _volLevel() { const s = this._hass && this._hass.states[this._volEnt()], v = s && s.attributes.volume_level; return typeof v === "number" && !["off", "unavailable", "unknown"].includes(s.state) ? v : null; }
  _send(k) {
    const st = this._st();
    const map = { up: "UP", down: "DOWN", left: "LEFT", right: "RIGHT", ok: "ENTER", back: "BACK", home: "HOME", menu: "MENU" };
    if (map[k]) return this._svc("webostv", "button", { button: map[k] });
    if (k === "play") return this._svc("media_player", "media_play_pause");
    const ve = this._volOwn(), vs = ve && this._hass && this._hass.states[ve] || st, to = ve ? { entity_id: ve } : {};   // volume_entity: volume and mute go to that player
    if (k === "mute") return this._svc("media_player", "volume_mute", { ...to, is_volume_muted: !(vs && vs.attributes.is_volume_muted) });
    if (k === "vup") return this._svc("media_player", "volume_up", to);
    if (k === "vdown") return this._svc("media_player", "volume_down", to);
  }

  _pad(el) {
    let id = null, x0 = 0, y0 = 0, sx = 0, sy = 0, t0 = 0, moved = 0, px = 0, py = 0, pt = 0, pdx = 0, pdy = 0, ptm = null, gt = 0;
    const flash = () => { el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 90); };
    const send = (txt, fallback) => {
      this._side();
      if (this._sideReady && this._sideWs.readyState === 1) this._sideWs.send(txt); else this._hass.connection.sendMessage(fallback);
    };
    const flush = () => {
      ptm = null; const dx = Math.round(pdx), dy = Math.round(pdy); pdx -= dx; pdy -= dy;
      if (dx || dy) send("m " + dx + " " + dy, { type: "webos_pointer/move", dx, dy, entity_id: this._c.entity });
    };
    const IOS = typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function";
    this._gyro = e => {
      const r = e.rotationRate, now = performance.now(), dt = gt ? Math.min(0.05, (now - gt) / 1000) : 0; gt = now;
      if (!this._air || !r || !dt || (id !== null && Date.now() - t0 < 120)) return;   // first 120 ms of a touch: a tap stays a clean click
      const c = this._c;
      let turn = r.alpha, tilt = IOS ? r.gamma : r.beta;   // phone held upright as a remote
      if (c.air_swap_axes) [turn, tilt] = [tilt, turn];
      const a = Math.abs(turn) > c.air_deadzone ? turn : 0, b = Math.abs(tilt) > c.air_deadzone ? tilt : 0;
      const g = 38 * c.air_speed * Math.min(1.5, 0.3 + Math.hypot(a, b) / 45);   // slow turns = precise, fast ones up to 1.5x
      pdx += -b * dt * g * (c.air_invert_x ? -1 : 1); pdy += -a * dt * g * (c.air_invert_y ? -1 : 1);
      if (!ptm) ptm = setTimeout(flush, 16);
    };
    el.addEventListener("pointerdown", e => {
      if (e.target.closest && (e.target.closest(".tg") || e.target.closest("#prefs"))) return;
      px = e.clientX; py = e.clientY; pt = e.timeStamp;
      id = e.pointerId; x0 = sx = e.clientX; y0 = sy = e.clientY; t0 = Date.now(); moved = 0;
      try { el.setPointerCapture(id); } catch (err) {}
      e.preventDefault();
    });
    el.addEventListener("pointermove", e => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - x0, dy = e.clientY - y0;
      moved = Math.max(moved, Math.hypot(e.clientX - sx, e.clientY - sy));
      if (this._ptr) {   // pointer mode: relative cursor moves with acceleration (slow = precise, fast flick = far)
        const mx = e.clientX - px, my = e.clientY - py, v = Math.hypot(mx, my) / Math.max(1, e.timeStamp - pt);
        const g = 1.5 + 8.5 * Math.pow(Math.min(1, Math.max(0, (v - 0.05) / 0.9)), 1.4);
        const c = this._c; pdx += mx * g * c.pointer_speed * (c.pointer_invert_x ? -1 : 1); pdy += my * g * c.pointer_speed * (c.pointer_invert_y ? -1 : 1); px = e.clientX; py = e.clientY; pt = e.timeStamp;
        if (!ptm) ptm = setTimeout(flush, 16);
        return;
      }
      if (Math.abs(dx) < this._c.swipe_step && Math.abs(dy) < this._c.swipe_step) return;
      const k = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
      this._buzz(); flash(); this._send(k);
      x0 = e.clientX; y0 = e.clientY;   // restart so that keeping the drag repeats the key
    });
    el.addEventListener("pointerup", e => {
      if (e.pointerId !== id) return;
      const tap = moved < 12 && Date.now() - t0 < 350;
      id = null;
      if (!tap) return;
      if (this._ptr) { this._buzz(); flash(); send("c", { type: "webos_pointer/click", entity_id: this._c.entity }); return; }
      const r = el.getBoundingClientRect(), dl = sx - r.left, dr = r.right - sx, dt = sy - r.top, db = r.bottom - sy, m = Math.min(dl, dr, dt, db);
      const k = m > EDGE ? "ok" : m === dl ? "left" : m === dr ? "right" : m === dt ? "up" : "down";   // inside = OK, near an edge = that arrow
      if (k === "ok") this._buzz();
      flash(); this._send(k);
    });
    el.addEventListener("pointercancel", () => { id = null; });
    // A pop-up around the card must not react to swipes on the pad: custom_components/tv_touchpad (swipe down to close, side swipes) skips gestures that
    // start on an element flagged __ptzOn, and the touch/pointer events stay on the pad for handlers further up. Harmless without that component.
    el.__ptzOn = true;
    ["touchstart", "touchmove", "touchend", "touchcancel", "mousedown", "mousemove", "mouseup", "pointerdown", "pointermove", "pointerup", "wheel"]
      .forEach(t => el.addEventListener(t, e => e.stopPropagation(), { passive: true }));
  }
}
if (!customElements.get("webos-touchpad")) customElements.define("webos-touchpad", WebosTouchpad);

// Visual editor (card picker / "Edit card"): HA's ha-form with selectors, so no YAML is needed.
const DEFAULTS = { screen_corners: true, settings_button: true, pointer: true, air_pointer: true, sources: true, haptics: true, keep_screen_on: true, style: "card", pointer_speed: 1, pointer_invert_x: false, pointer_invert_y: false,
  air_speed: 1, air_invert_x: false, air_invert_y: false, air_swap_axes: false, air_deadzone: 1, swipe_step: 46, volume_repeat: true, volume_repeat_delay: 400, volume_repeat_ms: 200, volume_repeat_steps: 1, side_port: 8124, height: "auto", pad_ratio: 1.3, pad_extra: 0, live_tv: true, tv_controls: "auto", keypad: true, channel_sort: "manual", hdmi_inputs: 3, source_style: "tiles", source_colors: true, source_rows: 1 };
const num = (min, max, step) => ({ number: { min, max, step, mode: "slider" } });
const FIELD_LABELS = { app_id: "Input", enabled: "Show on the card", name: "Name", number: "Channel number (optional)", app_id: "webOS app id", icon: "Icon", color: "Colour (for example #e50914)" };
const LABELS = {
  entity: ["TV", "The LG webOS TV media player (core LG webOS TV integration)."],
  height: ["Card height", "auto = as tall as the content (default). Or any CSS value, for example 70vh or 100% to fill a pop-up; the touchpad then takes the spare space."],
  pad_ratio: ["Touchpad shape (width / height)", "Only with height auto. Higher = flatter touchpad, lower = taller. The keypad uses the same size."],
  pad_extra: ["Extra touchpad height", "Pixels added to the touchpad (and keypad) height, on top of the shape above. 56 = the same pad as the Apple TV card with its player buttons."],
  pointer: ["Pointer toggle", "Show the Magic Remote pointer button on the pad (drag = move the TV cursor, tap = click)."],
  air_pointer: ["Motion (air) pointer toggle", "Show the button that lets you move the cursor by turning your phone."],
  sources: ["Source tiles", "Show a tile for every input / app the TV reports."],
  source_style: ["Source style", "Tiles = icon and name (big services get their icon and colour, the rest a neutral icon), chips = name only."],
  source_order: ["Tiles to show (and their order)", "Pick the tiles you want, in the order you want them (drag to reorder). Only these are shown. Leave empty to show all tiles. You can also type a name."],
  tv_controls: ["Live TV controls", "Channel up/down, previous channel, guide, your channel buttons and the keypad. Auto = only while the TV is on Live TV."],
  channel_sort: ["Channel order", "Order of the list (default): the list is never reordered automatically, new channels are added at the end. Or always show the buttons sorted by channel number."],
  keypad: ["Number keypad", "Show the keypad button in the live-TV controls. The keypad (0-9, dash, OK) takes the place of the touchpad while it is open."],
  live_tv: ["Live TV button", "A button that switches the TV to normal TV (Live TV). The TV does not list it as a source, so the card adds it."],
  hdmi_inputs: ["HDMI inputs", "Number of HDMI tiles (HDMI 1..N). The TV only lists the input that is active, so these are always added; the name the TV gives an input (e.g. ATV) is learned when you switch to it. 0 = none."],
  inputs: ["Extra inputs", "Inputs the TV does not list as a source (AV, component, USB ...). Pick one by name, or switch on \"Add the current input\" below while the TV is on it."],
  source_colors: ["Colour the source tiles", "On: brand colour for known services, a stable own colour for every other source. Off: neutral tiles."],
  source_rows: ["Source rows", "How many rows of source tiles to show (they scroll sideways when there are more). 0 = show all of them, wrapped."],
  source_icons: ["Source icons", "Give a source (by name) its own icon and/or colour. Overrides the built-in recognition."],
  haptics: ["Haptics", "Vibrate on taps (HA app haptics or the browser vibration)."],
  keep_screen_on: ["Keep screen on", "The phone or tablet screen stays on while this card is shown and the device is on."],
  side_padding: ["Side margin (px)", "Space at the card's left and right edge; 0 = edge to edge."],
  hide_sources: ["Sources to hide", "Leave these sources out (when no tiles are picked above)."],
  top_padding: ["Top margin (px)", "Space above the first row; 0 = none."],
  bottom_padding: ["Bottom margin (px)", "Space below the last row of buttons; 0 = none."],
  screen_corners: ["Follow the screen's corners", "On a phone with rounded screen corners (iOS), when the bottom button row sits in the bottom corners of the screen (a pop-up), its outer buttons follow the screen's curve."],
  screen_radius: ["Screen corner radius (px)", "Usually leave empty: the card knows the iPhone screen sizes, and the cogwheel sets it for the phone you use. One number = for every screen; or per screen size, for example 402x874: 62."],
  settings_button: ["Settings button", "A cogwheel on the touchpad with quick settings: pointer, motion and swipe speed, haptics, tile rows, which tiles show and their order. Changes are saved in these options (administrators only)."],
  style: ["Card style", "Card = normal card. Flat = no border or shadow (for a pop-up or stack with its own frame). Transparent = no card background and see-through buttons, so the remote blends into a pop-up or blurred background."],
  pointer_speed: ["Touch pointer speed", "1 = default, lower = slower and more precise, higher = faster."],
  pointer_invert_x: ["Invert left / right", "Flip the horizontal direction of the touch pointer."],
  pointer_invert_y: ["Invert up / down", "Flip the vertical direction of the touch pointer."],
  air_speed: ["Motion pointer speed", "1 = default. Lower if the cursor overshoots, higher if you have to turn the phone too far."],
  air_deadzone: ["Dead zone (deg/s)", "Rotation slower than this is ignored (hand tremor). Raise it if the cursor drifts while you hold still."],
  air_invert_x: ["Invert left / right", "Flip the horizontal direction of the motion pointer."],
  air_invert_y: ["Invert up / down", "Flip the vertical direction of the motion pointer."],
  air_swap_axes: ["Swap turn and tilt", "Use when turning the phone moves the cursor up/down instead of left/right (different way of holding the phone)."],
  swipe_step: ["Swipe distance per key press (px)", "Arrow mode (pointer off): how far you drag for one arrow key. Lower = more sensitive."],
  volume_entity: ["Volume entity", "The player whose volume and mute the buttons change, for example the soundbar or receiver the TV's sound goes to (ARC). Empty = the TV itself."],
  volume_slider: ["Volume slider", "One volume button that opens a full-screen volume slider (drag up / down, tap beside it to close, mouse wheel and trackpad scroll too), when the volume player reports its level. Default: on when a volume entity is set."],
  volume_repeat: ["Hold volume to repeat", "Hold volume - or + to keep stepping the volume until you let go."],
  volume_repeat_delay: ["Repeat starts after (ms)", "How long to hold before the volume starts repeating."],
  volume_repeat_ms: ["Time between repeats (ms)", "Lower = faster."],
  volume_repeat_steps: ["Volume steps per repeat", "Volume key presses per repeat (bigger jumps)."],
  side_port: ["Side channel port", "Must match the port set in the integration options (0 = never use the side channel)."],
};
class WebosTouchpadEditor extends HTMLElement {
  _sliderShown() {   // the card shows its volume slider button only when the setting is on and the volume player reports a level
    const c = this._c, on = c.volume_slider === undefined || c.volume_slider === null ? !!c.volume_entity : c.volume_slider !== false;
    const ent = typeof c.volume_entity === "string" && c.volume_entity.includes(".") ? c.volume_entity : c.entity, s = this._hass && this._hass.states[ent], v = s && s.attributes.volume_level;
    return on && typeof v === "number" && !["off", "unavailable", "unknown"].includes(s.state);
  }
  setConfig(c) { this._c = c || {}; this._render(); }
  set hass(h) {
    this._hass = h;
    if (!this._form) return this._render();
    this._form.hass = this._formCh.hass = this._formB.hass = h;
    this._loadSrv();
    const sig = JSON.stringify(this._tileNames());   // the TV's source list can arrive after setConfig: refresh the tile picker then
    if (sig !== this._sig) { this._sig = sig; this._setSchemas(); }
  }
  async _startScan() {
    const ent = this._c.entity, call = action => this._hass.connection.sendMessagePromise({ type: "webos_pointer/scan", entity_id: ent, action });
    try { this._scan = await call("start"); } catch (e) { this._scan = { error: this._scanErr(e) }; }
    this._scanHelper();
    clearInterval(this._scanT);
    this._scanT = setInterval(async () => {
      try { this._scan = await call("status"); } catch (e) { this._scan = { running: false, error: this._scanErr(e) }; }
      this._scanHelper();
      if (!this._scan.running) { clearInterval(this._scanT); this._srvFor = null; this._loadSrv(); }   // reload the list that the scan filled
    }, 2000);
  }
  // Channel list editor in the style of HA's own list field (drag handle, pencil), but with a hide button instead of the delete button:
  // channels are never deleted one by one, hidden ones are greyed out.
  _listUi() {
    const box = document.createElement("div"); box.style.cssText = "margin:16px 4px 8px;display:flex;flex-direction:column;gap:8px";
    const head = document.createElement("div"); head.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px";
    const title = document.createElement("div"); title.textContent = "Channel list"; title.style.cssText = "font-weight:500";
    const selBtn = document.createElement(customElements.get("ha-button") ? "ha-button" : "button"); selBtn.textContent = "Select";
    if (selBtn.tagName === "BUTTON") selBtn.style.cssText = "padding:6px 12px;border-radius:8px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);cursor:pointer;font:inherit";
    selBtn.addEventListener("click", () => { this._selMode = !this._selMode; if (!this._selMode) { this._sel = new Set(); this._lFilter.value = ""; } this._renderList(); });
    this._lSelBtn = selBtn; selBtn.title = "Select several channels to hide or show them at once"; head.append(title, selBtn);
    // selection toolbar (only while selecting): filter, select shown / none, hide / show the selection
    this._sel = new Set(); this._selMode = false;
    const bar = document.createElement("div"); bar.style.cssText = "display:none;flex-direction:column;gap:6px;padding:8px;border:1px solid var(--divider-color);border-radius:10px"; this._lBar = bar;
    this._lFilter = document.createElement("input"); this._lFilter.type = "search"; this._lFilter.placeholder = "Filter: a name, or a range like 800-999";
    this._lFilter.style.cssText = "padding:8px 10px;border-radius:8px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;min-width:0;box-sizing:border-box;width:100%";
    this._lFilter.addEventListener("input", () => this._applyFilter());
    const mk = (label, fn) => { const b = document.createElement("button"); b.textContent = label; b.style.cssText = "padding:6px 10px;border-radius:8px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);cursor:pointer;font:inherit;font-size:13px"; b.addEventListener("click", fn); return b; };
    const row1 = document.createElement("div"); row1.style.cssText = "display:flex;flex-wrap:wrap;gap:6px";
    row1.append(mk("Select shown", () => { this._visibleRows().forEach(r => this._sel.add(r._ch)); this._renderList(); }), mk("Select none", () => { this._sel = new Set(); this._renderList(); }),
      mk("Hide selected", () => this._bulk(false)), mk("Show selected", () => this._bulk(true)));
    this._lCount = document.createElement("div"); this._lCount.style.cssText = "font-size:12px;opacity:.7";
    const hint = document.createElement("div"); hint.style.cssText = "font-size:12px;opacity:.75;line-height:1.4";
    hint.innerHTML = "<b>How to select</b><br>• Tap a row to tick it.<br>• <b>Press a checkbox and drag up or down</b> to tick a whole stretch at once. Starting on a ticked row unticks the stretch instead.<br>• Shift-click ticks everything from the last ticked row.<br>• Filter by name or by number range (for example <i>800-999</i>), then <b>Select shown</b> ticks everything that is shown.<br>• Then press <b>Hide selected</b> or <b>Show selected</b>.";
    bar.append(hint, this._lFilter, row1, this._lCount);
    const help = document.createElement("div"); help.textContent = "Your channels for this TV, stored in Home Assistant and shared by all devices. Drag to reorder, pencil to rename or renumber, eye to hide a channel (it stays in the list, greyed out). Select hides or shows many channels at once. Fill the list with Scan now."; help.style.cssText = "font-size:12px;opacity:.7";
    this._lRows = document.createElement("div"); this._lRows.style.cssText = "display:flex;flex-direction:column;gap:4px";
    this._lDl = document.createElement("datalist"); this._lDl.id = "webos-tv-channels-" + Math.random().toString(36).slice(2);
    const add = document.createElement(customElements.get("ha-button") ? "ha-button" : "button"); add.textContent = "Add a channel";
    if (add.tagName === "BUTTON") add.style.cssText = "padding:8px 14px;border-radius:8px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);cursor:pointer;font:inherit;align-self:flex-start";
    add.addEventListener("click", () => { if (!this._srvE) return; this._srvE.list.push({ name: "", number: "", enabled: true, manual: true, _edit: true }); this._renderList(); const r = this._lRows.lastElementChild; if (r) { r.scrollIntoView({ block: "nearest" }); const i = r.querySelector("input"); if (i) i.focus(); } });
    box.append(head, help, bar, this._lRows, this._lDl, add);
    return box;
  }
  _matches(ch, q) {   // filter: text in name/number, or a number range like 800-999
    q = (q || "").trim().toLowerCase(); if (!q) return true;
    const m = /^(\d+)\s*-\s*(\d+)$/.exec(q);
    if (m) { const n = parseFloat(String(ch.number || "").replace(",", ".")); return Number.isFinite(n) && n >= +m[1] && n <= +m[2]; }
    return ((ch.name || "") + " " + (ch.number || "")).toLowerCase().includes(q);
  }
  _buzz() { try { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); } catch (e) {} try { navigator.vibrate && navigator.vibrate(8); } catch (e) {} }
  _scrollParent(el) { for (let n = el.parentElement || (el.getRootNode() && el.getRootNode().host); n; n = n.parentElement || (n.getRootNode && n.getRootNode().host)) { const cs = getComputedStyle(n); if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1) return n; } return document.scrollingElement; }
  _visibleRows() { return [...this._lRows.children].filter(r => r._ch && r.style.display !== "none"); }
  _applyFilter() { [...this._lRows.children].forEach(r => { if (r._ch) r.style.display = this._matches(r._ch, this._lFilter.value) ? "flex" : "none"; }); this._selInfo(); }
  _selInfo() { if (this._lCount) this._lCount.textContent = this._sel.size + " selected, " + this._visibleRows().length + " shown"; }
  _bulk(show) {   // hide or show every selected channel at once
    if (!this._sel.size) return;
    this._sel.forEach(ch => { ch.enabled = show; }); this._sel = new Set();   // the selection is used up
    this._saveChannels(this._srvE.list.filter(x => x.name && x.name.trim())); this._renderList();
  }
  _renderList() {
    if (!this._lRows) return;
    const rows = this._lRows; rows.textContent = ""; this._lDl.textContent = "";
    this._lBar.style.display = this._selMode ? "flex" : "none"; this._lSelBtn.textContent = this._selMode ? "Done" : "Select";
    if (!this._srvE) { const d = document.createElement("div"); d.textContent = "The channel list is not available (restart Home Assistant after updating the integration)."; d.style.cssText = "font-size:13px;opacity:.7"; rows.appendChild(d); return; }
    ((this._srvE.tv) || []).forEach(c => { const o = document.createElement("option"); o.value = c.name; this._lDl.appendChild(o); });
    const list = this._srvE.list, save = () => this._saveChannels(list.filter(x => x.name && x.name.trim()));
    const inputCss = "padding:8px 10px;border-radius:8px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;min-width:0;box-sizing:border-box";
    const iconBtn = (icon, title, fn) => { const b = document.createElement("button"); const ic = document.createElement("ha-icon"); ic.setAttribute("icon", icon); ic.style.setProperty("--mdc-icon-size", "20px"); b.appendChild(ic); b.title = title; b.style.cssText = "flex:none;width:30px;height:30px;border:0;background:none;color:var(--secondary-text-color);cursor:pointer;padding:0;border-radius:50%;display:inline-flex;align-items:center;justify-content:center"; if (fn) b.addEventListener("click", fn); return b; };
    list.forEach(ch => {
      const row = document.createElement("div"); row._ch = ch; row.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:2px;padding:0 6px;border:1px solid var(--divider-color);border-radius:10px;min-height:34px;background:var(--card-background-color);box-sizing:border-box;transition:opacity .15s";
      if (ch.enabled === false) row.style.opacity = ".4";
      let handle;
      if (this._selMode) {   // selecting: a checkbox instead of the drag handle. Tap a row to tick it, DRAG down/up over the checkboxes to tick (or untick) a whole stretch, shift-click for a range
        const cell = document.createElement("div"); cell.style.cssText = "flex:none;width:46px;height:34px;display:flex;align-items:center;justify-content:center;touch-action:none;cursor:pointer";
        const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = this._sel.has(ch); cb.style.cssText = "width:20px;height:20px;margin:0;pointer-events:none;accent-color:var(--primary-color)";
        cell.appendChild(cb); handle = cell; row._cb = cb;
        const setRow = (r, on) => { if (!r._ch) return; if (on) this._sel.add(r._ch); else this._sel.delete(r._ch); if (r._cb) r._cb.checked = on; };
        const vis = () => this._visibleRows();
        let paint = null;
        cell.addEventListener("pointerdown", e => {
          e.preventDefault(); try { cell.setPointerCapture(e.pointerId); } catch (err) {}
          const list2 = vis(), start = list2.indexOf(row), on = !this._sel.has(ch);
          if (e.shiftKey && this._anchor && list2.includes(this._anchor)) {   // shift: everything between the last ticked row and this one
            const a1 = list2.indexOf(this._anchor), lo = Math.min(a1, start), hi = Math.max(a1, start); for (let i = lo; i <= hi; i++) setRow(list2[i], true); this._selInfo(); return;
          }
          paint = { start, on, orig: new Map(list2.map(r => [r, this._sel.has(r._ch)])), list: list2 }; setRow(row, on); this._anchor = row; this._selInfo();
        });
        cell.addEventListener("pointermove", e => {
          if (!paint) return;
          const L = paint.list; let cur = L.findIndex(r => { const bb = r.getBoundingClientRect(); return e.clientY >= bb.top && e.clientY < bb.bottom; });
          if (cur < 0) cur = e.clientY < L[0].getBoundingClientRect().top ? 0 : L.length - 1;
          const lo = Math.min(paint.start, cur), hi = Math.max(paint.start, cur);
          L.forEach((r, i) => setRow(r, i >= lo && i <= hi ? paint.on : paint.orig.get(r)));
          this._selInfo();
          const sp = this._scrollParent(rows), edge = 70;   // near the top/bottom edge: scroll along
          if (sp) { const rb = sp === document.scrollingElement ? { top: 0, bottom: innerHeight } : sp.getBoundingClientRect(); if (e.clientY > rb.bottom - edge) sp.scrollTop += 18; else if (e.clientY < rb.top + edge) sp.scrollTop -= 18; }
        });
        const end = () => { paint = null; };
        cell.addEventListener("pointerup", end); cell.addEventListener("pointercancel", end);
        row.addEventListener("click", ev => { if (ev.target.closest("button, input, [data-cell]") || cell.contains(ev.target)) return; setRow(row, !this._sel.has(ch)); this._anchor = row; this._selInfo(); });
        row.style.cursor = "pointer";
      } else { handle = iconBtn("mdi:drag-horizontal-variant", "Drag to reorder"); handle.style.cursor = "grab"; handle.style.touchAction = "pan-y"; handle.style.userSelect = "none"; handle.style.webkitUserSelect = "none"; handle.style.webkitTouchCallout = "none"; }
      const text = document.createElement("div"); text.style.cssText = "flex:1;min-width:0;display:flex;align-items:baseline;gap:10px;overflow:hidden;white-space:nowrap";   // one line: number, then the name
      const sub = document.createElement("span"); sub.textContent = ch.number || ""; sub.style.cssText = "flex:none;min-width:34px;text-align:right;font-weight:600;font-size:15px;opacity:.65;font-variant-numeric:tabular-nums";
      const nm = document.createElement("span"); nm.textContent = ch.name || "New channel"; nm.style.cssText = "font-size:15px;overflow:hidden;text-overflow:ellipsis";
      text.append(sub, nm);
      const edit = iconBtn("mdi:pencil", "Edit name and number", () => { ch._edit = !ch._edit; this._renderList(); });
      const hide = iconBtn(ch.enabled === false ? "mdi:eye-off" : "mdi:eye", ch.enabled === false ? "Hidden: show on the card" : "Hide on the card", () => { ch.enabled = ch.enabled === false; save(); this._renderList(); });
      row.append(handle, text, edit, hide);
      if (ch.manual) {   // channels you added by hand can be deleted; scanned ones can only be hidden
        const del = iconBtn("mdi:delete", "Delete this channel (added by hand)", () => { const i = list.indexOf(ch); if (i >= 0) list.splice(i, 1); save(); this._renderList(); });
        row.appendChild(del);
      }
      if (ch._edit) {
        const panel = document.createElement("div"); panel.style.cssText = "flex:0 0 100%;display:flex;gap:8px;padding:4px 4px 6px";
        const name = document.createElement("input"); name.value = ch.name || ""; name.placeholder = "Channel name"; name.setAttribute("list", this._lDl.id); name.style.cssText = inputCss + ";flex:1";
        const num = document.createElement("input"); num.value = ch.number || ""; num.placeholder = "Number"; num.inputMode = "numeric"; num.style.cssText = inputCss + ";width:90px;flex:none";
        name.addEventListener("input", () => { ch.name = name.value; nm.textContent = ch.name || "New channel"; const m = ((this._srvE.tv) || []).find(c => c.name === ch.name); if (m && !ch.number) { ch.number = m.number || ""; num.value = ch.number; sub.textContent = ch.number; } save(); });
        num.addEventListener("input", () => { ch.number = num.value.trim(); sub.textContent = ch.number; save(); });
        panel.append(name, num); row.appendChild(panel);
      }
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
          const els = [...rows.children].filter(x => x._ch), scroller = this._scrollParent(rows);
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
          setTimeout(() => { if (s.to !== s.i) { const [it] = list.splice(s.i, 1); list.splice(s.to, 0, it); save(); this._renderList(); } else this._renderList(); }, 240);
        };
      }
      rows.appendChild(row);
    });
    if (this._selMode) this._applyFilter();
    if (!list.length) { const d = document.createElement("div"); d.textContent = "No channels yet. Press Scan now."; d.style.cssText = "font-size:13px;opacity:.7"; rows.appendChild(d); }
  }
  _scanErr(e) {   // an old integration version does not know the scan command until Home Assistant has been restarted
    if (e && (e.code === "unknown_command" || /unknown/i.test(String(e.message || "")))) return "the integration has not been updated yet. Restart Home Assistant (Settings > System > Restart) and try again";
    return (e && e.message) ? String(e.message) : "no answer from Home Assistant";
  }
  _scanHelper() {   // progress text next to the buttons
    const sc = this._scan || {};
    this._toolsMsg(sc.running ? "Scanning... " + (sc.found || 0) + " new channel(s) found so far" : sc.error ? "Scan stopped: " + sc.error : sc.found !== undefined ? "Scan finished: " + sc.found + " new channel(s) added" : "");
  }
  _toolsMsg(t) { if (this._status) this._status.textContent = t || ""; }
  _tools(part) {   // real buttons for one-off actions (a form can only offer switches); part "channels" or "inputs"
    const box = document.createElement("div"); box.style.cssText = "margin:16px 4px 8px;display:flex;flex-direction:column;gap:8px";
    const h = (t) => { const d = document.createElement("div"); d.textContent = t; d.style.cssText = "font-weight:500;margin-top:4px"; return d; };
    const row = document.createElement("div"); row.style.cssText = "display:flex;flex-wrap:wrap;gap:8px";
    const btn = (label, fn, icon) => {
      const b = customElements.get("ha-button") ? document.createElement("ha-button") : document.createElement("button");
      b.textContent = label; b.title = label;
      if (b.tagName === "BUTTON") b.style.cssText = "padding:8px 14px;border-radius:8px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);cursor:pointer;font:inherit";
      b.addEventListener("click", fn); return b;
    };
    row.append(btn("Scan now", () => this._doScan()), btn("Sort by number", () => this._doSort()), btn("Clear list", () => this._doClear()));
    const row2 = document.createElement("div"); row2.style.cssText = "display:flex;flex-wrap:wrap;gap:8px";
    row2.append(btn("Add the current input", () => this._doAddInput()));
    const note = (t) => { const d = document.createElement("div"); d.textContent = t; d.style.cssText = "font-size:12px;opacity:.7"; return d; };
    this._status = document.createElement("div"); this._status.style.cssText = "font-size:13px;min-height:18px;color:var(--primary-color)";
    if (part === "channels") box.append(h("Channel list tools"), row, this._status,
      note("Scan: reads the TV's channel list, or zaps through all channels from channel 1 and returns to the one you were watching (TV must be on). Sort: orders the list by channel number once. Clear: deletes all channels of this TV."));
    else box.append(h("Inputs"), row2, note("Put the TV on the input first (with the real remote), then add it. Not needed for HDMI inputs and Live TV."));
    return box;
  }
  _tvOn() { const st = this._hass && this._hass.states[this._c.entity]; return !!st && !["off", "unavailable", "unknown"].includes(st.state); }
  _doScan() {
    if (!this._tvOn()) return this._toolsMsg("The TV is off. Turn it on and try again.");   // no point in asking: a scan needs the TV on
    if (window.confirm("Scan all channels now? If the TV has no channel list it zaps through every channel once (about a second each), starting at channel 1, and then returns to the channel you were watching.")) this._startScan();
  }
  _doSort() {
    if (!window.confirm("Sort the channel list by channel number? Your current order is replaced.")) return;
    this._hass.connection.sendMessagePromise({ type: "webos_pointer/sort_channels", entity_id: this._c.entity })
      .then(r => { this._srvE = { ...(this._srvE || { tv: [] }), list: r.list || [] }; this._srvSig = JSON.stringify([this._srvE.list.map(x => ({ name: x.name, number: x.number || "", enabled: x.enabled !== false }))]); this._render(); this._toolsMsg("Sorted by channel number"); })
      .catch(err => this._toolsMsg("Sort failed: " + this._scanErr(err)));
  }
  _doClear() {
    if (!window.confirm("Delete all channels of this TV and start over?")) return;
    this._srvE = { ...(this._srvE || { tv: [] }), list: [] }; this._srvSig = JSON.stringify([[]]); this._render();
    this._hass.connection.sendMessagePromise({ type: "webos_pointer/set_channels", entity_id: this._c.entity, list: [] }).then(() => this._toolsMsg("Channel list cleared")).catch(err => this._toolsMsg("Clear failed: " + this._scanErr(err)));
  }
  _doAddInput() {
    const before = Array.isArray(this._c.inputs) ? this._c.inputs : [], after = this._addCurrentInput(before);
    if (after === before || after.length === before.length) return this._toolsMsg("Nothing added: HDMI inputs and Live TV are built in, and this input is already in the list (or the TV shows no input).");
    this._c = { ...this._c, inputs: after }; this._render();
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._c }, bubbles: true, composed: true }));
    this._toolsMsg("Added: " + after[after.length - 1].name);
  }
  async _loadSrv() {   // your channel list lives on the server
    const ent = this._c && this._c.entity; if (!ent || !this._hass || this._srvFor === ent) return; this._srvFor = ent;
    try { this._srvE = await fetchChannels(this._hass, ent); this._srvSig = JSON.stringify([this._srvE.list]); this._setSchemas(); this._render(); } catch (e) { this._srvE = null; }
  }
  _saveChannels(list) {
    if (!this._srvE || list === undefined) return;
    const clean = list.map(x => ({ name: String(x.name || "").trim(), number: x.number === undefined || x.number === null || x.number === "" ? "" : String(x.number), enabled: x.enabled !== false, manual: !!x.manual })).filter(x => x.name);
    const sig = JSON.stringify([clean]); if (sig === this._srvSig) return;
    this._srvSig = sig;   // (this._srvE.list is the model the list editor works on)
    clearTimeout(this._svT);
    this._svT = setTimeout(() => { try { this._hass.connection.sendMessagePromise({ type: "webos_pointer/set_channels", entity_id: this._c.entity, list: clean }); } catch (e) {} }, 500);
  }
  _inputOptions() {   // typical inputs by name, plus the input the TV is on right now (so a custom one can be picked as well)
    const opts = KNOWN_INPUTS.map(k => ({ value: k.id, label: k.name }));
    const st = this._hass && this._c && this._hass.states[this._c.entity], id = st && st.attributes.app_id;
    if (id && !opts.some(o => o.value === id) && !/com\.webos\.app\.(hdmi\d|livetv)$/.test(id)) opts.unshift({ value: id, label: (st.attributes.source ? st.attributes.source + " - " : "") + id + " (current)" });
    return opts;
  }
  _addCurrentInput(list) {   // returns the new inputs list (or the old one when the current input is built in / already there)
    const st = this._hass && this._hass.states[this._c.entity], id = st && st.attributes.app_id, cur = Array.isArray(list) ? list : [];
    if (!id || /com\.webos\.app\.(hdmi\d|livetv)$/.test(id) || cur.some(i => i.app_id === id)) return cur;
    const k = knownInput(id);
    return [...cur, { app_id: id, name: (k && k.name.replace(/ \(.*\)$/, "")) || st.attributes.source || id, ...(k ? { icon: k.icon } : {}) }];
  }
  _tileNames() {   // what the strip would show right now (for the order picker)
    try {
      const st = this._hass && this._hass.states[this._c.entity];
      const c = { ...DEFAULTS, ...this._c, source_order: [] };
      const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
      return buildItems(c, withSources(c, st, ls), learnedNames(c, ls)).map(i => ({ value: i.name, label: i.alias && i.alias !== i.name ? i.name + " (" + i.alias + ")" : i.name }));   // learned input names show their HDMI number: ATV (HDMI 1)
    } catch (e) { return []; }
  }
  _schema() {
    const tvNames = ((this._srvE && this._srvE.tv) || []).map(c => c.name).filter((n, i, a) => a.indexOf(n) === i).slice(0, 400);
    const list = (name, label, desc, fields) => ({ name, selector: { object: { multiple: true, label_field: label, description_field: desc, fields } } });
    return [
      { name: "entity", required: true, selector: { entity: { filter: [{ integration: "webostv", domain: "media_player" }] } } },
      { name: "style", selector: { select: { mode: "dropdown", options: [{ value: "card", label: "Card" }, { value: "flat", label: "Flat (no border)" }, { value: "transparent", label: "Transparent (blends in)" }] } } },
      { name: "height", selector: { text: {} } },
      { name: "pad_ratio", selector: { number: { min: 0.8, max: 2.5, step: 0.05, mode: "slider" } } },
      { name: "pad_extra", selector: { number: { min: 0, max: 120, step: 1, mode: "slider", unit_of_measurement: "px" } } },
      { name: "side_padding", selector: { number: { min: 0, max: 24, step: 1, mode: "slider", unit_of_measurement: "px" } } },
      { name: "top_padding", selector: { number: { min: 0, max: 24, step: 1, mode: "slider", unit_of_measurement: "px" } } },
      { name: "bottom_padding", selector: { number: { min: 0, max: 24, step: 1, mode: "slider", unit_of_measurement: "px" } } },
      { name: "screen_corners", selector: { boolean: {} } },
      { name: "screen_radius", selector: { object: {} } },
      { name: "", type: "grid", schema: [{ name: "pointer", selector: { boolean: {} } }, { name: "air_pointer", selector: { boolean: {} } },
                                         { name: "sources", selector: { boolean: {} } }, { name: "haptics", selector: { boolean: {} } }, { name: "keep_screen_on", selector: { boolean: {} } }, { name: "settings_button", selector: { boolean: {} } }] },
      { type: "expandable", title: "Channels (Live TV)", icon: "mdi:television-guide", schema: [
        { name: "tv_controls", selector: { select: { mode: "dropdown", options: [{ value: "auto", label: "Auto (only on Live TV)" }, { value: "always", label: "Always" }, { value: "never", label: "Never" }] } } },
        { name: "channel_sort", selector: { select: { mode: "dropdown", options: [{ value: "manual", label: "Order of the list (default)" }, { value: "number", label: "Always show sorted by channel number" }] } } },
        { name: "keypad", selector: { boolean: {} } },
        { name: "live_tv", selector: { boolean: {} } }] },
      { type: "expandable", title: "Inputs and sources", icon: "mdi:video-input-hdmi", schema: [
        { name: "source_order", selector: { select: { multiple: true, reorder: true, custom_value: true, mode: "dropdown", options: this._tileNames() } } },
        { name: "hide_sources", selector: { select: { multiple: true, custom_value: true, mode: "dropdown", options: this._tileNames() } } },
        { name: "hdmi_inputs", selector: { number: { min: 0, max: 8, step: 1, mode: "slider" } } },
        { name: "source_style", selector: { select: { mode: "dropdown", options: [{ value: "tiles", label: "Tiles (icon + name)" }, { value: "chips", label: "Chips (name only)" }] } } },
        { name: "source_rows", selector: { number: { min: 0, max: 6, step: 1, mode: "slider" } } },
        { name: "source_colors", selector: { boolean: {} } },
        list("inputs", "name", "app_id", {
          app_id: { required: true, selector: { select: { mode: "dropdown", custom_value: true, options: this._inputOptions() } } },
          name: { selector: { text: {} } }, icon: { selector: { icon: {} } } }),
        list("source_icons", "name", "icon", {
          name: { required: true, selector: { text: {} } }, icon: { selector: { icon: {} } }, color: { selector: { text: {} } } })] },
      { type: "expandable", title: "Touch pointer", icon: "mdi:cursor-default", schema: [
        { name: "pointer_speed", selector: num(0.2, 4, 0.1) },
        { name: "", type: "grid", schema: [{ name: "pointer_invert_x", selector: { boolean: {} } }, { name: "pointer_invert_y", selector: { boolean: {} } }] }] },
      { type: "expandable", title: "Motion (air) pointer", icon: "mdi:cellphone-wireless", schema: [
        { name: "air_speed", selector: num(0.2, 4, 0.1) },
        { name: "air_deadzone", selector: num(0, 10, 0.5) },
        { name: "", type: "grid", schema: [{ name: "air_invert_x", selector: { boolean: {} } }, { name: "air_invert_y", selector: { boolean: {} } }] },
        { name: "air_swap_axes", selector: { boolean: {} } }] },
      { type: "expandable", title: "Volume buttons", icon: "mdi:volume-plus", schema: [
        { name: "volume_entity", selector: { entity: { filter: [{ domain: "media_player" }] } } },
        ...(this._c.volume_entity ? [{ name: "volume_slider", selector: { boolean: {} } }] : []),   // the slider needs a player that reports a volume: offered once a volume player is set
        { name: "volume_repeat", selector: { boolean: {} } },
        { name: "volume_repeat_delay", selector: num(100, 1500, 50) },
        { name: "volume_repeat_ms", selector: num(50, 1000, 10) },
        { name: "volume_repeat_steps", selector: num(1, 10, 1) }] },
      { type: "expandable", title: "Arrow mode and connection", icon: "mdi:tune", schema: [
        { name: "swipe_step", selector: num(15, 120, 1) },
        { name: "side_port", selector: { number: { min: 0, max: 65535, step: 1, mode: "box" } } }] },
    ];
  }
  _schemas() {   // the editor is three forms with our own "Channels (Live TV)" dropdown in between (it also holds the channel list)
    const all = this._schema(), i = all.findIndex(x => x.title === "Channels (Live TV)");
    return { a: all.slice(0, i), ch: all[i].schema, b: all.slice(i + 1) };
  }
  _setSchemas() { const sc = this._schemas(); this._form.schema = sc.a; this._formCh.schema = sc.ch; this._formB.schema = sc.b; }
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
        const v = { ...e.detail.value }, out = { type: this._c.type || "custom:webos-touchpad" };
        Object.keys(v).forEach(k => { if (v[k] !== undefined && v[k] !== "" && !(k in DEFAULTS && v[k] === DEFAULTS[k] && !(k in this._c))) out[k] = v[k]; });   // keep the YAML short: untouched defaults are not written
        if (Array.isArray(out.channels) && !out.channels.length) delete out.channels;   // the list editor normalises this; keep the YAML clean
        delete out.show_border;   // replaced by style (cardStyle maps a legacy show_border: false to flat)
        this._c = out;
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: out }, bubbles: true, composed: true }));
      };
      this._form = this._mkForm(onChange); this._formCh = this._mkForm(onChange); this._formB = this._mkForm(onChange);
      this._setSchemas();
      const panel = this._panel("Channels (Live TV)", "mdi:television-guide"), inner = document.createElement("div"); inner.style.cssText = "padding:4px 8px 8px";
      inner.append(this._formCh, this._listUi(), this._tools("channels")); panel.appendChild(inner);
      const rp = this._panel("Button rows", "mdi:view-sequential"); this._rowsBox = document.createElement("div"); this._rowsBox.style.cssText = "padding:4px 8px 8px"; rp.appendChild(this._rowsBox);
      this.append(this._form, panel, this._formB, rp, this._tools("inputs"));
    }
    this._brSt = this._brSt || {};   // button rows: drag the buttons (the same editor as in the card's cogwheel)
    rowsEditor(this._rowsBox, Array.isArray(this._c.button_rows) && this._c.button_rows.length ? this._c.button_rows : DEFAULT_ROWS, DEFAULT_ROWS, btnMeta(this._sliderShown(), (this._c.tv_controls || "auto") !== "never"), L => {
      const out = { ...this._c }; if (L === null) delete out.button_rows; else out.button_rows = L;
      this._c = out; this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: out }, bubbles: true, composed: true }));
    }, this._brSt, () => this._buzz());
    this._renderList();
    if (this._hass) { this._form.hass = this._formCh.hass = this._formB.hass = this._hass; this._loadSrv(); }
    this._sig = JSON.stringify(this._tileNames());
    this._setSchemas();
    const d = { ...DEFAULTS, ...this._c };
    d.style = cardStyle(this._c);
    d.channels = (Array.isArray(d.channels) ? d.channels : []).map(x => typeof x === "object" && x ? x : { name: String(x) });   // plain names -> objects for the list editor
    if (d.source_icons && !Array.isArray(d.source_icons)) d.source_icons = Object.entries(d.source_icons).map(([name, v]) => typeof v === "string" ? { name, icon: v } : { name, ...v });
 if (!Array.isArray(d.inputs)) d.inputs = [];
    this._form.data = this._formCh.data = this._formB.data = d;
  }
}
if (!customElements.get("webos-touchpad-editor")) customElements.define("webos-touchpad-editor", WebosTouchpadEditor);
window.customCards = window.customCards || [];
window.customCards.push({ type: "webos-touchpad", name: "LG webOS remote", description: "Touchpad, Magic Remote pointer and phone-motion pointer for an LG webOS TV" });
