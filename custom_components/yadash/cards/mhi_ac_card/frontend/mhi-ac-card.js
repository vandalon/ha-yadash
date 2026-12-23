/* mhi-ac-card: custom:mhi-ac-card  (Mitsubishi Heavy Industries air conditioner, ESPHome entities)
   config: { climate: climate.bedroom_ac_mhi_air_conditioner, prefix: bedroom_ac, name?: "Bedroom" }
   Uses: climate.<...> (temperature, hvac mode), select.<prefix>_fan_speed / _fan_control_up_down / _fan_control_left_right,
   switch.<prefix>_3d_auto, sensor.<prefix>_outdoor_temperature / _compressor_frequency / _error_code, binary_sensor.<prefix>_defrost.
   transparent (default false): no card background (the dashboard/pop-up shows through); also turns edge_to_edge off.
   edge_to_edge (default true): the gradient bleeds to the edges of the clipping container (e.g. a pop-up) while the content stays in place.
   Auto-loaded by custom_components/mhi_ac_card (no dashboard resource). */
const MODES = [["off", "mdi:power", "Off", "#8a8f98"], ["heat_cool", "mdi:sun-snowflake-variant", "Auto", "#34d399"], ["cool", "mdi:snowflake", "Cool", "#4d9fff"],
  ["heat", "mdi:fire", "Heat", "#fb923c"], ["dry", "mdi:water-percent", "Dry", "#22d3ee"], ["fan_only", "mdi:fan", "Fan", "#a8b0bd"]];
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
class MhiAcCard extends HTMLElement {
  setConfig(c) {
    if (!c || !c.climate || !c.prefix) throw new Error("mhi-ac-card: climate and prefix are required");
    clearTimeout(this._tt); clearTimeout(this._ackT); this._tg = this._sentTarget = null; this._f = null; this._missing = null;
    this._unpaint(); this._bl = null; this._c = c; this._built = false;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }
  getCardSize() { return 6; }
  getGridOptions() { return { columns: 12, rows: "auto" }; }
  _id(d, s) { return `${d}.${this._c.prefix}_${s}`; }
  _call(d, s, data) { if (this._hass) this._hass.callService(d, s, data); try { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); } catch (e) {} }
  _bleed() {   // grow the card to the edges of the nearest wide clipping ancestor (negative margin + matching padding)
    const c = this._c, card = this.shadowRoot.querySelector(".card"); if (!card) return;
    const reset = () => { this._unpaint(); this.style.margin = ""; card.style.padding = ""; card.style.borderRadius = ""; this._bl = null; };
    if (c.edge_to_edge === false || c.transparent) return reset();
    const r = this.getBoundingClientRect(); if (!r.width) return;
    let el = this.parentElement || this.getRootNode().host, box = null, topBox = null, topEl = null;
    for (let i = 0; el && i < 40; i++) {
      const cs = getComputedStyle(el);
      const b = el.getBoundingClientRect(), wide = b.width >= innerWidth * .8 && b.height > r.height;
      if (wide && /(auto|scroll|hidden|clip)/.test(cs.overflowY + cs.overflowX) && !box) box = b;
      if (wide && b.top > 1 && (!topBox || b.top < topBox.top)) { topBox = b; topEl = el; }   // pop-up shell: may not clip itself
      el = el.parentElement || (el.getRootNode() && el.getRootNode().host);
    }
    if (!box) return reset();
    const tt = topBox ? Math.min(topBox.top, box.top) : box.top;
    const l = Math.max(0, r.left - box.left), rt = Math.max(0, box.right - r.right), t = Math.max(0, r.top - tt), b = Math.max(0, box.bottom - r.bottom);
    const k = [l, rt, t, b].map(Math.round).join();
    if (k === this._bl) return; this._bl = k;
    this._unpaint(); if (topEl && topBox && topBox.top < box.top - 1) { this._pe = topEl; this._pb = topEl.style.background; this._paint(); }
    this.style.margin = `-${t}px -${rt}px -${b}px -${l}px`;
    card.style.padding = `${14 + t}px ${14 + rt}px ${12 + b}px ${14 + l}px`; card.style.borderRadius = "0";
  }
  _paint() {   // when the pop-up's rounded shell is outside the clipping container, paint the gradient on the shell itself
    const pe = this._pe, card = this.shadowRoot.querySelector(".card"); if (!pe || !card) return;
    const base = "var(--card-background-color,#1c1c1e)";
    pe.style.setProperty("background", `linear-gradient(160deg,color-mix(in srgb,${card.style.getPropertyValue("--ac") || "#8a8f98"} 22%,${base}) 0%,${base} 62%)`, "important");
    card.style.background = /gradient/.test(getComputedStyle(pe).backgroundImage) ? "none" : "";   // shell paint did not stick: the card keeps its own gradient
  }
  _unpaint() { if (this._pe) { this._pe.style.background = this._pb || ""; this._pe = null; const c = this.shadowRoot.querySelector(".card"); if (c) c.style.background = ""; } }
  connectedCallback() { if (!this._rz) { this._rz = () => { this._bl = null; this._bleed(); }; addEventListener("resize", this._rz); } }
  disconnectedCallback() { clearTimeout(this._tt); clearTimeout(this._ackT); this._tg = this._sentTarget = null; this._unpaint(); this._bl = null; if (this._rz) { removeEventListener("resize", this._rz); this._rz = null; } }
  _build() {
    const c = this._c;
    this.shadowRoot.innerHTML = `<style>
      :host{display:block}
      .card{--ac:#8a8f98;border-radius:var(--ha-card-border-radius,16px);padding:14px 14px 12px;box-sizing:border-box;color:var(--primary-text-color);
        background:linear-gradient(160deg,color-mix(in srgb,var(--ac) 22%,var(--card-background-color,#1c1c1e)) 0%,var(--card-background-color,#1c1c1e) 62%);transition:background .4s}
      .card.tr{background:none!important}
      .top{display:flex;align-items:center;justify-content:space-between;gap:10px}
      .cur{font-size:44px;font-weight:300;line-height:1;letter-spacing:-1px}.cur small{font-size:20px;opacity:.6;margin-left:1px}
      .lbl{font-size:12px;opacity:.6;margin-top:4px}
      /* the flat track of the glass theme (glass.yaml glass-track-*; other themes: a soft grey track): − value + is one track, the modes, fan speed and airflow too */
      .set{display:flex;align-items:center;gap:0;background:var(--glass-track-sheen,none),var(--glass-track-fill,rgba(127,127,127,.12));box-shadow:var(--glass-track-rim,none);border-radius:var(--glass-track-radius,12px);-webkit-backdrop-filter:var(--glass-track-blur,none);backdrop-filter:var(--glass-track-blur,none)}
      .set .t{min-width:64px;text-align:center;font-size:22px;font-weight:600;color:var(--ac)}.set .t small{display:block;font-size:10px;font-weight:500;opacity:.6;color:var(--primary-text-color)}
      button{font:inherit;color:inherit;border:none;cursor:pointer;-webkit-tap-highlight-color:transparent}
      .rb{width:48px;height:48px;border-radius:var(--glass-track-radius,12px);background:transparent;display:flex;align-items:center;justify-content:center;--mdc-icon-size:22px}
      .rb:active{background:var(--glass-track-pressed,rgba(127,127,127,.26))}
      @media (hover:hover) and (pointer:fine){.card button:not(:disabled):hover{background-image:linear-gradient(var(--glass-control-hover,rgba(var(--rgb-primary-text-color,128,128,128),.05)),var(--glass-control-hover,rgba(var(--rgb-primary-text-color,128,128,128),.05)))}}
      .modes{display:grid;grid-template-columns:repeat(6,1fr);gap:0;margin-top:14px;background:var(--glass-track-sheen,none),var(--glass-track-fill,rgba(127,127,127,.12));box-shadow:var(--glass-track-rim,none);border-radius:var(--glass-track-radius,12px);-webkit-backdrop-filter:var(--glass-track-blur,none);backdrop-filter:var(--glass-track-blur,none)}
      .m{position:relative;height:46px;border-radius:var(--glass-track-radius,12px);background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;font-size:10px;opacity:.85;--mdc-icon-size:20px}
      .m.on{z-index:1;background:var(--mc);color:#fff;opacity:1}   /* a mode that runs: its own colour */
      .m.on[data-m=off]{background:var(--glass-track-lit,rgba(127,127,127,.3));color:var(--glass-track-lit-text,var(--primary-text-color))}   /* off: the lit (state) block */
      .m:not(.on):active,.seg button:not(.on):active{background:var(--glass-track-pressed,rgba(127,127,127,.2))}
      .m.on+.m:active,.seg button.on+button:active{margin-left:-12px;padding-left:12px;border-radius:0 12px 12px 0}   /* a pressed neighbour tucks under the lit block: no wedge */
      .m:active:has(+.m.on),.seg button:active:has(+button.on){margin-right:-12px;padding-right:12px;border-radius:12px 0 0 12px}
      h4{margin:14px 2px 6px;font-size:11px;font-weight:600;letter-spacing:.6px;text-transform:uppercase;color:color-mix(in srgb,var(--primary-text-color) 55%,transparent);display:flex;align-items:center;gap:8px}
      h4 .sp{flex:1}
      .seg{display:flex;gap:0;padding:0;background:var(--glass-track-sheen,none),var(--glass-track-fill,rgba(127,127,127,.12));box-shadow:var(--glass-track-rim,none);border-radius:var(--glass-track-radius,12px);-webkit-backdrop-filter:var(--glass-track-blur,none);backdrop-filter:var(--glass-track-blur,none)}
      .seg button{position:relative;flex:1;min-width:0;height:36px;border-radius:var(--glass-track-radius,12px);background:transparent;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:clip;padding:0 2px;--mdc-icon-size:16px}
      .seg button.on{z-index:1;background:var(--glass-track-lit,var(--ac));color:var(--glass-track-lit-text,#fff);font-weight:600}
      .air.off{opacity:.35;pointer-events:none}
      .d3{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 11px 0 8px;border-radius:13px;background:rgba(127,127,127,.14);font-size:11px;font-weight:600;letter-spacing:.3px;text-transform:none;color:var(--primary-text-color);--mdc-icon-size:16px}
      .d3.on{background:var(--ac);color:#fff}
      .foot{display:flex;flex-wrap:wrap;gap:6px;margin-top:14px}
      .chip{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 10px 0 7px;border-radius:12px;background:rgba(127,127,127,.12);font-size:11.5px;--mdc-icon-size:14px;white-space:nowrap}
      .chip.warn{background:#e5484d;color:#fff}.chip.hot{background:rgba(251,146,60,.25);color:color-mix(in srgb,#fb923c 70%,var(--primary-text-color))}
    </style><div class="card${c.transparent ? " tr" : ""}">
      <div class="top"><div><div class="cur"><span id="cur">–</span><small>°C</small></div><div class="lbl" id="lbl"></div></div>
        <div class="set"><button class="rb" id="dn"><ha-icon icon="mdi:minus"></ha-icon></button><div class="t"><span id="tg">–</span><small>target</small></div><button class="rb" id="up"><ha-icon icon="mdi:plus"></ha-icon></button></div></div>
      <div class="modes">${MODES.map(m => `<button class="m" data-m="${m[0]}" style="--mc:${m[3]}"><ha-icon icon="${m[1]}"></ha-icon>${m[2]}</button>`).join("")}</div>
      <h4>Fan speed</h4><div class="seg" id="fan"></div>
      <h4>Airflow<span class="sp"></span><button class="d3" id="d3"><ha-icon icon="mdi:rotate-3d"></ha-icon>3D Auto</button></h4>
      <div class="air" id="air"><div class="seg" id="ud"></div><div class="seg" id="lr" style="margin-top:6px"></div></div>
      <div class="foot" id="foot"></div></div>`;
    const $ = s => this.shadowRoot.querySelector(s);
    this.shadowRoot.querySelectorAll(".m").forEach(b => b.onclick = () => this._call("climate", "set_hvac_mode", { entity_id: c.climate, hvac_mode: b.dataset.m }));
    const bump = d => { const st = this._hass.states[c.climate]; if (!st) return;
      const a = st.attributes, step = a.target_temp_step || 0.5;
      clearTimeout(this._ackT);
      this._tg = Math.min(a.max_temp || 30, Math.max(a.min_temp || 17, (this._tg ?? a.temperature ?? 22) + d * step)); $("#tg").textContent = this._tg.toFixed(1);
      clearTimeout(this._tt); this._tt = setTimeout(() => {
        const target = this._sentTarget = this._tg;
        const settle = () => {
          if (this._sentTarget !== target || this._tg !== target) return;
          this._tg = this._sentTarget = null;
          const actual = this._hass.states[c.climate]?.attributes.temperature;
          $("#tg").textContent = actual == null ? "–" : Number(actual).toFixed(1);
        };
        this._ackT = setTimeout(settle, 8000);
        Promise.resolve(this._hass.callService("climate", "set_temperature", { entity_id: c.climate, temperature: target })).catch(settle);
      }, 700); };
    $("#dn").onclick = () => bump(-1); $("#up").onclick = () => bump(1);
    $("#d3").onclick = () => this._call("switch", "toggle", { entity_id: this._id("switch", "3d_auto") });
    this._built = true; this._key = null; this._bl = null;
    requestAnimationFrame(() => this._bleed());
  }
  _seg(el, ent, labels) {   // segmented control for a select entity
    const st = this._hass.states[ent]; if (!st) { el.style.display = "none"; return; }
    el.style.display = "";
    const opts = st.attributes.options || [], key = opts.join("|");
    if (el._k !== key) { el._k = key; el.innerHTML = opts.map(o => `<button data-o="${o}">${(labels && labels[o]) || o}</button>`).join("");
      el.querySelectorAll("button").forEach(b => b.onclick = () => this._call("select", "select_option", { entity_id: ent, option: b.dataset.o })); }
    el.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.o === st.state));
  }
  set hass(h) {
    const t = this._c && this._built ? hassTrack(this, h, this._c) : (this.__ht = null, h); if (!t) return;   // nothing it shows changed
    h = t; this._hass = h; if (!this._c) return;
    const c = this._c, $ = s => this.shadowRoot.querySelector(s), st = h.states[c.climate];
    if (!st) {
      if (this._missing !== c.climate) {
        clearTimeout(this._tt); clearTimeout(this._ackT); this._tg = this._sentTarget = null; this._f = null;
        this._unpaint(); this._bl = null; this.style.margin = "";
        this._missing = c.climate; this._built = false;
        this.shadowRoot.textContent = "Unknown entity " + c.climate;
      }
      return;
    }
    this._missing = null;
    if (!this._built) this._build(); else if (!this._bl && !this._bt) { this._bt = 1; setTimeout(() => { this._bt = 0; this._bleed(); }, 400); }
    const a = st.attributes, mode = MODES.find(m => m[0] === st.state) || MODES[0], g = (d, s) => h.states[this._id(d, s)];
    $(".card").style.setProperty("--ac", mode[3]); this._paint();
    this.shadowRoot.querySelectorAll(".m").forEach(b => b.classList.toggle("on", b.dataset.m === st.state));
    $("#cur").textContent = a.current_temperature != null ? Number(a.current_temperature).toFixed(1) : "–";
    $("#lbl").textContent = (c.name ? c.name + " · " : "") + (st.state === "off" ? "Off" : mode[2]);
    if (this._sentTarget != null && this._sentTarget === this._tg && Number(a.temperature) === this._sentTarget) {
      clearTimeout(this._ackT);
      this._tg = this._sentTarget = null;
    }
    if (this._tg == null) $("#tg").textContent = a.temperature != null ? Number(a.temperature).toFixed(1) : "–";
    $("#tg").parentElement.style.opacity = st.state === "off" || st.state === "fan_only" ? .35 : 1;
    this._seg($("#fan"), this._id("select", "fan_speed"));
    this._seg($("#ud"), this._id("select", "fan_control_up_down"), { "Up/Center": "Up·Mid", "Center/Down": "Mid·Down" });
    this._seg($("#lr"), this._id("select", "fan_control_left_right"), { "Left/Center": "L·Mid", "Center/Right": "Mid·R", "Center": "Mid" });
    const d3 = g("switch", "3d_auto"); $("#d3").style.display = d3 ? "" : "none"; $("#d3").classList.toggle("on", !!d3 && d3.state === "on");
    $("#air").classList.toggle("off", !!d3 && d3.state === "on");   // 3D Auto steers the louvres itself
    const chips = [], ot = g("sensor", "outdoor_temperature"), hz = g("sensor", "compressor_frequency"), df = g("binary_sensor", "defrost"), er = g("sensor", "error_code");
    if (ot && !isNaN(ot.state)) chips.push(`<span class="chip"><ha-icon icon="mdi:thermometer"></ha-icon>Outside ${Number(ot.state).toFixed(1)}°</span>`);
    if (hz && !isNaN(hz.state)) chips.push(`<span class="chip"><ha-icon icon="mdi:sine-wave"></ha-icon>${Math.round(hz.state)} Hz</span>`);
    if (df && df.state === "on") chips.push(`<span class="chip hot"><ha-icon icon="mdi:snowflake-melt"></ha-icon>Defrosting</span>`);
    if (er && !isNaN(er.state) && Number(er.state) !== 0) chips.push(`<span class="chip warn"><ha-icon icon="mdi:alert"></ha-icon>Error ${Number(er.state)}</span>`);
    const html = chips.join(""); if (this._f !== html) { this._f = html; $("#foot").innerHTML = html; }
  }
}
if (!customElements.get("mhi-ac-card")) customElements.define("mhi-ac-card", MhiAcCard);
window.customCards = window.customCards || []; window.customCards.push({ type: "mhi-ac-card", name: "MHI air conditioner", description: "Mitsubishi Heavy Industries AC (ESPHome)" });
