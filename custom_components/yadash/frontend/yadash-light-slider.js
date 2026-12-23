/* YADASH light slider: type custom:yadash-light-slider. One pill that is a brightness slider for a light.
 * Tap or drag anywhere on the pill: the brightness goes to the spot under the finger (live while dragging, down to 0 = off). Round icon on the left, round buttons on the right.
 *   entity: light.xxx            (required)
 *   icon: mdi:xxx                (optional: else the entity's own icon)
 *   name: true | "text"          (optional: a name next to the icon; true = the entity's name)
 *   tap_action: {...}            (tap on the icon; default more-info)
 *   hold_action: {...}           (hold anywhere on the pill; run by the YADASH long-press behaviour, like other YADASH hold actions)
 *   color_action: {...}          (palette button, shown for a light with colour while it is on; default more-info; false hides it)
 *   power: true                  (power button that toggles the light; false hides it)
 * A scroll that starts on the pill does not change the light (the touch is dropped once it moves up or down). Accent colour = the light's colour. */
(() => {
  if (customElements.get("yadash-light-slider")) return;
  const MOVE = 5, LIVE_MS = 200, HOLD_STATE_MS = 1500;
  const CSS = `
    :host { display: block; height: 100%; }
    ha-card { position: relative; box-sizing: border-box; height: 100%; min-height: 56px; overflow: hidden; display: flex; align-items: center; gap: 8px; padding: 0 8px;
      border-radius: var(--yadash-slider-radius, var(--ha-card-border-radius, 28px)); box-shadow: var(--yadash-slider-shadow, var(--ha-card-box-shadow, none));
      background: var(--yadash-slider-background, var(--ha-card-background, var(--card-background-color)));
      touch-action: pan-y; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; cursor: ew-resize; }
    .fill { position: absolute; top: 0; bottom: 0; left: 0; width: 100%; transform: translateX(-100%); will-change: transform; pointer-events: none;
      background: var(--lc); opacity: var(--glass-slider-fill-opacity, .7); transition: transform .4s ease; }
    ha-card.drag .fill { transition: none; }
    .ic { position: relative; flex: none; width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer;
      color: #fff; --mdc-icon-size: 24px; background: color-mix(in srgb, var(--lc) 65%, black); }
    .ic::before { display: none; }
    .sp { flex: 1; align-self: stretch; min-width: 0; display: flex; align-items: center; }
    .nm { position: relative; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 14px; font-weight: 500; color: var(--primary-text-color); pointer-events: none; }
    .pct { position: relative; font-size: 13px; font-weight: 600; color: var(--primary-text-color); opacity: 0; transition: opacity .2s; pointer-events: none; }
    ha-card.drag .pct { opacity: 1; }
    button { position: relative; flex: none; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%; display: flex; align-items: center; justify-content: center;
      cursor: pointer; color: #fff; --mdc-icon-size: 20px; background: color-mix(in srgb, var(--lc) 65%, black); -webkit-tap-highlight-color: transparent; }
    /* icon and buttons: a darker shade of the light colour, so they stay visible on the fill */
    button.on { color: #fff; }
    /* light off: like the room tile icons, the theme's icon colour on a faint circle of the same colour */
    ha-card.off .ic, ha-card.off button { color: var(--state-icon-color, var(--secondary-text-color)); background: color-mix(in srgb, currentColor 20%, transparent); }
    ha-card.off .pal, ha-card.nocol .pal { display: none; }   /* no colour to pick while the light is off */
    ha-card.edit { cursor: default; }`;
  const COLOR = ["hs", "xy", "rgb", "rgbw", "rgbww"];
  const DEF = "rgb(225, 225, 210)";
  class YadashLightSlider extends HTMLElement {
    setConfig(c) {
      if (!c || !c.entity) throw new Error("entity is required");
      this._cancel();
      this._clearHold();
      this._config = { tap_action: { action: "more-info" }, power: true, ...c };
      this._built = false; if (this._hass) this._render();
    }
    set hass(h) { this._hass = h; this._render(); }
    get hass() { return this._hass; }
    getCardSize() { return 1; }
    getGridOptions() { return { columns: 12, rows: 1, min_rows: 1, max_rows: 1 }; }
    static getStubConfig(hass) { return { entity: Object.keys(hass.states).find((e) => e.startsWith("light.")) || "" }; }
    _st() { return this._hass && this._hass.states[this._config.entity]; }
    _pctOf(st) { return !st || st.state !== "on" ? 0 : st.attributes.brightness == null ? 100 : Math.round(st.attributes.brightness / 2.55); }
    _color(st) {
      const a = (st && st.attributes) || {};
      return st && st.state === "on" && Array.isArray(a.rgb_color) ? `rgb(${a.rgb_color.join(",")})` : DEF;
    }
    _build() {
      const r = this.shadowRoot || this.attachShadow({ mode: "open" }), c = this._config;
      r.innerHTML = `<style>${CSS}</style><ha-card class="yd-slider"><div class="fill"></div><div class="ic"><ha-state-icon></ha-state-icon></div><div class="sp">${c.name ? `<span class="nm"></span>` : ""}</div><span class="pct"></span>`
        + (c.color_action !== false ? `<button class="pal" aria-label="Colour"><ha-icon icon="mdi:palette"></ha-icon></button>` : "")
        + (c.power !== false ? `<button class="pow" aria-label="Power"><ha-icon icon="mdi:power"></ha-icon></button>` : "") + `</ha-card>`;
      const card = this._card = r.querySelector("ha-card");
      this._fill = r.querySelector(".fill"); this._pctEl = r.querySelector(".pct"); this._icon = r.querySelector("ha-state-icon"); this._pow = r.querySelector(".pow");
      const act = (cfg, action) => this.dispatchEvent(new CustomEvent("hass-action", { bubbles: true, composed: true, detail: { config: cfg, action } }));
      r.querySelector(".ic").addEventListener("click", (e) => { e.stopPropagation(); if (!this._edit() && !this._moved) act(this._config, "tap"); });
      const pal = r.querySelector(".pal"); if (pal) pal.addEventListener("click", (e) => { e.stopPropagation(); if (!this._edit()) act({ ...this._config, tap_action: this._config.color_action || { action: "more-info" } }, "tap"); });
      if (this._pow) this._pow.addEventListener("click", (e) => { e.stopPropagation(); if (!this._edit()) this._hass.callService("homeassistant", "toggle", { entity_id: this._config.entity }); });
      card.addEventListener("pointerdown", (e) => this._down(e));
      card.addEventListener("pointermove", (e) => this._move(e));
      card.addEventListener("pointerup", (e) => this._up(e));
      card.addEventListener("pointercancel", e => { if (this._g?.id === e.pointerId) this._cancel(); });
      card.addEventListener("lostpointercapture", (e) => { if (this._g?.id === e.pointerId && e.target === card) this._cancel(); });   // a touch was first held by the element under the finger: its own lost event bubbles up here and is not the end
      this._built = true;
    }
    _edit() { return document.documentElement.hasAttribute("data-yadash-edit"); }
    _render() {
      if (!this._hass || !this._config) return;
      const st = this._st(), ed = this._edit();
      if (this._built && st === this._ls && ed === this._le) return;   // this light did not change: no work at every update of the house (Home Assistant keeps the same state object)
      if (!this._built) this._build();
      this._le = ed;
      this._icon.hass = this._hass; this._icon.stateObj = st; if (this._config.icon) this._icon.icon = this._config.icon;
      const on = !!st && st.state === "on", col = this._color(st);
      this._card.style.setProperty("--lc", col);
      this._card.style.setProperty("--ic", on ? col : "var(--state-icon-color, var(--secondary-text-color))");
      this._card.classList.toggle("edit", ed);
      this._card.classList.toggle("off", !on);
      this._card.classList.toggle("nocol", !(st && (st.attributes.supported_color_modes || []).some((m) => COLOR.includes(m))));   // the palette only for a light with colour (live, not from when the dashboard was made)
      const nm = this._config.name && this.shadowRoot.querySelector(".nm");
      if (nm) nm.textContent = typeof this._config.name === "string" ? this._config.name : (st && st.attributes.friendly_name) || this._config.entity;
      if (this._pow) this._pow.classList.toggle("on", on);
      if (!this._g && performance.now() > (this._holdUntil || 0)) { this._show(this._pctOf(st)); this._ls = st; } else this._ls = undefined;   // held or dragged: show the level at the next update
    }
    _show(p) {   // only the fill moves, once per frame (a style change on the whole card makes phones repaint the blurred pop-up behind it)
      this._p = p; if (this._raf) return;
      this._raf = requestAnimationFrame(() => { this._raf = 0; this._fill.style.transform = `translateX(${this._p - 100}%)`; this._pctEl.textContent = this._p + "%"; });
    }
    _at(e, g) { const b = (g && g.rect) || this._card.getBoundingClientRect(); return Math.max(0, Math.min(100, Math.round((e.clientX - b.left) / b.width * 100))); }   // the value under the finger
    _down(e) {
      if (e.isPrimary === false || this._edit() || e.button > 0 || e.composedPath().some((n) => n.localName === "button")) return;
      if (this._g?.drag) return;
      if (this._g) this._cancel();
      this._moved = false;
      this._g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), icon: e.composedPath().some((n) => n.classList && n.classList.contains("ic")), drag: false, sent: 0, last: null, timer: null };
    }
    _move(e) {
      const g = this._g; if (!g || e.pointerId !== g.id) return;
      if (!g.drag) {
        const ax = Math.abs(e.clientX - g.x0), ay = Math.abs(e.clientY - g.y0);
        if (ay > MOVE && ay > ax) { this._g = null; return; }   // a scroll
        if (ax < MOVE) return;
        g.drag = true; this._moved = true; g.rect = this._card.getBoundingClientRect(); this._card.classList.add("drag");
        try { this._card.setPointerCapture(e.pointerId); } catch (err) {}
      }
      e.preventDefault();
      const p = this._at(e, g); this._show(p); g.last = p;
      const wait = LIVE_MS - (performance.now() - g.sent);
      if (wait <= 0) this._send(p);
      else if (!g.timer) g.timer = setTimeout(() => { g.timer = null; if (this._g === g && g.last != null) this._send(g.last); }, wait);
    }
    _up(e) {
      const g = this._g; if (!g || e.pointerId !== g.id) return;
      this._g = null; this._card.classList.remove("drag"); clearTimeout(g.timer);
      if (g.drag) { const p = this._at(e, g); this._show(p); this._send(p); setTimeout(() => { this._moved = false; }, 0); }
      else if (!g.icon && performance.now() - g.t0 < 500) { const p = this._at(e); this._show(p); this._send(p); }   // a short tap: the value jumps to that spot (a hold is the hold_action)
    }
    _cancel() {   // a long press (hold_action) or the browser took the touch: back to the light's real value
      const g = this._g; if (!g) return;
      this._g = null; clearTimeout(g.timer); this._card.classList.remove("drag"); this._holdUntil = 0; this._show(this._pctOf(this._st()));
    }
    _clearHold() {
      clearTimeout(this._holdTimer);
      this._holdUntil = 0;
      this._pendingSend = null;
      this._ls = undefined;
    }
    disconnectedCallback() {
      this._cancel();
      this._clearHold();
    }
    _send(p) {
      if (this._g) this._g.sent = performance.now();
      const pending = this._pendingSend = {};
      const settle = () => {
        if (this._pendingSend !== pending) return;
        this._clearHold();
        this._render();
      };
      this._holdUntil = performance.now() + HOLD_STATE_MS;
      clearTimeout(this._holdTimer);
      this._holdTimer = setTimeout(settle, HOLD_STATE_MS);
      const data = { entity_id: this._config.entity };
      const service = p <= 0 ? "turn_off" : "turn_on";
      if (p > 0) data.brightness_pct = p;
      try { Promise.resolve(this._hass.callService("light", service, data)).catch(settle); }
      catch (err) { settle(); }
    }
  }
  customElements.define("yadash-light-slider", YadashLightSlider);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "yadash-light-slider", name: "Light slider (YADASH)", description: "A pill that is a brightness slider, with a palette and a power button.", preview: false });
})();
