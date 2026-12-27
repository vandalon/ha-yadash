/* sonos-favorites: custom:sonos-favorites  (config: entity: media_player.xxx; optional hide_border: true = no card border/shadow;
   show_source_tags (default true): small chip at the bottom left of each cover: "Sonos" (a Sonos favourite) or "MA: <service>" (name from MA's provider manifests, local files = Local); a tile merged from several versions shows its versions chip instead;
   sonos_favorites (default true, mass mode): the Sonos's own favourites merged into Playlists / Radio (house-wide, no per-user filter; a Sonos favourite replaces the same MA item: same name and, when both have Apple art, the same image);
   sonos_entity: the Sonos-integration player (default: entity without mass, else the media_player.ma_ twin's Sonos entity); apple_music_direct (default true): Apple Music catalogue albums / songs / playlists
   The playing song is always marked: equaliser + accent colour on the playing song of an opened album / playlist (native Sonos or MA, by id, else title + artist);
   start natively on that Sonos via a share link (catalogue id or the music.apple.com link of the own account's MA mapping, e.g. library playlists / personal mixes; fast start + seek; a song in an opened album / playlist queues the whole list and starts at that song; only while the MA group holds Sonos players only; a single song gets similar songs after it via the built-in yadash.sonos_top_up service (when "Keep the music going" is on in YADASH), else MA plays it), uploads / library + personal playlists / radio / another person's account / failures go through Music Assistant; visual editor)
   Shows the Sonos favorites (playlists, radio, tracks) as tiles; tap = play on that player.
   "Library" opens the player's normal more-info (with the full media browser).
   Auto-loaded by custom_components/sonos_cards (no dashboard resource).
   Theme hooks: chips + search field use glass-control-fill / glass-control-rim (fallback secondary-background-color). */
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
// RadioDB: station list from luisterradio.fm (cached in memory + localStorage 1 day), matched by stream URL or name.
const RadioDB = {
  list: [], _p: null, _time: 0,
  load() {
    if (this._p) return this._p;
    const valid = t => Date.now() - t < 864e5;
    if (valid(this._time)) return Promise.resolve(this.list);
    try {
      const c = JSON.parse(localStorage.getItem("radiodb") || "null");
      if (c && valid(c.t) && Array.isArray(c.l)) {
        this._time = c.t; this.list = c.l; return Promise.resolve(this.list);
      }
    } catch (e) {}
    this._p = Promise.resolve().then(() => fetch("https://luisterradio.fm/api/stations")).then(r => {
      if (!r.ok) throw new Error("Stations request failed");
      return r.json();
    }).then(j => {
      if (!Array.isArray(j.stations)) throw new Error("Invalid stations response");
      this.list = j.stations.filter(s => typeof s?.name === "string" && typeof s.streamUrl === "string")
        .map(s => ({ name: s.name, streamUrl: s.streamUrl }));
      this._time = Date.now();
      try { localStorage.setItem("radiodb", JSON.stringify({ t: this._time, l: this.list })); } catch (e) {}
      return this.list;
    }).catch(() => this.list).finally(() => { this._p = null; });
    return this._p;
  },
  _seg(u) { return String(u || "").split("?")[0].split("/").pop().replace(/\.(mp3|aac|m3u8?|pls)$/i, "").replace(/_SC$/i, "").toLowerCase(); },
  byName(n) { n = String(n || "").toLowerCase(); return this.list.find(s => s.name.toLowerCase() === n); },
  match(id, title) {
    const strip = u => String(u || "").replace(/^[a-z0-9-]+:\/\//i, "").split("?")[0].toLowerCase();
    const k = strip(id), seg = this._seg(id);
    return this.list.find(s => strip(s.streamUrl) === k) || (seg && this.list.find(s => this._seg(s.streamUrl) === seg)) || this.byName(title);
  },
};
window.__radioDB = window.__radioDB || RadioDB;   // shared with advanced-media-card (station banner as cover art)

// haptic tap: HA app (iOS/Android) listens for this event; Android browsers fall back to vibrate
const haptic = () => { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); try { navigator.vibrate && navigator.vibrate(10); } catch (e) {} };

// SFStore: per-user MA tab state (list filter, search filters, recent searches), the same on every player and device.
// The HA user data (frontend/get_user_data, key sonos_favorites) is the truth; localStorage and this.d are only a read cache. The cache is never written back:
// a change is queued per key (a value, or a function of the old value) and applied to a fresh server copy, so a tab with an old cache cannot bring back cleared data.
const sfObject = v => v && typeof v === "object" && !Array.isArray(v) ? v : {};
const sfChanges = (value, changes) => {
  const next = structuredClone(value);
  for (const [k, v] of changes) next[k] = typeof v === "function" ? v(next[k]) : structuredClone(v);
  return next;
};
window.__sfStore = window.__sfStore || {
  _users: new Map(),
  get(k) { return this._user?.view[k]; },
  set(k, v) {
    const user = this._user;
    if (!user) return;
    user.q.push([k, v]);
    this._view(user, sfChanges(user.view, [[k, v]]));
    this._schedule(user, 800);
  },
  _view(user, value, notify = false) {
    const changed = JSON.stringify(user.view) !== JSON.stringify(value);
    user.view = value;
    try { localStorage.setItem(user.key, JSON.stringify(value)); } catch (e) {}
    if (notify && changed && this._user === user) {
      for (const card of SonosFavorites._all || []) if (card._h?.user?.id === user.id) card._usync();
    }
  },
  _schedule(user, delay) {
    clearTimeout(user.timer);
    user.timer = setTimeout(() => this._push(user), delay);
  },
  async _push(user = this._user) {
    if (!user || this._user !== user || user.busy) return;
    const connection = user.connection;
    const active = () => this._user === user && user.connection === connection;
    user.busy = true;
    let retry = 800;
    try {
      if (!user.loaded) {
        const r = await connection.sendMessagePromise({ type: "frontend/get_user_data", key: "sonos_favorites" });
        if (!active()) return;
        user.base = sfObject(r?.value); user.loaded = true;
      }
      const batch = user.q.slice();
      if (batch.length) {
        const value = sfChanges(user.base, batch);
        const r = await connection.sendMessagePromise({ type: "sonos_cards/save_preferences", before: user.base, value });
        if (r?.saved) user.q.splice(0, batch.length);
        if (!active()) return;
        user.base = r?.saved ? value : sfObject(r?.value);
        retry = r?.saved ? 0 : 150;
      }
      this._view(user, sfChanges(user.base, user.q), true);
    } catch (e) {
      user.loaded = false;
      retry = 5000;
    } finally {
      user.busy = false;
      if (this._user === user && (user.q.length || !user.loaded)) this._schedule(user, active() ? retry : 0);
    }
  },
  sync(h) {
    const id = h?.user?.id, connection = h?.connection;
    if (!id || !connection) return;
    let user = this._users.get(id);
    if (!user) {
      const key = "sf_user:" + id;
      let view = {};
      try { view = sfObject(JSON.parse(localStorage.getItem(key))); } catch (e) {}
      user = { key, id, view, q: [] };
      this._users.set(id, user);
    }
    if (this._user === user && user.connection === connection) return;
    this._user = user; user.connection = connection; user.loaded = false;
    this._push(user);
  }
};
// Play history (per user, store key "played", newest first, max 30): albums / playlists / stations played from this card, plus the container each Music Assistant queue was started from.
// MA's own "Recently played" logs tracks and artists but hardly ever the station / playlist that played them, and keeps no radio plays: this is the real list.
const sfMerge = (h, add) => {   // the history h with the new plays added: {h, ch}; h is a copy
  h = Array.isArray(h) ? h.map(x => ({ ...x })) : []; let ch = false;
  (add || []).forEach(x => { if (!x || !x.media_content_id || !x.t) return; const o = h.find(y => y.media_content_id === x.media_content_id); if (!o) { h.push(x); ch = true; } else if (x.t > o.t + 1000) { Object.assign(o, x); ch = true; } });
  if (ch) { h.sort((a, b) => b.t - a.t); h = h.slice(0, 30); }
  return { h, ch };
};
const sfPlayed = add => {   // only the new plays go to the server, merged into its own list there
  const { h, ch } = sfMerge(window.__sfStore.get("played"), add);
  if (ch) window.__sfStore.set("played", old => sfMerge(old, add).h);
  return h;
};
window.__sfPop = window.__sfPop || (el => { for (let n = el; n; n = n.parentNode || n.host) if (n.localName === "popup-card") return n; return null; });   // the pop-up an element lives in (shared by sonos-favorites, sonos-loading, tts-pill)
// The search and its item menus share the same outside gesture. The newest visible layer owns it.
const sfTapLayers = new Set();
let sfTapListening = false, sfPress = null;
function sfTapLayer(owner, panel, dismiss) {
  const layer = { owner, panel, dismiss };
  sfTapLayers.add(layer);
  if (!sfTapListening) {
    sfTapListening = true;
    const behaviour = window.__yadash?.behaviour;
    for (const type of ["pointerdown", "pointerup", "pointercancel", "mousedown", "mouseup", "touchstart", "touchmove", "touchend", "touchcancel", "click", "contextmenu", "wheel"]) {
      if (behaviour) behaviour.listen(type, sfOutsideTap, { first: true, passive: false });
      else window.addEventListener(type, sfOutsideTap, { capture: true, passive: false });
    }
  }
  return () => sfTapLayers.delete(layer);
}
function sfOutsideTap(e) {
  if (!sfTapLayers.size && !sfPress) return;
  const path = e.composedPath();
  let layer = null;
  for (const entry of sfTapLayers) {
    if (!entry.panel.isConnected) sfTapLayers.delete(entry);
    else if (sfShown(entry.owner) && entry.panel.getClientRects().length && getComputedStyle(entry.panel).visibility === "visible") layer = entry;
  }
  // An edit dialog or another top-layer popover can sit over the room.
  if (layer && !path.includes(layer.panel) && path.some(n => n.matches?.("[popover],dialog[open],ha-more-info-dialog"))) layer = null;
  const outside = layer && !path.includes(layer.panel);
  if (e.type === "pointerdown" && e.isPrimary) sfPress = layer ? { layer, outside, cancelled: false } : null;
  if ((e.type === "pointercancel" || e.type === "touchcancel") && sfPress) sfPress.cancelled = true;
  if (e.type === "click") {
    const press = sfPress;
    sfPress = null;
    const pointerClick = e.detail > 0;
    // Keep an opening press (e.g. a held tile) from clicking the new layer. A fresh pointerdown always starts over.
    if (!outside && !(pointerClick && (press?.outside || (layer && press?.layer !== layer)))) return;
    e.stopImmediatePropagation(); e.__ydStop = true; e.preventDefault();
    if (outside && press?.layer === layer && press.outside && !press.cancelled && pointerClick) layer.dismiss();
    return;
  }
  if (!outside && (e.type === "wheel" || !sfPress?.outside)) return;
  e.stopImmediatePropagation(); e.__ydStop = true;
  // Leave tap synthesis intact. The browser's final click is caught above before dismissing.
  if (["mousedown", "touchmove", "contextmenu", "wheel"].includes(e.type)) e.preventDefault();
}
window.__sfca = window.__sfca || (it => {   // cover for an item without one: the iTunes lookups already cached in localStorage, so a re-render shows it at once instead of placeholder -> cover flashes
  if (it.thumbnail || (it.kind !== "album" && it.kind !== "track")) return it.thumbnail;
  const C = SonosFavorites._art || (SonosFavorites._art = JSON.parse(localStorage.getItem("sf_art3") || "{}")), n = x => String(x || "").toLowerCase().replace(/æ/g, "ae").replace(/\(.*?\)|\[.*?\]|[^a-z0-9]/g, ""), a = n(String(it.sub || "").split(" · ")[0]), w = n(it.title);
  if (it.kind === "track") return C["T|" + w + "|" + a] || undefined;
  const m = C["A|" + a], key = m && (Object.keys(m).find(x => x === w) || Object.keys(m).find(x => w.length > 3 && (x.startsWith(w) || w.startsWith(x))));
  return (key && m[key]) || C["B|" + a + "|" + w] || undefined;
});
window.__sfbg = window.__sfbg || (title => { let x = 0; for (const c of String(title || "")) x = (x * 31 + c.charCodeAt(0)) % 360; return `background:linear-gradient(135deg,hsl(${x} var(--sonos-ph-sat,42%) 34% / var(--sonos-ph-alpha,1)),hsl(${(x + 40) % 360} var(--sonos-ph-sat,48%) 17% / var(--sonos-ph-alpha,1))),var(--sonos-ph-base,transparent);box-shadow:var(--sonos-ph-rim,none)`; });   // placeholder colour from the title; also sits behind <img> so a loading / failing cover shows it too. A theme can tone it down: sonos-ph-sat / -alpha / -base / -rim (glass: milky fill with a hint of the colour)
window.__sfph = window.__sfph || ((kind, title, icon) => {   // placeholder art: colour from the title; artists get initials on a round tile, everything else an icon
  const bg = window.__sfbg(title);
  if (kind === "artist") { const w = String(title || "").replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean), t = ((w[0] || "?")[0] + (w.length > 1 ? w[w.length - 1][0] : "")).toUpperCase(); return `<div class="ph pa" style="${bg}">${t}</div>`; }
  return `<div class="ph" style="${bg}"><ha-icon icon="${icon || "mdi:music-note"}"></ha-icon></div>`;
});
window.__sfie = window.__sfie || (i => {   // cover failed to load: show the placeholder at once; a transient failure (proxy busy, signed URL not ready) gets one silent retry in the background, which swaps the cover back in if it loads
  const B = window.__sfbad || (window.__sfbad = new Set()), u = i.getAttribute("src"), t = i.closest(".t"), k = t && t.classList.contains("a") ? "artist" : "", n = t && t.querySelector("span"), title = n && n.textContent, q = document.createElement("div");
  q.innerHTML = window.__sfph(k, title); const ph = q.firstChild; i.replaceWith(ph);
  if (B.has(u)) return; B.add(u);
  setTimeout(() => { const im = new Image(); im.onload = () => { B.delete(u); if (ph.isConnected) { const e = document.createElement("img"); e.src = u; e.alt = ""; e.decoding = "async"; e.setAttribute("onerror", "__sfie(this)"); e.style.cssText = window.__sfbg(title); ph.replaceWith(e); } }; im.src = u; }, 1500);
});

// source tag of a tile (show_source_tags): "Sonos" for a Sonos favourite, "MA: <service>" for a Music Assistant item (the service name from MA's provider manifests,
// local files = "Local"; another account of the same service = the service name only)
const SF_NAMES = {};   // provider domain -> display name (MA providers/manifests)
try { Object.assign(SF_NAMES, JSON.parse(localStorage.getItem("sf_src_names") || "{}")); } catch (e) {}
const sfDom = (it, domains) => {
  const id = String(it.media_content_id || ""), pre = (/^([a-z_]+)(?:--[^:]*)?:\/\//i.exec(id) || [])[1] || "";
  return [...(it.doms || []), ...(domains.get(id) || []), ...(it.maps || []).map(m => m.d), pre !== "library" ? pre : ""].find(Boolean) || "";
};
const sfName = d => /^filesystem/.test(d) ? "Local" : String(SF_NAMES[d] || d.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())).replace(/\s+((Media Server )?Library|Radio)$/i, "") || d;   // short: "Plex Media Server Library" -> Plex, "Tune-In Radio" -> Tune-In
const sfLabel = (it, domains) => {
  if (!it || it.kind === "playall") return "";
  if (it.sonos_fav && it.ma_too) return "S + MA";   // saved in both: the Sonos one is shown and plays
  if (it.sonos_fav || !it.ma) return "Sonos";   // a Sonos favourite: HA does not tell the service behind it
  const d = sfDom(it, domains); return d ? "MA: " + sfName(d) : "MA";
};
const sfOpen = (it, domains) => it && it.ma && !it.sonos_fav && /^library:\/\//.test(it.media_content_id || "") && !(it.doms || []).length && !(it.maps || []).length && !domains.has(it.media_content_id);
const sfQ = x => String(x == null ? "" : x).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));   // the one escape helper for text and attribute values
window.__sfu = window.__sfu || (u => { u = String(u || ""); return /^(https?:\/\/|\/(?!\/))/i.test(u) ? u : ""; });   // a cover URL: http(s) or a path on this server, nothing else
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
const sfTag = (it, c, domains) => {   // the chip carries its MA domain (data-d) or, for a library item not looked up yet, its uri (data-u): the text is redone once the names / services are known
  const t = c && c.show_source_tags !== false && (it.service || !((it.vers || []).length > 1)) && sfLabel(it, domains); if (!t) return "";
  const ma = t.startsWith("MA"), d = ma ? sfDom(it, domains) : "";
  return `<i class="sb"${ma ? ` data-d="${sfQ(d)}"` : ""}${sfOpen(it, domains) ? ` data-u="${sfQ(it.media_content_id)}"` : ""}>${sfQ(t)}</i>`;
};   // a tile merged from several versions keeps its versions chip instead
const sfScore = t => { const m = t.maps || []; if (!m.length) return (t.doms || []).some(d => /^filesystem/.test(d)) ? 1 : 2; return Math.max(...m.map(x => /^filesystem/.test(x.d) ? 1 : x.d === "apple_music" ? (/^\d+$/.test(x.i) ? 3 : /^l\./.test(x.i) ? 0 : 2) : 2)); };
class SonosFavorites extends HTMLElement {
  setConfig(c) {
    if (!c?.entity) throw new Error("entity required");
    this.toggleAttribute("noborder", !!c.hide_border);
    const key = JSON.stringify(c);
    if (key === this._configKey) return;
    this._configKey = key; this._input = { ...c }; this._c = this._input;
    if (this._h) this._resetSource();
  }
  _resetSource() {
    this._c = this._input; this._auto(this._h);
    this._source = { config: this._c, hass: this._h, cache: { domains: new Map() } };
    this._items = this._groups = this._sig = null;
    this._err = ""; this._cached = false; this._f = this._fget() || "";
    this._sn = (this._sn || 0) + 1; this._dn = (this._dn || 0) + 1;
    this._q = ""; this._s = this._sl = this._pd = this._restored = false;
    this._nav = []; this._sr = this._pl = this._pm = this._pi = null; this._se = ""; this._sv = undefined;
    if (!this._root) this._root = this.attachShadow({ mode: "open" });
    this._restore();
    if (!this._cached) this._render();
    this._load();
  }
  static getConfigElement() { return document.createElement("sonos-favorites-editor"); }
  static getStubConfig(h) { return { entity: Object.keys((h && h.states) || {}).find(e => e.startsWith("media_player.")) || "" }; }
  _usync() { const f = this._fget(); if (f && f !== this._f && (!this._groups || this._groups.includes(f) || f === "all")) { this._f = f; if (this._root) this._render(); } if (this._sv !== undefined) { this._sv = undefined; } }
  _topUp() {   // the built-in yadash.sonos_top_up service (it does nothing unless "Keep the music going" is on in YADASH): adds songs similar to `seed` to the Sonos queue; returns {added}
    const sv = this._h && this._h.services; return !sv || !!(sv.yadash && sv.yadash.sonos_top_up);
  }
  _fget() { return window.__sfStore.get("list") || null; }   // remembered list (Recent / Top picks / ...), per user: same on every player
  getCardSize() { return 4; }
  // fit: the page itself does not scroll; the grid takes exactly what is left of the pop-up (viewport - grid top - pop-up bottom gap) and scrolls inside
  connectedCallback() { (SonosFavorites._all = SonosFavorites._all || new Set()).add(this);
    const search = this._root?.querySelector(".sfs"); if (search) this._stopSearchTap = sfTapLayer(this, search, () => this._closeSearch());
    this._fit = () => { if (!this.getClientRects().length) return; const g = this._root && this._root.querySelector(".g"); if (!g) return; const top = g.getBoundingClientRect().top; let lim = innerHeight, gap = 24;
    const cs = getComputedStyle(this), room = parseFloat(cs.getPropertyValue("--popup-card-room"));
    if (isFinite(room)) {   // in a popup-card: the list grows by the room the pop-up still has (it grows with the list up to its max height; short lists = a lower pop-up)
      if (!this.getClientRects().length) return;   // pop-up closed
      const bleed = parseFloat(cs.getPropertyValue("--popup-card-bleed")) || 0, below = Math.max(0, this.getBoundingClientRect().bottom - g.getBoundingClientRect().bottom);   // card content under the list
      const pad = parseFloat(g.style.paddingBottom) || 0, max = room + g.offsetHeight - (this._bleed ? bleed + below : 0);   // tallest the list may be with the card ending normally
      this._bleed = this._s || g.scrollHeight - pad > max + 1;   // it has to scroll (or full search): it runs on through the pop-up's bottom padding + home-indicator room, its last row still scrolling clear
      const mh = Math.max(120, Math.round(this._bleed ? max + below + bleed : max)) + "px";
      g.style.boxSizing = "border-box"; g.style.paddingBottom = this._bleed ? Math.round(bleed + 8) + "px" : ""; g.style.maxHeight = mh; g.style.minHeight = this._s ? mh : "";   // full search keeps the whole pop-up (no jumps while typing)
      this.style.marginBottom = this._bleed ? -Math.round(below + bleed) + "px" : ""; return;   // short list: ends like any card (no empty band under it); long: the pop-up itself never scrolls
    }
    if (top <= 0 || top > lim - 100) return; g.style.maxHeight = Math.max(120, lim - top - gap) + "px"; }; this._fitE = () => { cancelAnimationFrame(this._fitR); this._fitR = requestAnimationFrame(() => this._fit()); };   // no polling: the card resizing (opened, re-rendered, grid fitted), the window resizing and the pop-up's own event re-fit it
    this._fitO = typeof ResizeObserver === "function" ? new ResizeObserver(this._fitE) : null; if (this._fitO) this._fitO.observe(this); window.addEventListener("popup-card-room", this._fitE); window.addEventListener("resize", this._fitE); this._fitE(); }
  disconnectedCallback() { this._stopSearchTap?.(); this._closeItemMenu?.(); cancelAnimationFrame(this._fitR); if (this._fitO) this._fitO.disconnect(); window.removeEventListener("popup-card-room", this._fitE); window.removeEventListener("resize", this._fitE); if (SonosFavorites._all) SonosFavorites._all.delete(this); }
  set hass(h) {
    window.yadashArt.init(h);   // the album art cache key, once per page
    const previous = this._h;
    this._h = h; window.__sfStore.sync(h);
    if (!this._c) return;
    if (!this._source || previous?.connection !== h.connection || previous?.user?.id !== h.user?.id) this._resetSource();
    if (this._pl) this._mark();
    // select_entity (optional): the select helper of the carousel this card belongs to; switching it to another player while the search is open closes the search
    const se = this._c && this._c.select_entity, m = se && h.states[se] ? h.states[se].state : null, pm = this._pm; this._pm = m;
    if (pm && m && m !== pm && this._s) { this._s = false; this._nav = []; this._keep(); this._render(); }
  }
  // stale-while-revalidate: show the last loaded grid at once (localStorage), then refresh it from HA / Music Assistant in the background
  _ck() {
    const c = this._c;
    return "sonosFav3:" + JSON.stringify([this._h?.user?.id, c.entity, c.mass, c.mass_entity,
      c.mass_entry, c.sonos_entity, c.sonos_favorites, c.streams]);
  }
  _sigOf(items, groups) { return JSON.stringify([groups || [], (items || []).map(i => [i.group, i.title, i.media_content_id, i.thumbnail || "", i.sub || "", i.sonos_fav ? 1 : 0, i.ma_too ? 1 : 0])]); }
  // stale-while-revalidate: fresh data only touches the DOM when what this card shows changed (same list = no re-render; another chip changed = no re-render)
  _apply(items, groups) {
    const sig = this._sigOf(items, groups), old = this._sig; this._sig = sig;
    const prevItems = this._items, prevGroups = this._groups;
    this._items = items; this._groups = groups; if (this._f !== "all" && !(groups || []).includes(this._f)) this._f = (groups || [])[0] || "all";
    const shownSig = (it, g) => this._sigOf((it || []).filter(i => i.group === this._f), g);
    if (old === sig || (prevItems && JSON.stringify(prevGroups) === JSON.stringify(groups) && shownSig(prevItems, groups) === shownSig(items, groups))) { this._quiet = (this._quiet || 0) + 1; return false; }
    this._render(); return true;
  }
  _restore() {
    try { localStorage.removeItem("sonosFav:ma"); } catch (e) { /* old shared cache, replaced by the per user + card one */ }
    try {
      const c = JSON.parse(localStorage.getItem(this._ck()) || "null");
      if (c && Array.isArray(c.items) && c.items.length) { this._items = c.items; this._groups = c.groups; this._sig = this._sigOf(c.items, c.groups); this._f = this._fget() || c.f || "all"; this._cached = true; this._render(); }
    } catch (e) {}
  }
  _save() {
    if (!this._items || !this._items.length) return;
    try { localStorage.setItem(this._ck(), JSON.stringify({ items: this._items, groups: this._groups, f: this._f })); } catch (e) {}
  }
  async _browse(id, type, scope = this._source) {
    const hasType = type !== undefined;
    const m = { type: "media_player/browse_media", entity_id: scope.config.entity };
    if (hasType) { m.media_content_id = id || ""; m.media_content_type = type; }
    return scope.hass.connection.sendMessagePromise(m);
  }
  // no Music Assistant option set: use the MA player when there is one (the player itself, or media_player.ma_<name>); mass: false turns MA off. Sonos only / any other player: no MA, no search.
  _auto(h) {
    const c = this._c; if (c.mass !== undefined || c.mass_entity || !c.entity) return;
    const isMA = e => { const st = h.states[e], a = (st && st.attributes) || {}, r = h.entities && h.entities[e]; return !!st && ((r && r.platform === "music_assistant") || "active_queue" in a || !!a.mass_player_type); };
    const tw = "media_player.ma_" + c.entity.split(".")[1];
    if (isMA(c.entity)) this._c = { ...c, mass: true }; else if (isMA(tw)) this._c = { ...c, mass_entity: tw };
  }
  _entry(scope = this._source) {
    const { config, hass } = scope;
    if (config.mass_entry) return Promise.resolve(config.mass_entry);
    const entity = this._me(config);
    if (!entity) return Promise.resolve(null);
    const entry = hass.entities?.[entity]?.config_entry_id;
    if (entry) return Promise.resolve(entry);
    return scope.entry ||= hass.connection.sendMessagePromise({ type: "config/entity_registry/get", entity_id: entity })
      .then(r => r?.config_entry_id || null, () => { scope.entry = null; return null; });
  }
  _me(c = this._c) { return c.mass ? c.entity : c.mass_entity; }
  _mb(id, type, scope = this._source) {
    const m = { type: "media_player/browse_media", entity_id: this._me(scope.config) };
    if (type !== undefined) { m.media_content_id = id || ""; m.media_content_type = type; }
    return scope.hass.connection.sendMessagePromise(m);
  }
  async _ma(command, args, scope = this._source) {
    const entry = await this._entry(scope);
    if (scope !== this._source) throw new Error("The card's player changed.");
    return window.maApi(scope.hass, command, args, entry);
  }
  async _foreign(scope = this._source) {   // other people's accounts of a service with several accounts (e.g. a second "Apple Music" account of another person in the house): the instance whose name contains the logged-in user's first name is theirs, the others are foreign. No match = nothing is foreign.
    const who = String((scope.hass.user?.name) || "").toLowerCase().split(/\s+/)[0];
    if (!scope.cache.foreign || scope.cache.foreign.who !== who) { const ids = new Set(); try { const by = {}; ((await this._ma("providers", undefined, scope)) || []).filter(p => p.type === "music" && p.domain === "apple_music").forEach(p => (by[p.domain] = by[p.domain] || []).push(p)); Object.values(by).forEach(l => { if (l.length > 1 && who && l.some(x => (x.name || "").toLowerCase().includes(who))) l.filter(x => !(x.name || "").toLowerCase().includes(who)).forEach(x => ids.add(x.instance_id)); }); scope.cache.foreign = { who, ids }; } catch (e) { return new Set(); } }
    return scope.cache.foreign.ids;
  }
  async _foreignLib(scope = this._source) {   // not in any of MY libraries (a catalog playlist the other person added counts as theirs): library playlists that exist only in another person's streaming account (personal playlists of several people all sit in MA's merged library)
    const fo = await this._foreign(scope), key = [...fo].join();
    if (!fo.size) return new Set();
    if (!scope.cache.foreignLib || scope.cache.foreignLib.key !== key || Date.now() - scope.cache.foreignLib.t > 600000) {
      let set = new Set(); try { ((await this._ma("music/playlists/library_items", { limit: 500 }, scope)) || []).forEach(i => { const m = i.provider_mappings || []; if (m.length && !m.some(x => !fo.has(x.provider_instance) && (x.in_library || x.provider_domain !== "apple_music"))) set.add(i.uri); }); } catch (e) { if (scope.cache.foreignLib) return scope.cache.foreignLib.set; }
      scope.cache.foreignLib = { key, t: Date.now(), set };
    }
    return scope.cache.foreignLib.set;
  }
  async _top(scope = this._source) {   // provider recommendations (Apple Music "Stations for You", the user's own station ...) + Apple stations; the service's own "Recently Played" (stations / playlists played on any device, newest first) comes back apart as .recent for the Recent tab
    const out = [], seen = new Set(); out.recent = [];
    const art = i => [i.image, ...((i.metadata && i.metadata.images) || []), i.album && i.album.image].map(m => m && m.path).find(p => /^https:/.test(p || ""));
    const take = (l, to) => (Array.isArray(l) ? l : []).forEach(i => {
      if (!i.uri || seen.has(i.uri) || !["playlist", "album", "radio"].includes(i.media_type)) return;
      seen.add(i.uri); (to || out).push({ title: i.name, media_content_id: i.uri, media_content_type: i.media_type, thumbnail: art(i), can_play: true });
    });
    try {
      const fo = await this._foreign(scope), recs = ((await this._ma("music/recommendations", undefined, scope)) || []).filter(f => !fo.has(f.provider));
      const provs = [...new Set(recs.map(f => f.provider).filter(p => p && !/^(library|recommendations|musicbrainz)/.test(p)))];
      for (const f of recs) {
        if (!provs.includes(f.provider)) continue;
        try { take(await this._ma("music/browse", { path: f.provider + "://recommendations/" + f.item_id }, scope), f.item_id === "recently_played" ? out.recent : null); } catch (e) { /* skip */ }
      }
      for (const p of provs) if (/^apple_music/.test(p)) try { take(await this._ma("music/browse", { path: p + "://stations" }, scope)); } catch (e) { /* skip */ }
    } catch (e) { /* no MA API */ }
    return out;
  }
  async _massItems(pre, scope = this._source, failures = []) {   // Music Assistant: Recent, Favorites, Playlists, Radio, Top picks -> {items, groups}; pre prefixes the group names
    pre = pre || "";
    let root; try { root = await this._mb(undefined, undefined, scope); } catch (e) { failures.push("browse " + (e.message || e.code || e)); root = {}; }
    const kids = (root.children || []).filter(c => c.media_content_type === "music_assistant");
    if (!kids.length) failures.push("Music Assistant library not offered by " + this._me(scope.config));
    const by = {};   // library uri -> browse item (has the thumbnail HA can proxy)
    const lists = {};
    for (const id of ["playlists", "radio", "albums"]) {
      const grp = kids.find(c => c.media_content_id === id); if (!grp) continue;
      try { const g = await this._mb(grp.media_content_id, grp.media_content_type, scope); lists[id] = (g.children || []).filter(i => i.can_play); lists[id].forEach(i => by[i.media_content_id] = i); } catch (e) { failures.push(id + ": " + (e.message || e.code || e)); }
    }
    const lib = async o => {
      const ce = await this._entry(scope); if (!ce) { failures.push("no config entry (needs mass_entry or admin)"); return []; }
      try {
        if (scope !== this._source) return [];
        const r = await scope.hass.connection.sendMessagePromise({ type: "call_service", domain: "music_assistant", service: "get_library", service_data: { config_entry_id: ce, ...o }, return_response: true });
        return ((r.response || r).items || []).map(i => by[i.uri]).filter(Boolean);
      } catch (e) { failures.push("library: " + (e.message || e.code || e)); return []; }
    };
    const queues = (async () => {   // MA queues: the container each one was started from (sources), or the station playing, with its time; the tracks of a playlist / station queue are no album plays
      const played = [], skip = new Set();
      try {
        const art = i => [i.image, ...((i.metadata && i.metadata.images) || [])].map(m => m && m.path).find(p => /^https:/.test(p || ""));
        const own = (((scope.hass.states[this._me(scope.config)]) || {}).attributes || {}).active_queue;   // only this player's queue: the other rooms' plays are not this card's
        await Promise.all(((await this._ma("player_queues/all", undefined, scope)) || []).filter(q => !own || q.queue_id === own).map(async q => {
          const t = q.state === "playing" ? Date.now() : Math.round((q.elapsed_time_last_updated || 0) * 1000), cur = q.current_item && q.current_item.media_item;   // what plays now is the newest
          const s = (q.sources || []).find(x => ["album", "playlist", "radio"].includes(x.media_type)) || (cur && cur.media_type === "radio" ? cur : null);
          if (!s || !s.uri || !t) return;
          played.push({ title: s.name, media_content_id: s.uri, media_content_type: s.media_type, thumbnail: art(s), kind: /playlist\/ra\./.test(s.uri) ? "station" : s.media_type, sub: (s.artists || []).map(a => a.name).join(", "), t });
          if (s.media_type !== "album" && q.items) try { ((await this._ma("player_queues/items", { queue_id: q.queue_id, limit: 200 }, scope)) || []).forEach(x => { const m = x.media_item; if (m && m.uri) skip.add(m.uri); if (m && m.name) skip.add("n:" + m.name.toLowerCase()); }); } catch (e) { /* skip */ }
        }));
      } catch (e) { /* no MA API */ }
      return { played, skip };
    })();
    const recent = async () => {   // MA's own "Recently played" (same list as the MA app)
      try {
        const c = (await this._ma("music/recently_played_items", { limit: 40 }, scope)) || [], { skip } = await queues;
        // Art: item image, else album / first artist image; only usable if it is an https URL (filesystem paths can't be loaded by the browser)
        const art = i => [i.image, i.album && i.album.image, ...((i.artists || []).map(a => a.image))].map(m => m && m.path).find(p => /^https:/.test(p || ""));
        // albums, playlists and radio stations only: a played track shows as its album, unless it belongs to a playlist / station / album played just before (that container is listed instead; the log order tells, as MA keeps no context); artists and albumless tracks are left out; duplicates dropped
        const C = scope.cache.recent || (scope.cache.recent = { tr: new Map(), pl: new Map() }), once = (m, k, f) => { const e = m.get(k); if (e && Date.now() - e.t < 6e5) return e.v; const v = f(); m.set(k, { v, t: Date.now() }); v.then(r => { if (r == null) m.delete(k); }, () => m.delete(k)); return v; };   // cached 10 minutes, a failed lookup is dropped
        const full = i => once(C.tr, i.uri, () => this._ma("music/item_by_uri", { uri: i.uri }, scope).catch(() => null));   // list items carry no album: look the track up (cached)
        const keys = t => (t.external_ids || []).filter(e => e[0] === "isrc").map(e => e[1]).concat([(t.name || "").toLowerCase() && "n:" + t.name.toLowerCase()]);
        const plk = i => once(C.pl, i.uri, () => this._ma("music/playlists/playlist_tracks", { item_id: i.item_id, provider_instance_id_or_domain: i.provider }, scope).then(l => new Set((l || []).flatMap(t => (t.external_ids || []).some(e => e[0] === "isrc") ? keys(t).slice(0, -1) : keys(t)))).catch(() => new Set()));
        const [sets, tracks] = await Promise.all([Promise.all(c.filter(i => i.media_type === "playlist").map(plk)), Promise.all(c.map(i => i.media_type === "track" ? full(i) : null))]);
        const inPl = t => sets.some(st => { const k = keys(t), isrc = k.filter(x => !x.startsWith("n:")); return isrc.length ? isrc.some(x => st.has(x)) : st.has(k[k.length - 1]); });
        const seen = new Set(), out = [], runN = [], runI = [];   // runN: tracks in the unbroken run of tracks / artists around each log entry; only 2+ tracks of one album in a run (an album started by hand) show as the album: a lone song is no album play, and tracks of a playlist / station queue are skipped
        for (let x = 0; x < c.length;) { let y = x, k = 0; while (y < c.length && (c[y].media_type === "track" || c[y].media_type === "artist")) { if (c[y].media_type === "track") k++; y++; } if (y === x) y++; for (let z = x; z < y; z++) { runN[z] = k; runI[z] = x; } x = y; }
        c.forEach((i, n) => {
          let it = i;
          if (i.media_type === "track") { const t = tracks[n]; const cont = c.slice(n + 1).find(x => x.media_type !== "track" && x.media_type !== "artist");   // MA logs the container (playlist / station / album) when it starts and its tracks after it, so the newer run of tracks (and artists, which MA logs per played track) right before a container belongs to it
          if (!t || !t.album || !t.album.uri || skip.has(i.uri) || skip.has("n:" + String(i.name || "").toLowerCase()) || (c.filter((x, m) => runI[m] === runI[n] && tracks[m] && tracks[m].album && tracks[m].album.uri === t.album.uri).length < 2) || inPl(t) || (cont && ["playlist", "album", "radio"].includes(cont.media_type))) return; it = { ...t.album, image: t.album.image || i.image }; }
          if (!["album", "playlist", "radio"].includes(it.media_type) || !it.uri || it.available === false || seen.has(it.uri)) return;
          seen.add(it.uri); const b = by[it.uri];
          out.push(b ? { ...b } : { title: it.name, media_content_id: it.uri, media_content_type: it.media_type, thumbnail: art(it), can_play: true, kind: it.media_type, sub: (it.artists || []).map(x => x.name).join(", ") });
        });
        await Promise.all(out.filter(o => !o.thumbnail && o.kind === "album").map(async o => {   // local-library albums: the list item has neither artist nor https art; the full item has both
          const f = await full({ uri: o.media_content_id }); if (!f) return;
          o.sub = (f.artists || []).map(x => x.name).join(", ") || o.sub; o.thumbnail = art(f) || ((f.metadata && f.metadata.images) || []).map(m => m.path).find(q => /^https:/.test(q || ""));
        }));
        return out;
      } catch (e) { return []; }
    };
    const [rp, fp, fr, top, qi] = await Promise.all([
      recent(), lib({ media_type: "playlist", favorite: true, limit: 40 }), lib({ media_type: "radio", favorite: true, limit: 20 }), this._top(scope), queues]);
    const out = [];
    const fo = await this._foreign(scope), fl = await this._foreignLib(scope), mine = it => !fl.has(it.media_content_id) && ![...fo].some(id => String(it.media_content_id || "").startsWith(id + "://"));   // another person's Apple Music items (their station, recently played) stay off this user's lists
    const add = (arr, group) => arr.filter(mine).forEach(it => out.push({ ...it, group: pre + group, ma: true }));
    // Recent = one list sorted by time: what plays now, this card's history and MA's log. MA's log (newest first) has no times: a log item keeps its time from the history; a new one, or one played again elsewhere (older than a log item below it), gets the time of the log item below it plus a second, so the log order holds and an old play is not moved up.
    // Items with no known item below them get the time of the item above them minus a second; with nothing known at all, 16 minutes ago in log order.
    const now = Date.now(), known = {}, ts = [], ph = window.__sfStore.get("played"); (Array.isArray(ph) ? ph : []).forEach(h => { if (h && h.media_content_id) known[h.media_content_id] = h.t; });
    for (let n = rp.length - 1, last = 0; n >= 0; n--) { const kt = known[rp[n].media_content_id]; ts[n] = kt && kt > last ? kt : last ? Math.min(last + 1000, now - 1000) : 0; if (ts[n]) last = ts[n]; }
    ts.forEach((t, n) => { if (!t) ts[n] = n && ts[n - 1] ? ts[n - 1] - 1000 : now - 1e6 - n * 1000; });
    const seed = rp.map(({ can_play, ...x }, n) => ({ ...x, t: ts[n] }));
    if (scope !== this._source) return { items: [], groups: [] };
    const hist = sfPlayed([...qi.played, ...seed]).map(({ t, ...h }) => by[h.media_content_id] ? { ...by[h.media_content_id] } : { ...h, can_play: true });
    const rs = new Set(), rec = [], push = i => { if (!i) return; const k = String(i.title || "").toLowerCase() + "|" + String(i.sub || "").toLowerCase(), k2 = i.kind === "album" && i.title ? k : null; if (rs.has(i.media_content_id) || (k2 && rs.has(k2))) return; rs.add(i.media_content_id); if (k2) rs.add(k2); rec.push(i); };   // the same album under two addresses (library:// and apple_music://) is listed once
    hist.forEach(push); (top.recent || []).filter(i => !/playlist\/ra\./.test(i.media_content_id || "")).forEach(push); rp.forEach(push);   // Apple's own history covers every device: last, and without the stations Apple started itself
    add(rec.slice(0, 30), "Recent"); add(top, "Top picks"); add([...fr, ...fp], "Favorites");
    add(lists.playlists || [], "Playlists"); add(lists.radio || [], "Radio");
    return { items: out, groups: ["Recent", "Top picks", "Favorites", "Playlists", "Radio"].map(g => pre + g).filter(g => out.some(i => i.group === g)) };
  }
  async _sonosFavs(S, scope = this._source) {   // the Sonos favourites of the card's Sonos (house-wide: no per-user filter): {Playlists: [...], Radio: [...]}, each item plays on S
    const br = (id, type) => scope.hass.connection.sendMessagePromise({ type: "media_player/browse_media", entity_id: S, ...(type !== undefined ? { media_content_id: id || "", media_content_type: type } : {}) });
    const root = await br(), fav = (root.children || []).find(c => c.media_content_type === "favorites" || c.title === "Favorites"); if (!fav) return {};
    const top = await br(fav.media_content_id, fav.media_content_type), out = {};
    for (const grp of top.children || []) try {
      const g = await br(grp.media_content_id, grp.media_content_type), radio = /radio|broadcast/i.test(grp.title + " " + grp.media_content_id);
      for (const it of g.children || []) if (it.can_play) {
        const r = radio || !!(scope.config.streams || {})[this._name(it)] || /\.(m3u8?|pls)$/i.test(it.title);   // streams (Station.m3u) belong under Radio
        (out[r ? "Radio" : "Playlists"] = out[r ? "Radio" : "Playlists"] || []).push({ ...it, title: it.title, son: S, sonos_fav: true, ...(r ? {} : { sonos_list: true }) });
      }
    } catch (e) { /* skip a folder that fails */ }
    return out;
  }
  // Sonos favourites merged into the MA chips (Playlists / Radio); the Sonos one wins over the same MA item (it plays natively): same name (trimmed, any case)
  // and, when both carry Apple artwork, the same Apple image
  _mergeSonos(m, sf) {
    // ma_it on a Sonos favourite: the same MA item; its tile opens the MA list, its play button plays the Sonos favourite
    const nz = x => String(x || "").replace(/\.(m3u8?|pls|mp3|aac)$/i, "").trim().toLowerCase(), art = u => /mzstatic\.com/.test(u || "") ? String(u).replace(/\/[^/]*$/, "") : "";
    const same = (a, b) => nz(a.title) === nz(b.title) && (!art(a.thumbnail) || !art(b.thumbnail) || art(a.thumbnail) === art(b.thumbnail));
    const sonos = Object.entries(sf).flatMap(([g, l]) => l.map(i => ({ ...i, group: g })));
    if (!sonos.length) return m;
    const items = m.items.filter(i => { if (!["Playlists", "Radio", "Favorites"].includes(i.group)) return true; const d = sonos.filter(x => same(x, i)); d.forEach(x => { x.ma_too = true; if (!x.ma_it) x.ma_it = i; }); return !d.length; });
    const groups = [...m.groups]; ["Favorites", "Playlists", "Radio"].forEach(g => { if ((g === "Favorites" || (sf[g] && sf[g].length)) && !groups.includes(g)) groups.splice(g === "Favorites" ? Math.min(groups.length, 2) : groups.length, 0, g); });
    const first = g => items.findIndex(i => i.group === g);
    const fav = ["Playlists", "Radio"].flatMap(g => sonos.filter(i => i.group === g)).map(i => ({ ...i, group: "Favorites" }));   // all Sonos favourites also in Favorites, and each in its own chip
    for (const [g, add] of [["Favorites", fav], ["Playlists", sonos.filter(i => i.group === "Playlists")], ["Radio", sonos.filter(i => i.group === "Radio")]]) { if (!add.length) continue; const at = first(g); items.splice(at < 0 ? items.length : at, 0, ...add); }   // Sonos ones first in their chip
    return { items, groups };
  }
  async _loadMass(scope, current) {
    const S = scope.config.sonos_favorites === false ? null : this._sonos();
    const failures = [];
    let m = { items: [], groups: [] };
    const load = async () => {
      failures.length = 0;
      try {
        const result = await this._massItems("", scope, failures);
        if (result.groups.length >= m.groups.length) m = result;
      } catch (e) { failures.push(String(e.message || e)); }
    };
    const [, sf] = await Promise.all([load(), S ? this._sonosFavs(S, scope).catch(() => ({})) : {}]);
    for (let t = 0; t < 2 && current() && failures.length; t++) {
      await new Promise(r => setTimeout(r, 2500 * (t + 1)));
      if (current()) await load();
    }
    if (!current()) return;
    m = this._mergeSonos(m, sf);
    if (m.items.length || !this._cached) this._apply(m.items, m.groups);
    this._cached = false;
    this._err = m.items.length || !failures.length ? "" : "Some lists did not load (" + failures[0] + ")";
    if (this._err) this._render();
    this._save();
  }
  async _load() {
    const scope = this._source, load = this._loading = {};
    const current = () => scope === this._source && this._loading === load;
    if (scope.config.mass) return this._loadMass(scope, current);
    try {
      const root = await this._browse(undefined, undefined, scope);
      if (!current()) return;
      const fav = (root.children || []).find(c => c.title === "Favorites" || c.media_content_type === "favorites");
      const pls = (root.children || []).find(c => /^(sonos[_ ])?playlists?$/i.test(c.media_content_type || "") || /^(sonos )?playlists$/i.test(c.title || ""));   // Sonos-only: the saved Sonos playlists (browse root "Playlists")
      if (!fav && !pls) throw new Error("no Favorites");
      const top = fav ? await this._browse(fav.media_content_id, fav.media_content_type, scope) : { children: [] };
      if (!current()) return;
      const out = [];
      if (pls) try {
        for (const it of (await this._browse(pls.media_content_id, pls.media_content_type, scope)).children || []) if (it.can_play) out.push({ ...it, group: pls.title });
      } catch (e) { /* no playlists */ }
      for (const grp of top.children || []) {
        if (!current()) return;
        try {
          const g = await this._browse(grp.media_content_id, grp.media_content_type, scope);
          for (const it of g.children || []) if (it.can_play) out.push({ ...it, group: grp.title });
        } catch (e) { /* skip a folder that fails */ }
      }
      // stream favorites (.m3u/.pls, or listed in config.streams) belong under the Radio tab, not Playlists
      if (!current()) return;
      await RadioDB.load();
      if (!current()) return;
      const radio = (top.children || []).map(c => c.title).find(t => /radio/i.test(t));
      if (radio) for (const it of out) if ((this._c.streams || {})[this._name(it)] || (/\.(m3u8?|pls)$/i.test(it.title) && RadioDB.byName(this._name(it)))) it.group = radio;
      const prev = this._cached ? { i: (this._items || []).filter(x => x.ma), g: (this._groups || []).filter(g => /^MA /.test(g)) } : { i: [], g: [] };   // keep the cached MA tiles until MA has reloaded
      const gt = (top.children || []).map(c => c.title); if (pls && out.some(i => i.group === pls.title) && !gt.includes(pls.title)) gt.push(pls.title);
      this._apply([...out, ...prev.i], [...gt, ...prev.g]);
    } catch (e) { if (!current()) return; if (!this._cached) this._items = []; this._err = String(e.message || e); this._render(); }
    if (!this._c.mass_entity) { this._cached = false; this._save(); }
    if (this._c.mass_entity) try {   // add the Music Assistant sets (config mass_entity: MA player of this speaker) after the Sonos ones
      const m = await this._massItems("MA ", scope);
      if (!current()) return;
      const sg = (this._groups || []).filter(g => !/^MA /.test(g));
      const same = { "MA Playlists": sg.find(g => /playlist/i.test(g)), "MA Radio": sg.find(g => /radio/i.test(g)), "MA Favorites": sg.find(g => /favou?rite/i.test(g)) };   // fold MA Playlists / Radio / Favorites into the Sonos ones: one of each
      m.items.forEach(i => { if (same[i.group]) i.group = same[i.group]; });
      m.groups = m.groups.filter(g => !same[g]);
      this._cached = false; this._apply([...(this._items || []).filter(i => !i.ma), ...m.items], [...sg, ...m.groups]); this._save();
    } catch (e) { /* MA not available: keep the Sonos grid */ if (!current()) return; this._cached = false; this._save(); }
  }
  // config.streams: { "<name>": "<stream url>" } plays that URL as a Sonos radio stream instead of the favorite (for items Sonos cannot play, e.g. Station.m3u).
  async _openSonos(it) {   // a Sonos favourite list without a Music Assistant twin: open the Music Assistant playlist with the same name, never play on a tap
    const scope = this._source;
    const nz = x => String(x || "").replace(/\.(m3u8?|pls)$/i, "").trim().toLowerCase();
    const key = x => nz(x).replace(/[^\p{L}\p{N}]+/gu, "").replace(/mix$/, "");   // Sonos "Chillmix" / "Nieuwe muziek-mix" = Apple Music "Chill" / "Nieuwe muziek" in Music Assistant
    const apple = x => (x.provider_mappings || []).some(m => /apple/.test(m.provider_domain || m.provider_instance || "")) || /apple/.test(x.provider || "");
    const q = nz(it.title).replace(/[\s-]*mix$/, "");
    const [r, lib] = await Promise.all([
      this._ma("music/search", { search_query: q || nz(it.title), media_types: ["playlist"], limit: 30 }).then(x => (x && x.playlists) || []).catch(() => []),
      this._ma("music/playlists/library_items", { search: q || nz(it.title), limit: 50 }).then(x => (x && (x.items || x)) || []).catch(() => [])]);
    if (scope !== this._source) return;
    const all = [...(Array.isArray(lib) ? lib : []), ...r].filter(x => x && x.uri && key(x.name) === key(it.title));
    const f = all.find(apple) || all[0];
    if (f) return this._openFrom({ media_content_id: f.uri, title: f.name, thumbnail: it.thumbnail });
    this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message: "No song list found for this Sonos favourite. Use the play button to play it." }, bubbles: true, composed: true }));
  }
  _openFrom(it) {   // home grid: an album / playlist opens (songs + "Play now") instead of playing straight away
    const m = /^([^:]+):\/\/(album|playlist)\/(?!ra\.)(.+)$/.exec(it.media_content_id || ""); if (!m) return this._play(it);
    this._s = true; this._nav = []; this._rc = false; this._render();
    this._open({ kind: m[2], id: m[3], prov: m[1], title: it.title, media_content_id: it.media_content_id, media_content_type: m[2], thumbnail: it.thumbnail, ma: true });
    if (this._nav[0]) this._nav[0].direct = true;
  }
  _now() {   // what this card's player plays: {st, ids (Apple Music song ids), uri, title, artist}. Native Sonos (coordinator) first, else the Music Assistant player
    const h = this._h, S = this._sonos(), co = S && ((((h.states[S] || {}).attributes || {}).group_members || [])[0] || S), sn = co && h.states[co], sa = (sn && sn.attributes) || {}, cid = String(sa.media_content_id || "");
    if (sn && (sn.state === "playing" || sn.state === "paused") && cid && sa.media_playlist !== "Music Assistant" && !window.maStreamUrl(cid, h) && !/^x-sonos-(htastream|vli):/.test(cid))
      return { st: sn.state, ids: [(/song%3a(\d+)/i.exec(cid) || [])[1]].filter(Boolean), uri: "", title: sa.media_title, artist: sa.media_artist };
    const m = h.states[this._me()], a = (m && m.attributes) || {}, u = String(a.media_content_id || "");
    if (!m || !(m.state === "playing" || m.state === "paused")) return null;
    return { st: m.state, ids: [(/^apple_music[^:]*:\/\/track\/(\d+)$/.exec(u) || [])[1]].filter(Boolean), uri: u, title: a.media_title, artist: a.media_artist };
  }
  _mark() {   // show_playing (default on): mark the playing song in an opened album / playlist; only re-marks when the playing song or play state changes
    const P = this._pl; if (!P || !P.g.isConnected) return;
    const n = this._now(), key = n ? [n.st, n.ids.join(), n.uri, n.title, n.artist].join("|") : ""; if (key === this._plk) return; this._plk = key;
    const nm = x => String(x || "").toLowerCase().replace(/\(.*?\)|\[.*?\]|[^a-z0-9]/g, "");
    const hit = it => it.kind === "track" && n && ((n.uri && (it.media_content_id === n.uri || (it.maps || []).some(m => `${m.p}://track/${m.i}` === n.uri || `${m.d}://track/${m.i}` === n.uri)))
      || n.ids.some(id => (it.maps || []).some(m => m.d === "apple_music" && m.i === id) || new RegExp("^apple_music[^:]*://track/" + id + "$").test(it.media_content_id || "")));
    let i = n ? P.list.findIndex(hit) : -1;
    if (i < 0 && n && n.title) i = P.list.findIndex(it => it.kind === "track" && nm(it.title) === nm(n.title) && (!n.artist || !it.sub || nm(it.sub).includes(nm(n.artist).slice(0, 6)) || nm(n.artist).includes(nm(it.sub).slice(0, 6))));   // fallback: title + artist
    P.g.querySelectorAll(".t.now").forEach(e => { if (+e.dataset.i !== i) e.classList.remove("now", "pz"); });
    const r = i >= 0 && P.g.querySelector(`.t[data-i="${i}"]`); if (r) { r.classList.add("now"); r.classList.toggle("pz", n.st !== "playing"); }
  }
  _sonos() {   // the Sonos-integration player: option sonos_entity, else the card's entity (no mass), else the Music Assistant player's Sonos twin (media_player.ma_x -> media_player.x, only if that is a Sonos: it has queue_size)
    const c = this._c; if (c.sonos_entity) return c.sonos_entity; if (!c.mass) return c.entity;
    return this._h ? this._twin(c.entity) : null;
  }
  async _amLink(it) {   // Apple Music item -> share link the Sonos plays natively (its own Apple Music account: fast start, native seek): the catalogue id, or the music.apple.com link MA keeps per account mapping
    // (library playlists p.* / personal mixes pl.pm-*, library albums). Not: radio / stations, uploads (l.*), local files, another person's account
    if (this._c.apple_music_direct === false || it.radio || it.kind === "station" || !this._sonos()) return null;
    const m = /^([^:]+):\/\/(album|track|playlist)\/(.+)$/.exec(it.media_content_id || ""), k = m ? m[2] : it.kind || it.media_content_type; if (!["album", "track", "playlist"].includes(k)) return null;
    const fo = await this._foreign().catch(() => new Set()), ok = (p, i) => /^apple_music/.test(p || "") && !fo.has(p) && (k === "playlist" ? /^pl\.[\w.-]+$/.test(i || "") : /^\d+$/.test(i || ""));
    const fromUrl = u => { const x = /music\.apple\.com\/\w+\/(album|playlist|song)\/[^/]+\/(\d+|pl\.[\w.-]+)(?:\?i=(\d+))?/.exec(u || ""); return !x ? null : k === "track" ? (x[3] || (x[1] === "song" ? x[2] : null)) : x[1] === k ? x[2] : null; };
    const pick = maps => [...maps].sort((a, b) => (b.l ? 1 : 0) - (a.l ? 1 : 0)).filter(x => x.available !== false && x.d === "apple_music" && !fo.has(x.p)).map(x => ({ p: x.p, i: ok(x.p, x.i) ? x.i : fromUrl(x.u) })).find(x => x.i);   // own account first (in its library)
    const blocked = m && (it.maps || []).some(x => x.available === false && x.p === m[1] && String(x.i) === m[3]);
    let c = m && !blocked && ok(m[1], m[3]) ? { p: m[1], i: m[3] } : pick(it.maps || []);
    if (!c && m && /^(library|apple_music)/.test(m[1])) {   // library item without mappings here (home grid, recents): ask Music Assistant once
      const cache = this._source.cache, C = cache.items ||= new Map();
      const key = it.media_content_id;
      if (!C.has(key)) C.set(key, this._ma("music/item_by_uri", { uri: key }).then(r => { if (!r || !r.provider_mappings) throw new Error("no item"); return r.provider_mappings.filter(x => x.available !== false).map(x => ({ p: x.provider_instance, i: x.item_id, d: x.provider_domain, l: x.in_library, u: x.url })); }).catch(() => { C.delete(key); return []; }));   // a failed lookup is not kept: the next tap asks again
      c = pick(await C.get(it.media_content_id));
    }
    if (!c) return null;
    const cc = String((this._h.config && this._h.config.country) || "us").toLowerCase();
    return `https://music.apple.com/${cc}/${k === "track" ? "song" : k}/x/${c.i}`;
  }
  _twin(e) { const t = /^media_player\.ma_(.+)$/.exec(e || ""), id = t && "media_player." + t[1], s = id && this._h.states[id], r = id && this._h.entities && this._h.entities[id]; return s && ((r && r.platform === "sonos") || (s.attributes && "queue_size" in s.attributes)) ? id : null; }   // a Sonos-integration entity (registry platform; queue_size only shows while something is loaded)   // MA player -> its Sonos-integration twin (null: not a Sonos)
  _sonosOnly() {   // native play only reaches Sonos speakers: the MA group may hold only Sonos players (no AirPlay / HomePod, no MA sync / universal group)
    const me = this._h.states[this._me()], a = (me && me.attributes) || {};
    if (a.mass_player_type && a.mass_player_type !== "player") return false;
    return (a.group_members || []).every(m => m === this._me() || this._twin(m));
  }
  _playScope(S) {
    const source = this._source, h = this._h;
    const members = () => this._h.states[S]?.attributes.group_members || [S];
    const group = JSON.stringify(members()), co = members()[0];
    const queues = SonosFavorites._playing ||= new WeakMap();
    if (!queues.has(h.connection)) queues.set(h.connection, new Map());
    const playing = queues.get(h.connection), token = {};
    playing.set(co, token);
    const media = () => this._h.states[co];
    const identity = st => JSON.stringify([st?.state, st?.attributes.media_content_id,
      st?.attributes.media_title, st?.attributes.media_artist, st?.attributes.source]);
    const initial = identity(media());
    let started = false, observed = false;
    const sent = new Set();
    return {
      h, co,
      active: () => source === this._source && playing.get(co) === token && JSON.stringify(members()) === group,
      current() {
        if (!this.active()) return false;
        const st = media(), a = st?.attributes || {}, id = /(?:song%(?:25)?3a|\/song\/[^/]+\/)(\d+)(?!\d)/i.exec(a.media_content_id || "")?.[1];
        if (started && sent.has(id) && ["playing", "paused"].includes(st?.state)) { observed = true; return true; }
        return !observed && identity(st) === initial;
      },
      song(id) { started = true; sent.add(String(id)); },
    };
  }
  async _fromList(S, link, it, list, playback) {   // a song inside an opened album / playlist: the whole list goes in the Sonos queue (no sound yet), then that song starts: the rest follows
    const h = this._h, co = (((h.states[S] || {}).attributes || {}).group_members || [])[0] || S;   // queue services only work on the group coordinator
    await h.callService("media_player", "clear_playlist", { entity_id: co });
    if (!playback.active()) return;
    await h.callService("media_player", "play_media", { entity_id: co, media_content_id: link, media_content_type: "music", enqueue: "add" }, undefined, false);
    if (!playback.active()) return;
    const r = await h.connection.sendMessagePromise({ type: "call_service", domain: "sonos", service: "get_queue", service_data: { entity_id: co }, return_response: true });
    const q = ((r.response || r) || {})[co] || [], nm = x => String(x || "").toLowerCase().replace(/\(.*?\)|\[.*?\]|[^a-z0-9]/g, "");
    const ids = [(/^[^:]+:\/\/track\/(\d+)$/.exec(it.media_content_id || "") || [])[1], ...(it.maps || []).filter(m => m.d === "apple_music" && /^\d+$/.test(m.i)).map(m => m.i)].filter(Boolean);
    let i = q.findIndex(x => ids.some(id => new RegExp("song%3a" + id + "(\\D|$)", "i").test(x.media_content_id || "")));   // by Apple Music track id, then by title, then by its place in the list
    if (i < 0) i = q.findIndex(x => nm(x.media_title) && nm(x.media_title) === nm(it.title));
    if (i < 0) throw new Error("song not in the Sonos queue");   // never a wrong song: Music Assistant plays the list instead
    if (!playback.active()) return;
    await h.callService("sonos", "play_queue", { entity_id: co, queue_position: i });
  }
  async _native(S, it, playback = this._playScope(S)) {   // true = started on the Sonos itself (no Apple Music link for it): an artist as its songs, a Spotify / Tidal / Deezer share link, an internet radio stream. Throws when the Sonos refuses
    const m = /^([^:]+):\/\/(artist|album|track|playlist|radio)\/(.+)$/.exec(it.media_content_id || ""); if (!m) return false;
    const { h, co } = playback, play = (id, add) => h.callService("media_player", "play_media", { entity_id: co, media_content_id: id, media_content_type: "music", ...(add ? { enqueue: "add" } : {}) }, undefined, false);
    const cache = this._source.cache, C = cache.items ||= new Map(), key = it.media_content_id;
    if (!C.has(key)) C.set(key, this._ma("music/item_by_uri", { uri: key }).then(r => { if (!r || !r.provider_mappings) throw new Error("no item"); return r.provider_mappings.filter(x => x.available !== false).map(x => ({ p: x.provider_instance, i: x.item_id, d: x.provider_domain, l: x.in_library, u: x.url })); }).catch(() => { C.delete(key); return []; }));
    const maps = [...(it.maps || []), ...await C.get(key)];
    if (!playback.current()) return true;
    if (m[2] === "artist") {   // the artist's songs that have an Apple Music version, own account first
      const fo = await this._foreign().catch(() => new Set()), src = [{ p: m[1], i: m[3] }, ...maps.filter(x => x.available !== false && x.d === "apple_music" && !fo.has(x.p))];
      let tr = []; for (const x of src) { tr = await this._ma("music/artists/artist_tracks", { item_id: x.i, provider_instance_id_or_domain: x.p }).catch(() => []); if (Array.isArray(tr) && tr.length) break; }
      const ids = [...new Set((Array.isArray(tr) ? tr : []).map(t => { const pm = (t.provider_mappings || []).find(y => y.available !== false && /^apple_music/.test(y.provider_domain || "") && !fo.has(y.provider_instance) && /^\d+$/.test(y.item_id || "")); return pm && pm.item_id; }).filter(Boolean))].slice(0, 25);
      if (!playback.current()) return true;
      if (!ids.length) return false;
      const url = i => "https://music.apple.com/us/song/x/" + i;
      playback.song(ids[0]);
      await play(url(ids[0]));
      (async () => {
        for (const i of ids.slice(1)) {
          if (!playback.current()) return;
          playback.song(i);
          await play(url(i), true).catch(() => {});
        }
      })();   // the rest in the background: the music already plays
      return true;
    }
    if (m[2] === "radio") {   // an internet radio station: its stream straight on the Sonos
      const s = [m[3], ...maps.map(x => x.u), ...maps.map(x => x.i)].find(u => /^https?:\/\/\S+$/.test(u || "") && !/radio-browser|tunein\.com\/radio|\.html?$/i.test(u))
        || ((await RadioDB.load(), RadioDB.byName(it.title)) || {}).streamUrl;
      if (!playback.current()) return true;
      if (!s) return false;
      await play("x-rincon-mp3radio://" + s.replace(/^https?:\/\//, "")); return true;
    }
    const k = m[2], web = { spotify: (t, i) => `https://open.spotify.com/${t}/${i}`, tidal: (t, i) => `https://tidal.com/browse/${t}/${i}`, deezer: (t, i) => `https://www.deezer.com/${t}/${i}` };   // share links the Sonos plays with its own account for that service
    const ok = (d, i) => web[d] && (d === "spotify" ? /^[A-Za-z0-9]{22}$/.test(i) : d === "tidal" && k === "playlist" ? /^[0-9a-f-]{36}$/i.test(i) : /^\d+$/.test(i));
    const d0 = m[1].replace(/--.*$/, ""), own = web[d0] ? { d: d0, i: m[3] } : null, c = (own && ok(own.d, own.i) ? own : null) || [...maps].sort((a, b) => (b.l ? 1 : 0) - (a.l ? 1 : 0)).find(x => ok(x.d, x.i));
    if (!c) return false;
    await play(web[c.d](k, c.i)); return true;
  }
  async _station(S, it, playback = this._playScope(S)) {   // true = playing natively. Each MA call hands out the station's next songs (2 at a time): the first plays at once, ~10 more are queued
    const m = /^(apple_music[^:]*):\/\/playlist\/(ra\.[\w.-]+)$/.exec(it.media_content_id || ""); if (!m) return false;
    const fo = await this._foreign().catch(() => new Set()); if (fo.has(m[1])) return false;   // someone else's account
    const seen = new Set(), next = async () => {
      const tr = await this._ma("music/playlists/playlist_tracks", { item_id: m[2], provider_instance_id_or_domain: m[1] }).catch(() => []);
      return (Array.isArray(tr) ? tr : []).map(t => {
        const apple = (t.provider_mappings || []).filter(x => /^apple_music/.test(x.provider_domain || ""));
        const pm = apple.find(x => x.available !== false && !fo.has(x.provider_instance) && /^\d+$/.test(x.item_id || ""));
        return pm ? pm.item_id : !apple.length && t.available !== false && /^\d+$/.test(t.item_id || "") ? t.item_id : null;
      })
        .filter(x => x && !seen.has(x) && seen.add(x));
    };
    if (!playback.current()) return true;
    const first = await next();
    if (!playback.current()) return true;
    if (!first.length) return false;
    const { h, co } = playback, url = i => "https://music.apple.com/us/song/x/" + i;
    const add = i => h.callService("media_player", "play_media", { entity_id: co, media_content_id: url(i), media_content_type: "music", enqueue: "add" }, undefined, false);
    playback.song(first[0]);
    await h.callService("media_player", "play_media", { entity_id: co, media_content_id: url(first[0]), media_content_type: "music" }, undefined, false);   // the first song at once (group coordinator)
    (async () => {   // the rest in the background: the music already plays
      let last = first[0], n = 0;
      const append = async tracks => {
        for (const i of tracks) {
          if (!playback.current()) return false;
          playback.song(i);
          await add(i).catch(() => {});
          last = i;
        }
        return true;
      };
      if (!await append(first.slice(1))) return;
      for (let k = 0; k < 5 && n < 10 && playback.current(); k++) {
        const batch = (await next()).slice(0, 10 - n);
        if (!await append(batch)) return;
        n += batch.length;
      }
      if (!n && playback.current() && this._topUp()) try { await h.connection.sendMessagePromise({ type: "call_service", domain: "yadash", service: "sonos_top_up", service_data: { entity_id: co, seed: last }, return_response: true }); } catch (e) { /* the keep-playing automation adds similar songs near the end */ }
    })();
    return true;
  }
  async _play(it, ctx) {
    if (it.kind === "top" || (ctx && ctx.src && ctx.src.kind === "top")) return this._playList((ctx && ctx.src && ctx.src.uris) || it.uris || [], it.kind === "track" ? it.media_content_id : null);   // an artist's top songs: no list of its own in MA, so the songs go in the queue
    const k = it.kind === "station" ? "radio" : it.kind || it.media_content_type;   // albums / playlists / stations go in the play history (Recent)
    if (it.ma && it.media_content_id && ["album", "playlist", "radio"].includes(k)) sfPlayed([{ title: it.title, media_content_id: it.media_content_id, media_content_type: it.media_content_type, thumbnail: /^https:/.test(it.thumbnail || "") ? it.thumbnail : undefined, kind: k, sub: it.sub, t: Date.now() }]);
    const S = this._sonos(), source = this._source;
    const playback = this._playScope(it.son || S || this._c.entity);
    window.dispatchEvent(new CustomEvent("sonos-loading", { detail: { entities: [this._c.entity, this._me(), S].filter(Boolean), watch: S } }));   // spinner in the player card (sonos-loading); watch: the Sonos entity changes too (a native start leaves the MA player as it was)
    if (it.ma) {
      if (it.service && it.kind === "artist") {
        const tracks = await this._ma("music/artists/artist_tracks", { item_id: it.id, provider_instance_id_or_domain: it.prov }).catch(() => []);
        if (!playback.active()) return;
        const uris = this._mk(tracks, "track", it.service).map(t => t.media_content_id);
        if (uris.length) return this._playList(uris, null, playback);
        this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message: "No songs found on this service." }, bubbles: true, composed: true }));
        return;
      }
      const ok = S && (!it.service || it.doms.includes("apple_music")) && this._sonosOnly(), src = ok && ctx && ctx.src && it.kind === "track" ? await this._amLink(ctx.src) : null, link = ok ? await this._amLink(it) : null;
      if (!playback.current()) return;
      let nativeFailed = false;
      if (src) try { await this._fromList(S, src, it, ctx.list, playback); return; } catch (e) { nativeFailed = true; }
      const notifyFallback = () => {
        if (nativeFailed && playback.active()) {
          this.dispatchEvent(new CustomEvent("hass-notification", {
            detail: { message: "Using Music Assistant for playback." }, bubbles: true, composed: true,
          }));
        }
      };
      if (!playback.active()) return;
      if (ctx && ctx.src && it.kind === "track") {   // a song inside a list always continues with that list: via Music Assistant (from that song) when the Sonos can't take the list
        const q = ((this._h.states[this._me()] || {}).attributes || {}).active_queue;
        if (q) try { await this._ma("player_queues/play_media", { queue_id: q, media: [ctx.src.media_content_id], option: "replace", start_item: it.media_content_id }); notifyFallback(); return; } catch (e) { /* plain play below */ }
      } else if (ok && (it.kind === "station" || /:\/\/playlist\/ra\./.test(it.media_content_id || "")) && this._c.apple_music_direct !== false) try {   // also from Recent / Favorites, where a station is typed playlist   // Apple Music station (ra.*, no share link for it): its tracks from MA as song links on the Sonos itself, similar songs after them
        if (await this._station(S, it, playback)) return;
      } catch (e) { nativeFailed = true; }
      else if (link) try {
        const sid = (/\/song\/x\/(\d+)$/.exec(link) || [])[1];
        if (sid) playback.song(sid);
        await this._h.callService("media_player", "play_media", { entity_id: S, media_content_id: link, media_content_type: "music" }, undefined, false);   // no Home Assistant error toast: ours below says what happens
        if (!sid || !playback.current()) return;   // a single song: similar songs follow it, like Music Assistant's "don't stop the music"
        if (this._topUp()) try {
          await this._h.connection.sendMessagePromise({ type: "call_service", domain: "yadash", service: "sonos_top_up", service_data: { entity_id: S, seed: sid }, return_response: true });
        } catch (e) { /* the song is already playing on the speaker */ }
        return;
      } catch (e) { nativeFailed = true; }
      if (ok && !link && !(ctx && ctx.src && it.kind === "track") && this._c.apple_music_direct !== false) try {
        if (await this._native(S, it, playback)) return;
      } catch (e) { nativeFailed = true; }
      if (this._source !== source || !playback.active()) return;
      const result = await this._h.callService("media_player", "play_media", { entity_id: this._me(), media_content_id: it.media_content_id, media_content_type: it.media_content_type });
      notifyFallback();
      return result;
    }
    const tgt = it.son || this._c.entity, h = this._h;
    setTimeout(() => {   // remember which Sonos favourite runs on that Sonos (its name, e.g. Station.m3u): the group menu uses it to find the same station in Music Assistant
      try { const co = (((h.states[tgt] || {}).attributes || {}).group_members || [])[0] || tgt, cid = ((h.states[co] || {}).attributes || {}).media_content_id; if (!cid) return;
        const m = JSON.parse(localStorage.getItem("sonos_lastfav") || "{}"); m[co] = { title: it.title, cid }; localStorage.setItem("sonos_lastfav", JSON.stringify(m)); } catch (e) { /* storage full / off */ }
    }, 5000);
    const url = (this._c.streams || {})[this._name(it)] || (/\.(m3u8?|pls)$/i.test(it.title) && (RadioDB.byName(this._name(it)) || {}).streamUrl);
    if (url) return this._h.callService("media_player", "play_media", { entity_id: it.son || this._c.entity, media_content_id: "x-rincon-mp3radio://" + url.replace(/^https?:\/\//, ""), media_content_type: "music" });
    this._h.callService("media_player", "play_media", { entity_id: it.son || this._c.entity, media_content_id: it.media_content_id, media_content_type: it.media_content_type });   // son: a Sonos favourite in a Music Assistant card plays on the Sonos itself
  }
  // Title without file extension (Station.m3u -> Station). No Sonos artwork: use /local/<name>.png (next to <name>.m3u) if it exists.
  _name(it) { return it.title.replace(/\.(m3u8?|pls|mp3|aac)$/i, ""); }
  async _fillArt(g, list, soft) {   // items with no https artwork (local files, library-only): covers from the iTunes catalogue, one artist lookup per artist (iTunes throttles ~20 calls/min), cached
    if (g.classList.contains("l")) return;   // song list shows no art
    const C = SonosFavorites._art || (SonosFavorites._art = JSON.parse(localStorage.getItem("sf_art3") || "{}"));
    const save = () => { try { localStorage.setItem("sf_art3", JSON.stringify(C)); } catch (e) { /* full */ } };
    const n = x => String(x || "").toLowerCase().replace(/æ/g, "ae").replace(/\(.*?\)|\[.*?\]|[^a-z0-9]/g, "");
    const big = u => u.replace("100x100bb", "600x600bb");
    const put = (it, u) => { u = window.__sfu(window.yadashArt(u, 300)); if (!u) return; const P = SonosFavorites._pend || (SonosFavorites._pend = []); P.push(() => { const i = list.indexOf(it), t = g.isConnected && g.querySelector(`.t[data-i="${i}"]`), ph = t && t.querySelector(".ph"); if (ph) ph.outerHTML = `<img src="${sfQ(u)}" alt="" style="${window.__sfbg(it.title)}" decoding="async" onerror="__sfie(this)">`; });
      if (!SonosFavorites._pt) { const fl = () => { if (Date.now() - (SonosFavorites._scr || 0) < 300) { SonosFavorites._pt = setTimeout(fl, 300); return; } SonosFavorites._pt = 0; const w = SonosFavorites._pend.splice(0); requestAnimationFrame(() => w.forEach(f => f())); }; SonosFavorites._pt = setTimeout(fl, 300); } };   // covers are applied in one batch, never while the list is being scrolled
    const enqueue = fetchArt => {
      const job = (SonosFavorites._aq || Promise.resolve()).then(fetchArt);
      SonosFavorites._aq = job.catch(() => {});
      return job;
    };
    const cc = String((this._h && this._h.config && this._h.config.country) || "us").toLowerCase();   // the store of the HA home country
    const J = u => fetch(u + "&country=" + cc).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const stamp = g._fs = (g._fs || 0) + 1, live = () => g.isConnected && g._fs === stamp;   // a newer call (re-render, chunk append) or a closed grid makes this run stale
    const I = SonosFavorites._inf || (SonosFavorites._inf = {});   // in-flight lookups, shared between runs
    const artistAlbums = (artist, force) => {   // {normalised title: art} for one artist, from search -> lookup (force = skip the cache)
      const k = "A|" + n(artist);
      if (C[k] && !force) return Promise.resolve(C[k]);
      if (I[k]) return I[k];
      return (I[k] = enqueue(async () => {
        if (!live() && !force) return C[k] || {};   // stale: do not spend an iTunes call on something no longer shown
        const s = (await J("https://itunes.apple.com/search?media=music&entity=musicArtist&limit=5&term=" + encodeURIComponent(artist))).results || [];
        const a = s.find(x => n(x.artistName) === n(artist)); if (!a) return (C[k] = {});
        const r = (await J("https://itunes.apple.com/lookup?entity=album&limit=200&id=" + a.artistId)).results || [], m = {};
        r.filter(x => x.collectionName && x.artworkUrl100).forEach(x => { m[n(x.collectionName)] = big(x.artworkUrl100); });
        return (C[k] = m);
      }).then(m => { delete I[k]; save(); return m; }, e => { delete I[k]; throw e; }));
    };
    const album1 = (artist, it) => {   // one album the artist lookup did not list: a single search (compilations, regional releases); cached, also the misses
      const k = "B|" + n(artist) + "|" + n(it.title);
      if (k in C) return Promise.resolve(C[k]);
      return enqueue(async () => {
        if (!live()) return "";
        const r = ((await J("https://itunes.apple.com/search?media=music&entity=album&limit=8&term=" + encodeURIComponent(artist + " " + it.title))).results || []).find(x => x.artworkUrl100 && n(x.collectionName) === n(it.title) && n(x.artistName).includes(n(artist).slice(0, 6)));
        C[k] = r ? big(r.artworkUrl100) : ""; save(); return C[k];
      }).catch(() => "");
    };
    const miss = list.filter(it => !it.thumbnail && it.kind === "album"), artOf = it => String(it.sub || "").split(" · ")[0];
    const find = (m, it) => { const w = n(it.title), key = Object.keys(m).find(x => x === w) || Object.keys(m).find(x => w.length > 3 && (x.startsWith(w) || w.startsWith(x))); return key && m[key]; };
    const dist = it => { const t = g.querySelector(`.t[data-i="${list.indexOf(it)}"]`); if (!t) return 1e9; const r = t.getBoundingClientRect(), v = g.getBoundingClientRect(); return Math.max(0, r.top - v.bottom, v.top - r.bottom); };   // 0 = in view, px off-screen, 1e9 = not rendered yet
    const left = new Set(miss.map(artOf).filter(Boolean));
    while (left.size && live()) {   // always the artist whose covers are closest to (or in) the visible part of the grid; re-checked after every lookup, so scrolling re-prioritises
      let artist = "", best = 1e9;
      for (const a of left) { const d = Math.min(...miss.filter(it => artOf(it) === a).map(dist)); if (d < best) { best = d; artist = a; } }
      if (!artist) break;   // the rest is not rendered yet: the chunk append calls us again
      left.delete(artist);
      const mine = miss.filter(it => artOf(it) === artist).sort((x, y) => dist(x) - dist(y));
      const was = !!C["A|" + n(artist)];   // answered from the cache (not fetched just now)?
      let m = {}, ok = false;
      for (let t = 0; t < 3 && live() && !ok; t++) { try { m = await artistAlbums(artist); ok = true; } catch (e) { await sleep(4000 * (t + 1)); } }   // throttled / offline: wait and try again
      let todo = mine.filter(it => { const u = find(m, it); put(it, u); return !u; });
      const rt = g._rt || (g._rt = new Set());   // retry once per artist per grid, even across chunk-append re-runs
      if (todo.length && was && live() && !rt.has(artist)) { rt.add(artist); try { m = await artistAlbums(artist, true); } catch (e) { /* keep the cached one */ } todo = todo.filter(it => { const u = find(m, it); put(it, u); return !u; }); }   // still missing, even with cached data: search again
      for (const it of todo.slice(0, 8)) { if (!live()) break; put(it, await album1(artist, it)); }   // and anything the artist lookup does not list: one search per album
    }
    list.filter(it => !it.thumbnail && it.kind === "track").slice(0, 12).forEach(it => {   // songs in mixed lists: single search, matched on track name
      const artist = String(it.sub || "").split(" · ")[0], k = "T|" + n(it.title) + "|" + n(artist);
      if (C[k]) return put(it, C[k]);
      enqueue(() => live() && J("https://itunes.apple.com/search?media=music&limit=8&entity=song&term=" + encodeURIComponent(it.title + " " + artist)).then(j => { const r = (j.results || []).find(x => n(x.trackName) === n(it.title) && n(x.artistName).includes(n(artist).slice(0, 6))); C[k] = r ? big(r.artworkUrl100) : ""; save(); put(it, C[k]); }).catch(() => { /* offline */ }));
    });
  }
  _prefetch() {   // once the first chip shows: the covers of the other chips load in the background, so switching chips is instant
    if (this._pf || !this._items || !this._items.length) return; this._pf = true;
    const go = () => { const seen = new Set(); (this._items || []).filter(i => i.group !== this._f).slice(0, 120).forEach(i => { const u = i.thumbnail; if (!u || seen.has(u)) return; seen.add(u); const im = new Image(); im.decoding = "async"; im.src = /^https:/.test(u) ? u : this._h.hassUrl(u); }); };
    (window.requestIdleCallback || (f => setTimeout(f, 800)))(go);
  }
  _srcFill(r) {   // service names from MA's provider manifests (once per session), library items' services via item_by_uri (once per uri); the tags update in place
    const scope = this._source, cache = scope.cache;
    if (!cache.manifests && this._me()) {
      cache.manifests = this._ma("providers/manifests", undefined, scope).then(l => {
        (l || []).forEach(m => { if (m?.domain) SF_NAMES[m.domain] = m.name; });
        try { localStorage.setItem("sf_src_names", JSON.stringify(SF_NAMES)); } catch (e) {}
      }).catch(() => { cache.manifests = null; });
    }
    const fix = el => {
      if (scope !== this._source || !el.isConnected || el.dataset.d === undefined) return;
      const d = el.dataset.d || cache.domains.get(el.dataset.u || el.dataset.uu)?.[0] || "";
      el.textContent = d ? "MA: " + sfName(d) : "MA";
    };
    cache.manifests?.then(() => r.querySelectorAll(".sb[data-d]").forEach(el => { if (!el.dataset.u) fix(el); }));
    const pending = cache.domainRequests ||= new Map();
    r.querySelectorAll(".sb[data-u]").forEach(el => {
      const u = el.dataset.u;
      const done = () => {
        if (!cache.domains.has(u)) return;
        el.dataset.uu = u; el.removeAttribute("data-u");
        Promise.resolve(cache.manifests).then(() => fix(el));
      };
      if (cache.domains.has(u)) { done(); return; }
      if (!pending.has(u)) pending.set(u, this._ma("music/item_by_uri", { uri: u }, scope).then(x => {
        cache.domains.set(u, [...new Set((x?.provider_mappings || []).map(m => m.provider_domain))]);
      }).catch(() => {}).finally(() => pending.delete(u)));
      pending.get(u).then(done);
    });
  }
  _img(it) {
    const th = it.thumbnail && window.yadashArt(it.thumbnail, 300), src = th ? (/^https:/.test(th) ? th : this._h.hassUrl(th)) : "/local/" + encodeURIComponent(this._name(it)) + ".png";
    return `<img src="${sfQ(src)}" alt="" style="${window.__sfbg(this._name(it))}" onerror="__sfie(this)">`;
  }
  // ---- search: Music Assistant "music/search" across every configured provider; tap a result = play it on this player ----
  _sCss() { return `<style>
      ha-card{padding:12px}:host([noborder]) ha-card{border:none;box-shadow:none}.bar{display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap}
      .chip{border:0;border-radius:16px;padding:6px 12px;background:var(--glass-control-fill,var(--secondary-background-color));box-shadow:var(--glass-control-rim,none);color:var(--primary-text-color);font:inherit;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
      .chip ha-icon{--mdc-icon-size:16px;display:flex;width:16px;height:16px;margin:-1px 0 0}#svcs .chip{height:28px;padding-top:0;padding-bottom:0}.chip.on{background:var(--primary-color);color:#fff;box-shadow:none}
      .sfs>.bar:first-child{flex-wrap:nowrap}.q{flex:1 1 0;width:0;min-width:0;border:0;border-radius:24px;padding:0 18px;height:52px;box-sizing:border-box;background:var(--glass-control-fill,var(--secondary-background-color));box-shadow:var(--glass-control-rim,none);color:var(--primary-text-color);font:inherit;font-size:18px;outline:none}
      .g{max-height:300px;overflow-y:auto;align-content:start;overscroll-behavior:contain;display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px}
      .t{border:0;padding:0;background:var(--secondary-background-color);border-radius:10px;overflow:hidden;color:var(--primary-text-color);font:inherit;font-size:12px;cursor:pointer;text-align:left;min-height:92px;position:relative;display:flex;flex-direction:column;justify-content:flex-start}
      .t{container-type:inline-size}.sb{position:absolute;left:5px;top:calc(100cqi - 23px);max-width:calc(100% - 10px);box-sizing:border-box;height:18px;padding:0 7px;border-radius:9px;display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:600 10px/18px var(--paper-font-body1_-_font-family,system-ui,sans-serif);font-style:normal;letter-spacing:.2px;background:rgba(0,0,0,.55);color:#fff;backdrop-filter:var(--yadash-lite-blur,blur(4px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(4px));pointer-events:none;z-index:1}.t.a .sb{left:calc(10cqi + 2px);top:calc(80cqi - 16px);max-width:80%}.g.l .t .sb{left:4px;top:auto;bottom:3px;max-width:48px;height:14px;padding:0 4px;font-size:8px;line-height:14px}.g.l.s .t .sb{display:none}   /* source tag: bottom-left of the cover */
      .t img{width:100%;aspect-ratio:1;object-fit:cover;display:block}.t.a img{border-radius:50%;width:80%;margin:6px auto 0}
      .t span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;padding:4px 6px 0;line-height:1.2}
      .t small{display:block;padding:0 6px 5px;opacity:.6;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .t:active{opacity:.6}.e{opacity:.6;padding:8px;grid-column:1/-1}.hh{grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;padding:2px 4px 6px;font-size:13px;opacity:.6}.hh b{cursor:pointer;font-weight:500;font-size:12.5px;padding:5px 12px;border-radius:14px;background:var(--glass-control-fill,var(--secondary-background-color));box-shadow:var(--glass-control-rim,none)}.hr{grid-column:1/-1;display:flex;align-items:center;gap:10px;height:44px;padding:0 4px 0 14px;border-radius:22px;cursor:pointer;background:var(--glass-control-fill,var(--secondary-background-color));box-shadow:var(--glass-control-rim,none)}.hr:active{opacity:.6}.hr ha-icon{--mdc-icon-size:18px;opacity:.55;flex:none}.hr span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hr small{margin-left:8px;opacity:.5;font-size:12px}.hr .hx{opacity:.5;padding:8px 10px}
      .g.l{display:flex;flex-direction:column;gap:4px}
      .g.l .t{display:grid;grid-template-columns:48px 1fr 34px;grid-template-rows:auto auto;column-gap:10px;align-items:center;min-height:0;flex:none;padding:4px 8px 4px 4px;border-radius:10px;overflow:visible}
      .g.l .t img,.g.l .t .ph,.g.l .t .ph.pa{grid-row:1/3;grid-column:1;width:48px;height:48px;aspect-ratio:auto;border-radius:6px;margin:0;--mdc-icon-size:26px;font-size:16px}
      .g.l .t span{grid-column:2;grid-row:1;padding:0;-webkit-line-clamp:1;align-self:end;font-size:14px;line-height:1.3}.g.l .t small{grid-column:2;grid-row:2;padding:0;align-self:start;line-height:1.3}
      .g .t span.mq{display:block;-webkit-line-clamp:none;white-space:nowrap;overflow:hidden;min-height:0;text-overflow:clip}.g .t span.mq>i{display:inline-block;font-style:normal}
      .g .t span.mq.run>i{animation:sfmq var(--t,8s) ease-in-out 1.5s infinite}@keyframes sfmq{0%,12%{transform:translateX(0)}44%,56%{transform:translateX(var(--d))}88%,100%{transform:translateX(0)}}
      @media (prefers-reduced-motion:reduce){.g .t span.mq{text-overflow:ellipsis}.g .t span.mq.run>i{animation:none;display:inline}}   /* album names: one line, a long one slides to its end and back */
      .g.l .t .p{position:static;grid-column:3;grid-row:1/3;width:30px;height:30px;--mdc-icon-size:18px}
      .g.l.s .t{grid-template-columns:1fr 34px;min-height:48px;padding:6px 8px 6px 12px}.g.l.s .t img,.g.l.s .t .ph{display:none}
      .g.l.s .t span,.g.l.s .t small{grid-column:1}.g.l.s .t .p{grid-column:2}
      .t .no{display:none}.g.l.s.n .t{grid-template-columns:30px 1fr 34px;padding-left:4px}.g.l.s.n .t .no{display:block;grid-column:1;grid-row:1/3;font-style:normal;font-size:13px;opacity:.6;text-align:right;padding-right:2px;font-variant-numeric:tabular-nums}
      .g.l.s.n .t span,.g.l.s.n .t small,.g.l.s.n .sv{grid-column:2}.g.l.s.n .t .p,.g.l.s.n .t .fv{grid-column:3}   /* numbered songs (opened album / playlist) */
      .t{content-visibility:auto;contain-intrinsic-size:auto 150px}.g.l .t{contain-intrinsic-size:auto 56px}
      .h{grid-column:1/-1;font-weight:600;font-size:13px;opacity:.8;padding:6px 2px 0}.h:first-child{padding-top:0}
      .bd{position:absolute;left:5px;top:5px;font-style:normal;font-size:10px;font-weight:600;letter-spacing:.3px;text-transform:uppercase;padding:2px 6px;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;backdrop-filter:var(--yadash-lite-blur,blur(4px))}
      .t{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}.t img{pointer-events:none;-webkit-touch-callout:none;-webkit-user-drag:none}.sv{position:absolute;right:5px;top:38px;display:flex;gap:3px;font-style:normal;padding:2px 6px;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;backdrop-filter:var(--yadash-lite-blur,blur(4px));align-items:center;font-size:10px}.sv ha-icon{--mdc-icon-size:13px}.sv b{font-weight:600}
      .g.l .sv{position:static;grid-column:2;grid-row:1;justify-self:end;align-self:start;background:var(--primary-background-color)}.g.l .t:has(.sv) span{padding-right:44px}.g.l.s .sv{grid-column:1}.g.l.s .t:has(.sv) span{padding-right:44px}
      .sfs{position:relative}.df{font-style:normal;font-size:10px;font-weight:600;margin-left:6px;padding:1px 6px;border-radius:8px;background:var(--primary-color);color:#fff;vertical-align:1px}.vs2{position:absolute;inset:0;z-index:5;display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;background:rgba(0,0,0,.3);backdrop-filter:var(--yadash-lite-blur,blur(5px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(5px));border-radius:inherit}.vp{width:100%;max-height:100%;overflow-y:auto;box-sizing:border-box;padding:12px;border-radius:16px;background:var(--card-background-color,#1c1c1c);box-shadow:0 8px 24px rgba(0,0,0,.5)}
      .vh{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:16px;font-weight:600;margin-bottom:10px}.vh span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .vr{display:flex;align-items:center;gap:10px;padding:10px 12px;margin-bottom:6px;border-radius:12px;background:var(--secondary-background-color);cursor:pointer}.vl{flex:1;min-width:0;display:flex;flex-direction:column}.vl small{opacity:.65;font-size:12px}.vr .p{position:static;width:32px;height:32px;border-radius:50%;background:var(--primary-color);color:#fff;display:flex;align-items:center;justify-content:center;--mdc-icon-size:18px}
      .g.l .bd{position:static;grid-column:2;grid-row:2;justify-self:start;align-self:start;margin-top:0}
      .chip.ic{padding:6px 10px}
      .chip.bk{width:52px;height:52px;padding:0;border-radius:50%;justify-content:center;flex:none;--mdc-icon-size:26px}
      #kinds,#svcs{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}#kinds::-webkit-scrollbar,#svcs::-webkit-scrollbar{display:none}
      #kinds,#svcs{gap:6px}#kinds .chip,#svcs .chip{flex:none;white-space:nowrap;padding:6px 8px;font-size:12.5px}
      #kinds .chip{flex:1 1 auto;min-width:0;justify-content:center}
      .t .rf{display:none;position:absolute;left:5px;top:5px;width:30px;height:30px;border-radius:50%;background:rgba(0,0,0,.6);color:#fff;align-items:center;justify-content:center;--mdc-icon-size:18px;backdrop-filter:var(--yadash-lite-blur,blur(4px));cursor:pointer;z-index:2}.t .rf.busy ha-icon{animation:rfs 1s linear infinite}@keyframes rfs{to{transform:rotate(360deg)}}
      @media (hover:hover) and (pointer:fine){.t:hover .rf,.t .rf.busy{display:flex}}   /* mouse only: refresh artwork button on the tile (top left) */
      .t .p{position:absolute;right:6px;top:6px;width:40px;height:40px;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;display:flex;align-items:center;justify-content:center;--mdc-icon-size:26px;backdrop-filter:var(--yadash-lite-blur,blur(4px))}
      .t.sp .p{right:0;left:0;top:0;width:auto;height:auto;aspect-ratio:1;border-radius:0;background:none;backdrop-filter:none;pointer-events:none}.t.sp .p ha-icon{--mdc-icon-size:34px;padding:12px;border-radius:50%;background:rgba(0,0,0,.3);color:rgba(255,255,255,.9)}   /* songs / stations play on a single press: big see-through play button centred on the cover (hidden in the list view) */
      .g.l .t.sp .p{display:none}
      .t .eq{display:none;position:absolute;left:6px;top:6px;z-index:2;gap:2px;align-items:flex-end;height:14px;padding:4px 5px;border-radius:6px;background:rgba(0,0,0,.55);font-style:normal}.t.now .eq{display:flex}
      .t .eq b{width:3px;height:100%;border-radius:1px;background:var(--primary-color,#03a9f4);transform-origin:bottom;transform:scaleY(.5)}.t .eq b:nth-child(1){transform:scaleY(.4)}.t .eq b:nth-child(2){transform:scaleY(.9)}.t .eq b:nth-child(3){transform:scaleY(.6)}
      .t.now.pz .eq b{transform:scaleY(.45)}.t.now span{color:var(--primary-color,#03a9f4)}
      .g.l.s.n .t.now .no{display:none}.g.l.s.n .t .eq{position:static;grid-column:1;grid-row:1/3;align-self:center;justify-self:end;background:none;padding:0 2px 0 0;height:12px}   /* show_playing: the playing song of an opened album / playlist (equaliser; still while paused) */
      .t .po{position:absolute;right:5px;top:5px;width:30px;height:30px;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;display:flex;align-items:center;justify-content:center;--mdc-icon-size:18px;backdrop-filter:var(--yadash-lite-blur,blur(4px));cursor:pointer;z-index:2}
      .g.l .t .po{right:44px;top:50%;transform:translateY(-50%);background:none;color:inherit;backdrop-filter:none}.g.l .t.pm span,.g.l .t.pm small{margin-right:30px}   /* play options button (list mode: left of the play chip) */
      .vr>ha-icon{flex:none;--mdc-icon-size:22px}
      .t .fv{position:absolute;left:5px;top:5px;width:30px;height:30px;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;display:flex;align-items:center;justify-content:center;--mdc-icon-size:18px;backdrop-filter:var(--yadash-lite-blur,blur(4px));cursor:pointer;z-index:2}.t .fv.on{color:#ff4f6d}.t .fv.busy{opacity:.5;pointer-events:none}
      .g.l .t .fv{position:static;grid-column:3;grid-row:1/3;background:none;color:inherit}.g.l .t .fv.on{color:#ff4f6d}.g.l.s .t .fv{grid-column:2}   /* radio station: add to / remove from the library (Radio tab) */
      .t.pl{background:linear-gradient(135deg,var(--primary-color,#03a9f4),color-mix(in srgb,var(--primary-color,#03a9f4) 55%,#000));color:#fff}.t.pl span{font-weight:700}.t.pl small{color:rgba(255,255,255,.8)}.t.pl .ph{background:rgba(255,255,255,.18) !important;color:#fff}.t.pl .p{background:#fff;color:var(--primary-color,#03a9f4)}.t.a .p{right:8px}.t .ph{width:100%;aspect-ratio:1;display:flex;align-items:center;justify-content:center;color:var(--sonos-ph-fg,rgba(255,255,255,.55));--mdc-icon-size:40px;font-size:34px;font-weight:600;border-radius:6px;box-sizing:border-box}.t .ph.pa{border-radius:50%;width:80%;margin:6px auto 0}
    </style>`; }
  _savePrefs(change) {
    window.__sfStore.set("prefs", old => ({
      ...sfObject(old), ...change,
      ...(change.vw2 ? { vw2: { ...sfObject(old?.vw2), ...change.vw2 } } : {})
    }));
  }
  _closeSearch() { this._s = false; this._keep(); this._render(); }
  _sShell() {
    const r = this._root; if (r.querySelector(".q")) return;
    if (this._sv === undefined) { try { const p = window.__sfStore.get("prefs") || {}; this._sv = p.sv || "all"; this._st = p.st || "artist"; this._vw = p.vw2 && typeof p.vw2 === "object" ? p.vw2 : {}; } catch (e) { this._sv = "all"; } }
    if (!this._st || this._st === "all") this._st = "artist";   // no "All" chip any more   // remember the last service + type filter
    const T = [["artist", "Artists"], ["album", "Albums"], ["track", "Songs"], ["playlist", "Playlists"], ["station", "Stations"]];
    r.innerHTML = this._sCss() + `<ha-card class="sfs"><div class="bar"><button class="chip bk" data-back title="Back"><ha-icon icon="mdi:arrow-left"></ha-icon></button><input class="q" type="search" enterkeyhint="search" placeholder="Search artists, albums, songs…"><div id="note" style="display:none;align-items:center;gap:6px;flex:none"><button class="chip ic" data-view title="List / tiles"><ha-icon icon="mdi:view-list"></ha-icon></button><button class="chip ic" data-refresh title="Refresh"><ha-icon icon="mdi:refresh"></ha-icon></button></div></div>
      <div class="bar" id="kinds">${T.map(([k, l]) => `<button class="chip ${k === this._st ? "on" : ""}" data-k="${k}">${l}</button>`).join("")}</div><div id="row" style="display:none;align-items:center;min-height:38px;margin-bottom:10px"><div class="bar" id="svcs" style="display:none;margin:0;flex:1 1 0;min-width:0"></div></div><div id="hd" style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:600;margin:0 2px 8px"><span id="hdt"></span></div><div class="g" id="res"></div></ha-card>`;
    const q = r.querySelector(".q"); q.value = this._q || "";
    q.oninput = () => { this._rc = false; this._q = q.value; this._nav = []; clearTimeout(this._qt); this._qt = setTimeout(() => this._doSearch(), 450); };
    q.onkeydown = e => { if (e.key === "Enter") { clearTimeout(this._qt); this._doSearch(); q.blur(); } };
    const goBack = this._goBack = () => { if ((this._nav || []).length) { const tp = this._nav.pop(); this._sl = false; if (tp.direct && !this._nav.length) { this._s = false; this._keep(); this._render(); return; } this._ry = tp.from || 0; this._sRes(); }   // opened straight from the home grid: back returns there; the list behind comes back at its scroll position
      else this._closeSearch(); };
    r.querySelector("[data-back]").onclick = goBack;
    const card = r.querySelector("ha-card");   // swipe sideways (either way) = back; the card follows the finger, slides out on release and the previous view slides back in (the pop-up's own side swipe is skipped while a search is open, see tv-touchpad.js)
    if (this.isConnected) this._stopSearchTap = sfTapLayer(this, card, () => this._closeSearch());
    const swipeBack = () => {
      let x0 = null, y0 = 0, drag = false;
      const set = (dx, ms) => { card.style.transition = ms ? `transform ${ms}ms ease-out, opacity ${ms}ms ease-out` : "none"; card.style.transform = dx ? `translateX(${dx}px)` : ""; card.style.opacity = dx ? String(Math.max(.25, 1 - Math.abs(dx) / 320)) : ""; };
      const reset = () => { if (drag) set(0, 180); drag = false; x0 = null; };
      const o = { capture: true, passive: true };
      const fn = [e => { const skip = e.composedPath().some(n => n.localName === "input" || n.matches?.(".bar,.vs2")); x0 = !this._s || !sfShown(this) || e.touches.length !== 1 || skip ? null : e.touches[0].clientX; y0 = e.touches[0].clientY; drag = false; },
        e => { if (x0 == null) return; const t = e.touches[0], dx = t.clientX - x0, dy = t.clientY - y0; if (!drag && Math.abs(dx) > 12 && Math.abs(dx) > 1.5 * Math.abs(dy)) drag = true; if (drag) set(dx * .85, 0); },
        e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0, dy = Math.abs(e.changedTouches[0].clientY - y0), go = drag && this._s && Math.abs(dx) > 70 && dy < 60; x0 = null; if (!go) return reset(); drag = false; haptic(); const dir = dx < 0 ? -1 : 1; set(dir * innerWidth * .7, 140); setTimeout(() => { if (!sfShown(this) || !card.isConnected) return; goBack(); set(-dir * 36, 0); requestAnimationFrame(() => requestAnimationFrame(() => set(0, 200))); }, 140); },
        reset];
      ["touchstart", "touchmove", "touchend", "touchcancel"].forEach((n, i) => card.addEventListener(n, fn[i], o));
    };
    swipeBack();
    r.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { this._rc = false; this._st = b.dataset.k; this._savePrefs({ st: this._st }); r.querySelectorAll("[data-k]").forEach(x => x.classList.toggle("on", x === b)); if ((this._q || "").trim().length >= 1 || (this._sv && this._sv !== "all") || this._st === "station") this._doSearch(); else this._sRes(); });   // a type picked: search only that type
    let vy0 = null, vx0 = 0, vdrag = false;   // swipe down = close the search: the card follows the finger and slides away on release (also from the search field; on the result list only while it is scrolled to the top); touchstart stops here so Bubble Card's slide-to-close (on the pop-up) never sees it
    const vset = (dy, ms) => { card.style.transition = ms ? `transform ${ms}ms ease-out, opacity ${ms}ms ease-out` : "none"; card.style.transform = dy ? `translateY(${dy}px)` : ""; card.style.opacity = dy ? String(Math.max(.3, 1 - dy / 500)) : ""; };
    const gr = () => r.querySelector("#res");
    card.addEventListener("touchstart", e => { e.stopPropagation(); const p = e.composedPath(), g = gr(); vdrag = false; vy0 = e.touches.length !== 1 || p.some(n => n.classList && n.classList.contains("vs2")) || (g && p.includes(g) && g.scrollTop > 0) ? null : e.touches[0].clientY; vx0 = e.touches[0].clientX; }, { passive: true });
    card.addEventListener("touchmove", e => { if (vy0 == null) return; const t = e.touches[0], dy = t.clientY - vy0, dx = t.clientX - vx0, g = gr(); if (g && g.scrollTop > 0) { vy0 = null; if (vdrag) vset(0, 180); vdrag = false; return; } if (!vdrag && dy > 12 && dy > 1.5 * Math.abs(dx)) vdrag = true; if (vdrag) vset(Math.max(0, dy) * .9, 0); }, { passive: true });
    card.addEventListener("touchcancel", () => { if (vdrag) vset(0, 180); vdrag = false; vy0 = null; }, { passive: true });
    card.addEventListener("touchend", e => { if (vy0 == null) return; const dy = e.changedTouches[0].clientY - vy0, was = vdrag; vy0 = null; vdrag = false; if (!was) return; if (dy < 70) return vset(0, 180); haptic(); vset(innerHeight * .5, 160);
      setTimeout(() => { this._s = false; this._keep(); this._render(); const nc = r.querySelector("ha-card"); if (nc) { nc.style.transition = "none"; nc.style.opacity = "0"; nc.style.transform = "translateY(-24px)"; requestAnimationFrame(() => requestAnimationFrame(() => { nc.style.transition = "transform 200ms ease-out, opacity 200ms ease-out"; nc.style.transform = ""; nc.style.opacity = ""; setTimeout(() => { nc.style.transition = ""; }, 260); })); } }, 160); }, { passive: true });
    r.querySelector("[data-refresh]").onclick = () => this._doSearch(true);
    r.querySelector("[data-view]").onclick = () => { const g = r.querySelector("#res"); const k = this._vkey || this._st || "artist"; this._vw = this._vw || {}; this._vw = { ...this._vw, [k]: (this._vw[k] || (g && g.classList.contains("l") ? "list" : "tile")) === "list" ? "tile" : "list" }; this._savePrefs({ vw2: { [k]: this._vw[k] } }); this._sRes(); };
    this._sRes(); if (!this._q) setTimeout(() => q.focus(), 50);
    if (!this._sr && !(this._q || "").trim() && ((this._sv && this._sv !== "all") || this._st === "station")) this._doSearch();   // a service was the last source: show its library right away
    const scope = this._source;
    if (!this._pd) this._ma("providers").then(l => { if (scope !== this._source) return; const mp = (l || []).filter(p => p.type === "music" && !["library", "builtin", "ambient_sounds", "tunein"].includes(p.domain) && p.available !== false); this._pi = mp.map(p => ({ id: p.instance_id, d: p.domain, n: p.name || "" })); this._pd = [...new Set(mp.map(p => p.domain))]; if (this._sv && this._sv !== "all" && !this._pd.includes(this._sv) && !this._pi.some(x => x.id === this._sv)) this._sv = "all"; this._sRes(); }).catch(() => { this._pd = []; });
  }
  _serviceTile(t, service) {   // bind the badge, browse ID and playback URI to the same available mapping
    const sameId = m => String(m.i) === String(t.id);
    const own = t.maps.find(m => m.p === t.prov && sameId(m)) || t.maps.find(m => m.d === t.prov && sameId(m));
    const domain = own?.d || (this._pi || []).find(p => p.id === t.prov)?.d || t.prov;
    const exact = t.prov !== "library" && t.id != null && t.id !== "" && (t.prov === service || domain === service);
    const matches = t.maps.filter(m => m.available !== false && m.p && m.i != null && m.i !== "" && (m.p === service || m.d === service));
    const primary = exact && own?.available !== false ? own || matches[0] || { p: t.prov, i: t.id, d: domain } : matches[0];
    if (!primary) return null;
    return { ...t, service, id: primary.i, prov: primary.p, doms: [primary.d], maps: [primary],
      media_content_id: `${primary.p}://${t.media_content_type}/${primary.i}` };
  }
  _mk(l, kind, service) {   // MA media items -> tiles
    const art = i => [i.image, ...((i.metadata && i.metadata.images) || []).filter(m => m.type === "thumb" || m.type === "front"), i.album && i.album.image, ...((i.artists || []).map(a => a.image))].map(m => m && m.path).find(p => /^https:/.test(p || ""));   // library items often only have a local file / LAN image: fall back to the streaming provider's artwork in metadata.images
    const at = i => (!i.album_type || i.album_type === "album") && /(^|[\s\-–(])EP\)?$/i.test(i.name || "") ? "ep" : i.album_type;   // "Opiate - EP" is typed album by the provider
    if (kind === "album") {   // real albums first, then EPs / singles, then compilations, live, soundtracks and bootlegs; each group oldest first
      const rank = a => /^\d{4}[.\-]\d\d[.\-]\d\d/.test(a.name || "") ? 4 : { album: 0, ep: 1, single: 2 }[at(a)] ?? 3, when = a => (a.metadata && a.metadata.release_date) || String(a.year || "9999");
      l = [...(l || [])].sort((x, y) => rank(x) - rank(y) || when(x).localeCompare(when(y)));
    }
    let out = (l || []).filter(i => i.uri).map(i => ({ kind, id: i.item_id, prov: i.provider, at: at(i), title: i.name, sub: kind === "artist" ? "Artist" : (i.artists || []).map(a => a.name).join(", ") || (i.owner || ""),
      media_content_id: i.uri, media_content_type: kind, thumbnail: art(i), yr: i.year || "", ver: kind === "album" ? i.version || "" : "", alb: kind === "track" ? (i.album && i.album.name) || "" : "", ma: true, doms: [...new Set((i.provider_mappings || []).map(m => m.provider_domain))], maps: (i.provider_mappings || []).map(m => ({ available: m.available, p: m.provider_instance, i: m.item_id, d: m.provider_domain, l: m.in_library, u: m.url })) }));
    if (service) {
      const byUri = new Map();
      for (const t of out) {
        const v = this._serviceTile(t, service);
        if (v && (!byUri.has(v.media_content_id) || t.prov === v.prov)) byUri.set(v.media_content_id, v);
      }
      out = [...byUri.values()];
    }
    if (kind === "playlist") { const fo = this._source.cache.foreign?.ids || new Set(); for (let n = out.length - 1; n >= 0; n--) if (out[n].maps.length && out[n].maps.every(m => m.d === "apple_music" && fo.has(m.p) && (m.l || /^p\./.test(m.i || "")))) out.splice(n, 1); }   // only another person's own library playlists stay out of search; catalogue playlists (not in any library) are shown
    if (kind === "playlist") out.forEach(t => { if (/^ra\./.test(t.id || "")) t.kind = "station"; });   // Apple Music radio stations are typed playlist but hold one or two items: play on press
    out.forEach(t => { t.vers = [{ ...t }]; });   // every version of an item that gets merged below (the chip lists them)
    if (service && kind === "artist") return out;   // already deduped by provider URI, so separate artist profiles with the same name stay separate
    if (!["album", "artist", "track"].includes(kind)) return out;
    const sc = sfScore;   // preferred version: Apple Music catalog original > other cloud service > local > Apple Music upload
    const by = new Map();   // same album / artist / song from several services or editions: one tile, services + artwork merged (the badge and the service filter use them)
    out.forEach((t, n) => { const nz = x => String(x || "").toLowerCase().replace(/æ/g, "ae").replace(/[^a-z0-9]+/g, " ").trim(), k0 = nz(t.title) + "|" + nz(t.sub) + (kind === "track" ? "|" + nz(t.alb) : "") + (kind === "album" ? "|" + nz(t.ver) : "");   // another edition (2012 Mix/Master, The Remixes) is its own tile: a tap plays exactly that one
      const cid = x => (x.maps.find(m => m.d === "apple_music" && /^\d+$/.test(m.i)) || {}).i;   // two different Apple Music artists with the same name (different catalogue ids) are not merged: opening one would show both discographies
      let k = k0, o = by.get(k); if (kind === "artist" && o && cid(t) && cid(o) && cid(t) !== cid(o)) { k = k0 + "|" + cid(t); o = by.get(k); }
      if (!o) by.set(k, t); else { const w = sc(t) > sc(o) ? t : o, l = w === t ? o : t, vv = [...o.vers, ...t.vers]; w.vers = vv; w.doms = [...new Set([...o.doms, ...t.doms])]; w.maps = [...o.maps, ...t.maps]; w.thumbnail = w.thumbnail || l.thumbnail; by.set(k, w); } });   // never an upload over the original Apple Music release
    if (kind === "album") by.forEach(t => { const c = t.maps.find(m => m.d === "apple_music" && /^\d+$/.test(m.i)); if (c && /^library:/.test(t.media_content_id)) t.media_content_id = c.p + "://album/" + c.i; });   // a library entry that also maps to the catalog album: play the catalog one, not the upload
    by.forEach(t => { if (t.vers.length > 1) t.vers.sort((x, y) => sc(y) - sc(x)); });   // preferred version first: the versions sheet marks it Default
    return [...by.values()];
  }
  _svc(d) { return /^filesystem/.test(d) ? "Local" : d.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()); }
  async _artistAlbums(a) {   // a scoped tile uses a single catalog; All uses all non-local mappings and the library
    if (a.service) return this._ma("music/artists/artist_albums", { item_id: a.id, provider_instance_id_or_domain: a.prov });
    const qs = [{ item_id: a.item_id, provider_instance_id_or_domain: a.provider }, ...(a.provider_mappings || []).filter(m => !/^filesystem/.test(m.provider_domain)).map(m => ({ item_id: m.item_id, provider_instance_id_or_domain: m.provider_instance }))];
    const all = await Promise.all(qs.map(q => this._ma("music/artists/artist_albums", q).catch(() => [])));
    const seen = new Set(); return [].concat(...all.map(x => x || [])).filter(x => { const k = (x.name || "").toLowerCase() + "|" + (x.year || "") + "|" + (x.version || "").toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  }
  async _playList(uris, start, playback) {   // a list of song URIs in the queue of the MA player, from start (or the first)
    if (!uris.length) return;
    if (!playback) {
      playback = this._playScope(this._sonos() || this._c.entity);
      window.dispatchEvent(new CustomEvent("sonos-loading", { detail: { entities: [this._c.entity, this._me()].filter(Boolean) } }));
    }
    const q = ((this._h.states[this._me()] || {}).attributes || {}).active_queue;
    if (q) try { await this._ma("player_queues/play_media", { queue_id: q, media: uris, option: "replace", ...(start ? { start_item: start } : {}) }); return; } catch (e) { /* plain play below */ }
    if (!playback.active()) return;
    return this._h.callService("media_player", "play_media", { entity_id: this._me(), media_content_id: start || uris[0], media_content_type: "music" });
  }
  async _open(it) {   // album -> songs, artist -> albums (Top songs first), playlist / top songs -> songs
    const cmd = { album: "music/albums/album_tracks", artist: "music/artists/artist_albums", playlist: "music/playlists/playlist_tracks", top: "top" }[it.kind]; if (!cmd) return;
    const n = this._sn = (this._sn || 0) + 1; const gs = this._root && this._root.querySelector("#res"); this._nav = [...(this._nav || []), { title: it.title, items: null, from: gs ? gs.scrollTop : 0 }]; this._sl = true; this._sRes();   // from: where the list behind it was scrolled to
    try {
      let r;
      let tracks = [];
      if (it.kind === "artist") {
        const am = it.service ? { p: it.prov, i: it.id } : (it.maps || []).find(m => m.d === "apple_music" && /^\d+$/.test(m.i));
        [r, tracks] = await Promise.all([this._artistAlbums(it.service ? it : { item_id: it.id, provider: it.prov, provider_mappings: (it.maps || []).map(m => ({ provider_instance: m.p, item_id: m.i, provider_domain: m.d })) }),
          am ? this._ma("music/artists/top_tracks", { item_id: am.i, provider_instance_id_or_domain: am.p }).catch(() => []) : []]);
      } else if (it.kind === "top") r = it.tracks || [];
      else r = (await this._ma(cmd, { item_id: it.id, provider_instance_id_or_domain: it.prov })) || [];
      if (n !== this._sn) return;
      const k = it.kind === "artist" ? "album" : "track", nav = this._nav[this._nav.length - 1];
      nav.items = this._mk(r, k, it.service); nav.kind = k;
      if (it.kind !== "artist") {
        nav.src = it;
        if (it.kind !== "top" && (!it.service || it.doms.includes("apple_music"))) this._amLink(it).catch(() => {});
      }
      const top = (tracks || []).filter(x => x?.uri);
      const uris = it.service ? this._mk(top, "track", it.service).map(t => t.media_content_id) : top.map(x => x.uri);
      if (uris.length) nav.items.unshift({ kind: "top", title: "Top songs", sub: uris.length + " songs", thumbnail: it.thumbnail, tracks: top, uris, ma: true, service: it.service, doms: it.service ? it.doms : ["apple_music"], maps: [] });
      this._se = "";
    } catch (e) { if (n !== this._sn) return; this._nav[this._nav.length - 1].items = []; this._se = String(e.message || e); }
    this._sl = false; this._sRes();
  }
  _hist(add, del) {   // recent searches (per-user store, newest first, max 15), each {q, sv, st}; typing progress ("nir" -> "nirvana") replaces the shorter entry of the same filter
    const update = history => {
      let h = (Array.isArray(history) ? history : [])
        .map(x => typeof x === "string" ? { q: x, sv: "all", st: "artist" } : x).filter(x => x && x.q);
      const same = (x, y) => x.sv === y.sv && x.st === y.st;
      if (add) h = [add, ...h.filter(x => !(same(x, add) && add.q.toLowerCase().startsWith(x.q.toLowerCase())))].slice(0, 15);
      if (del === true) return [];
      return del ? h.filter(x => !(x.q === del.q && same(x, del))) : h;
    };
    if (add || del) window.__sfStore.set("hist", update);
    return update(window.__sfStore.get("hist"));
  }
  _hlab(e) {   // "Albums · Music" for a history entry
    const T = { artist: "Artists", album: "Albums", track: "Songs", playlist: "Playlists", station: "Stations" }, x = (this._pi || []).find(i => i.id === e.sv), d = x ? x.d : e.sv;
    const sv = e.sv === "all" ? "All" : d === "apple_music" ? "Music" : this._svc(d);
    return (T[e.st] || "") + " · " + sv;
  }
  _hgo(e) {   // run a history entry: restore its query and filter
    this._q = e.q; this._sv = e.sv || "all"; this._st = e.st || "artist"; this._rc = false; this._savePrefs({ sv: this._sv, st: this._st });
    const r = this._root, qi = r.querySelector(".q"); if (qi) { qi.value = e.q; qi.blur(); }
    r.querySelectorAll("[data-k]").forEach(x => x.classList.toggle("on", x.dataset.k === this._st));
    return this._doSearch();
  }
  async _doSearch(force) {
    this._rc = false;
    const scope = this._source, cache = scope.cache;
    const service = this._sv && this._sv !== "all" ? this._sv : "", providerArgs = service ? { providers: [service] } : {}, type = this._st;
    const q = (this._q || "").trim(), n = this._sn = (this._sn || 0) + 1, dn = this._dn = (this._dn || 0) + 1;   // dn: only a newer search makes this one stale; opening an artist / album (bumps _sn) must not throw a running refresh away
    if (type === "station") {   // Apple Music radio stations live in the provider's "Radio Stations" folder (browse), not in search
      this._sl = true; this._sRes();
      try {
        let stations = [];
        if (!service || service === "apple_music" || this._pi?.some(p => p.id === service && p.d === "apple_music")) {
          const fo = await this._foreign(scope);
          const ap = ((await this._ma("providers", undefined, scope)) || []).find(x => x.domain === "apple_music" && x.available !== false && !fo.has(x.instance_id) && (!service || service === x.domain || service === x.instance_id));
          if (ap) {
            const C = cache.stationsByProvider ||= {};
            stations = C[ap.instance_id] ||= ((await this._ma("music/browse", { path: ap.instance_id + "://stations" }, scope)) || []).filter(x => x.uri && x.media_type !== "folder");
          }
        }
        const [rad, lib] = q.length >= 2 ? await Promise.all([this._ma("music/search", { search_query: q, media_types: ["radio"], limit: 40, ...providerArgs }).then(x => (x && x.radio) || []).catch(() => []), this._radLib()]) : [[], new Map()];   // radio stations (TuneIn, Radio Browser ...) come from the normal search
        if (dn !== this._dn) return;
        const ql = q.toLowerCase();
        const radio = this._mk(rad, "radio", service).map(t => ({ ...t, kind: "station", radio: true, lib: t.maps.map(m => lib.get(m.p + "|" + m.i)).find(Boolean) || null, sub: "Radio · " + [...new Set(t.doms.map(d => d === "tunein" ? "TuneIn" : this._svc(d)))].join(", ") }));
        this._sr = [...radio, ...this._mk(stations.filter(x => !ql || (x.name || "").toLowerCase().includes(ql)), "playlist", service).map(t => ({ ...t, kind: "station", sub: "Apple Music station", doms: ["apple_music"] }))]; this._se = ""; if (n === this._sn) this._nav = []; this._fresh = false;
      } catch (e) { if (dn !== this._dn) return; this._sr = []; this._se = String(e.message || e); }
      this._sl = false; this._sRes(); return;
    }
    if (q.length < 2 && service) {   // service chosen: its library (one letter filters it by first letter)
      const kind = ["album", "track", "playlist"].includes(type) ? type : "artist";
      this._sl = true; this._sRes();
      try {
        const C = cache.library ||= {};   // the library list is the same for every letter typed: keep it a minute
        if (!C[kind] || Date.now() - C[kind].t > 60000) C[kind] = { t: Date.now(), l: (await this._ma("music/" + kind + "s/library_items", { limit: 3000, order_by: "name" })) || [] };
        if (dn !== this._dn) return; this._sr = this._mk(C[kind].l, kind, service);
        if (q.length === 1) { const nz = x => String(x || "").toLowerCase().replace(/^the\s+/, ""), c = q.toLowerCase(); this._sr = this._sr.filter(t => nz(t.title).startsWith(c) || String(t.title || "").toLowerCase().startsWith(c)); }   // one letter = names starting with it
        this._se = ""; if (n === this._sn) this._nav = []; this._fresh = false;
      }
      catch (e) { if (dn !== this._dn) return; this._sr = []; this._se = String(e.message || e); }
      this._sl = false; this._sRes(); return;
    }
    if (q.length < 1) { this._sr = null; this._sl = false; this._se = ""; this._nav = []; this._fresh = false; this._sRes(); return; }
    this._sl = true; this._sRes();
    try {
      const mediaTypes = type && type !== "all" ? (type === "album" ? ["album", "artist"] : [type]) : ["artist", "album", "track", "playlist"];
      const withLibrary = service && mediaTypes.includes("artist");
      const providers = withLibrary ? { providers: [service, "library"] } : providerArgs;
      // MA caches provider searches (Apple Music: @use_cache keyed on the args), so Refresh sends a limit that differs from earlier ones = fresh search; Apple itself caps at 25 per type
      const r = (await this._ma("music/search", { search_query: q, media_types: mediaTypes, limit: (service ? 100 : 40) + (force ? 1 + Math.floor(Math.random() * 900) : 0), ...providers })) || {};
      if (dn !== this._dn) return;
      const ql = q.toLowerCase(), exactName = name => String(name || "").trim().toLowerCase() === ql;
      if (withLibrary && r.artists) {   // a catalog search can omit familiar artists linked in the library; _mk keeps only the selected service's mappings
        const known = x => x.provider === "library" && exactName(x.name);
        r.artists = [...r.artists].sort((a, b) => Number(known(b)) - Number(known(a)));
      }
      // an album search only matches album titles ("Nirvana" misses "Bleach", Apple caps results at 25): also pull the full discography of the artists that match the query
      if (!type || type === "all" || type === "album") {
        const artists = service ? this._mk(r.artists, "artist", service) : r.artists || [];
        const exact = service ? artists.filter(x => exactName(x.title)) : [];
        // Give same-name artists a chance to surface their albums while keeping the number of lookups bounded.
        const top = exact.length ? exact.slice(0, 5) : artists.filter(x => { const nm = (x.title || x.name || "").toLowerCase(); return nm && (nm.includes(ql) || ql.includes(nm)); }).slice(0, 2);
        const extra = [].concat(...await Promise.all(top.map(x => this._artistAlbums(x).catch(() => []))));
        const have = new Set((r.albums || []).map(x => (x.name || "").toLowerCase() + "|" + (x.year || "") + "|" + (x.version || "").toLowerCase()));
        r.albums = [...(r.albums || []), ...(service ? extra : extra.filter(x => { const k = (x.name || "").toLowerCase() + "|" + (x.year || "") + "|" + (x.version || "").toLowerCase(); if (have.has(k)) return false; have.add(k); return true; }))];
      }
      if (type === "album") r.artists = [];
      if (dn !== this._dn) return;
      this._hist({ q, sv: service || "all", st: type || "artist" }); this._fresh = !!force; this._sr = [...this._mk(r.artists, "artist", service), ...this._mk(r.albums, "album", service), ...this._mk(r.tracks, "track", service), ...this._mk(r.playlists, "playlist", service)]; this._se = ""; if (n === this._sn) this._nav = [];   // drilled into an artist / album meanwhile: stay there, the list behind it is updated
    } catch (e) { if (dn !== this._dn) return; this._sr = []; this._se = String(e.message || e); }
    if (n === this._sn) this._sl = false; this._sRes();
  }
  async _radLib() {   // radio stations in the Music Assistant library (= the Radio tab): "<provider instance>|<provider item id>" -> library item id
    const cache = this._source.cache;
    if (!cache.radios) cache.radios = this._ma("music/radios/library_items", { limit: 500 }).then(l => { const m = new Map(); (l || []).forEach(i => (i.provider_mappings || []).forEach(x => m.set(x.provider_instance + "|" + x.item_id, i.item_id))); return m; }).catch(() => { cache.radios = null; return new Map(); });
    return cache.radios;
  }
  async _favRadio(it, tile) {   // heart on a searched radio station: add it to the Music Assistant library + favourites (shows under Radio and Favorites); tap again = remove it
    const scope = this._source, fv = tile.querySelector(".fv"); if (!fv || fv.classList.contains("busy")) return; fv.classList.add("busy");
    try {
      if (it.lib) { await this._ma("music/library/remove_item", { media_type: "radio", library_item_id: it.lib }); it.lib = null; }
      else { const r = await this._ma("music/library/add_item", { item: it.media_content_id }); it.lib = (r && r.item_id) || null; if (r && r.uri) await this._ma("music/favorites/add_item", { item: r.uri }, scope).catch(() => {}); }
    } catch (e) { /* keep the old state */ }
    if (scope !== this._source) return;
    scope.cache.radios = null;
    const g = this._root.querySelector("#res"), top = g && g.scrollTop; this._sRes(); if (g) g.scrollTop = top;
    (SonosFavorites._all || new Set()).forEach(c => { if (c._root && (c._c.mass || c._c.mass_entity)) c._load(); });   // the home grids (Radio / Favorites tabs) pick it up
  }
  async _refreshTile(it, tile) {   // mouse: refresh button on a tile; reuses the versions-sheet refresh, keeps running if you navigate away
    const rf = tile.querySelector(".rf"), sm = tile.querySelector("small"), txt = sm && sm.textContent; if (rf) rf.classList.add("busy");
    try { await this._refreshArt(it, tile); } finally { if (rf) rf.classList.remove("busy"); if (sm && sm.isConnected) sm.textContent = txt; }
  }
  async _refreshArt(it, row) {   // force Music Assistant to re-fetch the cover of this album / artist, then show the new one
    const scope = this._source;
    const set = t => { const sm = row.querySelector("small"); if (sm) sm.textContent = t; }, uri = it.prov === "library" ? `library://${it.kind}/${it.id}` : it.media_content_id;
    set("Refreshing…");
    try { await this._ma("metadata/update_metadata", { item: uri, force_refresh: true }, scope); } catch (e) { /* MA keeps working after the HA call times out: read the result below */ }
    try {
      const r = await this._ma("music/item_by_uri", { uri }, scope), u = [r.image, ...((r.metadata && r.metadata.images) || []), r.album && r.album.image].map(m => m && m.path).find(q => /^https:/.test(q || ""));
      if (scope !== this._source) return;
      scope.cache.library = {};
      if (!u) return set("No artwork found");
      it.thumbnail = u; (it.vers || []).forEach(v => { v.thumbnail = u; });
      const g = this._root.querySelector("#res"), top = g && g.scrollTop; this._sRes(); if (g) g.scrollTop = top;
      set("Done");
      setTimeout(() => { const o = this._root.querySelector(".vs2"); if (o) o.remove(); }, 600);
    } catch (e) { set("Failed: " + String(e.message || e).slice(0, 60)); }
  }
  _showItemMenu(card, menu) {
    this._closeItemMenu?.();
    card.appendChild(menu);
    const stop = sfTapLayer(this, menu.querySelector(".vp"), () => this._closeItemMenu());
    this._closeItemMenu = () => { stop(); menu.remove(); this._closeItemMenu = null; };
  }
  _vsheet(it) {   // every version of a merged item (Local, Apple Music, an upload, ...): tap one to open / play exactly that one
    const c = this._root.querySelector(".sfs"); if (!c) return;
    const esc = sfQ, lab = v => [...new Set((v.maps || []).map(m => /^filesystem/.test(m.d) ? "Local" : m.d === "apple_music" ? (/^l\./.test(m.i) ? "Apple Music (upload)" : "Apple Music") : this._svc(m.d)))].join(" + ") || "Version";
    const el = document.createElement("div"); el.className = "vs2";
    el.innerHTML = `<div class="vp"><div class="vh"><span>${esc(it.title)}</span><button class="chip ic" data-x><ha-icon icon="mdi:close"></ha-icon></button></div>` + ((it.vers || []).length > 1 ? it.vers : []).map((v, n) => `<div class="vr" data-n="${n}"><div class="vl"><b>${esc(lab(v))}${n === 0 ? '<em class="df">Default</em>' : ""}</b><small>${esc([v.sub !== "Artist" ? v.sub : "", v.yr, v.at && v.at !== "album" ? v.at : ""].filter(Boolean).join(" · "))}</small></div><b class="p" data-pp="${n}"><ha-icon icon="mdi:play"></ha-icon></b></div>`).join("") + (["album", "artist"].includes(it.kind) ? `<div class="vr" data-rf><div class="vl"><b>Refresh artwork</b><small>Fetch the cover again in Music Assistant</small></div><ha-icon icon="mdi:refresh"></ha-icon></div>` : "") + "</div>";
    el.onclick = ev => {
      const x = ev.target.closest("[data-x]"), r = ev.target.closest(".vr");
      if (r && r.hasAttribute("data-rf")) { haptic(); return this._refreshArt(it, r); }
      if (x || !r) { if (x) this._closeItemMenu(); return; }
      const v = it.vers[+r.dataset.n]; haptic(); this._closeItemMenu();
      if (ev.target.closest("[data-pp]") || v.kind === "track" || v.kind === "station") this._play(v); else this._open(v);
    };
    this._showItemMenu(c, el);
  }
  _pmenu(it) {   // Music Assistant play options for one item: the same five as the Music Assistant app (play / play next / add, keeping or replacing the queue)
    const c = this._root.querySelector(".sfs") || this._root.querySelector("ha-card"); if (!c) return;
    const O = [["play", "mdi:play-circle-outline", "Play now (keep queue)"], ["next", "mdi:skip-next-circle-outline", "Play next (keep queue)"], ["add", "mdi:playlist-plus", "Add to the queue"], ["replace", "mdi:play-circle-outline", "Play now (replace queue)"], ["replace_next", "mdi:skip-next-circle-outline", "Play next (replace queue)"]];
    const el = document.createElement("div"); el.className = "vs2";
    el.innerHTML = `<div class="vp"><div class="vh"><span>${sfQ(it.title)}</span><button class="chip ic" data-x><ha-icon icon="mdi:close"></ha-icon></button></div>` + O.map(([o, i, t]) => `<div class="vr" data-o="${o}"><ha-icon icon="${i}"></ha-icon><div class="vl"><b>${t}</b></div>${o === "replace" ? `<ha-icon icon="mdi:check"></ha-icon>` : ""}</div>`).join("") + `</div>`;   // the check marks what a plain tap does
    el.onclick = ev => {
      const x = ev.target.closest("[data-x]"), r = ev.target.closest(".vr");
      if (x || !r) { if (x) this._closeItemMenu(); return; }
      haptic(); this._closeItemMenu(); this._enq(it, r.dataset.o);
    };
    this._showItemMenu(c, el);
  }
  async _enq(it, option) {   // play an item through the queue of the Music Assistant player with one of its enqueue options
    const toast = message => this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message }, bubbles: true, composed: true }));
    const q = ((this._h.states[this._me()] || {}).attributes || {}).active_queue;
    if (!q) return toast("This player has no Music Assistant queue yet: start something first.");
    if (option === "play" || option === "replace") this._playScope(this._sonos() || this._c.entity);
    try {
      await this._ma("player_queues/play_media", { queue_id: q, media: [it.media_content_id], option });
      if (option === "add") toast("Added to the queue"); else if (option === "next" || option === "replace_next") toast("Plays next");
    } catch (e) { toast("Music Assistant could not do that: " + (e.message || e.code || e)); }
  }
  _sigS() {   // full search window open / closed: the pop-up's player gets compact and the TTS bar hides (sonos-loading, tts-pill listen)
    const open = !!this._s, P = window.__sfPop(this), S = window.__sfSearch || (window.__sfSearch = new Set());
    if (!P || this._sgo === open) return; this._sgo = open;
    if (open) S.add(P); else S.delete(P);
    window.dispatchEvent(new CustomEvent("sonos-search"));
  }
  _keep() { if (!this._sl) SonosFavorites._mem = { key: this._ck(), _s: this._s, _q: this._q, _st: this._st, _sr: this._sr, _nav: this._nav, _se: this._se, _fresh: this._fresh }; }   // search state survives closing / reopening the pop-up
  _mq(g) {   // album, EP and single names: one line; a name that does not fit slides to its end and back (after the tiles have a size)
    requestAnimationFrame(() => g.querySelectorAll("span.mq:not([data-m])").forEach(s => {
      if (!s.clientWidth) return; s.dataset.m = "1"; const cs = getComputedStyle(s), room = s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), over = s.firstElementChild.offsetWidth - room;
      if (over > 1) { s.style.setProperty("--d", -Math.ceil(over) + "px"); s.style.setProperty("--t", Math.max(5, over / 25 / 0.32).toFixed(1) + "s"); s.classList.add("run"); }   // 25 px a second each way; 32 % of a cycle per way, the rest waits at the ends
    }));
  }
  _sRes() {
    this._keep();
    const g = this._root.querySelector("#res"); if (!g) return;
    const top = (this._nav || [])[(this._nav || []).length - 1], src = top ? (top.items || []) : (this._sr || []);
    const dir = !!(top && (this._nav[0] || {}).direct), dq = this._root.querySelector(".q"); if (dq) dq.style.display = dir ? "none" : "";   // opened straight from the home grid: no search field, just back + the songs
    const nb = this._root.querySelector("#note"); if (nb) { nb.style.marginLeft = dir ? "auto" : ""; nb.style.display = top || this._sr ? "flex" : "none"; const rf = nb.querySelector("[data-refresh]"); if (rf) rf.style.display = top ? "none" : ""; }   // view toggle + icon-only refresh (MA caches provider searches; Refresh forces a new one)
    const hd = this._root.querySelector("#hd"), hdt = this._root.querySelector("#hdt"); if (hdt) hdt.textContent = top ? top.title : ""; if (hd) hd.style.display = top ? "flex" : "none";
    const kb = this._root.querySelector("#kinds"); if (kb) kb.style.display = top ? "none" : "";
    const k = top ? "all" : (this._st || "artist"); let sv = dir ? "all" : this._sv || "all";
    const doms = [...new Set([...(this._pd || []), ...src.flatMap(i => i.doms || [])])].sort();   // services known from Music Assistant, so the filter can be set before searching
    const sb = this._root.querySelector("#svcs"); if (sb) { sb.style.display = !dir && doms.length > 1 ? "" : "none"; const rw = this._root.querySelector("#row"); if (rw) rw.style.display = !dir && doms.length > 1 ? "flex" : "none"; const keys = ["all"];   // one chip per service (Apple Music accounts are one combined "Music")
      doms.forEach(d => keys.push(d));
      if (!top && this._pd && !keys.includes(sv) && !this._pi?.some(p => p.id === sv)) { this._sv = sv = "all"; this._savePrefs({ sv }); }
      const lab = d => d === "apple_music" ? `<ha-icon icon="mdi:apple"></ha-icon>Music` : sfQ(this._svc(d));
      sb.innerHTML = keys.map(d => `<button class="chip ${d === sv ? "on" : ""}" data-v="${sfQ(d)}">${d === "all" ? "All" : lab(d)}</button>`).join("") + `<button class="chip ${this._rc ? "on" : ""}" data-rc><ha-icon icon="mdi:history"></ha-icon>Recent</button>`;
      sb.querySelector("[data-rc]").onclick = () => { haptic(); this._rc = !this._rc; if (this._rc) this._nav = []; this._sRes(); };   // opened from inside an album/artist: leave it first (the history list only shows at the top level)   // Recent chip: just the recent searches
      sb.querySelectorAll("[data-v]").forEach(b => b.onclick = () => {
        this._sv = b.dataset.v;
        this._savePrefs({ sv: this._sv });
        this._nav = [];
        this._doSearch();
      }); }
    const nb2 = this._root.querySelector("#note");   // the list / refresh icons live on the line of the title when drilled into an artist / album, else on the service chip row, else beside the search field
    const chips = doms.length > 1, sb3 = this._root.querySelector("#svcs"); if (sb3) 
    if (nb2) { const rw2 = this._root.querySelector("#row"), host = top ? hd : chips ? rw2 : this._root.querySelector(".sfs > .bar"); if (nb2.parentNode !== host) host.appendChild(nb2); nb2.style.cssText = `display:${top || this._sr ? "flex" : "none"};align-items:center;gap:6px;flex:none;` + (!top && chips ? "margin-left:6px" : ""); }
   
        const list = src.filter(i => (k === "all" || i.kind === k || (k === "playlist" && i.kind === "station")) && (sv === "all" || (i.doms || []).includes(sv) || (i.maps || []).some(m => m.p === sv)));
    const GI = i => i.kind !== "album" ? 0 : ["album", "ep", "single"].indexOf(i.at) + 1 || 4;   // GI keeps the Albums / EPs / Singles groups together
    if (sv === "all" && !top) list.sort((x, y) => GI(x) - GI(y) || sfScore(y) - sfScore(x));   // All services: preferred source first (stable, so the rest keeps its order)
    if (this._sl) { g.innerHTML = `<div class="e">Loading…</div>`; return; }
    if (!top && (this._rc || (!list.length && !this._sr && !(this._q || "").trim()))) {   // nothing typed yet, or the Recent chip: the recent queries
      const h = this._hist();
      if (this._rc && !h.length) { g.innerHTML = `<div class="e">No recent searches yet</div>`; return; }
      if (h.length) {
        const esc2 = sfQ;
        g.innerHTML = `<div class="hh"><span>Recent searches</span><b data-hc>Clear</b></div>` + h.map((x, n) => `<div class="hr" data-hn="${n}"><ha-icon icon="mdi:history"></ha-icon><span>${esc2(x.q)}<small>${esc2(this._hlab(x))}</small></span><ha-icon class="hx" icon="mdi:close" data-hd="${n}"></ha-icon></div>`).join("");
        g.onclick = ev => {
          if (ev.target.closest("[data-hc]")) { haptic(); this._hist(null, true); return this._sRes(); }
          const r2 = ev.target.closest(".hr"); if (!r2) return; const e = h[+r2.dataset.hn]; haptic();
          if (ev.target.closest("[data-hd]")) { this._hist(null, e); return this._sRes(); }
          this._hgo(e);
        };
        return;
      }
    }
    if (!list.length) { g.innerHTML = `<div class="e">${sfQ(this._se) || (top || this._sr ? "No results" : "")}</div>`; return; }
    const esc = sfQ;
    const num = !!(top && top.src && top.kind === "track");   // opened album / playlist: songs get their number
    if (num) list.unshift({ kind: "playall", title: "Play now", sub: (top.src.kind === "playlist" ? "Whole playlist" : top.src.kind === "top" ? "All top songs" : "Whole album") + " · " + list.length + " songs", src: top.src });   // first row of an opened album / playlist: play the whole thing
    const allT = list.every(it => it.kind === "track" || it.kind === "playall"), vkey = this._vkey = allT ? "track" : (this._st || "artist"), vk = (this._vw || {})[vkey], lv = vk ? vk === "list" : allT;   // each kind of list keeps its own choice (songs / artists / albums / playlists / stations; saved as vw2). Defaults: songs list, the rest tiles
    g.classList.toggle("l", lv); g.classList.toggle("s", lv && allT); g.classList.toggle("n", num && lv && allT);
    const vb = this._root.querySelector("[data-view] ha-icon"); if (vb) vb.setAttribute("icon", lv ? "mdi:view-grid" : "mdi:view-list");
    const GN = it => it.kind === "top" ? "Top songs" : it.kind !== "album" ? "" : ({ album: "Albums", ep: "EPs", single: "Singles" }[it.at] || "Live, compilations & more"), BD = { ep: "EP", single: "Single", live: "Live", compilation: "Compilation", soundtrack: "Soundtrack" };
    const PM = it => it.ma && ["track", "station", "album", "playlist"].includes(it.kind);   // Music Assistant items that have the play options menu (play now / next / add, keep or replace the queue)
    const SP = { track: 1, station: 1, playall: 1 };   // play on a single press
    const ICON = { top: "mdi:playlist-star", playall: "mdi:play-circle-outline", artist: "mdi:account-music", album: "mdi:album", playlist: "mdi:playlist-music", station: "mdi:radio-tower" };
    const SI = d => /^filesystem/.test(d) ? "mdi:harddisk" : d === "apple_music" ? "mdi:apple" : "mdi:music-box-multiple", SRC = it => (it.vers || []).length > 1 ? `<i class="sv" title="Versions">${[...new Set([...it.doms].sort((a, b) => /^filesystem/.test(b) - /^filesystem/.test(a)).map(SI))].map(c => `<ha-icon icon="${c}"></ha-icon>`).join("")}<b>${it.vers.length}</b></i>` : "";   // merged from several versions / sources: chip with their icons + count, tap = list them
    let th; const tile = (it, i) => (GN(it) && (i === 0 || GN(list[i - 1]) !== GN(it)) ? `<div class="h">${GN(it)}</div>` : "") + `<div class="t ${it.kind === "artist" ? "a" : ""}${SP[it.kind] ? " sp" : ""}${it.kind === "playall" ? " pl" : ""}${PM(it) ? " pm" : ""}" data-i="${i}">${num && it.kind === "track" ? `<i class="no">${i}</i><i class="eq"><b></b><b></b><b></b></i>` : ""}${(th = window.__sfca(it)) && (th = window.yadashArt(th, 300)) && !(window.__sfbad && window.__sfbad.has(th)) ? `<img src="${sfQ(th)}" alt="" style="${window.__sfbg(it.title)}" decoding="async" onerror="__sfie(this)">` : window.__sfph(it.kind, it.title, ICON[it.kind])}${it.kind === "album" && BD[it.at] ? `<i class="bd">${BD[it.at]}</i>` : ""}${SRC(it)}${sfTag(it, this._c, this._source.cache.domains)}${it.ma && ["album", "artist", "playlist"].includes(it.kind) ? `<b class="rf" title="Refresh artwork"><ha-icon icon="mdi:refresh"></ha-icon></b>` : ""}${it.radio ? `<b class="fv${it.lib ? " on" : ""}" title="${it.lib ? "Remove from Radio" : "Add to Radio"}"><ha-icon icon="mdi:heart${it.lib ? "" : "-outline"}"></ha-icon></b>` : ""}${PM(it) ? `<b class="po" title="Play options"><ha-icon icon="mdi:dots-vertical"></ha-icon></b>` : ""}${it.kind === "album" ? `<span class="mq"><i>${esc(it.title)}${it.ver ? " – " + esc(it.ver) : ""}${it.yr ? " (" + esc(String(it.yr)) + ")" : ""}</i></span>` : `<span>${esc(it.title)}</span>`}<small>${esc(it.sub)}</small><b class="p" data-p="${i}"><ha-icon icon="mdi:play"></ha-icon></b></div>`;
    const CH = 60; let shown = Math.min(CH, list.length);   // big lists render in chunks of 60 as you scroll
    const ry = this._ry || 0; this._ry = 0; if (ry) shown = Math.min(list.length, Math.max(shown, Math.ceil(ry / 40) + CH));   // restoring a scroll position (back from an artist / album): render the list far enough down first (a tile row is >= 40 px per tile)
    g.innerHTML = list.slice(0, shown).map(tile).join(""); g.scrollTop = ry;
    this._pl = num ? { g, list } : null; this._plk = null; this._mark();   // show_playing
    g.onscroll = () => {
      if (g._lc) g._lc();   // scrolling cancels a pending long press
      SonosFavorites._scr = Date.now();
      if (shown < list.length && g.scrollTop + g.clientHeight > g.scrollHeight - 500) { const to = Math.min(list.length, shown + CH); g.insertAdjacentHTML("beforeend", list.slice(shown, to).map((it, o) => tile(it, shown + o)).join("")); shown = to; this._plk = null; this._mark(); this._fillArt(g, list, true); this._mq(g); }
    };
    this._fillArt(g, list); this._mq(g);
    let lt = null, lx = 0, ly = 0;   // long press on a merged item = list all its versions
    const lc = g._lc = () => { clearTimeout(lt); lt = null; };
    g.onpointerdown = ev => { const b = ev.target.closest && ev.target.closest(".t"), it = b && list[+b.dataset.i]; lc(); if (!it || !it.ma) return; const vs = ["album", "artist"].includes(it.kind) || (it.vers || []).length > 1; if (!vs && !["track", "station", "playlist"].includes(it.kind)) return; lx = ev.clientX; ly = ev.clientY;   // merged item / album / artist: its versions; a song, station or playlist: the play options
      lt = setTimeout(() => { lt = null; g._lp = Date.now(); haptic(); vs ? this._vsheet(it) : this._pmenu(it); }, 450); };
    g.onpointermove = ev => { if (lt && Math.hypot(ev.clientX - lx, ev.clientY - ly) > 10) lc(); };
    g.onpointerup = g.onpointercancel = g.onpointerleave = lc; g.oncontextmenu = ev => ev.preventDefault();
    g.onclick = ev => {
      if (g._lp && Date.now() - g._lp < 700) { g._lp = 0; return; }   // the click that ends a long press
      const b = ev.target.closest && ev.target.closest(".t"); if (!b) return;
      const it = list[+b.dataset.i], play = ev.target.closest(".p");
      if (ev.target.closest(".po")) { haptic(); return this._pmenu(it); }
      if (ev.target.closest(".sv")) { haptic(); return this._vsheet(it); }
      if (ev.target.closest(".rf")) { haptic(); return this._refreshTile(it, b); }
      if (ev.target.closest(".fv")) { haptic(); return this._favRadio(it, b); }
      haptic(); if (it.kind === "playall") this._play(it.src); else if (play || it.kind === "track" || it.kind === "station") this._play(it, num && it.kind === "track" ? { src: top.src, list } : undefined); else this._open(it);   // play chip / song / station = play now; album, artist, playlist = open
    };
  }
  _render() {
    if (!this._restored) { this._restored = true; const m = SonosFavorites._mem; if (m?.key === this._ck()) { const { key, ...state } = m; Object.assign(this, state); } }
    this._sigS();
    if (this._s) return this._sShell();
    this._stopSearchTap?.(); this._stopSearchTap = null;
    this._closeItemMenu?.();
    const r = this._root, items = this._items || [];
    if (this._f === "all" && (this._groups || []).length) this._f = this._groups[0];   // no "All" chip any more
    if ((this._groups || []).length && !this._groups.includes(this._f)) this._f = this._groups[0];   // a remembered chip that is not there (any more): the first one, not an empty list
    if ((this._groups || []).length > 1 && !items.some((i) => i.group === this._f)) this._f = this._groups.find((g) => items.some((i) => i.group === g)) || this._f;   // the chip has nothing: the first one that has
    const shown = this._f === "all" ? items : items.filter(i => i.group === this._f);
    const chips = (this._groups || []).map(g => `<button class="chip ${g === this._f ? "on" : ""}" data-g="${sfQ(g)}">${sfQ(g.replace(/^MA /, ""))}</button>`).join("");
    const sq = this._me() ? `<button class="sbar" data-search><ha-icon icon="mdi:magnify"></ha-icon><span class="${(this._q || "").trim() ? "" : "ph0"}">${String((this._q || "").trim() || "Search").replace(/[<&]/g, c => c === "<" ? "&lt;" : "&amp;")}</span></button>` : "";   // shows the latest query, opens the full search
    const cont = it => !!it.sonos_list || (it.ma || (it = it.ma_it)) && it.ma && /^[^:]+:\/\/(album|playlist)\/(?!ra\.)/.test(it.media_content_id || "");   // opens a view; everything else plays on tap and gets a big play button
    const pm = it => it.ma && ["track", "station", "album", "playlist"].includes(it.kind);   // Music Assistant items with the play options menu
    const tiles = shown.map((it, i) => { const im = this._img(it); return `<button class="t" data-i="${items.indexOf(it)}">${im}${!cont(it) && /<img/.test(im) ? `<b class="pl"><ha-icon icon="mdi:play"></ha-icon></b>` : ""}${cont(it) ? `<b class="p"><ha-icon icon="mdi:play"></ha-icon></b>` : ""}${/<img/.test(im) || /class="ph/.test(im) ? sfTag(it, this._c, this._source.cache.domains) : ""}${pm(it) ? `<b class="po" title="Play options"><ha-icon icon="mdi:dots-vertical"></ha-icon></b>` : ""}<span>${sfQ(this._name(it))}</span></button>`; }).join("");
    const og = r.querySelector(".g"), gs = og ? og.style.cssText : "", gst = og && og.dataset.f === String(this._f) ? og.scrollTop : 0;   // the list keeps its fitted size over a re-render (no frame at full length)
    r.innerHTML = `<style>
      ha-card{padding:12px;position:relative}.t .po{position:absolute;right:5px;top:5px;width:30px;height:30px;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;display:flex;align-items:center;justify-content:center;--mdc-icon-size:18px;backdrop-filter:var(--yadash-lite-blur,blur(4px));z-index:2}.vs2{position:absolute;inset:0;z-index:5;display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;background:rgba(0,0,0,.3);backdrop-filter:var(--yadash-lite-blur,blur(5px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(5px));border-radius:inherit}.vp{width:100%;max-height:100%;overflow-y:auto;box-sizing:border-box;padding:12px;border-radius:16px;background:var(--card-background-color,#1c1c1c);box-shadow:0 8px 24px rgba(0,0,0,.5)}.vh{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:16px;font-weight:600;margin-bottom:10px}.vh span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.vr{display:flex;align-items:center;gap:10px;padding:10px 12px;margin-bottom:6px;border-radius:12px;background:var(--secondary-background-color);cursor:pointer}.vl{flex:1;min-width:0;display:flex;flex-direction:column}.vl small{opacity:.65;font-size:12px}.vr>ha-icon{flex:none;--mdc-icon-size:22px}:host([noborder]) ha-card{border:none;box-shadow:none}.bar{display:flex;gap:8px;align-items:center;margin-bottom:10px;flex-wrap:wrap}
      .chip{border:0;border-radius:16px;padding:6px 12px;background:var(--glass-control-fill,var(--secondary-background-color));box-shadow:var(--glass-control-rim,none);color:var(--primary-text-color);font:inherit;font-size:13px;cursor:pointer}
      .chip.on{background:var(--primary-color);color:#fff;box-shadow:none}.bar.fl .chip{flex:1 1 auto;min-width:0;justify-content:center;padding:0 4px;height:32px;white-space:nowrap;overflow:hidden}
      .sbar{display:flex;align-items:center;gap:6px;width:100%;height:32px;box-sizing:border-box;border:0;border-radius:16px;padding:0 12px;margin-bottom:10px;background:var(--glass-control-fill,var(--secondary-background-color));box-shadow:var(--glass-control-rim,none);color:var(--primary-text-color);font:inherit;font-size:13px;cursor:pointer;text-align:left}
      .sbar ha-icon{--mdc-icon-size:18px}.sbar span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sbar .ph0{opacity:.55}
      .g{max-height:300px;overflow-y:auto;overscroll-behavior:contain;display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px}
      .t{border:0;padding:0;background:var(--secondary-background-color);border-radius:10px;overflow:hidden;color:var(--primary-text-color);font:inherit;font-size:12px;cursor:pointer;text-align:left;min-height:92px;position:relative;display:flex;flex-direction:column;justify-content:flex-start;align-items:stretch;padding-bottom:6px}
      .t:not(:has(img,.ph)){justify-content:center}
      .t img{width:100%;aspect-ratio:1;object-fit:cover;display:block}
      .t{container-type:inline-size}.sb{position:absolute;left:5px;top:calc(100cqi - 23px);max-width:calc(100% - 10px);box-sizing:border-box;height:18px;padding:0 7px;border-radius:9px;display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:600 10px/18px var(--paper-font-body1_-_font-family,system-ui,sans-serif);font-style:normal;letter-spacing:.2px;background:rgba(0,0,0,.55);color:#fff;backdrop-filter:var(--yadash-lite-blur,blur(4px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(4px));pointer-events:none;z-index:1}.t.a .sb{left:calc(10cqi + 2px);top:calc(80cqi - 16px);max-width:80%}.g.l .t .sb{left:4px;top:auto;bottom:3px;max-width:48px;height:14px;padding:0 4px;font-size:8px;line-height:14px}.g.l.s .t .sb{display:none}   /* source tag: bottom-left of the cover */
      .t .ph{width:100%;aspect-ratio:1;flex:none;display:flex;align-items:center;justify-content:center;color:var(--sonos-ph-fg,rgba(255,255,255,.55));--mdc-icon-size:40px;box-sizing:border-box}   /* placeholder for a missing / failed cover: same square as a cover */
      .t span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;padding:4px 6px 0;line-height:1.2;min-height:2.4em;box-sizing:content-box}
      .t .p{position:absolute;right:6px;top:6px;width:40px;height:40px;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;display:flex;align-items:center;justify-content:center;--mdc-icon-size:26px;backdrop-filter:var(--yadash-lite-blur,blur(4px))}
      .t .pl{position:absolute;left:0;right:0;top:0;aspect-ratio:1;display:flex;align-items:center;justify-content:center;pointer-events:none}.t .pl ha-icon{--mdc-icon-size:30px;padding:9px;border-radius:50%;background:rgba(0,0,0,.35);color:rgba(255,255,255,.92)}
      .t:active{opacity:.6}.e{opacity:.6;padding:8px}
    </style><ha-card><div class="bar fl" style="flex-wrap:nowrap;gap:6px">${chips}</div>${sq}
      <div class="g">${tiles || `<div class="e">${this._items ? sfQ(/not support|not_supported|browse/i.test(this._err || "") ? "Browsing is not available for this player" : (this._err || "No favorites")) : "Loading…"}</div>`}</div></ha-card>`;
    r.querySelectorAll("[data-search]").forEach(b => b.onclick = () => { if ((this._nav || [])[0] && this._nav[0].direct) this._nav = []; this._s = true; this._render(); const q = this._root.querySelector(".q"); if (q) { q.focus(); q.select(); } });   // focus inside the tap so iOS opens the keyboard
    { const ng = r.querySelector(".g"); if (ng) { if (gs) ng.style.cssText = gs; ng.dataset.f = String(this._f); if (gst) ng.scrollTop = gst; } }   // same chip: same scroll position after a refresh
    this._renders = (this._renders || 0) + 1; this._prefetch();
    r.querySelectorAll(".chip[data-g]").forEach(b => b.onclick = () => { this._f = b.dataset.g; window.__sfStore.set("list", this._f); this._render(); });
    this._srcFill(r); if (this._fitE) this._fitE();   // one fit after each render
    r.querySelectorAll(".t").forEach(b => {   // hold a tile (or tap its ⋮): the play options
      let lt = null, lx = 0, ly = 0; const it0 = () => items[+b.dataset.i];
      b.onpointerdown = ev => { if (!pm(it0())) return; lx = ev.clientX; ly = ev.clientY; lt = setTimeout(() => { lt = null; b._lp = Date.now(); haptic(); this._pmenu(it0()); }, 450); };
      b.onpointermove = ev => { if (lt && Math.hypot(ev.clientX - lx, ev.clientY - ly) > 8) { clearTimeout(lt); lt = null; } };
      b.onpointerup = b.onpointercancel = b.onpointerleave = () => { if (lt) { clearTimeout(lt); lt = null; } };
      b.oncontextmenu = ev => { if (pm(it0())) ev.preventDefault(); };
    });
    r.querySelectorAll(".t").forEach(b => b.onclick = ev => { if (b._lp && Date.now() - b._lp < 700) return; haptic(); const it = items[+b.dataset.i]; if (ev.target.closest && ev.target.closest(".po")) return this._pmenu(it); if (cont(it) && !(ev.target.closest && ev.target.closest(".p"))) it.ma ? this._openFrom(it) : it.ma_it ? this._openFrom(it.ma_it) : this._openSonos(it); else this._play(it); });
  }
}
customElements.define("sonos-favorites", SonosFavorites);
// visual editor: every option; keys it does not know (styles, grid_options ...) are kept, untouched defaults are not written
const SF_SCHEMA = [
  { name: "entity", required: true, selector: { entity: { domain: "media_player" } } },
  { name: "mass", selector: { boolean: {} } },
  { name: "mass_entity", selector: { entity: { domain: "media_player" } } },
  { name: "mass_entry", selector: { config_entry: { integration: "music_assistant" } } },
  { name: "sonos_entity", selector: { entity: { domain: "media_player", integration: "sonos" } } },
  { name: "apple_music_direct", selector: { boolean: {} } },
  { name: "sonos_favorites", selector: { boolean: {} } },
  { name: "show_source_tags", selector: { boolean: {} } },
  { name: "hide_border", selector: { boolean: {} } },
  { name: "select_entity", selector: { entity: { domain: ["input_select", "select"] } } },
];
const SF_LABELS = {
  entity: ["Player", "The player this card plays on: a speaker (for example a Sonos) or its Music Assistant player."],
  mass: ["Use Music Assistant", "On: favourites, search and the library come from Music Assistant. Off: only what the speaker itself offers."],
  mass_entity: ["Music Assistant player", "Used when the player above is not itself a Music Assistant player: the Music Assistant player of the same speaker, for search and the library."],
  mass_entry: ["Music Assistant server", "Needed to show the library lists. Empty: found automatically when there is only one."],
  sonos_entity: ["Linked Sonos speaker", "The Sonos speaker that really plays the sound, used for its own favourites and for playing directly. Empty: found automatically."],
  show_source_tags: ["Source tags", "On: a small tag on each cover shows where it comes from, for example Sonos or Music Assistant with the service (Apple Music, Spotify ...)."],
  sonos_favorites: ["Sonos favourites too", "On: the favourites saved on the Sonos itself are also listed under Playlists and Radio, and play on the Sonos. The same item from Music Assistant is left out."],
  apple_music_direct: ["Apple Music: play on the Sonos itself", "On: Apple Music albums, songs and playlists start on the Sonos itself (faster to start and to skip through). Everything else plays through Music Assistant. Off: always through Music Assistant. Needs Apple Music in Music Assistant and Apple Music linked in the Sonos app; if the Sonos cannot start it, Music Assistant plays it instead."],
  hide_border: ["No card border", "On: the card is drawn without its border."],
  select_entity: ["Carousel select helper", "The select helper of the carousel this card belongs to. When it switches to another player, an open search closes. Empty: none."],
};
class SonosFavoritesEditor extends HTMLElement {
  setConfig(c) { this._c = { ...c }; this._render(); }
  set hass(h) { this._hass = h; if (this._f) this._f.hass = h; }
  _render() {
    if (!this._f) {
      const f = (this._f = document.createElement("ha-form")); f.schema = SF_SCHEMA;
      f.computeLabel = x => (SF_LABELS[x.name] || [x.name])[0]; f.computeHelper = x => (SF_LABELS[x.name] || [])[1] || "";
      f.addEventListener("value-changed", e => { e.stopPropagation(); this._changed(e.detail.value || {}); }); this.appendChild(f);
    }
    this._f.data = { ...this._c, mass: this._c.mass === true, apple_music_direct: this._c.apple_music_direct !== false, sonos_favorites: this._c.sonos_favorites !== false, show_source_tags: this._c.show_source_tags !== false, hide_border: this._c.hide_border === true };
    if (this._hass) this._f.hass = this._hass;
  }
  _changed(v) {
    const c = this._c, out = { ...c, type: c.type || "custom:sonos-favorites" };
    SF_SCHEMA.forEach(({ name: k }) => { const x = v[k]; if (x === undefined || x === "" || x === null || (typeof x === "object" && !Object.keys(x).length)) delete out[k]; else out[k] = x; });
    for (const [k, d] of [["mass", false], ["apple_music_direct", true], ["sonos_favorites", true], ["show_source_tags", true], ["hide_border", false]]) if (out[k] === d && !(k in c)) delete out[k];
    this._c = out; this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: out }, bubbles: true, composed: true }));
  }
}
if (!customElements.get("sonos-favorites-editor")) customElements.define("sonos-favorites-editor", SonosFavoritesEditor);
// closing the pop-up with the search open: the next time it opens it shows the default view (the search state is only kept while the pop-up stays open)
const sfShown = el => { for (let n = el; n; n = n.parentNode || n.host) { if (n.localName === "popup-card") return !!n._open; } return el.isConnected; };
["hashchange", "location-changed", "popstate"].forEach(ev => window.addEventListener(ev, () => setTimeout(() => {   // location-changed too: pop-up swaps use replaceState, which fires no hashchange
  const all = [...(SonosFavorites._all || [])]; if (all.some(sfShown)) return;
  SonosFavorites._mem = null;
  all.forEach(x => { x._dn = (x._dn || 0) + 1; x._sn = (x._sn || 0) + 1; x._s = false; x._nav = []; x._rc = false; x._sl = false; x._q = ""; x._sr = null; x._se = ""; x._restored = true; if (x._root) x._render(); });
}, 700)));

// sonos-radio-banner: custom:sonos-radio-banner (config: entity). While a radio stream plays without artwork,
// shows /local/<Station>_banner.png (station found via RadioDB). Hidden when nothing matches or the file is missing. Light theme (hass.themes.darkMode false): light versions of the generated TV / line-in backgrounds and of the overlay.
class SonosRadioBanner extends HTMLElement {
  setConfig(c) { if (!c.entity) throw new Error("entity required"); this._c = c; this._key = null; }
  getCardSize() { return 2; }
  set hass(h) {
    let st = h.states[this._c.entity];
    const ps = (this._c.ps && h.states[this._c.ps]) || st;   // optional "ps": entity whose state tells playing / paused (the MA entity can stay idle while the speaker plays)
    const pa = (ps && ps.attributes) || {}, pid = String(pa.media_content_id || ""), psrc = String(pa.source || "").toLowerCase();
    if (st && ps !== st && ps.state !== "unavailable" && (psrc === "tv" || pid.startsWith("x-sonos-htastream:"))) st = ps;   // the speaker is on its TV input: that wins over whatever the (stale) Music Assistant twin still holds
    const a = (st && st.attributes) || {};
    const id0 = String(a.media_content_id || ""), src0 = String(a.source || "").toLowerCase();
    const inp = src0 === "tv" || src0.includes("line") || id0.startsWith("x-sonos-htastream:") || id0.startsWith("x-rincon-stream:");   // soundbar TV / line-in
    const radio = /^library:\/\/radio|\/radio\//.test(id0);   // Music Assistant radio: station banner even though MA supplies cover art of the song
    const on = st && ps && (ps.state === "playing" || ps.state === "paused") && (inp || radio || (!a.entity_picture && a.media_content_id));
    if (!on) { this.style.display = "none"; this._key = null; return; }
    const lt = !!(h.themes && h.themes.darkMode === false);   // light theme: light backgrounds (the player card on top switches to dark text)
    const now = Date.now();
    if (this._themes !== h.themes || !this._glassAt || now - this._glassAt >= 1000) {
      this._themes = h.themes;
      this._glassAt = now;
      this._glass = !!getComputedStyle(this).getPropertyValue("--glass-player-idle-bg").trim();
    }
    const gl = this._glass;
    const key = (a.media_content_id || "") + "|" + src0 + "|" + (radio ? a.media_album_name : "") + "|" + lt + "|" + gl;
    if (this._key === key && (!this._radioRetry || Date.now() < this._radioRetry)) return;
    this._key = key; this._radioRetry = 0;
    // TV audio (soundbar HDMI / optical) and line-in (phono / aux) have no artwork: draw a generated background instead
    const id = String(a.media_content_id), src = String(a.source || "").toLowerCase();
    const kind = id0.startsWith("x-sonos-htastream:") || src === "tv" ? "tv" : id.startsWith("x-rincon-stream:") || src.includes("line") ? "line" : null;
    if (kind) {
      const tv = kind === "tv";
      const icon = tv ? "M21,17H3V5H21M21,3H3A2,2 0 0,0 1,5V17A2,2 0 0,0 3,19H8V21H16V19H21A2,2 0 0,0 23,17V5A2,2 0 0,0 21,3Z"
        : "M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M12,5A7,7 0 0,1 19,12A7,7 0 0,1 12,19A7,7 0 0,1 5,12A7,7 0 0,1 12,5M12,9A3,3 0 0,0 9,12A3,3 0 0,0 12,15A3,3 0 0,0 15,12A3,3 0 0,0 12,9M12,11A1,1 0 0,1 13,12A1,1 0 0,1 12,13A1,1 0 0,1 11,12A1,1 0 0,1 12,11Z";
      const bg = lt ? (tv ? "radial-gradient(120% 140% at 85% 0%,#bfd8f3 0%,#d9e6f4 45%,#f1f5fa 100%)" : "radial-gradient(120% 140% at 85% 0%,#f0d2b9 0%,#f1e2d4 45%,#faf5f0 100%)")
        : tv ? "radial-gradient(120% 140% at 85% 0%,#2b5a8f 0%,#1d3557 45%,#0b1320 100%)" : "radial-gradient(120% 140% at 85% 0%,#8a4b22 0%,#4a2613 45%,#140b06 100%)";
      const glass = gl;   // glass theme: the player on top has its own see-through background, so no blue banner under it (owner 2026-12-10)
      if (glass) { this.style.display = ""; this.innerHTML = ""; this.style.cssText = this._c.fill ? "position:absolute;inset:0;z-index:0;pointer-events:none;background:none" : "display:none"; return; }
      const svg = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path fill='" + (lt ? "black" : "white") + "' d='" + icon + "'/></svg>\")";
      this.style.display = ""; this.innerHTML = "";
      this.style.cssText = this._c.fill
        ? "position:absolute;inset:var(--stack-card-gap,8px) 0 0 0;z-index:0;overflow:hidden;border-radius:var(--ha-card-border-radius,12px);pointer-events:none;background:" + bg
        : "display:block;position:relative;overflow:hidden;height:" + (this._c.height || 150) + "px;border-radius:var(--ha-card-border-radius,12px);background:" + bg;
      const w = document.createElement("div");
      w.style.cssText = "position:absolute;right:-10px;top:50%;width:150px;height:150px;transform:translateY(-50%);opacity:.14;background:" + svg + " center/contain no-repeat";
      this.appendChild(w);
      return;
    }
    RadioDB.load().then(() => {
      if (this._key !== key) return;
      if (Date.now() - RadioDB._time >= 864e5) this._radioRetry = Date.now() + 5000;
      const s = RadioDB.match(a.media_content_id, (radio && a.media_album_name) || a.media_title || a.media_channel);
      const draw = (img, name) => {
        if (this._key !== key) return;
        this.style.display = ""; this.innerHTML = "";
        if (this._c.fill) {   // fill = sit behind the player card (like normal cover art): absolute, covers the stack, dark gradient for legibility
          this.style.cssText = "position:absolute;inset:var(--stack-card-gap,8px) 0;z-index:0;overflow:hidden;border-radius:var(--ha-card-border-radius,12px);pointer-events:none";
          img.style.cssText = "width:100%;height:100%;object-fit:cover;object-position:center;display:block";
          this.appendChild(img);
          const g = document.createElement("div"); g.style.cssText = "position:absolute;inset:0;background:" + (lt ? "linear-gradient(rgba(255,255,255,.62),rgba(255,255,255,.78))" : "linear-gradient(rgba(0,0,0,.55),rgba(0,0,0,.7))"); this.appendChild(g);
        } else {
          img.style.cssText = "width:100%;height:" + (this._c.height || 150) + "px;object-fit:cover;object-position:center;display:block;border-radius:var(--ha-card-border-radius,12px)"; img.alt = name; this.appendChild(img);
        }
      };
      // no station banner file: fall back to MA's artwork (station logo / cover) so the radio tile is not blank
      const pic = a.entity_picture_local || a.entity_picture;
      const fallback = () => {
        if (this._key !== key) return;
        if (!pic || !this._c.fill) { this.style.display = "none"; return; }
        const im = new Image(); im.onload = () => draw(im, ""); im.onerror = () => { if (this._key === key) this.style.display = "none"; }; im.src = pic;
      };
      if (!s) { fallback(); return; }
      const img = new Image();
      img.onload = () => draw(img, s.name);
      img.onerror = fallback;
      img.src = "/local/" + encodeURIComponent(s.name) + "_banner.png";
    });
  }
}
customElements.define("sonos-radio-banner", SonosRadioBanner);

// sonos-station: custom:sonos-station (config: entity, room: text for the room name (default: the entity's name), false to hide it). Small station-name label "STATION - Room" (top-left of the player card, above the song; plain spaced capitals, no pill) while a radio station plays. Its left edge lines up with the song text (18 px; CSS var --sonos-station-left). An advanced-media-card source badge in the same stack takes the label's text into the badge and hides the label meanwhile.
class SonosStation extends HTMLElement {
  setConfig(c) { if (!c.entity) throw new Error("entity required"); this._c = c; this._k = null;
    this.style.cssText = "position:absolute;left:var(--sonos-station-left,18px);top:11px;max-width:60%;padding:0;background:none;box-sizing:border-box;z-index:3;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:700 10.5px/1 system-ui,sans-serif;letter-spacing:1.2px;text-transform:uppercase;color:rgba(255,255,255,.7);text-shadow:0 1px 2px rgba(0,0,0,.35);display:none"; }
  getCardSize() { return 0; }
  follow(e) { if (e === (this._f || null)) return; this._f = e; this._k = null; if (this._h) this.hass = this._h; }   // set by an advanced-media-card in the same stack: the player it shows (the native Sonos), null = own entity
  set hass(h) {
    this._h = h; const en = this._f || this._c.entity;
    const st = h.states[en], a = (st && st.attributes) || {}, id = String(a.media_content_id || "");
    const radio = /^library:\/\/radio|\/radio\//.test(id), play = st && (st.state === "playing" || st.state === "paused");
    const rm = this._c.room === false ? "" : this._c.room || String(a.friendly_name || "").replace(/^(MA|Music Assistant|Sonos)\s+/i, ""), k = en + "|" + play + "|" + id + "|" + rm + "|" + (a.media_album_name || "") + "|" + (a.media_title || ""); if (k === this._k) return; this._k = k;
    if (!play) { this.style.display = "none"; return; }
    RadioDB.load().then(() => {
      if (this._k !== k) return;
      const s = RadioDB.match(id, (radio && a.media_album_name) || a.media_title || a.media_channel);
      const lab = (radio && a.media_album_name) || (s && s.name) || "";
      const t = [lab, rm].filter(Boolean).join(" - "); this.textContent = t; this.style.display = t ? "block" : "none";
    });
  }
}
if (!customElements.get("sonos-station")) customElements.define("sonos-station", SonosStation);

// sonos-loading: custom:sonos-loading (config: entity). Invisible overlay on top of a player card; shows a spinner after a favourite was
// started (event "sonos-loading" from sonos-favorites) until the player reports different media (or 15 s).
class SonosLoading extends HTMLElement {
  setConfig(c) { this._c = c; if (!this.shadowRoot) this._build(); }
  _build() {
    this.attachShadow({ mode: "open" }).innerHTML = `<style>
      :host{position:absolute;top:0;left:0;right:0;height:141px;z-index:4;pointer-events:none;display:block}
      .o{position:absolute;inset:0;border-radius:var(--ha-card-border-radius,12px);background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .2s}
      .o.on{opacity:1}
      .r{width:34px;height:34px;border-radius:50%;border:4px solid rgba(255,255,255,.3);border-top-color:#fff;animation:s 0.9s linear infinite}
      @keyframes s{to{transform:rotate(360deg)}}</style><div class="o"><div class="r"></div></div>`;
    this._on = e => { if (e.detail.entities.includes(this._c.entity)) { if (e.detail.done) { if (this._tts) this._stop(); return; } this._w = e.detail.watch !== this._c.entity ? e.detail.watch : null; this._start(e.detail.tts); } };   // done: the talk field has finished speaking
    this._fs = () => this._fit();
    window.addEventListener("sonos-loading", this._on); window.addEventListener("sonos-search", this._fs);
  }
  disconnectedCallback() { window.removeEventListener("sonos-loading", this._on); window.removeEventListener("sonos-search", this._fs); this._stop(); }   // hidden (the player switched between its playing / idle card): drop the spinner, else it came back on the next switch
  connectedCallback() { if (this._on) { window.addEventListener("sonos-loading", this._on); window.addEventListener("sonos-search", this._fs); } setTimeout(() => this._fit(), 0); }
  _fit() {   // the full search window is open in this pop-up: show only the top of the player (full width, less high)
    const P = window.__sfPop(this), on = !!(P && window.__sfSearch && window.__sfSearch.has(P));
    let n = this; while (n && n.localName !== "hui-conditional-card") n = n.parentNode || n.host;
    if (n) { n.style.display = on ? "block" : ""; n.style.maxHeight = on ? "72px" : ""; n.style.overflow = on ? "hidden" : ""; }
  }
  _sig() { return [this._c.entity, this._w].map(e => { const s = e && this._hass && this._hass.states[e]; return s ? [s.state, s.attributes.media_content_id, s.attributes.media_title].join("|") : ""; }).join("#"); }   // own entity + the Sonos entity of a native start
  _start(tts) {
    this._tts = !!tts; this._sig0 = this._sig(); this._t0 = Date.now();
    this.shadowRoot.querySelector(".o").classList.add("on");
    clearTimeout(this._t); this._t = setTimeout(() => this._stop(), tts ? 45000 : 15000);
  }
  _stop() { clearTimeout(this._t); const o = this.shadowRoot && this.shadowRoot.querySelector(".o"); if (o) o.classList.remove("on"); this._sig0 = null; }
  set hass(h) {
    this._hass = h;
    if (this._sig0 != null && Date.now() - this._t0 > (this._tts ? 45000 : 15000)) { this._stop(); return; }   // past its time limit (timer lost): off
    if (this._sig0 != null && this._tts) return;   // text-to-speech: until the talk field says it is done (sonos-loading with done), or the time limit
    if (this._sig0 != null && Date.now() - this._t0 > 800 && this._sig() !== this._sig0 && h.states[this._w || this._c.entity]?.state === "playing") this._stop();   // native start: the Sonos entity decides (MA streams end up on it too)
  }
  getCardSize() { return 0; }
  getGridOptions() { return { columns: 12, rows: 1 }; }
}
if (!customElements.get("sonos-loading")) customElements.define("sonos-loading", SonosLoading);
