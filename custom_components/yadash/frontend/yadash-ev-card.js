/* YADASH electric car card: battery ring, range, plug / charging state, time to full and a charge-limit marker bar.
 * type: custom:yadash-ev-card
 *   battery: sensor.xxx        (required: the battery level of the car)
 *   range, charging, plug, limit, time_to_full: entity ids (optional: found on the same device as the battery sensor)
 *   name: text                 (optional: the device name)
 * Nothing is hardcoded: the other entities are looked up by device class on the device of the battery sensor.
 * Visual editor included; values that equal what was found are not written. */
(() => {
  if (customElements.get("yadash-ev-card")) return;
  const KEYS = ["range", "charging", "plug", "limit", "time_to_full"];
  const num = (hass, e) => { const s = e && hass.states[e]; const v = s ? parseFloat(s.state) : NaN; return Number.isFinite(v) ? v : null; };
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
  function found(hass, battery) {   // the other entities of the device of the battery sensor
    const out = {}; const dev = hass.entities && hass.entities[battery] && hass.entities[battery].device_id;
    if (!dev) return out;
    for (const e of Object.keys(hass.entities).sort()) {
      if (hass.entities[e].device_id !== dev) continue;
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
    _eff() { const h = this._hass, b = this._c.battery; if (!this._auto || this._autoEnt !== h.entities || this._autoBat !== b) { this._auto = found(h, b); this._autoEnt = h.entities; this._autoBat = b; }   // found() walks and sorts every entity of the registry: only when the registry (a new object on every change) or the battery changed, not on every state update
      const auto = this._auto; const o = {}; for (const k of KEYS) o[k] = this._c[k] || auto[k]; return o; }
    _render() {
      const h = this._hass, c = this._c; if (!h || !c) return;
      if (!this._root) this._root = this.attachShadow({ mode: "open" });
      const e = this._eff(); const st = h.states[c.battery];
      if (!st) { this._root.innerHTML = `<ha-card><div style="padding:16px">Not found: ${c.battery}</div></ha-card>`; return; }
      const pct = Math.max(0, Math.min(100, num(h, c.battery) ?? 0)), rng = num(h, e.range), lim = num(h, e.limit), ttf = num(h, e.time_to_full);
      const charging = e.charging && h.states[e.charging] && h.states[e.charging].state === "on", plugged = e.plug && h.states[e.plug] && h.states[e.plug].state === "on";
      const rangeUnit = e.range ? (h.states[e.range] || { attributes: {} }).attributes.unit_of_measurement || "" : "";
      const name = c.name || (st.attributes.friendly_name || c.battery).replace(/ battery( level)?$/i, "");
      const key = JSON.stringify([pct, rng, lim, ttf, charging, plugged, name]); if (key === this._key) return; this._key = key;
      const status = charging ? "Charging" + (ttf != null ? " · " + (ttf >= 60 ? Math.floor(ttf / 60) + " h " + Math.round(ttf % 60) + " min" : Math.round(ttf) + " min") + " to full" : "") : plugged ? "Plugged in" : e.plug || e.charging ? "Not plugged in" : "";
      const R = 54, C = 2 * Math.PI * R, col = pct < 20 ? "var(--error-color,#db4437)" : charging ? "var(--success-color,#43a047)" : "var(--primary-color)";
      this._root.innerHTML = `<style>
        ha-card{padding:16px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
        .ring{position:relative;width:128px;height:128px;flex:none}.ring svg{transform:rotate(-90deg)}
        .ring .t{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}.ring .p{font-size:28px;font-weight:600;line-height:1}.ring .u{font-size:12px;color:var(--secondary-text-color)}
        .info{flex:1;min-width:140px;display:flex;flex-direction:column;gap:6px}.n{font-weight:600;font-size:1.15em}.s{color:var(--secondary-text-color)}
        .r{font-size:1.4em;font-weight:500}.bar{position:relative;height:10px;border-radius:5px;background:var(--divider-color);margin-top:6px}.bar i{position:absolute;left:0;top:0;bottom:0;border-radius:5px;background:${col}}.bar b{position:absolute;top:-4px;bottom:-4px;width:3px;border-radius:2px;background:var(--primary-text-color)}
        .l{font-size:.8em;color:var(--secondary-text-color)}</style>
        <ha-card><div class="ring"><svg width="128" height="128" viewBox="0 0 128 128"><circle cx="64" cy="64" r="${R}" fill="none" stroke="var(--divider-color)" stroke-width="10"/><circle cx="64" cy="64" r="${R}" fill="none" stroke="${col}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct / 100)}"/></svg>
        <div class="t"><span class="p">${Math.round(pct)}%</span><span class="u">${charging ? "⚡ charging" : "battery"}</span></div></div>
        <div class="info"><div class="n">${name}</div>${rng != null ? `<div class="r">${Math.round(rng)} ${rangeUnit}</div>` : ""}<div class="s">${status}</div>
        ${lim != null ? `<div><div class="bar"><i style="width:${pct}%"></i><b style="left:calc(${Math.max(0, Math.min(100, lim))}% - 1px)"></b></div><div class="l">Charge limit ${Math.round(lim)}%</div></div>` : ""}</div></ha-card>`;
    }
  }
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
          for (const k of KEYS) { if (v[k] && v[k] !== auto[k]) cfg[k] = v[k]; else delete cfg[k]; }   // what was found is not written
          for (const k of Object.keys(cfg)) if (cfg[k] === "" || cfg[k] == null) delete cfg[k];
          this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: cfg }, bubbles: true, composed: true }));
        });
        this.append(this._f);
      }
      this._f.hass = this._hass; this._fill();
    }
  }
  customElements.define("yadash-ev-card", YadashEvCard);
  customElements.define("yadash-ev-card-editor", YadashEvCardEditor);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "yadash-ev-card", name: "Electric car (YADASH)", description: "Battery ring, range, plug and charging state, time to full, charge limit.", preview: false });
})();
