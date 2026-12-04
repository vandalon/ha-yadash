/* YADASH master switch: one row with a name and a switch for a list of entities (lights, switches, fans, toggles).
 * type: custom:yadash-master-card
 *   name: text, icon: mdi icon (optional), entities: [entity ids], power: [power sensors] (optional: their sum is shown)
 * The switch is on when at least one entity is on. A tap turns all of them off when one is on, else all on
 * (homeassistant.turn_on / turn_off). Used by the domain tabs (engine/domain_tabs.py); hidden entities are not in the list. */
(() => {
  if (customElements.get("yadash-master-card")) return;
  // One shared 24 h history per power sensor (5 min), fetched in one call for all cards that ask at about the same moment:
  // a tab has a card per group plus the tab's own card, and they share most sensors.
  const N = 48, SLOT = 864e5 / N, HIST = new Map(); let want = new Set(), wantT = 0;   // sensor -> {at, p: Promise<48 watt values | null>, res}
  async function fetchHist(h) {
    const ids = [...want]; want = new Set(); wantT = 0;
    const end = Date.now(), start = end - 864e5; let r = null;
    try { r = await h.callWS({ type: "history/history_during_period", start_time: new Date(start).toISOString(), end_time: new Date(end).toISOString(), entity_ids: ids, minimal_response: true, no_attributes: true }); } catch (err) { r = null; }
    for (const e of ids) {
      const c = HIST.get(e); if (!c) continue;
      if (!r) { HIST.delete(e); c.res(null); continue; }   // asked again by the next card render after its own 5 min
      const pts = (r[e] || []).map((x) => [x.lu * 1000, parseFloat(x.s)]), out = new Array(N).fill(0); let j = 0, v = 0;
      const k = ((h.states[e] || {}).attributes || {}).unit_of_measurement === "kW" ? 1000 : 1;
      for (let i = 0; i < N; i++) { const t = start + (i + 1) * SLOT; while (j < pts.length && pts[j][0] <= t) { if (Number.isFinite(pts[j][1])) v = pts[j][1] * k; j++; } out[i] = v; }
      c.res(out);
    }
  }
  const slotsOf = (h, e) => {
    const c = HIST.get(e); if (c && Date.now() - c.at < 300000) return c.p;
    let res; const p = new Promise((ok) => { res = ok; }); HIST.set(e, { at: Date.now(), p, res }); want.add(e);
    if (!wantT) wantT = setTimeout(() => fetchHist(h), 30);
    return p;
  };
  class YadashMasterCard extends HTMLElement {
    setConfig(c) { if (!c || !Array.isArray(c.entities)) throw new Error("entities is required"); this._c = c; this._key = null; if (this._hass) this._render(); }
    set hass(h) { this._hass = h; this._render(); }
    getCardSize() { return 1; }
    getGridOptions() { return { columns: 12, rows: 1, min_columns: 3 }; }
    _render() {
      const h = this._hass, c = this._c; if (!h || !c) return;
      const ents = c.entities.filter((e) => h.states[e]);
      const on = ents.filter((e) => h.states[e].state === "on").length;
      let w = null; for (const p of c.power || []) { const s = h.states[p]; const v = s ? parseFloat(s.state) : NaN; if (Number.isFinite(v)) w = (w || 0) + (s.attributes.unit_of_measurement === "kW" ? v * 1000 : v); }
      const pw = w === null ? "" : " · " + (w >= 1000 ? (w / 1000).toFixed(1) + " kW" : Math.round(w) + " W");
      const key = on + "/" + ents.length + pw; if (key === this._key) return; this._key = key;
      if (!this.shadowRoot) {
        this.attachShadow({ mode: "open" }).innerHTML = `<style>
          ha-card{position:relative;overflow:hidden;display:flex;align-items:center;gap:12px;padding:0 12px;height:100%;min-height:56px;box-sizing:border-box;cursor:pointer}
          .t{flex:1;min-width:0}.n{font-weight:600;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.s{font-size:12px;opacity:.7}
          ha-icon{--mdc-icon-size:22px;opacity:.85}
          :host([one]) ha-card{gap:10px;padding:0 10px}:host([one]) ha-switch{display:none}:host([one]) .n{font-size:14px;font-weight:500}
          :host([one]) ha-icon{opacity:1;padding:8px;border-radius:50%;background:rgba(127,127,127,.15)}:host([one][on]) ha-icon{color:var(--state-active-color,#fdd835);background:rgba(253,216,53,.2)}svg.g{position:absolute;left:0;right:0;bottom:0;width:100%;height:60%;pointer-events:none;opacity:.14}svg.g path{fill:var(--primary-color);}.t,ha-icon,ha-switch{position:relative}</style>
          <ha-card><svg class="g" viewBox="0 0 48 10" preserveAspectRatio="none"><path></path></svg><ha-icon></ha-icon><div class="t"><div class="n"></div><div class="s"></div></div><ha-switch></ha-switch></ha-card>`;
        this.shadowRoot.querySelector("ha-card").addEventListener("click", (ev) => { ev.stopPropagation(); this._toggle(); });
      }
      const r = this.shadowRoot, ic = r.querySelector("ha-icon");
      ic.icon = c.icon || ""; ic.style.display = c.icon ? "" : "none";
      r.querySelector(".n").textContent = c.name || "";
      r.querySelector(".s").textContent = (c.entities.length === 1 ? (on ? "On" : "Off") : `${on} of ${ents.length} on`) + pw;
      this.toggleAttribute("one", c.entities.length === 1); this.toggleAttribute("on", on > 0);
      this._graph();
      const sw = r.querySelector("ha-switch"); sw.checked = on > 0; sw.disabled = !ents.length;
    }
    async _graph() {   // last 24 h of the summed power, 48 half-hour slots, drawn as a filled area behind the text
      const h = this._hass, p = (this._c.power || []).filter((e) => h.states[e]); if (!p.length || !this.shadowRoot) return;
      if (this._gAt && Date.now() - this._gAt < 300000) return; this._gAt = Date.now();
      const got = await Promise.all(p.map((e) => slotsOf(h, e))); if (got.some((x) => !x)) return;
      const sum = new Array(N).fill(0); for (const g of got) for (let i = 0; i < N; i++) sum[i] += g[i];
      const mx = Math.max(...sum), mn = Math.min(...sum), y = (v) => (10 - (mx > mn ? 1 + (v - mn) / (mx - mn) * 8.5 : 1.5)).toFixed(2); const path = this.shadowRoot.querySelector("svg.g path"); if (!path) return;
      path.setAttribute("d", mx > 0 ? "M0 10 " + sum.map((v, i) => `L${i} ${y(v)} L${i + 1} ${y(v)}`).join(" ") + " L48 10Z" : "");
    }
    _toggle() {
      const h = this._hass, ents = (this._c.entities || []).filter((e) => h.states[e]); if (!ents.length) return;
      const any = ents.some((e) => h.states[e].state === "on");
      h.callService("homeassistant", any ? "turn_off" : "turn_on", { entity_id: ents });
    }
  }
  customElements.define("yadash-master-card", YadashMasterCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "yadash-master-card", name: "Master switch (YADASH)", description: "One switch for a list of lights, switches or fans.", preview: false });
})();
