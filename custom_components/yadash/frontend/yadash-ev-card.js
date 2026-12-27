/* YADASH electric car card: battery ring, range, plug / charging state, time to full and a charge-limit marker bar.
 * type: custom:yadash-ev-card
 *   battery: sensor.xxx        (required: the battery level of the car)
 *   range, charging, plug, limit, time_to_full: entity ids (optional: found on the same device as the battery sensor)
 *   charger_meter: generated sensor with charger status and optional input in watts
 *   name: text                 (optional: the device name)
 *   cost: sensor.yadash_ev_charge_cost (optional: the charge cost of the session, today and this month)
 * Nothing is hardcoded: the other entities are looked up by device class on the device of the battery sensor.
 * Visual editor included; values that equal what was found are not written. */
(() => {
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  if (customElements.get("yadash-ev-card")) return;
  const KEYS = ["range", "charging", "plug", "limit", "time_to_full"];
  const num = (hass, e) => { const s = e && hass.states[e]; const v = s ? parseFloat(s.state) : NaN; return Number.isFinite(v) ? v : null; };
  function minutes(h, entity) {
    const value = num(h, entity); if (value == null || value < 0) return null;
    const unit = h.states[entity].attributes.unit_of_measurement || "min";   // legacy sensors without a unit report minutes
    const factor = { ms: 1 / 60000, s: 1 / 60, min: 1, h: 60, d: 1440 }[unit];
    return factor ? Math.round(value * factor) : null;
  }
  const nameOf = (s) => ((s && s.attributes.friendly_name) || "").toLowerCase();
  function role(hass, e) {   // same rules as engine/ev.py
    const s = hass.states[e]; if (!s) return null; const a = s.attributes, dom = e.split(".")[0], dc = a.device_class, u = a.unit_of_measurement, n = (nameOf(s) + " " + e).toLowerCase();
    if (dom === "sensor") {
      if (dc === "distance" && (u === "km" || u === "mi") && !/mileage|odometer|total|trip/.test(n)) return "range";
      if (dc === "duration" && /remaining|full|until|left|time to/.test(n)) return "time_to_full";
    } else if (dom === "binary_sensor") { if (dc === "battery_charging") return "charging"; if (dc === "plug") return "plug"; }
    else if (dom === "number" && u === "%" && /target|limit|max|charge level|charge limit/.test(n) && !/minimum|min /.test(n)) return "limit";
    return null;
  }
  function deviceEntities(hass, battery) {
    const dev = hass.entities?.[battery]?.device_id;
    return dev ? Object.keys(hass.entities).filter(e => hass.entities[e].device_id === dev).sort() : [];
  }
  function found(hass, battery, ids = deviceEntities(hass, battery)) {
    const out = {};
    for (const e of ids) {
      const r = role(hass, e); if (r && !out[r]) out[r] = e;
    }
    return out;
  }
  class YadashEvCard extends HTMLElement {
    setConfig(c) { if (!c || !c.battery) throw new Error("battery is required"); this._c = c; this._key = null; if (this._hass) this._render(); }
    set hass(h) { this._hass = h; this._render(); }
    getCardSize() { return 4; }
    getGridOptions() { return { columns: 12, min_columns: 6 }; }
    static getStubConfig(hass, entities) { return { battery: (entities || Object.keys(hass.states)).find((e) => e.startsWith("sensor.") && hass.states[e].attributes.device_class === "battery" && hass.states[e].attributes.unit_of_measurement === "%" && Object.keys(found(hass, e)).length) || "" }; }
    static async getConfigElement() { return document.createElement("yadash-ev-card-editor"); }
    _eff() {
      const h = this._hass, battery = this._c.battery;
      if (this._autoEnt !== h.entities || this._autoBat !== battery) {
        this._deviceEntities = deviceEntities(h, battery);
        this._autoEnt = h.entities;
        this._autoBat = battery;
      }
      const auto = found(h, battery, this._deviceEntities);
      return Object.fromEntries(KEYS.map(k => [k, this._c[k] || auto[k]]));
    }
    _render() {
      const h = this._hass, c = this._c; if (!h || !c) return;
      if (!this._root) this._root = this.attachShadow({ mode: "open" });
      const e = this._eff(), st = h.states[c.battery], meter = h.states[c.charger_meter];
      const inputWatts = meter?.attributes.watts, watts = Number.isFinite(inputWatts) && inputWatts >= 0 ? inputWatts : null;
      const vehicle = h.states[e.charging], carCharging = vehicle?.state === "on";
      const chargerOff = meter?.state === "off";
      const chargerOn = meter?.state === "charging";
      const charging = chargerOn || (carCharging && !chargerOff);
      if (!st && watts == null && !chargerOff && !chargerOn) { this._key = null; this._root.innerHTML = `<ha-card><div style="padding:16px">Not found: ${esc(c.battery)}</div></ha-card>`; return; }
      const level = num(h, c.battery), pct = level == null ? null : Math.max(0, Math.min(100, level));
      const rng = num(h, e.range), lim = num(h, e.limit), ttf = minutes(h, e.time_to_full);
      const plug = h.states[e.plug]?.state;
      const rangeUnit = e.range ? (h.states[e.range] || { attributes: {} }).attributes.unit_of_measurement || "" : "";
      const name = c.name || (st?.attributes.friendly_name || c.battery).replace(/ battery( level)?$/i, "");
      const cs = c.cost && h.states[c.cost], ca = (cs && cs.attributes) || {}, cv = cs ? parseFloat(cs.state) : NaN, cu = (cs && cs.attributes.unit_of_measurement) || "";
      const money = (v) => { if (v == null || !Number.isFinite(+v)) return "–"; try { return new Intl.NumberFormat((h.locale && h.locale.language) || undefined, { style: "currency", currency: cu, maximumFractionDigits: 2 }).format(+v); } catch (err) { return (+v).toFixed(2) + (cu ? " " + cu : ""); } };   // EUR -> € in the user's language; a symbol as unit stays as it is
      const cost = cs ? [
        ...(!c.cost_total ? [[ca.session_active ? "This session" : "Last session", ca.session_cost]] : []),
        [c.cost_total ? "All chargers · today" : "Today", cv],
        [(c.cost_total ? "All chargers · this month" : "This month") + (ca.month_complete === false && ca.month_cost != null ? " (partial)" : ""), ca.month_cost]
      ] : null;
      const status = charging ? "Charging" + (carCharging && ttf != null ? " · " + (ttf >= 60 ? Math.floor(ttf / 60) + " h " + ttf % 60 + " min" : ttf + " min") + " to full" : "")
        : chargerOff ? "Not charging" : plug === "on" ? "Plugged in" : plug === "off" ? "Not plugged in"
        : !e.plug && vehicle?.state === "off" ? "Not charging" : e.plug || e.charging ? "Unavailable" : "";
      const input = watts == null ? "" : watts >= 1000 ? `${Math.round(watts / 10) / 100} kW` : `${Math.round(watts * 10) / 10} W`;
      const key = JSON.stringify([pct, rng, rangeUnit, lim, status, input, name, cost]); if (key === this._key) return; this._key = key;
      const R = 54, C = 2 * Math.PI * R, col = pct != null && pct < 20 ? "var(--error-color,#db4437)" : charging ? "var(--success-color,#43a047)" : "var(--primary-color)";
      this._root.innerHTML = `<style>
        ha-card{padding:16px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
        .ring{position:relative;width:128px;height:128px;flex:none}.ring svg{transform:rotate(-90deg)}
        .ring .t{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}.ring .p{font-size:28px;font-weight:600;line-height:1}.ring .u{font-size:12px;color:var(--secondary-text-color)}
        .info{flex:1;min-width:140px;display:flex;flex-direction:column;gap:6px}.n{font-weight:600;font-size:1.15em}.s{color:var(--secondary-text-color)}
        .r{font-size:1.4em;font-weight:500}.bar{position:relative;height:10px;border-radius:5px;background:var(--divider-color);margin-top:6px}.bar i{position:absolute;left:0;top:0;bottom:0;border-radius:5px;background:${col}}.bar b{position:absolute;top:-4px;bottom:-4px;width:3px;border-radius:2px;background:var(--primary-text-color)}
        .l{font-size:.8em;color:var(--secondary-text-color)}
        .cost{flex-basis:100%;display:flex;gap:8px;border-top:1px solid var(--divider-color);padding-top:10px}.cost div{flex:1;min-width:0;text-align:center}.cost b{display:block;font-size:1.05em;font-weight:600;font-variant-numeric:tabular-nums}.cost span{font-size:.8em;color:var(--secondary-text-color)}</style>
        <ha-card><div class="ring"><svg width="128" height="128" viewBox="0 0 128 128"><circle cx="64" cy="64" r="${R}" fill="none" stroke="var(--divider-color)" stroke-width="10"/><circle cx="64" cy="64" r="${R}" fill="none" stroke="${col}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - (pct ?? 0) / 100)}"/></svg>
        <div class="t"><span class="p">${pct == null ? "–" : Math.round(pct) + "%"}</span><span class="u">${pct == null ? "Unavailable" : charging ? "⚡ charging" : "battery"}</span></div></div>
        <div class="info"><div class="n">${esc(name)}</div>${rng != null ? `<div class="r">${Math.round(rng)} ${esc(rangeUnit)}</div>` : ""}<div class="s">${status}</div>
        ${input ? `<div class="s">Charger input · ${input}</div>` : ""}
        ${lim != null ? `<div><div class="bar"><i style="width:${pct ?? 0}%"></i><b style="left:calc(${Math.max(0, Math.min(100, lim))}% - 1px)"></b></div><div class="l">Charge limit ${Math.round(lim)}%</div></div>` : ""}</div>
        ${cost ? `<div class="cost" title="Charge cost: solar power counts as free">${cost.map(([k, v]) => `<div><b>${esc(money(v))}</b><span>${k}</span></div>`).join("")}</div>` : ""}</ha-card>`;
      const cb = this._root.querySelector(".cost"); if (cb) { cb.style.cursor = "pointer"; cb.addEventListener("click", () => this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId: c.cost } }))); }   // a tap: the cost sensor (its history)
    }
  }
  // The charging plan: the price per slot, the planned times marked. type: custom:yadash-ev-plan-card.
  //   EV Smart Charging: entity: its charging sensor, level: its low price number (optional)
  //   SEM: entity: its energy plan sensor, demand: ev:<charger id>
  class YadashEvPlanCard extends HTMLElement {
    setConfig(c) { if (!c || !c.entity) throw new Error("entity is required"); this._c = c; this._key = null; }
    set hass(h) { this._hass = h; this._render(); }
    getCardSize() { return 3; }
    getGridOptions() { return { columns: 12, min_columns: 6 }; }
    _render() {
      const h = this._hass, c = this._c; if (!h || !c) return;
      const st = h.states[c.entity], a = (st && st.attributes) || {}, level = num(h, c.level);
      const now = Date.now(), quarter = Math.floor(now / 9e5);
      const tar = c.demand ? h.states[c.tariff || "sensor.sem_tariff_current_import_rate"] : null;   // SEM's tariff: its upcoming prices (the plan sensor drops its slots when the plan is big: timeline_omitted)
      const key = [st && st.last_updated, tar && tar.last_updated, level, quarter].join(); if (key === this._key) return; this._key = key;
      if (!this._root) this._root = this.attachShadow({ mode: "open" });
      const price = v => v == null || String(v).trim() === "" ? NaN : Number(v);
      const sem = !!c.demand;
      const up = ((tar && tar.attributes.upcoming) || []).map((u) => ({ from: Date.parse(u.t), price: price(u.price), cheap: /cheap/.test(u.level || "") })).filter((x) => Number.isFinite(x.from)).sort((p, q) => p.from - q.from);
      up.forEach((x, i) => { x.to = i + 1 < up.length ? up[i + 1].from : x.from + (i ? x.from - up[i - 1].from : 36e5); });   // a price lasts until the next one
      const raw = sem ? ((a.slots || []).length ? (a.slots || []).map((x) => ({ from: Date.parse(x.start), to: Date.parse(x.end), price: price(x.price), cheap: !!x.cheap })) : up)
        : (a.raw_two_days || []).map((x) => ({ from: Date.parse(x.start), to: Date.parse(x.end), price: price(x.value) }));
      const slots = raw.filter((x) => x.to > now - 72e5 && Number.isFinite(x.price));
      const planned = new Set((a.charging_schedule || []).filter((x) => Number(x.value) > 0).map((x) => Date.parse(x.start)));
      // SEM plans in runs of any length (its blocks, or each demand's runs when it drops the blocks), not in whole slots
      let runs = (a.blocks || []).filter((x) => x.id === c.demand).map((x) => [x.start, x.end]);
      if (sem && !runs.length) runs = (((a.demands || []).find((x) => x.id === c.demand) || {}).runs || []);
      runs = sem ? runs.map((r) => [Date.parse(r[0]), Date.parse(r[1])]) : [];
      const current = sem ? (slots.find((s) => s.from <= now && now < s.to) || {}).price : a.current_price;
      const away = sem && (a.not_scheduled || []).some((x) => x.id === c.demand && x.why === "disconnected");
      const note = sem && !runs.length ? `<div class="l">No charging planned${away ? ": the car is not connected" : ""}</div>` : "";
      const head = `<div class="h"><span>Charging plan</span><span>${current != null ? "now " + Number(current).toFixed(2) : ""}</span></div>`;
      let body = `<div class="l">No prices yet</div>`;
      if (slots.length) {
        const W = 400, H = 110, t0 = slots[0].from, t1 = slots[slots.length - 1].to, x = (t) => (t - t0) / (t1 - t0) * W;
        const lo = Math.min(0, ...slots.map((s) => s.price)), hi = Math.max(lo + 0.01, ...slots.map((s) => s.price)), y = (v) => H - 2 - (v - lo) / (hi - lo) * (H - 8);
        const bars = slots.map((s) => `<rect class="${planned.has(s.from) ? "on" : s.cheap || (level != null && s.price <= level) ? "low" : ""}" x="${x(s.from)}" y="${y(s.price)}" width="${Math.max(0.5, x(s.to) - x(s.from) - 0.4)}" height="${H - y(s.price)}"/>`).join("");
        const marked = slots.flatMap((s) => runs.map(([from, to]) => [Math.max(from, s.from), Math.min(to, s.to), s]).filter(([from, to]) => to > from))
          .map(([from, to, s]) => `<rect class="on" x="${x(from)}" y="${y(s.price)}" width="${Math.max(0.5, x(to) - x(from) - 0.4)}" height="${H - y(s.price)}"/>`).join("");
        const marks = [], d = new Date(t0); d.setMinutes(0, 0, 0); d.setHours(d.getHours() - (d.getHours() % 6) + 6);
        for (; d.getTime() < t1; d.setHours(d.getHours() + 6)) marks.push(`<span style="left:${x(d.getTime()) / W * 100}%">${String(d.getHours()).padStart(2, "0")}:00</span>`);
        body = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${bars}${marked}<line x1="${x(now)}" x2="${x(now)}" y1="0" y2="${H}"/></svg><div class="x">${marks.join("")}</div>
          <div class="l"><i class="on"></i>Charging planned ${sem ? '<i class="low"></i>Cheap price ' : level != null ? '<i class="low"></i>Low price ' : ""}<i></i>Price</div>${note}`;
      }
      this._root.innerHTML = `<style>ha-card{padding:12px 16px}.h{display:flex;justify-content:space-between;font-weight:600;margin-bottom:8px}.h span+span{font-weight:400;color:var(--secondary-text-color)}
        svg{width:100%;height:110px;display:block}rect{fill:var(--disabled-color,#9e9e9e)}rect.on{fill:var(--success-color,#43a047)}rect.low{fill:var(--info-color,#039be5)}line{stroke:var(--primary-text-color);stroke-width:1;vector-effect:non-scaling-stroke}
        .x{position:relative;height:16px;font-size:.75em;color:var(--secondary-text-color)}.x span{position:absolute;transform:translateX(-50%)}
        .l{font-size:.8em;color:var(--secondary-text-color);margin-top:4px}i{display:inline-block;width:8px;height:8px;margin:0 4px 0 10px;border-radius:2px;background:var(--disabled-color,#9e9e9e)}i:first-child{margin-left:0}i.on{background:var(--success-color,#43a047)}i.low{background:var(--info-color,#039be5)}</style><ha-card>${head}${body}</ha-card>`;
    }
  }
  customElements.define("yadash-ev-plan-card", YadashEvPlanCard);
  class YadashEvCardEditor extends HTMLElement {
    setConfig(c) { this._c = c; this._draw(); }
    set hass(h) { this._hass = h; if (this._f) { this._f.hass = h; this._fill(); } }
    _fill() { const auto = this._hass && this._c.battery ? found(this._hass, this._c.battery) : {}; this._f.data = { battery: this._c.battery || "", name: this._c.name || "", ...Object.fromEntries(KEYS.map((k) => [k, this._c[k] || auto[k] || ""])) }; this._auto = auto; }
    _draw() {
      if (!this._f) {
        this._f = document.createElement("ha-form");
        const L = { battery: "Battery sensor", name: "Name (empty: the device name)", range: "Range", charging: "Charging", plug: "Plug", limit: "Charge limit", time_to_full: "Time to full" };
        this._f.computeLabel = (s) => L[s.name] || s.name;
        this._f.computeHelper = (s) => (s.name === "battery" || s.name === "name" ? "" : "Found on the same device as the battery sensor; change it to choose your own.");
        const ent = (domain, dc) => ({ entity: { domain, ...(dc ? { device_class: dc } : {}) } });
        this._f.schema = [{ name: "battery", required: true, selector: ent("sensor", "battery") }, { name: "name", selector: { text: {} } }, { name: "range", selector: ent("sensor", "distance") },
          { name: "charging", selector: ent("binary_sensor", "battery_charging") }, { name: "plug", selector: ent("binary_sensor", "plug") }, { name: "limit", selector: ent("number") }, { name: "time_to_full", selector: ent("sensor", "duration") }];
        this._f.addEventListener("value-changed", (e) => {
          const v = e.detail.value, battery = v.battery; const auto = this._hass && battery ? found(this._hass, battery) : {};
          const cfg = { ...this._c, battery, name: v.name };
          for (const k of KEYS) { if (v[k] && v[k] !== auto[k] && (battery === this._c.battery || this._c[k] || v[k] !== this._auto[k])) cfg[k] = v[k]; else delete cfg[k]; }   // what was found is not written
          for (const k of Object.keys(cfg)) if (cfg[k] === "" || cfg[k] == null) delete cfg[k];
          this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: cfg }, bubbles: true, composed: true }));
        });
        this.append(this._f);
      }
      this._f.hass = this._hass; this._fill();
    }
  }
  /* The EVSC | SEM switch in a car's pop-up (generated): holds the controls of both and shows one. It changes nothing in EVSC or SEM itself. */
  class YadashEvControlCard extends HTMLElement {
    setConfig(c) { this._c = c; this._sel = c.selected; this._choices = []; this._draw(); }
    set hass(h) { this._hass = h; for (const el of this._cards || []) el.hass = h; }
    getCardSize() { return 6; }
    _card(config, cols) {
      const el = document.createElement("hui-card"); el.hass = this._hass; el.config = config; el.load();
      el.style.gridColumn = `span ${cols}`; el.style.minWidth = "0"; this._cards.push(el); return el;
    }
    _draw() {
      const root = this.shadowRoot || this.attachShadow({ mode: "open" });
      root.innerHTML = `<style>:host{display:block}.top{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:8px}
        .sw{display:flex;gap:2px;padding:2px;border-radius:18px;background:var(--secondary-background-color)}
        button{border:0;border-radius:16px;padding:6px 14px;font:500 13px inherit;font-family:inherit;color:var(--secondary-text-color);background:none;cursor:pointer}button[aria-pressed=true]{background:var(--primary-color);color:var(--text-primary-color,#fff)}
        .set{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:8px}.set[hidden]{display:none}</style><div class="top"></div>`;
      this._cards = []; this._views = [];
      const top = root.querySelector(".top"), sw = document.createElement("div"); sw.className = "sw";
      top.append(this._card({ type: "heading", heading: "Charging" }, 1), sw);
      for (const s of this._c.sets || []) {
        const b = document.createElement("button"); b.textContent = s.name; b.addEventListener("click", () => this._pick(s.id)); sw.append(b);
        const set = document.createElement("div"); set.className = "set";
        for (const c of s.cards) set.append(this._card(c, (c.grid_options && c.grid_options.columns) || 6));
        root.append(set); this._views.push({ id: s.id, b, set });
      }
      this._show();
    }
    _show() { for (const v of this._views) { v.set.hidden = v.id !== this._sel; v.b.setAttribute("aria-pressed", v.id === this._sel); } }
    async _pick(id) {
      if (id === this._sel || !this._hass) return;
      const choice = { id, previous: this._sel };
      this._choices.push(choice);
      this._sel = id; this._show();
      try {
        await this._hass.callWS({ type: "yadash/ev/control", battery: this._c.battery, setup: id });
        const i = this._choices.indexOf(choice);
        if (i >= 0) this._choices.splice(0, i + 1);
      } catch (e) {
        const i = this._choices.indexOf(choice);
        if (i < 0) return;
        this._choices.splice(i, 1);
        if (this._choices[i]) { this._choices[i].previous = choice.previous; return; }
        this._sel = choice.previous; this._show(); this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message: (e && e.message) || "Could not switch" }, bubbles: true, composed: true })); }
    }
  }
  customElements.define("yadash-ev-control-card", YadashEvControlCard);
  /* Two or more cars in one pop-up (generated): a row of car names at the top, the cards of the chosen car below. The first car is chosen at start. */
  class YadashEvCarsCard extends HTMLElement {
    setConfig(c) { this._c = c; if (this._hass) this._draw(); }
    set hass(h) {
      const changed = !this._hass || this._hass.user?.id !== h.user?.id;
      this._hass = h;
      if (changed && this._c) { this._i = 0; this._draw(); }
      else for (const el of this._cards || []) el.hass = h;
    }
    getCardSize() { return 8; }
    _draw() {
      const root = this.shadowRoot || this.attachShadow({ mode: "open" });
      root.innerHTML = `<style>:host{display:block}.sw{display:flex;gap:2px;padding:2px;margin-bottom:8px;border-radius:18px;background:var(--secondary-background-color);overflow-x:auto;scrollbar-width:none}
        button{flex:1 1 0;min-width:max-content;border:0;border-radius:16px;padding:8px 14px;font:500 14px inherit;font-family:inherit;color:var(--secondary-text-color);background:none;cursor:pointer;white-space:nowrap}button[aria-pressed=true]{background:var(--primary-color);color:var(--text-primary-color,#fff)}
        .set{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:8px}.set[hidden]{display:none}</style><div class="sw" role="group"></div>`;
      this._cards = []; this._views = [];
      const sw = root.querySelector(".sw");
      const cars = (this._c.cars || []).filter(car => !car.users || car.users.includes(this._hass.user?.id));
      if (!this._i || this._i >= cars.length) this._i = 0;
      cars.forEach((car, i) => {
        const b = document.createElement("button"); b.textContent = car.name; b.addEventListener("click", () => { this._i = i; this._show(); }); sw.append(b);
        const set = document.createElement("div"); set.className = "set"; if (car.hash) set.dataset.hash = car.hash;   // edit mode: the shown car works as its own pop-up
        for (const c of car.cards || []) {
          const el = document.createElement("hui-card"); el.hass = this._hass; el.config = c; el.load();
          const n = Number(c.grid_options && c.grid_options.columns); el.style.gridColumn = `span ${n > 0 && n < 12 ? n : 12}`;   /* "full" or none: the whole width */
          el.style.minWidth = "0"; this._cards.push(el); set.append(el);
        }
        root.append(set); this._views.push({ b, set });
      });
      this._show();
    }
    _show() { this._views.forEach((v, i) => { v.set.hidden = i !== this._i; v.b.setAttribute("aria-pressed", i === this._i); }); this.dispatchEvent(new CustomEvent("yadash-car-shown", { bubbles: true, composed: true })); }
  }
  customElements.define("yadash-ev-cars-card", YadashEvCarsCard);
  customElements.define("yadash-ev-card", YadashEvCard);
  customElements.define("yadash-ev-card-editor", YadashEvCardEditor);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "yadash-ev-card", name: "Electric car (YADASH)", description: "Battery ring, range, plug and charging state, time to full, charge limit.", preview: false });
})();

/* One line for a select or a number (charger controls): icon in a round tint, the name, and on the right a small glass pill:
   a select opens its list, a number has - and + (its own step, min and max). Design C of the charge-controls mockup. */
(() => {
  if (customElements.get("yadash-inline-control")) return;
  class YadashInlineControl extends HTMLElement {
    setConfig(c) { if (!c || !c.entity) throw new Error("entity needed"); this._c = c; this._draw(); }
    getCardSize() { return 1; }
    getGridOptions() { return { columns: 6, rows: 1, min_columns: 3 }; }
    set hass(h) { const p = this._h; this._h = h; if (p && this.shadowRoot && this._c && p.states[this._c.entity] === h.states[this._c.entity] && p.states[this._c.list?.capacity] === h.states[this._c.list?.capacity] && p.locale === h.locale) return; this._upd(); }   // its entity did not change: no writes at every update of the house
    _call(svc, data) { const d = this._c.entity.split(".")[0]; this._h.callService(d, svc, { entity_id: this._c.entity, ...data }); }
    _draw() {
      const r = this.shadowRoot || this.attachShadow({ mode: "open" });
      r.innerHTML = `<style>:host{display:block;height:100%}
        ha-card{height:100%;min-height:56px;box-sizing:border-box;display:flex;align-items:center;gap:8px;padding:0 8px 0 10px}
        .ic{flex:none;width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--state-icon-color,#44739e) 20%,transparent);color:var(--state-icon-color,#44739e);--mdc-icon-size:20px}   /* as the round icon of the Home Assistant tiles next to it */
        .n{flex:1;min-width:0;font-size:14px;font-weight:500;line-height:1.35;letter-spacing:.1px}.n div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.u{font-size:12px;font-weight:400;color:var(--primary-text-color);opacity:.8}.u:empty{display:none}
        .p{flex:none;display:flex;align-items:center;height:32px;border-radius:16px;padding:0 2px;font-size:13px;font-weight:600;background:var(--glass-button-sheen,none),var(--glass-button-fill,rgba(255,255,255,.08));box-shadow:var(--glass-button-rim,inset 0 0 0 1px rgba(255,255,255,.14));color:var(--glass-button-text,var(--primary-text-color))}
        button{border:0;background:none;color:inherit;font:inherit;font-weight:400;width:20px;height:30px;cursor:pointer;font-size:17px;padding:0}
        .v{padding:0 2px;white-space:nowrap}
        select{appearance:none;-webkit-appearance:none;border:0;background:none;color:inherit;font:inherit;padding:0 22px 0 10px;height:34px;cursor:pointer;max-width:130px;text-overflow:ellipsis}
        .s{position:relative;display:flex;align-items:center}.s::after{content:"";position:absolute;right:10px;top:15px;border:4px solid transparent;border-top-color:currentColor;pointer-events:none}
        option{color:#000}
        ha-card.l{padding:0}ha-card.l ha-dropdown{display:block;width:100%;height:100%}
        .row{display:flex;align-items:center;gap:8px;height:100%;min-height:56px;box-sizing:border-box;padding:0 8px 0 10px;cursor:pointer}.row .u{display:block}
        ha-dropdown-item{min-width:calc(var(--ydw,0px) - 12px);box-sizing:border-box}ha-dropdown-item.on{font-weight:600}</style>
        <ha-card><div class="ic"><ha-icon></ha-icon></div><div class="n"><div class="t"></div><div class="u"></div></div><div class="p"></div></ha-card>`;
      if (this._c.list) {   // a list of choices for a number: the look of the choice tiles (name, then the value with a small arrow), a tap anywhere opens the list
        const c = r.querySelector("ha-card"); c.classList.add("l");
        c.innerHTML = `<ha-dropdown placement="bottom-start"><div class="row" slot="trigger"><div class="ic"><ha-icon></ha-icon></div><div class="n"><div class="t"></div><div class="u"></div></div></div></ha-dropdown>`;
        c.querySelector("ha-dropdown").addEventListener("wa-select", (e) => { const v = parseFloat(e.detail && e.detail.item && e.detail.item.value); if (!isNaN(v)) this._call("set_value", { value: v }); });
        c.querySelector("ha-dropdown").addEventListener("wa-show", () => this.style.setProperty("--ydw", this.offsetWidth + "px"));   // the list is as wide as the tile, as the list of the choice tiles
        r.querySelector(".ic").addEventListener("pointerdown", (e) => e.stopPropagation());   // the icon opens more-info, not the list
      }
      r.querySelector("ha-icon").icon = this._c.icon || "mdi:tune";
      r.querySelector(".ic").addEventListener("click", (e) => { if (this._c.list) e.stopPropagation(); this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: this._c.entity }, bubbles: true, composed: true })); });
      this._kind = null; this._key = null; this._upd();
    }
    _upd() {
      const r = this.shadowRoot, h = this._h; if (!r || !h) return;
      const st = h.states[this._c.entity]; r.querySelector(".t").textContent = this._c.name || (st && st.attributes.friendly_name) || this._c.entity;
      const un = st && st.attributes.unit_of_measurement; r.querySelector(".u").textContent = un && !Array.isArray(st.attributes.options) ? "in " + un : "";   // what the number counts in
      if (this._c.list) { this._list(st, un); return; }
      const p = r.querySelector(".p"); if (!st) { this._kind = null; p.textContent = "–"; return; }
      const a = st.attributes, isSel = Array.isArray(a.options);
      if (isSel) {
        if (this._kind !== "sel" || this._opts !== a.options.join("|")) {
          this._kind = "sel"; this._opts = a.options.join("|");
          p.innerHTML = `<span class="s"><select></select></span>`; const s = p.querySelector("select");
          for (const o of a.options) { const e = document.createElement("option"); e.value = o; e.textContent = h.formatEntityState ? h.formatEntityState(st, o) : o; s.append(e); }
          s.addEventListener("change", () => this._call("select_option", { option: s.value }));
        }
        p.querySelector("select").value = st.state;
      } else {
        if (this._kind !== "num") {
          this._kind = "num"; p.innerHTML = `<button aria-label="Less">−</button><span class="v"></span><button aria-label="More">+</button>`;
          const step = (d) => { const s = this._h.states[this._c.entity], x = s.attributes, v = parseFloat(s.state), k = Math.max(parseFloat(x.step) || 0, 5);   // a press moves 5 (kWh or %)
            if (isNaN(v)) return; const n = Math.min(x.max ?? Infinity, Math.max(x.min ?? -Infinity, Math.round((v + d * k) / k) * k)); this._call("set_value", { value: n }); };
          const [m, pl] = p.querySelectorAll("button"); m.addEventListener("click", () => step(-1)); pl.addEventListener("click", () => step(1));
        }
        const v = parseFloat(st.state), u = "";   // the unit is on the second line
        p.querySelector(".v").textContent = isNaN(v) ? st.state : (Math.round(v * 10) / 10) + u;
      }
    }
    _choices(st) {   // [{ v, t }]: 5 % steps from list.from to list.to; with list.capacity (a battery size in kWh) the steps are 5 % of that size
      const L = this._c.list, a = st.attributes, cap = L.capacity ? parseFloat((this._h.states[L.capacity] || {}).state) : 100;
      if (isNaN(cap) || cap <= 0) return [];
      const out = [], seen = new Set();
      for (let pc = L.from; pc <= L.to; pc += 5) {
        const v = L.capacity ? Math.round(cap * pc) / 100 : pc;   // exactly 5 % of the size per step (owner 2026-12-11), 2 decimals
        if (a.min != null && v < a.min || a.max != null && v > a.max || seen.has(v)) continue;
        seen.add(v); out.push({ v, t: v + (a.unit_of_measurement ? " " + a.unit_of_measurement : "") });
      }
      const cur = parseFloat(st.state);   // a current value that is not a step (25 kWh with a 24.5 kWh battery, or one outside the range): in the list too, in order, so the list shows what is set
      if (!isNaN(cur) && !seen.has(cur)) { out.push({ v: cur, t: (Math.round(cur * 100) / 100) + (a.unit_of_measurement ? " " + a.unit_of_measurement : "") }); out.sort((x, y) => x.v - y.v); }
      return out;
    }
    _list(st, un) {
      const r = this.shadowRoot, u = r.querySelector(".u"), dd = r.querySelector("ha-dropdown");
      if (!st) { this._key = null; dd.querySelectorAll("ha-dropdown-item").forEach(e => e.remove()); u.textContent = "–"; return; }
      const v = parseFloat(st.state), ch = this._choices(st), key = ch.map((x) => x.t).join("|") + "@" + v;
      u.textContent = (isNaN(v) ? st.state : (Math.round(v * 100) / 100) + (un ? " " + un : "")) + " \u25be";
      if (this._key === key) return; this._key = key;
      dd.querySelectorAll("ha-dropdown-item").forEach((e) => e.remove());
      for (const x of ch) { const e = document.createElement("ha-dropdown-item"); e.value = String(x.v); e.textContent = x.t; if (x.v === v) e.classList.add("on"); dd.append(e); }
    }
  }
  customElements.define("yadash-inline-control", YadashInlineControl);
})();
