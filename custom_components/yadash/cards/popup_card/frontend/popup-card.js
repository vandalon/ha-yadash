/* popup-card: custom:popup-card, a pop-up that opens on a URL hash (#name). Own replacement for Bubble Card pop-ups.
   Phones: bottom sheet that slides up; drag it down (handle, or anywhere while its content is scrolled to the top) to close.
   Tablets / desktop: floating window, one dashboard column wide (or full / any width); double-tap / double-click its drag bar = full width and back; swipe the bar down to close,
   or with movable: true drag it by the bar instead (position remembered per pop-up);
   close button, Esc, tap outside. Swipe sideways to the `prev` / `next` pop-up. Back closes (it is a history entry).
   Auto-loaded by custom_components/popup_card (no dashboard resource).

   type: custom:popup-card
   hash: "#cameras"           required; open it with a navigate action to "#cameras"
   cards: [...]               child cards; grid_options.columns (1-12, default 12) / rows per card like a sections view
                              grid_options.min_width (px): the card keeps its columns only while it gets at least that width, else a whole row
                             grid_options.phone_columns (1-12): the columns on a phone (max-width 600px) instead
   name, icon, show_header    title row (default off: only the handle)
   height: auto | full        auto = as tall as its content, full = fills the screen
   animate_height: true       sheet with height auto: when the content gets taller / lower (a card switches lists ...) the sheet glides to its new height (transform only, smooth)
   width: column              window width (tablet / desktop): column = content as wide as one dashboard column (the section the card sits in), "2 columns" / "1.5 columns" (any number), full,
                              or a CSS width (700px, 60vw); never more than 92vw
   landscape_width            CSS width used instead while the screen is landscape (window, and the phone sheet, centred), e.g. 66.667vw; full width (double tap) still wins
   side_space: auto           window (not full width): at least this much free on both sides, px or CSS length; auto = 72 on touch screens (tap beside it), 0 with a mouse
   window_columns: 1          window (tablet / desktop): lay the cards out in this many columns side by side, each column top to bottom (each card stays whole);
                              use it with width: "2 columns" for cards as wide as on the dashboard. The phone sheet keeps one column.
   landscape_columns          window: number of window_columns used instead while the screen is landscape (e.g. 2: controls and a map side by side)
   double_tap: wide           double tap / double click on the drag bar: wide = switch to full width (or to one column when width is full) and back, remembered per pop-up;
                              center = back to the centre (movable only), none
   wide_width: calc(100vw - 32px)   what full width means
   window_height: 760px       window height with height: full
   top_gap: 56                px kept free above a bottom sheet
   safe_area: true            sheet: extra room under the content for the home indicator; false = the padding is the gap at the bottom too (equal gaps, e.g. a remote whose buttons follow the screen corners)
   sheet_media                when it is a bottom sheet (default "(max-width: 600px), (max-height: 500px)" = phones; iPads get the window)
   movable: false             window: drag it by the top edge (position remembered); off = centred, and a swipe down on the bar closes it like a sheet
   remember_position: true    movable window: keep where it was left (per pop-up, per device, landscape and portrait apart); it never leaves the screen
   close_button: false        default off (Esc, tap / click outside and Back close it); true = always, auto = window with a mouse only (faint until the pointer is over the top edge)
   swipe_close: true          sheet: drag down to close
   keyboard_top: true         phone on its side: while the on-screen keyboard is up for a text field in the pop-up, the sheet moves to the top of the screen and fills what the keyboard leaves free
   top_space: auto            screens without touch (mouse only): no grab handle, the gap above the content = the bottom padding (the close button floats in the corner);
                              a CSS length / px = that gap instead; touch screens keep the handle bar
   side_handle: true          phone on its side: the drag handle sits on the side away from the camera (not at the top, where a swipe opens the iOS Notification Center); false = top bar
   prev / next: "#hash"       swipe right / left switches to that pop-up
   close_on_backdrop: true
   close_to: /path            where closing goes when the pop-up was opened directly (link, notification); default the same page
   backdrop_blur: 6           px;  backdrop_color: rgba(0,0,0,.12); CSS vars --popup-card-filter (whole backdrop-filter, e.g. none) and --popup-card-shadow (window shadow);
                              --popup-card-panel-filter (backdrop-filter of the window itself, default none), --popup-card-rim-display (block = a light edge in the --glass-rim-* colors)
   background, radius, padding (default 0 18px 18px), gap, row_gap, z_index   look (CSS values); the box is rounded with plain border-radius
   unload_on_close: auto      take the cards out of the page while closed (cameras stop streaming), back in on open: true, false, auto (default) = only
                              when the pop-up has a camera card (type with "camera", or a picture-entity / picture-glance card on a camera.* entity); CSS var --popup-card-unload: 1 does it for every pop-up
   preload: false             build the cards when the dashboard loads instead of on the first open
   For other scripts: el.warm(true) builds the cards and keeps them invisibly on screen (a camera inside starts streaming, the pop-up then opens
   instantly), el.warm(false) undoes it; used by an owner doorbell script on kiosk devices.
   styles: CSS                extra CSS inside the card: .backdrop .panel .top .grip .close .header .body .grid
   Events on window: popup-card-opened / popup-card-closed / popup-card-room (detail.hash). For other scripts: el._open, el._config.hash, content box .popup-card-body.
   For cards inside: CSS vars --popup-card-room = px the content may still grow before the pop-up is at its max height (negative = it overflows and scrolls),
   --popup-card-bleed = px of bottom padding (+ home-indicator room) under the content: a card with its own scrolling list can grow its list by room (+ bleed, with an
   equal negative margin-bottom) and scroll there, so the pop-up itself never scrolls. Both are updated on every content resize; popup-card-room fires when they change. */
(() => {
  if (customElements.get("popup-card")) return;
  const SHEET = "(max-width: 600px), (max-height: 500px)", POS_KEY = "popupCardPos", EASE = "cubic-bezier(.22,.7,.2,1)";
  const all = new Set();
  const gone = new Map();   // hash -> when an open pop-up left the page (the view is rebuilt: a new config, an edit save): its new copy opens without the animation
  let cur = location.hash, swapDir = 0;
  const norm = h => (h ? (String(h).startsWith("#") ? String(h) : "#" + h) : "");
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const WIDE_KEY = "popupCardWide";   // pop-ups switched to full width (double tap on the drag bar), per device
  const readWide = () => { try { return JSON.parse(localStorage.getItem(WIDE_KEY)) || {}; } catch (e) { return {}; } };
  const saveWide = (h, on) => { try { const o = readWide(); if (on) o[h] = true; else delete o[h]; localStorage.setItem(WIDE_KEY, JSON.stringify(o)); } catch (e) { /* storage blocked */ } };
  const readPos = () => { try { return JSON.parse(localStorage.getItem(POS_KEY)) || {}; } catch (e) { return {}; } };
  const ori = () => (innerWidth >= innerHeight ? "l" : "p");
  const camSide = () => {   // landscape phone: on which side is the camera (notch / island)? top of the device turned left = "l"
    let a = screen.orientation && typeof screen.orientation.angle === "number" ? screen.orientation.angle : (typeof window.orientation === "number" ? window.orientation : 90);
    a = ((a % 360) + 360) % 360; return a === 270 ? "r" : "l";
  };   // a position per orientation: landscape / portrait
  const getPos = h => { const v = readPos()[h]; return Array.isArray(v) ? v : v && Array.isArray(v[ori()]) ? v[ori()] : null; };   // an old single position counts for both
  const savePos = (h, v) => { try {
    const o = readPos(), cur = o[h] && !Array.isArray(o[h]) ? o[h] : {};
    if (v) cur[ori()] = v; else delete cur[ori()];
    if (Object.keys(cur).length) o[h] = cur; else delete o[h];
    localStorage.setItem(POS_KEY, JSON.stringify(o)); } catch (e) { /* storage blocked */ } };
  const up = n => n.parentNode || n.host || null;
  const inEditor = el => {
    for (let n = el; n; n = up(n)) {
      if (n.localName === "hui-dialog-edit-card" || n.localName === "hui-card-preview" || n.classList?.contains("hd-preview")) return true;
    }
    return false;
  };
  const LIFT = new Map();   // ancestor -> { v, pr: its own z-index before, n: open pop-ups that lifted it } (_lift / _drop)
  const openInst = () => { for (const i of all) if (i._open) return i; return null; };
  const fire = (t, hash) => window.dispatchEvent(new CustomEvent(t, { detail: { hash } }));
  const ownEl = n => n && n.nodeType === 1 && (n.__ptzOn || /^(input|textarea|select)$/.test(n.localName) || /slider/.test(n.localName) || n.dataset?.noSwipe !== undefined
    || (typeof n.className === "string" && /(^|\s|-)(range|slider)(\s|-|$)/.test(n.className)));
  // maps pan and pinch themselves (xiaomi-vacuum-map-card, ha-map / hui-map-card, map-card, Leaflet, MapLibre / Mapbox, OpenLayers, Google): a drag on one is no swipe.
  // Only the map view counts, not the card around it: a pull on its buttons still closes the pop-up
  const mapEl = n => n && n.nodeType === 1 && (n.localName === "pinch-zoom" || (/(^|-)map(-|$)/.test(n.localName) && !/-card$/.test(n.localName))
    || (typeof n.className === "string" && /(^|\s)(map-wrapper|leaflet-container|maplibregl-map|mapboxgl-map|ol-viewport|gm-style)(\s|$)/.test(n.className)));
  const skipEl = n => ownEl(n) || mapEl(n);
  const scrolledDown = (path, stop) => { for (const n of path) { if (n === stop) break; if (n.nodeType === 1 && n.scrollTop > 0 && /(auto|scroll)/.test(getComputedStyle(n).overflowY)) return true; } return false; };
  const hScroll = (path, stop) => { for (const n of path) { if (n === stop) break; if (n.nodeType === 1 && n.scrollWidth > n.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowX)) return true; } return false; };
  const canScroll = (path, dy) => path.some(n => { if (!n || n.nodeType !== 1) return false; const cs = getComputedStyle(n); if (!/(auto|scroll)/.test(cs.overflowY) || n.scrollHeight <= n.clientHeight + 1) return false;
    return dy > 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1; });
  const canHScroll = (path, dx) => path.some(n => { if (!n || n.nodeType !== 1) return false; const cs = getComputedStyle(n); if (!/(auto|scroll)/.test(cs.overflowX) || n.scrollWidth <= n.clientWidth + 1) return false;
    return dx > 0 ? n.scrollLeft > 0 : n.scrollLeft + n.clientWidth < n.scrollWidth - 1; });
  // touch devices: the page behind cannot scroll while a pop-up is open (a swipe iOS already handed to the page can no longer be cancelled)
  const lockPage = () => { const r = document.documentElement.style, open = !!openInst(), hard = open && matchMedia("(pointer: coarse)").matches;
    if (open !== (r.getPropertyValue("overscroll-behavior") === "none")) { if (open) r.setProperty("overscroll-behavior", "none"); else r.removeProperty("overscroll-behavior"); }   // no scroll chaining / rubber-band to the page behind, on every device
    if (hard !== (r.getPropertyValue("overflow") === "hidden")) { if (hard) r.setProperty("overflow", "hidden"); else r.removeProperty("overflow"); } };
  // on-screen keyboard: a text field has focus and the visible part of the screen is far lower than the screen (works whether the keyboard resizes the page or not)
  const deepActive = () => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; };
  const typing = n => !!n && (n.isContentEditable || n.localName === "textarea" || (n.localName === "input" && !/^(button|checkbox|radio|range|color|file|submit|reset|image|hidden)$/.test(n.type || "")));
  const kbUp = () => { const vv = window.visualViewport; return !!vv && matchMedia("(pointer: coarse)").matches && vv.height < 0.75 * Math.min(screen.width, screen.height); };
  const landscape = () => { const t = screen.orientation && screen.orientation.type; return t ? /^landscape/.test(t) : innerWidth > innerHeight; };   // not innerWidth: an Android keyboard shrinks the page height
  // WAAPI from the current look (or `from`) to `to`; the end state is kept inline. Resolves false when interrupted.
  const run = (el, to, ms, easing = EASE, from) => {
    const cs = getComputedStyle(el), a0 = {};
    Object.keys(to).forEach(k => { a0[k] = from && from[k] !== undefined ? from[k] : cs[k]; });
    el.getAnimations().forEach(a => a.cancel());
    if (!ms || document.documentElement.classList.contains("yadash-lite")) { Object.assign(el.style, to); return Promise.resolve(true); }   // Lite mode (yadash-b-lite.js): no slide and no fade, the pop-up is there at once (owner 2026-12-11: the 0.34 s slide was most of the wait on an old tablet)
    const a = el.animate([a0, to], { duration: ms, easing, fill: "forwards" });
    return a.finished.then(() => { Object.assign(el.style, to); a.cancel(); return true; }, () => false);
  };

  // one router for every instance: the hash decides which pop-up is open; old -> new is a swap (sideways) or a stack (old down, new up)
  function route() {
    const h = location.hash; if (h === cur) { all.forEach(i => i._layoutHost()); return; }
    cur = h; const dir = swapDir; swapDir = 0;
    const old = openInst(), nxt = h.length > 1 ? [...all].find(i => i._c && i._c.hash === h && !i._editor && i.isConnected) : null;
    const kind = dir ? { swap: dir } : old && nxt ? { stack: true } : {};
    if (old && old !== nxt) old._hide(kind);
    if (nxt && !nxt._open) nxt._show(kind, dir && old ? old._viaNav : true);
    all.forEach(i => i._layoutHost());
  }
  ["hashchange", "popstate", "location-changed"].forEach(t => window.addEventListener(t, () => route()));
  // Esc closes the open pop-up (inside a text field it only leaves the field; a HA dialog on top closes itself first)
  // Esc must not make Safari leave full screen while a pop-up is open: cancel its default last (bubble phase, after the handler below); keyup too (Safari may still ignore this)
  let escAt = 0;
  window.addEventListener("keydown", e => { if (e.key === "Escape" && openInst()) { escAt = Date.now(); e.preventDefault(); } });
  window.addEventListener("keyup", e => { if (e.key === "Escape" && Date.now() - escAt < 3000) e.preventDefault(); });
  window.addEventListener("keydown", e => {
    if (e.key !== "Escape" || e.defaultPrevented) return; const o = openInst(); if (!o) return;
    const t = e.composedPath()[0]; if (t && (t.localName === "input" || t.localName === "textarea" || t.isContentEditable)) { t.blur && t.blur(); return; }
    if (document.querySelector("home-assistant")?.shadowRoot?.querySelector("ha-more-info-dialog, ha-dialog[open], ha-adaptive-dialog[open]")) return;
    const ha = document.querySelector("home-assistant")?.shadowRoot, shown = r => [...r.querySelectorAll('[aria-modal="true"]')].some(m => !m.hidden && m.getClientRects().length);
    if (shown(document) || (ha && shown(ha))) return;   // another script's modal over the pop-up (an editor's help / settings panel, also inside <home-assistant>): Esc is that one's
    e.preventDefault(); e.stopImmediatePropagation(); o.close();
  }, true);
  // mouse wheel / trackpad: the same rule as the touch drags below (no per-frame work, one passive:false listener that only acts while a pop-up is open)
  document.addEventListener("wheel", e => {
    const o = openInst(); if (!o || !e.cancelable || e.ctrlKey) return;
    const dx = -e.deltaX, dy = -e.deltaY, path = e.composedPath(), k = path.indexOf(o._panel);
    if (k < 0) {   // outside the panel: the backdrop or the page (blocked), or an overlay above the pop-up (HA dialogs, an editor's own modal) whose content scrolls itself
      if (path.some(n => n && n.localName && /dialog/.test(n.localName))) return;
      const top = path.findIndex(n => n && n.nodeType === 1 && getComputedStyle(n).position === "fixed");
      const over = top >= 0 ? path.slice(0, top + 1) : [];
      if (over.length && (Math.abs(dy) >= Math.abs(dx) ? canScroll(over, dy) : canHScroll(over, dx))) return;
      e.preventDefault(); return;
    }
    const inner = path.slice(0, k);
    if (Math.abs(dy) >= Math.abs(dx) ? !canScroll(inner, dy) : !canHScroll(inner, dx)) e.preventDefault();
  }, { capture: true, passive: false });
  // while a pop-up is open the page behind it must not move (iOS rubber-band): block vertical drags that nothing inside the pop-up can scroll
  { let x0 = 0, y0 = 0, have = false, t0 = 0;
    document.addEventListener("touchstart", e => { if (e.touches[0]) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; have = true; t0 = Date.now(); } }, { capture: true, passive: true });
    for (const t of ["touchend", "touchcancel"]) document.addEventListener(t, () => { have = false; }, { capture: true, passive: true });
    document.addEventListener("touchmove", e => {
      const o = openInst(); if (!o || !e.cancelable || !e.touches[0]) return;
      if (!have || Date.now() - t0 > 4000) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; have = true; t0 = Date.now(); return; }   // the touchstart never reached us (or is stale): this move is the start
      const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0, path = e.composedPath(), k = path.indexOf(o._panel);
      if (k < 0) {   // outside the panel: the backdrop or the page (blocked), or an overlay above the pop-up (HA dialogs, an editor's own modal) whose content scrolls itself
        if (path.some(n => n && n.localName && /dialog/.test(n.localName))) return;
        const top = path.findIndex(n => n && n.nodeType === 1 && getComputedStyle(n).position === "fixed");   // an overlay is fixed; the page behind is not
        const over = top >= 0 ? path.slice(0, top + 1) : [];
        if (over.length && (Math.abs(dy) >= Math.abs(dx) ? canScroll(over, dy) : canHScroll(over, dx))) return;
        e.preventDefault(); return;
      }
      const inner = path.slice(0, k);   // sideways too: an unhandled first move lets iOS start scrolling the page, after which nothing can stop it
      if (Math.abs(dy) >= Math.abs(dx) ? !canScroll(inner, dy) : !inner.some(ownEl) && !canHScroll(inner, dx)) e.preventDefault();   // a map pans by script: the page still must not move
    }, { capture: true, passive: false }); }

  const CSS = `
:host{display:block}
[hidden]{display:none !important}.panel.warm{opacity:0 !important;pointer-events:none !important;left:0 !important;top:0 !important;right:auto !important;bottom:auto !important;translate:none !important;transform:scale(.02) !important;transform-origin:0 0 !important;transition:none !important}
.ph{display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:var(--ha-card-border-radius,12px);border:1px dashed var(--divider-color,#888);color:var(--secondary-text-color);font-size:14px}
.ph span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ph b{color:var(--primary-text-color)}
.ph button{font:inherit;color:var(--primary-color);background:none;border:1px solid currentColor;border-radius:999px;padding:4px 12px;cursor:pointer}
.backdrop{position:fixed;inset:0;z-index:var(--popup-card-z,6);background:var(--popup-card-backdrop,rgba(0,0,0,.12));backdrop-filter:var(--yadash-lite-blur,var(--popup-card-filter,blur(var(--popup-card-blur,6px))));-webkit-backdrop-filter:var(--yadash-lite-blur,var(--popup-card-filter,blur(var(--popup-card-blur,6px))));touch-action:none}
.panel{position:fixed;z-index:calc(var(--popup-card-z,6) + 1);box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden;color:var(--primary-text-color);
  background:var(--yadash-lite-popup,var(--popup-card-background,var(--ha-card-background,var(--card-background-color,#1c1c1e))));will-change:transform;
  backdrop-filter:var(--yadash-lite-blur,var(--popup-card-panel-filter,none));-webkit-backdrop-filter:var(--yadash-lite-blur,var(--popup-card-panel-filter,none))}
.panel::before{content:"";display:var(--popup-card-rim-display,none);position:absolute;inset:0;border-radius:inherit;padding:1px;pointer-events:none;z-index:200;
  background:linear-gradient(90deg,var(--glass-rim-faint,transparent) 0%,var(--glass-rim-mid,transparent) 7%,var(--glass-rim-edge,transparent) 20%,var(--glass-rim-edge,transparent) 80%,var(--glass-rim-mid,transparent) 93%,var(--glass-rim-faint,transparent) 100%);
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}   /* a theme's light edge (the glass theme: the rim of its cards) */
.panel.sheet{left:0;right:0;bottom:0;max-height:calc(100dvh - var(--popup-card-top-gap,56px));border-radius:var(--popup-card-radius,24px) var(--popup-card-radius,24px) 0 0}
.panel.sheet.full{height:calc(100dvh - var(--popup-card-top-gap,56px))}
@media (orientation:landscape){.panel.sheet{--popup-card-side:max(env(safe-area-inset-left,0px),env(safe-area-inset-right,0px));left:var(--popup-card-side);right:var(--popup-card-side);--popup-card-land-gap:max(env(safe-area-inset-top,0px),var(--popup-card-landscape-top-gap,0px));max-height:calc(100dvh - var(--popup-card-land-gap))}.panel.sheet.full{height:calc(100dvh - var(--popup-card-land-gap))}}   /* phone on its side: clear of the camera island / notch, same gap on both sides; long content goes up to the top (the drag handle is on the side then, see .side) */
@media (orientation:landscape){.panel.sheet.lw{--popup-card-lw:min(var(--popup-card-landscape-width,100vw),calc(100vw - 2 * var(--popup-card-side,0px)));left:calc((100vw - var(--popup-card-lw)) / 2);right:calc((100vw - var(--popup-card-lw)) / 2)}}   /* landscape_width: centred sheet */
.panel.sheet.kb{top:var(--popup-card-kb-top,0px);bottom:auto;max-height:var(--popup-card-kb-h,100dvh);border-radius:var(--popup-card-radius,24px)}.panel.sheet.full.kb{height:var(--popup-card-kb-h,100dvh)}   /* keyboard_top: pinned to the top of what the keyboard leaves visible */
.panel.win{left:50%;top:50%;translate:-50% -50%;width:min(var(--popup-card-width,580px),92vw,calc(100vw - 2 * var(--popup-card-side-space,0px)));max-height:calc(100dvh - 48px);border-radius:var(--popup-card-radius,24px);box-shadow:var(--popup-card-shadow,0 12px 48px rgba(0,0,0,.35))}
.panel.win.full{height:min(var(--popup-card-window-height,760px),calc(100dvh - 48px))}
.panel.inline{position:relative;width:auto;max-height:none;border-radius:var(--ha-card-border-radius,12px);border:1px solid var(--divider-color,#888)}
.top{flex:none;position:relative;z-index:2;height:24px;display:flex;align-items:center;justify-content:center;touch-action:none;user-select:none;-webkit-user-select:none}
.grip{width:40px;height:5px;border-radius:3px;background:var(--primary-text-color);opacity:.3}
.side{display:none;position:absolute;top:0;bottom:0;width:var(--popup-card-side-handle,18px);z-index:3;align-items:center;justify-content:center;touch-action:none;user-select:none;-webkit-user-select:none}
.side .grip{width:auto;height:auto;background:none;opacity:.4;display:grid;grid-template-columns:repeat(2,4px);gap:4px}.side .grip i{width:4px;height:4px;border-radius:50%;background:var(--primary-text-color)}   /* six-dot grab glyph */
.panel.side-l .side{display:flex;left:0}.panel.side-r .side{display:flex;right:0}
.panel.side-l{padding-left:4px}.panel.side-r{padding-right:4px}   /* + the body padding = room for the handle */
.panel:is(.side-l,.side-r) .top{height:14px}.panel:is(.side-l,.side-r) .top .grip{display:none}   /* phone on its side: the handle sits on the side away from the camera, a swipe there never reaches the iOS Notification Center */
.win.movable .top,.win.movable .header{cursor:grab}.win.moving .top,.win.moving .header{cursor:grabbing}
.win .top{height:24px}   /* room for the close button: it never overlaps the content */
.panel.nogrip .top{height:var(--popup-card-top-space,18px)}.panel.nogrip .top .grip{display:none}.panel.nogrip .top{z-index:100;transform:translateZ(0)}.panel.nogrip .close{top:8px;margin-top:0}.panel.nogrip .close:is(:hover,:focus-visible){opacity:1;background:var(--popup-card-background,var(--ha-card-background,var(--card-background-color,#1c1c1e)));box-shadow:0 0 0 1px rgba(127,127,127,.35),0 2px 8px rgba(0,0,0,.3);backdrop-filter:var(--yadash-lite-blur,blur(14px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(14px))}   /* no touch: no grab handle, top gap = bottom padding; the close button floats in the corner, above every card (own layer, Safari too), solid while hovered */
.close{position:absolute;right:8px;top:50%;margin-top:-16px;width:32px;height:32px;border:0;border-radius:50%;padding:0;display:flex;align-items:center;justify-content:center;cursor:pointer;color:var(--primary-text-color);background:rgba(127,127,127,.18);z-index:1}
.close ha-icon{--mdc-icon-size:20px}
@media (hover:hover){.win .close{opacity:.25;transition:opacity .15s}.win:is(:has(.top:hover),:has(.header:hover)) .close,.win .close:focus-visible{opacity:1}}   /* mouse: the x is faint until the pointer is over the top edge; touch screens keep it fully visible */
.header{flex:none;display:flex;align-items:center;gap:10px;padding:0 16px 10px;font-size:18px;font-weight:500;touch-action:none}
.body{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:var(--popup-card-padding,0 18px 18px)}
.sheet:not(.nosafe) .body::after{content:"";display:block;flex:none;height:env(safe-area-inset-bottom,0px)}   /* room for the home indicator, on top of the padding */
.full .body{display:flex;flex-direction:column}.full .grid{flex:1 1 auto}
.grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:var(--popup-card-row-gap,8px) var(--popup-card-gap,8px);align-content:start}
.grid>*{grid-column:span 12;min-width:0;display:block}.grid>[yd-empty]{display:none !important}   /* a card with nothing to show (a quiet alert list): no cell, no gap */   /* a hidden card (visibility conditions) sets display:none inline, which still wins */
.win.mcol .grid{grid-template-columns:repeat(var(--popup-card-window-columns,2),minmax(0,1fr));grid-auto-rows:1px;row-gap:0;grid-auto-flow:row dense}   /* window_columns: columns side by side, */
.win.mcol .grid>*{grid-column:span 1 !important;align-self:start}   /* each card one column wide and as tall as it is (row span set by _masonry, 1 px rows) */`;

  class PopupCard extends HTMLElement {
    constructor() {
      super();
      this._open = false; this._kids = []; this._seq = 0; this._viaNav = false; this._flag = false;
      const r = this.attachShadow({ mode: "open" });
      r.innerHTML = `<style>${CSS}</style><style id="user"></style>
<div class="ph" hidden><ha-icon icon="mdi:dock-window"></ha-icon><span></span><button type="button">Open</button></div>
<div class="backdrop" hidden></div>
<div class="panel" hidden role="dialog" aria-modal="true"><div class="top"><div class="grip"></div><button class="close" type="button" aria-label="Close" hidden><ha-icon icon="mdi:close"></ha-icon></button></div>
<div class="side"><div class="grip"><i></i><i></i><i></i><i></i><i></i><i></i></div></div><div class="header" hidden><ha-icon></ha-icon><span></span></div><div class="body popup-card-body"><div class="grid"></div></div></div>`;
      const $ = s => r.querySelector(s);
      this._ph = $(".ph"); this._bd = $(".backdrop"); this._panel = $(".panel"); this._top = $(".top"); this._close = $(".close");
      this._header = $(".header"); this._body = $(".body"); this._grid = $(".grid"); this._user = $("#user");
      this._ph.querySelector("button").onclick = () => this.open();
      this._close.onclick = e => { e.stopPropagation(); this.close(); };
      // tap outside closes, but only a press that STARTED on the backdrop: a card that opens the pop-up on pointerup gets the browser's click afterwards, on the backdrop that is now under the finger (iOS: opened and closed at once)
      this._bd.addEventListener("pointerdown", e => { this._bdDown = e.isPrimary; });
      this._bd.addEventListener("pointercancel", () => { this._bdDown = false; });
      this._bd.addEventListener("click", e => {
        e.stopPropagation();
        const ok = this._bdDown; this._bdDown = false;
        if (!ok || this._c.close_on_backdrop === false) return;
        this._bd.style.pointerEvents = "none"; this._panel.inert = true;
        this.close();
      });
      this._bd.addEventListener("wheel", e => e.preventDefault(), { passive: false });
      this._wireMove(); this._wireTouch();
      this._ro = new ResizeObserver(() => { if (this._open && this._panel.classList.contains("win") && !this._panel.classList.contains("moving")) this._applyPos(); });   // content grew / shrank: keep it on screen
      this._ro.observe(this._panel);
      this._hro = new ResizeObserver(() => { this._fitSpans(); this._glide(); }); this._hro.observe(this._grid);   // content resized: narrow cards to whole rows, room vars + height glide
    }
    _fitSpans() {   // grid_options.min_width: a card keeps its columns only while it gets at least that width, else it takes the whole row
      const W = this._grid.clientWidth; if (!W || !this._kids) return;
      const gap = parseFloat(getComputedStyle(this._grid).columnGap) || 0, col = (W - 11 * gap) / 12, ph = matchMedia("(max-width: 600px)").matches;
      for (const k of this._kids) {
        const pc = k.__pcPhone && k.__pcPhone !== k.__pcCols;   // grid_options.phone_columns: a phone (max-width 600px) gets that span instead
        if (!pc && (!k.__pcMin || !k.__pcCols || k.__pcCols >= 12)) continue;
        if (!k.__pcMin && k.__pcPh === ph) continue; k.__pcPh = ph;   // set only when phone / wide changes: a span the edit mode previews stays
        const n = ph && pc ? k.__pcPhone : k.__pcCols, w = col * n + gap * (n - 1), span = "span " + (!k.__pcMin || n >= 12 || w >= k.__pcMin ? n : 12); if (k.style.gridColumn !== span) k.style.gridColumn = span;
      }
    }
    static getStubConfig() { return { hash: "#popup", name: "Pop-up", cards: [] }; }
    getCardSize() { return this._isEdit() && !this._c?.yadash_popup_definition ? 1 : 0; }
    getGridOptions() { return { columns: 12, rows: "auto" }; }
    set preview(v) { this._flag = !!v; this._layoutHost(); }
    set editMode(v) { this._flag = !!v; this._layoutHost(); }
    set hass(h) {
      const changed = this._hass?.user?.id !== h?.user?.id;
      this._hass = h;
      if (changed && this.isConnected && this._c?.visibility) this._syncUser();
      if (this._open || this._editor || this._warm) this._kids.forEach(k => { k.hass = h; });
    }
    _allowed() {
      return (this._c.visibility || []).every(v => v.condition !== "user" || v.users.includes(this._hass?.user?.id));
    }
    _syncUser() {
      if (this._warm && !this._allowed()) this.warm(false);
      if (this._open && !this._allowed()) this._hide({});
      else if (!this._open && location.hash === this._c.hash && !openInst()) this._show({}, false);
    }
    get hass() { return this._hass; }

    setConfig(c) {
      if (!c?.hash && !c?.yadash_popup_ref) throw new Error("popup-card: `hash` is required (e.g. '#cameras')");
      const hash = c.yadash_popup_ref ? "" : norm(c.hash);
      if (this._c && this._c.hash !== hash) this._cancelMove();
      const old = this._c; this._c = { ...c, hash }; this._config = this._c;   // _config: what other scripts read from a card
      const v = { "--popup-card-window-height": c.window_height, "--popup-card-top-gap": c.top_gap !== undefined ? (typeof c.top_gap === "number" ? c.top_gap + "px" : c.top_gap) : null,
        "--popup-card-blur": c.backdrop_blur !== undefined ? (typeof c.backdrop_blur === "number" ? c.backdrop_blur + "px" : c.backdrop_blur) : null, "--popup-card-backdrop": c.backdrop_color,
        "--popup-card-background": c.background, "--popup-card-card-background": c.card_background, "--popup-card-radius": c.radius, "--popup-card-padding": c.padding, "--popup-card-gap": c.gap, "--popup-card-row-gap": c.row_gap, "--popup-card-z": c.z_index };
      Object.entries(v).forEach(([k, x]) => { if (x === undefined || x === null || x === "") this.style.removeProperty(k); else this.style.setProperty(k, String(x)); });
      this._user.textContent = c.styles || ""; this._applyWidth();
      this._panel.classList.toggle("full", c.height === "full"); this._panel.classList.toggle("nosafe", c.safe_area === false);
      const hd = !!c.show_header && !!(c.name || c.icon); this._header.hidden = !hd;
      if (hd) { const ic = this._header.querySelector("ha-icon"); ic.hidden = !c.icon; if (c.icon) ic.setAttribute("icon", c.icon); this._header.querySelector("span").textContent = c.name || ""; }
      this._ph.querySelector("span").innerHTML = "";
      this._ph.querySelector("span").append("Pop-up ", Object.assign(document.createElement("b"), { textContent: c.yadash_popup_ref || hash }), c.name ? " · " + c.name : "");
      if (!old || JSON.stringify(old.cards || []) !== JSON.stringify(c.cards || [])) {
        this._builtP = null; this._kids = []; this._grid.textContent = "";
        if (this._open || this._editor || (c.preload && this._allowed())) this._build();
      }
      if (this.isConnected && (old?.visibility || c.visibility)) this._syncUser();
      this._mode(); this._layoutHost();
    }
    connectedCallback() {
      all.add(this); this._editor = inEditor(this); this._item = null;
      requestAnimationFrame(() => this._layoutHost());
      if (this._editor) { this._build(); this._kids.forEach(k => { k.hass = this._hass; }); }
      else if (this._c && location.hash === this._c.hash && !this._open && !openInst()) this._show({ instant: performance.now() - (gone.get(this._c.hash) || -1e9) < 3000 }, false);   // opened directly (link / reload) or the view was rebuilt
      else if (this._c && this._c.preload && this._allowed()) this._build();
      this._mode();
    }
    disconnectedCallback() {
      this._cancelMove();
      all.delete(this);
      if (this._open) { gone.set(this._c.hash, performance.now()); this._open = false; this._bd.hidden = this._panel.hidden = true; fire("popup-card-closed", this._c.hash); }
      this._drop(); lockPage();
      if (this._item && this._item !== this) this._unstyle(this._item);
      this._item = null;
    }

    _lift() {   // every ancestor that makes its own layer (a z-index other than auto) is raised while the pop-up is open, so the panel paints above the other columns and takes its own taps; _drop puts the old values back
      this._drop(); const L = this._lifted = [];
      for (let n = this.assignedSlot || this.parentNode; n && n !== document.body && n !== document.documentElement; n = n.assignedSlot || n.parentNode || n.host) {   // the painted (flat) tree: a slotted card paints inside its slot's wrapper (hui-card-edit-mode's card-wrapper)
        if (!(n instanceof Element)) continue; const cs = getComputedStyle(n); if (cs.zIndex === "auto") continue;
        const e = LIFT.get(n); if (e) e.n++; else { LIFT.set(n, { v: n.style.getPropertyValue("z-index"), pr: n.style.getPropertyPriority("z-index"), n: 1 }); n.style.setProperty("z-index", "9", "important"); }   // shared by pop-ups in the same section: counted, so a closing one does not drop the layer of the one now open
        L.push(n);
      }
    }
    _drop() { for (const n of this._lifted || []) { const e = LIFT.get(n); if (!e || --e.n > 0) continue; LIFT.delete(n); if (e.v) n.style.setProperty("z-index", e.v, e.pr); else n.style.removeProperty("z-index"); } this._lifted = []; }
    static get activePopup() { return openInst(); }
    open() { if (!this._c) return; history.pushState(history.state, "", location.pathname + location.search + (this._c.yadash_popup_ref || this._c.hash)); window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } })); }
    close() {
      if (!this._open) return;
      if (this._viaNav && history.length > 1) { history.back(); return; }   // it was a history entry: Back keeps the browser history right
      history.replaceState(history.state, "", this._c.close_to || location.pathname + location.search);
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: true } }));
    }
    swap(dir) {
      const t = norm(dir > 0 ? this._c.next : this._c.prev); if (!t) return;
      swapDir = dir; history.replaceState(history.state, "", location.pathname + location.search + t);   // replace: Back still closes to the dashboard
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: true } }));
    }

    // window width: one dashboard column by default (the section the card sits in; the narrowest section when it spans more),
    // `width` for a fixed one, full screen width after a double tap on the drag bar (remembered per pop-up)
    _colWidth(cols = 1) {   // `cols` dashboard columns, the gaps between them included
      for (let n = this; n; n = n.parentNode || n.host) {
        if (n.localName === "hui-section" || n.localName === "hui-grid-section") {
          const par = n.parentElement, sibs = par ? [...par.children].filter(x => x.localName === n.localName) : [n];
          const rs = sibs.map(x => x.getBoundingClientRect()).filter(r => r.width > 200), ws = rs.map(r => r.width);
          if (!ws.length) return 0;
          const w = Math.min(...ws), lefts = [...new Set(rs.map(r => Math.round(r.left)))].sort((a, b) => a - b);
          const gap = lefts.length > 1 ? Math.max(0, lefts[1] - lefts[0] - w) : 8;
          return cols * w + (cols - 1) * gap;
        }
      }
      return 0;
    }
    _applyWidth() {
      const c = this._c; if (!c) return;
      const base = c.width === undefined || c.width === null || c.width === "" ? "column" : c.width;
      const flip = (c.double_tap || "wide") === "wide" && !!readWide()[c.hash], use = flip ? (base === "full" ? "column" : "full") : base;   // the double tap switches to the other one
      let w;
      if (use === "full") w = c.wide_width || "calc(100vw - 32px)";
      else if (use === "column" || /^\d+(\.\d+)?\s*col(umn)?s?$/i.test(String(use))) {   // column / "2 columns" / "1.5 columns"
        const n = use === "column" ? 1 : parseFloat(use) || 1, cw = this._colWidth(n), bs = getComputedStyle(this._body), pad = (parseFloat(bs.paddingLeft) || 0) + (parseFloat(bs.paddingRight) || 0);
        w = cw ? Math.round(cw + pad) + "px" : n * 580 + "px"; }   // the CONTENT is that wide (cards as big as on the dashboard); the window adds its own padding
      else w = typeof use === "number" ? use + "px" : String(use);
      const lw = c.landscape_width, land = lw !== undefined && lw !== null && lw !== "" && use !== "full" && innerWidth > innerHeight;
      if (land) w = typeof lw === "number" || /^\d+$/.test(String(lw)) ? lw + "px" : String(lw);   // landscape: its own width (window + sheet)
      this._panel.classList.toggle("lw", land); if (land) this.style.setProperty("--popup-card-landscape-width", w); else this.style.removeProperty("--popup-card-landscape-width");
      this.style.setProperty("--popup-card-width", w); this._panel.classList.toggle("wide", use === "full");
      const lc = parseInt(c.landscape_columns, 10) || 0, wc = (lc && innerWidth > innerHeight ? lc : parseInt(c.window_columns, 10)) || 1;   // landscape_columns: that many columns while landscape
      const had = this._panel.classList.contains("mcol");
      this._panel.classList.toggle("mcol", wc > 1); if (wc > 1) this.style.setProperty("--popup-card-window-columns", String(wc)); else this.style.removeProperty("--popup-card-window-columns");
      if (had !== wc > 1 && this._kids && this._kids.length) requestAnimationFrame(() => this._masonry());
      const ss = c.side_space !== undefined && c.side_space !== null && c.side_space !== "" ? c.side_space : (matchMedia("(pointer: coarse)").matches ? 72 : 0);   // touch: room to tap beside the window
      this.style.setProperty("--popup-card-side-space", use === "full" ? "0px" : typeof ss === "number" || /^\d+$/.test(String(ss)) ? ss + "px" : String(ss));
    }
    _isEdit() { return this._flag || /[?&]edit=1(&|$)/.test(location.search); }
    _isSheet() { try { return matchMedia(this._c.sheet_media || SHEET).matches; } catch (e) { return matchMedia(SHEET).matches; } }
    _mode() {
      const p = this._panel, inl = !!this._editor, sheet = !inl && this._c && this._isSheet();
      p.classList.toggle("inline", inl); p.classList.toggle("sheet", !!sheet); p.classList.toggle("win", !inl && !sheet);
      p.classList.toggle("movable", !inl && !sheet && !!this._c && this._c.movable === true);
      const land = !!sheet && innerWidth > innerHeight && this._c.side_handle !== false, side = land ? camSide() : "";   // the handle goes opposite the camera
      p.classList.toggle("side-l", side === "r"); p.classList.toggle("side-r", side === "l");
      const cb = this._c ? this._c.close_button : undefined; this._close.hidden = inl || (cb === "auto" ? !!sheet || !matchMedia("(hover: hover)").matches : cb !== true);   // default off: Esc / tap outside / Back close it; auto = only a window with a mouse
      const ts = this._c ? this._c.top_space : undefined, auto = ts === undefined || ts === null || ts === "" || ts === "auto";
      const ng = !inl && !p.classList.contains("side-l") && !p.classList.contains("side-r") && (!auto || !matchMedia("(any-pointer: coarse)").matches);   // no touch at all (or top_space set): no grab handle
      p.classList.toggle("nogrip", ng);
      if (ng) { const bs = getComputedStyle(this._body), gap = auto ? Math.max(0, 12 - (parseFloat(bs.paddingTop) || 0)) + "px" : typeof ts === "number" || /^\d+$/.test(String(ts)) ? ts + "px" : String(ts);
        this.style.setProperty("--popup-card-top-space", gap); } else this.style.removeProperty("--popup-card-top-space");
      if (inl) { p.hidden = false; p.inert = false; this._bd.hidden = true; } else if (!this._open) p.hidden = true;
      if (sheet || inl) p.style.translate = ""; else if (this._open) this._applyPos();
    }
    // the card itself takes no room in the dashboard: its grid cell is taken out of the flow (in edit mode it shows a placeholder instead)
    _findItem() {
      let e = this;
      for (let i = 0; i < 8; i++) { const p = e.parentElement || (e.parentNode && e.parentNode.host); if (!p) return this; const d = getComputedStyle(p).display; if (/grid|flex/.test(d)) return e; e = p; }
      return this;
    }
    _unstyle(el) { ["position", "width", "height", "min-height", "margin", "padding", "overflow"].forEach(k => el.style.removeProperty(k)); }
    _layoutHost() {
      if (!this.isConnected || !this._c) return;
      const edit = this._isEdit() && !this._editor && !this._c.yadash_popup_definition; this._ph.hidden = !edit;
      if (this._editor) return;
      const it = this._item && this._item.isConnected ? this._item : (this._item = this._findItem());
      if (edit) { this._unstyle(it); return; }
      it.style.setProperty("position", "absolute"); it.style.setProperty("width", "0"); it.style.setProperty("height", "0"); it.style.setProperty("min-height", "0");
      it.style.setProperty("margin", "0"); it.style.setProperty("padding", "0"); it.style.setProperty("overflow", "visible");
    }

    _build() {
      if (this._builtP) return this._builtP;
      const list = Array.isArray(this._c.cards) ? this._c.cards : [];
      return this._builtP = (async () => {
        const hc = !!customElements.get("hui-card"), helpers = hc ? null : await (window.loadCardHelpers ? window.loadCardHelpers() : Promise.resolve(null));
        this._grid.textContent = "";
        this._kids = list.map(conf => {
          let el;
          if (hc) { el = document.createElement("hui-card"); el.hass = this._hass; el.layout = "grid"; el.preview = this._isEdit(); el.config = conf; if (typeof el.load === "function") el.load(); }
          else if (helpers) { el = helpers.createCardElement(conf); el.hass = this._hass; }
          else { el = document.createElement("div"); el.textContent = "popup-card: no card helpers"; }
          const g = (conf && conf.grid_options) || {}, cols = g.columns === "full" || g.columns === undefined ? 12 : clamp(parseInt(g.columns, 10) || 12, 1, 12);
          el.style.gridColumn = "span " + cols; el.__pcCols = cols; el.__pcMin = parseFloat(g.min_width) || 0; el.__pcPhone = clamp(parseInt(g.phone_columns, 10) || 0, 0, 12);   // min_width: below that many px the card takes the whole row
          if (typeof g.rows === "number") el.style.height = this._rowsH(g.rows);
          el.__pcRows = g.rows;   // rows from the config (a number, "auto" or nothing)
          this._grid.appendChild(el); if (typeof g.rows === "number") this._fixedRO().observe(el); return el;
        });
        this._fitSpans();
        if (this._open) requestAnimationFrame(() => this._watchMasonry());
      })();
    }

    // window_columns: every card spans as many 1 px grid rows as it is tall (+ the gap), so the cards stack per column, side by side
    _masonry() {
      if (!this._panel.classList.contains("mcol") || !this._panel.classList.contains("win")) { this._kids.forEach(k => { k.style.gridRowEnd = ""; }); return; }
      const gap = parseFloat(getComputedStyle(this).getPropertyValue("--popup-card-row-gap")) || 8;
      this._kids.forEach(k => { const h = k.getBoundingClientRect().height; k.style.gridRowEnd = h > 0 ? "span " + Math.ceil(h + gap) : ""; });
    }
    _watchMasonry() {   // cards change height (they load, open a section ...): lay out again
      if (!this._mro) this._mro = new ResizeObserver(() => { cancelAnimationFrame(this._mraf); this._mraf = requestAnimationFrame(() => this._masonry()); });
      this._mro.disconnect(); this._kids.forEach(k => this._mro.observe(k)); this._masonry();
    }
    // A card with a fixed size (rows) must stay in its cell: a picture card (camera, image: it keeps its shape) gets narrower until it fits,
    // centred with margin at the sides; a card that grows with its content (lists, text) gets the cell's height and scrolls inside.
    _fixedRO() { return this._fro || (this._fro = new ResizeObserver(es => es.forEach(e => { const el = e.target.__pcCell || e.target; cancelAnimationFrame(el.__fitRaf); el.__fitRaf = requestAnimationFrame(() => this._fitFixed(el)); }))); }
    _fitFixed(el) {
      const c = el.firstElementChild; let C = el.clientHeight; const W = el.clientWidth;
      if (!c || !C || !W) { if ((el.__fitTry = (el.__fitTry || 0) + 1) < 40) setTimeout(() => this._fitFixed(el), 250); return; }   // the card loads later
      if (!c.__pcCell) { c.__pcCell = el; this._fixedRO().observe(c); }   // the card itself: it can grow later (a picture loads)
      const f = el.__fit, h = c.offsetHeight; if (f && f.W === W && f.C === C && (f.m === "narrow" || f.m === "scroll" || (f.m === "shrink" ? Math.abs(h - C) <= 1 : h <= C + 1))) return;
      el.style.height = this._rowsH(el.__pcRows); C = el.clientHeight;   // start from the set rows (the cell may have shrunk to a lower card before)
      const st = c.style; st.width = st.marginInline = st.height = st.overflow = ""; let m = "none";
      if (c.offsetHeight > C + 1) {
        if (getComputedStyle(c).display === "inline") st.display = "block";
        st.width = Math.floor(W * C / c.offsetHeight) + "px"; st.marginInline = "auto";
        if (c.offsetHeight <= C + 1) m = "narrow"; else { st.width = st.marginInline = ""; st.height = "100%"; st.overflow = "auto"; m = "scroll"; }
      }
      const hc = c.shadowRoot && c.shadowRoot.querySelector("ha-card");   // a card that fills its cell itself (markdown, entities) cuts its content off: let it scroll
      if (m === "none" && hc && hc.scrollHeight > hc.clientHeight + 1 && getComputedStyle(hc).overflowY !== "visible") { hc.style.overflowY = "auto"; m = "scroll"; }
      if (m === "none" && c.offsetHeight > 20 && c.offsetHeight < C - 1) { el.style.height = c.offsetHeight + "px"; C = el.clientHeight; m = "shrink"; }   // a lower card (a camera on a phone): the cell shrinks to it, no empty strip below
      el.__fit = { W, C, m }; el.setAttribute("yd-fit", m);
      if (m === "none" && (el.__fitLate = (el.__fitLate || 0) + 1) < 5) setTimeout(() => { el.__fit = null; this._fitFixed(el); }, 1000);   // content that arrives later (a markdown, a list) does not resize the cell
    }
    _rowsH(n) { return `calc(${n} * var(--row-height, 56px) + ${n - 1} * var(--popup-card-row-gap, 8px))`; }
    // A card that fills its grid cell (map, picture, iframe ...) has no height of its own in a grid row: give it the rows it asks for
    // (getGridOptions, like a sections view does). Only for cards far shorter than that (flat), so cards that size themselves keep their height.
    _fitCollapsed() {
      this._kids.forEach(el => {
        if (el.__pcRows !== undefined || el.style.height || el.hidden || el.style.display === "none") return;
        let o = null; try { o = typeof el.getGridOptions === "function" ? el.getGridOptions() : null; } catch (e) { /* not loaded yet */ }
        let r = o && o.rows; if (typeof r !== "number") return;
        if (typeof o.min_rows === "number") r = Math.max(r, o.min_rows); if (typeof o.max_rows === "number") r = Math.min(r, o.max_rows);
        if (el.offsetHeight < r * 28) el.style.height = this._rowsH(r);   // less than half of what it asks for: it came out flat
      });
    }
    // --popup-card-room / --popup-card-bleed on the grid (see the top comment); popup-card-room on window when they change (next frame: no ResizeObserver loop)
    _room() {
      const P = this._panel, B = this._body; if (!this._open || P.hidden) return;
      const bs = getComputedStyle(B), padT = parseFloat(bs.paddingTop) || 0, padB = parseFloat(bs.paddingBottom) || 0, after = parseFloat(getComputedStyle(B, "::after").height) || 0;
      let mx = parseFloat(getComputedStyle(P).maxHeight); if (!isFinite(mx)) mx = innerHeight;
      if (P.classList.contains("full")) mx = P.offsetHeight;
      const inner = mx - (P.offsetHeight - B.clientHeight) - padT - padB - after, room = Math.round(inner - this._grid.offsetHeight), bleed = Math.round(padB + after);
      if (room === this._rm && bleed === this._bl) return;
      this._rm = room; this._bl = bleed; this._grid.style.setProperty("--popup-card-room", room + "px"); this._grid.style.setProperty("--popup-card-bleed", bleed + "px");
      cancelAnimationFrame(this._rmF); this._rmF = requestAnimationFrame(() => { if (this._open) fire("popup-card-room", this._c.hash); });
    }
    // animate_height: the sheet keeps its old top for a moment and slides (transform) to the new one. Height itself is never animated: that re-lays out every frame (choppy).
    // Runs in the ResizeObserver callback = after layout, before paint, so the new height never shows unanimated. Lower: the old height is held while it slides down, the empty part below the screen.
    _glide() {
      const P = this._panel; this._room();
      const ty0 = this._hA ? (new DOMMatrix(getComputedStyle(P).transform).m42 || 0) : 0, V0 = (this._lh || 0) - ty0;   // visible height now (a glide may be under way)
      if (this._hA) { const a = this._hA; this._hA = null; a.cancel(); }
      if (P.style.height) P.style.height = "";
      const H1 = P.offsetHeight, vw = innerWidth + "x" + innerHeight, vwOk = vw === this._vw; this._vw = vw;
      const skip = this._c.animate_height === false || !this._open || !P.classList.contains("sheet") || P.classList.contains("full") || !vwOk || (this._g && this._g.mode)
        || performance.now() - (this._openedAt || 0) < 450 || P.classList.contains("kb") || performance.now() - (this._kbAt || 0) < 600 || !this._lh || Math.abs(H1 - V0) < 4 || !P.animate;
      this._lh = H1; if (skip) return;
      const o = { duration: 240, easing: EASE };
      if (H1 > V0) { const a = this._hA = P.animate([{ transform: `translateY(${H1 - V0}px)` }, { transform: "none" }], o); a.onfinish = () => { if (this._hA === a) this._hA = null; }; return; }
      P.style.height = V0 + "px"; this._lh = V0;
      const a = this._hA = P.animate([{ transform: "none" }, { transform: `translateY(${V0 - H1}px)` }], { ...o, fill: "forwards" });
      a.onfinish = () => { if (this._hA !== a) return; this._hA = null; P.style.height = ""; this._lh = P.offsetHeight; a.cancel(); };   // height and transform drop in the same frame
      a.oncancel = () => { if (this._hA !== a) return; this._hA = null; P.style.height = ""; this._lh = 0; };   // close / drag cancelled it
    }
    _show(kind = {}, viaNav = true) {
      if (this._c && !this._allowed()) return;
      if (this._warm) { this._warm = false; this._panel.classList.remove("warm"); }   // already built and streaming
      if (this._editor || !this._c?.hash) return;
      this._lift();   // HA's edit wrappers (card-wrapper, section-content: z-index 0) trap the fixed panel under the later columns
      const seq = ++this._seq; this._open = true; this._viaNav = viaNav; this._swipeOut = false; this._openedAt = performance.now(); this._bdDown = false;
      this._build(); this._kids.forEach(k => { k.hass = this._hass; });
      const cb = getComputedStyle(this).getPropertyValue("--popup-card-card-background").trim();   // cards inside the pop-up: own surface colour (option card_background or theme var), else they keep ha-card-background
      if (cb) this._grid.style.setProperty("--ha-card-background", cb); else this._grid.style.removeProperty("--ha-card-background");
      if (this._grid.parentNode !== this._body) this._body.appendChild(this._grid);
      this._applyWidth(); this._mode(); this._bd.hidden = false; this._panel.hidden = false; this._body.scrollTop = 0;
      this._bd.style.pointerEvents = ""; this._panel.inert = false;
      const sheet = this._panel.classList.contains("sheet"), W = innerWidth + 40;
      this._panel.style.transform = ""; this._panel.style.opacity = "";
      if (!sheet) this._applyPos();
      if (kind.instant) { run(this._bd, { opacity: "1" }, 0); run(this._panel, { transform: "none", opacity: "1" }, 0); }   // the same pop-up again after a rebuild: just there, no fade or slide
      else if (kind.swap) { run(this._bd, { opacity: "1" }, 0); run(this._panel, { transform: "none", opacity: "1" }, 380, EASE, { transform: `translateX(${kind.swap * W}px)`, opacity: "1" }); }
      else {
        if (kind.stack) run(this._bd, { opacity: "1" }, 0); else run(this._bd, { opacity: "1" }, 250, "ease-out", { opacity: "0" });
        if (sheet) run(this._panel, { transform: "none", opacity: "1" }, 340, EASE, { transform: "translateY(100%)", opacity: "1" });
        else run(this._panel, { transform: "none", opacity: "1" }, 200, "ease-out", { transform: "scale(.96)", opacity: "0" });
      }
      this._lh = 0; this._rm = this._bl = null; this._room();
      [0, 300, 1000, 2500].forEach(t => setTimeout(() => { if (this._open) { this._fitCollapsed(); this._masonry(); this._room(); } }, t));
      this._watchMasonry();
      lockPage();
      if (seq === this._seq) fire("popup-card-opened", this._c.hash);
    }
    _cam() {   // a camera card inside (live stream / refreshing picture): unload_on_close auto takes the cards out while closed
      if (this.__camC !== this._c) { this.__camC = this._c; let j = ""; try { j = JSON.stringify(this._c.cards || this._c.card || []); } catch (e) {}
        this.__cam = /"type":"(custom:)?[^"]*camera[^"]*"/.test(j) || (/"type":"picture-(entity|glance)"/.test(j) && /"(entity|camera_image)":"camera\./.test(j)); }
      return this.__cam;
    }
    // warm(true): build the cards and keep them invisibly on screen (2% size, transparent, taps pass through), so a camera inside is already
    // streaming when the pop-up opens (e.g. a doorbell). warm(false): back to closed. For other scripts; the pop-up itself never warms on its own.
    warm(on) {
      if (!this._c || this._editor) return;
      if (on) {
        if (this._open || this._warm || !this._allowed()) return; this._warm = true;
        this._build(); this._kids.forEach(k => { k.hass = this._hass; });
        if (this._grid.parentNode !== this._body) this._body.appendChild(this._grid);
        this._applyWidth(); this._mode(); this._panel.classList.add("warm"); this._panel.hidden = false;
      } else {
        if (!this._warm) return; this._warm = false; this._panel.classList.remove("warm");
        if (this._open) return;
        this._panel.hidden = true;
        const u = this._c.unload_on_close, auto = u === undefined || u === "auto";
        if (u === true || (auto && this._cam()) || getComputedStyle(this).getPropertyValue("--popup-card-unload").trim() === "1") this._grid.remove();
      }
    }
    _hide(kind = {}) {
      this._cancelMove();
      const seq = ++this._seq; this._open = false; this._g = null;
      const sheet = this._panel.classList.contains("sheet"), W = innerWidth + 40, swiped = !!this._swipeOut; this._swipeOut = false;
      if (kind.swap || kind.stack) {
        this._bd.style.pointerEvents = "none"; this._panel.inert = true;
        run(this._bd, { opacity: "0" }, 0);
      } else run(this._bd, { opacity: "0" }, 220, "ease-in");
      const p = kind.swap ? run(this._panel, { transform: `translateX(${-kind.swap * W}px)` }, 380, EASE)
        : sheet ? run(this._panel, { transform: "translateY(105%)" }, 230, "ease-in")
          : swiped ? run(this._panel, { transform: `translateY(${innerHeight}px)`, opacity: "1" }, 260, "ease-in")   // window swiped down: off the bottom, like the phone sheet
          : run(this._panel, { transform: "scale(.96)", opacity: "0" }, 150, "ease-in");
      Promise.all([p, new Promise(r => setTimeout(r, 230))]).then(() => {
        if (seq !== this._seq) return;   // opened again meanwhile
        this._bd.hidden = true; this._panel.hidden = true; this._panel.style.transform = ""; this._panel.style.opacity = ""; this._drop();
        const u = this._c.unload_on_close, auto = u === undefined || u === "auto";
        if (u === true || (auto && this._cam()) || getComputedStyle(this).getPropertyValue("--popup-card-unload").trim() === "1") this._grid.remove();   // theme / script var: unload all pop-ups
      });
      lockPage(); this._kb();
      fire("popup-card-closed", this._c.hash);
    }

    // keyboard_top: phone on its side with the on-screen keyboard up for a field in this pop-up = the sheet sits at the top of the visible area, as tall as it is
    _kb() {
      const P = this._panel, vv = window.visualViewport, a = deepActive();
      let mine = false; for (let n = a; n; n = up(n)) if (n === P) { mine = true; break; }
      const on = !!(this._open && vv && this._c && this._c.keyboard_top !== false && P.classList.contains("sheet") && mine && typing(a) && landscape() && kbUp());
      if (on) { this.style.setProperty("--popup-card-kb-top", Math.round(vv.offsetTop) + "px"); this.style.setProperty("--popup-card-kb-h", Math.floor(vv.height) + "px"); }
      if (on !== P.classList.contains("kb")) { this._kbAt = performance.now(); P.classList.toggle("kb", on); if (!on) { this.style.removeProperty("--popup-card-kb-top"); this.style.removeProperty("--popup-card-kb-h"); } }
      this._room();
    }
    // window position: CSS `translate` (stacks with the animated `transform`), kept per hash
    _applyPos() { const s = this._c.movable === true && this._c.remember_position !== false && getPos(this._c.hash); this._setPos(s ? s[0] : 0, s ? s[1] : 0); }   // not movable: always centred
    _safe() {   // the screen's safe area (status bar, rounded corners, home indicator), read from a probe with env() padding
      if (!this._sp) { this._sp = document.createElement("div"); this._sp.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)"; this.shadowRoot.appendChild(this._sp); }
      const cs = getComputedStyle(this._sp), n = v => parseFloat(v) || 0;
      return { t: n(cs.paddingTop), r: n(cs.paddingRight), b: n(cs.paddingBottom), l: n(cs.paddingLeft) };
    }
    _setPos(x, y) {   // the whole window stays on screen: 8 px inside the safe area; measured from its layout size, so an animation running on it does not matter
      const p = this._panel, w = p.offsetWidth, h = p.offsetHeight, M = 8;
      if (w && h) {
        const sa = this._safe(), L = M + sa.l, R = innerWidth - M - sa.r, T = M + sa.t, B = innerHeight - M - sa.b;
        const bl = (innerWidth - w) / 2, bt = (innerHeight - h) / 2;   // where it sits centred (left / top 50%, translate -50%)
        x = w > R - L ? 0 : clamp(x, L - bl, R - w - bl);
        y = h > B - T ? T - bt : clamp(y, T - bt, B - h - bt);
      }
      x = Math.round(x); y = Math.round(y); this._pos = [x, y];
      p.style.translate = x || y ? `calc(-50% + ${x}px) calc(-50% + ${y}px)` : "";
      return this._pos;
    }
    _wireMove() {   // window: drag by the top edge / title; double-tap / double-click = centre
      let m = null, lastTap = 0;
      const ok = e => this._open && this._panel.classList.contains("win") && !e.composedPath().includes(this._close) && (e.button === 0 || e.pointerType !== "mouse");
      const down = e => { if (m || !e.isPrimary || !ok(e)) return; m = { id: e.pointerId, x0: e.clientX, y0: e.clientY, o: [...(this._pos || [0, 0])], moved: false, el: e.currentTarget }; try { m.el.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } };
      const move = e => {
        if (!m || e.pointerId !== m.id) return; const dx = e.clientX - m.x0, dy = e.clientY - m.y0;
        if (!m.moved && Math.hypot(dx, dy) < 5) return;
        if (!(this._c.movable === true)) { m.dragged = true; return; }   // not movable: a drag is no tap (the touch handler closes on a swipe down)
        if (!m.moved) { m.moved = true; this._panel.classList.add("moving"); this._panel.style.transition = "none"; }
        this._setPos(m.o[0] + dx, m.o[1] + dy);
      };
      const end = (cancel, e) => {
        if (!m || (e && m.id !== e.pointerId)) return; const was = m; m = null; this._panel.classList.remove("moving"); this._panel.style.transition = "";
        if (cancel && was.moved) { this._setPos(...was.o); lastTap = 0; return; }
        if (was.moved) { if (this._c.remember_position !== false) { const v = this._pos; savePos(this._c.hash, v[0] || v[1] ? v : null); } lastTap = 0; return; }
        if (cancel || was.dragged) { lastTap = 0; return; }
        const now = Date.now();
        const dt = this._c.double_tap || "wide";
        if (now - lastTap < 350 && dt !== "none") {
          lastTap = 0;
          if (dt === "wide") {   // one column <-> full width; the position is kept (clamped to the screen)
            saveWide(this._c.hash, !readWide()[this._c.hash]); this._applyWidth();   // the width changes at once, so the clamp measures the final size
            this._panel.style.transition = "translate 200ms ease-out"; this._applyPos();
          } else { this._panel.style.transition = "translate 200ms ease-out"; this._setPos(0, 0); savePos(this._c.hash, null); }
          setTimeout(() => { this._panel.style.transition = ""; this._applyPos(); }, 260);
        }
        else lastTap = now;
      };
      this._cancelMove = () => { end(true); lastTap = 0; };
      [this._top, this._header].forEach(el => {
        el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", e => end(false, e)); el.addEventListener("pointercancel", e => end(true, e));
        el.addEventListener("lostpointercapture", e => { if (e.target === el) end(true, e); });
        el.addEventListener("click", e => e.stopPropagation());
      });
    }
    _wireTouch() {   // sheet: drag down = close; prev / next: sideways = swap. The panel follows the finger.
      const P = this._panel;
      P.addEventListener("touchstart", e => {
        this._g = null; if (!this._open || e.touches.length !== 1) return;
        const path = e.composedPath(), sheet = P.classList.contains("sheet");
        if (!sheet && this._c.movable === true && (path.includes(this._top) || path.includes(this._header))) return;   // movable window: the top edge moves it
        const k = path.indexOf(P); if (path.slice(0, k < 0 ? path.length : k).some(skipEl)) return;
        this._g = { x0: e.touches[0].clientX, y0: e.touches[0].clientY, t0: Date.now(), path, mode: null, sheet };
      }, { passive: true });
      P.addEventListener("touchmove", e => {
        const g = this._g; if (!g || !e.touches[0]) return;
        const dx = e.touches[0].clientX - g.x0, dy = e.touches[0].clientY - g.y0;
        if (!g.mode) {
          if ((g.sheet || !(this._c.movable === true)) && this._c.swipe_close !== false && dy > 10 && dy > 1.3 * Math.abs(dx) && !scrolledDown(g.path, P)) g.mode = "v";
          else if ((this._c.prev || this._c.next) && Math.abs(dx) > 12 && Math.abs(dx) > 1.5 * Math.abs(dy) && !hScroll(g.path, P)) g.mode = "h";
          else if (Math.abs(dx) > 12 || Math.abs(dy) > 12) { this._g = null; return; }
          if (g.mode) P.getAnimations().forEach(a => a.cancel());
        }
        if (!g.mode) return;
        if (e.cancelable) e.preventDefault();
        if (g.mode === "v") {
          P.style.transform = `translateY(${Math.max(0, dy)}px)`;
          if (!g.sheet && dy > 30 && P.getBoundingClientRect().bottom > innerHeight) { this._g = null; this._swipeOut = true; this.close(); }   // window dragged past the screen bottom: it goes, sliding off
        }
        else P.style.transform = `translateX(${(dx < 0 ? this._c.next : this._c.prev) ? dx : dx / 4}px)`;   // no pop-up that way: resists
      }, { passive: false });
      P.addEventListener("touchend", e => {
        const g = this._g; this._g = null; if (!g || !g.mode || !e.changedTouches[0]) return;
        const dx = e.changedTouches[0].clientX - g.x0, dy = e.changedTouches[0].clientY - g.y0, fast = Date.now() - g.t0 < 250;
        if (g.mode === "v" && (dy > 80 || (dy > 30 && fast))) { this._swipeOut = true; this.close(); }   // swiped down: it slides off the bottom (also a window)
        else if (g.mode === "h" && (Math.abs(dx) > 50 || (Math.abs(dx) > 20 && fast)) && (dx < 0 ? this._c.next : this._c.prev)) this.swap(dx < 0 ? 1 : -1);
        else run(P, { transform: "none" }, 180, "ease-out");
      }, { passive: true });
      P.addEventListener("touchcancel", () => { const g = this._g; this._g = null; if (g && g.mode) run(P, { transform: "none" }, 180, "ease-out"); }, { passive: true });
    }
  }
  customElements.define("popup-card", PopupCard);
  addEventListener("resize", () => all.forEach(i => { if (i._open) { i._applyWidth(); i._mode(); i._masonry(); i._room(); } }));
  let kbF = 0; const kbAll = () => { cancelAnimationFrame(kbF); kbF = requestAnimationFrame(() => all.forEach(i => { if (i._open || i._panel.classList.contains("kb")) i._kb(); })); };   // focus moves / keyboard slides in or out / iOS pans the page
  addEventListener("focusin", kbAll); addEventListener("focusout", kbAll);
  if (window.visualViewport) { visualViewport.addEventListener("resize", kbAll); visualViewport.addEventListener("scroll", kbAll); }
  if (screen.orientation) screen.orientation.addEventListener("change", () => all.forEach(i => { if (i._open) i._mode(); }));   // 180 degree turn: no resize, but the camera changed sides
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "popup-card", name: "Pop-up card", description: "Pop-up that opens on a #hash: bottom sheet on phones, movable window on tablets and desktop" });
})();
