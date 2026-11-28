/* glass: the engine of the Glass theme (custom_components/glass_theme). A theme can only set CSS variables; this applies the ones it
   cannot reach on its own, by adding one small stylesheet to each component type (no card-mod):
   - the card rim: a light edge on ha-card (clearest along the straight top and bottom edges, fading into the corners), on button / panel-like
     cards (CARD_RIM list), drawn as ha-card::before. Theme variables: glass-rim-display (block = on; unset or none = off), glass-rim-edge,
     glass-rim-mid, glass-rim-faint.
   - the buttons and sliders INSIDE cards (Home Assistant tile features / more-info controls: ha-control-button,
     ha-control-slider, ha-control-number-buttons, ha-control-select-menu, ha-control-select (mode bars),
     ha-control-circular-slider (thermostat ring), ha-outlined-icon-button (thermostat +/-); Mushroom: mushroom-button, mushroom-slider, mushroom-input-number; Bubble Card slider fill; vacuum map card buttons).
     Only the DEFAULT (grey / inactive) look changes: colours a card sets from outside (a lit light's slider, an active button) still win.
     Theme variables: glass-control-bg (HA controls, shown at 20% by HA), glass-control-fill (Mushroom controls), glass-slider-fill-opacity,
     glass-control-rim (box-shadow), glass-control-flat-rim, glass-control-hover (mouse-only tint; default 5% of the text colour).
   Without the variables nothing changes, so other themes are untouched.
   No glass inside glass: a control inside another glass control, an element with the attribute glass-surface, or an element
   matching window.GLASS_CONTROLS = { surfaces: ["css selector", ...] } is flat (no fill; only glass-control-flat-rim, e.g. a hairline).
   Auto-loaded by custom_components/glass_theme. Reaches into the components' shadow roots: re-check after big frontend updates. */
(() => {
  if (window.__glassControls) return; window.__glassControls = true;
  const RIM = "var(--glass-control-rim, none)";
  const HV = "var(--glass-control-hover,rgba(var(--rgb-primary-text-color,128,128,128),.05))";
  const TINT = `background-image:linear-gradient(${HV},${HV})`;   // over the control's own background colour
  const hover = css => `@media (hover:hover) and (pointer:fine){${css}}`;
  const CARD = hover(`ha-card:hover{${TINT}}`);   // Mushroom tiles/chips: tint on top of the card colour
  const CSS = {
    "ha-control-button": `:host{--control-button-background-color:var(--glass-control-bg,var(--disabled-color))}
      .button:not(:focus-visible){box-shadow:${RIM}}
      ${hover(`.button:not(:disabled):hover::before{opacity:calc(var(--control-button-background-opacity) + .08)}`)}`,
    "ha-control-slider": `:host{--control-slider-background:var(--glass-control-bg,var(--disabled-color));--control-slider-inset-shadow:${RIM}}
      .slider .slider-track-bar{opacity:var(--glass-slider-fill-opacity,1)}`,   // HA draws this inset shadow in .slider::after, above the track
    "ha-control-select-menu": `:host{--control-select-menu-background-color:var(--glass-control-bg,var(--disabled-color))}
      .select-anchor:not(:focus-visible){box-shadow:${RIM}}`,   // dropdowns (tile select feature, Mushroom select card)
    "ha-control-select": `:host{--control-select-background:var(--glass-control-bg,var(--disabled-color))}
      .container{box-shadow:${RIM};border-radius:var(--control-select-border-radius)}`,   // hvac/fan/preset mode bars (card features, thermostat card)
    "ha-control-circular-slider": `:host{--control-circular-slider-background:var(--glass-control-bg,var(--disabled-color))}`,   // thermostat / humidifier ring track
    "ha-outlined-icon-button": `:host{border-radius:50%;background:var(--glass-control-fill,none);box-shadow:${RIM}}
      ${hover(`:host(:not([disabled]):hover){${TINT}}`)}`,   // thermostat card +/- (outline colour stays: HA sets it per mode)
    "ha-control-number-buttons": `:host{--control-number-buttons-background-color:var(--glass-control-bg,var(--disabled-color))}
      .container{box-shadow:${RIM};border-radius:var(--control-number-buttons-border-radius)}
      ${hover(`.button:not([disabled]):hover{${TINT}}`)}`,   // target temperature +/- (tile feature)
    "mushroom-input-number": `:host{--bg-color:var(--glass-control-fill,rgba(var(--rgb-primary-text-color),0.05))}
      .container{box-shadow:${RIM}}
      ${hover(`.button:not(:disabled):hover{${TINT}}`)}`,   // Mushroom climate / number +/- control
    "mushroom-button": `:host{--bg-color:var(--glass-control-fill,rgba(var(--rgb-primary-text-color),0.05))}
      .button{box-shadow:${RIM}}
      ${hover(`:host(:not([disabled])) .button:hover{${TINT}}`)}`,
    "mushroom-slider": `:host{--bg-color-inactive:var(--glass-control-fill,rgba(var(--rgb-disabled),0.2))}
      .slider::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:${RIM};pointer-events:none;z-index:1}
      .slider .slider-track-active{opacity:var(--glass-slider-fill-opacity,1)}`,
    "xvmc-icons-wrapper": `.icons-list{background:none !important;overflow:visible;gap:8px}
      xvmc-icon{display:block;background:var(--glass-control-fill,transparent);box-shadow:${RIM};border-radius:var(--glass-control-radius,14px);overflow:hidden}
      ${hover(`xvmc-icon:hover{${TINT}}`)}`,   // vacuum map card: separate glass buttons instead of one shared bar
    "bubble-card": `.bubble-range-fill.slider-use-light-color,.bubble-range-fill.slider-use-accent-color{opacity:var(--glass-slider-fill-opacity,1)}`,   // Bubble Card slider fill (its own hidden state, opacity 0 !important, still wins)   // above the track (a shadow on .slider itself is covered by it)
    // whole Mushroom tiles and chips (hover tint only; not glass surfaces, see nested())
    "mushroom-template-card": CARD, "mushroom-entity-card": CARD, "mushroom-person-card": CARD, "mushroom-chip": CARD,
  };
  // card rim (was a card-mod rule in the theme): only on button / panel-like cards, so invisible chip rows get none
  const CARD_RIM = ["hui-tile-card", "mushroom-template-card", "mushroom-light-card", "mushroom-entity-card", "mushroom-climate-card", "mushroom-vacuum-card",
    "mushroom-fan-card", "mushroom-select-card", "mushroom-cover-card", "mushroom-media-player-card", "hui-area-card", "hui-shortcut-card", "hui-entities-card",
    "hui-thermostat-card", "hui-markdown-card", "apexcharts-card", "mhi-ac-card", "blind-dual-card", "price-bars", "alert-glance", "camera-snapshot-card",
    "advanced-media-card", "power-flow-card-plus", "weather-icon", "xiaomi-vacuum-map-card"];
  const RIM_CSS = `ha-card::before{content:"";display:var(--glass-rim-display,none);position:absolute;inset:calc(-1 * var(--ha-card-border-width, 1px));border-radius:inherit;padding:1px;pointer-events:none;z-index:1;
    background:linear-gradient(90deg,var(--glass-rim-faint) 0%,var(--glass-rim-mid) 7%,var(--glass-rim-edge) 20%,var(--glass-rim-edge) 80%,var(--glass-rim-mid) 93%,var(--glass-rim-faint) 100%);
    -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}`;
  const RIMS = new Set(CARD_RIM);
  // a card whose own styles (card_mod / styles) draw ha-card::before (e.g. an idle player tile's rings) keeps it: no rim there
  const ownBefore = el => { const c = el.__glassCfg || el._config || el.config; let j = ""; try { j = JSON.stringify(c && (c.card_mod || c.styles) || ""); } catch (e) {} return j.includes("::before"); };
  const CARDS = new Set(["mushroom-template-card", "mushroom-entity-card", "mushroom-person-card", "mushroom-chip", ...CARD_RIM]);
  const sheets = {};
  const sheet = tag => { if (!sheets[tag]) { const s = new CSSStyleSheet(); s.replaceSync(tag === "\u0000rim" ? RIM_CSS : CSS[tag]); sheets[tag] = s; } return sheets[tag]; };
  // no glass inside glass: a control inside another glass control or a glass bar (e.g. a text bar with buttons) stays flat
  const SURF = () => (window.GLASS_CONTROLS && window.GLASS_CONTROLS.surfaces) || [];   // extra CSS selectors of glass bars/surfaces
  const nested = el => {
    const extra = SURF();
    for (let n = el.parentNode || el.host; n; n = n.parentNode || n.host) {
      if (n.nodeType !== 1) continue;
      if ((CSS[n.localName] && !CARDS.has(n.localName)) || n.hasAttribute("glass-surface") || (extra.length && extra.some(q => { try { return n.matches(q); } catch (e) { return false; } }))) return true;
    }
    return false;
  };
  const adopt = el => {
    const r = el.shadowRoot, tag = el.localName; if (!r || !(CSS[tag] || RIMS.has(tag))) return false;
    let list = r.adoptedStyleSheets;
    if (CSS[tag]) { const s = sheet(tag); if (!list.includes(s)) list = [...list, s]; }
    if (RIMS.has(tag)) { const s = sheet("\u0000rim"), want = !ownBefore(el), has = list.includes(s); if (want && !has) list = [...list, s]; else if (!want && has) list = list.filter(x => x !== s); }
    if (list !== r.adoptedStyleSheets) r.adoptedStyleSheets = list;
    if (!CARDS.has(tag) && nested(el)) ["--glass-control-bg", "--glass-control-fill"].forEach(v => el.style.setProperty(v, "transparent")), el.style.setProperty("--glass-control-rim", "var(--glass-control-flat-rim, none)");
    return true;
  };
  const patch = cls => {
    const p = cls && cls.prototype; if (!p || p.__glassPatched) return; p.__glassPatched = true;
    const cc = p.connectedCallback, fu = p.firstUpdated;
    p.connectedCallback = function () { const r = cc ? cc.apply(this, arguments) : undefined; adopt(this); return r; };
    p.firstUpdated = function () { const r = fu ? fu.apply(this, arguments) : undefined; adopt(this); return r; };   // Lit creates the shadow root during the first connect: catch it either way
    // a class defined before this script keeps its original connectedCallback (the registry caches it), and non-Lit cards have no
    // firstUpdated: setConfig is looked up on every call, so it catches those; the shadow root may come later, hence the next-frame retry
    const sc = p.setConfig;
    if (typeof sc === "function") p.setConfig = function (c) { this.__glassCfg = c; const r = sc.apply(this, arguments); if (!adopt(this)) requestAnimationFrame(() => adopt(this)); return r; };
  };
  // patch before the elements are defined where possible, else as soon as they are
  const def = customElements.define.bind(customElements);
  customElements.define = function (name, cls, opts) { if (CSS[name] || RIMS.has(name)) patch(cls); return def(name, cls, opts); };
  // elements upgraded before the patch: one sweep through the open shadow roots once each tag is defined
  const sweep = (root, tag, n = { c: 0 }) => {
    if (!root || n.c > 20000) return; const all = root.querySelectorAll("*");
    for (const e of all) { n.c++; if (e.localName === tag) adopt(e); if (e.shadowRoot) sweep(e.shadowRoot, tag, n); }
  };
  [...new Set([...Object.keys(CSS), ...RIMS])].forEach(tag => customElements.whenDefined(tag).then(() => { patch(customElements.get(tag)); sweep(document, tag); }));
})();
