/* custom:tv-remote-card - generic TV remote for Home Assistant.
 * Universal layer: plain media_player services (power, volume, mute, source, playback, channel via
 * media_next_track / media_previous_track). Navigation layer: D-pad, OK, back, home, digits through the TV's
 * remote.* entity (same device in the registry) with the per-platform table COMMANDS below.
 * Every control is shown only when the entity supports it. Docs: README.md next to this folder. */
const VERSION = "1.0.0";

/* ---- Per-platform command table (extend here or per card with the `commands` option) ----
 * key: HA integration (platform) of the remote entity. Missing key = that action is not offered.
 * `digit` is a function: number -> command. Platforms with no entry (e.g. webostv has no remote entity)
 * get no navigation layer, only the universal layer. Verification state is documented in the README. */
const COMMANDS = {
  androidtv_remote: { up: "DPAD_UP", down: "DPAD_DOWN", left: "DPAD_LEFT", right: "DPAD_RIGHT", ok: "DPAD_CENTER", back: "BACK", home: "HOME", ch_up: "CHANNEL_UP", ch_down: "CHANNEL_DOWN", digit: (n) => String(n) },
  braviatv: { up: "Up", down: "Down", left: "Left", right: "Right", ok: "Confirm", back: "Return", home: "Home", ch_up: "ChannelUp", ch_down: "ChannelDown", digit: (n) => "Num" + n },
  samsungtv: { up: "KEY_UP", down: "KEY_DOWN", left: "KEY_LEFT", right: "KEY_RIGHT", ok: "KEY_ENTER", back: "KEY_RETURN", home: "KEY_HOME", ch_up: "KEY_CHUP", ch_down: "KEY_CHDOWN", digit: (n) => "KEY_" + n },
  philips_js: { up: "CursorUp", down: "CursorDown", left: "CursorLeft", right: "CursorRight", ok: "Confirm", back: "Back", home: "Home", ch_up: "ChannelStepUp", ch_down: "ChannelStepDown", digit: (n) => "Digit" + n },
  vizio: { up: "up", down: "down", left: "left", right: "right", ok: "ok", back: "back", home: "smartcast", ch_up: "ch_up", ch_down: "ch_down", digit: (n) => "num_" + n },
  roku: { up: "up", down: "down", left: "left", right: "right", ok: "select", back: "back", home: "home", digit: (n) => "Lit_" + n },
};
const F = { PAUSE: 1, VOLUME_SET: 4, VOLUME_MUTE: 8, PREV: 16, NEXT: 32, TURN_ON: 128, TURN_OFF: 256, VOLUME_STEP: 1024, SELECT_SOURCE: 2048, STOP: 4096, PLAY: 16384 };
const DEFAULTS = { name: "", remote: "", platform: "", source_style: "dropdown", show_power: true, show_volume: true, show_source: true, show_playback: true, show_channel: true, show_nav: true, show_digits: false, style: "default" };
const OFF = ["off", "unavailable", "unknown"];

const css = `
:host{display:block}
ha-card{padding:12px;display:flex;flex-direction:column;gap:12px}
ha-card.transparent{background:none;box-shadow:none;border:none}
.title{font-weight:500;opacity:.8;text-align:center}
.row{display:flex;gap:8px;justify-content:center;align-items:center;flex-wrap:wrap}
button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;justify-content:center;min-width:48px;height:48px;border-radius:24px;padding:0 12px;
  background:var(--secondary-background-color,rgba(127,127,127,.2));color:var(--primary-text-color);user-select:none;-webkit-user-select:none;touch-action:manipulation}
button:active{filter:brightness(.8)}button.on{background:var(--primary-color);color:var(--text-primary-color,#fff)}
button[disabled]{opacity:.35;pointer-events:none}button.power.off{color:var(--error-color,#db4437)}
button.txt{font-size:14px;font-weight:500}button.chip{height:36px;border-radius:18px;font-size:13px}
.dpad{display:grid;grid-template-columns:repeat(3,64px);grid-template-rows:repeat(3,64px);gap:6px;justify-content:center}
.dpad button{width:64px;height:64px;border-radius:32px}.dpad .ok{background:var(--primary-color);color:var(--text-primary-color,#fff)}
.digits{display:grid;grid-template-columns:repeat(3,64px);gap:6px;justify-content:center}.digits button{height:44px}
input[type=range]{flex:1;min-width:120px;accent-color:var(--primary-color)}
select{flex:1;min-width:140px;height:40px;border-radius:12px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);padding:0 8px}
.off-note{text-align:center;opacity:.6;font-size:13px}
`;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

class TvRemoteCard extends HTMLElement {
  static getConfigElement() { return document.createElement("tv-remote-card-editor"); }
  static getStubConfig(hass) {
    const e = Object.keys(hass?.states || {}).find((k) => k.startsWith("media_player.") && hass.states[k].attributes?.device_class === "tv")
      || Object.keys(hass?.states || {}).find((k) => k.startsWith("media_player."));
    return { entity: e || "media_player.tv" };
  }
  constructor() { super(); this.attachShadow({ mode: "open" }); this._sig = ""; this._held = new Set(); }
  setConfig(c) {
    if (!c || !c.entity) throw new Error("entity is required");
    this._cfg = { ...DEFAULTS, ...c };
    this._sig = ""; this._render();
  }
  getCardSize() { return 6; }
  set hass(h) { this._hass = h; this._render(); }
  connectedCallback() { this._gearWatch(true); }
  disconnectedCallback() { this._gearWatch(false); this._stopInput(); }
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
    const closed = e => {
      for (let n = this; n; n = n.parentNode || n.host) if (n.localName === "popup-card" && (n._config || n.config)?.hash === e.detail?.hash) { this._stopInput(); break; }
    };
    const evs = ["popup-card-opened", "popup-card-closed", "hashchange", "location-changed", "popstate", "resize"]; evs.forEach((k) => window.addEventListener(k, ev));
    window.addEventListener("popup-card-closed", closed);
    this._gearOff = () => { io.disconnect(); clearTimeout(t); evs.forEach((k) => window.removeEventListener(k, ev)); window.removeEventListener("popup-card-closed", closed); };
  }

  /* ---- resolve what this TV can do ---- */
  _remoteId() {
    const h = this._hass, c = this._cfg;
    if (c.remote) return c.remote;
    const dev = h.entities?.[c.entity]?.device_id;
    if (!dev) return null;
    const k0 = this._rc; if (k0 && k0.dev === dev && h.entities[k0.id]?.device_id === dev) return k0.id;   // remembered: no scan of every entity on each hass update
    const id = Object.keys(h.entities).find((k) => k.startsWith("remote.") && h.entities[k].device_id === dev) || null;
    this._rc = id ? { dev, id } : null; return id;
  }
  _platform(remote) {
    const h = this._hass, c = this._cfg;
    if (c.platform) return c.platform;
    return (remote && h.entities?.[remote]?.platform) || h.entities?.[c.entity]?.platform || "";
  }
  _table(platform) {
    const base = COMMANDS[platform] || {};
    const o = this._cfg.commands || {};
    const t = { ...base };
    for (const k of Object.keys(o)) t[k] = k === "digit" && typeof o[k] === "string" ? ((p) => (n) => p + n)(o[k]) : o[k];
    return t;
  }
  _model() {
    const h = this._hass, c = this._cfg, st = h.states[c.entity];
    if (!st) return null;
    const a = st.attributes, f = a.supported_features || 0;
    const remote = this._remoteId(); const remoteOk = !!(remote && h.states[remote]);
    const platform = this._platform(remoteOk ? remote : null);
    const t = this._table(platform);
    const nav = remoteOk && ["up", "down", "left", "right", "ok"].every((k) => t[k]);
    const chRemote = remoteOk && t.ch_up && t.ch_down;
    const chMedia = !chRemote && (f & F.NEXT) && (f & F.PREV);
    return {
      st, a, f, remote: remoteOk ? remote : null, platform, t, nav, chRemote, chMedia,
      power: { on: !!(f & F.TURN_ON), off: !!(f & F.TURN_OFF) },
      volStep: !!(f & F.VOLUME_STEP) || !!(f & F.VOLUME_SET), volSet: !!(f & F.VOLUME_SET), mute: !!(f & F.VOLUME_MUTE),
      sources: (f & F.SELECT_SOURCE) ? (a.source_list || []) : [],
      play: !!(f & (F.PAUSE | F.PLAY)), stop: !!(f & F.STOP), prev: !(c.show_channel && chMedia) && !!(f & F.PREV), next: !(c.show_channel && chMedia) && !!(f & F.NEXT),
      digits: remoteOk && !!t.digit, home: remoteOk && !!t.home, back: remoteOk && !!t.back,
    };
  }

  /* ---- actions ---- */
  _svc(domain, service, data) { this._hass.callService(domain, service, data); }
  _mp(service, data = {}) { this._svc("media_player", service, { entity_id: this._cfg.entity, ...data }); }
  _key(m, name) {
    const cmd = typeof m.t[name] === "function" ? m.t[name]() : m.t[name];
    if (cmd) this._svc("remote", "send_command", { entity_id: m.remote, command: cmd });
  }
  _digit(m, n) { const cmd = m.t.digit(n); this._svc("remote", "send_command", { entity_id: m.remote, command: cmd }); }

  /* press (and hold = repeat) handler for a button */
  _stopVolume() { clearTimeout(this._volT); this._volT = null; this._drag = false; }
  _stopInput() { this._held.forEach(stop => stop()); this._stopVolume(); }
  _bind(el, fn, repeat) {
    let t1, t2;
    const stop = () => { clearTimeout(t1); clearInterval(t2); this._held.delete(stop); };
    el.addEventListener("pointerdown", (e) => {
      if (e.button || !e.isPrimary || this._held.has(stop)) return;
      fn();
      if (repeat) {
        this._held.add(stop);
        t1 = setTimeout(() => { t2 = setInterval(() => {
          if (!el.isConnected || el.disabled) stop(); else fn();
        }, 130); }, 450);
      }
    });
    ["pointerup", "pointerleave", "pointercancel", "lostpointercapture"].forEach((n) => el.addEventListener(n, stop));
    el.addEventListener("click", (e) => { if (e.detail === 0) fn(); }); /* keyboard activation only */
  }

  /* ---- render ---- */
  _render() {
    if (!this._cfg || !this._hass) return;
    const m = this._model();
    const root = this.shadowRoot;
    if (!m) { this._stopInput(); root.innerHTML = `<style>${css}</style><ha-card><div class="off-note">${esc(this._cfg.entity)}: entity not found</div></ha-card>`; this._sig = ""; return; }
    const c = this._cfg;
    const sig = JSON.stringify([c, m.f, m.remote, m.platform, m.sources, m.nav, m.chRemote, m.chMedia, m.digits]);
    if (sig !== this._sig) { this._stopInput(); this._sig = sig; this._build(m); }
    this._update(m);
  }
  _btn(id, icon, label, cls = "") { return `<button data-k="${id}" class="${cls}" title="${esc(label)}"><ha-icon icon="${icon}"></ha-icon></button>`; }
  _build(m) {
    const c = this._cfg, rows = [];
    const name = c.name || m.a.friendly_name || "";
    if (c.name !== false && name) rows.push(`<div class="title">${esc(name)}</div>`);
    if (c.show_power && (m.power.on || m.power.off)) rows.push(`<div class="row">${this._btn("power", "mdi:power", "Power", "power")}</div>`);
    if (c.show_volume && m.volStep) {
      let r = this._btn("vol_down", "mdi:volume-minus", "Volume down") + (m.mute ? this._btn("mute", "mdi:volume-mute", "Mute") : "") + this._btn("vol_up", "mdi:volume-plus", "Volume up");
      rows.push(`<div class="row">${r}</div>`);
      if (m.volSet) rows.push(`<div class="row"><input type="range" min="0" max="100" step="1" data-k="vol_slider"></div>`);
    }
    if (c.show_channel && (m.chRemote || m.chMedia)) rows.push(`<div class="row">${this._btn("ch_down", "mdi:chevron-down", "Channel down", "txt")}<span>CH</span>${this._btn("ch_up", "mdi:chevron-up", "Channel up", "txt")}</div>`);
    if (c.show_nav && m.nav) {
      const e = '<span></span>';
      rows.push(`<div class="dpad">${e}${this._btn("up", "mdi:chevron-up", "Up")}${e}${this._btn("left", "mdi:chevron-left", "Left")}${this._btn("ok", "mdi:checkbox-blank-circle-outline", "OK", "ok")}${this._btn("right", "mdi:chevron-right", "Right")}${e}${this._btn("down", "mdi:chevron-down", "Down")}${e}</div>`);
      const r = (m.back ? this._btn("back", "mdi:arrow-left", "Back") : "") + (m.home ? this._btn("home", "mdi:home", "Home") : "");
      if (r) rows.push(`<div class="row">${r}</div>`);
    }
    if (c.show_digits && m.nav && m.digits) rows.push(`<div class="digits">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button class="txt" data-k="d${n}">${n}</button>`).join("")}<span></span><button class="txt" data-k="d0">0</button><span></span></div>`);
    if (c.show_playback && (m.play || m.stop || m.prev || m.next)) {
      rows.push(`<div class="row">${m.prev ? this._btn("prev", "mdi:skip-previous", "Previous") : ""}${m.play ? this._btn("playpause", "mdi:play-pause", "Play / pause") : ""}${m.stop ? this._btn("stop", "mdi:stop", "Stop") : ""}${m.next ? this._btn("next", "mdi:skip-next", "Next") : ""}</div>`);
    }
    if (c.show_source && m.sources.length) {
      rows.push(c.source_style === "chips"
        ? `<div class="row">${m.sources.map((s) => `<button class="chip" data-src="${esc(s)}">${esc(s)}</button>`).join("")}</div>`
        : `<div class="row"><select data-k="source">${m.sources.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("")}</select></div>`);
    }
    rows.push(`<div class="off-note" data-k="note" hidden>TV is off</div>`);
    this.shadowRoot.innerHTML = `<style>${css}</style><ha-card class="${c.style === "transparent" ? "transparent" : ""}">${rows.join("")}</ha-card>`;
    const q = (k) => this.shadowRoot.querySelector(`[data-k="${k}"]`);
    const on = (k, fn, rep) => { const el = q(k); if (el) this._bind(el, fn, rep); };
    on("power", () => { const off = OFF.includes(this._hass.states[c.entity]?.state); this._mp(off ? "turn_on" : "turn_off"); });
    on("vol_up", () => this._mp("volume_up"), true); on("vol_down", () => this._mp("volume_down"), true);
    on("mute", () => this._mp("volume_mute", { is_volume_muted: !this._hass.states[c.entity]?.attributes.is_volume_muted }));
    const ch = (dir) => () => (m.chRemote ? this._key(m, "ch_" + dir) : this._mp(dir === "up" ? "media_next_track" : "media_previous_track"));
    on("ch_up", ch("up")); on("ch_down", ch("down"));
    ["up", "down", "left", "right"].forEach((d) => on(d, () => this._key(m, d), true));
    ["ok", "back", "home"].forEach((d) => on(d, () => this._key(m, d)));
    for (let n = 0; n < 10; n++) on("d" + n, () => this._digit(m, n));
    on("playpause", () => this._mp("media_play_pause")); on("stop", () => this._mp("media_stop"));
    on("prev", () => this._mp("media_previous_track")); on("next", () => this._mp("media_next_track"));
    const sl = q("vol_slider");
    if (sl) { sl.addEventListener("pointerdown", () => (this._drag = true)); sl.addEventListener("pointerup", () => { this._drag = false; }); sl.addEventListener("pointercancel", () => this._stopVolume()); sl.addEventListener("change", () => { this._stopVolume(); this._mp("volume_set", { volume_level: sl.value / 100 }); });
      sl.addEventListener("input", () => { if (this._volT) return; this._volT = setTimeout(() => { this._volT = null; this._mp("volume_set", { volume_level: sl.value / 100 }); }, 250); }); }   // while dragging: the volume follows (at most 4 calls a second), the final value on release
    const sel = q("source"); if (sel) sel.addEventListener("change", () => this._mp("select_source", { source: sel.value }));
    this.shadowRoot.querySelectorAll("[data-src]").forEach((b) => b.addEventListener("click", () => this._mp("select_source", { source: b.dataset.src })));
  }
  _update(m) {
    const root = this.shadowRoot, off = OFF.includes(m.st.state), a = m.a;
    const pw = root.querySelector('[data-k="power"]'); if (pw) { pw.classList.toggle("off", off); }
    root.querySelectorAll("button").forEach((b) => { if (b.dataset.k !== "power") b.toggleAttribute("disabled", off); });
    const sel = root.querySelector('[data-k="source"]'); if (sel) { sel.disabled = off; if (a.source) sel.value = a.source; }
    root.querySelectorAll("[data-src]").forEach((b) => b.classList.toggle("on", b.dataset.src === a.source));
    const mu = root.querySelector('[data-k="mute"]'); if (mu) mu.classList.toggle("on", !!a.is_volume_muted);
    const sl = root.querySelector('[data-k="vol_slider"]'); if (sl) { sl.disabled = off; if (!this._drag && a.volume_level != null) sl.value = Math.round(a.volume_level * 100); }
    const note = root.querySelector('[data-k="note"]'); if (note) { note.hidden = !off; note.textContent = m.st.state === "unavailable" ? "TV is unavailable" : "TV is off"; }
  }
}

/* ---- visual editor: covers every option; unknown keys (card_mod ...) kept, defaults not written ---- */
class TvRemoteCardEditor extends HTMLElement {
  setConfig(c) { this._cfg = c; this._draw(); }
  set hass(h) { this._hass = h; if (this._form) this._form.hass = h; }
  _schema() {
    const B = (name) => ({ name, selector: { boolean: {} } });
    return [
      { name: "entity", required: true, selector: { entity: { domain: "media_player" } } },
      { name: "name", selector: { text: {} } },
      { name: "remote", selector: { entity: { domain: "remote" } } },
      { name: "platform", selector: { select: { mode: "dropdown", custom_value: true, options: [{ value: "", label: "Auto" }, ...Object.keys(COMMANDS).map((k) => ({ value: k, label: k }))] } } },
      { name: "style", selector: { select: { mode: "dropdown", options: [{ value: "default", label: "Card" }, { value: "transparent", label: "Transparent" }] } } },
      { name: "source_style", selector: { select: { mode: "dropdown", options: [{ value: "dropdown", label: "Dropdown" }, { value: "chips", label: "Chips" }] } } },
      B("show_power"), B("show_volume"), B("show_source"), B("show_channel"), B("show_playback"), B("show_nav"), B("show_digits"),
      { name: "commands", selector: { object: {} } },
    ];
  }
  _draw() {
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => ({ entity: "TV media player", name: "Name (empty = entity name)", remote: "Remote entity (empty = auto from device)", platform: "Command table (empty = auto)", style: "Style", source_style: "Source list", show_power: "Power", show_volume: "Volume and mute", show_source: "Source", show_channel: "Channel up/down", show_playback: "Playback", show_nav: "Arrows, OK, back, home", show_digits: "Digits", commands: "Command overrides (YAML: up, down, left, right, ok, back, home, ch_up, ch_down)" }[s.name] || s.name);
      this._form.addEventListener("value-changed", (e) => {
        e.stopPropagation();
        const v = e.detail.value, out = { ...this._cfg };
        for (const k of Object.keys(v)) {
          const empty = v[k] === "" || v[k] == null || (k === "commands" && !Object.keys(v[k] || {}).length);
          if (k === "entity" || (!empty && v[k] !== DEFAULTS[k])) out[k] = v[k]; else delete out[k];
        }
        this._cfg = out;
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: out }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = this._schema();
    this._form.data = { ...DEFAULTS, commands: {}, ...this._cfg };
  }
}

if (!customElements.get("tv-remote-card")) customElements.define("tv-remote-card", TvRemoteCard);
if (!customElements.get("tv-remote-card-editor")) customElements.define("tv-remote-card-editor", TvRemoteCardEditor);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "tv-remote-card")) window.customCards.push({ type: "tv-remote-card", name: "Generic TV remote", description: "Power, volume, source, channel and D-pad for most TVs", preview: false });
console.info(`%c TV-REMOTE-CARD %c ${VERSION}`, "color:#fff;background:#03a9f4;font-weight:700", "");
