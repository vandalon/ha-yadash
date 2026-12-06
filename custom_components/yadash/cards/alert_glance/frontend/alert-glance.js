/* alert-glance: three icons with counts for the Alerts tile (offline devices, safety sensors, low batteries); grey when 0.
   config: { type: custom:alert-glance, errors: sensor with attribute items (k = offline|danger|battery), warnings?: sensor (state = count)  -- or --  template: Jinja template that renders JSON {"offline": n, "danger": n, "low": n},
             style?: css for the card element (e.g. position:absolute over a tile) }
   Auto-loaded by custom_components/alert_glance (no dashboard resource). */
class AlertGlance extends HTMLElement {
  setConfig(c) {
    if (!c || !(c.template || c.errors)) throw new Error("alert-glance: errors (+ warnings) entities or a template is required");
    this._c = c; this._key = null;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.style.cssText = "display:block;" + (c.style || "");
    this.shadowRoot.innerHTML = `<style>
      .i{display:flex;align-items:center;justify-content:center;gap:14px;height:100%;box-sizing:border-box;padding:0 0 0 2.5px}
      .it{display:flex;flex-direction:column;align-items:center;gap:1px;font-size:11px;font-weight:600;line-height:1}
      ha-icon{--mdc-icon-size:20px}
      .wide{gap:0;padding:0}.wide .it{flex:1;flex-direction:row;justify-content:center;gap:8px;height:34px;border-left:1px solid rgba(127,127,127,.25)}.wide .it:first-child{border-left:0}
      .wide ha-icon{--mdc-icon-size:22px}.wide b{display:block;font-size:16px;font-weight:600;line-height:1.1}.wide small{display:block;font-size:11px;font-weight:400;white-space:nowrap;color:var(--secondary-text-color)}
    </style><div class="i${c.wide ? " wide" : ""}"></div>`;
    this._sub();
  }
  set hass(h) { const first = !this._hass; this._hass = h; if (this._c && this._c.errors) this._fromEntities(); else if (first) this._sub(); }
  _fromEntities() {   // entity mode: plain states, nothing to evaluate per client
    const s = this._hass.states, c = this._c, e = s[c.errors], w = c.warnings && s[c.warnings];
    const it = (e && e.attributes.items) || [], cnt = k => it.filter(x => x.k === k).length;
    this._n = { offline: cnt("offline"), danger: cnt("danger"), low: w ? parseInt(w.state) || 0 : cnt("battery") }; this._draw();
  }
  connectedCallback() { if (this._c && this._c.errors) { if (this._hass) this._fromEntities(); } else this._sub(); }
  disconnectedCallback() { if (this._unsub) { this._unsub.then(u => u()).catch(() => {}); this._unsub = null; } }
  _sub() {   // template mode: the counts come from a server-side template
    const c = this._c, h = this._hass;
    if (!c || !c.template || !h || this._unsub || !this.isConnected) return;
    this._unsub = h.connection.subscribeMessage(m => { try { this._n = typeof m.result === "string" ? JSON.parse(m.result) : m.result; } catch (e) { this._n = null; } this._draw(); },
      { type: "render_template", template: c.template });
  }
  _draw() {
    const el = this.shadowRoot && this.shadowRoot.querySelector(".i"); if (!el) return;
    const n = this._n || {}, key = JSON.stringify(n); if (key === this._key) return; this._key = key;
    const it = (ic, v, col, name) => `<div class="it" style="color:${v ? col : "rgba(127,127,127,.45)"}"><ha-icon icon="${ic}"></ha-icon>${this._c.wide ? `<span><b>${v || 0}</b><small>${name}</small></span>` : v || 0}</div>`;
    el.innerHTML = it("mdi:lan-disconnect", n.offline, "#f87171", "Offline") + it("mdi:smoke-detector-variant-alert", n.danger, "#f87171", "Sensors") + it("mdi:battery-alert-variant-outline", n.low, "#fbbf24", "Low battery");
  }
  getCardSize() { return 1; }
  getGridOptions() { return { columns: 6, rows: 1 }; }
}
if (!customElements.get("alert-glance")) customElements.define("alert-glance", AlertGlance);

/* alert-list: custom:alert-list  (the list in the Alerts pop-up). config: { template: Jinja template that renders a JSON list of
   {k: "offline"|"danger"|"battery", n: name, a?: area, v?: battery % (-1 = low)}. Grouped rows with a coloured icon, area and a status badge. */
const alKey = t => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return "al_cache:" + h; };   // last result per template (also filled by www/warmup.js)
const alGet = t => { try { const o = JSON.parse(localStorage.getItem(alKey(t))); return o && Date.now() - o.t < 36e5 ? o.n : null; } catch (x) { return null; } };
class AlertList extends HTMLElement {
  setConfig(c) {
    if (!c || !(c.template || c.entities)) throw new Error("alert-list: entities (sensors with an items attribute) or a template is required");
    this._c = c; this._key = null;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<style>
      :host{display:block}
      .g{margin:2px 0 10px}.g:last-child{margin-bottom:0}
      h5{margin:0 4px 6px;font-size:11px;font-weight:600;letter-spacing:.6px;text-transform:uppercase;opacity:.55;display:flex;justify-content:space-between}
      .r{cursor:pointer;display:flex;align-items:center;gap:12px;padding:9px 12px;margin-bottom:6px;border-radius:14px;background:rgba(127,127,127,.08);border-left:3px solid var(--c)}
      .ic{flex:none;width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--c) 22%,transparent);color:var(--c);--mdc-icon-size:19px}
      .t{flex:1;min-width:0}.t b{display:block;font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.t small{font-size:11.5px;opacity:.55}
      .v{flex:none;text-align:right;font-size:13px;font-weight:700;color:color-mix(in srgb,var(--c) 70%,var(--primary-text-color))}
      .bar{width:46px;height:5px;border-radius:3px;background:rgba(127,127,127,.22);margin-top:5px;margin-left:auto;overflow:hidden}.bar i{display:block;height:100%;background:var(--c);border-radius:3px}
      .ok{display:flex;align-items:center;justify-content:center;gap:12px;padding:14px;border-radius:14px;background:rgba(52,211,153,.14);color:color-mix(in srgb,#34d399 65%,var(--primary-text-color));font-weight:600;--mdc-icon-size:26px}
      .ig{flex:none;border:0;border-radius:10px;padding:5px 9px;font:inherit;font-size:12px;font-weight:600;cursor:pointer;background:rgba(127,127,127,.16);color:var(--primary-text-color);opacity:.75}.ig:hover{opacity:1}.ig.arm{background:var(--warning-color,#fb923c);color:#fff;opacity:1}
      .ld{display:flex;justify-content:center;padding:28px 0}.ld i{width:26px;height:26px;border-radius:50%;border:3px solid rgba(127,127,127,.25);border-top-color:var(--primary-color,#03a9f4);animation:sp .8s linear infinite}@keyframes sp{to{transform:rotate(360deg)}}
    </style><div id="l"><div class="ld"><i></i></div></div>`;   // spinner until the template's first result arrives (or the cached last result)
    if (c.entities) { if (this._hass) this._fromEntities(); else this._n = []; return; }
    this._n = alGet(c.template); if (this._n) this._draw();
    this._sub();
  }
  set hass(h) { const first = !this._hass; this._hass = h; if (this._c && this._c.entities) this._fromEntities(); else if (first) this._sub(); }
  _fromEntities() {   // entity mode: concatenate the items attribute of the given sensors
    const s = this._hass.states; this._n = [].concat(...this._c.entities.map(e => (s[e] && s[e].attributes.items) || [])); if (this._c.area) this._n = this._n.filter(x => x.a === this._c.area); this._draw();   // area: only the items of that room (a room pop-up)
  }
  connectedCallback() { if (this._c && this._c.entities) { if (this._hass) this._fromEntities(); } else this._sub(); }
  disconnectedCallback() { if (this._unsub) { this._unsub.then(u => u()).catch(() => {}); this._unsub = null; } }
  _sub() {
    const c = this._c, h = this._hass;
    if (!c || !c.template || !h || this._unsub || !this.isConnected) return;
    this._unsub = h.connection.subscribeMessage(m => { try { this._n = typeof m.result === "string" ? JSON.parse(m.result) : m.result; } catch (e) { this._n = []; } try { localStorage.setItem(alKey(c.template), JSON.stringify({ t: Date.now(), n: this._n })); } catch (e) {} this._draw(); },
      { type: "render_template", template: c.template });
    this._unsub.catch(() => { this._unsub = null; });
  }
  _draw() {
    const el = this.shadowRoot && this.shadowRoot.querySelector("#l"); if (!el) return;
    const gone = this._gone || (this._gone = new Set()); for (const id of [...gone]) if (!(this._n || []).some(x => (x.e || x.d) === id)) gone.delete(id);   // the list caught up: forget it (so Un-ignore shows it again)
    const n = (this._n || []).filter(x => !gone.has(x.e || x.d)), key = JSON.stringify(n); if (key === this._key) return; this._key = key;   // gone: ignored here just now (the new list follows after the dashboard is made again)
    const esc = t => String(t == null ? "" : t).replace(/[&<>]/g, x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[x]));
    const G = [["offline", "Offline", "mdi:lan-disconnect", "#f87171"], ["danger", "Alarms", "mdi:smoke-detector-variant-alert", "#f87171"], ["battery", "Low battery", "mdi:battery-alert-variant-outline", "#fbbf24"]];
    let html = "";
    for (const [k, t, ic, col] of G) {
      const rows = n.filter(x => x.k === k); if (!rows.length) continue;
      if (k === "battery") rows.sort((a, b) => (a.v < 0 ? 0 : a.v) - (b.v < 0 ? 0 : b.v));
      html += `<div class="g"><h5><span>${t}</span><span>${rows.length}</span></h5>` + rows.map(r => {
        const pct = k === "battery" && r.v >= 0, c = pct && r.v < 10 ? "#fb923c" : col;
        const right = k === "offline" ? "Offline" : k === "danger" ? "Active" : pct ? `${Math.round(r.v)}%<div class="bar"><i style="width:${Math.max(4, r.v)}%"></i></div>` : "Low";
        return `<div class="r" style="--c:${c}" data-d="${esc(r.d)}" data-e="${esc(r.e)}"><div class="ic"><ha-icon icon="${ic}"></ha-icon></div><div class="t"><b>${esc(r.n)}</b>${r.a ? `<small>${esc(r.a)}</small>` : ""}</div><div class="v">${right}</div>${this._c.ignore && (r.e || r.d) ? `<button class="ig">Ignore</button>` : ""}</div>`;
      }).join("") + `</div>`;
    }
    el.onclick = ev => {   // row -> its device page (entity more-info if it has no device)
      const r = ev.target.closest && ev.target.closest(".r"); if (!r) return;
      const b = ev.target.closest(".ig"); if (b) { ev.stopPropagation(); this._ignore(r, b); return; }   // Ignore: tap twice, then never alert for it again
      if (r.dataset.d) { sessionStorage.setItem("alertBack", location.pathname); history.pushState(null, "", "/config/devices/device/" + r.dataset.d); window.dispatchEvent(new CustomEvent("location-changed")); }
      else if (r.dataset.e) this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: r.dataset.e }, bubbles: true, composed: true }));
    };
    if (this._c.quiet) { this.style.display = html ? "" : "none"; const hc = this.parentNode; if (hc && hc.localName === "hui-card") hc.style.display = html ? "" : "none"; if (!html) { el.innerHTML = ""; return; } }   // quiet (a room pop-up): nothing at all while all is fine, also no empty grid cell (its gap)
    el.innerHTML = html || `<div class="ok"><ha-icon icon="mdi:check-circle"></ha-icon>All OK</div>`;
  }
  _ignore(r, b) {   // first tap: the button turns into "Click again" for 4 s; a second tap in that time ignores the item
    const id = r.dataset.e || r.dataset.d; if (!id || !this._hass) return;
    if (!b.classList.contains("arm")) {
      b.classList.add("arm"); b.textContent = "Click again";
      clearTimeout(b._t); b._t = setTimeout(() => { b.classList.remove("arm"); b.textContent = "Ignore"; }, 4000);
      return;
    }
    clearTimeout(b._t); b.disabled = true;
    this._hass.callWS(r.dataset.e ? { type: "yadash/alerts/ignore", entity_id: id } : { type: "yadash/alerts/ignore", device_id: id })
      .then(() => { this._gone.add(id); this._key = null; this._draw(); })
      .catch(e => { b.disabled = false; b.classList.remove("arm"); b.textContent = "Ignore"; window.alert("Could not ignore: " + ((e && e.message) || e)); });
  }
  getCardSize() { return 3; }
  getGridOptions() { return { columns: 12, rows: "auto" }; }
}
if (!customElements.get("alert-list")) customElements.define("alert-list", AlertList);

/* The device page's back arrow goes to the devices list. When we came from an alert row, send it back to the dashboard instead. */
(() => {
  if (window.__alertBack) return; window.__alertBack = true;
  const chk = () => {
    const back = sessionStorage.getItem("alertBack"); if (!back) return;
    const p = location.pathname;
    if (p === "/config/devices/dashboard") {
      sessionStorage.removeItem("alertBack");
      history.replaceState(null, "", back); window.dispatchEvent(new CustomEvent("location-changed"));
    } else if (!p.startsWith("/config/devices/device/")) sessionStorage.removeItem("alertBack");
  };
  window.addEventListener("location-changed", chk); window.addEventListener("popstate", chk);
})();
