// trail-map-card: the built-in map card with a chip in one corner to pick how many hours of trail it shows.
// custom:trail-map-card  every option of the built-in map card (entities, default_zoom, theme_mode, aspect_ratio, card_mod ...) plus:
//   hours_options: [1, 3, 6, 12, 24, 36]   choices in the chip menu (hours; 48+ whole days show as "2 d")
//   hours_to_show: 6                the choice on every load
//   hours_position: top-right       corner of the chip: top-left | top-right | bottom-left | bottom-right (phones in landscape: further from the top / bottom edge, where iOS holds back taps)
//   remember: false                 true = keep the last choice on this device instead (localStorage, per card: storage_key or the entity list)
//   storage_key: <text>             own key for remember (two cards on the same entities that should not share the choice)
// Tap the chip: the choices fold out next to it; tap one to apply (the map keeps its view, only the trail changes).
(() => {
  const OWN = ["type", "hours_options", "hours_position", "remember", "storage_key"];
  const DEF_OPTS = [1, 3, 6, 12, 24, 36], DEF_POS = "top-right";
  const LS = "trailMapCard:";
  const fmt = h => (h >= 48 && h % 24 === 0 ? h / 24 + " d" : h + " h");
  const CSS = `
:host{display:block;position:relative}
.map{position:relative;z-index:0;height:100%}
.ctl{position:absolute;z-index:1;display:flex;gap:4px;align-items:center;font:500 13px/1 var(--ha-font-family-body,var(--paper-font-body1_-_font-family,sans-serif))}
.ctl.top{top:10px}.ctl.bottom{bottom:10px}.ctl.left{left:10px}.ctl.right{right:10px;flex-direction:row-reverse}
button{font:inherit;border:0;cursor:pointer;padding:7px 11px;border-radius:999px;color:var(--primary-text-color);
  background:color-mix(in srgb,var(--card-background-color,#fff) 88%,transparent);box-shadow:0 1px 4px rgba(0,0,0,.3);
  -webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);-webkit-tap-highlight-color:transparent;white-space:nowrap}
button{position:relative}button::after{content:"";position:absolute;inset:-10px -2px}   /* bigger touch area than the chip */
button.cur{display:flex;align-items:center;gap:4px}
button.cur ha-icon{--mdc-icon-size:16px;opacity:.7}
button.on{background:var(--primary-color);color:var(--text-primary-color,#fff)}
.opts{display:flex;gap:4px}.opts[hidden]{display:none}
.ctl.right .opts{flex-direction:row-reverse}
@media (orientation:landscape) and (max-height:500px) and (pointer:coarse){.ctl.top{top:36px}.ctl.bottom{bottom:28px}}   /* phone on its side, full screen: iOS holds back taps near the top / bottom edge (Notification Center, home indicator) */`;

  class TrailMapCard extends HTMLElement {
    setConfig(c) {
      if (!c) throw new Error("Invalid configuration");
      const opts = (Array.isArray(c.hours_options) && c.hours_options.length ? c.hours_options : DEF_OPTS)
        .map(Number).filter(h => h > 0);
      this._c = c; this._opts = opts;
      const ents = (c.entities || []).map(e => (typeof e === "string" ? e : e.entity)).join(",");
      this._key = LS + (c.storage_key || ents);
      let h = Number(c.hours_to_show) || (opts.includes(6) ? 6 : opts[0]);
      if (c.remember === true) { let s = 0; try { s = Number(localStorage.getItem(this._key)); } catch (e) { /* no storage */ } if (s > 0) h = s; }
      this._h = h; this._open = false;
      if (!this.shadowRoot) this._dom();
      this._ctl.className = "ctl " + String(c.hours_position || DEF_POS).split("-").join(" ");
      this._map(); this._draw();
    }
    _dom() {
      const r = this.attachShadow({ mode: "open" });
      r.innerHTML = `<style>${CSS}</style><div class="map"></div><div class="ctl"><button class="cur" type="button" aria-label="Trail length"><ha-icon icon="mdi:history"></ha-icon><span></span></button><div class="opts" hidden></div></div>`;
      this._box = r.querySelector(".map"); this._ctl = r.querySelector(".ctl");
      this._cur = r.querySelector(".cur"); this._list = r.querySelector(".opts");
      const stop = e => e.stopPropagation();
      ["pointerdown", "touchstart", "touchend", "mousedown", "click", "dblclick"].forEach(t => this._ctl.addEventListener(t, stop));
      // Touch: act on finger-up ourselves. A page that blocks small finger movements (a pop-up keeping the page behind it still)
      // makes iOS drop the click of a slightly wobbly tap; preventDefault on touchend then stops the click from doubling it.
      let tap = null;
      this._ctl.addEventListener("touchstart", e => { const t = e.touches[0]; tap = e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY, t: Date.now(), b: e.target.closest("button") } : null; }, { passive: true });
      this._ctl.addEventListener("touchmove", e => { const t = e.touches[0]; if (tap && t && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) > 12) tap = null; }, { passive: true });
      this._ctl.addEventListener("touchcancel", () => { tap = null; }, { passive: true });
      this._ctl.addEventListener("touchend", e => {
        const g = tap; tap = null;
        if (!g || !g.b || Date.now() - g.t > 800) return;
        if (e.cancelable) e.preventDefault();
        this._press(g.b);
      });
      this._ctl.addEventListener("click", e => { const b = e.target.closest("button"); if (b) this._press(b); });   // mouse / keyboard
    }
    _press(b) {
      if (b === this._cur) { this._open = !this._open; this._draw(); return; }
      const h = Number(b.dataset.h); if (!(h > 0)) return;
      this._open = false;
      if (h !== this._h) {
        this._h = h; if (this._c.remember === true) try { localStorage.setItem(this._key, String(h)); } catch (e) { /* no storage */ }
        this._map();
      }
      this._draw();
    }
    _draw() {
      this._cur.querySelector("span").textContent = fmt(this._h);
      this._list.hidden = !this._open;
      this._list.innerHTML = this._opts.map(h => `<button type="button" data-h="${h}"${h === this._h ? ' class="on"' : ""}>${fmt(h)}</button>`).join("");
    }
    async _map() {
      const conf = { type: "map" };
      Object.keys(this._c).forEach(k => { if (!OWN.includes(k)) conf[k] = this._c[k]; });
      conf.hours_to_show = this._h;
      const seq = (this._seq = (this._seq || 0) + 1);
      if (this._el && typeof this._el.setConfig === "function" && this._el.isConnected) {   // same map, new trail: update it in place (a rebuilt map
        try { this._el.setConfig(conf); if (this._hass) this._el.hass = this._hass; return; } catch (e) { /* rebuild below */ }   // measures an empty box and shows no tiles)
      }
      const helpers = await window.loadCardHelpers();
      if (seq !== this._seq) return;
      const el = helpers.createCardElement(conf);
      if (this._hass) el.hass = this._hass;
      this._box.replaceChildren(el); this._el = el;
    }
    set hass(h) { this._hass = h; if (this._el) this._el.hass = h; }
    getCardSize() { return this._el && this._el.getCardSize ? this._el.getCardSize() : 7; }
    getGridOptions() { return { columns: "full", rows: "auto", min_columns: 6 }; }   // height from the map's aspect_ratio / card_mod (a fixed row count makes popup-card pin the still-empty card flat)
    static getConfigElement() { return document.createElement("trail-map-card-editor"); }
    static getStubConfig(hass) {
      const p = Object.keys((hass && hass.states) || {}).find(e => e.startsWith("person.") || e.startsWith("device_tracker."));
      return { entities: p ? [p] : [], hours_to_show: 6 };
    }
  }
  // Visual editor: HA's ha-form with selectors for every option (map card options + the trail chip); keys it does not know (card_mod, per-entity options) are kept.
  const POS = [["top-right", "Top right"], ["top-left", "Top left"], ["bottom-right", "Bottom right"], ["bottom-left", "Bottom left"]];
  const LABELS = {
    entities: ["Entities", "People / trackers on the map (their trail is drawn)"], title: ["Title"],
    theme_mode: ["Theme"], default_zoom: ["Default zoom", "Zoom level after fitting (empty = automatic)"],
    aspect_ratio: ["Aspect ratio", "e.g. 1, 16:9 or 50%"], auto_fit: ["Follow the entities", "Keep the map fitted when they move"],
    fit_zones: ["Fit zones too"], cluster: ["Cluster markers"],
    hours_to_show: ["Trail on load (hours)", "Shown every time the card loads"],
    hours_options: ["Trail choices (hours)", "In the chip menu; type a number to add one"],
    hours_position: ["Chip corner"], remember: ["Remember the last choice", "Per device; off = always the trail above on load"],
    storage_key: ["Storage key", "Only with remember: a key of its own so two cards on the same entities do not share it"],
  };
  const SCHEMA = [
    { name: "entities", selector: { entity: { multiple: true } } },
    { name: "title", selector: { text: {} } },
    { type: "expandable", title: "Trail", icon: "mdi:history", expanded: true, schema: [
      { name: "hours_to_show", selector: { number: { min: 1, max: 168, step: 1, mode: "box", unit_of_measurement: "h" } } },
      { name: "hours_options", selector: { select: { multiple: true, custom_value: true, sort: false, options: [1, 2, 3, 6, 12, 24, 36, 48, 72, 168].map(h => ({ value: String(h), label: fmt(h) })) } } },
      { name: "hours_position", selector: { select: { mode: "dropdown", options: POS.map(([value, label]) => ({ value, label })) } } },
      { name: "remember", selector: { boolean: {} } },
      { name: "storage_key", selector: { text: {} } },
    ] },
    { type: "expandable", title: "Map", icon: "mdi:map", schema: [
      { name: "theme_mode", selector: { select: { mode: "dropdown", options: [{ value: "auto", label: "Auto" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }] } } },
      { name: "default_zoom", selector: { number: { min: 1, max: 20, step: 1, mode: "box" } } },
      { name: "aspect_ratio", selector: { text: {} } },
      { name: "auto_fit", selector: { boolean: {} } },
      { name: "fit_zones", selector: { boolean: {} } },
      { name: "cluster", selector: { boolean: {} } },
    ] },
  ];
  const FIELDS = SCHEMA.flatMap(x => x.schema || [x]).map(x => x.name);
  const eid = e => (typeof e === "string" ? e : e && e.entity);
  class TrailMapCardEditor extends HTMLElement {
    setConfig(c) { this._c = { ...c }; this._render(); }
    set hass(h) { this._hass = h; if (this._f) this._f.hass = h; }
    _render() {
      if (!this._f) {
        const f = (this._f = document.createElement("ha-form"));
        f.schema = SCHEMA;
        f.computeLabel = s => (LABELS[s.name] || [s.title || s.name])[0];
        f.computeHelper = s => (LABELS[s.name] || [])[1] || "";
        f.addEventListener("value-changed", e => { e.stopPropagation(); this._changed(e.detail.value || {}); });
        this.appendChild(f);
      }
      const c = this._c;
      this._f.data = {
        ...c, entities: (c.entities || []).map(eid).filter(Boolean),
        hours_to_show: c.hours_to_show ?? 6, hours_position: c.hours_position || DEF_POS, remember: c.remember === true,
        hours_options: (Array.isArray(c.hours_options) && c.hours_options.length ? c.hours_options : DEF_OPTS).map(String),
        theme_mode: c.theme_mode || "auto", cluster: c.cluster !== false,
      };
      if (this._hass) this._f.hass = this._hass;
    }
    _changed(v) {
      const c = this._c, out = { ...c, type: c.type || "custom:trail-map-card" };
      FIELDS.forEach(k => { const x = v[k]; if (x === undefined || x === "" || x === null || (Array.isArray(x) && !x.length && k !== "entities")) delete out[k]; else out[k] = x; });
      const old = new Map((c.entities || []).map(e => [eid(e), e]));   // keep per-entity options (name, label_mode, colour ...)
      out.entities = (v.entities || []).map(e => old.get(e) || { entity: e });
      if (out.hours_options) {
        const o = [...new Set(out.hours_options.map(Number).filter(h => h > 0))].sort((a, b) => a - b);
        if (!o.length || (!c.hours_options && o.join() === DEF_OPTS.join())) delete out.hours_options; else out.hours_options = o;
      }
      if (out.hours_position === DEF_POS && !c.hours_position) delete out.hours_position;   // keep the YAML short: untouched defaults are not written
      if (out.hours_to_show === 6 && !("hours_to_show" in c)) delete out.hours_to_show;
      if (out.remember === false && !("remember" in c)) delete out.remember;
      if (out.theme_mode === "auto" && !c.theme_mode) delete out.theme_mode;
      if (out.cluster === true && !("cluster" in c)) delete out.cluster;
      if (out.remember !== true) delete out.storage_key;
      this._c = out;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: out }, bubbles: true, composed: true }));
    }
  }
  if (!customElements.get("trail-map-card-editor")) customElements.define("trail-map-card-editor", TrailMapCardEditor);
  if (!customElements.get("trail-map-card")) customElements.define("trail-map-card", TrailMapCard);
  window.customCards = window.customCards || [];
  if (!window.customCards.some(c => c.type === "trail-map-card"))
    window.customCards.push({ type: "trail-map-card", name: "Trail map", description: "Map card with a corner chip to pick the hours of trail" });
})();
