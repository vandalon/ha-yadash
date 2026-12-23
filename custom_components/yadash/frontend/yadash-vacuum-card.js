/* YADASH vacuum card: works with any Home Assistant vacuum entity (standard vacuum services only).
 * type: custom:yadash-vacuum-card
 *   entity: vacuum.xxx        (required)
 *   name: text                (optional)
 * Buttons follow supported_features: start / pause / stop / return to dock / locate. Fan speed chips when the vacuum has a fan speed list.
 * Battery and status show when the vacuum reports them. Visual editor included. */
(() => {
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  if (customElements.get("yadash-vacuum-card")) return;
  const F = { PAUSE: 4, STOP: 8, RETURN_HOME: 16, FAN_SPEED: 32, LOCATE: 512, START: 8192 };
  const STATE = { cleaning: "Cleaning", docked: "Docked", idle: "Idle", paused: "Paused", returning: "Returning to dock", error: "Error" };
  class YadashVacuumCard extends HTMLElement {
    setConfig(c) {
      if (!c || !c.entity) throw new Error("entity is required");
      this._c = c; if (this._hass) this._render();
    }
    set hass(h) { this._hass = h; this._render(); }
    getCardSize() { return 4; }
    getGridOptions() { return { columns: 12, min_columns: 6 }; }
    static getStubConfig(hass, entities) { return { entity: (entities || Object.keys(hass.states)).find((e) => e.startsWith("vacuum.")) || "" }; }
    static async getConfigElement() { return document.createElement("yadash-vacuum-card-editor"); }
    _call(service, data = {}) { this._hass.callService("vacuum", service, { entity_id: this._c.entity, ...data }); }
    _render() {
      const h = this._hass, c = this._c; if (!h || !c) return;
      const st = h.states[c.entity];
      if (!this._root) { this._root = this.attachShadow({ mode: "open" }); }
      if (!st) { this._key = null; this._root.innerHTML = `<ha-card><div style="padding:16px">Not found: ${esc(c.entity)}</div></ha-card>`; return; }
      const a = st.attributes, f = a.supported_features || 0, state = st.state;
      const name = c.name || a.friendly_name || c.entity;
      const key = JSON.stringify([state, a.battery_level, a.fan_speed, a.fan_speed_list, f, name, a.status]);
      if (key === this._key) return; this._key = key;
      const active = state === "cleaning" || state === "returning";
      const btn = (svc, icon, label, show = true, extra = "") => show ? `<button data-s="${svc}" class="${extra}" aria-label="${label}" title="${label}"><ha-icon icon="${icon}"></ha-icon><span>${label}</span></button>` : "";
      const bat = a.battery_level != null ? `<span class="bat"><ha-icon icon="${esc(a.battery_icon || "mdi:battery")}"></ha-icon>${Math.round(a.battery_level)}%</span>` : "";
      const label = STATE[state] || (state || "").replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase());
      const speeds = f & F.FAN_SPEED && Array.isArray(a.fan_speed_list) ? a.fan_speed_list : [];
      this._root.innerHTML = `<style>
        ha-card{padding:14px 16px;display:flex;flex-direction:column;gap:12px}
        .head{display:flex;align-items:center;gap:12px}.head ha-icon{--mdc-icon-size:32px;color:${active ? "var(--primary-color)" : state === "error" ? "var(--error-color)" : "var(--secondary-text-color)"}}
        .t{flex:1;min-width:0}.n{font-weight:500;font-size:1.1em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.s{color:var(--secondary-text-color);font-size:.9em}
        .bat{display:inline-flex;align-items:center;gap:2px;color:var(--secondary-text-color)}.bat ha-icon{--mdc-icon-size:18px}
        .row{display:flex;flex-wrap:wrap;gap:8px}
        button{flex:1 1 72px;display:flex;flex-direction:column;align-items:center;gap:2px;padding:10px 6px;border:0;border-radius:12px;cursor:pointer;font:inherit;font-size:.8em;color:var(--primary-text-color);background:var(--secondary-background-color)}
        button.p{background:var(--primary-color);color:var(--text-primary-color,#fff)}button:active{transform:scale(.97)}
        .fan{display:flex;flex-wrap:wrap;gap:6px}.fan button{flex:0 0 auto;flex-direction:row;padding:6px 12px;border-radius:999px}.fan button.on{background:var(--primary-color);color:var(--text-primary-color,#fff)}
      </style><ha-card>
        <div class="head"><ha-icon icon="mdi:robot-vacuum"></ha-icon><div class="t"><div class="n">${esc(name)}</div><div class="s">${esc(label)}${a.status && a.status !== label ? " · " + esc(a.status) : ""}</div></div>${bat}</div>
        <div class="row">${btn("start", "mdi:play", "Start", !!(f & F.START) && state !== "cleaning", "p")}${btn("pause", "mdi:pause", "Pause", !!(f & F.PAUSE) && state === "cleaning")}${btn("stop", "mdi:stop", "Stop", !!(f & F.STOP) && (active || state === "paused"))}${btn("return_to_base", "mdi:home-import-outline", "Dock", !!(f & F.RETURN_HOME) && state !== "docked")}${btn("locate", "mdi:map-marker", "Locate", !!(f & F.LOCATE))}</div>
        ${speeds.length ? `<div class="fan">${speeds.map((s) => `<button data-fan="${esc(s)}" class="${s === a.fan_speed ? "on" : ""}">${esc(String(s).replace(/_/g, " "))}</button>`).join("")}</div>` : ""}
      </ha-card>`;
      this._root.querySelectorAll("button[data-s]").forEach((b) => b.addEventListener("click", () => this._call(b.dataset.s)));
      this._root.querySelectorAll("button[data-fan]").forEach((b) => b.addEventListener("click", () => this._call("set_fan_speed", { fan_speed: b.dataset.fan })));
    }
  }
  class YadashVacuumCardEditor extends HTMLElement {
    setConfig(c) { this._c = c; this._draw(); }
    set hass(h) { this._hass = h; if (this._f) this._f.hass = h; }
    _draw() {
      if (!this._f) {
        this._f = document.createElement("ha-form");
        this._f.computeLabel = (s) => ({ entity: "Vacuum", name: "Name (empty: from the vacuum)" })[s.name] || s.name;
        this._f.schema = [{ name: "entity", required: true, selector: { entity: { domain: "vacuum" } } }, { name: "name", selector: { text: {} } }];
        this._f.addEventListener("value-changed", (e) => {
          const v = e.detail.value, cfg = { ...this._c, ...v };
          for (const k of Object.keys(cfg)) if (cfg[k] === "" || cfg[k] == null) delete cfg[k];   // untouched defaults are not written
          this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: cfg }, bubbles: true, composed: true }));
        });
        this.append(this._f);
      }
      this._f.hass = this._hass; this._f.data = { entity: this._c.entity || "", name: this._c.name || "" };
    }
  }
  customElements.define("yadash-vacuum-card", YadashVacuumCard);
  customElements.define("yadash-vacuum-card-editor", YadashVacuumCardEditor);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "yadash-vacuum-card", name: "Vacuum (YADASH)", description: "Any vacuum: status, battery, start / pause / stop / dock / locate, fan speed.", preview: false });
})();
