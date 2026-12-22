/* weather-panel: custom:weather-panel. Current conditions + a daily strip with the hourly strip below it (horizontally scrolling, for pop-ups).
   The hourly strip shows today; tap a day in the daily strip to see that day's hours. Config: entity (weather.*). Only the forecast types the entity supports are shown. */
const WP_ICON = { "clear-night": "weather-night", cloudy: "weather-cloudy", exceptional: "alert-circle-outline", fog: "weather-fog", hail: "weather-hail", lightning: "weather-lightning", "lightning-rainy": "weather-lightning-rainy", partlycloudy: "weather-partly-cloudy", pouring: "weather-pouring", rainy: "weather-rainy", snowy: "weather-snowy", "snowy-rainy": "weather-snowy-rainy", sunny: "weather-sunny", windy: "weather-windy", "windy-variant": "weather-windy-variant" };
// Weather icons: soft-gradient inline SVGs (no icon font needed). Gradients are defined once per card (WP_DEFS).
const WP_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><radialGradient id="wps"><stop offset="0" stop-color="#fff7b0"/><stop offset="1" stop-color="#fb923c"/></radialGradient><linearGradient id="wpc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#aab6c8"/></linearGradient><linearGradient id="wpb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fef08a"/><stop offset="1" stop-color="#f59e0b"/></linearGradient><linearGradient id="wpm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fef9c3"/><stop offset="1" stop-color="#a5b4fc"/></linearGradient></defs></svg>`;
const wpCloud = (x, y) => `<path transform="translate(${x} ${y})" d="M20 46h26a9 9 0 0 0 1-17.9A12 12 0 0 0 24 25a10.5 10.5 0 0 0-4 21z" fill="url(#wpc)" stroke="rgba(255,255,255,.5)" stroke-width="2" stroke-linejoin="round"/>`;
const wpSun = (x, y, r, w) => { let ray = ""; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a); ray += `<line x1="${x + c * (r + 4)}" y1="${y + s * (r + 4)}" x2="${x + c * (r + 9)}" y2="${y + s * (r + 9)}" stroke="#fdba74" stroke-width="${w}" stroke-linecap="round"/>`; } return `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#wps)" stroke="#fdba74" stroke-width="2"/>${ray}`; };
const wpDrops = (n, dy = 0, dx = 0) => [0, 1, 2].slice(0, n).map(i => `<line x1="${24 + i * 9 + dx}" y1="${50 + dy}" x2="${22 + i * 9 + dx}" y2="${57 + dy}" stroke="#7dd3fc" stroke-width="3" stroke-linecap="round"/>`).join("");
const wpFlakes = (dy = 0) => [24, 34, 44].map((x, i) => `<circle cx="${x}" cy="${54 + (i % 2) * 3 + dy}" r="2.4" fill="#bfdbfe"/>`).join("");
const wpBolt = `<path d="M35 42l-7 11h6l-3 9 11-14h-6l4-6z" fill="url(#wpb)" stroke="#fde047" stroke-width="1.5" stroke-linejoin="round"/>`;
const wpWind = `<g fill="none" stroke="#94a3b8" stroke-width="3" stroke-linecap="round"><path d="M10 24h30a7 7 0 1 0-7-7"/><path d="M10 34h40a7 7 0 1 1-7 7"/><path d="M10 44h18"/></g>`;
// rain intensity on the cloud: 1 = mild (two thin short drops), 2 = normal (three drops), 3 = heavy (two rows of drops, thicker)
const wpRain = l => l === 1 ? `<g opacity=".85">${[26, 38].map(x => `<line x1="${x}" y1="51" x2="${x - 1.5}" y2="56" stroke="#7dd3fc" stroke-width="2" stroke-linecap="round"/>`).join("")}</g>` : l === 3 ? wpDrops(3, -3, -2) + wpDrops(3, 5, 3) : wpDrops(3);
const wpLevel = (c, mm, daily) => { if (!/^(rainy|pouring|lightning-rainy)$/.test(c)) return 0; if (mm == null || isNaN(mm)) return c === "pouring" ? 3 : 2; const l = daily ? (mm < 3 ? 1 : mm < 10 ? 2 : 3) : (mm < .5 ? 1 : mm < 2.5 ? 2 : 3); return Math.max(c === "pouring" ? 2 : 1, l); };   // mm per hour (hourly) / per day (daily)
const WP_BODY = {
  sunny: () => wpSun(32, 32, 11, 3),
  "clear-night": () => `<path d="M40 14a18 18 0 1 0 12 30 15 15 0 0 1-12-30z" fill="url(#wpm)" stroke="#94a3b8" stroke-width="2" stroke-linejoin="round"/><circle cx="48" cy="16" r="1.6" fill="#94a3b8"/><circle cx="54" cy="26" r="1.2" fill="#94a3b8"/>`,
  partlycloudy: () => wpSun(24, 22, 8, 2.5) + wpCloud(6, -4),
  cloudy: () => wpCloud(0, -4),
  fog: () => wpCloud(0, -12) + [44, 51, 58].map((y, i) => `<line x1="${16 + i * 3}" y1="${y}" x2="${48 - i * 2}" y2="${y}" stroke="#94a3b8" stroke-width="3" stroke-linecap="round"/>`).join(""),
  rainy: l => wpCloud(0, l === 3 ? -13 : -8) + wpRain(l),
  pouring: l => wpCloud(0, l === 3 ? -13 : -10) + wpRain(l || 3),
  hail: () => wpCloud(0, -8) + wpFlakes(),
  snowy: () => wpCloud(0, -8) + wpFlakes(),
  "snowy-rainy": () => wpCloud(0, -8) + wpDrops(2, 0, -2) + `<circle cx="44" cy="55" r="2.4" fill="#bfdbfe"/>`,
  lightning: () => wpCloud(0, -8) + wpBolt,
  "lightning-rainy": l => wpCloud(0, -8) + wpBolt + wpDrops(l === 1 ? 1 : 1, 0, -6),
  windy: () => wpWind, "windy-variant": () => wpWind,
  exceptional: () => `<circle cx="32" cy="32" r="18" fill="none" stroke="#fbbf24" stroke-width="3"/><path d="M32 22v13" stroke="#fbbf24" stroke-width="3.5" stroke-linecap="round"/><circle cx="32" cy="42" r="2.4" fill="#fbbf24"/>`,
};
const wpIcon = (c, mm, daily) => `<svg class="wi" viewBox="0 0 64 64" style="filter:drop-shadow(0 0 4px rgba(255,200,100,.3))">${(WP_BODY[c] || WP_BODY.cloudy)(wpLevel(c, mm, daily))}</svg>`;
const wpKey = (e, t) => "wp_cache:" + e + ":" + t;   // forecast cache (also filled by www/warmup.js): a re-opened pop-up shows the last forecast at once, then refreshes
// Hourly strip maths (pure, unit-tested in docs/weather_cards/test_hourly_scroll.js)
const wpDk = x => new Date(x).toDateString();   // day key, local time (DST safe)
const wpAnchor = (list, sel, now) => {   // index the strip scrolls to for a day: today = current hour - 1 (or first hour available), other day = its first hour (0:00)
  if (!list.length) return 0;
  if (sel === wpDk(now)) { const from = new Date(now).setMinutes(0, 0, 0) - 36e5; const i = list.findIndex(f => new Date(f.datetime).getTime() >= from && wpDk(f.datetime) === sel); if (i >= 0) return i; const j = list.findIndex(f => wpDk(f.datetime) === sel); return j >= 0 ? j : 0; }
  const i = list.findIndex(f => wpDk(f.datetime) === sel); return i >= 0 ? i : 0;
};
const wpIdxAt = (left, step, n) => Math.max(0, Math.min(n - 1, Math.round(left / (step || 1))));   // tile index at the left edge of the strip
if (typeof module !== "undefined") module.exports = { wpDk, wpAnchor, wpIdxAt };
const WP_MEMO = {};   // key -> {raw, o}: parse the cached forecast only when it changed
const wpGet = (e, t) => { try { const k = wpKey(e, t), raw = localStorage.getItem(k), m = WP_MEMO[k]; const o = m && m.raw === raw ? m.o : (WP_MEMO[k] = { raw, o: JSON.parse(raw) }).o; return o && Date.now() - o.t < 3 * 36e5 ? o.f : null; } catch (x) { return null; } };
class WeatherPanel extends HTMLElement {
  setConfig(c) {
    if (!c || !c.entity) throw new Error("weather-panel: entity is required");
    this._unsubF(); this._resetForecastScroll();
    this._c = c; this._f = {}; this._hk = null;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = WP_DEFS + `<style>
      :host{display:block;min-width:0;max-width:100%;box-sizing:border-box}   /* never wider than its cell: the forecast strip scrolls inside (a pop-up was 430 px in a 390 px screen) */
      .top{display:flex;align-items:center;gap:14px;padding:4px 4px 12px}
      .top svg.wi{width:54px;height:54px;flex:none}.top .tm{font-size:34px;font-weight:600;line-height:1}.top small{display:block;opacity:.65;font-size:13px;margin-top:4px}
      .at{display:flex;flex-wrap:wrap;gap:6px 18px;padding:0 4px 12px;font-size:13px;opacity:.8}
      .lb{font-weight:600;font-size:13px;opacity:.7;padding:4px 4px 6px}
      .st{display:flex;gap:8px;overflow-x:auto;padding:2px 4px 6px;scrollbar-width:none;overscroll-behavior-x:contain;touch-action:pan-x pan-y}.st::-webkit-scrollbar{display:none}
      .i[data-day]{cursor:pointer}.i.sel{background:rgba(96,165,250,.28)}.i{flex:none;width:68px;padding:10px 4px;border-radius:16px;background:rgba(127,127,127,.1);text-align:center;font-size:13px}
      .i svg.wi{width:34px;height:34px;display:block;margin:6px auto}.i ha-icon{--mdc-icon-size:28px;display:block;margin:6px auto}.i .d{font-weight:600}.i .l{opacity:.55}.i .p{font-size:11px;color:#60a5fa;min-height:14px}.i .s{font-size:11px;opacity:.55}.i .w{font-size:12px;line-height:14px;margin-top:4px;white-space:nowrap;display:flex;align-items:center;justify-content:center;gap:3px}.i .w ha-icon{--mdc-icon-size:13px;display:flex;margin:0;color:#93c5fd}.i .wc{font-size:10px;opacity:.55}
    </style><div class="top"></div><div class="at"></div><div class="fc"></div>`;
    this._ty = null; this._day = null; this._sub();
    if (this._wired) return;
    this._wired = true;
    this.shadowRoot.addEventListener("click", e => { const i = e.target.closest && e.target.closest(".i[data-day]"); if (!i) return; this._day = i.dataset.day; this._goDay(true); });
    this.shadowRoot.addEventListener("scroll", e => { const h = e.target; if (h && h.matches && h.matches('.st[data-t="daily"]')) { if (!this._dprog) this._du = Date.now(); return; } if (!h || !h.matches || !h.matches('.st[data-t="hourly"]')) return; if (this._prog) { clearTimeout(this._pt); this._pt = setTimeout(() => { this._prog = false; }, 150); return; } if (this._rt) return; this._rt = setTimeout(() => { this._rt = 0; this._follow(h); }, 120); }, { capture: true, passive: true });
    const touch = e => { if (e.target.closest && e.target.closest('.st[data-t="daily"]')) this._du = Date.now(); }; this.shadowRoot.addEventListener("touchstart", touch, { passive: true }); this.shadowRoot.addEventListener("wheel", touch, { passive: true });
  }
  set hass(h) {
    const changed = this._hass?.connection !== h?.connection;
    if (changed) {
      this._unsubF(); this._resetForecastScroll();
      this._f = {}; this._retryAt = 0;
    }
    this._hass = h;
    if (changed || this._types().join() !== this._ty || (this._retryAt && Date.now() >= this._retryAt)) this._sub();
    this._head();
  }
  connectedCallback() { this._sub(); }
  disconnectedCallback() { this._unsubF(); this._resetForecastScroll(); }
  _resetForecastScroll() {
    for (const timer of [this._pt, this._rt, this._dt]) clearTimeout(timer);
    this._pt = this._rt = this._dt = this._du = this._anch = 0;
    this._prog = this._dprog = false;
    this._day = this._k = null;
  }
  _unsubF() { for (const t in this._u) this._u[t].then(u => u()).catch(() => {}); this._u = {}; }
  _types() { const s = this._hass?.states[this._c?.entity], f = (s && s.attributes.supported_features) || 0, t = []; if (f & 1) t.push("daily"); if (f & 2) t.push("hourly"); if (!t.length && f & 4) t.push("twice_daily"); return t.length ? t : ["daily"]; }
  _sub() {
    const h = this._hass; if (!this._c || !h?.connection?.subscribeMessage || !this.isConnected) return;
    const ty = this._types(), k = ty.join();
    if (this._ty !== k) { this._unsubF(); this._resetForecastScroll(); this._ty = k; this._build(ty); }
    this._retryAt = 0;
    for (const t of ty) {
      if (this._u[t]) continue;
      if (!this._f[t]) this._f[t] = wpGet(this._c.entity, t);
      const entity = this._c.entity;
      const sub = h.connection.subscribeMessage(m => {
        if (this._u[t] !== sub || this._c.entity !== entity) return;
        this._f[t] = m?.forecast || [];
        try { localStorage.setItem(wpKey(entity, t), JSON.stringify({ t: Date.now(), f: this._f[t] })); } catch (x) {}
        this._draw(t);
      }, { type: "weather/subscribe_forecast", forecast_type: t, entity_id: entity });
      this._u[t] = sub;
      sub.catch(() => { if (this._u[t] === sub) { delete this._u[t]; this._retryAt = Date.now() + 15000; } });
      this._draw(t);
    }
  }
  _graph(list, k, pu, loc, h12, start) {   // 24 h graph from `start` (today: the current hour, so 24 h ahead; other days: 00:00): wind (bars, gusts lighter) + rain (line, right axis)
    const g = this.shadowRoot.querySelector(".gr"); if (!g) return; if (!list.length) { g.innerHTML = ""; return; }
    const W = 340, H = 130, L = 26, R = 26, T = 14, B = 18, sl = (W - L - R) / 24, hx = f => Math.round((new Date(f.datetime) - start) / 36e5), X = h => L + (h + .5) * sl;
    const w = list.map(f => f.wind_speed != null ? f.wind_speed * k : null), gu = list.map(f => f.wind_gust_speed != null ? f.wind_gust_speed * k : null), rn = list.map(f => +f.precipitation || 0);
    const mw = Math.max(10, Math.ceil(Math.max(0, ...w.concat(gu).filter(v => v != null)) / 10) * 10), mr = Math.max(2, Math.ceil(Math.max(0, ...rn))), yw = v => T + (H - T - B) * (1 - v / mw), yr = v => T + (H - T - B) * (1 - v / mr);
    const WS = [[0, [147, 197, 253]], [10, [59, 130, 246]], [18, [74, 222, 128]], [28, [251, 146, 60]], [40, [239, 68, 68]], [50, [147, 51, 234]], [70, [217, 70, 239]], [90, [255, 214, 245]]];   // wind colour scale (km/h): light blue -> blue at 10 -> green at 18 -> orange at 28 -> red at 40 -> purple at 50 -> magenta at 70 -> pale pink-white from 90 (storm)
    const sc = (S, v) => { v = Math.max(0, v); for (let j = 1; j < S.length; j++) if (v <= S[j][0] || j === S.length - 1) { const a = S[j - 1], b = S[j], t = Math.min(1, (v - a[0]) / (b[0] - a[0])); return "rgb(" + a[1].map((c, n) => Math.round(c + (b[1][n] - c) * t)).join(",") + ")"; } }, wc = v => sc(WS, v);
    const RS = [[0, [248, 250, 252]], [0.5, [125, 235, 250]], [2.5, [6, 182, 212]], [6, [129, 140, 248]]], rc = v => sc(RS, v);   // rain colour scale (mm/h): white drizzle -> aqua -> cyan -> indigo for heavy rain
    const gd = `<defs><linearGradient id="wg" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${yw(0)}" y2="${yw(mw)}">${WS.filter(x => x[0] < mw).map(x => `<stop offset="${x[0] / mw}" stop-color="${wc(x[0])}"/>`).join("")}<stop offset="1" stop-color="${wc(mw)}"/></linearGradient><pattern id="gp" width="2" height="2" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="#fff"/><rect x="1" y="1" width="1" height="1" fill="#fff"/></pattern><mask id="gm" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="url(#gp)"/></mask></defs>`;   // gusts: same colours, dotted checkerboard (mask) so they differ from the solid wind bars; one gradient over the whole axis: each bar shows the part of the scale up to its own speed
    const tx = (x, y, t, a) => `<text x="${x}" y="${y}" font-size="9" fill="currentColor" opacity=".6" text-anchor="${a}">${t}</text>`;
    let o = `<line x1="${L}" x2="${W - R}" y1="${yw(0)}" y2="${yw(0)}" stroke="currentColor" opacity=".25"/><line x1="${L}" x2="${W - R}" y1="${yw(mw)}" y2="${yw(mw)}" stroke="currentColor" opacity=".12"/>`;
    list.forEach((f, i) => { const h = hx(f), x = X(h) - sl * .32; if (gu[i] != null) o += `<rect x="${x}" y="${yw(gu[i])}" width="${sl * .64}" height="${yw(0) - yw(gu[i])}" fill="url(#wg)" mask="url(#gm)"/>`; if (w[i] != null) o += `<rect x="${x}" y="${yw(w[i])}" width="${sl * .64}" height="${yw(0) - yw(w[i])}" fill="url(#wg)" rx="1.5"/>`; });
    const pts = list.map((f, i) => [X(hx(f)), yr(rn[i])]);   // rain: smooth monotone curve (never dips below the baseline) + soft area under it
    const sm = (() => { const n = pts.length; if (n < 3) return "M" + pts.map(p => p.join(",")).join("L"); const dx = [], m = [], t = []; for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / (dx[i] || 1); } t[0] = m[0]; t[n - 1] = m[n - 2]; for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2; for (let i = 0; i < n - 1; i++) { if (m[i] === 0) { t[i] = t[i + 1] = 0; continue; } const a = t[i] / m[i], c = t[i + 1] / m[i], h = Math.hypot(a, c); if (h > 3) { t[i] = 3 * a / h * m[i]; t[i + 1] = 3 * c / h * m[i]; } } let d = "M" + pts[0].join(","); for (let i = 0; i < n - 1; i++) d += `C${pts[i][0] + dx[i] / 3},${pts[i][1] + t[i] * dx[i] / 3} ${pts[i + 1][0] - dx[i] / 3},${pts[i + 1][1] - t[i + 1] * dx[i] / 3} ${pts[i + 1][0]},${pts[i + 1][1]}`; return d; })();
    const RC = "#f8fafc";   // rain area fill; the line itself takes its colour from the rain scale (gradient over the right axis), with a dark halo so it stays readable over the bars
    if (pts.length) o += `<defs><linearGradient id="wrg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${RC}" stop-opacity=".3"/><stop offset="1" stop-color="${RC}" stop-opacity="0"/></linearGradient><linearGradient id="wrl" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${yr(0)}" y2="${yr(mr)}">${RS.filter(x => x[0] < mr).map(x => `<stop offset="${x[0] / mr}" stop-color="${rc(x[0])}"/>`).join("")}<stop offset="1" stop-color="${rc(mr)}"/></linearGradient></defs><path d="${sm}L${pts[pts.length - 1][0]},${yr(0)}L${pts[0][0]},${yr(0)}Z" fill="url(#wrg)"/><path d="${sm}" fill="none" stroke="rgba(0,0,0,.55)" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/><path d="${sm}" fill="none" stroke="url(#wrl)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` + list.map((f, i) => rn[i] > 0 ? `<circle cx="${pts[i][0]}" cy="${pts[i][1]}" r="2.4" fill="${rc(rn[i])}" stroke="rgba(0,0,0,.55)" stroke-width="1.2"/>` : "").join("");
    for (let h = 0; h < 24; h += 3) o += tx(X(h), H - 4, new Date(start + h * 36e5).toLocaleTimeString(loc, { hour: "numeric", ...h12 }), "middle");
    o += tx(L - 4, yw(mw) + 3, mw, "end") + tx(L - 4, yw(0) + 3, 0, "end") + tx(W - R + 4, yr(mr) + 3, mr, "start") + tx(W - R + 4, yr(0) + 3, 0, "start") + tx(L - 4, T - 5, "km/h", "end") + tx(W - R + 4, T - 5, pu, "start");
    g.innerHTML = `<div class="lb">Wind <span style="color:rgb(147,197,253)">▮</span><span style="color:rgb(59,130,246)">▮</span><span style="color:rgb(74,222,128)">▮</span><span style="color:rgb(251,146,60)">▮</span><span style="color:rgb(239,68,68)">▮</span><span style="color:rgb(147,51,234)">▮</span><span style="color:rgb(217,70,239)">▮</span><span style="color:rgb(255,214,245)">▮</span> and rain <span style="color:rgb(248,250,252)">━</span><span style="color:rgb(125,235,250)">━</span><span style="color:rgb(6,182,212)">━</span><span style="color:rgb(129,140,248)">━</span></div><svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block">${gd}${o}</svg>`;
  }
  _build(ty) {   // one labelled strip per forecast type, in order
    const L = { daily: "Daily", hourly: "Hourly", twice_daily: "Twice daily" };
    this.shadowRoot.querySelector(".fc").innerHTML = ty.map(t => `<div class="lb" data-l="${t}">${L[t]}</div><div class="st" data-t="${t}"></div>${t === "hourly" ? `<div class="gr"></div>` : ""}`).join("");
  }
  _head() {
    const r = this.shadowRoot; if (!r) return;
    const s = this._hass?.states[this._c?.entity];
    if (!s) {
      if (this._hk) { r.querySelector(".top").textContent = ""; r.querySelector(".at").textContent = ""; this._hk = null; }
      return;
    }
    const a = s.attributes, u = this._hass.config?.unit_system || {};
    const st = this._hass.formatEntityState ? this._hass.formatEntityState(s) : s.state, tu = a.temperature_unit || u.temperature || "°C";
    const icon = wpIcon(s.state, this._f.hourly?.[0]?.precipitation);
    const it = [["water-percent", a.humidity, "%"], ["gauge", a.pressure, " " + (a.pressure_unit || "hPa")], ["weather-windy", a.wind_speed, " " + (a.wind_speed_unit || "km/h")], ["eye-outline", a.visibility, " " + (a.visibility_unit || "km")], ["cloud-outline", a.cloud_coverage, "%"]].filter(x => x[1] != null);
    const key = JSON.stringify([icon, a.temperature, tu, st, it]); if (key === this._hk) return; this._hk = key;
    r.querySelector(".top").innerHTML = `${icon}<div><div class="tm">${a.temperature != null ? Math.round(a.temperature * 10) / 10 + tu : ""}</div><small>${st}</small></div>`;
    r.querySelector(".at").innerHTML = it.map(x => `<span><ha-icon icon="mdi:${x[0]}" style="--mdc-icon-size:16px"></ha-icon> ${Math.round(x[1] * 10) / 10}${x[2]}</span>`).join("");
  }
  _draw(t) {
    this._head(); const el = this.shadowRoot && this.shadowRoot.querySelector('.st[data-t="' + t + '"]'); if (!el) return;
    const hr = t === "hourly", loc = (this._hass && this._hass.locale && this._hass.locale.language) || undefined, f0 = this._f[t];
    if (!f0) { el.innerHTML = `<div style="padding:18px;opacity:.6">Loading…</div>`; return; }
    const dk = x => new Date(x).toDateString(), sel = this._day || dk(Date.now()), list = f0;   // hourly: all hours in one strip; the selected day follows the scroll
    const lb = this.shadowRoot.querySelector('.lb[data-l="' + t + '"]'); if (lb) lb.textContent = t === "daily" ? "Daily · tap a day for its hours" : t !== "hourly" ? "Twice daily" : "Hourly · " + (sel === dk(Date.now()) ? "today" : new Date(sel).toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "short" }));
    if (hr && !list.length) { el.innerHTML = `<div style="padding:18px;opacity:.6">No hourly data</div>`; return; }
    const keep = hr ? el.scrollLeft : 0;
    const wu = ((this._hass.states[this._c.entity] || {}).attributes || {}).wind_speed_unit || "km/h", k = { "m/s": 3.6, mph: 1.609344, "kn": 1.852, "ft/s": 1.09728, "km/h": 1 }[wu] || 1, C = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];   // wind in km/h, arrow points where the wind goes (bearing = where it comes from)
    const pu = ((this._hass.states[this._c.entity] || {}).attributes || {}).precipitation_unit || "mm";
    const tf = this._hass.locale && this._hass.locale.time_format, h12 = tf === "12" ? { hour12: true } : tf === "24" ? { hour12: false, hourCycle: "h23" } : {};   // follow the HA profile 12/24 h setting
    el.innerHTML = list.map(f => {
      const wind = f.wind_speed != null ? `<div class="w">${f.wind_bearing != null && !isNaN(f.wind_bearing) ? `<ha-icon icon="mdi:navigation" style="transform:rotate(${Math.round(+f.wind_bearing) + 180}deg)"></ha-icon>` : ""}${Math.round(f.wind_speed * k)}${f.wind_gust_speed != null ? "/" + Math.round(f.wind_gust_speed * k) : ""}</div><div class="wc">${f.wind_bearing != null && !isNaN(f.wind_bearing) ? C[Math.round(+f.wind_bearing / 45) % 8] + " " : ""}km/h</div>` : "";
      const d = new Date(f.datetime), tu = "°", pr = f.precipitation != null && +f.precipitation > 0 ? Math.round(f.precipitation * 10) / 10 + " " + pu : f.precipitation_probability ? f.precipitation_probability + "%" : f.precipitation != null ? `<span style="opacity:.4">0 ${pu}</span>` : "";
      const top = hr ? d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit", ...h12 }) : d.toLocaleDateString(loc, { weekday: "short" }), sub = hr ? d.toLocaleDateString(loc, { weekday: "short" }) : d.toLocaleDateString(loc, { day: "numeric", month: "short" });
      return `<div class="i${!hr && dk(f.datetime) === sel ? " sel" : ""}"${!hr && this._types().includes("hourly") ? ` data-day="${dk(f.datetime)}"` : ""}><div class="d">${top}</div><div class="s">${sub}</div>${wpIcon(f.condition, f.precipitation, !hr)}<div class="d">${f.temperature != null ? Math.round(f.temperature) + tu : ""}</div>${f.templow != null ? `<div class="l">${Math.round(f.templow) + tu}</div>` : ""}${wind}<div class="p">${pr}</div></div>`;
    }).join("");
    if (hr) { this._k = { k, pu, loc, h12 }; this._graphDay(); if (this._anch) el.scrollLeft = keep; else { this._anch = 1; this._goDay(false); } }
  }
  _graphDay() {   // 24 h graph from the first visible hour of the selected day
    const f0 = this._f.hourly, g = this._k; if (!f0 || !g) return; const sel = this._day || wpDk(Date.now()), i = wpAnchor(f0, sel, Date.now());
    const lb = this.shadowRoot.querySelector('.lb[data-l="hourly"]'); if (lb) lb.textContent = "Hourly · " + (sel === wpDk(Date.now()) ? "today" : new Date(sel).toLocaleDateString(g.loc, { weekday: "long", day: "numeric", month: "short" }));
    const day0 = f0[i] ? new Date(f0[i].datetime).getTime() : Date.now(); this._graph(f0.filter(f => { const t = new Date(f.datetime).getTime(); return t >= day0 && t < day0 + 864e5; }), g.k, g.pu, g.loc, g.h12, day0);
  }
  _goDay(smooth) {   // a day was chosen: refresh the day strip and move the hourly strip to that day's anchor
    this._draw("daily"); this._graphDay(); const h = this.shadowRoot.querySelector('.st[data-t="hourly"]'), f0 = this._f.hourly; if (!h || !f0 || !h.children.length) return;
    const t = h.children[wpAnchor(f0, this._day || wpDk(Date.now()), Date.now())]; if (!t) return;
    this._prog = true; clearTimeout(this._pt); this._pt = setTimeout(() => { this._prog = false; }, smooth ? 900 : 200);
    if (smooth && h.scrollTo) h.scrollTo({ left: t.offsetLeft - h.children[0].offsetLeft, behavior: "smooth" }); else h.scrollLeft = t.offsetLeft - h.children[0].offsetLeft;
  }
  _follow(h) {   // scrolling: the day of the first visible hour becomes the selected day
    const f0 = this._f.hourly, c = h.children; if (!h.isConnected || !f0?.length || c.length < 2) return; const i = wpIdxAt(h.scrollLeft, c[1].offsetLeft - c[0].offsetLeft, f0.length), d = wpDk(f0[i].datetime);
    if (d === (this._day || wpDk(Date.now()))) return; this._day = d; this._draw("daily"); this._graphDay(); this._keepDay();
  }
  _keepDay() {   // day changed by hourly scroll: bring the selected day chip into view (not while the user works the day strip)
    if (Date.now() - (this._du || 0) < 1000) return; const r = this.shadowRoot, d = r.querySelector('.st[data-t="daily"]'), c = d && d.querySelector(".i.sel"); if (!c) return;
    const l = c.offsetLeft - d.children[0].offsetLeft, to = Math.max(0, Math.min(l - (d.clientWidth - c.offsetWidth) / 2, d.scrollWidth - d.clientWidth)); if (Math.abs(to - d.scrollLeft) < 2) return;
    this._dprog = true; clearTimeout(this._dt); this._dt = setTimeout(() => { this._dprog = false; }, 700); if (d.scrollTo) d.scrollTo({ left: to, behavior: "smooth" }); else d.scrollLeft = to;
  }
  getCardSize() { return 5; }
  getGridOptions() { return { columns: 12, rows: "auto" }; }
}
if (!customElements.get("weather-panel")) customElements.define("weather-panel", WeatherPanel);

// custom:weather-icon: a tile that shows only the current-condition icon (no circle). Config: entity (weather.*), tap_action (default: more-info). Sized like a 1-row tile.
class WeatherIcon extends HTMLElement {
  setConfig(c) {
    if (!c || !c.entity) throw new Error("weather-icon: entity is required");
    this._c = c;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = WP_DEFS + `<style>:host{display:block;height:100%}ha-card{height:100%;min-height:56px;display:flex;align-items:center;justify-content:center;cursor:pointer;overflow:hidden}svg.wi{width:44px;height:44px;display:block}.wb{position:relative;display:block}.bd{position:absolute;top:-3px;right:-5px;width:16px;height:16px;border-radius:50%;background:var(--red-color,#f44336);box-shadow:0 0 0 1.5px var(--ha-card-background,var(--card-background-color,#fff));display:flex;align-items:center;justify-content:center}.bd svg{width:11px;height:11px;fill:#fff}</style><ha-card></ha-card>`;
    this.shadowRoot.querySelector("ha-card").addEventListener("click", () => this.dispatchEvent(new CustomEvent("hass-action", { bubbles: true, composed: true, detail: { config: { entity: c.entity, tap_action: c.tap_action || { action: "more-info" } }, action: "tap" } })));
  }
  set hass(h) {
    const s = h.states[this._c.entity]; if (!s) return;
    if (s.state !== this._st || !this._mt || Date.now() - this._mt > 60000) { this._st = s.state; this._mt = Date.now(); this._mm = ((wpGet(this._c.entity, "hourly") || [])[0] || {}).precipitation; }   // rain amount: at most once a minute (hass updates many times a second)
    const al = (this._c.alerts || []).some(e => { const a = h.states[e]; return !!a && (a.state === "on" || parseFloat(a.state) > 0); });   // a weather warning is active (config alerts: binary sensors / warning counts)
    const mm = this._mm, key = s.state + "|" + mm + "|" + al;
    if (key === this._k) return; this._k = key;
    this.shadowRoot.querySelector("ha-card").innerHTML = al ? `<span class="wb">${wpIcon(s.state, mm)}<span class="bd"><svg viewBox="0 0 24 24"><path d="M13 14H11V9H13M13 18H11V16H13M1 21H23L12 2L1 21Z"/></svg></span></span>` : wpIcon(s.state, mm);
  }
  getCardSize() { return 1; }
}
if (!customElements.get("weather-icon")) customElements.define("weather-icon", WeatherIcon);
