/* card-styles: auto-loaded by custom_components/card_styles. Fixed CSS per card, without card-mod: any dashboard card can take a `styles` option.
     styles: |                          CSS inside the card (its shadow root): ha-card { ... }, :host { ... } (= the card element itself)
       ha-card { border: none }
     styles:                            or per level, like card-mod's dict form:
       ".": ":host { margin-top: 12px }"        this card's own shadow root
       "mushroom-template-chip$":               every element matching the selector (in this root), then inside ITS shadow root
         "mushroom-chip$": "ha-card { box-shadow: none }"
       "ha-card": "..."                         a selector without $ = that CSS added to this same root (as card-mod does)
   The CSS is added once as a shared stylesheet (adoptedStyleSheets: identical CSS on many cards = one sheet), placed before the card's own
   styles, exactly where card-mod puts its CSS: a rule only beats the card's built-in one with a higher specificity or !important, as with card-mod. Parts that are drawn later
   (chips, inner elements) are looked for again a few times over ~5 s; nothing keeps watching, so it costs nothing afterwards.
   Values that change: `style_vars` turns an entity's state or attribute into a CSS variable on the card (computed in the browser, no server
   template), for the static CSS to use:
     style_vars:
       bg: { entity: sensor.room_x, attribute: bg }                     -> --bg: <that attribute>
       alert: { entity: sensor.room_x, attribute: alert, map: { "0": none, "*": block }, default: none }   -> --alert: none / block
     styles: "ha-card { background: var(--bg) } ha-tile-icon::after { display: var(--alert) }"
   (value: the state, or `attribute`; `map` translates values, "*" = any other value; `default` when the value is missing; a variable whose value is
   empty is removed.) Deliberately NOT supported: templates (Jinja / JS). Theme-wide card styling: not here.
   Hooks: hui-card (Home Assistant's wrapper around every dashboard card, also inside stacks) and setConfig of card types (registered later, or a known
   list of Home Assistant / Mushroom types; more via window.CARD_STYLES = { tags: ["my-card"] }).
   Re-check after big frontend updates. */
(() => {
  if (window.__cardStyles) return; window.__cardStyles = true;
  const SHEETS = new Map();
  const sheet = css => { let s = SHEETS.get(css); if (!s) { s = new CSSStyleSheet(); try { s.replaceSync(css); } catch (e) { console.warn("card-styles: bad CSS", e); } SHEETS.set(css, s); } return s; };
  const add = (roots, root, css) => {
    if (!css) return;
    if (!roots.has(root)) roots.set(root, new Set());
    roots.get(root).add(sheet(css));
  };
  const styledRoots = new WeakMap();
  const replaceSheets = (el, next) => {
    const previous = el.__cardStylesSheets || new Map();
    for (const root of new Set([...previous.keys(), ...next.keys()])) {
      let state = styledRoots.get(root);
      if (!state) styledRoots.set(root, state = { owners: new Map(), inserted: new Set() });
      if (next.has(root)) state.owners.set(el, next.get(root)); else state.owners.delete(el);
      const own = root.adoptedStyleSheets.filter(s => !state.inserted.has(s));
      const added = new Set([...state.owners.values()].flatMap(s => [...s]).reverse().filter(s => !own.includes(s)));
      root.adoptedStyleSheets = [...added, ...own];
      state.inserted = added;
      if (!state.owners.size) styledRoots.delete(root);
    }
    el.__cardStylesSheets = next;
  };
  const RETRY = [0, 60, 250, 700, 1500, 3000, 5000];
  // one level: `st` is a CSS string or a { key: value } map; `root` = a shadow root. Returns true when everything was found.
  const level = (roots, root, st) => {
    if (!root || st === undefined || st === null) return false;
    if (typeof st === "string") { add(roots, root, st); return true; }
    if (typeof st !== "object") return true;
    let done = true;
    for (const [k, v] of Object.entries(st)) {
      if (k === "." || k === "") { if (typeof v === "string") add(roots, root, v); else done = level(roots, root, v) && done; continue; }
      if (k.endsWith("$")) {
        let els = []; try { els = [...root.querySelectorAll(k.slice(0, -1).trim())]; } catch (e) { continue; }
        if (!els.length) { done = false; continue; }
        for (const el of els) { if (!el.shadowRoot) { done = false; continue; } done = level(roots, el.shadowRoot, v) && done; }
      } else if (typeof v === "string") add(roots, root, v.includes("{") ? v : `${k}{${v}}`);   // full CSS, or declarations for that selector
    }
    return done;
  };
  const apply = (el, st) => {
    if (!el || el.__cardStylesFor?.styles === st || (!st && !el.__cardStylesFor)) return;
    const job = el.__cardStylesFor = { styles: st };
    if (!st) { replaceSheets(el, new Map()); return; }
    const run = i => {
      if (el.__cardStylesFor !== job) return;
      const roots = new Map(), done = level(roots, el.shadowRoot, st);
      replaceSheets(el, roots);
      if (!done && i + 1 < RETRY.length) setTimeout(() => run(i + 1), RETRY[i + 1] - RETRY[i]);
    };
    if (el.updateComplete && typeof el.updateComplete.then === "function") el.updateComplete.then(() => run(0), () => run(0)); else run(0);
  };
  const stylesOf = c => (c && typeof c === "object" && c.type !== "custom:bubble-card" ? c.styles : undefined);   // Bubble Card reads its own `styles` (CSS with JS / Jinja templates)
  // style_vars: CSS variables from entity states / attributes, set on the card element (they inherit into its shadow root)
  const setVars = (el, sv, hass) => {
    if (!el) return;
    const prev = el.__cardStylesVars || (el.__cardStylesVars = new Map());
    const vars = Object.entries(sv || {}).filter(([, d]) => d && typeof d === "object");
    const names = new Set(vars.map(([name]) => "--" + name.replace(/^--/, "")));
    for (const [prop, old] of prev) {
      if (names.has(prop)) continue;
      if (old.inline) el.style.setProperty(prop, old.inline, old.priority); else el.style.removeProperty(prop);
      prev.delete(prop);
    }
    for (const [name, d] of vars) {
      const st = hass?.states?.[d.entity];
      let v = !st ? undefined : d.attribute ? st.attributes[d.attribute] : st.state;
      v = v === undefined || v === null ? undefined : String(v);
      if (d.map && typeof d.map === "object") {   // "*" = any other (present) value; default = missing value
        const has = k => Object.prototype.hasOwnProperty.call(d.map, k);
        v = v === undefined ? (d.default !== undefined ? String(d.default) : undefined) : has(v) ? String(d.map[v]) : has("*") ? String(d.map["*"]) : (d.default !== undefined ? String(d.default) : v);
      }
      else if (v === undefined && d.default !== undefined) v = String(d.default);
      const prop = "--" + name.replace(/^--/, "");
      let record = prev.get(prop);
      if (!record) {
        record = { inline: el.style.getPropertyValue(prop), priority: el.style.getPropertyPriority(prop) };
        prev.set(prop, record);
      }
      if ("value" in record && record.value === v) continue;
      record.value = v;
      if (v === undefined || v === "") el.style.removeProperty(prop); else el.style.setProperty(prop, v);
    }
  };
  // full-row marker: a style containing "data-full-row" gets that attribute on the card element while the card spans (nearly) its whole row, so
  // `:host(:not([data-full-row])) x { display: none }` hides x on half-width cards whatever the device. Follows resizing (grid_options edits, rotation).
  // The row is the nearest grid above the card (a section, a grid card, a pop-up grid): stacks in between are as wide as the card, so they do not count.
  const rowOf = hc => { for (let p = hc, i = 0; i < 12; i++) { p = p.parentElement || (p.parentNode && p.parentNode.host); if (!p) break;
    const d = getComputedStyle(p).display; if (d === "grid" || d === "inline-grid") return p; } return hc.parentElement; };
  // fit-name marker: a style containing "--fit-name" (e.g. `:host { --fit-name: 1 }`) makes the name of a tile / Mushroom card smaller, down to 80%,
  // while it does not fit on its one line (a long name on a half-width card). Still too long: the usual ellipsis. A name that fits is not touched.
  // Measured when the card or its row resizes (same observer as the full-row marker), nothing else.
  const nameOf = r => { if (!r) return null; const t = r.querySelector("ha-tile-info > [slot=primary]"); if (t) return [t, t.parentElement];
    const m = r.querySelector("mushroom-state-info"), p = m && m.shadowRoot && m.shadowRoot.querySelector(".primary"); return p ? [p, p] : null; };
  const fitName = el => {   // false = the name is not drawn yet
    const n = nameOf(el.shadowRoot); if (!n) return false;
    const [t, box] = n, avail = box.clientWidth;
    if (!avail) return true;   // hidden (a closed pop-up): measured when it opens
    const cur = parseFloat(getComputedStyle(t).fontSize); if (!t.style.fontSize) t.__fitBase = cur;
    const base = t.__fitBase || cur, rg = document.createRange(); rg.selectNodeContents(t);
    const w = rg.getBoundingClientRect().width * base / cur;   // the name's width at the normal size
    if (w <= avail) t.style.removeProperty("font-size");
    else t.style.fontSize = Math.max(base * 0.8, Math.floor(base * avail / w * 10) / 10 - 0.1) + "px";
    return true;
  };
  const trackRow = (hc, el, st) => {
    const s = typeof st === "string" ? st : JSON.stringify(st), row = /data-full-row/.test(s), fit = /--fit-name/.test(s);
    const key = Number(row) + 2 * Number(fit), prev = hc.__cardStylesRow;
    if (prev?.el === el && prev.key === key) return;
    if (hc.__cardStylesRO) { hc.__cardStylesRO.disconnect(); hc.__cardStylesRO = null; }
    if (prev?.el) {
      prev.el.removeAttribute("data-full-row");
      if (prev.key & 2) nameOf(prev.el.shadowRoot)?.[0].style.removeProperty("font-size");
    }
    hc.__cardStylesRow = { el, key };
    if (!el || !key || typeof ResizeObserver === "undefined") return;
    let rowEl = null;
    const ro = hc.__cardStylesRO = new ResizeObserver(() => { const p = rowOf(hc); if (p && p !== rowEl) { if (rowEl) ro.unobserve(rowEl); ro.observe(rowEl = p); }
      const w = hc.offsetWidth, pw = p ? p.clientWidth : 0, full = pw > 0 && w >= pw * 0.9;
      if (row) el.toggleAttribute("data-full-row", full);
      if (fit && !fitName(el) && el.updateComplete) el.updateComplete.then(() => requestAnimationFrame(() => { if (hc.__cardStylesRO === ro) fitName(el); })); });
    ro.observe(hc);
  };
  // 1) hui-card: after it has built / updated its card, style the card element
  const patchHuiCard = C => {
    const P = C && C.prototype; if (!P || P.__cardStyles) return; P.__cardStyles = true;
    const up = P.updated;
    P.updated = function () { const r = up ? up.apply(this, arguments) : undefined; const c = this.config || this._config, st = stylesOf(c);
      const el = this._element || this.firstElementChild || this.shadowRoot?.firstElementChild;
      const old = this.__cardStylesElement;
      if (old && old !== el) { apply(old, undefined); setVars(old, undefined); }
      this.__cardStylesElement = st || c?.style_vars ? el : null;
      if (this.__cardStylesElement || old === el) {
        apply(el, st);
        setVars(el, c?.style_vars, this.hass || el?.hass);
      }
      trackRow(this, this.__cardStylesElement, st);
      return r; };
  };
  customElements.whenDefined("hui-card").then(() => patchHuiCard(customElements.get("hui-card")));
  // 2) card types registered after this script: setConfig (cards created outside hui-card, e.g. inside some custom cards)
  const patchCard = C => {
    const P = C && C.prototype; if (!P || typeof P.setConfig !== "function" || P.__cardStylesSC) return; P.__cardStylesSC = true;
    const sc = P.setConfig;
    P.setConfig = function (c) { const r = sc.apply(this, arguments); apply(this, stylesOf(c));
      this.__cardStylesSV = c && c.style_vars;
      if (this.__cardStylesSV) followHass(this);
      if (this.__cardStylesVars || this.__cardStylesSV) setVars(this, this.__cardStylesSV, this.hass ?? this.__cardStylesLastHass);
      return r; };
  };
  // style_vars on a card created outside hui-card (e.g. the card inside a conditional card): follow its own hass, per instance
  // (set up here, after construction: Lit defines its property accessors only when the first element is created)
  const followHass = el => {
    if (el.__cardStylesHass) return; el.__cardStylesHass = true;
    let hd = null; for (let q = el; q && !hd; q = Object.getPrototypeOf(q)) hd = Object.getOwnPropertyDescriptor(q, "hass");
    const cur = el.hass;
    if (hd && (hd.set || hd.get)) {
      Object.defineProperty(el, "hass", { configurable: true, enumerable: true, get() { return hd.get ? hd.get.call(this) : hd.value; },
        set(v) { this.__cardStylesLastHass = v; if (hd.set) hd.set.call(this, v); else hd.value = v; if (this.__cardStylesSV) setVars(this, this.__cardStylesSV, v); } });
    } else {
      let val = cur; Object.defineProperty(el, "hass", { configurable: true, enumerable: true, get() { return val; }, set(v) { val = v; if (this.__cardStylesSV) setVars(this, this.__cardStylesSV, v); } });
    }
    if (cur) setVars(el, el.__cardStylesSV, cur);
  };
  const def = customElements.define.bind(customElements);
  customElements.define = function (name, cls, opts) { try { patchCard(cls); } catch (e) {} return def(name, cls, opts); };
  // card types that may already be registered before this script (setConfig is looked up on every call, so patching later still works)
  const KNOWN = ["hui-vertical-stack-card", "hui-horizontal-stack-card", "hui-grid-card", "hui-tile-card", "hui-entities-card", "hui-entity-card", "hui-button-card",
    "hui-glance-card", "hui-heading-card", "hui-markdown-card", "hui-thermostat-card", "hui-picture-entity-card", "hui-picture-glance-card", "hui-shortcut-card",
    "hui-area-card", "hui-history-graph-card", "hui-statistics-graph-card", "hui-sensor-card", "hui-gauge-card", "hui-map-card", "hui-weather-forecast-card",
    "mushroom-chips-card", "mushroom-template-card", "mushroom-entity-card", "mushroom-light-card", "mushroom-person-card", "mushroom-climate-card",
    "mushroom-select-card", "mushroom-cover-card", "mushroom-fan-card", "mushroom-media-player-card", "mushroom-vacuum-card", "mushroom-title-card", "yadash-chips-card"]
    .concat((window.CARD_STYLES && window.CARD_STYLES.tags) || []);
  KNOWN.forEach(t => customElements.whenDefined(t).then(() => patchCard(customElements.get(t))));
  window.cardStyles = { apply, setVars };   // for other scripts: window.cardStyles.apply(cardElement, styles)
})();
