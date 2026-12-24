/* blind-dual-card: window with two draggable rails for top-down/bottom-up blinds.
   config: { type: custom:blind-dual-card, name, entity_top, entity_bottom, group?: [{entity_top, entity_bottom}] (shows a copy-to-all icon), hide_icon?/hide_name?/hide_state?: true (hide_header: true = all three), compact?: true + navigation_path?: "#hash" (small read-only version, tap navigates), sun_entity?: sun.sun, weather_entity?: weather.home } - the window background follows sun elevation and weather
   Position = how far each rail has moved in from its edge (0 = rail at the edge, blind fully closed). The fabric hangs between the two rails. */

/* Look: Mushroom-style flat tile. Accent = config.color (any CSS colour) or the theme primary colour. */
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
class BlindDualCard extends HTMLElement {
  setConfig(c) {
    if (!c.entity_top || !c.entity_bottom) throw new Error("entity_top and entity_bottom are required");
    this._c = c;
    this._pending = null;
    this._drag = null;
    this._over = null;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this.shadowRoot.innerHTML = `<style>
        :host{--acc:var(--primary-color)}
        ha-card{padding:14px;overflow:hidden;border-radius:var(--ha-card-border-radius,24px)}
        .t{display:flex;align-items:center;gap:12px;margin-bottom:12px}
        .ic{flex:none;width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--acc) 22%,transparent);color:var(--acc)}
        .ic ha-icon{--mdc-icon-size:22px}
        .tx{min-width:0}
        #n{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        #s{font-size:12px;color:var(--secondary-text-color);margin-top:1px}
        .ib2{margin-left:auto;display:flex;gap:6px}
        .ib2 .b{width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer;background:color-mix(in srgb,var(--acc) 14%,transparent);color:var(--acc)}
        .ib2 .b:active{opacity:.55}
        .ib2 ha-icon{--mdc-icon-size:20px}
        .win{position:relative;height:190px;border-radius:18px;overflow:hidden;touch-action:none;user-select:none;background:color-mix(in srgb,var(--acc) 9%,var(--card-background-color,#1c1c1c))}
        .f{position:absolute;left:10px;right:10px;border-radius:10px;pointer-events:none;background:color-mix(in srgb,var(--acc) 38%,var(--card-background-color,#1c1c1c))}
        .h{position:absolute;left:0;right:0;height:26px;cursor:grab;touch-action:none;display:flex}
        .h::after{content:"";align-self:flex-start;margin:0 10px;width:calc(100% - 20px);height:6px;border-radius:3px;background:color-mix(in srgb,var(--acc) 55%,#fff);opacity:.9}
        #hb::after{align-self:flex-end}
        .h:active{cursor:grabbing}
        .ins{display:flex;gap:8px;margin-top:12px}
        .ins label{flex:1;display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 12px;border-radius:14px;font-size:12px;color:var(--secondary-text-color);background:color-mix(in srgb,var(--acc) 12%,transparent)}
        input{width:48px;box-sizing:border-box;background:transparent;color:var(--primary-text-color);border:0;border-radius:8px;padding:2px 0;font-size:13px;font-weight:600;text-align:right;outline:none;-moz-appearance:textfield}
        input:focus{box-shadow:0 0 0 1px var(--acc)}
        input::-webkit-outer-spin-button,input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
        .noicon .ic,.nostate #s,.noname #n{display:none}
        .nohead .ic,.nohead .tx{display:none}
        .compact.nohead .t{display:none}
        .compact.nohead{padding:8px}
        .compact{padding:12px 8px;cursor:pointer}
        .compact .t{flex-direction:column;gap:6px;margin-bottom:10px;text-align:center}
        .compact .ic{width:38px;height:38px}
        .compact .ib2,.compact .ins{display:none}
        .compact #n{font-size:13px}
        .compact .win{height:120px;border-radius:14px}
        .compact .f{left:6px;right:6px;border-radius:6px}
        .compact .h{height:20px}
        .compact .h::after{margin:0 6px;width:calc(100% - 12px);height:5px}
      </style>
      <ha-card><div class="t"><div class="ic"><ha-icon id="ico" icon="mdi:blinds"></ha-icon></div><div class="tx"><div id="n"></div><div id="s"></div></div>
        <div class="ib2"><div class="b" data-s="open_cover"><ha-icon icon="mdi:chevron-double-up"></ha-icon></div><div class="b" data-s="stop_cover"><ha-icon icon="mdi:stop"></ha-icon></div><div class="b" data-s="close_cover"><ha-icon icon="mdi:unfold-more-horizontal"></ha-icon></div><div class="b" id="all" title="Copy to all windows" style="display:none"><ha-icon icon="mdi:content-copy"></ha-icon></div></div></div>
      <div class="win" id="w"><div class="f" id="ft"></div><div class="h" id="ht"></div><div class="h" id="hb"></div></div>
      <div class="ins"><label>Top<input id="it" type="number" min="0" max="100" inputmode="numeric"></label><label>Bottom<input id="ib" type="number" min="0" max="100" inputmode="numeric"></label></div>
</ha-card>`;
      const r = this.shadowRoot;
      // up = gather the fabric at the top (top rail 0, bottom rail 100); close = both rails at their edge; stop = stop both
      const pos = (t, b) => { this._hass.callService("cover", "set_cover_position", { entity_id: this._c.entity_top, position: t });
        this._hass.callService("cover", "set_cover_position", { entity_id: this._c.entity_bottom, position: b }); };
      r.querySelectorAll(".b[data-s]").forEach(b => b.addEventListener("click", () => {
        const a = b.dataset.s;
        if (a === "open_cover") pos(0, 100);
        else if (a === "close_cover") pos(0, 0);
        else [this._c.entity_top, this._c.entity_bottom].forEach(e => this._hass.callService("cover", "stop_cover", { entity_id: e }));
      }));
      const num = (id, which) => r.getElementById(id).addEventListener("change", ev => {
        const entity = which === "t" ? this._c.entity_top : this._c.entity_bottom;
        if (!ev.target.value.trim() || this._pos(entity) == null) { this._draw(); return; }
        let v = Math.round(Number(ev.target.value)); if (isNaN(v)) return; v = Math.min(100, Math.max(0, v));
        const other = this._pos(which === "t" ? this._c.entity_bottom : this._c.entity_top);
        v = Math.min(v, 100 - (other ?? 0));
        this._hass.callService("cover", "set_cover_position", { entity_id: entity, position: v });
      });
      num("it", "t"); num("ib", "b");
      r.getElementById("all").addEventListener("click", () => {
        const pt = this._pos(this._c.entity_top), pb = this._pos(this._c.entity_bottom);
        if (pt == null || pb == null) return;
        (this._c.group || []).forEach(g => {
          this._hass.callService("cover", "set_cover_position", { entity_id: g.entity_top, position: pt });
          this._hass.callService("cover", "set_cover_position", { entity_id: g.entity_bottom, position: pb });
        });
      });
      ["ht", "hb"].forEach(id => {
        const h = r.getElementById(id);
        h.addEventListener("click", ev => ev.stopPropagation());
        const current = ev => this._drag === id && this._pointer === ev.pointerId;
        h.addEventListener("pointerdown", ev => {
          if (this._drag || this._pos(id === "ht" ? this._c.entity_top : this._c.entity_bottom) == null || ev.button !== 0 || !ev.isPrimary) return;
          h.setPointerCapture(ev.pointerId);
          this._pending = null; this._over = null; this._drag = id; this._pointer = ev.pointerId; ev.preventDefault();
        });
        h.addEventListener("pointermove", ev => { if (current(ev)) this._move(ev); });
        h.addEventListener("pointerup", ev => { if (current(ev)) this._end(ev); });
        const cancel = ev => { if (current(ev)) { this._drag = this._over = null; this._draw(); } };
        h.addEventListener("pointercancel", cancel);
        h.addEventListener("lostpointercapture", cancel);
      });
    }
    const card = this.shadowRoot.querySelector("ha-card");
    card.classList.toggle("compact", !!c.compact);
    const hi = !!(c.hide_header || c.hide_icon), hn = !!(c.hide_header || c.hide_name), hs = !!(c.hide_header || c.hide_state);
    card.classList.toggle("noicon", hi); card.classList.toggle("noname", hn); card.classList.toggle("nostate", hs);
    card.classList.toggle("nohead", hi && hn && hs);
    this.style.setProperty("--acc", c.color || "var(--primary-color)");
    card.onclick = c.compact && c.navigation_path ? () => {
      history.pushState(null, "", c.navigation_path);
      window.dispatchEvent(new Event("location-changed"));
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    } : null;
    this.shadowRoot.getElementById("n").textContent = c.name || "Blind";
  }
  set hass(h) { const t = hassTrack(this, h, this._c); if (!t) return; this._hass = t; if (!this._drag) this._draw(); else this.__ht = null; }   // redraw only when its blinds changed
  disconnectedCallback() { this._drag = this._over = null; this.__ht = null; }
  connectedCallback() { this._draw(); }
  _pos(e) { const s = this._hass && this._hass.states[e]; if (!s || s.state === "unavailable" || s.state === "unknown") return null; const p = s.attributes.current_position; return Number.isFinite(p) ? p : (s.state === "closed" ? 0 : 100); }
  _draw(over) {
    if (!this._hass || !this.shadowRoot) return;
    const r = this.shadowRoot, c = this._c;
    const pt = over && over.t != null ? over.t : this._pos(c.entity_top);
    const pb = over && over.b != null ? over.b : this._pos(c.entity_bottom);
    // top rail sits just inside the window's top edge, bottom rail inside the bottom edge; fabric hangs between them
    r.getElementById("ft").style.cssText = `top:calc(${pt ?? 0}% + 5px);bottom:calc(${pb ?? 0}% + 5px)`;
    r.getElementById("ht").style.cssText = pt == null ? "visibility:hidden" : `top:${pt}%`;
    r.getElementById("hb").style.cssText = pb == null ? "visibility:hidden" : `bottom:${pb}%`;
    const it = r.getElementById("it"), ib = r.getElementById("ib");
    it.disabled = pt == null; ib.disabled = pb == null;
    if (r.activeElement !== it) it.value = pt ?? "";
    if (r.activeElement !== ib) ib.value = pb ?? "";
    const closed = pt === 0 && pb === 0;
    r.getElementById("s").textContent = pt == null || pb == null ? "Position unavailable" : closed ? "Closed" : c.compact ? "Open" : `Open · ${pt}% / ${pb}%`;
    r.getElementById("ico").setAttribute("icon", closed ? "mdi:blinds" : "mdi:blinds-open");
    r.getElementById("all").style.display = (this._c.group || []).length ? "" : "none";
  }
  _frac(ev) { const b = this.shadowRoot.getElementById("w").getBoundingClientRect(); return Math.min(1, Math.max(0, (ev.clientY - b.top) / b.height)); }
  _move(ev) {
    const f = Math.round(this._frac(ev) * 100), o = {};
    if (this._drag === "ht") o.t = Math.min(f, 100 - (this._pos(this._c.entity_bottom) ?? 0));
    else o.b = Math.min(100 - f, 100 - (this._pos(this._c.entity_top) ?? 0));
    this._over = o; this._draw(o);
  }
  async _end() {
    const over = this._over, top = this._drag === "ht";
    this._drag = this._over = null;
    const entity = top ? this._c.entity_top : this._c.entity_bottom;
    if (!over || this._pos(entity) == null) { this._draw(); return; }
    this._pending = over;
    try {
      await this._hass.callService("cover", "set_cover_position", {
        entity_id: entity, position: top ? over.t : over.b
      });
    } catch {
      if (this._pending === over) this._draw();
    } finally {
      if (this._pending === over) this._pending = null;
    }
  }
  getCardSize() { return this._c && this._c.compact ? 3 : 4; }
  static getConfigElement() { return document.createElement("blind-dual-card-editor"); }
  static getStubConfig(h) { const cv = Object.keys((h && h.states) || {}).filter(e => e.startsWith("cover.")); return { name: "Blind", entity_top: cv[0] || "", entity_bottom: cv[1] || cv[0] || "" }; }
}
const BDC_LABELS = { name: "Name", entity_top: "Top rail cover", entity_bottom: "Bottom rail cover", compact: "Compact (small, read-only)", navigation_path: "Tap opens (compact)", color: "Color" };
const BDC_HELP = { navigation_path: "e.g. #blind-left (a pop-up); empty = nothing", color: "Any CSS color, e.g. #ff9800; empty = the theme color" };
const BDC_SCHEMA = [
  { name: "name", selector: { text: {} } },
  { name: "entity_top", required: true, selector: { entity: { domain: "cover" } } },
  { name: "entity_bottom", required: true, selector: { entity: { domain: "cover" } } },
  { name: "compact", selector: { boolean: {} } },
  { name: "navigation_path", selector: { text: {} } },
  { name: "color", selector: { text: {} } },
];
class BlindDualCardEditor extends HTMLElement {   // the simple setup: name, the two covers, compact and color (the other options stay in the code editor)
  setConfig(c) { this._c = { ...c }; this._render(); }
  set hass(h) { this._hass = h; if (this._f) this._f.hass = h; }
  _render() {
    if (!this._f) {
      const f = (this._f = document.createElement("ha-form"));
      f.schema = BDC_SCHEMA;
      f.computeLabel = s => BDC_LABELS[s.name] || s.name;
      f.computeHelper = s => BDC_HELP[s.name] || "";
      f.addEventListener("value-changed", e => { e.stopPropagation(); this._changed(e.detail.value || {}); });
      this.appendChild(f);
    }
    this._f.data = { ...this._c, compact: !!this._c.compact };
    if (this._hass) this._f.hass = this._hass;
  }
  _changed(v) {
    const out = { ...this._c, type: this._c.type || "custom:blind-dual-card" };
    BDC_SCHEMA.forEach(({ name: k }) => { const x = v[k]; if (x === undefined || x === null || x === "" || (k === "compact" && !x)) delete out[k]; else out[k] = x; });
    this._c = out;
    this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: out }, bubbles: true, composed: true }));
  }
}
customElements.define("blind-dual-card", BlindDualCard);
if (!customElements.get("blind-dual-card-editor")) customElements.define("blind-dual-card-editor", BlindDualCardEditor);
window.customCards = window.customCards || [];
window.customCards.push({ type: "blind-dual-card", name: "Dual blind card", description: "Top-down/bottom-up blind with two rails" });
