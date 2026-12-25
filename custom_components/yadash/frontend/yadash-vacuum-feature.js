/* YADASH vacuum track: tile feature type custom:yadash-vacuum-feature (a vacuum tile: features: [{ type: "custom:yadash-vacuum-feature" }]).
 * One track (the glass track of glass.js): play / pause, dock, and a cleaning mode button with a chevron that opens a list
 * (Vacuum, Vacuum and mop, Mop only). The mode button shows only when a mode select entity is set; else the third button is locate.
 *   mode_entity: select.xxx      (optional: the vacuum's cleaning mode; its options are matched to the three modes by their words)
 *   labels: { vac, both, mop }   (optional: the names in the list)
 * Docked: dock is the lit (state) block. Cleaning: pause is a block in the vacuum's colour. Returning: dock in that colour.
 * Made of Home Assistant's own ha-control-button-group / ha-control-button, so the track style in glass.js applies as on the other tiles. */
(() => {
  if (customElements.get("yadash-vacuum-feature")) return;
  const KINDS = ["vac", "both", "mop"];
  const LABELS = { vac: "Vacuum", both: "Vacuum and mop", mop: "Mop only" };
  const kindOf = (o) => {   // an option of the mode select: which of the three modes it is (null: none of them)
    const t = String(o).toLowerCase(), m = /mop|wet|water|scrub/.test(t), v = /vac|sweep|suction|dust/.test(t);
    return (m && v) || /both/.test(t) ? "both" : m ? "mop" : v ? "vac" : null;
  };
  // mdi:robot-mop does not exist: Vacuum and mop is mdi:robot-vacuum with a small mdi:water at the bottom right
  const modeIcon = (k, size) => k === "mop" ? `<ha-icon icon="mdi:water" style="--mdc-icon-size:${size}px"></ha-icon>`
    : `<span style="position:relative;display:inline-flex"><ha-icon icon="mdi:robot-vacuum" style="--mdc-icon-size:${size}px"></ha-icon>`
      + (k === "both" ? `<ha-icon icon="mdi:water" style="position:absolute;right:-5px;bottom:-3px;--mdc-icon-size:${Math.round(size * .55)}px"></ha-icon>` : "") + `</span>`;
  const CSS = `:host { display: block; }
    ha-control-button-group { --control-button-group-thickness: var(--feature-height, 42px); }
    ha-control-button { --control-button-padding: 0; }
    .mode { display: inline-flex; align-items: center; }
    .mode .chev { --mdc-icon-size: 14px; opacity: .7; margin-inline-start: 1px; }`;
  class YadashVacuumFeature extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); }   // before setConfig: glass.js adopts its track rules into it
    static getStubConfig() { return {}; }
    setConfig(c) { this._close(); this._config = c || {}; this._built = false; this._render(); }
    set hass(h) { this._hass = h; this._render(); }
    get hass() { return this._hass; }
    set context(c) { if (c?.entity_id !== this._context?.entity_id) this._close(); this._context = c; this._render(); }
    set stateObj(s) { this._so = s; this._render(); }   // hui-card-feature sets it (a getter alone throws there)
    get stateObj() { return (this._hass && this._context && this._hass.states[this._context.entity_id]) || this._so; }
    _mode() { const e = this._config && this._config.mode_entity; return e && this._hass && this._hass.states[e]; }
    _edit() { return document.documentElement.hasAttribute("data-yadash-edit"); }
    _build() {
      const r = this.shadowRoot, mode = !!(this._config && this._config.mode_entity);
      r.innerHTML = `<style>${CSS}</style><ha-control-button-group>`
        + `<ha-control-button class="go"><ha-icon></ha-icon></ha-control-button>`
        + `<ha-control-button class="dock" label="Dock"><ha-icon icon="mdi:home-import-outline"></ha-icon></ha-control-button>`
        + (mode ? `<ha-control-button class="mbtn" label="Mode"><span class="mode"><span class="mi"></span><ha-icon class="chev" icon="mdi:chevron-down"></ha-icon></span></ha-control-button>`
          : `<ha-control-button class="loc" label="Locate"><ha-icon icon="mdi:map-marker"></ha-icon></ha-control-button>`) + `</ha-control-button-group>`;
      const call = (svc) => { const so = this.stateObj; if (!so || this._edit()) return; this._hass.callService("vacuum", svc, { entity_id: so.entity_id }); };
      r.querySelector(".go").addEventListener("click", (e) => { e.stopPropagation(); call(this.stateObj && this.stateObj.state === "cleaning" ? "pause" : "start"); });
      r.querySelector(".dock").addEventListener("click", (e) => { e.stopPropagation(); call("return_to_base"); });
      const loc = r.querySelector(".loc"); if (loc) loc.addEventListener("click", (e) => { e.stopPropagation(); call("locate"); });
      const mb = r.querySelector(".mbtn"); if (mb) mb.addEventListener("click", (e) => { e.stopPropagation(); if (!this._edit()) this._menu(mb); });
      this._built = true;
    }
    _render() {
      if (!this._hass || !this._config || !this._context) return;
      const so = this.stateObj, mo = this._mode();
      if (this._built && so === this._ls && mo === this._lm) return;   // the vacuum and its mode did not change: no work at every update of the house
      if (!this._built) this._build();
      this._ls = so; this._lm = mo;
      const st = so ? so.state : "", r = this.shadowRoot;
      const go = r.querySelector(".go"), dock = r.querySelector(".dock"), cleaning = st === "cleaning";
      go.querySelector("ha-icon").icon = cleaning ? "mdi:pause" : "mdi:play"; go.label = cleaning ? "Pause" : "Start";
      go.toggleAttribute("glass-run", cleaning);
      dock.toggleAttribute("glass-lit", false);   /* docked: a plain button (owner); only returning lights it */ dock.toggleAttribute("glass-run", st === "returning");
      const mi = r.querySelector(".mi");
      if (mi) { const k = kindOf((this._mode() || {}).state) || "vac"; if (mi.dataset.k !== k) { mi.dataset.k = k; mi.innerHTML = modeIcon(k, 20); } }
    }
    _menu(btn) {   // the list of modes, on the page itself (a glass card clips and contains what is inside it)
      if (this._pop) { this._close(); return; }
      const me = this._mode(); if (!me) return;
      const L = { ...LABELS, ...((this._config && this._config.labels) || {}) };
      const opts = (me.attributes.options || []).map((o) => ({ o, k: kindOf(o) })).filter((x) => x.k);
      const seen = new Set(), rows = KINDS.map((k) => opts.find((x) => x.k === k)).filter((x) => x && !seen.has(x.k) && seen.add(x.k));
      const cs = getComputedStyle(this), v = (n, d) => cs.getPropertyValue(n).trim() || d;
      const pop = this._pop = document.createElement("div");
      const backdrop = this._backdrop = document.createElement("div");
      backdrop.style.cssText = "position:fixed;inset:0;z-index:9999";
      backdrop.addEventListener("click", e => {
        if (e.target !== backdrop) return;
        e.stopPropagation();
        this._close();
      });
      const b = btn.getBoundingClientRect(), up = b.bottom + 8 + rows.length * 36 + 10 > innerHeight;
      pop.style.cssText = `position:fixed;z-index:9999;width:210px;white-space:nowrap;box-sizing:border-box;padding:5px;border-radius:14px;font:14px var(--ha-font-family-body,Roboto,sans-serif);`
        + `left:${Math.max(8, Math.min(innerWidth - 218, b.right - 210))}px;${up ? `bottom:${innerHeight - b.top + 8}px` : `top:${b.bottom + 8}px`};`
        + `background:${v("--card-background-color", "#fff")};color:${v("--primary-text-color", "#000")};box-shadow:0 8px 28px rgba(0,0,0,.28)`;
      const lit = v("--glass-track-lit", "rgba(127,127,127,.25)");
      rows.forEach(({ o, k }) => {
        const cur = me.state === o, row = document.createElement("div");
        row.style.cssText = `display:flex;align-items:center;gap:10px;height:36px;padding:0 10px;border-radius:10px;cursor:pointer;${cur ? `background:color-mix(in srgb, ${lit} 55%, transparent)` : ""}`;
        row.innerHTML = `${modeIcon(k, 20)}<span style="flex:1">${L[k]}</span>${cur ? `<ha-icon icon="mdi:check" style="--mdc-icon-size:18px"></ha-icon>` : ""}`;
        row.addEventListener("click", (e) => { e.stopPropagation(); this._close(); if (!cur) this._hass.callService("select", "select_option", { entity_id: me.entity_id, option: o }); });
        pop.appendChild(row);
      });
      backdrop.appendChild(pop);
      document.body.appendChild(backdrop);
      this._off = () => this._close();
      this._key = (e) => { if (e.key === "Escape") this._close(); };
      addEventListener("scroll", this._off, true);
      addEventListener("keydown", this._key);
    }
    _close() {
      if (!this._pop) return; this._backdrop.remove(); this._pop = this._backdrop = null;
      removeEventListener("scroll", this._off, true); removeEventListener("keydown", this._key);
    }
    disconnectedCallback() { this._close(); }
  }
  customElements.define("yadash-vacuum-feature", YadashVacuumFeature);
  window.customCardFeatures = window.customCardFeatures || [];
  window.customCardFeatures.push({ type: "yadash-vacuum-feature", name: "Vacuum track (YADASH)", supported: (a, b) => String((b && b.entity_id) || (a && a.entity_id) || "").startsWith("vacuum."),   // newer HA: (hass, context); older: (stateObj)
    configurable: false });
})();
