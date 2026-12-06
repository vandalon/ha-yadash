/* price-bars: tiny bar graph of hourly electricity prices, past and future, coloured by price, with a marker at the current time.
   config: { type: custom:price-bars, entity: sensor with attributes prices_today / prices_tomorrow = [{time, price}],
             before?: hours shown before now, after?: hours shown after now (omit both = today 00-24 h),
             style?: css for the card element (e.g. position:absolute to lay it over a tile),
             labels?: true = hour labels under the bars, the lowest / highest price on the left and a tooltip (hover / touch) per hour,
             power_hours?: N = no prices: the hourly average of the power sensor in entity over the last N hours, the last bar is the power now,
             title?: text = draw as a normal card (ha-card) with this title and the current price, height?: px of the bar area (default 96 with title) }
   Colours: cheapest third green, middle amber, most expensive third red (of the hours shown). Past hours are dimmed.
   Draws its own DOM (no HA internals). Auto-loaded by custom_components/price_bars (no dashboard resource). */
// Numbers, hours and the currency follow the HA profile (number format, 12/24 h, language) and the HA currency.
const pbLoc = h => { const nf = h && h.locale && h.locale.number_format; return nf === "comma_decimal" ? "en-US" : nf === "decimal_comma" ? "de-DE" : nf === "space_comma" ? "fr-FR" : (h && h.locale && h.locale.language) || (h && h.language) || navigator.language; };
const pbNum = (h, x, d) => { try { return x.toLocaleString(pbLoc(h), { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false }); } catch (e) { return x.toFixed(d); } };
const pbHour = (h, t) => { const tf = h && h.locale && h.locale.time_format; try { return new Date(t).toLocaleTimeString((h && h.locale && h.locale.language) || navigator.language, { hour: "2-digit", minute: "2-digit", ...(tf === "12" ? { hour12: true } : tf === "24" ? { hour12: false, hourCycle: "h23" } : {}) }); } catch (e) { return String(new Date(t).getHours()).padStart(2, "0") + ":00"; } };
const pbUnit = (h, e) => { const u = ((h && h.states[e]) || { attributes: {} }).attributes.unit_of_measurement; if (u) return u; const c = h && h.config && h.config.currency; try { return c ? new Intl.NumberFormat(pbLoc(h), { style: "currency", currency: c }).formatToParts(0).find(p => p.type === "currency").value + "/kWh" : "/kWh"; } catch (x) { return c + "/kWh"; } };
function pbDay(h, t) { return new Date(t).toLocaleDateString((h.locale && h.locale.language) || undefined, { day: "numeric", month: "short" }); }
class PriceBars extends HTMLElement {
  setConfig(c) {
    if (!c || !c.entity) throw new Error("price-bars: entity is required");
    this._c = c; this._key = "";
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.style.cssText = "display:block;" + (c.style || "");
    this.shadowRoot.innerHTML = `<style>
      .w{position:relative;display:flex;align-items:flex-end;gap:1px;height:100%;min-height:24px;box-sizing:border-box;padding:6px 6px 0 0}
      .b{flex:1;min-width:0;border-radius:2px 2px 0 0}
      .b.past{opacity:.28}
      .now{position:absolute;top:2px;bottom:0;width:0;border-left:1.5px solid var(--primary-text-color,#fff)}
      .now::before{content:'';position:absolute;top:-2px;left:-4px;width:6.5px;height:6.5px;border-radius:50%;background:var(--primary-text-color,#fff)}
      ha-card{padding:12px 12px 10px}
      .hd{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px;font-size:14px;color:var(--secondary-text-color)}
      .hd b{font-size:16px;font-weight:500;color:var(--primary-text-color)}
      .g{display:flex;gap:6px}
      .y{display:flex;flex-direction:column;justify-content:space-between;font-size:10px;color:var(--secondary-text-color);text-align:right;padding-top:2px}
      .c{flex:1;min-width:0}
      .lab{position:relative;height:14px;margin-top:3px;font-size:10px;color:var(--secondary-text-color)}
      .lab span{position:absolute;transform:translateX(-50%);white-space:nowrap}
      .lab span.cur{color:var(--primary-text-color);font-weight:600}
      .lbl .y{padding-bottom:17px}
      .lbl .w{padding:6px 0 0 0;gap:2px}
      .c{position:relative}
      .lbl .w{touch-action:pan-y;cursor:crosshair;position:relative}
      .b.sel{outline:1.5px solid #fff;outline-offset:-1px;opacity:1}
      .tip{position:absolute;top:-6px;transform:translate(-50%,-100%);padding:4px 8px;border-radius:8px;background:rgba(20,20,22,.95);border:1px solid rgba(255,255,255,.15);
        color:#fff;font-size:12px;white-space:nowrap;pointer-events:none;display:none;z-index:5}
      .tip b{font-weight:600}
      .gas{position:absolute;left:0;right:0;top:42%;border-top:2px dashed #fb923c;pointer-events:none}
      .gas span{position:absolute;right:0;bottom:3px;font-size:11px;font-weight:600;color:#fb923c;white-space:nowrap;text-shadow:0 0 3px var(--card-background-color,#000)}
    </style>` + (c.title
      ? `<ha-card><div class="hd"><span>${c.title}</span><b class="p"></b></div><div class="g lbl"><div class="y"></div><div class="c"><div class="w" style="height:${c.height || 96}px"></div><div class="lab"></div></div></div></ha-card>`
      : c.labels ? `<div class="g lbl"><div class="y"></div><div class="c"><div class="w" style="height:${c.height || 96}px"></div><div class="lab"></div></div></div>`
      : `<div class="w"></div>`);
    const w = this.shadowRoot.querySelector(".lbl .w");
    if (w) {   // tooltip: hover (mouse) or touch / drag over the bars
      const tip = document.createElement("div"); tip.className = "tip"; w.parentNode.appendChild(tip);
      const f = x => pbNum(this._hass, x, 3), hh = t => pbHour(this._hass, t);
      const hide = () => { tip.style.display = "none"; w.querySelectorAll(".sel").forEach(b => b.classList.remove("sel")); };
      const show = e => {
        const d = this._d || []; if (!d.length) return;
        const r = w.getBoundingClientRect(), i = Math.max(0, Math.min(d.length - 1, Math.floor((e.clientX - r.left) / r.width * d.length)));
        const bars = w.querySelectorAll(".b"); bars.forEach((b, k) => b.classList.toggle("sel", k === i));
        if (this._c.history_days) { tip.innerHTML = `${pbDay(this._hass, d[i][0])} · <b>${f(d[i][1])} ${pbUnit(this._hass, this._c.entity)}</b>`; } else {
        const day = new Date(d[i][0]).toDateString() === new Date().toDateString() ? "" : "tomorrow ";
        tip.innerHTML = `${day}${hh(d[i][0])}–${hh(d[i][0] + 3600000)} · <b>${f(d[i][1])} ${pbUnit(this._hass, this._c.entity)}</b>`; }
        tip.style.display = "block";
        const x = (i + 0.5) / d.length * r.width, half = tip.offsetWidth / 2;
        tip.style.left = Math.max(half, Math.min(r.width - half, x)) + "px";
        clearTimeout(this._tt); if (e.pointerType !== "mouse") this._tt = setTimeout(hide, 3000);
      };
      w.addEventListener("pointerdown", show); w.addEventListener("pointermove", show);
      w.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") hide(); });
    }
    this._draw();
  }
  set hass(h) { this._hass = h; this._draw(); }
  connectedCallback() { this._t = setInterval(() => this._draw(true), 60000); }
  disconnectedCallback() { clearInterval(this._t); }
  _draw(force) {
    const h = this._hass, c = this._c, w = this.shadowRoot && this.shadowRoot.querySelector(".w");
    if (!h || !c || !w) return;
    const st = h.states[c.entity]; if (!st) return;
    if (c.history_days) return this._drawDays(h, c, st, w, force);
    if (c.power_hours) return this._drawPower(h, c, st, w, force);
    const now = Date.now(), H = 3600000;
    const gas = c.gas_entity && h.states[c.gas_entity], gp = gas ? parseFloat(gas.state) : NaN;   // today's gas price: one value a day, a line of its own (not on the electricity scale)
    const key = st.last_updated + "|" + Math.floor(now / 60000) + "|" + gp;
    if (!force && key === this._key) return; this._key = key;
    let d = [...(st.attributes.prices_today || []), ...(st.attributes.prices_tomorrow || [])].map(p => [new Date(p.time).getTime(), +p.price]).filter(p => !isNaN(p[0]) && !isNaN(p[1]));
    if (c.before != null || c.after != null) {
      const a = Math.floor(now / H) * H - (c.before || 0) * H, b = Math.floor(now / H) * H + (c.after == null ? 12 : c.after) * H;
      d = d.filter(p => p[0] >= a && p[0] <= b);
    } else { const s = new Date(); s.setHours(0, 0, 0, 0); d = d.filter(p => p[0] >= s.getTime() && p[0] < s.getTime() + 24 * H); }
    this._d = d;
    if (!d.length) { w.innerHTML = ""; return; }
    const v = d.map(p => p[1]).sort((x, y) => x - y), lo = v[Math.floor(v.length * 0.33)], hi = v[Math.floor(v.length * 0.66)];
    const min = v[0] * 0.8, max = v[v.length - 1];
    let html = "", nowPos = null;
    d.forEach((p, i) => {
      const col = p[1] <= lo ? "#4ade80" : p[1] >= hi ? "#f87171" : "#fbbf24";
      const past = p[0] + H <= now;
      if (now >= p[0] && now < p[0] + H) nowPos = (i + (now - p[0]) / H) / d.length;
      html += `<div class="b${past ? " past" : ""}" style="height:${Math.max(8, Math.round((p[1] - min) / (max - min || 1) * 100))}%;background:${col}"></div>`;
    });
    const full = !!(c.title || c.labels);   // labelled layout has no right padding
    if (nowPos != null) html += `<div class="now" style="left:calc(${full ? "100%" : "(100% - 6px)"} * ${nowPos.toFixed(4)})"></div>`;
    if (full && !isNaN(gp)) html += `<div class="gas"><span>Gas ${pbNum(h, gp, 2)} ${gas.attributes.unit_of_measurement || ""}</span></div>`;
    w.innerHTML = html;
    if (full) {
      const R = this.shadowRoot, f = x => pbNum(h, x, 2);
      const step = d.length > 30 ? 6 : d.length > 20 ? 4 : d.length > 12 ? 3 : 2;
      this._lb = { n: d.length, base: step, items: d.map((p, i) => ({ i, hr: new Date(p[0]).getHours(), cur: now >= p[0] && now < p[0] + H, t: pbHour(h, p[0]) })) };
      this._fitLabels();
      R.querySelector(".y").innerHTML = `<span>${f(v[v.length - 1])}</span><span>${f(v[0])}</span>`;
      const pe = R.querySelector(".p"), cp = d.find(p => now >= p[0] && now < p[0] + H);
      if (pe) pe.textContent = cp ? f(cp[1]) + " " + pbUnit(h, c.entity) : "";
    }
  }
  _fitLabels() {   // hour labels under the bars: as many as fit the measured width (no two touch), none past the left or right edge (clear of the price axis)
    const lab = this.shadowRoot && this.shadowRoot.querySelector(".lab"), L = this._lb; if (!lab || !L) return;
    if (window.ResizeObserver && this._roEl !== lab) { (this._ro = this._ro || new ResizeObserver(() => { if (this._lb && this._roEl && this._roEl.clientWidth !== this._lw) this._fitLabels(); })).disconnect(); this._ro.observe(lab); this._roEl = lab; }   // a pop-up that opens later: fit again once it has a width
    const W = this._lw = lab.clientWidth, span = (x, it, s) => `<span class="${it.cur ? "cur" : ""}" style="left:${x}">${it.t}</span>`;
    if (!W) { lab.innerHTML = L.items.filter((it) => it.hr % L.base === 0).map((it) => span(((it.i + 0.5) / L.n * 100).toFixed(2) + "%", it)).join(""); return; }   // not shown yet: the old rule
    const long = L.items.reduce((a, it) => (it.t.length > a.length ? it.t : a), "");
    lab.innerHTML = `<span class="cur" style="visibility:hidden">${long}</span>`; const mw = lab.firstChild.getBoundingClientRect().width;   // the widest label (bold, as the current hour)
    const slot = W / L.n, step = [1, 2, 3, 4, 6, 8, 12, 24].find((s) => s >= L.base && s * slot >= mw + 8) || 24;
    lab.innerHTML = L.items.filter((it) => { const x = (it.i + 0.5) * slot; return it.hr % step === 0 && x - mw / 2 >= 0 && x + mw / 2 <= W; }).map((it) => span(((it.i + 0.5) / L.n * 100).toFixed(2) + "%", it)).join("");
  }
  _drawDays(h, c, st, w, force) {   // one bar a day from the long-term statistics (a price that changes once a day, e.g. gas), in blue
    const now = Date.now();
    if (!this._hist || now - this._histAt > 3600000) {
      this._histAt = now; this._hist = this._hist || [];
      const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - c.history_days + 1);
      h.callWS({ type: "recorder/statistics_during_period", start_time: start.toISOString(), statistic_ids: [c.entity], period: "day", types: ["mean"] })
        .then((r) => { this._hist = (r[c.entity] || []).map((p) => [new Date(p.start).getTime(), +p.mean]).filter((p) => !isNaN(p[1])); this._draw(true); }, () => { this._histAt = now - 3540000; });   // retry in a minute
    }
    const key = st.last_updated + "|" + this._hist.length;
    if (!force && key === this._key) return; this._key = key;
    const d = this._d = this._hist, R = this.shadowRoot, f = (x) => pbNum(h, x, 2);
    const pe = R.querySelector(".p"), cur = parseFloat(st.state);
    if (pe) pe.textContent = isNaN(cur) ? "" : f(cur) + " " + pbUnit(h, c.entity);
    if (!d.length) { w.innerHTML = ""; return; }
    const v = d.map((p) => p[1]).sort((x, y) => x - y), lo = v[Math.floor(v.length * 0.33)], hi = v[Math.floor(v.length * 0.66)], min = v[0] * 0.8, max = v[v.length - 1];
    w.innerHTML = d.map((p) => `<div class="b" style="height:${Math.max(8, Math.round((p[1] - min) / (max - min || 1) * 100))}%;background:${p[1] < lo ? "#93c5fd" : p[1] > hi ? "#2563eb" : "#60a5fa"}"></div>`).join("");
    const lab = R.querySelector(".lab");
    if (lab) lab.innerHTML = d.map((p, i) => ((d.length - 1 - i) % 7 === 0 ? `<span style="left:${((i + 0.5) / d.length * 100).toFixed(2)}%">${pbDay(h, p[0])}</span>` : "")).join("");
    const y = R.querySelector(".y"); if (y) y.innerHTML = `<span>${f(v[v.length - 1])}</span><span>${f(v[0])}</span>`;
  }
  _drawPower(h, c, st, w, force) {   // power_hours: N: the hourly average of a power sensor over the last N hours (no price sensor), in amber; the last bar is the power now
    const now = Date.now(), H = 3600000;
    if (!this._hist || now - this._histAt > 600000) {
      this._histAt = now; this._hist = this._hist || [];
      const start = new Date(Math.floor(now / H) * H - (c.power_hours - 1) * H), mean = (r) => (r || []).map((p) => [new Date(p.start).getTime(), +p.mean]).filter((p) => !isNaN(p[1]));
      const retry = () => { this._histAt = now - 540000; };   // retry in a minute
      h.callWS({ type: "recorder/statistics_during_period", start_time: start.toISOString(), statistic_ids: [c.entity], period: "hour", types: ["mean"] }).then((r) => {
        const d = mean(r[c.entity]);
        if (d.length) { this._hist = d; this._draw(true); return; }
        // no long-term statistics (no state_class): the averages from the history
        return h.callWS({ type: "history/history_during_period", start_time: start.toISOString(), entity_ids: [c.entity], minimal_response: true, no_attributes: true }).then((r2) => {
          const pts = ((r2 && r2[c.entity]) || []).map((p) => [(p.lu || p.lc || 0) * 1000, parseFloat(p.s)]).filter((p) => p[0] && !isNaN(p[1])), out = [];
          let j = 0, last = null;   // per hour: the average of its changes, else the value it kept from before (a steady sensor changes rarely)
          for (let k = start.getTime(); k < Math.floor(now / H) * H; k += H) {
            const v = []; while (j < pts.length && pts[j][0] < k + H) { if (pts[j][0] >= k) v.push(pts[j][1]); last = pts[j][1]; j++; }
            if (v.length) out.push([k, v.reduce((x, y) => x + y, 0) / v.length]); else if (last != null) out.push([k, last]);
          }
          this._hist = out; this._draw(true);
        });
      }).catch(retry);
    }
    const cur = parseFloat(st.state), key = st.last_updated + "|" + this._hist.length + "|" + Math.floor(now / 60000);
    if (!force && key === this._key) return; this._key = key;
    const h0 = Math.floor(now / H) * H, by = {};   // always one slot per hour (an hour without data stays a faint stub), so a few hours never stretch into one block
    this._hist.forEach((p) => { by[p[0]] = p[1]; }); if (!isNaN(cur)) by[h0] = cur;
    const d = []; for (let k = h0 - (c.power_hours - 1) * H; k <= h0; k += H) d.push([k, by[k] == null ? NaN : by[k]]);
    this._d = d;
    const v = d.map((p) => p[1]).filter((x) => !isNaN(x)).sort((x, y) => x - y);
    if (!v.length) { w.innerHTML = ""; return; }
    const lo = v[Math.floor(v.length * 0.33)], hi = v[Math.floor(v.length * 0.66)], min = Math.min(0, v[0]), max = Math.max(v[v.length - 1], 0);
    w.innerHTML = d.map((p, i) => isNaN(p[1]) ? `<div class="b" style="height:3px;background:var(--secondary-text-color,#888);opacity:.25"></div>`
      : `<div class="b" style="height:${Math.max(8, Math.round((p[1] - min) / (max - min || 1) * 85))}%;background:${v.length < 3 || (p[1] > lo && p[1] < hi) ? "#fbbf24" : p[1] <= lo ? "#fde68a" : "#f59e0b"}${i < d.length - 1 ? ";opacity:.6" : ""}"></div>`).join("");
  }
  getCardSize() { return 1; }
  getGridOptions() { return { columns: 6, rows: 1 }; }
}
if (!customElements.get("price-bars")) customElements.define("price-bars", PriceBars);
