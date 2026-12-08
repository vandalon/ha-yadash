/* glass: the engine of the Glass theme (custom_components/glass_theme). A theme can only set CSS variables; this applies the ones it
   cannot reach on its own, by adding one small stylesheet to each component type (no card-mod):
   - the card rim: a light edge on ha-card (clearest along the straight top and bottom edges, fading into the corners), on button / panel-like
     cards (CARD_RIM list), drawn as ha-card::before. Theme variables: glass-rim-display (block = on; unset or none = off), glass-rim-edge,
     glass-rim-mid, glass-rim-faint.
   - the buttons and sliders INSIDE cards (Home Assistant tile features / more-info controls: ha-control-button,
     ha-control-slider, ha-control-number-buttons, ha-control-select-menu, ha-control-select (mode bars),
     ha-control-circular-slider (thermostat ring), ha-outlined-icon-button (thermostat +/-); Mushroom: mushroom-button, mushroom-slider, mushroom-input-number; YADASH light slider fill (reads glass-slider-fill-opacity itself); vacuum map card buttons).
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
  // THE button look, one place for every card: glass-button-fill / -rim / -text / -opacity (glass.yaml). Without them (another theme) the old look.
  // --glass-feat-* is the per-element switch: nested() sets it flat for a button inside a glass bar. Sliders, toggles and switches do not use it.
  const BF = "var(--glass-feat-fill,var(--glass-button-fill,var(--glass-control-bg,var(--disabled-color))))", BO = "var(--glass-feat-opacity,var(--glass-button-opacity,.2))";
  const BR = "var(--glass-feat-rim,var(--glass-button-rim,var(--glass-control-rim,none)))", BT = d => `var(--glass-feat-text,var(--glass-button-text,${d}))`;
  // the glass finish: a soft top-to-bottom sheen over the fill (glass-button-sheen, a gradient) and a blur of what is behind (glass-button-blur).
  // The thin bright top edge is part of glass-button-rim (an inset shadow).
  const SH = "var(--glass-feat-sheen,var(--glass-button-sheen,none))", BL = "var(--glass-feat-blur,var(--glass-button-blur,none))";
  const GLASSY = sel => `${sel}{-webkit-backdrop-filter:${BL};backdrop-filter:${BL}}`;
  // a button of our own cards: the glass button, or (another theme) its own look `orig`. Coloured / selected / toggle buttons are left out by the selectors.
  const OWN = orig => `background:${SH},var(--glass-feat-fill,var(--glass-button-fill,${orig}));box-shadow:var(--glass-feat-rim,var(--glass-button-rim,none));-webkit-backdrop-filter:${BL};backdrop-filter:${BL}`;
  const OWN_TEXT = BT("inherit");
  const BFILL = "var(--glass-feat-fill,var(--glass-button-fill,var(--glass-control-fill,none)))";   // own / Mushroom buttons that have no 20% layer
  const HV = "var(--glass-control-hover,rgba(var(--rgb-primary-text-color,128,128,128),.05))";
  const TINT = `background-image:linear-gradient(${HV},${HV})`;   // over the control's own background colour
  const hover = css => `@media (hover:hover) and (pointer:fine){${css}}`;
  const CARD = hover(`ha-card:hover{${TINT}}`);   // Mushroom tiles/chips: tint on top of the card colour
  const CSS = {
    "hui-root": `.header:has(~ hui-view-container[style*="--glass-tab-fade"]) ha-tab-group::part(scroll-button){background:none}`,   // tab bar arrows: HA fades from the top bar colour of the user's own theme, a dark block over a glass view (its theme sits on hui-view-container)
    "ha-control-button": `:host{--control-button-background-color:${BF};--control-button-background-opacity:${BO}}
      .button:not(:focus-visible){box-shadow:${BR}} .button:not(:disabled){color:${BT('var(--control-button-icon-color)')}} .button{isolation:isolate} .button::before{background-image:${SH};z-index:-1} ${GLASSY('.button')}
      ${hover(`.button:not(:disabled):hover::before{opacity:calc(var(--control-button-background-opacity) + .08)}`)}`,
    "ha-control-slider": `:host{--control-slider-background:var(--glass-control-bg,var(--disabled-color));--control-slider-inset-shadow:${RIM}}
      .slider .slider-track-bar{opacity:var(--glass-slider-fill-opacity,1)}`,   // HA draws this inset shadow in .slider::after, above the track
    "ha-control-select-menu": `:host{--control-select-menu-background-color:${BF};--control-select-menu-background-opacity:${BO}}
      .select-anchor:not(.select-disabled){color:${BT('var(--primary-text-color)')}} .select-anchor::before{z-index:-1;background-image:${SH}} ${GLASSY('.select-anchor')}   /* the fill goes behind the text */
      .select-anchor:not(:focus-visible){box-shadow:${BR}}`,   // dropdowns (tile select feature, Mushroom select card)
    // mode bars (ha-control-select: hvac / fan / preset modes) keep Home Assistant's own look: one track with a coloured selection (owner's choice)
    // ... with one change (owner's option 2, as drawn): no inner padding, so the selected block touches the track edge; track and block both have
    // 12px round corners on all sides. Colours stay HA's.
    "ha-control-select": `:host{--control-select-padding:0px !important;--control-select-border-radius:12px !important;--control-select-button-border-radius:12px !important}
      .option.selected{z-index:1}
      :host(:not([vertical])) .option.selected+.option:hover::before{border-start-start-radius:0;border-end-start-radius:0;inset-inline-start:-12px;width:calc(100% + 12px)}
      :host(:not([vertical])) .option:hover:has(+.option.selected)::before{border-start-end-radius:0;border-end-end-radius:0;width:calc(100% + 12px)}`,   // the selected pill stays round and on top; a hovered neighbour is square on that side and reaches under it, so its colour (not the track) fills the corners: no wedge, no seam
    "ha-control-circular-slider": `:host{--control-circular-slider-background:var(--glass-control-bg,var(--disabled-color))}`,   // thermostat / humidifier ring track
    "ha-outlined-icon-button": `:host{border-radius:50%;background:${SH},${BFILL};box-shadow:${BR};-webkit-backdrop-filter:${BL};backdrop-filter:${BL}}
      ${hover(`:host(:not([disabled]):hover){${TINT}}`)}`,   // thermostat card +/- (outline colour stays: HA sets it per mode)
    "ha-control-number-buttons": `:host{--control-number-buttons-background-color:${BF};--control-number-buttons-background-opacity:${BO}}
      :host(:not([disabled])){color:${BT('var(--primary-text-color)')}}
      .value::before{z-index:-1;background-image:${SH}} ${GLASSY('.value')}   /* HA draws the fill over the number (fine at 20%): a solid fill goes behind it */
      .container{box-shadow:${BR};border-radius:var(--control-number-buttons-border-radius)}
      ${hover(`.button:not([disabled]):hover{${TINT}}`)}`,   // target temperature +/- (tile feature)
    "mushroom-input-number": `:host{--bg-color:var(--glass-feat-fill,var(--glass-button-fill,var(--glass-control-fill,rgba(var(--rgb-primary-text-color),0.05))))}
      .container{box-shadow:${BR}}
      ${hover(`.button:not(:disabled):hover{${TINT}}`)}`,   // Mushroom climate / number +/- control
    "mushroom-button": `:host{--bg-color:var(--glass-feat-fill,var(--glass-button-fill,var(--glass-control-fill,rgba(var(--rgb-primary-text-color),0.05))))}
      .button{box-shadow:${BR}}
      ${hover(`:host(:not([disabled])) .button:hover{${TINT}}`)}`,
    "mushroom-slider": `:host{--bg-color-inactive:var(--glass-control-fill,rgba(var(--rgb-disabled),0.2))}
      .slider::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:${RIM};pointer-events:none;z-index:1}
      .slider .slider-track-active{opacity:var(--glass-slider-fill-opacity,1)}`,
    // our own cards: their plain buttons get the glass button (sliders, toggles, segmented choices and coloured "on" buttons keep their look)
    "tv-remote-card": `button:not(.on):not(.ok):not(.chip.on){${OWN("var(--secondary-background-color,rgba(127,127,127,.2))")}} button:not(.on):not(.ok):not(.off):not([disabled]){color:${OWN_TEXT}}`,
    "atv-touchpad": `.row button:not(.on):not(.paused),.src:not(.tiles) button:not(.on){${OWN("var(--rs)")}}`,   // the buttons only: the touchpad surface (--rs) stays
    "webos-touchpad": `.row button:not(.on):not(.paused),.src:not(.tiles) button:not(.on){${OWN("var(--rs)")}}`,   // the buttons only: the touchpad surface (--rs) stays
    "alert-list": `.ig:not(.arm){${OWN("rgba(127,127,127,.16)")};color:${BT("var(--primary-text-color)")};opacity:.55} .ig:not(.arm):hover,.ig:not(.arm):focus-visible{opacity:1}`,   // Ignore
    "yadash-hide-opening": `.ig:not(.arm){${OWN("rgba(127,127,127,.16)")};color:${BT("var(--primary-text-color)")};opacity:.55} .ig:not(.arm):hover,.ig:not(.arm):focus-visible{opacity:1}`,   // Hide in the doors pop-up (alert-glance.js): the same button as Ignore
    "yadash-top-power": `.x:not(.arm){${OWN("rgba(127,127,127,.16)")};color:${BT("var(--primary-text-color)")};opacity:.55} .x:not(.arm):hover,.x:not(.arm):focus-visible{opacity:1}`,   // the hide eye in "Live top power users" (yadash-graph.js): the same button as Hide in the doors pop-up
    "yadash-vacuum-card": `button:not(.p){${OWN("var(--secondary-background-color)")}}`,
    "chat-assistant": `.chip{${OWN("transparent")};border-color:var(--glass-button-border,var(--divider-color,rgba(127,127,127,.35)))}`,
    "sonos-favorites": `.chip:not(.on){${OWN("var(--glass-control-fill,var(--secondary-background-color))")}}`,
    "mhi-ac-card": `.rb,.m:not(.on),.d3:not(.on){${OWN("rgba(127,127,127,.14)")}}`,
    "xvmc-icons-wrapper": `.icons-list{background:none !important;overflow:visible;gap:8px}
      xvmc-icon{display:block;background:${BFILL};box-shadow:${BR};border-radius:var(--glass-control-radius,14px);overflow:hidden}
      ${hover(`xvmc-icon:hover{${TINT}}`)}`,   // vacuum map card: separate glass buttons instead of one shared bar
    // whole Mushroom tiles and chips (hover tint only; not glass surfaces, see nested())
    "mushroom-template-card": CARD, "mushroom-entity-card": CARD, "mushroom-person-card": CARD, "mushroom-chip": CARD, "yadash-chip": CARD,
    // Bubble Card: the rim follows the corners of its surface (.bubble-container), and a light slider keeps the edge of our own slider
    "bubble-card": `ha-card{position:relative;border-radius:var(--bubble-border-radius,var(--ha-card-border-radius,18px)) !important}
      .bubble-button-slider-container{box-shadow:var(--yadash-slider-shadow,var(--bubble-box-shadow,none)) !important}
      .bubble-container:not(:has(.bubble-range-fill)) .bubble-sub-button.background-off,.bubble-temperature-container{background:var(--glass-button-sheen,none),var(--glass-button-fill,var(--bubble-sub-button-background-color)) !important;-webkit-backdrop-filter:var(--glass-button-blur,none);backdrop-filter:var(--glass-button-blur,none);box-shadow:var(--glass-button-rim,none) !important;color:var(--glass-button-text,inherit) !important}
      .bubble-container:not(:has(.bubble-range-fill)) .bubble-sub-button.background-off *,.bubble-temperature-container *{color:var(--glass-button-text,inherit) !important}
      .bubble-sub-button-icon,.bubble-climate-minus-button-icon,.bubble-climate-plus-button-icon{opacity:1 !important}
      .bubble-color-background{opacity:var(--glass-color-bg-opacity,1) !important}
      .bubble-name{color:var(--glass-card-name-color,var(--primary-text-color))}
      .bubble-state:not(.state-without-name){opacity:var(--glass-card-state-opacity,.7) !important}`,   // buttons on a card (not a light slider's own): a lighter glass with a clear rim, full-strength icons
  };
  // card rim (was a card-mod rule in the theme): only on button / panel-like cards, so invisible chip rows get none
  const CARD_RIM = ["hui-tile-card", "yadash-light-slider", "yadash-room-tile", "mushroom-template-card", "mushroom-light-card", "mushroom-entity-card", "mushroom-climate-card", "mushroom-vacuum-card",
    "mushroom-fan-card", "mushroom-select-card", "mushroom-cover-card", "mushroom-media-player-card", "hui-area-card", "hui-shortcut-card", "hui-entities-card",
    "hui-thermostat-card", "hui-markdown-card", "apexcharts-card", "yadash-graph-card", "mhi-ac-card", "blind-dual-card", "price-bars", "alert-glance", "camera-snapshot-card",
    "advanced-media-card", "power-flow-card-plus", "hui-energy-distribution-card", "bubble-card", "weather-icon", "xiaomi-vacuum-map-card"];
  const RIM_CSS = `ha-card::before{content:"";display:var(--glass-rim-display,none);position:absolute;inset:calc(-1 * var(--ha-card-border-width, 1px));border-radius:inherit;padding:1px;pointer-events:none;z-index:1;
    background:linear-gradient(90deg,var(--glass-rim-faint) 0%,var(--glass-rim-mid) 7%,var(--glass-rim-edge) 20%,var(--glass-rim-edge) 80%,var(--glass-rim-mid) 93%,var(--glass-rim-faint) 100%);
    -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}`;
  const RIMS = new Set(CARD_RIM);
  // a card whose own styles (card_mod / styles) draw ha-card::before (e.g. an idle player tile's rings) keeps it: no rim there
  const ownBefore = el => { const c = el.__glassCfg || el._config || el.config; let j = ""; try { j = JSON.stringify(c && (c.card_mod || c.styles) || ""); } catch (e) {} return j.includes("::before"); };
  // Bubble cards that are not one surface (a row of sub-buttons, a separator, a pop-up): no rim, like the invisible Mushroom chip rows
  const noRim = el => { const c = el.__glassCfg || el._config || el.config; return el.localName === "bubble-card" && !!c && ["sub-buttons", "separator", "pop-up", "horizontal-buttons-stack", "empty-column"].includes(c.card_type); };
  const CARDS = new Set(["mushroom-template-card", "mushroom-entity-card", "mushroom-person-card", "mushroom-chip", "yadash-chip", ...CARD_RIM,
    "tv-remote-card", "atv-touchpad", "webos-touchpad", "sonos-player", "alert-list", "yadash-vacuum-card", "chat-assistant", "sonos-favorites"]);   // cards, not glass bars
  // the YADASH edit dialogs are in the page itself (no shadow root): one page stylesheet. Save / Add (primary), Remove (warn) and links keep theirs;
  // the bottom bar is a glass bar already, so its buttons stay as they are.
  try { const d = new CSSStyleSheet(); d.replaceSync(`.hd-panel .hd-btn:not(.primary):not(.warn):not(.link){${OWN("rgba(255,255,255,.12)")}}`); document.adoptedStyleSheets = [...document.adoptedStyleSheets, d]; } catch (e) {}
  const sheets = {};
  const sheet = tag => { if (!sheets[tag]) { const s = new CSSStyleSheet(); s.replaceSync(tag === "\u0000rim" ? RIM_CSS : CSS[tag]); sheets[tag] = s; } return sheets[tag]; };
  // no glass inside glass: a control inside another glass control or a glass bar (e.g. a text bar with buttons) stays flat
  const SURF = () => (window.GLASS_CONTROLS && window.GLASS_CONTROLS.surfaces) || [];   // extra CSS selectors of glass bars/surfaces
  const nested = el => {
    const extra = SURF();
    for (let n = el.parentNode || el.host; n; n = n.parentNode || n.host) {
      if (n.nodeType !== 1) continue;
      if ((CSS[n.localName] && !CARDS.has(n.localName) && n.localName !== "hui-root") ||   /* hui-root has CSS for its tab arrows only: not a glass bar */ n.hasAttribute("glass-surface") || (extra.length && extra.some(q => { try { return n.matches(q); } catch (e) { return false; } }))) return true;
    }
    return false;
  };
  const adopt = el => {
    const r = el.shadowRoot, tag = el.localName; if (!r || !(CSS[tag] || RIMS.has(tag))) return false;
    let list = r.adoptedStyleSheets;
    if (CSS[tag]) { const s = sheet(tag); if (!list.includes(s)) list = [...list, s]; }
    if (RIMS.has(tag)) { const s = sheet("\u0000rim"), want = !ownBefore(el) && !noRim(el), has = list.includes(s); if (want && !has) list = [...list, s]; else if (!want && has) list = list.filter(x => x !== s); }
    if (list !== r.adoptedStyleSheets) r.adoptedStyleSheets = list;
    if (!CARDS.has(tag) && nested(el)) ["--glass-control-bg", "--glass-control-fill", "--glass-feat-fill"].forEach(v => el.style.setProperty(v, "transparent")), ["--glass-feat-sheen", "--glass-feat-blur"].forEach(v => el.style.setProperty(v, "none")), ["--glass-control-rim", "--glass-feat-rim"].forEach(v => el.style.setProperty(v, "var(--glass-control-flat-rim, none)"));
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
  // docked sidebar on a glass view: the sidebar uses the profile theme, the glass theme sits on hui-view-container (marked by
  // --glass-tab-fade). While such a view is shown, the sidebar takes the view's colours: the see-through top bar tint over the view
  // background (that one is position:fixed over the whole window, so it runs on under the sidebar). The narrow pop-out drawer keeps its
  // own look. Re-checked on navigation and after each hui-root update (view or theme change), no polling.
  const SB = { "--sidebar-background-color": "--app-header-background-color", "--sidebar-text-color": "--primary-text-color",
    "--sidebar-icon-color": "--secondary-text-color", "--sidebar-selected-icon-color": "--primary-color",
    "--sidebar-selected-text-color": "--primary-color", "--sidebar-menu-button-background-color": "" };
  let sbQueued = false;
  const sidebar = () => { if (sbQueued) return; sbQueued = true; requestAnimationFrame(() => {
    sbQueued = false;
    const main = document.querySelector("home-assistant")?.shadowRoot?.querySelector("home-assistant-main"), sb = main?.shadowRoot?.querySelector("ha-sidebar");
    if (!sb) return;
    const lov = main.shadowRoot.querySelector("partial-panel-resolver > ha-panel-lovelace");
    const vc = lov?.shadowRoot?.querySelector("hui-root")?.shadowRoot?.querySelector("hui-view-container");
    const here = lov?.panel?.url_path === decodeURIComponent(location.pathname.split("/")[1] || "");   // the panel may still be swapping
    const on = !!(here && vc && (vc.getAttribute("style") || "").includes("--glass-tab-fade") && !sb.hasAttribute("narrow"));
    if (on) { const cs = getComputedStyle(vc); for (const [k, v] of Object.entries(SB)) sb.style.setProperty(k, v ? cs.getPropertyValue(v).trim() : "transparent"); sb.__glassSb = true; }
    else if (sb.__glassSb) { for (const k of Object.keys(SB)) sb.style.removeProperty(k); sb.__glassSb = false; }
  }); };
  customElements.whenDefined("hui-root").then(() => {
    const p = customElements.get("hui-root").prototype, u = p.updated;
    p.updated = function () { const r = u ? u.apply(this, arguments) : undefined; sidebar(); return r; };
    sidebar();
  });
  window.addEventListener("location-changed", sidebar); window.addEventListener("popstate", sidebar);
})();
