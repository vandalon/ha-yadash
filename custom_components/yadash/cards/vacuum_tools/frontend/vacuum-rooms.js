/* vacuum-rooms: custom:vacuum-rooms. Pick one or more rooms and send the vacuum there (vacuum.clean_area).
   Config: entity (vacuum.*, its "clean areas" mapping must be set in the entity settings), select_all? (default true: all rooms of the shown floor start selected), map_entity? (select.* whose state is the map / floor name:
   only the rooms of that floor are shown), label? (button text, default "Clean"). Theme hooks: glass-control-fill / -rim (room buttons), glass-go-bg (Clean button). Needs an admin user (reads the mapping from the entity registry). */
// hassTrack: redraw only when something the last draw read has changed. It hands the card a hass whose states record which entities
// the card looks at; the next update is skipped (returns null) when none of those, the theme, language or the config changed.
const hassTrack = (el, h, cfg) => {
  const p = el.__ht, K = ["themes", "locale", "language", "user", "config"];
  if (p && p.c === cfg && !p.all && K.every(k => p.h[k] === h[k]) && [...p.keys].every(k => p.st[k] === h.states[k])) return null;
  const keys = new Set(), rec = { h, st: h.states, keys, all: false, c: cfg }; el.__ht = rec;
  const states = new Proxy(h.states, { get: (t, k) => { if (typeof k === "string") keys.add(k); return t[k]; },
    has: (t, k) => { if (typeof k === "string") keys.add(k); return k in t; }, ownKeys: t => { rec.all = true; return Reflect.ownKeys(t); } });
  return { ...h, states };
};
class VacuumRooms extends HTMLElement {
  setConfig(c) {
    if (!c || !c.entity) throw new Error("vacuum-rooms: entity is required");
    clearTimeout(this._retry); clearTimeout(this._wt);
    this._mapRequest = this._want = null; this._lock(false);
    this._loadError = false; this._request = null; this._auto = undefined;
    this._c = c; this._sel = new Set(); this._seg = null; this._drawnMap = undefined; this._shownAreas = []; this._k = null;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<style>
      :host{display:block}
      .w{container-type:inline-size;display:flex;flex-wrap:nowrap;gap:6px;justify-content:center;padding:2px 0}
      .r{display:flex;align-items:center;gap:6px;height:46px;padding:0 12px 0 8px;flex:0 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;border-radius:23px;background:var(--glass-control-fill,rgba(127,127,127,.14));box-shadow:var(--glass-control-rim,none);font-size:14px;font-weight:600;cursor:pointer;user-select:none;-webkit-user-select:none;transition:background .15s}
      .r ha-icon{--mdc-icon-size:22px;opacity:.7;flex:none}.r.on{background:var(--primary-color,#03a9f4);color:#fff}.r.on ha-icon{opacity:1}
      @container (max-width:560px){.w .r{flex:1 1 0;justify-content:center;padding:0 6px;font-size:12.5px}.w .r ha-icon{display:none}}
      .go{display:flex;align-items:center;justify-content:center;gap:8px;height:46px;margin-top:10px;border-radius:23px;font-weight:600;font-size:15px;cursor:pointer;background:var(--glass-go-bg,#22c55e);box-shadow:var(--glass-control-rim,none);color:#fff;transition:opacity .15s}
      .go.off{opacity:.35;pointer-events:none}.go ha-icon{--mdc-icon-size:24px}
      .ld{text-align:center;opacity:.6;padding:12px;font-size:13px}
          .f{display:flex;gap:6px;justify-content:center;margin-bottom:8px}.f .r{height:36px;font-size:13px;padding:0 14px;flex:1 1 0;justify-content:center}.f .r.pend{opacity:.6;animation:pu 1s ease-in-out infinite}@keyframes pu{50%{opacity:.3}}
    </style><div class="f"></div><div class="w"></div><div class="go off"></div>`;
    this.shadowRoot.querySelector(".f").onclick = e => {
      const room = e.target.closest(".r");
      if (room && this._c.map_entity) this._switchMap(room.dataset.o);
    };
    this.shadowRoot.querySelector(".w").onclick = e => { const r = e.target.closest(".r"); if (!r) return; const a = r.dataset.a; this._sel.has(a) ? this._sel.delete(a) : this._sel.add(a); this._draw(); };
    this.shadowRoot.querySelector(".go").onclick = () => { if (!this._sel.size) return; this._hass.callService("vacuum", "clean_area", { cleaning_area_id: [...this._sel] }, { entity_id: this._c.entity }); this._sel.clear(); this._draw(); };
    this._load();
  }
  connectedCallback() {
    this._onOpen = e => {
      for (let el = this; el; el = el.parentNode || el.host) {
        if (el.localName !== "popup-card") continue;
        if ((el._c?.hash || el._config?.hash) === e.detail?.hash) { this._draw(); this._load(); }
        break;
      }
    };
    this._onClose = e => {
      for (let el = this; el; el = el.parentNode || el.host) {
        if (el.localName !== "popup-card") continue;
        if ((el._c?.hash || el._config?.hash) === e.detail?.hash) this._lock(false);
        break;
      }
    };
    window.addEventListener("popup-card-closed", this._onClose);
    window.addEventListener("popup-card-opened", this._onOpen);
    this._load();
  }
  set hass(h) {
    const changed = !this._hass || h.connection !== this._hass.connection;
    const t = changed ? h : hassTrack(this, h, this._c);
    if (!t) return;
    this._hass = t;
    if (changed) { this._request = null; this._load(); }
    this._draw();
  }
  async _switchMap(option) {
    if (!this._hass || this._want || option.trim() === this._drawnMap) return;
    const request = this._mapRequest = { selected: this._sel, map: this._drawnMap };
    this._sel = new Set(this._sel);
    this._want = option; this._wantT = Date.now();
    this._draw();
    clearTimeout(this._wt);
    this._wt = setTimeout(() => this._draw(), 20100);
    try {
      await this._hass.callService("select", "select_option", { option }, { entity_id: this._c.map_entity }, false);
    } catch (e) {
      if (this._mapRequest !== request || !this._want) return;
      clearTimeout(this._wt);
      this._want = this._mapRequest = null;
      this._auto = this._drawnMap = request.map; this._sel = request.selected;
      this._draw();
      this.dispatchEvent(new CustomEvent("hass-notification", {
        bubbles: true, composed: true, detail: { message: "Could not switch the vacuum map." }
      }));
    }
  }
  async _load() {   // refresh mapped rooms on reconnect or when the containing popup opens
    const h = this._hass, config = this._c;
    if (!h || !config || !this.isConnected || this._request) return;
    clearTimeout(this._retry);
    const request = this._request = {};
    try {
      let s, r;   // vacuum_tools/rooms works for every user who may see the vacuum; Home Assistant's own vacuum/get_segments is admin-only
      try { s = r = await h.callWS({ type: "vacuum_tools/rooms", entity_id: config.entity }); }
      catch (e) { [s, r] = await Promise.all([h.callWS({ type: "vacuum/get_segments", entity_id: config.entity }), h.callWS({ type: "config/entity_registry/get", entity_id: config.entity })]); }
      if (this._request !== request) return;
      this._loadError = false;
      const o = (r.options && r.options.vacuum) || {}, map = o.area_mapping || o, area = {};   // options.vacuum.area_mapping: { area_id: [segment ids] }
      for (const a of Object.keys(map)) for (const id of map[a]) area[id] = a;
      this._seg = (s.segments || []).filter(x => area[x.id]).map(x => ({ id: x.id, name: x.name, group: (x.group || "").trim(), area: area[x.id] }));
    } catch (e) {
      if (this._request !== request) return;
      this._loadError = true;
      this._retry = setTimeout(() => this._load(), 10000);
    } finally {
      if (this._request === request) { this._request = null; this._draw(); }
    }
  }
  _draw() {
    const r = this.shadowRoot; if (!r || !this._hass) return;
    const w = r.querySelector(".w"), go = r.querySelector(".go"), h = this._hass, c = this._c;
    if (!this._seg) { w.innerHTML = `<div class="ld">${this._loadError ? "Could not load rooms. Retrying…" : "Loading rooms…"}</div>`; return; }
    const ms = c.map_entity && h.states[c.map_entity], real = ms ? ms.state.trim() : null;
    if (this._want && (this._want.trim() === real || Date.now() - this._wantT > 20000)) {
      if (this._want.trim() !== real && this._mapRequest?.map === real) {
        this._auto = this._drawnMap = real; this._sel = this._mapRequest.selected;
      }
      this._want = this._mapRequest = null;
    }   // the integration needs a few seconds: show the wanted floor at once
    const map = this._want ? this._want.trim() : real; this._lock(!!this._want);
    const fl = r.querySelector(".f"), flH = c.floors && ms ? (ms.attributes.options || []).map(o => `<div class="r ${o.trim() === map ? "on" : ""} ${this._want && o.trim() === map ? "pend" : ""}" data-o="${o}">${o.trim()}</div>`).join("") : "";
    if (fl._h !== flH) { fl._h = flH; fl.innerHTML = flH; }   // rebuild only on change: a rebuild per state update restarted the pulse animation (erratic blinking)
    let list = this._seg.filter(x => !map || !x.group || x.group === map);
    const seen = new Set(); list = list.filter(x => !seen.has(x.area) && seen.add(x.area));
    const ICON = [[/dining|eet/i, "silverware-fork-knife"], [/living|woon/i, "sofa"], [/kitchen|keuken/i, "fridge"], [/wc|toilet/i, "toilet"], [/bed|slaap/i, "bed"], [/bath|bad/i, "shower"], [/hall|gang|entr|overloop/i, "door"], [/office|kantoor|studeer/i, "desk"], [/library|biblio/i, "bookshelf"]];
    const areas = list.map(x => x.area);
    if (c.select_all !== false && (this._auto !== map ||
        (this._drawnMap === map && this._shownAreas.length && this._shownAreas.every(x => this._sel.has(x))))) {
      if (areas.length) { this._auto = map; this._sel = new Set(areas); }
    }
    this._drawnMap = map; this._shownAreas = areas;
    for (const a of this._sel) if (!seen.has(a)) this._sel.delete(a);
    const key = JSON.stringify([map, this._want, [...this._sel], list.map(x => [x.area, x.name, h.areas?.[x.area]?.name])]);
    if (key === this._k) return; this._k = key;
    w.innerHTML = list.map(x => { const nm = (h.areas && h.areas[x.area] && h.areas[x.area].name) || x.name, ic = (ICON.find(i => i[0].test(nm + " " + x.name)) || [0, "door-open"])[1]; return `<div class="r ${this._sel.has(x.area) ? "on" : ""}" data-a="${x.area}"><ha-icon icon="mdi:${ic}"></ha-icon>${nm}</div>`; }).join("") || `<div class="ld">No rooms mapped</div>`;
    go.className = "go" + (this._sel.size ? "" : " off"); go.innerHTML = `<ha-icon icon="mdi:play"></ha-icon>${c.label || "Clean"}${this._sel.size ? " (" + this._sel.size + ")" : ""}`;
  }
  _lock(on) {   // while the floor is switching: block all input in the pop-up (buttons, drop downs, map) with a transparent shield
    if (!on) { if (this._shield) { this._shield.remove(); this._shield = null; } return; }
    let box = null;
    for (let n = this; n; n = n.parentNode || n.host) {
      if (n.localName === "popup-card" && n._open === false) { this._lock(false); return; }
      if (!box && n.classList?.contains("popup-card-body")) box = n;
    }
    const r = (box || this).getBoundingClientRect();
    if (!this._shield) { this._shield = document.createElement("div"); this._shield.style.cssText = "position:fixed;z-index:2147482000;cursor:progress;touch-action:none;background:rgba(0,0,0,.12)"; ["click", "pointerdown", "touchstart", "touchmove", "wheel"].forEach(e => this._shield.addEventListener(e, ev => { ev.stopPropagation(); if (ev.cancelable) ev.preventDefault(); }, { passive: false })); document.body.appendChild(this._shield); }
    Object.assign(this._shield.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
  }
  disconnectedCallback() {
    clearTimeout(this._retry); clearTimeout(this._wt);
    window.removeEventListener("popup-card-opened", this._onOpen);
    window.removeEventListener("popup-card-closed", this._onClose);
    this._request = this._mapRequest = this._want = null; this._lock(false);
  }
  getCardSize() { return 2; }
  getGridOptions() { return { columns: 12, rows: "auto" }; }
}
if (!customElements.get("vacuum-rooms")) customElements.define("vacuum-rooms", VacuumRooms);
