// ble-map: live network-style map of how every BLE scanner sees a phone (Bermuda distance sensors), like the Zigbee maps.
// custom:ble-map  config: phones: [{ prefix: "sensor.private_ble_device_abc123", name: "Alex", room: "sensor.alex_room_smoothed",
//                                     fp: "sensor.alex_room_fingerprint" }]
// Phone in the middle; one node per scanner, further away = further from the phone (log scale), line label = metres,
// node colour = the scanner's floor, faded/dashed = no fresh reading. Updates at most once a second.
const FLOOR_COL = { ground_floor: "#4fc3f7", first_floor: "#ffb74d", second_floor: "#ba68c8", attic: "#90a4ae" };
class BleMap extends HTMLElement {
  setConfig(c) { this._c = c; this._p = 0; if (!this._z) { this._z = { s: 1, px: 0, py: 0 }; this._gestures(); } }
  // Pinch = zoom, one finger = pan (when zoomed), double tap = reset. Listeners live on the host (the shadow DOM is redrawn every second).
  _gestures() {
    let g = null, last = 0;
    const svg = () => this.shadowRoot && this.shadowRoot.querySelector("svg");
    const d2 = t => Math.hypot(t[1].clientX - t[0].clientX, t[1].clientY - t[0].clientY);
    this.addEventListener("touchstart", e => {
      const z = this._z, t = e.touches;
      if (t.length === 2) g = { m: "pinch", d: d2(t), s: z.s };
      else if (t.length === 1) {
        if (Date.now() - last < 300) { z.s = 1; z.px = 0; z.py = 0; this._apply(); }
        last = Date.now(); g = { m: "pan", x: t[0].clientX, y: t[0].clientY };
      }
    }, { passive: true });
    this.addEventListener("touchmove", e => {
      const z = this._z, t = e.touches, sv = svg(); if (!g || !sv) return;
      if (g.m === "pinch" && t.length === 2) { z.s = Math.max(1, Math.min(6, g.s * d2(t) / g.d)); e.preventDefault(); }
      else if (g.m === "pan" && t.length === 1 && z.s > 1) {
        const r = sv.getBoundingClientRect(), k = (this._W / z.s) / r.width;
        z.px -= (t[0].clientX - g.x) * k; z.py -= (t[0].clientY - g.y) * k; g.x = t[0].clientX; g.y = t[0].clientY; e.preventDefault();
      } else return;
      this._apply();
    }, { passive: false });
    this.addEventListener("touchend", e => { if (e.touches.length === 1) g = { m: "pan", x: e.touches[0].clientX, y: e.touches[0].clientY }; else if (!e.touches.length) g = null; }, { passive: true });
  }
  _apply() {
    const sv = this.shadowRoot && this.shadowRoot.querySelector("svg"), z = this._z, W = this._W, H = this._H; if (!sv) return;
    const w = W / z.s, h = H / z.s, mx = (W - w) / 2, my = (H - h) / 2;
    z.px = Math.max(-mx, Math.min(mx, z.px)); z.py = Math.max(-my, Math.min(my, z.py));   // keep the view inside the map
    sv.setAttribute("viewBox", `${mx + z.px} ${my + z.py} ${w} ${h}`);
  }
  getCardSize() { return 8; }
  getGridOptions() { return { columns: 12, rows: "auto" }; }
  set hass(h) {
    this._h = h;
    const now = Date.now();
    if (now - this._p < 1000) { clearTimeout(this._t); this._t = setTimeout(() => this.hass = this._h, 1000 - (now - this._p)); return; }
    this._p = now; this._render();
  }
  _scannerInfo(name) {   // area + floor of the scanner device with this name
    const h = this._h; this._si = this._si || {};
    if (this._si[name]) return this._si[name];
    const dev = Object.values(h.devices || {}).find(d => (d.name_by_user || d.name) === name && d.area_id);
    const area = dev && h.areas[dev.area_id];
    return (this._si[name] = { area: area ? area.name : "?", floor: area ? area.floor_id : "" });
  }
  _render() {
    const h = this._h, ph = (this._c.phones || [])[0];
    if (!h || !ph) return;
    const pre = ph.prefix + "_distance_to_";
    const sc = Object.keys(h.states).filter(e => e.startsWith(pre)).map(e => {
      const s = h.states[e], name = (s.attributes.friendly_name || e).replace(/^.*Distance to /, "");
      const label = name.replace(/-/g, " ").replace(/ Controller/i, "").replace(/ Led /i, " LED ");
      const d = parseFloat(s.state), age = (Date.now() - new Date(s.last_updated)) / 1000;
      return { e, name, label, d: isNaN(d) ? null : d, age, ...this._scannerInfo(name) };
    });
    const order = Object.keys(FLOOR_COL);
    sc.sort((a, b) => (order.indexOf(a.floor) - order.indexOf(b.floor)) || a.area.localeCompare(b.area) || a.name.localeCompare(b.name));
    const H = 380, land = innerWidth > innerHeight, W = land ? Math.round(H * Math.max(560 / 380, (innerWidth - 40) / Math.max(200, innerHeight - 110))) : 560;   // landscape: wider canvas = full screen width
    const kx = W / H / (560 / 380), cx = W / 2, cy = H / 2, R = 150; this._W = W; this._H = H;
    const rad = d => d == null ? R : Math.min(R, 38 + (R - 38) * Math.log(1 + d) / Math.log(1 + 25));   // 0 m -> 38 px, 25 m -> rim
    const room = ph.room ? (h.states[ph.room] || {}).state : "";
    const fp = ph.fp ? h.states[ph.fp] : null;
    let lines = "", nodes = "";
    sc.forEach((s, i) => {
      const a = -Math.PI / 2 + i * 2 * Math.PI / sc.length, r = rad(s.d);
      const x = cx + kx * r * Math.cos(a), y = cy + r * Math.sin(a), col = FLOOR_COL[s.floor] || "#aaa";
      const live = s.d != null && s.age < 60, near = s.d != null && s.d < 4, inRoom = s.area === room;
      lines += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${live ? col : "#666"}" stroke-opacity="${live ? (near ? .9 : .45) : .25}" stroke-width="${near ? 2.5 : 1.3}" ${live ? "" : 'stroke-dasharray="4 4"'}/>`;
      if (s.d != null) lines += `<text x="${(cx + (x - cx) * .55).toFixed(1)}" y="${(cy + (y - cy) * .55 - 3).toFixed(1)}" fill="var(--primary-text-color)" font-size="12" text-anchor="middle" paint-order="stroke" stroke="var(--card-background-color, #1c1c1e)" stroke-width="3">${s.d.toFixed(1)} m</text>`;
      const lx = x + (x >= cx ? 11 : -11), anc = x >= cx ? "start" : "end";
      nodes += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${inRoom ? 9 : 7}" fill="${live ? col : "#555"}" stroke="${inRoom ? "var(--primary-text-color)" : "none"}" stroke-width="2"/>` +
        `<text x="${lx.toFixed(1)}" y="${(y - 1).toFixed(1)}" fill="${live ? "var(--primary-text-color)" : "var(--secondary-text-color)"}" font-size="13" font-weight="600" text-anchor="${anc}">${s.label}</text>` +
        `<text x="${lx.toFixed(1)}" y="${(y + 13).toFixed(1)}" fill="var(--secondary-text-color)" font-size="11" text-anchor="${anc}">${s.area} · ${s.age < 1 ? "now" : Math.round(s.age) + " s"}</text>`;
    });
    const top = fp ? (fp.attributes.top3 || []).join(" · ") : "";
    const fm = fp ? fp.attributes.floor_margin : null;
    const legend = order.map(f => `<span style="color:${FLOOR_COL[f]}">●</span> ${f.replace("_", " ")}`).join("&nbsp;&nbsp;");
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<ha-card style="padding:12px 10px 8px">
      <div style="display:flex;justify-content:space-between;align-items:baseline;padding:0 6px">
        <div style="font:600 17px system-ui">${ph.name || "Phone"}: ${room || "?"}</div>
        <div style="font:12px system-ui;color:var(--secondary-text-color)">${fm != null ? "floor margin " + fm : ""}</div></div>
      <div style="font:12px system-ui;color:var(--secondary-text-color);padding:2px 6px 0">fingerprint: ${top || "-"}</div>
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;${land ? "max-height:calc(100dvh - 110px);" : ""}display:block;touch-action:none">
        <ellipse cx="${cx}" cy="${cy}" rx="${kx * rad(3)}" ry="${rad(3)}" fill="none" stroke="rgba(127,127,127,.5)" stroke-dasharray="2 4"/>
        <ellipse cx="${cx}" cy="${cy}" rx="${kx * rad(10)}" ry="${rad(10)}" fill="none" stroke="rgba(127,127,127,.35)" stroke-dasharray="2 4"/>
        <text x="${cx + 3}" y="${cy - rad(3) - 3}" fill="var(--secondary-text-color)" font-size="9">3 m</text><text x="${cx + 3}" y="${cy - rad(10) - 3}" fill="var(--secondary-text-color)" font-size="9">10 m</text>
        ${lines}${nodes}
        <circle cx="${cx}" cy="${cy}" r="15" fill="#2196f3"/><text x="${cx}" y="${cy + 4}" fill="#fff" font-size="12" font-weight="700" text-anchor="middle">📱</text>
      </svg>
      <div style="font:11px system-ui;color:var(--secondary-text-color);text-align:center">${legend}&nbsp;&nbsp;· white ring = scanner in the detected room · dashed = no reading</div>
    </ha-card>`;
    this._apply();
  }
}
customElements.define("ble-map", BleMap);
