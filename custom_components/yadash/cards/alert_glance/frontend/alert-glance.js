/* alert-glance: four icons with counts for the Alerts tile (failed integrations, offline devices, safety sensors, low batteries); grey when 0.
   config: { type: custom:alert-glance, errors: sensor with attribute items (k = integration|offline|danger|battery), warnings?: sensor (state = count)  -- or --  template: Jinja template that renders JSON {"offline": n, "danger": n, "low": n},
             style?: css for the card element (e.g. position:absolute over a tile) }
   Auto-loaded by custom_components/alert_glance (no dashboard resource). */
// Both the counters and the list use the same subset of the shared HA sensors.
function alertState(state) {
  return state && state.state !== "unavailable" && state.state !== "unknown" ? state : null;
}

function visibleAlertItems(items, audience, user) {
  if (!audience) return items;
  const { areas, entities, devices } = audience;
  return items.filter(x => [areas?.[x.a], entities?.[x.e], devices?.[x.d]].every(users => !Array.isArray(users) || users.includes(user)));
}

function stopTemplate(card) {
  const sub = card._templateSub;
  card._templateSub = null;
  if (sub?.promise) sub.promise.then(u => u()).catch(() => {});
}

function subscribeTemplate(card, receive) {
  const template = card._c?.template, connection = card._hass?.connection;
  if (!template || !connection || !card.isConnected || card._templateSub) return;
  const sub = card._templateSub = {};
  sub.promise = connection.subscribeMessage(m => {
    if (card._templateSub !== sub) return;
    let value;
    try { value = typeof m.result === "string" ? JSON.parse(m.result) : m.result; } catch (e) { value = null; }
    receive(value);
  }, { type: "render_template", template });
  sub.promise.catch(() => { if (card._templateSub === sub) card._templateSub = null; });
}

class AlertGlance extends HTMLElement {
  setConfig(c) {
    if (!c || !(c.template || c.errors)) throw new Error("alert-glance: errors (+ warnings) entities or a template is required");
    stopTemplate(this);
    this._c = c; this._key = null; this._n = null;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.style.cssText = "display:block;" + (c.style || "");
    this.shadowRoot.innerHTML = `<style>
      .i{display:flex;align-items:center;height:100%;box-sizing:border-box}
      .i:not(.wide){display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2px;padding-inline:6px;container-type:inline-size}
      .it{display:flex;flex-direction:column;align-items:center;gap:1px;font-size:11px;font-weight:600;line-height:1}
      ha-icon{--mdc-icon-size:18px}
      @supports (width:1cqi){.i:not(.wide) ha-icon{--mdc-icon-size:clamp(14px,18cqi,20px)}}
      .wide .it{flex:1;flex-direction:row;justify-content:center;gap:8px;height:34px;border-left:1px solid rgba(127,127,127,.25)}.wide .it:first-child{border-left:0}
      .wide ha-icon{--mdc-icon-size:22px}.wide b{display:block;font-size:16px;font-weight:600;line-height:1.1}.wide small{display:block;font-size:11px;font-weight:400;white-space:nowrap;color:var(--secondary-text-color)}
    </style><div class="i${c.wide ? " wide" : ""}"></div>`;
    if (c.errors && this._hass) this._fromEntities(); else this._sub();
  }
  set hass(h) {
    if (this._hass?.connection !== h?.connection) stopTemplate(this);
    this._hass = h;
    if (h && this._c?.errors) this._fromEntities(); else this._sub();
  }
  _fromEntities() {   // entity mode: plain states, nothing to evaluate per client
    const s = this._hass.states, c = this._c, e = alertState(s[c.errors]), w = alertState(s[c.warnings]);
    const user = this._hass.user?.id;
    const it = visibleAlertItems(e?.attributes.items || [], c.audience, user), cnt = k => e ? it.filter(x => x.k === k).length : null;
    const low = w && c.audience && Array.isArray(w.attributes.items)
      ? visibleAlertItems(w.attributes.items, c.audience, user).length : w ? parseInt(w.state) || 0 : c.warnings ? null : cnt("battery");
    this._n = { integration: cnt("integration"), offline: cnt("offline"), danger: cnt("danger"), low }; this._draw();
  }
  connectedCallback() { if (this._c && this._c.errors) { if (this._hass) this._fromEntities(); } else this._sub(); }
  disconnectedCallback() { stopTemplate(this); }
  _sub() {
    if (this._c?.errors) return;
    subscribeTemplate(this, n => { this._n = n; this._draw(); });
  }
  _draw() {
    const el = this.shadowRoot && this.shadowRoot.querySelector(".i"); if (!el) return;
    const n = this._n || {}, key = JSON.stringify(n); if (key === this._key) return; this._key = key;
    const display = (v) => v === null ? "–" : v || 0;
    const it = (ic, v, col, name) => `<div class="it" style="color:${v ? col : "rgba(127,127,127,.45)"}"><ha-icon icon="${ic}"></ha-icon>${this._c.wide ? `<span><b>${display(v)}</b><small>${name}</small></span>` : display(v)}</div>`;
    el.innerHTML = it("mdi:puzzle-remove", n.integration, "#f87171", "Integrations") + it("mdi:lan-disconnect", n.offline, "#f87171", "Offline") + it("mdi:smoke-detector-variant-alert", n.danger, "#f87171", "Sensors") + it("mdi:battery-alert-variant-outline", n.low, "#fbbf24", "Low battery");
  }
  getCardSize() { return 1; }
  getGridOptions() { return { columns: 6, rows: 1 }; }
}
if (!customElements.get("alert-glance")) customElements.define("alert-glance", AlertGlance);

/* alert-list: custom:alert-list  (the list in the Alerts pop-up). config: { template: Jinja template that renders a JSON list of
   {k: "integration"|"offline"|"danger"|"battery", n: name, a?: area, m?: message (integration), i?: domain (integration), s?: "failed"|"retry", v?: battery % (-1 = low)}. Grouped rows with a coloured icon, area and a status badge. */
const alKey = t => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return "al_cache:" + h; };   // last result per template (also filled by www/warmup.js)
const alGet = t => { try { const o = JSON.parse(localStorage.getItem(alKey(t))); return o && Date.now() - o.t < 36e5 ? o.n : null; } catch (x) { return null; } };
class AlertList extends HTMLElement {
  setConfig(c) {
    if (!c || !(c.template || c.entities)) throw new Error("alert-list: entities (sensors with an items attribute) or a template is required");
    stopTemplate(this);
    if (this._empty) {
      this.style.display = ""; this._empty = false; this._cell();
    }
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
      .ok.missing{background:rgba(127,127,127,.12);color:var(--secondary-text-color)}
      .ig{position:relative;flex:none;width:32px;height:32px;border:0;border-radius:50%;padding:0;display:flex;align-items:center;justify-content:center;cursor:pointer;background:rgba(127,127,127,.16);color:var(--primary-text-color);opacity:.55;--mdc-icon-size:18px}.ig:hover,.ig:focus-visible{opacity:1}.ig.arm{background:var(--warning-color,#fb923c);color:#fff;opacity:1}.tip{display:none;position:absolute;right:calc(100% + 6px);top:50%;transform:translateY(-50%);white-space:nowrap;padding:3px 8px;border-radius:10px;background:var(--warning-color,#fb923c);color:#fff;font-size:11px;font-weight:600;line-height:14px;pointer-events:none;box-shadow:0 1px 4px rgba(0,0,0,.25)}.arm .tip{display:block}
      .ld{display:flex;justify-content:center;padding:28px 0}.ld i{width:26px;height:26px;border-radius:50%;border:3px solid rgba(127,127,127,.25);border-top-color:var(--primary-color,#03a9f4);animation:sp .8s linear infinite}@keyframes sp{to{transform:rotate(360deg)}}
    </style><div id="l"><div class="ld"><i></i></div></div>`;   // spinner until the template's first result arrives (or the cached last result)
    if (c.entities) { if (this._hass) this._fromEntities(); else this._n = []; return; }
    this._unavailable = false;
    this._n = alGet(c.template); if (this._n) this._draw();
    this._sub();
  }
  set hass(h) {
    if (this._hass?.connection !== h?.connection) stopTemplate(this);
    this._hass = h;
    if (h && this._c?.entities) this._fromEntities(); else this._sub();
  }
  _fromEntities() {   // entity mode: concatenate the items attribute of the given sensors
    const states = this._c.entities.map(e => alertState(this._hass.states[e]));
    this._unavailable = states.some(state => !state);
    const items = states.flatMap(state => state?.attributes.items || []);
    this._n = visibleAlertItems(items, this._c.audience, this._hass.user?.id);
    if (this._c.area) this._n = this._n.filter(x => x.a === this._c.area);
    this._draw();   // area: only the items of that room (a room pop-up)
  }
  _cell() {   // quiet and nothing to show: the grid cell around it goes too (the pop-up hides a [yd-empty] cell; hui-card resets its own display)
    const hc = this.parentNode; if (!this._c || !this._c.quiet || !hc || hc.localName !== "hui-card") return;
    hc.style.display = this._empty ? "none" : ""; hc.toggleAttribute("yd-empty", !!this._empty);
  }
  connectedCallback() { requestAnimationFrame(() => this._cell()); if (this._c && this._c.entities) { if (this._hass) this._fromEntities(); } else this._sub(); }
  disconnectedCallback() { stopTemplate(this); }
  _sub() {
    if (this._c?.entities) return;
    const template = this._c?.template;
    subscribeTemplate(this, n => {
      this._n = Array.isArray(n) ? n : [];
      try { localStorage.setItem(alKey(template), JSON.stringify({ t: Date.now(), n: this._n })); } catch (e) {}
      this._draw();
    });
  }
  _draw() {
    const el = this.shadowRoot && this.shadowRoot.querySelector("#l"); if (!el) return;
    const gone = this._gone || (this._gone = new Set()); for (const id of [...gone]) if (!(this._n || []).some(x => (x.e || x.d) === id)) gone.delete(id);   // the list caught up: forget it (so Un-ignore shows it again)
    const n = (this._n || []).filter(x => !gone.has(x.e || x.d)), key = JSON.stringify([n, this._unavailable]); if (key === this._key) return; this._key = key;   // gone: ignored here just now (the new list follows after the dashboard is made again)
    const esc = t => String(t ?? "").replace(/[&<>"']/g, x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[x]));
    const G = [["integration", "Integrations", "mdi:puzzle-remove", "#f87171"], ["offline", "Offline", "mdi:lan-disconnect", "#f87171"], ["danger", "Alarms", "mdi:smoke-detector-variant-alert", "#f87171"], ["battery", "Low battery", "mdi:battery-alert-variant-outline", "#fbbf24"]];
    let html = "";
    for (const [k, t, ic, col] of G) {
      const rows = n.filter(x => x.k === k); if (!rows.length) continue;
      if (k === "battery") rows.sort((a, b) => (a.v < 0 ? 0 : a.v) - (b.v < 0 ? 0 : b.v));
      html += `<div class="g"><h5><span>${t}</span><span>${rows.length}</span></h5>` + rows.map(r => {
        const pct = k === "battery" && r.v >= 0, c = pct && r.v < 10 ? "#fb923c" : col;
        const right = k === "integration" ? (r.s === "retry" ? "Retrying" : "Failed") : k === "offline" ? "Offline" : k === "danger" ? "Active" : pct ? `${Math.round(r.v)}%<div class="bar"><i style="width:${Math.max(4, r.v)}%"></i></div>` : "Low";
        return `<div class="r" style="--c:${c}" data-d="${esc(r.d)}" data-e="${esc(r.e)}" data-i="${esc(r.i)}"><div class="ic"><ha-icon icon="${ic}"></ha-icon></div><div class="t"><b>${esc(r.n)}</b>${r.a || r.m ? `<small>${esc(r.a || r.m)}</small>` : ""}</div><div class="v">${right}</div>${this._c.ignore && (r.e || r.d) ? `<button class="ig" type="button" title="Ignore" aria-label="Ignore"><ha-icon icon="mdi:eye-off"></ha-icon><span class="tip">Tap again to ignore</span></button>` : ""}</div>`;
      }).join("") + `</div>`;
    }
    el.onclick = ev => {   // row -> its device page (entity more-info if it has no device)
      const r = ev.target.closest && ev.target.closest(".r"); if (!r) return;
      const b = ev.target.closest(".ig"); if (b) { ev.stopPropagation(); this._ignore(r, b); return; }   // Ignore: tap twice, then never alert for it again
      if (r.dataset.i) { sessionStorage.setItem("alertBack", location.pathname); history.pushState(null, "", "/config/integrations/integration/" + r.dataset.i); window.dispatchEvent(new CustomEvent("location-changed")); }   // a failed integration: its integration page
      else if (r.dataset.d) { sessionStorage.setItem("alertBack", location.pathname); history.pushState(null, "", "/config/devices/device/" + r.dataset.d); window.dispatchEvent(new CustomEvent("location-changed")); }
      else if (r.dataset.e) this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: r.dataset.e }, bubbles: true, composed: true }));
    };
    if (this._unavailable) html += '<div class="ok missing"><ha-icon icon="mdi:alert-circle-outline"></ha-icon>Some alert data is unavailable</div>';
    if (this._c.quiet) { this.style.display = html ? "" : "none"; this._empty = !html; this._cell(); if (!html) { el.innerHTML = ""; return; } }   // quiet (a room pop-up): nothing at all while all is fine, also no empty grid cell (its gap)
    el.innerHTML = html || `<div class="ok"><ha-icon icon="mdi:check-circle"></ha-icon>All OK</div>`;
  }
  _ignore(r, b) {   // first tap: the eye turns orange with "Tap again to ignore" for 2 s (as Hide in the doors pop-up); a second tap in that time ignores the item
    const id = r.dataset.e || r.dataset.d; if (!id || !this._hass) return;
    const lbl = (t) => { b.title = t; b.setAttribute("aria-label", t); };
    if (!b.classList.contains("arm")) {
      b.classList.add("arm"); lbl("Tap again to ignore");
      clearTimeout(b._t); b._t = setTimeout(() => { b.classList.remove("arm"); lbl("Ignore"); }, 2000);
      return;
    }
    clearTimeout(b._t); b.disabled = true;
    this._hass.callWS(r.dataset.e ? { type: "yadash/alerts/ignore", entity_id: id } : { type: "yadash/alerts/ignore", device_id: id })
      .then(() => { this._gone.add(id); this._key = null; this._draw(); })
      .catch(e => { b.disabled = false; b.classList.remove("arm"); b.title = "Ignore"; b.setAttribute("aria-label", "Ignore"); window.alert("Could not ignore: " + ((e && e.message) || e)); });
  }
  getCardSize() { return 3; }
  getGridOptions() { return { columns: 12, rows: "auto" }; }
}
if (!customElements.get("alert-list")) customElements.define("alert-list", AlertList);

/* A tile feature of the doors pop-up: a small Hide icon (mdi:eye-off) in the look of the alerts list's Ignore button. Two taps, mouse and touch alike: the first turns it orange for 2 s (with "Tap again to hide" at its left), the second hides.
   The sensor goes into Hidden of the doors settings: out of the doors tile and the pop-up, shown again from there. */
class YadashHideOpening extends HTMLElement {
  static getStubConfig() { return { type: "custom:yadash-hide-opening" }; }
  setConfig(c) { this._c = c; }
  set hass(h) { this._hass = h; this._draw(); }
  set stateObj(s) { this._s = s; }
  connectedCallback() { this._draw(); }
  _draw() {
    if (this._b) return;
    const r = this.shadowRoot || this.attachShadow({ mode: "open" });
    r.innerHTML = `<style>:host{display:flex;align-items:center;justify-content:flex-end;height:100%}
      .ok.missing{background:rgba(127,127,127,.12);color:var(--secondary-text-color)}
      .ig{position:relative;flex:none;width:32px;height:32px;border:0;border-radius:50%;padding:0;display:flex;align-items:center;justify-content:center;cursor:pointer;background:rgba(127,127,127,.16);color:var(--primary-text-color);opacity:.55;--mdc-icon-size:18px}.ig:hover,.ig:focus-visible{opacity:1}.ig.arm{background:var(--warning-color,#fb923c);color:#fff;opacity:1}.tip{display:none;position:absolute;right:calc(100% + 6px);top:50%;transform:translateY(-50%);white-space:nowrap;padding:3px 8px;border-radius:10px;background:var(--warning-color,#fb923c);color:#fff;font-size:11px;font-weight:600;line-height:14px;pointer-events:none;box-shadow:0 1px 4px rgba(0,0,0,.25)}.arm .tip{display:block}</style><button class="ig" type="button" title="Hide" aria-label="Hide"><ha-icon icon="mdi:eye-off"></ha-icon><span class="tip">Tap again to hide</span></button>`;
    this._b = r.querySelector(".ig");
    this._b.addEventListener("click", (ev) => { ev.stopPropagation(); this._hide(); });
    requestAnimationFrame(() => this._fit());
  }
  _fit() {   // Home Assistant gives an inline feature half the tile: this one needs only its button, so the name keeps the rest
    let n = this; for (let i = 0; n && i < 8; i++) { if (n.localName === "hui-card-features") { Object.assign(n.style, { width: "auto", paddingInlineStart: "0px" }); return; } n = n.parentNode || n.host; }
  }
  async _hide() {
    const b = this._b, id = this._s && this._s.entity_id; if (!id || !this._hass) return;
    const lbl = (t) => { b.title = t; b.setAttribute("aria-label", t); };
    const reset = () => { b.disabled = false; b.classList.remove("arm"); lbl("Hide"); };
    if (!b.classList.contains("arm")) { b.classList.add("arm"); lbl("Tap again to hide"); clearTimeout(b._t); b._t = setTimeout(reset, 2000); return; }   // first tap: the icon turns orange with "Tap again to hide" for 2 s
    clearTimeout(b._t); b.disabled = true;
    try {
      await this._hass.callWS({ type: "yadash/edit/opening/hide", entity_id: id });
      let n = this; while (n && n.localName !== "hui-conditional-card" && n.localName !== "popup-card") n = n.parentNode || n.host;   // gone at once (the rebuilt dashboard leaves it out)
      if (n && n.localName === "hui-conditional-card") { const hc = n.parentNode && n.parentNode.localName === "hui-card" ? n.parentNode : n; hc.style.display = "none"; }
    } catch (e) { reset(); window.alert("Could not hide: " + ((e && e.message) || e)); }
  }
}
if (!customElements.get("yadash-hide-opening")) {
  customElements.define("yadash-hide-opening", YadashHideOpening);
  (window.customTileFeatures = window.customTileFeatures || []).push({ type: "yadash-hide-opening", name: "Hide (YADASH doors pop-up)", supported: (s) => !!s && String(s.entity_id).startsWith("binary_sensor.") });
}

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
