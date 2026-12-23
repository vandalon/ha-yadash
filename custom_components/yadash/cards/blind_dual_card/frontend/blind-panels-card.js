/* blind-panels-card: several top-down/bottom-up blinds drawn as panes of one wall, plus a scene bar.
   config: { type: custom:blind-panels-card, title?: "Curtains" ("" = no header), color?: any CSS colour (default theme primary),
             height?: 150 (px), fabric?: pleated | flat, show_state?: true,
             windows: [{ name, entity_top, entity_bottom, navigation_path?: "#hash" (tap; default = more-info) }],
             scenes?: [{ entity (scene/script), name?, icon? }] }
   Position = how far each rail has moved in from its edge (0 = rail at the edge; both 0 = fully covered), like blind-dual-card.
   Drag the dots to move a rail (sent on release); tap a pane = navigation_path or more-info.
   Touch screens: hold a dot still for drag_hold ms (default 350, 0 = grab at once) before it moves, so scrolling past the card never moves a blind;
   moving earlier scrolls and shows drag_hint ("Press and hold to move"; false = none). */
(() => {
  const css = `
    :host{--acc:var(--primary-color)}
    ha-card{padding:14px;overflow:hidden}
    .hd{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin:0 2px 12px}
    .hd .n{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .hd .s{font-size:12px;color:var(--secondary-text-color);white-space:nowrap}
    .wall{display:flex;gap:3px;border-radius:20px;overflow:hidden;background:color-mix(in srgb,var(--primary-text-color) 4%,transparent)}
    .p{flex:1;position:relative;cursor:pointer;background:color-mix(in srgb,var(--primary-text-color) 3%,transparent);-webkit-tap-highlight-color:transparent}
    .f{position:absolute;left:0;right:0;background:color-mix(in srgb,var(--acc) 45%,transparent);transition:top .25s,bottom .25s}
    .d{position:absolute;left:50%;width:40px;height:40px;margin:-20px;touch-action:pan-y;cursor:grab;display:flex;align-items:center;justify-content:center;z-index:1}
    .d::after{content:"";width:10px;height:10px;border-radius:50%;background:#fff;box-shadow:0 0 0 4px rgba(255,255,255,.15),0 1px 3px rgba(0,0,0,.4);transition:transform .15s}
    .d.on::after{transform:scale(1.35)}
    .drag .f{transition:none}
    /* fabric: pleated (default) = pleat lines with light/dark folds, darker side edges, rails as bars; flat = plain tint */
    .pleated .f{background:linear-gradient(90deg,rgba(0,0,0,.22),transparent 14%,transparent 86%,rgba(0,0,0,.22)),
      repeating-linear-gradient(180deg,color-mix(in srgb,var(--acc) 62%,transparent) 0,color-mix(in srgb,var(--acc) 34%,transparent) 5px,color-mix(in srgb,var(--acc) 62%,transparent) 6px);
      box-shadow:0 2px 6px rgba(0,0,0,.25)}
    .pleated .f::before,.pleated .f::after{content:"";position:absolute;left:0;right:0;height:5px;background:color-mix(in srgb,var(--acc) 70%,#fff 12%)}
    .pleated .f::before{top:0}.pleated .f::after{bottom:0}
    .caps{display:flex;gap:3px;margin-top:8px}
    .cap{flex:1;min-width:0;text-align:center;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .cap span{display:block;font-weight:400;font-size:11px;color:var(--secondary-text-color);margin-top:1px}
    .seg{display:flex;gap:2px;margin-top:14px;padding:3px;border-radius:14px;background:color-mix(in srgb,var(--primary-text-color) 5%,transparent)}
    .seg button{flex:1;min-width:0;display:flex;align-items:center;justify-content:center;gap:4px;border:0;background:none;color:var(--secondary-text-color);font:inherit;font-size:12px;font-weight:600;padding:8px 2px;border-radius:11px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background .2s,color .2s;-webkit-tap-highlight-color:transparent}
    .seg button ha-icon{--mdc-icon-size:16px;flex:none}
    .seg button.on{background:color-mix(in srgb,var(--acc) 28%,transparent);color:var(--primary-text-color)}
    .seg:empty{display:none}`;
  const fire = (el, type, detail) => el.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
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

  class BlindPanelsCard extends HTMLElement {
    setConfig(c) {
      if (!Array.isArray(c.windows) || !c.windows.length) throw new Error("windows: add at least one window (entity_top + entity_bottom)");
      c.windows.forEach((w, i) => { if (!w || !w.entity_top || !w.entity_bottom) throw new Error(`windows[${i}]: entity_top and entity_bottom are required`); });
      this._resetGesture();
      this._c = c; this._over = {};
      if (!this.shadowRoot) this.attachShadow({ mode: "open" });
      this.style.setProperty("--acc", c.color || "var(--primary-color)");
      this._build();
    }
    _build() {
      const c = this._c, r = this.shadowRoot, title = c.title === undefined ? "Curtains" : c.title;
      r.innerHTML = `<style>${css}</style><ha-card class="${c.fabric === "flat" ? "flat" : "pleated"}">
        ${title ? `<div class="hd"><div class="n"></div><div class="s"></div></div>` : ""}
        <div class="wall" style="height:${Number(c.height) > 0 ? Number(c.height) : 150}px"></div>
        <div class="caps"></div><div class="seg"></div></ha-card>`;
      if (title) r.querySelector(".hd .n").textContent = title;
      const wall = r.querySelector(".wall"), caps = r.querySelector(".caps"), seg = r.querySelector(".seg");
      this._p = c.windows.map((w, i) => {
        const p = document.createElement("div"); p.className = "p";
        p.innerHTML = `<div class="f"></div><div class="d" data-r="t" data-no-swipe data-no-hold></div><div class="d" data-r="b" data-no-swipe data-no-hold></div>`;   // data-no-swipe: pop-ups (popup-card) leave these touches alone
        p.addEventListener("click", () => {
          if (this._justDragged) return;
          if (w.navigation_path) { history.pushState(null, "", w.navigation_path); fire(window, "location-changed", {}); window.dispatchEvent(new HashChangeEvent("hashchange")); }
          else fire(this, "hass-more-info", { entityId: w.entity_bottom });
        });
        p.querySelectorAll(".d").forEach(d => this._dragHandle(d, i));
        wall.appendChild(p);
        const cap = document.createElement("div"); cap.className = "cap"; cap.innerHTML = `<div class="nm"></div>${c.show_state === false ? "" : "<span></span>"}`;
        cap.querySelector(".nm").textContent = w.name || (this._hass && this._hass.states[w.entity_bottom] && this._hass.states[w.entity_bottom].attributes.friendly_name) || `Window ${i + 1}`;
        caps.appendChild(cap);
        return { p, f: p.querySelector(".f"), dt: p.querySelector('[data-r="t"]'), db: p.querySelector('[data-r="b"]'), s: cap.querySelector("span") };
      });
      (c.scenes || []).filter(s => s && s.entity).forEach(s => {
        const b = document.createElement("button");
        if (s.icon) { const ic = document.createElement("ha-icon"); ic.icon = s.icon; b.appendChild(ic); }
        b.appendChild(document.createTextNode(s.name || (this._hass && this._hass.states[s.entity] && this._hass.states[s.entity].attributes.friendly_name) || s.entity));
        b.addEventListener("click", () => {
          const [dom] = s.entity.split(".");
          this._hass.callService(dom === "script" ? "script" : "scene", "turn_on", { entity_id: s.entity });
          seg.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));   // brief feedback (scene state cannot tell which one is active)
          clearTimeout(this._segT); this._segT = setTimeout(() => b.classList.remove("on"), 1500);
        });
        seg.appendChild(b);
      });
      if (this._hass) this._draw();
    }
    set hass(h) { const first = !this._hass; if (!first) { const t = hassTrack(this, h, this._c); if (!t) return; h = t; } else this.__ht = null; this._hass = h; if (first && this._c) this._build(); else if (!this._drag) this._draw(); else this.__ht = null; }   // redraw only when its blinds / scenes changed
    _pos(e) { const s = this._hass && this._hass.states[e]; if (!s || s.state === "unavailable" || s.state === "unknown") return null; const p = s.attributes.current_position; return Number.isFinite(p) ? p : (s.state === "closed" ? 0 : 100); }
    _tb(i) { const w = this._c.windows[i], o = this._over[i] || {}; return [o.t ?? this._pos(w.entity_top), o.b ?? this._pos(w.entity_bottom)]; }
    _draw() {
      if (!this._hass || !this._p) return;
      let closed = 0, open = 0, missing = 0;
      this._p.forEach((x, i) => {
        const [t, b] = this._tb(i), H = x.p.clientHeight || 150, k = 12 / H * 100;   // dots stay 12px inside the pane
        x.f.style.top = (t ?? 0) + "%"; x.f.style.bottom = (b ?? 0) + "%";
        x.dt.style.visibility = t == null ? "hidden" : ""; x.db.style.visibility = b == null ? "hidden" : "";
        x.dt.style.top = Math.min(100 - k, Math.max(k, t)) + "%";
        x.db.style.top = Math.min(100 - k, Math.max(k, 100 - b)) + "%";
        const cov = Math.max(0, 100 - t - b);
        if (t == null || b == null) missing++; else if (t === 0 && b === 0) closed++; else if (cov === 0) open++;
        if (x.s) x.s.textContent = t == null || b == null ? "Position unavailable" : t === 0 && b === 0 ? "Closed" : cov === 0 ? "Open" : `${cov}% covered`;
      });
      const s = this.shadowRoot.querySelector(".hd .s"), n = this._p.length;
      if (s) s.textContent = missing ? "Position unavailable" : closed === n ? "All closed" : open === n ? "All open" : closed ? `${closed} of ${n} closed` : `${n - open} of ${n} partly covered`;
    }
    disconnectedCallback() { this._resetGesture(); this._over = {}; }
    connectedCallback() { this._draw(); }
    _resetGesture() {
      clearTimeout(this._gt);
      this._g = null;
      const drag = this._drag;
      this._drag = null;
      if (drag) {
        drag.d.classList.remove("on");
        if (drag.d.hasPointerCapture?.(drag.id)) drag.d.releasePointerCapture(drag.id);
      }
      this.shadowRoot?.querySelector(".wall")?.classList.remove("drag");
    }
    _dragHandle(d, i) {
      const pane = () => this._p[i].p;
      d.addEventListener("click", ev => ev.stopPropagation());
      // a rail drag must not reach pop-up swipe-to-close / page scroll handlers (they listen to touch events, not pointer events)
      d.addEventListener("touchstart", ev => ev.stopPropagation(), { passive: true });
      d.addEventListener("touchmove", ev => { ev.stopPropagation(); if (this._drag && ev.cancelable) ev.preventDefault(); }, { passive: false });   // grabbed: the page stays still
      const start = ev => {
        try { d.setPointerCapture(ev.pointerId); } catch (e) {}
        const [t, b] = this._tb(i);
        if ((d.dataset.r === "t" ? t : b) == null) return;
        // both rails at the same spot (fabric gathered): pick the rail on the first movement
        this._drag = { i, id: ev.pointerId, value: null, r: t != null && b != null && Math.abs(100 - b - t) < 3 ? null : d.dataset.r, y0: ev.clientY, d };
        d.classList.add("on"); this.shadowRoot.querySelector(".wall").classList.add("drag");
      };
      // touch: hold the dot still for drag_hold ms (default 350) to grab it, so scrolling past the card never moves a blind; mouse: grab at once
      const hold = () => (this._c.drag_hold === undefined ? 350 : +this._c.drag_hold || 0);
      d.addEventListener("pointerdown", ev => {
        if (!this._hass || ev.button !== 0 || !ev.isPrimary || this._drag || this._g) return;
        ev.preventDefault(); ev.stopPropagation(); clearTimeout(this._gt); this._g = null;
        if (ev.pointerType !== "touch" || !hold()) return start(ev);
        const g = this._g = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, ev };
        this._gt = setTimeout(() => { if (this._g !== g || !d.isConnected) return; this._g = null; try { window.dispatchEvent(new CustomEvent("haptic", { detail: "medium" })); } catch (e) {} try { d.animate([{ transform: "scale(1)", boxShadow: "0 0 0 0 rgba(255,255,255,.7)" }, { transform: "scale(1.6)", offset: .4 }, { transform: "scale(1)", boxShadow: "0 0 0 46px rgba(255,255,255,0)" }], { duration: 450, easing: "ease-out" });
          const w = this.shadowRoot.querySelector(".wall"); if (w) w.animate([{ filter: "brightness(1)" }, { filter: "brightness(1.35)", offset: .3 }, { filter: "brightness(1)" }], { duration: 400 }); } catch (e) {} start(g.ev); }, hold());   // the hold registered, it moves now: the dot grows with a ring that spreads past the finger, and the curtain area flashes (a finger hides the dot itself)
      });
      d.addEventListener("pointermove", ev => {
        const g = this._g; if (!g || ev.pointerId !== g.id || Math.hypot(ev.clientX - g.x, ev.clientY - g.y) <= 8) return;
        clearTimeout(this._gt); this._g = null; this._hint(pane(), ev.clientX, ev.clientY);   // moved before the hold: a scroll; tell how to move the blind (above the finger)
      });
      ["pointerup", "pointercancel"].forEach(t => d.addEventListener(t, ev => { if (ev.pointerId === this._g?.id) { clearTimeout(this._gt); this._g = null; } }));
      d.addEventListener("pointermove", ev => {
        const g = this._drag; if (!g || g.d !== d || g.id !== ev.pointerId) return;
        const box = pane().getBoundingClientRect(), f = Math.round(Math.min(1, Math.max(0, (ev.clientY - box.top) / box.height)) * 100);
        const w = this._c.windows[i], t0 = this._pos(w.entity_top), b0 = this._pos(w.entity_bottom);
        if (!g.r) { const dy = ev.clientY - g.y0; if (Math.abs(dy) < 4) return; g.r = dy > 0 ? (b0 > 0 ? "b" : "t") : (t0 > 0 ? "t" : "b"); }
        this._over[i] = g.value = g.r === "t" ? { t: Math.min(f, 100 - (b0 ?? 0)) } : { b: Math.min(100 - f, 100 - (t0 ?? 0)) };
        this._draw();
      });
      const end = ev => {
        const g = this._drag; if (!g || g.d !== d || g.id !== ev.pointerId) return;
        this._resetGesture();
        const value = g.value, w = this._c.windows[i], overlay = this._over;
        if (!value) return;
        const clear = () => {
          if (this._over !== overlay || overlay[i] !== value) return;
          delete overlay[i]; this._draw();
        };
        if (ev.type === "pointerup") {
          const top = value.t != null;
          if (this._pos(top ? w.entity_top : w.entity_bottom) == null) { clear(); return; }
          this._justDragged = true; setTimeout(() => (this._justDragged = false), 300);
          setTimeout(clear, 1500);
          try {
            Promise.resolve(this._hass.callService("cover", "set_cover_position", {
              entity_id: top ? w.entity_top : w.entity_bottom, position: top ? value.t : value.b,
            })).catch(clear);
          } catch (e) { clear(); }
        } else clear();
      };
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) d.addEventListener(type, end);
    }
    _hint(el, fx, fy) {   // short pill just above the finger (fx, fy), never under it (owner 2026-12-11); no point: over the pane. In a fixed layer on the page so nothing laid over the card can cover it; at most every 4 s
      const text = this._c.drag_hint === undefined ? "Press and hold to move" : this._c.drag_hint;
      if (!text || Date.now() - (this._hintT || 0) < 4000) return;
      this._hintT = Date.now();
      let h = document.getElementById("bpc-drag-hint");
      if (!h) { h = document.createElement("div"); h.id = "bpc-drag-hint"; h.setAttribute("aria-live", "polite"); document.body.appendChild(h); }
      const r = el.getBoundingClientRect(), fin = typeof fx === "number" && typeof fy === "number";
      h.textContent = text;
      const HH = 32, x = fin ? Math.max(90, Math.min(innerWidth - 90, fx)) : r.left + r.width / 2;   // HH: the pill's height; x kept on screen for a pill of about 180 px
      const y = !fin ? r.top + r.height / 2 : fy - 56 - HH / 2 > 8 ? fy - 56 - HH / 2 : fy + 72 + HH / 2;   // centre 56 px above the finger (the fingertip covers about 40 px); no room above: well below it, clear of the hand
      h.style.cssText = "position:fixed;z-index:2147483000;pointer-events:none;left:" + x + "px;top:" + y + "px;" +
        "transform:translate(-50%,-50%) translateY(6px);opacity:0;transition:opacity .2s,transform .2s;padding:6px 12px;border-radius:14px;background:rgba(0,0,0,.8);" +
        "-webkit-backdrop-filter:var(--yadash-lite-blur,blur(8px));backdrop-filter:var(--yadash-lite-blur,blur(8px));color:#fff;font:13px/1.3 var(--ha-font-family-body, sans-serif);white-space:nowrap";
      requestAnimationFrame(() => { h.style.opacity = "1"; h.style.transform = "translate(-50%,-50%)"; });
      clearTimeout(window.__bpcHintTo); window.__bpcHintTo = setTimeout(() => { h.style.opacity = "0"; h.style.transform = "translate(-50%,-50%) translateY(6px)"; }, 2500);
    }
    getCardSize() { return 4; }
    getGridOptions() { return { columns: "full", rows: "auto", min_columns: 6 }; }
    static getConfigElement() { return document.createElement("blind-panels-card-editor"); }
    static getStubConfig(hass) {
      const ids = Object.keys((hass && hass.states) || {}).filter(e => e.startsWith("cover.") && e.endsWith("_top"));
      const w = ids.map(e => ({ entity_top: e, entity_bottom: e.replace(/_top$/, "_bottom") })).filter(x => hass.states[x.entity_bottom]).slice(0, 3);
      return { windows: w.length ? w : [{ entity_top: "", entity_bottom: "" }] };
    }
  }

  // Visual editor: ha-form with selectors for every option; unknown keys (card_mod ...) are kept, untouched defaults not written.
  const LABELS = {
    title: ["Title", "Empty = no header"], color: ["Colour", "Any CSS colour, e.g. #4fc3f7 or var(--accent-color); empty = theme primary"],
    height: ["Pane height"], fabric: ["Fabric", "Pleated = pleat lines and rails, flat = plain colour"], show_state: ["Show state under each pane"],
    windows: ["Windows", "Each pane = one top-down/bottom-up blind"], scenes: ["Scene buttons", "Scenes or scripts in a bar below the panes"],
    name: ["Name"], entity_top: ["Top rail cover"], entity_bottom: ["Bottom rail cover"], navigation_path: ["Tap opens", "e.g. #blind-left (pop-up); empty = more-info"],
    entity: ["Scene or script"], icon: ["Icon"],
    drag_hold: ["Hold before dragging (touch)", "A dot must be held still this long before it moves, so scrolling never moves a blind; 0 = at once"],
  };
  const SCHEMA = [
    { name: "title", selector: { text: {} } },
    { name: "windows", required: true, selector: { object: { multiple: true, label_field: "name", description_field: "entity_bottom", fields: {
      name: { selector: { text: {} } },
      entity_top: { required: true, selector: { entity: { domain: "cover" } } },
      entity_bottom: { required: true, selector: { entity: { domain: "cover" } } },
      navigation_path: { selector: { text: {} } } } } } },
    { name: "scenes", selector: { object: { multiple: true, label_field: "name", description_field: "entity", fields: {
      entity: { required: true, selector: { entity: { domain: ["scene", "script"] } } },
      name: { selector: { text: {} } },
      icon: { selector: { icon: {} } } } } } },
    { type: "expandable", title: "Look", icon: "mdi:palette", schema: [
      { name: "color", selector: { text: {} } },
      { name: "height", selector: { number: { min: 80, max: 400, step: 10, mode: "slider", unit_of_measurement: "px" } } },
      { name: "fabric", selector: { select: { mode: "dropdown", options: [{ value: "pleated", label: "Pleated" }, { value: "flat", label: "Flat" }] } } },
      { name: "show_state", selector: { boolean: {} } },
      { name: "drag_hold", selector: { number: { min: 0, max: 1000, step: 50, mode: "slider", unit_of_measurement: "ms" } } },
    ] },
  ];
  const FIELDS = SCHEMA.flatMap(x => x.schema || [x]).map(x => x.name);
  class BlindPanelsCardEditor extends HTMLElement {
    setConfig(c) { this._c = { ...c }; this._render(); }
    set hass(h) { this._hass = h; if (this._f) this._f.hass = h; }
    _render() {
      if (!this._f) {
        const f = (this._f = document.createElement("ha-form"));
        f.schema = SCHEMA;
        f.computeLabel = s => (LABELS[s.name] || [s.title || s.name])[0];
        f.computeHelper = s => (LABELS[s.name] || [])[1] || "";
        f.addEventListener("value-changed", e => { e.stopPropagation(); this._changed(e.detail.value || {}); });
        this.appendChild(f);
      }
      const c = this._c;
      this._f.data = { ...c, title: c.title === undefined ? "Curtains" : c.title, height: c.height ?? 150, fabric: c.fabric || "pleated", show_state: c.show_state !== false, drag_hold: c.drag_hold ?? 350 };
      if (this._hass) this._f.hass = this._hass;
    }
    _changed(v) {
      const c = this._c, out = { ...c, type: c.type || "custom:blind-panels-card" };
      FIELDS.forEach(k => { const x = v[k]; if (x === undefined || x === null || (x === "" && k !== "title") || (Array.isArray(x) && !x.length && k !== "windows")) delete out[k]; else out[k] = x; });
      if (out.title === "Curtains" && !("title" in c)) delete out.title;
      if (out.height === 150 && !("height" in c)) delete out.height;
      if (out.show_state === true && !("show_state" in c)) delete out.show_state;
      if (out.fabric === "pleated" && !c.fabric) delete out.fabric;
      if (out.drag_hold === 350 && !("drag_hold" in c)) delete out.drag_hold;
      this._c = out;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: out }, bubbles: true, composed: true }));
    }
  }
  if (!customElements.get("blind-panels-card")) customElements.define("blind-panels-card", BlindPanelsCard);
  if (!customElements.get("blind-panels-card-editor")) customElements.define("blind-panels-card-editor", BlindPanelsCardEditor);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "blind-panels-card", name: "Blind panels card", description: "Several top-down/bottom-up blinds as panes of one wall, with scene buttons", preview: false });
})();
