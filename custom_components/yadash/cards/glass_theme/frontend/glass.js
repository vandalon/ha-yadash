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
     glass-control-rim (box-shadow), glass-control-flat-rim, glass-control-hover (mouse-only tint; default 12% of the text colour).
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
  const GLASSY = sel => `${sel}{-webkit-backdrop-filter:var(--yadash-lite-blur,${BL});backdrop-filter:var(--yadash-lite-blur,${BL})}`;
  // a button of our own cards: the glass button, or (another theme) its own look `orig`. Coloured / selected / toggle buttons are left out by the selectors.
  const OWN = orig => `background:${SH},var(--glass-feat-fill,var(--glass-button-fill,${orig}));box-shadow:var(--glass-feat-rim,var(--glass-button-rim,none));-webkit-backdrop-filter:var(--yadash-lite-blur,${BL});backdrop-filter:var(--yadash-lite-blur,${BL})`;
  const OWN_TEXT = BT("inherit");
  const BFILL = "var(--glass-feat-fill,var(--glass-button-fill,var(--glass-control-fill,none)))";   // own / Mushroom buttons that have no 20% layer
  const HV = "var(--glass-control-hover,rgba(var(--rgb-primary-text-color,128,128,128),.12))";
  const TINT = `background-image:linear-gradient(${HV},${HV})`;
  const HOVER = `background-image:var(--glass-hover-bg,linear-gradient(${HV},${HV}));box-shadow:var(--glass-hover-shadow,none);-webkit-backdrop-filter:var(--yadash-lite-blur,var(--glass-hover-filter,none));backdrop-filter:var(--yadash-lite-blur,var(--glass-hover-filter,none))`;   // a track button under the mouse: thick glass (glass-hover-*; light mode), else the tint   // over the control's own background colour
  const hover = css => `@media (hover:hover) and (pointer:fine){${css}}`;
  const CARD = hover(`ha-card:hover{${TINT}}`);   // Mushroom tiles/chips: tint on top of the card colour
  // THE track (owner's final button design): every group of buttons on a tile is one flat glass track with 12px corners and bare icons.
  // The current state is a solid lit block (glass-track-lit); an action that runs (cool, closing, cleaning, unlocked) is a block in the
  // domain colour with a white icon; a pressed button (glass-track-pressed) tucks 12px under a lit neighbour. Tiles: 36px high, 48px slots.
  // Theme variables (glass.yaml): glass-track-fill / -sheen / -rim / -blur / -opacity / -radius / -gap / -lit / -lit-text / -pressed /
  // -run-text / -clear / -none / -slot / -fit / -push / -num / -num-button / -thermo / -thermo-flex. Without them (another theme) HA's own look.
  // Each value has HA's own as its fallback; a custom property that refers to a missing token is unset, so HA's value is used.
  const T = (n, fb) => `var(--glass-track-${n}${fb === undefined ? "" : "," + fb})`;
  // the track tokens fed into the glass button variables that the controls below already read (BF, BO, BR, SH, BL)
  const TRACK_VARS = "--glass-feat-fill:var(--glass-track-fill);--glass-feat-sheen:var(--glass-track-sheen);--glass-feat-rim:var(--glass-track-rim);--glass-feat-blur:var(--glass-track-blur);--glass-feat-opacity:var(--glass-track-opacity)";
  const CLEAR_VARS = "--glass-feat-fill:var(--glass-track-clear);--glass-feat-sheen:var(--glass-track-none);--glass-feat-rim:var(--glass-track-none);--glass-feat-blur:var(--glass-track-none);--glass-feat-opacity:var(--glass-track-clear-opacity)";
  // a pressed button next to a lit block: square on that side, 12px under it (the lit block is on top), so no wedge shows
  const LIT = ":is([glass-lit],[glass-run])";
  const TUCK = `ha-control-button-group>ha-control-button:not([glass-lit]):not([glass-run]){--control-button-background-opacity:0 !important}   /* in a track only the state block has a fill: a disabled neighbour with HA's fill left a wedge of track between two round blocks */
  ha-control-button-group>ha-control-button{flex:${T("tile-flex","1 1 20px")};min-width:${T("tile-slot","0px")};--glass-feat-rim:none !important}   /* HA: flex 1, flex-basis 20px; a tile: 48px slots (min-width too: WebKit sizes the group by content, not flex-basis) */
    ha-control-button${LIT}+ha-control-button:not([disabled]):active{margin-inline-start:calc(-1 * ${T("radius")});flex-basis:calc(${T("slot")} + ${T("radius")});--glass-tuck-s:${T("radius")};--glass-btn-radius:0 ${T("radius")} ${T("radius")} 0}
    ha-control-button:not([disabled]):active:has(+ha-control-button${LIT}){margin-inline-end:calc(-1 * ${T("radius")}) !important;flex-basis:calc(${T("slot")} + ${T("radius")});--glass-tuck-e:${T("radius")};--glass-btn-radius:${T("radius")} 0 0 ${T("radius")}}`;
  const CSS = {
    "hui-root": `.header:has(~ hui-view-container[style*="--glass-tab-fade"]) ha-tab-group::part(scroll-button){background:none}`
      + `.header:has(~ hui-view-container[style*="--glass-tab-fade"]){transition:background-color .2s,backdrop-filter .2s,-webkit-backdrop-filter .2s}`
      + `:host([scrolled]) .header:has(~ hui-view-container[style*="--glass-tab-fade"]){background-color:var(--glass-bar-scrolled,transparent);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}`,   // scrolled: a tint under the see-through bar, so the icons stay readable over the cards (owner 2026-12-18)   // tab bar arrows: HA fades from the top bar colour of the user's own theme, a dark block over a glass view (its theme sits on hui-view-container)
    "ha-control-button": `:host{--control-button-background-color:${BF};--control-button-background-opacity:${BO}}
      .button:not(:focus-visible){box-shadow:${BR}} .button:not(:disabled){color:${BT('var(--control-button-icon-color)')}} .button{isolation:isolate} .button::before{background-image:${SH};z-index:-1} ${GLASSY('.button')}
      ${hover(`.button:not(:disabled):hover::before{opacity:calc(var(--control-button-background-opacity) + .08)} .button:not(:disabled):hover{${HOVER}}`)}   /* a clear track button has no fill to raise: the tint shows the hover */
      .button{border-radius:var(--glass-btn-radius,var(--control-button-border-radius));padding-inline-start:calc(var(--control-button-padding) + var(--glass-tuck-s,0px));padding-inline-end:calc(var(--control-button-padding) + var(--glass-tuck-e,0px))}
      :host(:not([glass-lit]):not([glass-run])) .button:disabled::before{opacity:0}   /* HA's grey fill on a disabled button left a wedge next to the lit block */
      :host{position:relative} :host(${LIT}){z-index:1}
      :host([glass-lit]) .button,:host([glass-lit]) .button:disabled{--control-button-background-color:${T("lit")};--control-button-background-opacity:${T("opacity")};--control-button-icon-color:${T("lit-text")};color:${T("lit-text")};cursor:default}
      :host([glass-run]) .button,:host([glass-run]) .button:disabled{--control-button-background-color:var(--glass-track-run,var(--feature-color));--control-button-background-opacity:${T("opacity")};--control-button-icon-color:${T("run-text")};color:${T("run-text")}}
      :host(:not(${LIT})) .button:not(:disabled):active{--control-button-background-color:${T("pressed")};--control-button-background-opacity:${T("opacity")}}`,   // lit / run: marked by markTrack() below; tuck: TUCK
    // a row of buttons (tile features: lock, vacuum, cover open / close; target temperature holds the number buttons): one track, no gaps
    "ha-control-button-group": `:host{--control-button-group-spacing:${T("gap","12px")};width:${T("tile-w","auto")};margin-inline-start:${T("tile-ms","0")}}
      .container{border-radius:${T("radius","0")};background:var(--glass-group-bg,var(--glass-track-sheen),var(--glass-track-fill));box-shadow:var(--glass-group-rim,${T("rim","none")});-webkit-backdrop-filter:var(--yadash-lite-blur,var(--glass-group-blur,${T("blur","none")}));backdrop-filter:var(--yadash-lite-blur,var(--glass-group-blur,${T("blur","none")}))}
      ::slotted(ha-control-button){flex:${T("tile-flex","1")};--control-button-border-radius:${T("radius","var(--ha-border-radius-md)")};${CLEAR_VARS}}`,
    "ha-control-slider": `:host{--control-slider-background:var(--glass-control-bg,var(--disabled-color));--control-slider-inset-shadow:${RIM}}
      .slider .slider-track-bar{opacity:var(--glass-slider-fill-opacity,1)}
      :host([vertical]) .slider{box-shadow:inset 0 0 0 1px rgba(255,255,255,.16),inset 0 1px 0 rgba(255,255,255,.25),0 10px 30px rgba(0,0,0,.35)}
      :host([vertical]) .slider .slider-track-background{background:linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,.03))}
      :host([vertical]) .slider .slider-track-bar{background:linear-gradient(180deg,color-mix(in srgb,var(--control-slider-color) 70%,#fff),color-mix(in srgb,var(--control-slider-color) 60%,transparent));box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 -6px 20px color-mix(in srgb,var(--control-slider-color) 50%,transparent)}`,   // the big slider of a pop-up (volume, light): frosted glass, a fill in the entity colour with a glowing top   // HA draws this inset shadow in .slider::after, above the track
    "ha-control-select-menu": `:host{${TRACK_VARS};--control-select-menu-border-radius:${T("radius","var(--ha-border-radius-lg)")};--control-select-menu-height:${T("tile-h","48px")};margin-inline-start:${T("tile-ms","0")}}
      :host{--control-select-menu-background-color:${BF};--control-select-menu-background-opacity:${BO}}
      .select-anchor{box-shadow:none}
      .select-anchor::before{border-radius:inherit;background:${T("sheen","none")},${T("fill","var(--control-select-menu-background-color)")};opacity:${T("opacity","var(--control-select-menu-background-opacity)")};box-shadow:${T("rim","none")};-webkit-backdrop-filter:var(--yadash-lite-blur,${T("blur","none")});backdrop-filter:var(--yadash-lite-blur,${T("blur","none")})}
      .select-anchor:not(.select-disabled){color:${BT('var(--primary-text-color)')}} .select-anchor::before{z-index:-1;background-image:${SH}} ${GLASSY('.select-anchor')}   /* the fill goes behind the text */
      .select-anchor:not(:focus-visible){box-shadow:${BR}}`,   // dropdowns (tile select feature, Mushroom select card)
    // mode bars (ha-control-select: hvac / fan / preset modes) keep Home Assistant's own look: one track with a coloured selection (owner's choice)
    // ... with one change (owner's option 2, as drawn): no inner padding, so the selected block touches the track edge; track and block both have
    // 12px round corners on all sides. Colours stay HA's.
    "ha-control-select": `:host{--control-select-padding:0px !important;--control-select-border-radius:${T("radius","12px")} !important;--control-select-button-border-radius:${T("radius","12px")} !important;
        width:${T("tile-w","100%")};margin-inline-start:${T("tile-ms","0")}}
      .container::before{background:${T("sheen","none")},${T("fill","var(--control-select-background)")};opacity:${T("opacity","var(--control-select-background-opacity)")};box-shadow:${T("rim","none")};-webkit-backdrop-filter:var(--yadash-lite-blur,${T("blur","none")});backdrop-filter:var(--yadash-lite-blur,${T("blur","none")})}
      .option{flex:${T("tile-flex","1")}} .option.selected{z-index:1;color:var(--glass-select-text,#fff)}
      .option:not(.selected):active::before{background-color:${T("pressed","var(--control-select-color)")};opacity:${T("opacity","var(--control-select-focused-opacity)")}}
      :host(:not([vertical])) .option.selected+.option:is(:hover,:active)::before{border-start-start-radius:0;border-end-start-radius:0;inset-inline-start:-12px;width:calc(100% + 12px)}
      :host(:not([vertical])) .option:is(:hover,:active):has(+.option.selected)::before{border-start-end-radius:0;border-end-end-radius:0;width:calc(100% + 12px)}`,   // the selected pill stays round and on top; a hovered neighbour is square on that side and reaches under it, so its colour (not the track) fills the corners: no wedge, no seam
    "ha-control-circular-slider": `:host{--control-circular-slider-background:var(--glass-control-bg,var(--disabled-color))}`,   // thermostat / humidifier ring track
    "ha-outlined-icon-button": `:host{border-radius:var(--ha-icon-button-border-radius,50%);background:${SH},${BFILL};box-shadow:${BR};-webkit-backdrop-filter:var(--yadash-lite-blur,${BL});backdrop-filter:var(--yadash-lite-blur,${BL})}
      ${hover(`:host(:not([disabled]):hover){${TINT}}`)}`,   // thermostat card +/- (outline colour stays: HA sets it per mode)
    "ha-control-number-buttons": `:host{${TRACK_VARS};--control-number-buttons-border-radius:${T("radius","var(--ha-border-radius-md)")};width:${T("tile-num","100%")};margin-inline-start:${T("tile-ms","0")}}
      .container{background:var(--glass-track-sheen,none),var(--glass-track-fill,transparent);box-shadow:${T("rim","none")};-webkit-backdrop-filter:var(--yadash-lite-blur,${T("blur","none")});backdrop-filter:var(--yadash-lite-blur,${T("blur","none")});--control-number-buttons-background-opacity:0}
      :host{--control-number-buttons-background-color:${BF};--control-number-buttons-background-opacity:${BO}} .button{width:${T("tile-num-button","35px")}}
      :host(:not([disabled])){color:${BT('var(--primary-text-color)')}}
      .value::before{z-index:-1;background-image:${SH}} ${GLASSY('.value')}   /* HA draws the fill over the number (fine at 20%): a solid fill goes behind it */
      .container{box-shadow:${BR};border-radius:var(--control-number-buttons-border-radius)}
      ${hover(`.button:not([disabled]):hover{${HOVER}}`)}`,   // target temperature +/- (tile feature)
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
    "alert-list": `.ig:not(.arm){${OWN("rgba(127,127,127,.16)")};color:${BT("var(--primary-text-color)")};opacity:.55} .ig:not(.arm):hover,.ig:not(.arm):focus-visible{opacity:1}`,   // Ignore
    "yadash-hide-opening": `.ig:not(.arm){${OWN("rgba(127,127,127,.16)")};color:${BT("var(--primary-text-color)")};opacity:.55} .ig:not(.arm):hover,.ig:not(.arm):focus-visible{opacity:1}`,   // Hide in the doors pop-up (alert-glance.js): the same button as Ignore
    "yadash-top-power": `.x:not(.arm){${OWN("rgba(127,127,127,.16)")};color:${BT("var(--primary-text-color)")};opacity:.55} .x:not(.arm):hover,.x:not(.arm):focus-visible{opacity:1}`,   // the hide eye in "Live top power users" (yadash-graph.js): the same button as Hide in the doors pop-up
    "yadash-vacuum-card": `button:not(.p){${OWN("var(--secondary-background-color)")}}`,
    "chat-assistant": `.chip{${OWN("transparent")};border-color:var(--glass-button-border,var(--divider-color,rgba(127,127,127,.35)))}`,
    "sonos-favorites": `.chip:not(.on){${OWN("var(--glass-control-fill,var(--secondary-background-color))")}}`,
    "mhi-ac-card": `.d3:not(.on){${OWN("rgba(127,127,127,.14)")}}`,   // − + and the modes are in the card's own tracks (glass-track-*)
    "xvmc-icons-wrapper": `.icons-list{background:none !important;overflow:visible;gap:8px}
      xvmc-icon{display:block;background:${BFILL};box-shadow:${BR};border-radius:var(--glass-control-radius,14px);overflow:hidden}
      ${hover(`xvmc-icon:hover{${TINT}}`)}`,   // vacuum map card: separate glass buttons instead of one shared bar
    // whole Mushroom tiles and chips (hover tint only; not glass surfaces, see nested())
    // an open dropdown list (Bubble select, vacuum mode, any HA select): glass like the pop-ups and menus, not a solid surface
    "ha-dropdown": `[part~=menu]{background:linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,.02) 60%),var(--ha-card-background,rgba(46,51,60,.5)) !important;-webkit-backdrop-filter:var(--yadash-lite-blur,blur(20px) saturate(1.6));backdrop-filter:var(--yadash-lite-blur,blur(20px) saturate(1.6));box-shadow:inset 0 1px 0 rgba(255,255,255,.14),inset 0 0 0 1px rgba(255,255,255,.08),0 10px 30px rgba(0,0,0,.35) !important}`,
    "hui-cover-open-close-card-feature": TUCK, "hui-lock-commands-card-feature": TUCK, "hui-vacuum-commands-card-feature": TUCK, "yadash-vacuum-feature": TUCK,
    "hui-target-temperature-card-feature": `ha-control-button-group{--glass-group-bg:none;--glass-group-rim:none;--glass-group-blur:none} ha-control-number-buttons{flex:${T("tile-num-flex","1")};width:${T("tile-num","100%")}}`,
    "hui-climate-preset-modes-card-feature": `ha-control-select{--control-select-color:${T("lit","var(--primary-color)")};--glass-select-text:${T("lit-text","#fff")}}`,
    // a tile: its inline track sits on the right at its own width (48px slots), 36px high
    // and no buttons on a tile of half width or less (--column-size: HA's grid; glass-track-hide-columns: 6)
    // a tile that is on: a soft tint of its state colour over the card and a stronger icon box in it (glass-tint-*; set by tintTile() below)
    "hui-tile-card": `:host([style*="--yadash-mode-tile"]) ha-card{--tile-color:var(--yadash-mode-tile) !important} :host([style*="--yadash-mode-tile"]){--glass-tint:var(--yadash-mode-tile) !important}   /* a climate in auto mode that YADASH sees heating or cooling (engine/climate_action.py): its colour, not auto amber */
      :host([glass-tint]) ha-card{--tile-color:var(--glass-tint) !important;
        background:linear-gradient(color-mix(in srgb,var(--glass-tint) var(--glass-tint-fill),transparent),color-mix(in srgb,var(--glass-tint) var(--glass-tint-fill),transparent)),var(--ha-card-background,var(--card-background-color));
}   /* the rim stays the normal glass rim (owner: no coloured border) */
      :host([glass-tint]){--glass-rim-tint:color-mix(in srgb,var(--glass-tint) 25%,transparent)}   /* the rim reflects the tint (RIM_CSS; glass-tint-rim-*: light mode only) */
      :host([glass-tint]) ha-tile-icon{--tile-icon-opacity:var(--glass-tint-icon)}
      :host([yadash-glow]) ha-card{--yd-c:var(--yd-glow-col,var(--tile-color,#ff9800));box-shadow:var(--yadash-glow-base,) var(--yadash-glow,0 0 14px 0) color-mix(in srgb,var(--yd-c) calc(var(--yadash-glow-pct,45%) * var(--yd-k,1)),transparent) !important;background-image:linear-gradient(color-mix(in srgb,var(--yd-c) calc(var(--yadash-glow-tint,0%) * var(--yd-k,1)),transparent),color-mix(in srgb,var(--yd-c) calc(var(--yadash-glow-tint,0%) * var(--yd-k,1)),transparent)) !important;border-color:color-mix(in srgb,var(--yd-c) calc(var(--yadash-glow-border,55%) * var(--yd-k,1)),var(--ha-card-border-color,var(--divider-color,transparent))) !important}   /* a tile that is on glows (any theme; set by tintTile: --yd-k = strength 0..1, a shutter by its position; --yd-glow-col = Settings > Colors). glass.yaml yadash-glow*: lit from inside. Bubble buttons: engine/bubble.py glow_css */
      :host([yadash-glow][style*="--yd-glow-col"]) ha-card{--tile-color:var(--yd-glow-col) !important}   /* the chosen colour also for the icon */
      hui-card-features[slot=features-inline]{max-width:max(0px,calc((var(--column-size,12) - var(--glass-track-hide-columns,0)) * 9999px));clip-path:inset(0 0 0 max(0px,calc((var(--glass-track-hide-columns,0) + 1 - var(--column-size,12)) * 9999px)))}
      hui-card-features{--glass-track-fill:var(--glass-track-tile-fill);--feature-button-spacing:var(--glass-track-gap);--feature-border-radius:var(--glass-track-radius);--glass-track-tile-num-flex:0 0 var(--glass-track-num);--glass-track-tile-w:var(--glass-track-fit);--glass-track-tile-ms:var(--glass-track-push);--glass-track-tile-flex:0 0 var(--glass-track-slot);--glass-track-tile-slot:var(--glass-track-slot);--glass-track-tile-num:var(--glass-track-num);--glass-track-tile-num-button:var(--glass-track-num-button);--glass-track-tile-h:var(--glass-track-height)}`,
    "mushroom-template-card": CARD, "mushroom-entity-card": CARD, "mushroom-person-card": CARD, "mushroom-chip": CARD, "yadash-chip": CARD + `ha-card{-webkit-backdrop-filter:var(--yadash-lite-blur,var(--glass-chip-blur,none));backdrop-filter:var(--yadash-lite-blur,var(--glass-chip-blur,none))}`,   // blur only where a chips card sets it (the media player)
    "advanced-media-card": `.art{filter:brightness(.8)} .src{background:linear-gradient(180deg,rgba(255,255,255,.18),rgba(255,255,255,.04) 60%),rgba(15,17,22,.38) !important;box-shadow:inset 0 1px 0 rgba(255,255,255,.4),inset 0 -1px 0 rgba(0,0,0,.35),inset 0 0 0 .75px rgba(255,255,255,.2),0 1px 3px rgba(0,0,0,.4) !important;-webkit-backdrop-filter:var(--yadash-lite-blur,blur(16px) saturate(1.6)) !important;backdrop-filter:var(--yadash-lite-blur,blur(16px) saturate(1.6)) !important;color:#fff !important} ${hover(`.src.sw:hover,.xb:hover{background:linear-gradient(180deg,rgba(255,255,255,.30),rgba(255,255,255,.10) 60%),rgba(15,17,22,.28) !important}`)}`,   // the source label at the top of the player: the same thick dark glass as its chips
    "hui-view-background": `:host{position:fixed !important;inset:0 !important;height:auto !important;background-attachment:scroll !important}`,   // the background stays still while the page scrolls (background-attachment: fixed does nothing in Safari and the HA app, and there it sizes the picture to the whole page: so scroll, on a layer that is pinned itself)
    "yadash-room-tile": CARD,   // room tiles: the same light hover tint as the other tiles
    "yadash-template-chip": `ha-state-icon{color:var(--glass-chip-icon,var(--color))}`,   // a coloured media player chip: white icon on its coloured glass
    "yadash-chips-card": `.chip-container.align-end{--chip-background:linear-gradient(180deg,rgba(255,255,255,.18),rgba(255,255,255,.04) 60%),rgba(15,17,22,.38);--chip-box-shadow:inset 0 1px 0 rgba(255,255,255,.4),inset 0 -1px 0 rgba(0,0,0,.35),inset 0 0 0 .75px rgba(255,255,255,.2),0 1px 3px rgba(0,0,0,.4);--glass-chip-blur:blur(16px) saturate(1.6);--primary-text-color:#fff;--rgb-primary-text-color:255,255,255} .chip-container.align-end [colored]{--chip-background:linear-gradient(180deg,rgba(255,255,255,.22),rgba(255,255,255,.04) 60%),rgba(33,150,243,.55);--glass-chip-icon:#fff} ${hover(`.chip-container.align-end :hover{--chip-background:linear-gradient(180deg,rgba(255,255,255,.30),rgba(255,255,255,.10) 60%),rgba(15,17,22,.28)}`)}`,   /* the media player chips sit on album art in both modes: thick dark glass, readable on any art (owner: option 5) */   // the media player chips (right-aligned) get the glass track look; floor headers (start) keep theirs
    // Bubble Card: the rim follows the corners of its surface (.bubble-container), and a light slider keeps the edge of our own slider
    "bubble-card": `.is-off .bubble-main-icon{opacity:.85 !important} ha-card{position:relative;border-radius:var(--bubble-border-radius,var(--ha-card-border-radius,18px)) !important}
      .bubble-button-slider-container{box-shadow:var(--yadash-slider-shadow,var(--bubble-box-shadow,none)) !important}
      .bubble-container:not(:has(.bubble-range-fill)) .bubble-sub-button.background-off,.bubble-temperature-container{background:var(--glass-button-sheen,none),var(--glass-button-fill,var(--bubble-sub-button-background-color)) !important;-webkit-backdrop-filter:var(--yadash-lite-blur,var(--glass-button-blur,none));backdrop-filter:var(--yadash-lite-blur,var(--glass-button-blur,none));box-shadow:var(--glass-button-rim,none) !important;color:var(--glass-button-text,inherit) !important}
      .bubble-container:not(:has(.bubble-range-fill)) .bubble-sub-button.background-off *,.bubble-temperature-container *{color:var(--glass-button-text,inherit) !important}
      .bubble-sub-button-icon,.bubble-climate-minus-button-icon,.bubble-climate-plus-button-icon{opacity:1 !important}
      .bubble-color-background{opacity:var(--glass-color-bg-opacity,1) !important}
      .bubble-name{color:var(--glass-card-name-color,var(--primary-text-color))}
      .bubble-state:not(.state-without-name){opacity:var(--glass-card-state-opacity,.7) !important}
      ha-card[data-bubble-style-hide-mode="display"]{display:block !important}
      ha-card[data-bubble-style-hide-mode]{opacity:.45;pointer-events:none}
      ha-card[data-bubble-style-hide-mode] .card-content{visibility:hidden}
      ha-card[data-bubble-style-hide-mode] .bubble-container{visibility:visible}
      ha-card[data-bubble-style-hide-mode] .bubble-container>*{visibility:hidden}`,   // buttons on a card (not a light slider's own): a lighter glass with a clear rim, full-strength icons. data-bubble-style-hide-mode: Bubble Card hides a card until its style files load (late on a busy server): show an empty dim card in its place instead of a hole
  };
  // card rim (was a card-mod rule in the theme): only on button / panel-like cards, so invisible chip rows get none
  const CARD_RIM = ["yadash-inline-control", "hui-tile-card", "yadash-light-slider", "yadash-room-tile", "mushroom-template-card", "mushroom-light-card", "mushroom-entity-card", "mushroom-climate-card", "mushroom-vacuum-card",
    "mushroom-fan-card", "mushroom-select-card", "mushroom-cover-card", "mushroom-media-player-card", "hui-area-card", "hui-shortcut-card", "hui-entities-card",
    "hui-thermostat-card", "hui-markdown-card", "apexcharts-card", "yadash-graph-card", "mhi-ac-card", "blind-dual-card", "price-bars", "alert-glance", "camera-snapshot-card",
    "advanced-media-card", "power-flow-card-plus", "hui-energy-distribution-card", "bubble-card", "weather-icon", "xiaomi-vacuum-map-card"];
  // the rim reflects a colour when the card sets --glass-rim-tint (a tinted tile, a room tile with lights on, a light slider); glass-tint-rim-* say how much (0% in dark mode)
  const RIM_CSS = `ha-card::before{content:"";display:var(--glass-rim-display,none);position:absolute;inset:calc(-1 * var(--ha-card-border-width, 1px));border-radius:inherit;padding:1px;pointer-events:none;z-index:1;
    background:linear-gradient(90deg,color-mix(in srgb,var(--glass-rim-tint,var(--glass-rim-faint)) var(--glass-tint-rim-faint,0%),var(--glass-rim-faint)) 0%,color-mix(in srgb,var(--glass-rim-tint,var(--glass-rim-mid)) var(--glass-tint-rim-mid,0%),var(--glass-rim-mid)) 7%,color-mix(in srgb,var(--glass-rim-tint,var(--glass-rim-edge)) var(--glass-tint-rim-edge,0%),var(--glass-rim-edge)) 20%,color-mix(in srgb,var(--glass-rim-tint,var(--glass-rim-edge)) var(--glass-tint-rim-edge,0%),var(--glass-rim-edge)) 80%,color-mix(in srgb,var(--glass-rim-tint,var(--glass-rim-mid)) var(--glass-tint-rim-mid,0%),var(--glass-rim-mid)) 93%,color-mix(in srgb,var(--glass-rim-tint,var(--glass-rim-faint)) var(--glass-tint-rim-faint,0%),var(--glass-rim-faint)) 100%);
    -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}`;
  const RIMS = new Set(CARD_RIM);
  // a card whose own styles (card_mod / styles) draw ha-card::before (e.g. an idle player tile's rings) keeps it: no rim there
  const ownBefore = el => { const c = el.__glassCfg || el._config || el.config; let j = ""; try { j = JSON.stringify(c && (c.card_mod || c.styles) || ""); } catch (e) {} return j.includes("::before"); };
  // Bubble cards that are not one surface (a row of sub-buttons, a separator, a pop-up): no rim, like the invisible Mushroom chip rows
  const noRim = el => { const c = el.__glassCfg || el._config || el.config; return el.localName === "bubble-card" && !!c && ["sub-buttons", "separator", "pop-up", "horizontal-buttons-stack", "empty-column"].includes(c.card_type); };
  const CARDS = new Set(["mushroom-template-card", "mushroom-entity-card", "mushroom-person-card", "mushroom-chip", "yadash-chip", ...CARD_RIM,
    "sonos-player", "alert-list", "yadash-vacuum-card", "chat-assistant", "sonos-favorites"]);   // cards, not glass bars (the TV, LG and Apple TV remotes: untouched by the glass buttons, owner 2026-12-08)
  // the YADASH edit dialogs are in the page itself (no shadow root): one page stylesheet. Save / Add (primary), Remove (warn) and links keep theirs;
  // the bottom bar is a glass bar already, so its buttons stay as they are.
  try { const d = new CSSStyleSheet(); d.replaceSync(`.hd-panel .hd-btn:not(.primary):not(.warn):not(.link){${OWN("rgba(255,255,255,.12)")}}`); document.adoptedStyleSheets = [...document.adoptedStyleSheets, d]; } catch (e) {}
  const sheets = {};
  const sheet = tag => { if (!sheets[tag]) { const s = new CSSStyleSheet(); s.replaceSync(tag === "\u0000rim" ? RIM_CSS : CSS[tag]); sheets[tag] = s; } return sheets[tag]; };
  // no glass inside glass: a control inside another glass control or a glass bar (e.g. a text bar with buttons) stays flat
  const SURF = () => (window.GLASS_CONTROLS && window.GLASS_CONTROLS.surfaces) || [];   // extra CSS selectors of glass bars/surfaces
  const NOT_BAR = new Set(["hui-root", "ha-control-button-group", "ha-state-control-climate-temperature"]);
  const nested = el => {
    const extra = SURF();
    for (let n = el.parentNode || el.host; n; n = n.parentNode || n.host) {
      if (n.nodeType !== 1) continue;
      if ((CSS[n.localName] && !CARDS.has(n.localName) && !NOT_BAR.has(n.localName)) ||   /* hui-root has CSS for its tab arrows only; a track clears its own buttons (::slotted): not glass bars */ n.hasAttribute("glass-surface") || (extra.length && extra.some(q => { try { return n.matches(q); } catch (e) { return false; } }))) return true;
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
    if (!main) return;
    const lov = main.shadowRoot.querySelector("partial-panel-resolver > ha-panel-lovelace");
    const vc = lov?.shadowRoot?.querySelector("hui-root")?.shadowRoot?.querySelector("hui-view-container");
    const here = lov?.panel?.url_path === decodeURIComponent(location.pathname.split("/")[1] || "");   // the panel may still be swapping
    { // the top bar sits outside hui-view-container, so it has the profile theme too: on a glass view it takes the view's bar colours (owner 2026-12-11: the bar stayed opaque with a default profile theme)
      const hd = lov?.shadowRoot?.querySelector("hui-root")?.shadowRoot?.querySelector(".header"), gl = !!(here && vc && (vc.getAttribute("style") || "").includes("--glass-tab-fade"));
      if (hd && gl) { const cs = getComputedStyle(vc); for (const k of ["--app-header-background-color", "--app-header-text-color", "--glass-bar-scrolled"]) { const v = cs.getPropertyValue(k).trim(); if (v && hd.style.getPropertyValue(k) !== v) hd.style.setProperty(k, v); } hd.__glassHd = true; }
      else if (hd && hd.__glassHd) { hd.style.removeProperty("--app-header-background-color"); hd.style.removeProperty("--app-header-text-color"); hd.style.removeProperty("--glass-bar-scrolled"); hd.__glassHd = false; } }
    if (!sb) return;
    const on = !!(here && vc && (vc.getAttribute("style") || "").includes("--glass-tab-fade") && !sb.hasAttribute("narrow"));
    if (on) { const cs = getComputedStyle(vc), sc = lov.shadowRoot.querySelector("hui-root").hasAttribute("scrolled");   // scrolled: the sidebar takes the bar's tint too
      for (const [k, v] of Object.entries(SB)) sb.style.setProperty(k, v ? cs.getPropertyValue(sc && k === "--sidebar-background-color" ? "--glass-bar-scrolled" : v).trim() : "transparent"); sb.__glassSb = true; }
    else if (sb.__glassSb) { for (const k of Object.keys(SB)) sb.style.removeProperty(k); sb.__glassSb = false; }
  }); };
  customElements.whenDefined("hui-root").then(() => {
    const p = customElements.get("hui-root").prototype, u = p.updated;
    p.updated = function () { const r = u ? u.apply(this, arguments) : undefined; sidebar(); return r; };
    sidebar();
  });
  window.addEventListener("location-changed", sidebar); window.addEventListener("popstate", sidebar);
  let scTop = true; window.addEventListener("scroll", () => { const t = scrollY <= 0; if (t !== scTop) { scTop = t; sidebar(); } }, { passive: true });   // the sidebar follows the bar tint: only when the page leaves or reaches the top, not at each scroll step
  // the track: which button is the state (glass-lit) and which is a running action (glass-run, the domain colour). HA's tile features do not
  // say it, so after each update the feature's own state decides. Only attributes: the look comes from the track tokens (no glass theme: none).
  const PAUSE = "M14,19H18V5H14M6,19H10V5H6V19Z", DOCK = "M15 13L11 17V14H2V";   // mdi:pause, mdi:home-import-outline (start of the path)
  const path = b => { const i = b.querySelector("ha-svg-icon"); return (i && i.path) || ""; };
  const MARK = {
    "hui-cover-open-close-card-feature": (so, bs) => {   // [open, stop, close] (stop only when the cover has it)
      const k = bs.length === 2 ? ["open", "close"] : ["open", "stop", "close"], st = so.state;
      const want = st === "opening" ? ["open", "run"] : st === "closing" ? ["close", "run"] : [];   // only a running cover marks its button (owner 2026-12-09: no state mark at rest)
      return bs.map((b, i) => k[i] === want[0] ? want[1] : "");
    },
    "hui-lock-commands-card-feature": (so, bs) => bs.map(b => { const v = b.dataset.service, st = so.state;
      return v === "lock" ? (st === "locked" ? "lit" : st === "locking" ? "run" : "") : v === "unlock" ? (["unlocked", "unlocking", "open", "opening"].includes(st) ? "run" : "") : ""; }),
    "hui-vacuum-commands-card-feature": (so, bs) => bs.map(b => { const d = path(b), st = so.state;
      return d === PAUSE && st === "cleaning" ? "run" : d.startsWith(DOCK) ? (st === "returning" ? "run" : "") : ""; }),
  };
  const markTrack = (el, fn) => {
    const s0 = el.stateObj || el._stateObj, HS = (document.querySelector("home-assistant") || {}).hass, so = (s0 && HS && HS.states && HS.states[s0.entity_id]) || s0, r = el.shadowRoot; if (!so || !r) return;   // the newest state: the cached one was one update behind (the run mark came after the cover stopped)
    const bs = [...r.querySelectorAll("ha-control-button")], m = fn(so, bs), now = Date.now();
    // a running action keeps its mark 2 s after it ends (owner 2026-12-09), then the track is marked again from the state
    const ri = m.indexOf("run"); if (ri >= 0) el.__runHold = { i: ri, until: 0 }; else if (el.__runHold) {
      const H = el.__runHold; if (!H.until) H.until = now + 2000;
      if (now < H.until && !m.some(Boolean)) { m[H.i] = "run"; clearTimeout(el.__runT); el.__runT = setTimeout(() => markTrack(el, fn), H.until - now + 20); } else el.__runHold = null; }
    bs.forEach((b, i) => { b.toggleAttribute("glass-lit", m[i] === "lit"); b.toggleAttribute("glass-run", m[i] === "run"); });
    if (m.includes("run") && el.isConnected) { clearTimeout(el.__runP); el.__runP = setTimeout(() => markTrack(el, fn), 300); }   // the feature does not redraw on every state change: follow a running cover here until its mark is gone
  };
  // the tint of a tile that is on (owner's design). Only these domains (not media players, sensors, doors or covers); only with the glass
  // theme (its glass-tint-fill token is there). Climate follows what it does now (hvac_action), not its mode; mode off: no tint.
  const TINT_DOMAINS = new Set(["switch", "input_boolean", "light", "fan", "lock", "climate", "vacuum", "humidifier", "water_heater", "siren", "valve"]);
  const ACTION = { heating: "var(--state-climate-heat-color,#ff8100)", preheating: "var(--state-climate-heat-color,#ff8100)", defrosting: "var(--state-climate-heat-color,#ff8100)",
    cooling: "var(--state-climate-cool-color,#2b9af9)", idle: "#ffc107", drying: "var(--state-climate-dry-color,#efbd07)", fan: "#00bcd4" };
  const MODE_ACTION = { heat: "heating", cool: "cooling", dry: "drying", fan_only: "fan", heat_cool: "idle", auto: "idle" };   // the action sensor gives a mode
  const tintTile = el => {
    const c = el._config, h = el.hass, so = c && h && typeof c.entity === "string" && h.states[c.entity], card = el.shadowRoot && el.shadowRoot.querySelector("ha-card");
    let col = "";
    // the glow of a tile that is on (Settings > Colors: the dashboard config's yadash_colors per type, a Home Assistant colour name)
    const dom = so ? c.entity.split(".")[0] : "", dc = so && so.attributes.device_class;
    const typ = !so ? "" : dom === "switch" || dom === "input_boolean" ? "switch" : ["fan", "lock", "cover", "vacuum"].includes(dom) ? dom
      : dom !== "binary_sensor" ? "" : ["motion", "occupancy", "presence"].includes(dc) ? "motion" : ["door", "window", "garage_door", "opening"].includes(dc) ? "opening" : "binary";
    let k = 0;
    if (typ && !["unavailable", "unknown"].includes(so.state)) {
      if (typ === "lock") k = so.state === "locked" ? 0 : 1;   // unlocked, open, jammed
      else if (typ === "cover") { const p = so.attributes.current_position; k = typeof p === "number" ? Math.max(0, Math.min(100, p)) / 50 : ["open", "opening"].includes(so.state) ? 1 : 0; }   // a variable state: 50% open = the strength set in Settings > Colors, 100% = twice that
      else if (typ === "fan") { const p = so.attributes.percentage; k = so.state !== "on" ? 0 : typeof p === "number" ? Math.max(0, Math.min(100, p)) / 50 : 1; }   // the same for a fan's speed
      else if (typ === "vacuum") k = ["cleaning", "returning"].includes(so.state) ? 1 : 0;
      else k = so.state === "on" ? 1 : 0;
    }
    let gc = ""; if (k) { try { const yc = (window.__yadash && window.__yadash.config && window.__yadash.config().yadash_colors) || {}; if (yc[typ]) gc = "var(--" + yc[typ] + "-color)"; if (typeof yc._strength === "number") k = Math.round(k * yc._strength * 100) / 100; } catch (e) { /* no YADASH dashboard */ } }   // _strength: Glow strength / 50
    const gk = k ? typ + "|" + k + "|" + gc : "";
    if (el.__yadashGlow !== gk) {
      el.__yadashGlow = gk; el.toggleAttribute("yadash-glow", !!k);
      if (k) el.style.setProperty("--yd-k", String(k)); else el.style.removeProperty("--yd-k");
      if (gc) el.style.setProperty("--yd-glow-col", gc); else el.style.removeProperty("--yd-glow-col");
    }
    if (so && card && TINT_DOMAINS.has(c.entity.split(".")[0]) && getComputedStyle(card).getPropertyValue("--glass-tint-fill").trim()) {
      if (c.entity.startsWith("climate.")) {
        let a = so.attributes.hvac_action;
        if (a === undefined) { const est = h.states["sensor.yadash_" + c.entity.slice(8) + "_action"]; a = est && MODE_ACTION[est.state]; }   // no hvac_action (e.g. an air conditioner): the YADASH action sensor, as the badge uses
        col = so.state === "off" || so.state === "unavailable" ? "" : ACTION[a] || (card.classList.contains("active") || a ? "var(--tile-color)" : "");
      }
      else if (card.classList.contains("active")) col = card.style.getPropertyValue("--tile-color") || "var(--state-icon-color)";
    }
    if (col.includes("--tile-color")) col = card.style.getPropertyValue("--tile-color") || "var(--state-icon-color)";   // its own colour, read before the tint replaces it
    if (col && gc) col = gc;   // the colour chosen in Settings > Colors
    if (el.__glassTintCol === col) return; el.__glassTintCol = col;   // no change: no style work (tiles update on every state change)
    el.toggleAttribute("glass-tint", !!col); if (col) el.style.setProperty("--glass-tint", col); else el.style.removeProperty("--glass-tint");
  };
  customElements.whenDefined("hui-tile-card").then(() => {
    const p = customElements.get("hui-tile-card").prototype; if (p.__glassTint) return; p.__glassTint = true;
    const u = p.updated;
    p.updated = function () { const r = u ? u.apply(this, arguments) : undefined; try { tintTile(this); } catch (e) { /* the tint only */ } return r; };
  });
  Object.entries(MARK).forEach(([tag, fn]) => customElements.whenDefined(tag).then(() => {
    const p = customElements.get(tag).prototype; if (p.__glassMark) return; p.__glassMark = true;
    const u = p.updated;
    p.updated = function () { const r = u ? u.apply(this, arguments) : undefined; try { markTrack(this, fn); } catch (e) { /* the track only */ } return r; };
    if (tag === "hui-cover-open-close-card-feature") {   // a tap on open / close: its button turns blue at once (the state comes a moment later); stop: no mark
      const f = p.updated; p.updated = function () { const r = f ? f.apply(this, arguments) : undefined;
        if (!this.__glassTap && this.shadowRoot) { this.__glassTap = true; this.shadowRoot.addEventListener("click", ev => { try {
          const bs = [...this.shadowRoot.querySelectorAll("ha-control-button")], b = ev.composedPath().find(x => bs.includes(x)); if (!b || b.disabled) return;
          const i = bs.indexOf(b), stop = bs.length === 3 && i === 1;
          bs.forEach((x, j) => { x.toggleAttribute("glass-run", !stop && j === i); x.toggleAttribute("glass-lit", false); });
          this.__runHold = stop ? null : { i, until: Date.now() + 2000 }; clearTimeout(this.__runT);
          if (!stop) this.__runT = setTimeout(() => markTrack(this, fn), 2020);   // no run came: the mark goes after 2 s
        } catch (e) { /* the track only */ } }, true); } return r; };   // capture: before HA handles the tap
    }
  }));
  // after a tap opened a more-info dialog, HA gives the focus back to the card when it closes, and the browser shows the focus ring
  // (a coloured border on the tile). Only after a pointer: a keyboard user keeps the ring.
  // a click on a button: a soft light spreads from its middle and fades (0.6 s). Drawn in an overlay clipped to the button's shape,
  // so the button's own layout and styles stay as they are. Buttons: real buttons, role=button, and small rounded areas that are clickable.
  if (!window.__glassRipple) { window.__glassRipple = true;
    const isBtn = (e) => { if (!(e instanceof Element)) return false; const t = e.localName;
      if (/^(button|ha-icon-button|ha-control-button|mwc-button|ha-button)$/.test(t) || e.getAttribute("role") === "button") return true;
      if (!/^(div|span|ha-card)$/.test(t)) return false; const c = getComputedStyle(e); if (c.cursor !== "pointer") return false;
      const r = e.getBoundingClientRect(); return r.width >= 24 && r.height >= 24 && r.width <= 640 && r.height <= 260 && parseFloat(c.borderTopLeftRadius) > 0; };
    window.addEventListener("pointerdown", (ev) => {
      if (ev.button > 0 || matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.hasAttribute("data-yadash-edit")) return;
      const path = ev.composedPath(); let b = null;
      for (let i = 0; i < Math.min(path.length, 14); i++) { const e = path[i]; if (!isBtn(e)) continue;
        const own = /^(button|ha-icon-button|ha-control-button|mwc-button|ha-button)$/.test(e.localName) || e.getAttribute("role") === "button" || (e.classList && e.classList.contains("bubble-sub-button"));
        if (own) { b = e; break; }   // a button of its own inside a card (a sub-button): that button
        b = e; }   // else the outermost clickable area: the whole tile, not its icon
      if (!b || b.closest && b.closest("input,textarea,ha-slider,ha-control-slider")) return;
      if (ev.pointerType === "touch") {   // a touch can be the start of a scroll: glow only when the finger lifts without moving (a scroll cancels the pointer)
        const x0 = ev.clientX, y0 = ev.clientY, end = () => { window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", end, true); };
        const up = (u) => { end(); if (Math.hypot(u.clientX - x0, u.clientY - y0) < 10) glow(b); };
        window.addEventListener("pointerup", up, { capture: true, passive: true }); window.addEventListener("pointercancel", end, { capture: true, passive: true });
        return;
      }
      glow(b);
    }, { capture: true, passive: true });
    const glow = (b) => {
      if (document.documentElement.classList.contains("yadash-lite")) {   // Lite mode (older tablets): a short brightness flash, no spreading light
        const f = b.style.filter; b.style.filter = "brightness(1.35)"; setTimeout(() => { b.style.filter = f; }, 140); return; }
      const r = b.getBoundingClientRect(), cs = getComputedStyle(b), d = Math.hypot(r.width, r.height);
      const box = document.createElement("div");
      box.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${cs.borderRadius};overflow:hidden;pointer-events:none;z-index:2147483000`;
      const dot = document.createElement("div");
      dot.style.cssText = `position:absolute;left:${r.width / 2 - d / 2}px;top:${r.height / 2 - d / 2}px;width:${d}px;height:${d}px;border-radius:50%;background:rgba(255,255,255,.28);transform:scale(0);opacity:1`;
      box.append(dot); document.body.append(box);
      dot.animate([{ transform: "scale(0)", opacity: 1 }, { transform: "scale(1)", opacity: 0 }], { duration: 600, easing: "ease-out" }).onfinish = () => box.remove();
      setTimeout(() => box.remove(), 1000);
    };
  }
  if (!window.__glassFocusFix) { window.__glassFocusFix = true; let ptr = false;
    window.addEventListener("pointerdown", () => { ptr = true; }, { capture: true, passive: true });
    window.addEventListener("keydown", () => { ptr = false; }, { capture: true, passive: true });
    window.addEventListener("dialog-closed", () => { if (ptr) setTimeout(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; if (a && a !== document.body && a.blur) a.blur(); }, 300); }, { capture: true, passive: true });
  }
})();
