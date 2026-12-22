/* YADASH master switch: one row with a name and a switch for a list of entities (lights, switches, fans, toggles).
 * type: custom:yadash-master-card
 *   name: text, icon: mdi icon (optional), entities: [entity ids], power: [power sensors] (optional: their sum is shown)
 * The switch is on when at least one entity is on. A tap on the switch turns all of them off when one is on, else all on; a tap elsewhere shows more info (one entity) or a list of them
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
  const actionable = (h, ids) => ids.filter(e => ["on", "off"].includes(h.states[e]?.state));
  class YadashMasterCard extends HTMLElement {
    setConfig(c) { if (!c || !Array.isArray(c.entities)) throw new Error("entities is required"); this._c = c; this._key = null; if (this._hass) this._render(); }
    set hass(h) { this._hass = h; this._render(); }
    getCardSize() { return 1; }
    getGridOptions() { return { columns: 12, rows: 1, min_columns: 3 }; }
    connectedCallback() {
      this._graphTimer = setInterval(() => { if (this.shadowRoot) this._graph(); }, 60000);
    }
    disconnectedCallback() { clearInterval(this._graphTimer); }
    _render() {
      const h = this._hass, c = this._c; if (!h || !c) return;
      const ents = actionable(h, c.entities);
      const on = ents.filter((e) => h.states[e].state === "on").length;
      let w = null; for (const p of c.power || []) { const s = h.states[p]; const v = s ? parseFloat(s.state) : NaN; if (Number.isFinite(v)) w = (w || 0) + (s.attributes.unit_of_measurement === "kW" ? v * 1000 : v); }
      const pw = w === null ? "" : " · " + (w >= 1000 ? (w / 1000).toFixed(1) + " kW" : Math.round(w) + " W");
      const key = on + "/" + ents.length + pw;
      if (key === this._key) { this._graph(); return; }
      this._key = key;
      if (!this.shadowRoot) {
        this.attachShadow({ mode: "open" }).innerHTML = `<style>
          ha-card{position:relative;overflow:hidden;display:flex;align-items:center;gap:12px;padding:0 12px;height:100%;min-height:56px;box-sizing:border-box;cursor:pointer}
          .t{flex:1;min-width:0}.n{font-weight:600;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.s{font-size:12px;opacity:.7}
          ha-icon{--mdc-icon-size:22px;opacity:.85}
          :host([one]) ha-card,:host([btn]) ha-card{gap:10px;padding:0 10px}:host([one]) ha-switch,:host([btn]) ha-switch{display:none}:host([one]) .n,:host([btn]) .n{font-size:14px;font-weight:500}
          :host([one]) ha-icon,:host([btn]) ha-icon{opacity:1;padding:8px;border-radius:50%;background:rgba(127,127,127,.15)}:host([btn]) ha-icon{cursor:pointer}:host([btn][on]) ha-icon,:host([one][on]) ha-icon{color:var(--state-active-color,#fdd835);background:rgba(253,216,53,.2)}svg.g{position:absolute;left:0;right:0;bottom:0;width:100%;height:60%;pointer-events:none;opacity:.14}svg.g path{fill:var(--primary-color);}.t,ha-icon,ha-switch{position:relative}</style>
          <ha-card><svg class="g" viewBox="0 0 48 10" preserveAspectRatio="none"><path></path></svg><ha-icon></ha-icon><div class="t"><div class="n"></div><div class="s"></div></div><ha-switch></ha-switch></ha-card>`;
        this.shadowRoot.querySelector("ha-card").addEventListener("click", (ev) => { ev.stopPropagation(); if (ev.composedPath().some((n) => n && (n.localName === "ha-switch" || (this.hasAttribute("btn") && n.localName === "ha-icon")))) this._toggle(); else this._info(); });   // button: true = a tile-sized button, its icon switches all (like a tile's icon)   // a tap shows more info; only the switch itself turns them on or off
      }
      const r = this.shadowRoot, ic = r.querySelector("ha-icon");
      ic.icon = c.icon || ""; ic.style.display = c.icon ? "" : "none";
      r.querySelector(".n").textContent = c.name || "";
      r.querySelector(".s").textContent = (!ents.length ? "Unavailable" : c.entities.length === 1 ? (on ? "On" : "Off") : `${on} of ${ents.length} on`) + pw;
      this.toggleAttribute("one", c.entities.length === 1); this.toggleAttribute("btn", !!c.button && c.entities.length > 1); this.toggleAttribute("on", on > 0);
      this._graph();
      const sw = r.querySelector("ha-switch"); sw.checked = on > 0; sw.disabled = !ents.length;
    }
    async _graph() {   // last 24 h of the summed power, 48 half-hour slots, drawn as a filled area behind the text
      const h = this._hass, p = (this._c.power || []).filter((e) => h.states[e]);
      const key = p.join(",");
      if (key !== this._graphKey) {
        this._graphKey = key; this._gAt = 0;
        this.shadowRoot.querySelector("svg.g path").removeAttribute("d");
      }
      if (!p.length) return;
      if (this._gAt && Date.now() - this._gAt < 300000) return; this._gAt = Date.now();
      const got = await Promise.all(p.map((e) => slotsOf(h, e))); if (key !== this._graphKey || got.some((x) => !x)) return;
      const sum = new Array(N).fill(0); for (const g of got) for (let i = 0; i < N; i++) sum[i] += g[i];
      const mx = Math.max(...sum), mn = Math.min(...sum), y = (v) => (10 - (mx > mn ? 1 + (v - mn) / (mx - mn) * 8.5 : 1.5)).toFixed(2); const path = this.shadowRoot.querySelector("svg.g path"); if (!path) return;
      path.setAttribute("d", mx > 0 ? "M0 10 " + sum.map((v, i) => `L${i} ${y(v)} L${i + 1} ${y(v)}`).join(" ") + " L48 10Z" : "");
    }
    _info() {   // one entity: its more-info; more: a list of them, a tap on one opens its more-info
      const h = this._hass, ents = (this._c.entities || []).filter((e) => h.states[e]); if (!ents.length) return;
      const more = (e) => this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId: e } }));
      if (ents.length === 1) return more(ents[0]);
      const w = document.createElement("div"); w.setAttribute("popover", "manual"); w.setAttribute("role", "dialog"); w.setAttribute("aria-modal", "true"); w.setAttribute("aria-label", this._c.name || "");
      w.style.cssText = "position:fixed;inset:0;width:100%;height:100%;margin:0;border:0;padding:0;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;z-index:99999";
      const card = document.createElement("div"); card.style.cssText = "background:var(--card-background-color,#1c1c1c);color:var(--primary-text-color,#fff);border-radius:24px;padding:10px 8px;min-width:260px;max-width:90vw;max-height:80vh;overflow:auto;box-shadow:0 8px 30px rgba(0,0,0,.5);font:500 16px var(--paragraph-font-family,sans-serif)";
      const hd = document.createElement("div"); hd.style.cssText = "padding:8px 16px 6px;font-size:15px;font-weight:600"; hd.textContent = this._c.name || ""; card.appendChild(hd);
      const shut = () => { w.remove(); window.removeEventListener("keydown", esc, true); }, esc = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); shut(); } };
      for (const e of ents) { const st = h.states[e], row = document.createElement("div");
        row.style.cssText = "display:flex;justify-content:space-between;gap:24px;padding:12px 16px;border-radius:16px;cursor:pointer"; row.tabIndex = 0;
        const n = document.createElement("span"), v = document.createElement("span"); n.textContent = st.attributes.friendly_name || e; v.textContent = h.formatEntityState ? h.formatEntityState(st) : st.state; v.style.opacity = ".7";
        row.append(n, v); row.addEventListener("click", (ev) => { ev.stopPropagation(); shut(); more(e); }); card.appendChild(row); }
      w.appendChild(card); w.addEventListener("click", (ev) => { if (ev.target === w) shut(); }); window.addEventListener("keydown", esc, true);
      document.body.appendChild(w); try { w.showPopover(); } catch (e) {}
    }
    _toggle() {
      const h = this._hass, ents = actionable(h, this._c.entities); if (!ents.length) return;
      const any = ents.some((e) => h.states[e].state === "on");
      h.callService("homeassistant", any ? "turn_off" : "turn_on", { entity_id: ents });
    }
  }
  customElements.define("yadash-master-card", YadashMasterCard);
  // Search field of a domain tab (custom:yadash-tab-search, first card of the tab): typing hides the tiles whose name, entity id or group does not match,
  // and the groups left empty. A group whose name matches keeps all its tiles.
  class YadashTabSearch extends HTMLElement {
    setConfig(c) { this._c = c || {}; }
    getCardSize() { return 1; }
    set hass(h) { this._hass = h; if (this._all) this._all.hass = h; if (this.shadowRoot) return;
      this.attachShadow({ mode: "open" }).innerHTML = `<style>:host{display:flex;gap:8px;align-items:stretch}ha-card{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:10px;padding:0 14px;height:56px;box-sizing:border-box}yadash-master-card{flex:0 0 min(260px,42%);display:block}@media (max-width:600px){:host{flex-direction:column}yadash-master-card{flex:none}}input{flex:1;min-width:0;border:0;outline:0;background:none;color:var(--primary-text-color);font:inherit;font-size:16px}ha-icon{opacity:.6;--mdc-icon-size:20px}.x{cursor:pointer;display:none;border:0;padding:0;background:none;color:inherit}</style><ha-card><ha-icon icon="mdi:magnify"></ha-icon><input type="text" placeholder="Search" aria-label="Search this tab" autocomplete="off"><button type="button" class="x" aria-label="Clear"><ha-icon icon="mdi:close"></ha-icon></button></ha-card>`;
      if (this._c.all) { const a = document.createElement("yadash-master-card"); a.setConfig(this._c.all); a.hass = h; this._all = a; this.shadowRoot.appendChild(a); }   // the tab's All button on the same line (owner 2026-12-10)
      const i = this.shadowRoot.querySelector("input"), x = this.shadowRoot.querySelector(".x");
      i.addEventListener("input", () => { x.style.display = i.value ? "block" : "none"; this._filter(i.value); });
      x.addEventListener("click", () => { i.value = ""; x.style.display = "none"; this._filter(""); i.focus(); });
    }
    _view() { let n = this; while (n && !/^hui-(masonry|sections)-view$/.test(n.localName || "")) n = n.parentElement || (n.getRootNode() || {}).host; return n; }
    connectedCallback() { setTimeout(() => this._place(), 0); }
    _place() {   // full width: above the masonry columns, not in the first column (owner 2026-12-10)
      const v = this._view(); if (!v || v.localName !== "hui-masonry-view" || !v.shadowRoot) return;
      const cols = v.shadowRoot.querySelector("#columns"); if (!cols) { setTimeout(() => this._place(), 200); return; }
      let bar = v.shadowRoot.querySelector(".yd-search-bar");
      const cell = this.parentElement && this.parentElement.localName === "hui-card" ? this.parentElement : null;
      if (bar && bar.firstChild && bar.firstChild !== this) { if (cell) cell.style.display = "none"; return; }   // the view drew the columns again: the bar already has a search field
      if (!bar) { bar = document.createElement("div"); bar.className = "yd-search-bar"; bar.style.cssText = "margin:4px 4px 8px;padding:0 var(--masonry-view-card-margin, 4px)"; cols.before(bar); }
      if (this.parentNode !== bar) { if (cell) cell.style.display = "none"; bar.appendChild(this); }
    }
    _filter(q, retries = 10) {
      cancelAnimationFrame(this._retry);
      const v0 = this._view(); if (!v0) return; const v = v0.shadowRoot || v0, h = this._hass, w = q.trim().toLowerCase().split(/\s+/).filter(Boolean);   // the cards live in the view's shadow root
      const deep = (r, o = []) => { for (const n of r.querySelectorAll("*")) { if (n.localName === "hui-card") o.push(n); if (n.shadowRoot) deep(n.shadowRoot, o); } return o; };
      const text = (c) => { const k = c.config || {}, e = [k.entity, ...(k.entities || [])].filter(Boolean); return [k.name, k.heading, ...e, ...e.map((x) => ((h.states[x] || {}).attributes || {}).friendly_name)].filter(Boolean).join(" ").toLowerCase(); };
      const hit = (t) => w.every((x) => t.includes(x));
      const stacks = (r, o = []) => { for (const n of r.querySelectorAll("*")) { if (n.localName === "hui-vertical-stack-card") o.push(n); else if (n.shadowRoot) stacks(n.shadowRoot, o); } return o; };
      for (const top of stacks(v)) {   // one group: [heading or group switch, grid of tiles] (masonry: the stack itself, no hui-card around it)
        const c0 = ((top._config || top.config || {}).cards || [])[0] || {}, all = deep(top.shadowRoot || top);
        const gHit = !w.length || hit(text({ config: { ...c0, heading: (c0.chips || []).map((x) => x.content || "").join(" ") || c0.heading } }));
        let n = 0, sub = null;
        for (const c of all) {   // a group may hold several grids (sensors: one per device, after a sub-heading): each grid and its heading hide when nothing in it matches
          const ty = (c.config || {}).type;
          if (ty === "heading") { sub = c; continue; }
          if (ty !== "grid") continue;
          const sHit = gHit || (sub && hit(text(sub))); let m = 0;
          for (const t of deep(c)) { const on = sHit || hit(text(t)); t.style.display = on ? "" : "none"; if (on) m++; }
          c.style.display = m ? "" : "none"; if (sub) sub.style.display = m ? "" : "none"; sub = null; n += m;
        }
        // HA detaches the contents of a folded stack. Match its config first, then filter the mounted tiles.
        let pending = false;
        for (const c of all) {
          if (c.config?.type !== "vertical-stack") continue;
          const key = c.config.styles?.match?.(/--yadash-fold-([a-z0-9-]+)/)?.[1];
          if (!key) continue;
          const matches = config => hit(text({ config })) || config.cards?.some(matches);
          const reveal = !!(w.length && (n || gHit || matches(c.config)));
          if (reveal && !n) pending = true;
          if (reveal === !!c.__yadashSearch) continue;
          c.__yadashSearch = reveal;
          if (reveal) c.style.setProperty("--yadash-fold-" + key, "block");
          else c.style.removeProperty("--yadash-fold-" + key);
          c._updateVisibility?.();
        }
        if (pending && retries) {
          cancelAnimationFrame(this._retry);
          this._retry = requestAnimationFrame(() => this._filter(q, retries - 1));
        }
        ((top.parentElement && top.parentElement.localName === "hui-card") ? top.parentElement : top).style.display = !w.length || n || pending ? "" : "none";
      }
      for (const c of deep(v).filter((c) => /yadash-master-card/.test((c.config || {}).type || "") && ((c.config || {}).entities || []).length > 1 && /^All( |$)/.test((c.config || {}).name || ""))) c.style.display = w.length ? "none" : "";   // the switch for the whole tab: not while filtering
    }
  }
  if (!customElements.get("yadash-tab-search")) customElements.define("yadash-tab-search", YadashTabSearch);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "yadash-master-card", name: "Master switch (YADASH)", description: "One switch for a list of lights, switches or fans.", preview: false });
})();
