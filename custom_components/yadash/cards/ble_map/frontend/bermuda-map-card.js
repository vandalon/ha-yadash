// bermuda-map-card: floor-plan style map of every Bluetooth station (Bermuda scanner) and the BLE devices Bermuda tracks.
// custom:bermuda-map-card
//   title: <text>          card title (empty = none)
//   entities: [..]         tracked devices: any Bermuda / Private BLE tracker entity (device_tracker.x or sensor.x). Empty = every Bermuda device that has a "nearest scanner" sensor.
//   columns: 3             rooms per row (1-6)
//   hide_unused: false     true = hide stations that no tracked device hears
//   floors: [{name, image}]  floor-plan pictures (a URL such as /local/plan.png, or an image/camera entity). With floors the card draws on the picture instead of the schematic.
//   positions: {<station name>: {f: <floor name>, x: %, y: %}}  where each station sits on its picture; set with the drag-and-drop placer in the editor
//   max_age: 0             seconds after which a reading counts as stale (0 = never; Bermuda already sets "unknown" when a station loses a device)
// Floors are stacked (highest on top), rooms are tiles, stations are rows inside their room (the room of the station's HA device).
// A device marker sits in the room Bermuda reports; a ring on a station = the nearest station of that device. Tap a device chip to show its distance to every station.
(() => {
  const COLORS = ["#2196f3", "#ff9800", "#4caf50", "#e91e63", "#9c27b0", "#00bcd4", "#ffc107", "#795548"];
  const W = 600, PAD = 8, GAP = 8, ROW = 17, HEAD = 30;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const eid = e => (typeof e === "string" ? e : e && e.entity);
  const baseOf = id => id.split(".")[1].replace(/_bermuda_tracker$/, "").replace(/_(nearest_scanner|area|floor|distance|estimated_distance)$/, "");
  const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

  const imgSrc = (h, v) => (/^(image|camera)\./.test(v) ? (h.states[v] && h.states[v].attributes.entity_picture) || "" : v || "");
  const stationNames = (h, bases) => {   // names of every station any of these devices has a distance sensor for
    const out = new Set();
    Object.keys(h.states).filter(e => e.startsWith("sensor.") && e.includes("_distance_to_")).forEach(e => {
      if (bases.some(b => e.startsWith("sensor." + b + "_distance_to_"))) out.add((h.states[e].attributes.friendly_name || e).replace(/^.*?Distance to /i, ""));
    });
    return out;
  };
  const autoBases = h => [...new Set(Object.keys(h.states).filter(e => e.startsWith("sensor.") && e.endsWith("_nearest_scanner")).map(baseOf))];
  const CSS = `
    ha-card{padding:12px 10px 8px}.t{font:600 17px system-ui;padding:0 6px 6px}
    .c,.f{display:flex;flex-wrap:wrap;gap:6px;padding:0 6px 6px}
    button{font:500 13px system-ui;border:1px solid rgba(127,127,127,.4);background:none;color:var(--primary-text-color);border-radius:999px;padding:5px 10px;cursor:pointer;display:flex;align-items:center;gap:6px}
    button.on{background:rgba(127,127,127,.2);border-color:var(--primary-text-color)}button i{width:10px;height:10px;border-radius:50%}button span{opacity:.6;font-weight:400}
    .l{font:11px system-ui;color:var(--secondary-text-color);text-align:center;padding-top:4px}
    .m{position:relative;line-height:0}.m img{width:100%;height:auto;display:block;-webkit-user-drag:none;user-select:none}.o{position:absolute;inset:0}
    .s{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;font:600 10px/1.15 system-ui;color:var(--primary-text-color);text-align:center;pointer-events:none;text-shadow:0 0 3px var(--card-background-color,#fff),0 0 3px var(--card-background-color,#fff)}
    .s i{width:9px;height:9px;border-radius:50%;border:1.5px solid var(--secondary-text-color);background:transparent;display:block}.s i.h{background:var(--primary-text-color)}
    .s u{text-decoration:none;font-weight:700}
    .dv{position:absolute;transform:translate(-50%,-50%);width:24px;height:24px;border-radius:50%;color:#fff;font:700 12px/24px system-ui;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.4);cursor:pointer;transition:left .8s,top .8s}`;

  class BermudaMapCard extends HTMLElement {
    setConfig(c) { this._c = { ...c }; this._p = 0; if (this._root) this._render(); }
    static getConfigElement() { return document.createElement("bermuda-map-card-editor"); }
    static getStubConfig() { return {}; }
    getCardSize() { return 8; }
    getGridOptions() { return { columns: 12, rows: "auto" }; }
    set hass(h) {
      this._h = h;
      const now = Date.now();
      if (now - this._p < 1000) { clearTimeout(this._t); this._t = setTimeout(() => { this.hass = this._h; }, 1000 - (now - this._p)); return; }   // at most 1 update a second
      this._p = now; this._render();
    }
    _stationInfo(name) {   // room + floor of the HA device with this name
      const h = this._h; this._si = this._si || {};
      if (this._si[name]) return this._si[name];
      const dev = Object.values(h.devices || {}).find(d => (d.name_by_user || d.name) === name && d.area_id);
      const area = dev && (h.areas || {})[dev.area_id];
      const fl = area && area.floor_id && (h.floors || {})[area.floor_id];
      return (this._si[name] = { area: area ? area.name : "", floor: area && area.floor_id ? area.floor_id : "", floorName: fl ? fl.name : "", level: fl && fl.level != null ? fl.level : -99 });
    }
    _devices() {
      const h = this._h, st = h.states, c = this._c;
      let bases = (c.entities || []).map(eid).filter(Boolean).map(baseOf);
      if (!bases.length) bases = Object.keys(st).filter(e => e.startsWith("sensor.") && e.endsWith("_nearest_scanner")).map(baseOf);
      bases = [...new Set(bases)];
      const maxAge = Number(c.max_age) || 0, now = Date.now();
      return bases.map((b, i) => {
        const ns = st["sensor." + b + "_nearest_scanner"], ar = st["sensor." + b + "_area"], pre = "sensor." + b + "_distance_to_";
        if (!ns && !ar) return null;
        const reg = (h.entities || {})["sensor." + b + "_nearest_scanner"], dev = reg && reg.device_id && (h.devices || {})[reg.device_id];
        const name = (dev && (dev.name_by_user || dev.name)) || ((ns && ns.attributes.friendly_name) || b).replace(/ Nearest Scanner$/i, "");
        const reads = {};
        Object.keys(st).filter(e => e.startsWith(pre)).forEach(e => {
          const s = st[e], d = parseFloat(s.state);
          if (isNaN(d) || (maxAge && (now - new Date(s.last_updated)) / 1000 > maxAge)) return;
          reads[(s.attributes.friendly_name || e).replace(/^.*?Distance to /i, "")] = d;
        });
        const bad = s => !s || s === "unknown" || s === "unavailable";
        return { b, name, color: COLORS[i % COLORS.length], reads, nearest: ns && !bad(ns.state) ? ns.state : "", area: ar && !bad(ar.state) ? ar.state : "" };
      }).filter(Boolean);
    }
    _render() {
      const h = this._h; if (!h || !this._c) return;
      if (!this._root) {
        this.attachShadow({ mode: "open" });
        this._root = document.createElement("div");
        this.shadowRoot.appendChild(this._root);
        this._root.addEventListener("click", e => {
          const t = e.target.closest("[data-fl]"); if (t) { this._fl = t.dataset.fl; this._render(); return; }
          const b = e.target.closest("[data-sel]"); if (!b) return;
          this._sel = this._sel === b.dataset.sel ? null : b.dataset.sel; this._render();
        });
      }
      const devs = this._devices();
      if (!devs.length) { this._root.innerHTML = `<ha-card style="padding:16px;color:var(--secondary-text-color)">No Bermuda devices found. Pick tracked devices in the card editor.</ha-card>`; return; }
      const sel = devs.find(d => d.b === this._sel) || devs[0];
      const names = new Map([...stationNames(h, devs.map(d => d.b))].map(n => [n, 1]));
      devs.forEach(d => { Object.keys(d.reads).forEach(n => names.set(n, 1)); if (d.nearest) names.set(d.nearest, 1); });
      if (Array.isArray(this._c.floors) && this._c.floors.some(f => f && f.name && f.image)) return this._renderMap(devs, sel, [...names.keys()]);
      this._mode = "plan";
      const hide = this._c.hide_unused === true;
      const floors = new Map();   // floor key -> {label, level, rooms: Map(area -> {stations, devs})}
      const room = (info) => {
        const fk = info.floor || "_", f = floors.get(fk) || { label: info.floorName, level: info.level, rooms: new Map() };
        floors.set(fk, f);
        const ak = info.area || "";
        if (!f.rooms.has(ak)) f.rooms.set(ak, { name: info.area, st: [], dv: [] });
        return f.rooms.get(ak);
      };
      [...names.keys()].sort((a, b) => a.localeCompare(b)).forEach(n => {
        if (hide && !devs.some(d => n in d.reads || d.nearest === n)) return;
        room(this._stationInfo(n)).st.push(n);
      });
      devs.forEach(d => {   // the device sits in the room Bermuda reports, else the room of its nearest station
        let info = null;
        for (const f of floors.values()) for (const r of f.rooms.values()) if (d.area && r.name === d.area) info = { area: r.name, floor: [...floors.entries()].find(([, x]) => x === f)[0] };
        if (!info && d.nearest) { const s = this._stationInfo(d.nearest); info = { area: s.area, floor: s.floor || "_" }; }
        if (!info) info = { area: "", floor: "_" };
        const f = floors.get(info.floor) || (room({ floor: info.floor === "_" ? "" : info.floor, area: info.area, floorName: "", level: -99 }), floors.get(info.floor));
        if (!f.rooms.has(info.area)) f.rooms.set(info.area, { name: info.area, st: [], dv: [] });
        f.rooms.get(info.area).dv.push(d);
      });
      const cols0 = Math.max(1, Math.min(6, Number(this._c.columns) || 3));
      let y = PAD, svg = "";
      [...floors.values()].sort((a, b) => b.level - a.level || String(a.label).localeCompare(b.label)).forEach(f => {
        const rooms = [...f.rooms.values()].sort((a, b) => (a.name === "") - (b.name === "") || a.name.localeCompare(b.name));
        const cols = Math.min(cols0, rooms.length), tw = (W - 2 * PAD - GAP * (cols - 1)) / cols;
        svg += `<text x="${PAD}" y="${y + 11}" fill="var(--secondary-text-color)" font-size="11" font-weight="700" letter-spacing=".08em">${esc((f.label || (floors.size > 1 ? "Other" : "")).toUpperCase())}</text>`;
        if (f.label || floors.size > 1) y += 18;
        for (let i = 0; i < rooms.length; i += cols) {
          const row = rooms.slice(i, i + cols), th = Math.max(...row.map(r => HEAD + r.st.length * ROW + 8));
          row.forEach((r, j) => {
            const x = PAD + j * (tw + GAP);
            svg += `<rect x="${x}" y="${y}" width="${tw}" height="${th}" rx="8" fill="rgba(127,127,127,.10)" stroke="rgba(127,127,127,.28)"/>` +
              `<text x="${x + 10}" y="${y + 19}" fill="var(--primary-text-color)" font-size="13" font-weight="600">${esc(short(r.name || "No room", Math.floor((tw - 20 - r.dv.length * 22) / 7.5)))}</text>`;
            r.dv.forEach((d, k) => {   // device markers, top right of the room
              const cx = x + tw - 14 - k * 22, cy = y + 16, live = d.nearest !== "";
              svg += `<g data-sel="${esc(d.b)}" style="cursor:pointer"><circle cx="${cx}" cy="${cy}" r="9" fill="${d.color}" opacity="${live ? 1 : .45}" stroke="${d.b === sel.b ? "var(--primary-text-color)" : "none"}" stroke-width="2"/>` +
                `<text x="${cx}" y="${cy + 4}" fill="#fff" font-size="11" font-weight="700" text-anchor="middle">${esc((d.name.trim()[0] || "?").toUpperCase())}</text></g>`;
            });
            r.st.forEach((n, k) => {
              const sy = y + HEAD + k * ROW + 8, d = sel.reads[n], near = devs.filter(v => v.nearest === n);
              const heard = devs.some(v => n in v.reads);
              svg += `<circle cx="${x + 14}" cy="${sy}" r="4" fill="${heard ? "var(--primary-text-color)" : "none"}" fill-opacity=".75" stroke="var(--secondary-text-color)" stroke-width="1.2"/>`;
              near.forEach((v, q) => { svg += `<circle cx="${x + 14}" cy="${sy}" r="${7 + q * 3}" fill="none" stroke="${v.color}" stroke-width="2"/>`; });
              svg += `<text x="${x + 28 + near.length * 3}" y="${sy + 4}" fill="${heard ? "var(--primary-text-color)" : "var(--secondary-text-color)"}" font-size="11.5">${esc(short(n.replace(/-/g, " "), Math.floor((tw - 80) / 6.2)))}</text>`;
              if (d != null) svg += `<text x="${x + tw - 10}" y="${sy + 4}" fill="${sel.color}" font-size="11" font-weight="600" text-anchor="end">${d.toFixed(1)} m</text>`;
            });
          });
          y += th + GAP;
        }
        y += 4;
      });
      const chips = devs.map(d => `<button data-sel="${esc(d.b)}" class="${d.b === sel.b ? "on" : ""}"><i style="background:${d.color}"></i>${esc(d.name)}${d.area ? ` <span>${esc(d.area)}</span>` : ""}</button>`).join("");
      this._root.innerHTML = `<style>${CSS}</style>
        <ha-card>${this._c.title ? `<div class="t">${esc(this._c.title)}</div>` : ""}<div class="c">${chips}</div>
        <svg viewBox="0 0 ${W} ${Math.ceil(y)}" style="width:100%;height:auto;display:block">${svg}</svg>
        <div class="l">filled dot = a tracked device hears it · coloured ring = nearest station of that device · metres are for the selected device</div></ha-card>`;
    }
  }

  BermudaMapCard.prototype._renderMap = function (devs, sel, names) {
    const c = this._c, h = this._h, fl = c.floors.filter(f => f && f.name && f.image), pos = c.positions || {};
    const at = d => {   // a device sits between its nearest placed stations (weighted by 1/distance^2), on the floor of the nearest one
      const pts = Object.entries(d.reads).filter(([n]) => pos[n] && fl.some(f => f.name === pos[n].f)).sort((a, b) => a[1] - b[1]);
      if (!pts.length) return null;
      const f = d.nearest && pos[d.nearest] ? pos[d.nearest].f : pos[pts[0][0]].f;
      let sw = 0, sx = 0, sy = 0;
      pts.filter(([n]) => pos[n].f === f).slice(0, 3).forEach(([n, m]) => { const w = 1 / Math.max(.5, m) ** 2; sw += w; sx += w * pos[n].x; sy += w * pos[n].y; });
      return { f, x: sx / sw, y: sy / sw };
    };
    const dp = devs.map(d => ({ d, p: at(d) }));
    const sp = dp.find(q => q.d.b === sel.b);
    const cur = fl.find(f => f.name === this._fl) || (sp && sp.p && fl.find(f => f.name === sp.p.f)) || fl[0];
    if (this._mode !== "map") {
      this._mode = "map";
      this._root.innerHTML = `<style>${CSS}</style><ha-card><div class="t"></div><div class="c"></div><div class="f"></div><div class="m"><img alt=""><div class="o"></div></div><div class="l">filled dot = a tracked device hears it · coloured ring = nearest station of that device · metres are for the selected device</div></ha-card>`;
    }
    const q = k => this._root.querySelector(k);
    q(".t").style.display = c.title ? "" : "none"; q(".t").textContent = c.title || "";
    q(".c").innerHTML = devs.map(d => `<button data-sel="${esc(d.b)}" class="${d.b === sel.b ? "on" : ""}"><i style="background:${d.color}"></i>${esc(d.name)}${d.area ? ` <span>${esc(d.area)}</span>` : ""}</button>`).join("");
    q(".f").innerHTML = fl.length > 1 ? fl.map(f => `<button data-fl="${esc(f.name)}" class="${f.name === cur.name ? "on" : ""}">${esc(f.name)}</button>`).join("") : "";
    const img = q("img"), src = imgSrc(h, cur.image);
    if (img.getAttribute("src") !== src) img.setAttribute("src", src);
    let o = "";
    names.forEach(n => {
      const p = pos[n]; if (!p || p.f !== cur.name) return;
      const near = devs.filter(v => v.nearest === n), d = sel.reads[n], heard = devs.some(v => n in v.reads);
      if (c.hide_unused === true && !heard && !near.length) return;
      o += `<div class="s" style="left:${p.x}%;top:${p.y}%"><i class="${heard ? "h" : ""}" style="${near.length ? "box-shadow:" + near.map((v, k) => `0 0 0 ${2 + k * 2}px ${v.color}`).join(",") : ""}"></i><b>${esc(short(n.replace(/-/g, " "), 14))}</b>${d != null ? `<u style="color:${sel.color}">${d.toFixed(1)} m</u>` : ""}</div>`;
    });
    dp.forEach(({ d, p }) => { if (p && p.f === cur.name) o += `<div class="dv" data-sel="${esc(d.b)}" style="left:${p.x}%;top:${p.y}%;background:${d.color};opacity:${d.nearest ? 1 : .5};outline:${d.b === sel.b ? "2px solid var(--primary-text-color)" : "none"}">${esc((d.name.trim()[0] || "?").toUpperCase())}</div>`; });
    q(".o").innerHTML = o || `<div style="padding:12px;font:12px system-ui;color:var(--secondary-text-color)">No stations placed on this floor yet. Place them in the card editor.</div>`;
  };

  // Visual editor: ha-form with a selector for every option; keys it does not know (card_mod ...) are kept, untouched defaults are not written.
  const LABELS = {
    title: ["Title"], entities: ["Tracked devices", "Bermuda / Private BLE trackers to show. Empty = all Bermuda devices with a nearest-scanner sensor"],
    columns: ["Rooms per row"], hide_unused: ["Hide unused stations", "Hide stations that no tracked device hears"],
    floors: ["Floors", "Floor-plan pictures: a name and an image (a URL such as /local/plan.png, or an image entity). Empty = schematic map"],
    max_age: ["Stale after (seconds)", "A reading older than this is ignored. 0 = never"],
  };
  const SCHEMA = [
    { name: "title", selector: { text: {} } },
    { name: "entities", selector: { entity: { multiple: true, domain: ["device_tracker", "sensor"] } } },
    { name: "columns", selector: { number: { min: 1, max: 6, step: 1, mode: "box" } } },
    { name: "floors", selector: { object: { multiple: true, label_field: "name", fields: { name: { label: "Name", required: true, selector: { text: {} } }, image: { label: "Image (URL or image entity)", required: true, selector: { text: {} } } } } } },
    { name: "hide_unused", selector: { boolean: {} } },
    { name: "max_age", selector: { number: { min: 0, max: 3600, step: 5, mode: "box", unit_of_measurement: "s" } } },
  ];
  class BermudaMapCardEditor extends HTMLElement {
    setConfig(c) { this._c = { ...c }; this._render(); }
    set hass(h) { this._hass = h; if (this._f) this._f.hass = h; if (this._pl) this._placer(); }
    _render() {
      if (!this._f) {
        const f = (this._f = document.createElement("ha-form"));
        f.schema = SCHEMA;
        f.computeLabel = s => (LABELS[s.name] || [s.name])[0];
        f.computeHelper = s => (LABELS[s.name] || [])[1] || "";
        f.addEventListener("value-changed", e => { e.stopPropagation(); this._changed(e.detail.value || {}); });
        this.appendChild(f);
      }
      const c = this._c;
      this._f.data = { ...c, entities: (c.entities || []).map(eid).filter(Boolean), columns: c.columns ?? 3, hide_unused: c.hide_unused === true, max_age: c.max_age ?? 0 };
      if (this._hass) this._f.hass = this._hass;
      this._placer();
    }
    // Placer: tap a station, tap the picture to put it there; drag a dot to move it; double-tap a dot to take it off.
    _placer() {
      const c = this._c, h = this._hass, fl = (c.floors || []).filter(f => f && f.name && f.image);
      if (!this._pl) { this._pl = document.createElement("div"); this._pl.style.cssText = "margin-top:12px;font:13px system-ui;color:var(--primary-text-color)"; this.appendChild(this._pl); this._plEvents(); }
      const pl = this._pl;
      if (!fl.length || !h) { pl.innerHTML = fl.length ? "" : `<div style="color:var(--secondary-text-color)">Add a floor above, then place the stations on its picture here.</div>`; return; }
      const cur = fl.find(f => f.name === this._pf) || fl[0]; this._pf = cur.name;
      const pos = c.positions || {}, ents = (c.entities || []).map(eid).filter(Boolean).map(baseOf);
      const names = [...stationNames(h, ents.length ? ents : autoBases(h))].sort((a, b) => a.localeCompare(b));
      const key = JSON.stringify([fl, pos, names, this._ps, cur.name, imgSrc(h, cur.image)]);
      if (key === this._plKey) return; this._plKey = key;
      const dots = names.filter(n => pos[n] && pos[n].f === cur.name).map(n => `<div data-st="${esc(n)}" style="position:absolute;left:${pos[n].x}%;top:${pos[n].y}%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;cursor:grab;touch-action:none"><i style="width:14px;height:14px;border-radius:50%;background:${n === this._ps ? "var(--primary-color)" : "var(--primary-text-color)"};border:2px solid var(--card-background-color,#fff);display:block"></i><b style="font:600 10px system-ui;text-shadow:0 0 3px var(--card-background-color,#fff),0 0 3px var(--card-background-color,#fff);white-space:nowrap">${esc(n.replace(/-/g, " "))}</b></div>`).join("");
      const chip = (n, placed) => `<button data-pick="${esc(n)}" style="font:500 12px system-ui;border:1px solid ${n === this._ps ? "var(--primary-color)" : "rgba(127,127,127,.4)"};background:${n === this._ps ? "var(--primary-color)" : "none"};color:${n === this._ps ? "var(--text-primary-color,#fff)" : "var(--primary-text-color)"};border-radius:999px;padding:4px 9px;cursor:pointer;opacity:${placed ? .55 : 1}">${esc(n.replace(/-/g, " "))}</button>`;
      pl.innerHTML = `<div style="font-weight:600;margin-bottom:6px">Place the stations</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${fl.map(f => `<button data-pf="${esc(f.name)}" style="font:500 13px system-ui;border:1px solid rgba(127,127,127,.4);border-radius:999px;padding:4px 10px;cursor:pointer;background:${f.name === cur.name ? "rgba(127,127,127,.25)" : "none"};color:var(--primary-text-color)">${esc(f.name)}</button>`).join("")}</div>
        <div style="color:var(--secondary-text-color);margin-bottom:6px">${this._ps ? `Tap the picture to put <b>${esc(this._ps)}</b> there.` : "Pick a station, then tap the picture. Drag a dot to move it, double-tap to remove."}</div>
        <div data-map style="position:relative;line-height:0;border:1px solid rgba(127,127,127,.3);border-radius:6px"><img src="${esc(imgSrc(h, cur.image))}" style="width:100%;height:auto;display:block;-webkit-user-drag:none;user-select:none" alt="">${dots}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${names.map(n => chip(n, pos[n])).join("") || `<span style="color:var(--secondary-text-color)">No Bermuda stations found.</span>`}</div>`;
    }
    _plEvents() {
      const pl = this._pl, emit = pos => { const out = { ...this._c, type: this._c.type || "custom:bermuda-map-card" }; if (Object.keys(pos).length) out.positions = pos; else delete out.positions; this._c = out; this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: out }, bubbles: true, composed: true })); this._placer(); };
      const xy = (e, m) => { const r = m.getBoundingClientRect(); return { x: Math.round(Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)) * 10) / 10, y: Math.round(Math.max(0, Math.min(100, (e.clientY - r.top) / r.height * 100)) * 10) / 10 }; };
      let drag = null;
      pl.addEventListener("click", e => {
        const pf = e.target.closest("[data-pf]"); if (pf) { this._pf = pf.dataset.pf; this._placer(); return; }
        const pk = e.target.closest("[data-pick]"); if (pk) { this._ps = this._ps === pk.dataset.pick ? null : pk.dataset.pick; this._placer(); return; }
        const m = e.target.closest("[data-map]");
        if (m && this._ps && !e.target.closest("[data-st]")) { emit({ ...(this._c.positions || {}), [this._ps]: { f: this._pf, ...xy(e, m) } }); this._ps = null; this._placer(); }
      });
      pl.addEventListener("dblclick", e => { const d = e.target.closest("[data-st]"); if (!d) return; const p = { ...(this._c.positions || {}) }; delete p[d.dataset.st]; emit(p); });
      pl.addEventListener("pointerdown", e => { const d = e.target.closest("[data-st]"); if (!d) return; drag = { d, m: d.closest("[data-map]"), n: d.dataset.st, moved: false }; d.setPointerCapture(e.pointerId); e.preventDefault(); });
      pl.addEventListener("pointermove", e => { if (!drag) return; const p = xy(e, drag.m); drag.p = p; drag.moved = true; drag.d.style.left = p.x + "%"; drag.d.style.top = p.y + "%"; });
      pl.addEventListener("pointerup", () => { const g = drag; drag = null; if (g && g.moved && g.p) emit({ ...(this._c.positions || {}), [g.n]: { f: this._pf, ...g.p } }); });
    }
    _changed(v) {
      const c = this._c, out = { ...c, type: c.type || "custom:bermuda-map-card" };
      SCHEMA.forEach(({ name: k }) => { const x = v[k]; if (x === undefined || x === "" || x === null || (Array.isArray(x) && !x.length)) delete out[k]; else out[k] = x; });
      if (out.columns === 3 && !("columns" in c)) delete out.columns;
      if (out.hide_unused === false && !("hide_unused" in c)) delete out.hide_unused;
      if (out.max_age === 0 && !("max_age" in c)) delete out.max_age;
      this._c = out;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: out }, bubbles: true, composed: true }));
      this._placer();
    }
  }
  if (!customElements.get("bermuda-map-card-editor")) customElements.define("bermuda-map-card-editor", BermudaMapCardEditor);
  if (!customElements.get("bermuda-map-card")) customElements.define("bermuda-map-card", BermudaMapCard);
  window.customCards = window.customCards || [];
  if (!window.customCards.some(c => c.type === "bermuda-map-card"))
    window.customCards.push({ type: "bermuda-map-card", name: "Bermuda map", description: "Floor-plan map of all BLE stations and the devices Bermuda tracks" });
})();
