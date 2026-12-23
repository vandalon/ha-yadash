/* YADASH graph: a small line or bar chart of sensor history, drawn as plain SVG (no chart library).
 * type: custom:yadash-graph-card
 *   series: [{entity, name?, color?, minus?, invert?}]   one or more sensors (a plain entity id works too); minus: a sensor taken off it (grid import minus export: below zero on export)
 *   chart: line | bar (default line)    bar: one bar per series per time step, side by side (stacked: true = on top of each other)
 *   hours: time span shown (default 24), step: minutes per point (default 15 for line, 60 for bar)
 *   title: text above the chart (optional), legend: true = names with the current value under the chart (default true)
 *   decimals: digits after the decimal point (default 1), unit: text (default: the unit of the first sensor)
 *   height: px of the chart area (default 150), source: auto | history | statistics (default auto)
 * Data: Home Assistant 5-minute statistics for spans up to 48 h, hourly statistics for longer spans; the history only for a sensor
 * without statistics or with source: history. One shared cache for all graphs (5 min), fetched in one call per span for the graphs that ask at
 * about the same moment. Power in W and kW is shown in one unit. A tap on a legend name opens the sensor.
 * Hover or touch on the chart shows the time and the values. Colours follow the theme (light, dark, glass). */
(() => {
  if (customElements.get("yadash-graph-card")) return;
  const TTL = 300000, PAL = ["#4d9fff", "#ff9f43", "#2ecc71", "#ff6b6b", "#a78bfa", "#ffd43b", "#22d3ee", "#f472b6"];
  const C = window.__yadashGraphCache || (window.__yadashGraphCache = { hist: new Map(), want: new Map() });   // "src|hours|entity" -> {at, p, res}
  const loc = (h) => { const nf = h && h.locale && h.locale.number_format; return nf === "comma_decimal" ? "en-US" : nf === "decimal_comma" ? "de-DE" : nf === "space_comma" ? "fr-FR" : (h && h.locale && h.locale.language) || navigator.language; };
  const num = (h, x, d) => { try { return x.toLocaleString(loc(h), { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false }); } catch (e) { return x.toFixed(d); } };
  const tfmt = (h, t, o) => { const tf = h && h.locale && h.locale.time_format; try { return new Date(t).toLocaleString((h && h.locale && h.locale.language) || navigator.language, { ...o, ...(tf === "12" ? { hour12: true } : tf === "24" ? { hourCycle: "h23" } : {}) }); } catch (e) { return new Date(t).toLocaleString(); } };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // --- data: raw points [[ms, value], ...] per sensor, shared by all graphs ---
  async function flush(h, key) {
    const [src, hours] = key.split("|"), ids = [...C.want.get(key)]; C.want.delete(key);
    const end = Date.now(), start = end - hours * 36e5, iso = (t) => new Date(t).toISOString(); let r = null;
    try {
      r = src !== "hist"
        ? await h.callWS({ type: "recorder/statistics_during_period", start_time: iso(start), end_time: iso(end), statistic_ids: ids, period: src === "stat5" ? "5minute" : "hour", types: ["mean", "state"] })
        : await h.callWS({ type: "history/history_during_period", start_time: iso(start), end_time: iso(end), entity_ids: ids, minimal_response: true, no_attributes: true });
    } catch (err) { r = null; }
    for (const e of ids) {
      const k = key + "|" + e, c = C.hist.get(k); if (!c) continue;
      if (!r) { C.hist.delete(k); c.res(null); continue; }   // asked again at the next update
      const rows = r[e] || [];
      const pts = src !== "hist"
        ? rows.map((x) => [typeof x.start === "number" ? x.start : Date.parse(x.start), x.mean != null ? x.mean : x.state]).filter((p) => p[1] != null)
        : rows.map((x) => [x.lu != null ? x.lu * 1000 : Date.parse(x.last_updated || x.last_changed), parseFloat(x.s != null ? x.s : x.state)]);
      c.res(pts.map((p) => [p[0], Number(p[1])]));
    }
  }
  function points(h, src, hours, e) {
    const key = src + "|" + hours, k = key + "|" + e, c = C.hist.get(k);
    if (c && Date.now() - c.at < TTL) return c.p;
    let res; const p = new Promise((ok) => { res = ok; }); C.hist.set(k, { at: Date.now(), p, res });
    if (!C.want.has(key)) { C.want.set(key, new Set()); setTimeout(() => flush(h, key), 30); }
    C.want.get(key).add(e);
    return p;
  }
  // time-weighted mean per step: the state holds until the next change; a step without a number is a gap (null)
  function buckets(pts, start, n, step, now) {
    const out = new Array(n).fill(null); let j = 0, v = NaN;
    while (j < pts.length && pts[j][0] <= start) { v = pts[j][1]; j++; }
    for (let i = 0; i < n; i++) {
      const a = start + i * step, b = Math.min(a + step, now); if (b <= a) break;
      let t = a, sum = 0, dur = 0;
      while (true) {
        const nt = j < pts.length && pts[j][0] < b ? pts[j][0] : b;
        if (Number.isFinite(v) && nt > t) { sum += v * (nt - t); dur += nt - t; }
        t = nt; if (t >= b) break;
        v = pts[j][1]; j++;
      }
      if (dur > 0) out[i] = sum / dur;
    }
    return out;
  }
  function netPoints(imp, exp) {
    const out = [];
    let i = 0, j = 0, a = NaN, b = NaN;
    while (i < imp.length || j < exp.length) {
      const t = Math.min(imp[i]?.[0] ?? Infinity, exp[j]?.[0] ?? Infinity);
      while (i < imp.length && imp[i][0] === t) a = imp[i++][1];
      while (j < exp.length && exp[j][0] === t) b = exp[j++][1];
      out.push([t, a - b]);
    }
    return out;
  }
  const nice = (span) => { const p = Math.pow(10, Math.floor(Math.log10(span))), f = span / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };

  class YadashGraphCard extends HTMLElement {
    setConfig(c) {
      if (!c || !Array.isArray(c.series) || !c.series.length) throw new Error("series is required");
      this._c = { ...c, series: c.series.map((s) => (typeof s === "string" ? { entity: s } : s)).filter((s) => s && s.entity) };
      this._data = null; this._at = 0; this._leg = ""; this._lh = null; this._uid = this._uid || Math.random().toString(36).slice(2, 8);
      if (!this.shadowRoot) this.attachShadow({ mode: "open" });
      this._build();
    }
    set hass(h) {
      this._hass = h; if (!this._c) return;
      const p = this._lh;   // the legend only when one of its entities changed, not at every update of the house
      if (!p || p.locale !== h.locale || this._c.series.some((x) => p.states[x.entity] !== h.states[x.entity] || (x.minus && p.states[x.minus] !== h.states[x.minus]))) { this._lh = h; this._legend(); }
      if (this._w > 0 && Date.now() - this._at > TTL) this._load();
    }
    getCardSize() { return 3 + Math.ceil(((this._c && this._c.series.length) || 1) / 2); }
    getGridOptions() { return { columns: 12, min_columns: 6 }; }
    connectedCallback() {
      if (!this._ro) this._ro = new ResizeObserver(() => { const w = Math.round(this._box ? this._box.clientWidth : 0); if (w && w !== this._w) { this._w = w; if (!this._at) this._load(); else this._draw(); } });
      if (this._box) this._ro.observe(this._box);
    }
    disconnectedCallback() { if (this._ro) this._ro.disconnect(); }
    _build() {
      const c = this._c;
      this.shadowRoot.innerHTML = `<style>
        ha-card{padding:12px 12px 8px;overflow:hidden;position:relative}
        .hd{font-size:16px;font-weight:500;color:var(--primary-text-color);margin:0 0 6px 2px}
        .box{position:relative;height:${c.height || 150}px;touch-action:pan-y;cursor:crosshair;-webkit-user-select:none;user-select:none}
        svg{position:absolute;inset:0;overflow:visible}
        .ax{font-size:10px;fill:var(--secondary-text-color)}
        .gl{stroke:var(--divider-color,rgba(127,127,127,.25));stroke-width:1}
        .tip{position:absolute;top:0;padding:5px 8px;border-radius:8px;background:rgba(20,20,22,.95);border:1px solid rgba(255,255,255,.15);color:#fff;font-size:12px;line-height:1.5;white-space:nowrap;pointer-events:none;display:none;z-index:5}
        .tip i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px}
        .tip .t{opacity:.75}
        .lg{display:flex;flex-wrap:wrap;gap:2px 14px;margin:6px 0 0 2px;font-size:12px;color:var(--secondary-text-color)}
        .lg span{display:flex;align-items:baseline;gap:6px;cursor:pointer;min-width:0}
        .lg em{font-style:normal;min-width:0}
        .lg i{width:8px;height:8px;border-radius:50%;flex:none;align-self:center}
        .lg b{font-weight:500;color:var(--primary-text-color)}
        .none{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--secondary-text-color)}${c.bare ? "ha-card{padding:0;background:none!important;border:none!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}.none{display:none}" : ""}
      </style><ha-card>${c.title ? `<div class="hd">${esc(c.title)}</div>` : ""}<div class="box"><svg></svg><div class="tip"></div></div>${c.legend === false ? "" : '<div class="lg"></div>'}</ha-card>`;
      this._box = this.shadowRoot.querySelector(".box"); this._svg = this.shadowRoot.querySelector("svg"); this._tip = this.shadowRoot.querySelector(".tip");
      const lg = this.shadowRoot.querySelector(".lg");
      if (lg) lg.addEventListener("click", (ev) => { const s = ev.target.closest("[data-e]"); if (s) this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId: s.dataset.e } })); });
      const move = (ev) => this._hover(ev), hide = () => { this._tip.style.display = "none"; const g = this._svg.querySelector(".hv"); if (g) g.remove(); };
      this._box.addEventListener("pointermove", move); this._box.addEventListener("pointerdown", move);
      this._box.addEventListener("pointerleave", hide); this._box.addEventListener("pointercancel", hide);
      this._box.addEventListener("pointerup", (ev) => { if (ev.pointerType !== "mouse") setTimeout(hide, 2500); });
      if (this._ro) this._ro.observe(this._box);
      this._w = 0;
    }
    _color(i) { return this._c.series[i].color || PAL[i % PAL.length]; }
    _name(i) { if (this._c.total) return this._c.total; const s = this._c.series[i], st = this._hass && this._hass.states[s.entity]; return s.name || (st && st.attributes.friendly_name) || s.entity; }
    // power sensors in W and kW: one scale (W), shown in kW from 1000 W
    _scale(e) { const u = ((this._hass && this._hass.states[e]) || { attributes: {} }).attributes.unit_of_measurement; return u === "kW" ? 1000 : u === "MW" ? 1e6 : 1; }
    _isPower() { return !this._c.unit && this._c.series.every((s) => ["W", "kW", "MW"].includes(((this._hass.states[s.entity] || { attributes: {} }).attributes.unit_of_measurement))); }
    _unit() { if (this._c.unit != null) return this._c.unit; const st = this._hass.states[this._c.series[0].entity]; const u = (st && st.attributes.unit_of_measurement) || ""; return u.replace(/\b[A-Z]{3}\b/g, (k) => { try { return new Intl.NumberFormat(this._hass.locale && this._hass.locale.language, { style: "currency", currency: k }).formatToParts(0).find((p) => p.type === "currency").value; } catch (x) { return k; } }); }   // EUR/kWh -> €/kWh
    _fmt(v, kw) {
      const d = this._c.decimals != null ? this._c.decimals : 1;
      if (this._isPower()) return kw || Math.abs(v) >= 1000 ? num(this._hass, v / 1000, Math.max(d, 1)) + " kW" : num(this._hass, v, 0) + " W";
      const u = this._unit(); return num(this._hass, v, d) + (u ? (u === "%" || u === "°C" || u === "°F" ? "" : " ") + u : "");
    }
    _legend() {
      const lg = this.shadowRoot && this.shadowRoot.querySelector(".lg"); if (!lg || !this._hass) return;
      const pw = this._isPower();   // once, not 4 times per line
      const tot = this._c.total ? this._c.series.reduce((t, s) => { const st = this._hass.states[s.entity], v = st ? parseFloat(st.state) : NaN; return Number.isFinite(v) ? (t || 0) + v * (s.invert ? -1 : 1) * (pw ? this._scale(s.entity) : 1) : t; }, null) : null;
      const html = this._c.total ? `<span><i style="background:${this._color(0)}"></i><em>${esc(this._c.total)}${tot != null ? ` <b>${esc(this._fmt(tot))}</b>` : ""}</em></span>` : this._c.series.map((s, i) => {
        const st = this._hass.states[s.entity], v0 = st ? parseFloat(st.state) : NaN, ms = s.minus && this._hass.states[s.minus], mv = ms ? parseFloat(ms.state) : NaN;
        const v = v0 * (s.invert ? -1 : 1) * (pw ? this._scale(s.entity) : 1) - (s.minus ? mv * (pw ? this._scale(s.minus) : 1) : 0);
        const val = Number.isFinite(v) ? this._fmt(v) : s.minus ? "Unavailable" : st ? st.state : "";
        return `<span data-e="${esc(s.entity)}"><i style="background:${this._color(i)}"></i><em>${esc(this._name(i))}${val ? ` <b>${esc(val)}</b>` : ""}</em></span>`;
      }).join("");
      if (html !== this._leg) { this._leg = html; lg.innerHTML = html; }
    }
    async _load() {
      const h = this._hass, c = this._c; if (!h) return;
      this._at = Date.now();
      const hours = Math.max(1, Number(c.hours) || 24), bar = c.chart === "bar";
      const step = Math.max(1, Number(c.step) || (bar ? 60 : hours > 48 ? 60 : 15)) * 6e4;
      const src = c.source === "statistics" || (c.source !== "history" && hours > 48) ? "stat" : c.source !== "history" && step >= 3e5 ? "stat5" : "hist";   // a step under 5 min: the history (the statistics are too coarse)   // by default the 5-minute statistics (a few hundred rows, not every state change); history only without statistics or when asked
      const now = Date.now(), start = Math.floor((now - hours * 36e5) / step) * step, n = Math.ceil((now - start) / step);
      const pw = this._isPower();
      const one = async (e) => {
        let pts = await points(h, src, hours, e);
        if (src === "stat5" && pts && !pts.some((p) => Number.isFinite(p[1]))) pts = await points(h, "hist", hours, e);   // no statistics (no state class): the history
        else if (src === "hist" && c.source !== "history" && pts && !pts.some((p) => Number.isFinite(p[1]))) pts = await points(h, "stat", hours, e);   // no history kept (excluded from the recorder): the statistics
        if (!pts) return null;
        const live = h.states[e], lv = live ? parseFloat(live.state) : NaN;
        if (Number.isFinite(lv)) pts = pts.concat([[now - 1, lv]]);   // up to now: the current state
        const k = pw ? this._scale(e) : 1;
        return pts.filter(([t]) => Number.isFinite(t)).map(([t, v]) => [t, v * k]).sort((a, b) => a[0] - b[0]);
      };
      const all = await Promise.all(c.series.map(async (s) => {
        const a = await one(s.entity);
        if (!a) return null;
        const b = s.minus ? await one(s.minus) : null;
        if (s.minus && !b) return null;
        const values = s.invert ? a.map(([t, v]) => [t, -v]) : a;
        return buckets(s.minus ? netPoints(values, b) : values, start, n, step, now);
      }));
      if (c !== this._c) return;   // setConfig replaced this series while history was loading
      if (all.some((x) => x === null)) this._at = Date.now() - TTL + 15000;   // retry failed requests after 15 seconds
      let vals = all.map((x) => x || new Array(n).fill(null));
      if (c.total) vals = [Array.from({ length: n }, (_, i) => vals.reduce((t, x) => (x[i] == null ? t : (t || 0) + x[i]), null))];   // total: one line, the sum of the series
      this._data = { start, step, n, vals };
      this._draw();
    }
    _draw() {
      const d = this._data, w = this._w; if (!d || !w) return;
      const c = this._c, H = this._box.clientHeight || c.height || 150, bar = c.chart === "bar", stack = bar && c.stacked;
      const ax = c.axes !== false, L = ax ? 34 : 0, R = ax ? 4 : 0, T = !ax ? 3 : this._isPower() ? 16 : 6, B = ax ? 18 : 3, pw = w - L - R, ph = H - T - B;   // axes: false (a compact sensor graph): only the line
      let lo = Infinity, hi = -Infinity;
      if (stack) for (let i = 0; i < d.n; i++) { let p = 0, m = 0; d.vals.forEach((s) => { const v = s[i]; if (v > 0) p += v; else if (v < 0) m += v; }); hi = Math.max(hi, p); lo = Math.min(lo, m); }
      else d.vals.forEach((s) => s.forEach((v) => { if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
      if (!Number.isFinite(lo)) { this._svg.innerHTML = ""; if (!this.shadowRoot.querySelector(".none")) this._box.insertAdjacentHTML("beforeend", '<div class="none">No data</div>'); return; }
      const nd = this.shadowRoot.querySelector(".none"); if (nd) nd.remove();
      if (bar) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
      else { const pad = Math.max((hi - lo) * 0.12, Math.abs(hi) * 0.01, c.decimals === 0 ? 1 : 0.2), pos = lo >= 0; lo -= pad; hi += pad; if (pos && lo < 0) lo = 0; }   // no values below zero: the axis starts at zero
      if (hi === lo) hi = lo + 1;
      const tk = nice((hi - lo) / 4); lo = Math.floor(lo / tk) * tk; hi = Math.ceil(hi / tk) * tk;
      const X = (t) => L + ((t - d.start) / (d.n * d.step)) * pw, Y = (v) => T + (1 - (v - lo) / (hi - lo)) * ph;
      const pwr = this._isPower(), kw = pwr && Math.max(Math.abs(hi), Math.abs(lo)) >= 1000;
      const dec = c.decimals != null ? c.decimals : 1, tdec = tk >= 1 ? 0 : Math.min(dec, Math.max(0, -Math.floor(Math.log10(tk))));
      let s = "";
      for (let v = lo; ax && v <= hi + tk / 2; v += tk) {   // value lines and labels
        const y = Y(v).toFixed(1), lab = pwr ? (kw ? num(this._hass, v / 1000, tk >= 1000 ? 0 : 1) : num(this._hass, v, 0)) : num(this._hass, v, tdec);
        s += `<line class="gl" x1="${L}" x2="${w - R}" y1="${y}" y2="${y}"/><text class="ax" x="${L - 5}" y="${y}" dy="3.5" text-anchor="end">${lab}</text>`;
      }
      if (pwr && ax) s += `<text class="ax" x="${L - 5}" y="${T - 9}" text-anchor="end">${kw ? "kW" : "W"}</text>`;
      const span = d.n * d.step, hs = [1, 2, 3, 4, 6, 12, 24, 48].find((x) => span / (x * 36e5) <= Math.max(3, Math.floor(pw / 60))) || 72;   // time labels on whole hours
      const f = new Date(d.start); f.setMinutes(0, 0, 0); while (f.getTime() < d.start || f.getHours() % Math.min(hs, 24)) f.setHours(f.getHours() + 1);   // local whole hours (midnight for days)
      const advance = () => hs >= 24 ? f.setDate(f.getDate() + hs / 24) : f.setTime(f.getTime() + hs * 36e5);
      for (; ax && f.getTime() < d.start + span; advance()) {
        const t = f.getTime(), x = X(t); if (x < L + 12 || x > w - R - 12) continue;
        s += `<text class="ax" x="${x.toFixed(1)}" y="${H - 4}" text-anchor="middle">${esc(tfmt(this._hass, t, hs >= 24 ? { day: "numeric", month: "short" } : { hour: "2-digit", minute: "2-digit" }))}</text>`;
      }
      if (bar) {
        const slot = pw / d.n, gw = slot * 0.9, k = stack ? 1 : d.vals.length, bw = Math.max(1, gw / k), y0 = Y(0);
        const pos = new Array(d.n).fill(0), neg = new Array(d.n).fill(0);
        d.vals.forEach((ser, si) => {
          let p = `<g fill="${this._color(si)}" style="opacity:var(--yadash-soft-alpha,1)">`;   // light mode: pastel bars (glass.yaml)
          ser.forEach((v, i) => {
            if (v == null || v === 0) return;
            const x = L + i * slot + (slot - gw) / 2 + (stack ? 0 : si * bw);
            let a, b; if (stack) { const base = v > 0 ? pos[i] : neg[i]; a = Y(base + v); b = Y(base); if (v > 0) pos[i] += v; else neg[i] += v; } else { a = Y(Math.max(v, 0)); b = Y(Math.min(v, 0)); }
            p += `<rect x="${x.toFixed(1)}" y="${Math.min(a, b).toFixed(1)}" width="${Math.max(0.5, bw - (k > 1 && bw > 3 ? 0.5 : 0)).toFixed(1)}" height="${Math.max(0.5, Math.abs(b - a)).toFixed(1)}" rx="${bw > 4 ? 1.5 : 0}"/>`;
          });
          s += p + "</g>";
        });
        if (lo < 0) s += `<line x1="${L}" x2="${w - R}" y1="${y0.toFixed(1)}" y2="${y0.toFixed(1)}" stroke="var(--secondary-text-color)" stroke-width="1" opacity=".5"/>`;
      } else {
        const one = d.vals.length === 1;
        d.vals.forEach((ser, si) => {
          const col = this._color(si); let path = "", area = "", seg = [];
          const flushSeg = () => {   // a smooth line through the points (midpoints with the points as control points: no overshoot)
            if (!seg.length) return;
            let p = `M${seg[0][0].toFixed(1)},${seg[0][1].toFixed(1)}`;
            for (let i = 1; i < seg.length; i++) { const [x0, y0] = seg[i - 1], [x1, y1] = seg[i]; p += i === 1 ? `L${((x0 + x1) / 2).toFixed(1)},${((y0 + y1) / 2).toFixed(1)}` : `Q${x0.toFixed(1)},${y0.toFixed(1)} ${((x0 + x1) / 2).toFixed(1)},${((y0 + y1) / 2).toFixed(1)}`; }
            const l = seg[seg.length - 1]; p += `L${l[0].toFixed(1)},${l[1].toFixed(1)}`;
            path += p; if (one) area += p + `L${l[0].toFixed(1)},${(T + ph).toFixed(1)}L${seg[0][0].toFixed(1)},${(T + ph).toFixed(1)}Z`;
            seg = [];
          };
          ser.forEach((v, i) => { if (v == null) flushSeg(); else seg.push([X(d.start + (i + 0.5) * d.step), Y(v)]); });
          flushSeg();
          if (one && area) s += `<defs><linearGradient id="gf${this._uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".28"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs><path d="${area}" fill="url(#gf${this._uid})" stroke="none"/>`;
          s += `<path d="${path}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
        });
      }
      this._geo = { L, pw, T, ph, H, X, Y, bar };
      this._svg.setAttribute("viewBox", `0 0 ${w} ${H}`); this._svg.setAttribute("width", w); this._svg.setAttribute("height", H);
      this._svg.innerHTML = s;
    }
    _hover(ev) {
      const d = this._data, g = this._geo; if (!d || !g) return;
      const r = this._box.getBoundingClientRect(), x = ev.clientX - r.left;
      const i = Math.max(0, Math.min(d.n - 1, Math.floor(((x - g.L) / g.pw) * d.n)));
      const rows = d.vals.map((s, si) => (s[i] == null ? "" : `<div><i style="background:${this._color(si)}"></i>${esc(this._name(si))}: <b>${esc(this._fmt(s[i]))}</b></div>`)).join("");
      if (!rows) return;
      const t0 = d.start + i * d.step, multi = d.n * d.step > 864e5, o = { hour: "2-digit", minute: "2-digit", ...(multi ? { weekday: "short" } : {}) };
      this._tip.innerHTML = `<div class="t">${esc(tfmt(this._hass, t0, o))}${g.bar || d.step >= 36e5 ? " – " + esc(tfmt(this._hass, t0 + d.step, { hour: "2-digit", minute: "2-digit" })) : ""}</div>${rows}`;
      this._tip.style.display = "block";
      const cx = g.bar ? g.L + (i + 0.5) * (g.pw / d.n) : g.X(t0 + d.step / 2), tw = this._tip.offsetWidth;
      this._tip.style.left = Math.max(0, Math.min(r.width - tw, cx + (cx > r.width / 2 ? -tw - 10 : 10))) + "px";
      let hv = this._svg.querySelector(".hv"); if (!hv) { hv = document.createElementNS("http://www.w3.org/2000/svg", "g"); hv.setAttribute("class", "hv"); this._svg.appendChild(hv); }
      hv.innerHTML = `<line x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${g.T}" y2="${g.T + g.ph}" stroke="var(--primary-text-color)" stroke-opacity=".35" stroke-dasharray="3 3"/>` +
        (g.bar ? "" : d.vals.map((s, si) => (s[i] == null ? "" : `<circle cx="${cx.toFixed(1)}" cy="${g.Y(s[i]).toFixed(1)}" r="3.5" fill="${this._color(si)}" stroke="var(--card-background-color,#000)" stroke-width="1.5"/>`)).join(""));
    }
  }
  customElements.define("yadash-graph-card", YadashGraphCard);
  // custom:yadash-graph-bg: a card (card:) with a faint graph of one sensor (graph:, hours:) along its bottom; taps go to the card
  class YadashGraphBg extends HTMLElement {
    setConfig(c) {
      if (!c || !c.card || !c.graph) throw new Error("card and graph are required");
      this._c = c; if (!this.shadowRoot) this.attachShadow({ mode: "open" });
      this.shadowRoot.innerHTML = `<style>:host{display:block;height:100%}.w{position:relative;height:100%}.g{position:absolute;left:1px;right:1px;bottom:1px;height:55%;opacity:.45;pointer-events:none;z-index:1;overflow:hidden;border-radius:0 0 var(--ha-card-border-radius,12px) var(--ha-card-border-radius,12px)}.g yadash-graph-card{display:block;height:100%}</style><div class="w"><div class="c"></div><div class="g"></div></div>`;
      const g = document.createElement("yadash-graph-card");
      g.setConfig({ series: [{ entity: c.graph }], hours: c.hours || 12, chart: "line", height: c.height || 30, axes: false, legend: false, bare: true, decimals: 0 });
      this._g = g; this.shadowRoot.querySelector(".g").appendChild(g);
      const box = this.shadowRoot.querySelector(".c"), mk = (h) => { const el = h.createCardElement(c.card); if (this._hass) el.hass = this._hass; box.replaceChildren(el); this._card = el; this._sink(el, 0); };
      (window.loadCardHelpers ? window.loadCardHelpers() : Promise.reject()).then(mk).catch(() => { const el = document.createElement("hui-error-card"); box.replaceChildren(el); });
    }
    _sink(el, n) {   // the graph goes inside the card's own ha-card, under its icon and text (z-index -1 in an isolated ha-card: above the card background, below the content)
      const hc = el.shadowRoot && el.shadowRoot.querySelector("ha-card"), g = this.shadowRoot.querySelector(".g");
      if (!hc || !g) { if (n < 40) setTimeout(() => this._sink(el, n + 1), 50); return; }
      hc.style.isolation = "isolate"; if (getComputedStyle(hc).position === "static") hc.style.position = "relative";
      g.style.cssText = "position:absolute;left:0;right:0;bottom:0;height:55%;opacity:.45;pointer-events:none;z-index:-1;overflow:hidden;border-radius:0 0 var(--ha-card-border-radius,12px) var(--ha-card-border-radius,12px)";
      this._g.style.cssText = "display:block;height:100%"; hc.appendChild(g);
    }
    set hass(h) { this._hass = h; if (this._card) this._card.hass = h; if (this._g) this._g.hass = h; }
    getCardSize() { return this._card && this._card.getCardSize ? this._card.getCardSize() : 1; }
    getGridOptions() { return this._card && this._card.getGridOptions ? this._card.getGridOptions() : { columns: 6 }; }
  }
  customElements.define("yadash-graph-bg", YadashGraphBg);

  // yadash-top-power ("Top consumers"): the devices that use the most power right now (live), high to low. config: { sensors: [{ entity, name, room }], count: 50 (rows it holds), rows: 5 (rows in view; the list scrolls inside the card), title } (not "entities": the edit mode names a pop-up card by its first entity)
  // Sensors at 0 W (or unavailable) are left out; kW is shown as W. A tap on a row opens the sensor; its eye-off button (admins) ignores it in this list only (the settings of this card in edit mode show it again).
  const EYE_OFF = "M11.83,9L15,12.16C15,12.11 15,12.05 15,12A3,3 0 0,0 12,9C11.94,9 11.89,9 11.83,9M7.53,9.8L9.08,11.35C9.03,11.56 9,11.77 9,12A3,3 0 0,0 12,15C12.22,15 12.44,14.97 12.65,14.92L14.2,16.47C13.53,16.8 12.79,17 12,17A5,5 0 0,1 7,12C7,11.21 7.2,10.47 7.53,9.8M2,4.27L4.28,6.55L4.73,7C3.08,8.3 1.78,10 1,12C2.73,16.39 7,19.5 12,19.5C13.55,19.5 15.03,19.2 16.38,18.66L16.81,19.08L19.73,22L21,20.73L3.27,3M12,7A5,5 0 0,1 17,12C17,12.64 16.87,13.26 16.64,13.82L19.57,16.75C21.07,15.5 22.27,13.86 23,12C21.27,7.61 17,4.5 12,4.5C10.6,4.5 9.26,4.75 8,5.2L10.17,7.35C10.74,7.13 11.35,7 12,7Z";   // mdi:eye-off
  class YadashTopPower extends HTMLElement {
    setConfig(c) { this._c = { count: 50, rows: 5, title: "Live top power users", ...c, sensors: (c && c.sensors) || [] }; this._k = ""; this._sh = ""; if (!this.shadowRoot) this.attachShadow({ mode: "open" }); this._draw(); }
    set hass(h) { const p = this._h; this._h = h; if (p && this._sh && p.user === h.user && this._c && this._c.sensors.every((x) => p.states[x.entity] === h.states[x.entity])) return; this._draw(); }   // no sensor changed: no filter and sort at every update of the house
    _w(e) { const s = this._h && this._h.states[e]; if (!s) return NaN; const v = parseFloat(s.state); return /^kW$/i.test(s.attributes.unit_of_measurement || "") ? v * 1000 : v; }
    _shell(c, adm) {   // the card once (style, title, the list box): a new reading updates the rows in it, it never rebuilds them (a rebuild stops a touch scroll and sends the list to the top)
      const key = [adm, c.title, c.rows].join("|"); if (this._sh === key) return; this._sh = key; this._rows = new Map();
      const esc = (t) => String(t || "").replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m]);
      this.shadowRoot.innerHTML = `<style>ha-card{padding:12px}.hd{font-size:14px;color:var(--secondary-text-color);margin-bottom:6px}.r{position:relative;display:flex;align-items:center;gap:8px;height:44px;box-sizing:border-box;padding:6px 8px;border-radius:8px;cursor:pointer;overflow:hidden}
        .l{max-height:calc(${Math.max(1, +c.rows || 5)} * 44px);overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;scrollbar-width:thin}.l:empty{display:none}
        .r:hover{background:rgba(255,255,255,.05)}.bar{position:absolute;left:0;top:0;bottom:0;background:rgba(251,191,36,.12);border-radius:8px;pointer-events:none;transition:width .4s ease}.n{flex:1;min-width:0;position:relative}
        .n b{display:block;font-weight:500;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.n span{font-size:12px;color:var(--secondary-text-color)}.v{position:relative;font-weight:600;font-variant-numeric:tabular-nums}
        .none{font-size:13px;color:var(--secondary-text-color);padding:4px 8px}.x{position:relative;flex:none;width:32px;height:32px;margin:-6px -2px -6px 0;border:0;border-radius:50%;padding:0;background:rgba(127,127,127,.16);color:var(--primary-text-color);cursor:pointer;display:flex;align-items:center;justify-content:center;opacity:.55}
        .x:hover,.x:focus-visible{opacity:1}.x.arm{background:var(--warning-color,#fb923c);color:#fff;opacity:1}.x svg{width:18px;height:18px;fill:currentColor}.tip{display:none;position:absolute;right:calc(100% + 6px);top:50%;transform:translateY(-50%);white-space:nowrap;padding:3px 8px;border-radius:10px;background:var(--warning-color,#fb923c);color:#fff;font-size:11px;font-weight:600;line-height:14px;pointer-events:none;box-shadow:0 1px 4px rgba(0,0,0,.25)}.arm .tip{display:block}</style><ha-card><div class="hd">${esc(c.title)}</div><div class="l"></div><div class="none" hidden>Nothing uses power now</div></ha-card>`;
      const l = this.shadowRoot.querySelector(".l"), busy = () => { this._busyAt = Date.now(); };
      l.addEventListener("scroll", busy, { passive: true });
      l.addEventListener("touchstart", () => { this._touch = true; busy(); }, { passive: true });
      for (const ev of ["touchend", "touchcancel"]) l.addEventListener(ev, () => { this._touch = false; busy(); }, { passive: true });
      l.addEventListener("pointerdown", busy, { passive: true });
    }
    _row(x, adm) {   // one row, made once per sensor: a tap opens the sensor, the eye-off ignores it
      const r = document.createElement("div"); r.className = "r"; r.dataset.e = x.entity;
      r.innerHTML = `<div class="bar"></div><div class="n"><b></b><span></span></div><div class="v"></div>` + (adm ? `<button class="x" title="Hide"><svg viewBox="0 0 24 24"><path d="${EYE_OFF}"/></svg><span class="tip">Tap again to hide</span></button>` : "");
      r.querySelector("b").textContent = x.name || x.entity; const sp = r.querySelector(".n span"); if (x.room) sp.textContent = x.room; else sp.remove();
      r.addEventListener("click", () => this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId: x.entity } })));
      const b = r.querySelector(".x");
      if (b) { const lab = "Hide " + (x.name || x.entity); b.title = "Hide"; b.setAttribute("aria-label", lab); b.addEventListener("click", (ev) => {   // two taps, as Hide in the doors pop-up: the first turns it orange with "Tap again to hide" for 2 s, the second ignores it (the stored list follows; the dashboard is drawn again without it)
        ev.stopPropagation();
        if (!b.classList.contains("arm")) { b.classList.add("arm"); b.title = "Tap again to hide"; b.setAttribute("aria-label", "Tap again to hide " + (x.name || x.entity)); clearTimeout(b._t); b._t = setTimeout(() => { b.classList.remove("arm"); b.title = "Hide"; b.setAttribute("aria-label", lab); }, 2000); return; }
        clearTimeout(b._t); b.classList.remove("arm"); b.title = "Hide"; b.setAttribute("aria-label", lab);
        const e = x.entity, ign = this._ign; ign.add(e); this._k = ""; this._busyAt = 0; this._draw();
        this._h.callWS({ type: "yadash/edit/top_power", entity_id: e, ignored: true }).catch((err) => { ign.delete(e); this._k = ""; this._draw(); console.warn("YADASH top power: ignore", err); });
      }); }
      return r;
    }
    _draw() {
      const h = this._h, c = this._c; if (!h || !c) return;
      const ign = this._ign || (this._ign = new Set()), adm = !!(h.user && h.user.is_admin);
      const top = c.sensors.filter((x) => !ign.has(x.entity)).map((x) => ({ ...x, w: this._w(x.entity) })).filter((x) => x.w > 0).sort((a, b) => b.w - a.w).slice(0, c.count);
      const k = adm + "|" + top.map((x) => x.entity + Math.round(x.w)).join("|"); if (k === this._k && this._sh) return;
      this._shell(c, adm);
      const l = this.shadowRoot.querySelector(".l"), R = this._rows, max = top.length ? top[0].w : 1, fmt = (w) => w >= 1000 ? (w / 1000).toFixed(w >= 10000 ? 1 : 2) + " kW" : Math.round(w) + " W";
      const quiet = this._touch || Date.now() - (this._busyAt || 0) < 1000;
      if (quiet) {   // a finger on the list, or it scrolled in the last second: only the watts and bars of the rows there change; the order and new rows wait
        const now = new Map(top.map((x) => [x.entity, x]));
        for (const [e, r] of R) { const x = now.get(e); if (!x) continue; r.querySelector(".v").textContent = fmt(x.w); r.querySelector(".bar").style.width = Math.max(4, x.w / max * 100).toFixed(1) + "%"; }
        clearTimeout(this._qt); this._qt = setTimeout(() => this._draw(), 1100); return;
      }
      this._k = k;
      const keep = new Set(top.map((x) => x.entity));
      for (const [e, r] of R) if (!keep.has(e)) { r.remove(); R.delete(e); }
      top.forEach((x, i) => {
        let r = R.get(x.entity); if (!r) { r = this._row(x, adm); R.set(x.entity, r); }
        r.querySelector(".v").textContent = fmt(x.w); r.querySelector(".bar").style.width = Math.max(4, x.w / max * 100).toFixed(1) + "%";
        if (l.children[i] !== r) l.insertBefore(r, l.children[i] || null);   // moved only when its place changed (the scroll place stays)
      });
      this.shadowRoot.querySelector(".none").hidden = top.length > 0;
    }
    getCardSize() { return 1 + (this._c ? Math.min(this._c.count, this._c.rows || 5) : 5); }
    getGridOptions() { return { columns: 12, rows: "auto" }; }
  }
  if (!customElements.get("yadash-top-power")) customElements.define("yadash-top-power", YadashTopPower);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "yadash-graph-card", name: "Graph (YADASH)", description: "Line or bar chart of sensor history, with legend and tooltip.", preview: false });
})();
