/* price-bars: tiny bar graph of hourly electricity prices, past and future, coloured by price, with a marker at the current time.
   config: { type: custom:price-bars, entity: sensor with attributes prices_today / prices_tomorrow = [{time, price}],
             before?: hours shown before now, after?: hours shown after now (omit both = today 00-24 h),
             style?: css for the card element (e.g. position:absolute to lay it over a tile),
             labels?: true = hour labels under the bars, the lowest / highest price on the left and a tooltip (hover / touch) per hour,
             power_hours?: N = no prices: the hourly average of the power sensor in entity over the last N hours, the last bar is the power now,
             title?: text = draw as a normal card (ha-card) with this title and the current price, height?: px of the bar area (default 96 with title),
             tomorrow?: { domain, service, data } = with history_days: an action that returns market prices ({ prices: [{ timestamp, price }] }, e.g. energyzero.get_gas_prices);
             tomorrow's bar = tomorrow's market price + today's extra (the price now minus the market price now), shown only when tomorrow's price is known,
             usage?: [statistic ids] = the use per bar (hour, or day with history_days) from the long-term statistics, summed: a soft area on its own scale over the bars
             (past only; the running hour from the 5-minute statistics), its amount in the tooltip; usage_color?: its colour }
   Colours: cheapest third green, middle amber, most expensive third red (of the hours shown). Past hours are dimmed.
   Draws its own DOM (no HA internals). Auto-loaded by custom_components/price_bars (no dashboard resource). */
// Numbers, hours and the currency follow the HA profile (number format, 12/24 h, language) and the HA currency.
const pbValue = v => v == null || String(v).trim() === "" ? NaN : Number(v);
const pbLoc = h => { const nf = h && h.locale && h.locale.number_format; return nf === "comma_decimal" ? "en-US" : nf === "decimal_comma" ? "de-DE" : nf === "space_comma" ? "fr-FR" : (h && h.locale && h.locale.language) || (h && h.language) || navigator.language; };
const pbNum = (h, x, d) => { try { return x.toLocaleString(pbLoc(h), { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false }); } catch (e) { return x.toFixed(d); } };
const pbHour = (h, t) => { const tf = h && h.locale && h.locale.time_format; try { return new Date(t).toLocaleTimeString((h && h.locale && h.locale.language) || navigator.language, { hour: "2-digit", minute: "2-digit", ...(tf === "12" ? { hour12: true } : tf === "24" ? { hour12: false, hourCycle: "h23" } : {}) }); } catch (e) { return String(new Date(t).getHours()).padStart(2, "0") + ":00"; } };
const pbSym = (h, u) => String(u).replace(/\b[A-Z]{3}\b/g, (k) => { try { return new Intl.NumberFormat(pbLoc(h), { style: "currency", currency: k }).formatToParts(0).find(p => p.type === "currency").value; } catch (x) { return k; } });   // EUR/kWh -> €/kWh: the sign, not the code
const pbUnit = (h, e) => { const u = ((h && h.states[e]) || { attributes: {} }).attributes.unit_of_measurement; if (u) return pbSym(h, u); const c = h && h.config && h.config.currency; try { return c ? new Intl.NumberFormat(pbLoc(h), { style: "currency", currency: c }).formatToParts(0).find(p => p.type === "currency").value + "/kWh" : "/kWh"; } catch (x) { return c + "/kWh"; } };
// Tomorrow's price from a list of market prices: tomorrow's market price (the one at or before 12:00, from 06:00: a gas day starts at 06:00) plus
// today's extra (the all-in price now minus the market price now: taxes and costs). null when tomorrow's price is not known yet.
function pbTomorrow(prices, allIn, now) {
  const P = (prices || []).map(p => [new Date(String(p.timestamp || p.time || p.start).replace(" ", "T")).getTime(), pbValue(p.price)]).filter(p => Number.isFinite(p[0])).sort((a, b) => a[0] - b[0]);
  const day = new Date(now);
  day.setHours(0, 0, 0, 0); day.setDate(day.getDate() + 1);
  const from = new Date(day).setHours(6), noon = new Date(day).setHours(12);
  const end = new Date(day).setDate(day.getDate() + 1);
  const at = t => { let r = null; for (const p of P) if (p[0] <= t) r = p; return r; };
  const mNow = at(now), tm = P.filter(p => p[0] >= from && p[0] < end), mTm = tm.filter(p => p[0] <= noon).pop() || tm[0];
  if (!mNow || !mTm || !Number.isFinite(mNow[1]) || !Number.isFinite(mTm[1]) || isNaN(allIn)) return null;
  return mTm[1] + (allIn - mNow[1]);
}
function pbDay(h, t) { return new Date(t).toLocaleDateString((h.locale && h.locale.language) || undefined, { day: "numeric", month: "short" }); }
function pbSlots(points) {
  const starts = [...new Map(points).entries()].sort((a, b) => a[0] - b[0]);
  const gaps = starts.slice(1).map((p, i) => p[0] - starts[i][0]);
  const cadence = Math.min(3600000, ...gaps);
  return starts.map(([start, price], i) => [start, price, Math.min(start + cadence, starts[i + 1]?.[0] ?? Infinity)]);
}
const pbScale = prices => {
  const low = Math.min(...prices), high = Math.max(...prices);
  const pad = (high - low || Math.abs(low) || 1) * 0.2;
  return [low - pad, high];
};
class PriceBars extends HTMLElement {
  setConfig(c) {
    if (!c || !c.entity) throw new Error("price-bars: entity is required");
    this._c = { ...c }; this._key = "";
    this._hist = this._U = this._tm = null;
    this._histAt = this._tmAt = 0;
    this._uk = null; this._ub = false; this._d = []; this._lb = null;
    clearTimeout(this._tt);
    this._ro?.disconnect(); this._roEl = null;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.style.cssText = "display:block;" + (c.style || "");
    this.shadowRoot.innerHTML = `<style>
      .w{position:relative;display:flex;align-items:flex-end;gap:1px;height:100%;min-height:24px;box-sizing:border-box;padding:6px 6px 0 0}
      .b{flex:1;min-width:0;border-radius:2px 2px 0 0;opacity:var(--yadash-soft-alpha,1)}
      .b.past{opacity:.28}
      .now{position:absolute;top:2px;bottom:0;width:0;border-left:1.5px solid color-mix(in srgb,var(--primary-text-color,#fff) 45%,transparent)}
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
      .use{position:absolute;left:0;top:6px;width:100%;height:calc(100% - 6px);pointer-events:none;overflow:visible}
      .y2{position:relative;flex:none;align-self:flex-start;font-size:10px;color:var(--secondary-text-color);white-space:nowrap}
      .y2:empty{display:none}
      .y2 span{position:absolute;left:0;line-height:10px;transform:translateY(-50%)}
      .y2 .uu{transform:none;top:-9px;font-weight:600}   /* between the title row and the top label */
      .y2 i{display:block;height:0;overflow:hidden;visibility:hidden;font-style:normal;font-weight:600}   /* the widest label in the flow: the scale is as wide as it, the bars get the rest */
      .b.tm{opacity:1;outline:1.5px solid color-mix(in srgb,var(--primary-text-color,#fff) 60%,transparent);outline-offset:1px}   /* tomorrow: outlined, never dimmed */
      .lab span.tm{left:auto !important;right:0;transform:none;color:var(--primary-text-color);font-weight:600}
      .gas{position:absolute;left:0;right:0;top:42%;border-top:2px dashed #fb923c;pointer-events:none}
      .gas span{position:absolute;right:0;bottom:3px;font-size:11px;font-weight:600;color:#fb923c;white-space:nowrap;text-shadow:0 0 3px var(--card-background-color,#000)}
    </style>` + (c.title
      ? `<ha-card><div class="hd"><span>${c.title}</span><b class="p"></b></div><div class="g lbl"><div class="y"></div><div class="c"><div class="w" style="height:${c.height || 96}px"></div><div class="lab"></div></div><div class="y2" style="height:${c.height || 96}px"></div></div></ha-card>`
      : c.labels ? `<div class="g lbl"><div class="y"></div><div class="c"><div class="w" style="height:${c.height || 96}px"></div><div class="lab"></div></div><div class="y2" style="height:${c.height || 96}px"></div></div>`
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
        const u = this._U && this._U.get(d[i][0]), us = u != null ? ` · used ${pbNum(this._hass, u, u < 10 ? 2 : 1)} ${this._uu || ""}` : "";   // the use of that hour / day (past only)
        if (this._c.history_days) { tip.innerHTML = `${d[i][2] ? "tomorrow" : pbDay(this._hass, d[i][0])} · <b>${f(d[i][1])} ${pbUnit(this._hass, this._c.entity)}</b>${us}`; } else {
        const day = new Date(d[i][0]).toDateString() === new Date().toDateString() ? "" : "tomorrow ";
        tip.innerHTML = `${day}${hh(d[i][0])}–${hh(d[i][2] ?? d[i][0] + 3600000)} · <b>${f(d[i][1])} ${pbUnit(this._hass, this._c.entity)}</b>${us}`; }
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
  disconnectedCallback() {
    clearInterval(this._t); clearTimeout(this._tt);
    this._ro?.disconnect(); this._roEl = null;
  }
  _clearBars() {
    this._d = []; this._lb = null;
    this.shadowRoot.querySelectorAll(".w,.p,.y,.y2,.lab,.tip").forEach(el => { el.textContent = ""; });
    const tip = this.shadowRoot.querySelector(".tip");
    if (tip) tip.style.display = "none";
  }
  _draw(force) {
    const h = this._hass, c = this._c, w = this.shadowRoot && this.shadowRoot.querySelector(".w");
    if (!h || !c || !w) return;
    const st = h.states[c.entity]; if (!st) { this._key = ""; this._clearBars(); return; }
    if (c.history_days) return this._drawDays(h, c, st, w, force);
    if (c.power_hours) return this._drawPower(h, c, st, w, force);
    const now = Date.now(), H = 3600000;
    const gas = c.gas_entity && h.states[c.gas_entity], gp = gas ? parseFloat(gas.state) : NaN;   // today's gas price: one value a day, a line of its own (not on the electricity scale)
    const key = st.last_updated + "|" + Math.floor(now / 60000) + "|" + gp;
    if (!force && key === this._key) return; this._key = key;
    let d = pbSlots([...(st.attributes.prices_today || []), ...(st.attributes.prices_tomorrow || [])]
      .filter(p => p.price != null && p.price !== "").map(p => [new Date(p.time).getTime(), pbValue(p.price)])
      .filter(([start, price]) => Number.isFinite(start) && Number.isFinite(price)));
    if (c.before != null || c.after != null) {
      const a = now - (c.before || 0) * H, b = now + (c.after == null ? 12 : c.after) * H;
      d = d.filter(p => p[2] > a && p[0] <= b);
    } else {
      const start = new Date(now), end = new Date(now);
      start.setHours(0, 0, 0, 0); end.setHours(24, 0, 0, 0);
      d = d.filter(p => p[0] >= +start && p[0] < +end);
    }
    this._d = d;
    if (!d.length) { this._clearBars(); return; }
    const v = d.map(p => p[1]).sort((x, y) => x - y), lo = v[Math.floor(v.length * 0.33)], hi = v[Math.floor(v.length * 0.66)];
    const [min, max] = pbScale(v);
    let html = "", nowPos = null;
    d.forEach((p, i) => {
      const col = p[1] <= lo ? "#4ade80" : p[1] >= hi ? "#f87171" : "#fbbf24";
      const past = p[2] <= now;
      if (now >= p[0] && now < p[2]) nowPos = (i + (now - p[0]) / (p[2] - p[0])) / d.length;
      html += `<div class="b${past ? " past" : ""}" style="height:${Math.max(8, Math.round((p[1] - min) / (max - min || 1) * 100))}%;background:${col}"></div>`;
    });
    const full = !!(c.title || c.labels);   // labelled layout has no right padding
    if (nowPos != null) html += `<div class="now" style="left:calc(${full ? "100%" : "(100% - 6px)"} * ${nowPos.toFixed(4)})"></div>`;
    if (full) html += this._useSvg(h, c, d, "hour");
    if (full && !isNaN(gp)) html += `<div class="gas"><span>Gas ${pbNum(h, gp, 2)} ${gas.attributes.unit_of_measurement || ""}</span></div>`;
    w.innerHTML = html;
    if (full) {
      const R = this.shadowRoot, f = x => pbNum(h, x, 2);
      const step = d.length > 30 ? 6 : d.length > 20 ? 4 : d.length > 12 ? 3 : 2;
      this._lb = { n: d.length, base: step, items: d.map((p, i) => ({ i, hr: new Date(p[0]).getHours(), cur: now >= p[0] && now < p[2], t: pbHour(h, p[0]) })) };
      this._fitLabels();
      R.querySelector(".y").innerHTML = `<span>${f(v[v.length - 1])}</span><span>${f(v[0])}</span>`;
      const pe = R.querySelector(".p"), cp = d.find(p => now >= p[0] && now < p[2]);
      if (pe) pe.textContent = cp ? f(cp[1]) + " " + pbUnit(h, c.entity) : "";
    }
  }
  _use(h, c, start, period) {   // the use per hour / day of the statistics in c.usage (summed), as a Map start -> amount; fetched again every 10 minutes
    const ids = [].concat(c.usage || []).filter(Boolean); if (!ids.length) return null;
    const now = Date.now(), H = 3600000, cur = Math.floor(now / H) * H, k = period + "|" + start + "|" + Math.floor(now / 600000);
    if (this._uk !== k && !this._ub) {
      this._ub = true;
      const q = (p, s) => h.callWS({ type: "recorder/statistics_during_period", start_time: new Date(s).toISOString(), statistic_ids: ids, period: p, types: ["change"] });
      Promise.all([q(period, start), period === "hour" ? q("5minute", cur) : Promise.resolve({})]).then(([a, b]) => {
        if (this._c !== c) return;
        const m = new Map(), add = (t, v) => { if (!isNaN(v) && t <= now) m.set(t, (m.get(t) || 0) + v); };
        for (const id of ids) for (const p of a[id] || []) add(new Date(p.start).getTime(), pbValue(p.change));
        let s = 0, any = false; for (const id of ids) for (const p of b[id] || []) { const v = pbValue(p.change); if (!isNaN(v)) { s += v; any = true; } }
        if (any) m.set(cur, s);   // the running hour: its 5-minute steps so far
        this._U = m; this._uk = k; this._ub = false; this._draw(true);
      }, () => { if (this._c === c) { this._uk = k; this._ub = false; } });   // no statistics: no usage (tried again in 10 minutes)
    }
    return this._U || null;
  }
  _useSvg(h, c, d, period) {   // the use as a soft area with a line, on its own scale (its top value in the corner), over the bars of the hours / days that have one
    const ax = this.shadowRoot && this.shadowRoot.querySelector(".y2"); if (ax) ax.innerHTML = "";   // the use scale on the right: empty (hidden) without a use line
    const U = this._use(h, c, d.length ? d[0][0] : 0, period); if (!U || !d.length) return "";
    const n = d.length, pts = d.map((p, i) => [i, U.get(p[0])]).filter((p) => p[1] != null && p[1] >= 0); if (!pts.length) return "";
    const col = c.usage_color || (period === "day" ? "#fdba74" : "#7dd3fc");
    const ids = [].concat(c.usage || []); this._uu = ((h.states[ids[0]] || {}).attributes || {}).unit_of_measurement || (period === "day" ? "m³" : "kWh");
    const raw = Math.max(...pts.map((p) => p[1])) || 1, e10 = Math.pow(10, Math.floor(Math.log10(raw / 2))), step = [1, 2, 5, 10].map((k) => k * e10).find((k) => k * 2 >= raw);   // round steps, two above zero at most
    const mx = Math.ceil(raw / step - 1e-9) * step, dec = [0, 1, 2, 3].find((k) => Math.abs(step * 10 ** k - Math.round(step * 10 ** k)) < 1e-6) ?? 3;
    const tk = Array.from({ length: Math.round(mx / step) + 1 }, (_, k) => [k * step, k ? pbNum(h, k * step, dec) : "0"]);   // 0 without decimals
    if (ax) ax.innerHTML = [this._uu, ...tk.map((t) => t[1])].map((t) => `<i>${t}</i>`).join("") + `<span class="uu" style="color:${col}">${this._uu}</span>`
      + tk.map(([v, t]) => `<span style="top:calc(6px + (100% - 6px) * ${(1 - v / mx).toFixed(4)})">${t}</span>`).join("");
    const X = (i) => ((i + 0.5) / n * 100).toFixed(2), Y = (v) => (100 - v / mx * 100).toFixed(2);
    const segs = []; for (const p of pts) { const s = segs[segs.length - 1]; if (s && s[s.length - 1][0] === p[0] - 1) s.push(p); else segs.push([p]); }   // hours in a row: one shape
    let area = "", line = "";
    for (const s of segs) {
      const a = (s[0][0] / n * 100).toFixed(2), b = ((s[s.length - 1][0] + 1) / n * 100).toFixed(2), mid = s.map((p) => X(p[0]) + "," + Y(p[1])).join(" L");
      line += `M${a},${Y(s[0][1])} L${mid} L${b},${Y(s[s.length - 1][1])} `; area += `M${a},100 L${a},${Y(s[0][1])} L${mid} L${b},${Y(s[s.length - 1][1])} L${b},100 Z `;
    }
    return `<svg class="use" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${area}" fill="${col}" fill-opacity=".2"/><path d="${line}" fill="none" stroke="${col}" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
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
        .then((r) => { if (this._c !== c) return; this._hist = (r[c.entity] || []).map((p) => [new Date(p.start).getTime(), pbValue(p.mean)]).filter((p) => !isNaN(p[1])); this._draw(true); }, () => { if (this._c === c) this._histAt = now - 3540000; });   // retry in a minute
    }
    const T = c.tomorrow;
    if (T && T.domain && T.service && (!this._tmAt || now - this._tmAt > 3600000)) {   // tomorrow's market price: asked again every hour
      this._tmAt = now; const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`, t2 = new Date(); t2.setDate(t2.getDate() + 1);
      h.callWS({ type: "call_service", domain: T.domain, service: T.service, service_data: { ...(T.data || {}), start: ymd(new Date()), end: ymd(t2) }, return_response: true })   // today and tomorrow (local dates); fails while tomorrow is unknown
        .then((r) => { if (this._c !== c) return; this._tm = ((r && r.response) || {}).prices || []; this._draw(true); }, () => { if (this._c === c) this._tm = null; });   // no answer: no tomorrow bar
    }
    const tv = T ? pbTomorrow(this._tm, parseFloat(st.state), now) : null, t1 = new Date(); t1.setHours(24, 0, 0, 0);
    const key = st.last_updated + "|" + this._hist.length + "|" + tv;
    if (!force && key === this._key) return; this._key = key;
    const tmw = tv != null && !this._hist.some((p) => p[0] >= t1.getTime());
    const d = this._d = tmw ? [...this._hist, [t1.getTime(), tv, 1]] : this._hist, R = this.shadowRoot, f = (x) => pbNum(h, x, 2);
    const pe = R.querySelector(".p"), cur = parseFloat(st.state);
    if (pe) pe.textContent = isNaN(cur) ? "" : f(cur) + " " + pbUnit(h, c.entity);
    if (!d.length) { this._clearBars(); if (pe && !isNaN(cur)) pe.textContent = f(cur) + " " + pbUnit(h, c.entity); return; }
    const v = d.map((p) => p[1]).sort((x, y) => x - y), lo = v[Math.floor(v.length * 0.33)], hi = v[Math.floor(v.length * 0.66)];
    const [min, max] = pbScale(v);
    w.innerHTML = d.map((p) => `<div class="b${p[2] ? " tm" : ""}" style="height:${Math.max(8, Math.round((p[1] - min) / (max - min || 1) * 100))}%;background:${p[1] < lo ? "#93c5fd" : p[1] > hi ? "#2563eb" : "#60a5fa"}"></div>`).join("") + (c.title || c.labels ? this._useSvg(h, c, d, "day") : "");
    const lab = R.querySelector(".lab");
    const last = tmw ? d.length - 2 : d.length - 1;   // today; with tomorrow: today's date makes room for "tomorrow"
    const tu = this._U?.get(new Date(now).setHours(0, 0, 0, 0));   // today's use so far, after the price in the use colour: "1,71 €/m³ (3,2 m³)"
    if (pe && tu != null && !isNaN(cur)) pe.insertAdjacentHTML("beforeend", ` <span style="color:${c.usage_color || "#fdba74"}">(${pbNum(h, tu, tu < 10 ? 1 : 0)} ${this._uu || ""})</span>`);
    if (lab) lab.innerHTML = d.map((p, i) => p[2] ? `<span class="tm">tomorrow</span>` : i <= last && (last - i) % 7 === 0 && !(tmw && i === last) ? `<span style="left:${((i + 0.5) / d.length * 100).toFixed(2)}%">${pbDay(h, p[0])}</span>` : "").join("");
    const y = R.querySelector(".y"); if (y) y.innerHTML = `<span>${f(v[v.length - 1])}</span><span>${f(v[0])}</span>`;
  }
  _drawPower(h, c, st, w, force) {   // power_hours: N: the hourly average of a power sensor over the last N hours (no price sensor), in amber; the last bar is the power now
    const now = Date.now(), H = 3600000;
    if (!this._hist || now - this._histAt > 600000) {
      this._histAt = now; this._hist = this._hist || [];
      const start = new Date(Math.floor(now / H) * H - (c.power_hours - 1) * H), mean = (r) => (r || []).map((p) => [new Date(p.start).getTime(), pbValue(p.mean)]).filter((p) => !isNaN(p[1]));
      const retry = () => { if (this._c === c) this._histAt = now - 540000; };   // retry in a minute
      h.callWS({ type: "recorder/statistics_during_period", start_time: start.toISOString(), statistic_ids: [c.entity], period: "hour", types: ["mean"] }).then((r) => {
        if (this._c !== c) return;
        const d = mean(r[c.entity]);
        if (d.length) { this._hist = d; this._draw(true); return; }
        // no long-term statistics (no state_class): the averages from the history
        return h.callWS({ type: "history/history_during_period", start_time: start.toISOString(), entity_ids: [c.entity], minimal_response: true, no_attributes: true }).then((r2) => {
          if (this._c !== c) return;
          const pts = (r2?.[c.entity] || []).map(p => [(p.lu ?? p.lc) * 1000, parseFloat(p.s)]).filter(p => Number.isFinite(p[0]));
          let j = 0, last = NaN;
          const out = [];
          for (let k = start.getTime(); k < Math.floor(now / H) * H; k += H) {
            // Integrate the time spent at each value. Unavailable breaks the previous reading.
            let pos = k, total = 0, duration = 0;
            const advance = end => {
              if (Number.isFinite(last)) { total += last * (end - pos); duration += end - pos; }
              pos = end;
            };
            while (j < pts.length && pts[j][0] < k + H) {
              advance(Math.max(k, pts[j][0]));
              last = pts[j++][1];
            }
            advance(k + H);
            if (duration) out.push([k, total / duration]);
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
    if (!v.length) { this._clearBars(); return; }
    const lo = v[Math.floor(v.length * 0.33)], hi = v[Math.floor(v.length * 0.66)], min = Math.min(0, v[0]), max = Math.max(v[v.length - 1], 0);
    w.innerHTML = d.map((p, i) => isNaN(p[1]) ? `<div class="b" style="height:3px;background:var(--secondary-text-color,#888);opacity:.25"></div>`
      : `<div class="b" style="height:${Math.max(8, Math.round((p[1] - min) / (max - min || 1) * 85))}%;background:${v.length < 3 || (p[1] > lo && p[1] < hi) ? "#fbbf24" : p[1] <= lo ? "#fde68a" : "#f59e0b"}${i < d.length - 1 ? ";opacity:.6" : ""}"></div>`).join("");
  }
  getCardSize() { return 1; }
  getGridOptions() { return { columns: 6, rows: 1 }; }
}
if (!customElements.get("price-bars")) customElements.define("price-bars", PriceBars);
