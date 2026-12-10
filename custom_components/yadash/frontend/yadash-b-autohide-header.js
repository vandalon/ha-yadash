/* YADASH behaviour "autohide header" (loaded by yadash-behaviour.js when Hide the top bar is on for this user): hides the HA top bar (menu button) and shows it again on a pull-down at the very top of the page; it hides again after 6 s, on a tap elsewhere, a swipe up or scrolling down.
   The bar is see-through and has no title text: only the menu button and the dashboard tabs.
   All devices (desktop too: a mouse-wheel / trackpad scroll up at the top of the page is the pull-down). The sidebar is kept hidden on phones, touch tablets (iPad),
   after opening the dashboard once with ?autohide=1 (stored in this browser; ?autohide=0 = back to normal). The switch (and its users) comes from the dashboard config (autohide_header), read by the loader. Reaches into HA's internal hui-root, so re-check after big frontend updates. */
let offs = [];
export function start(api) {
  if (matchMedia("(hover: hover) and (pointer: fine)").matches && !navigator.maxTouchPoints) return;   // a desktop browser (mouse, no touch): the top bar always shows (owner 2026-12-10)
  const L = (t, type, fn, o) => { t.addEventListener(type, fn, o); offs.push(() => t.removeEventListener(type, fn, o)); };
  const PULL = 90;   // px of pull-down at the top needed before the bar shows
  const HIDE_AFTER = 4000;   // ms: a shown bar with no tap in it hides again (owner 2026-12-09) (also on a tap elsewhere, a swipe up or scrolling down)
  const haptic = () => api.haptic("light");
  let root = null, hdr = null, box = null, shown = false, lastY = 0, ty = null;
  const find = () => {
    try {
      return document.querySelector("home-assistant").shadowRoot.querySelector("home-assistant-main").shadowRoot
        .querySelector("ha-panel-lovelace").shadowRoot.querySelector("hui-root");
    } catch (e) { return null; }
  };
  const LAND = matchMedia("(orientation: landscape)"); let BASE, PULLUP;
  const NOTCH = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) <= 500;   // phone: pull-up into the notch / island area (portrait only)
  const upd = () => { const up = NOTCH && !LAND.matches; BASE = up ? "calc(env(safe-area-inset-top, 0px) + 8px)" : "max(env(safe-area-inset-top, 0px), 14px)"; const tab = matchMedia("(pointer: coarse)").matches; PULLUP = up ? "-24px" : tab ? (LAND.matches ? "-16px" : "-16px") : "0px"; }; upd();   // iPad: 16 px pull-up in portrait and landscape (user)   // landscape, and iPad / desktop in any orientation: no notch on top, so the pull-up would push the TTS bar / first chip row off the screen: margin instead
     // hidden: first row starts just below the dynamic island
  const SCAN = () => 20000;   // how long after a page change the pinned cards are searched for (they render one by one)
  let chip = null, scanned = 0, scanUntil = 0;
  const findChip = () => {   // the fixed text-to-speech pill: it slides up under the island with the bar
    const now = Date.now(), ok = chip && chip.every(c => c.isConnected);
    if (ok && (now - scanned < 3000 || now > scanUntil)) return chip;   // rescan every 3 s only for 20 s after a page change (cards render one by one), not forever: it walks the whole page
    scanned = Date.now();
    const out = [];
    const w = n => {
      if (!n) return;
      if (n.nodeType === 1 && /^TTS-PILL$/i.test(n.tagName) && getComputedStyle(n).position === "fixed") { out.push(n); return; }
      for (const c of n.children || []) w(c);
      if (n.shadowRoot) w(n.shadowRoot);
    };
    w(box);
    return (chip = out);
  };
  let hdrH = 0, padKey = "";
  const pad = () => {   // near the top the shown bar pushes the content down instead of covering the first row
    if (!box || !hdr) return;
    if (!hdrH) hdrH = hdr.offsetHeight;
    const push = shown && window.scrollY < hdrH;
    const cs = findChip();
    const pills = cs.filter(c => /^TTS-PILL$/i.test(c.tagName));
    const extra = pills.reduce((h, c) => h + c.offsetHeight + 14, 0);   // room for the pill under the bar
    const key = [push, shown, extra, cs.length, innerWidth > 767, ...pills.map(c => c.style.top)].join("|");   // the pill's own top (card_mod may set it late)
    const stale = cs.some(c => !/^TTS-PILL$/i.test(c.tagName) && c.style.opacity !== (shown ? "" : "0"));   // a re-rendered chips card (new element, same count) has no hide style yet: reading inline style is cheap
    if (key === padKey && !stale) return; padKey = key;   // nothing changed: no style writes (each write costs a style recalc + layout on every call)
    box.style.paddingTop = push && innerWidth > 767 ? (hdr.offsetHeight + 4) + "px" : push ? (hdr.offsetHeight + 4 + (extra ? extra - 10 : 0)) + "px" : (extra ? "calc(" + BASE + " + " + (extra - 20) + "px)" : BASE); box.style.marginTop = push ? "0" : PULLUP;
    for (const c of cs) {
      const pill = /^TTS-PILL$/i.test(c.tagName);   // the text pill stays visible (with its presets); it only slides up under the island while the bar is hidden
      c.style.transition = pill ? "top .2s" : "opacity .2s";
      if (pill) { if (c._top0 === undefined || (shown && c.style.top !== c._top0 && c.style.top.indexOf("+ 4px") < 0)) c._top0 = c.style.top; c.style.top = shown ? c._top0 : "calc(" + BASE + " + 4px)"; }
      else { c.style.opacity = shown ? "" : "0"; c.style.pointerEvents = shown ? "" : "none"; }
    }
  };
  let hideT = 0, tapHide = false;   // tapHide: a touch at the top of the page while the bar shows: it may be the pull that refreshes, so the bar hides only when the finger lifts without a pull (owner 2026-12-10)
  const later = () => { clearTimeout(hideT); if (shown) hideT = setTimeout(() => set(false), HIDE_AFTER); };   // shown bar goes away by itself (pages that cannot scroll down too)
  const set = on => {
    if ((location.hash || "").length <= 1 && !(on && ty !== null)) document.documentElement.style.overscrollBehaviorY = on ? "" : "none";   // shown by a finger: the page stays put until that finger lifts (touchend frees the pull)   // bar hidden: a pull at the top only shows the bar; bar shown: the next pull refreshes the page (owner 2026-12-10)
    if (!hdr || on === shown) return;
    if (on) haptic(); shown = on; hdr.style.transform = on ? "" : "translateY(-110%)"; pad(); later();
  };
  const inBar = e => { const p = e.composedPath(); return !!hdr && (p.includes(hdr) || (chip || []).some(c => p.includes(c))); };   // the bar or the cards that show with it (chips)
  L(window, "pointerdown", e => { if (!root || !shown) return; if (inBar(e)) later(); else if (e.pointerType === "touch" && window.scrollY <= 0 && !popOpen()) tapHide = true; else set(false); }, { capture: true, passive: true });   // a tap elsewhere hides it, a tap on the bar keeps it
  L(window, "click", e => { if (root && shown && inBar(e) && e.composedPath().some(x => /TAB$/i.test(x.tagName || "") && !/GROUP$/i.test(x.tagName))) { clearTimeout(hideT); hideT = setTimeout(() => set(false), 2000); } }, { capture: true, passive: true });   // a tap on a tab: the bar hides 2 s later (time to pick another tab)
  L(LAND, "change", () => { upd(); hdrH = 0; padKey = ""; pad(); });
  L(window, "resize", () => { hdrH = 0; padKey = ""; });
  L(window, "location-changed", () => { scanUntil = Date.now() + SCAN(); padKey = ""; });
  const PHONE = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) <= 500;
  const TABLET = !PHONE && matchMedia("(pointer: coarse)").matches && navigator.maxTouchPoints > 1;   // iPad (its Safari says Macintosh, so no UA check): same as a phone
  const attach = hr => {
    root = hr; hdr = hr.shadowRoot.querySelector(".header"); box = hr.shadowRoot.querySelector("hui-view-container"); hdrH = 0; padKey = ""; chip = null; scanUntil = Date.now() + SCAN();
    if (!hdr || !box) { root = null; return; }
    if (PHONE) { const m = "max(var(--safe-area-inset-left, 0px), var(--safe-area-inset-right, 0px))"; box.style.paddingLeft = m; box.style.paddingRight = m; }   // landscape: the notch inset is on one side only, so the view sat off-centre. Same inset on both sides
    hdr.style.backgroundColor = "transparent"; hdr.style.boxShadow = "none"; hdr.style.borderBottom = "none";   // see-through bar: the page (and its background) shows behind the menu button
    const tt = hdr.querySelector(".main-title"); if (tt) tt.style.visibility = "hidden";   // no title text: the bar shows only the menu button and the tabs
    hdr.style.transition = "transform .2s"; box.style.transition = "padding-top .2s, margin-top .2s";   // BASE keeps content clear of the notch / dynamic island
    shown = true; set(false); lastY = window.scrollY;
  };
  const detach = () => { if (hdr) { hdr.style.transform = ""; hdr.style.transition = ""; hdr.style.backgroundColor = ""; hdr.style.boxShadow = ""; hdr.style.borderBottom = ""; const tt = hdr.querySelector(".main-title"); if (tt) tt.style.visibility = ""; } if (box) { box.style.paddingLeft = ""; box.style.paddingRight = ""; box.style.paddingTop = ""; box.style.marginTop = ""; box.style.transition = ""; } for (const c of chip || []) { c.style.opacity = ""; c.style.pointerEvents = ""; if (c._top0 !== undefined) c.style.top = c._top0; } root = hdr = box = chip = null; };
  let wheel = 0, topStart = false, topAt = 0, wheelAt = 0;   // topAt: when the page reached the top; wheelAt: the last wheel event
  const WPULL = 250, SETTLE = 500;   // desktop: a wheel / trackpad pull needs more than a finger, and it counts only when it starts after the page came to rest at the top (no left-over swing of a scroll up)
  L(window, "scroll", () => {
    if (!root) return;
    const y = window.scrollY, prev = lastY, d = y - lastY; lastY = y;
    if (y <= 0 && prev > 0) topAt = Date.now();   // only the moment the page arrives at the top (Safari's elastic pull at the top also scrolls up: it kept moving topAt, so a pull never counted)
    const max = document.documentElement.scrollHeight - window.innerHeight;
    pad();
    if (y <= 0 || y >= max - 2) return;   // ignore the iOS rubber-band bounce at the top/bottom
    if (d > 0) set(false);   // scroll down hides; scrolling up does not show the bar (only a pull-down at the very top does)
  }, { passive: true });
  // A pop-up (the URL has a #hash) or a touch that starts inside a dialog is never a pull-down on the page: scrolling or swiping in the pop-up must not reveal the bar.
  const popOpen = () => (location.hash || "").length > 1;
  const inDialog = e => { try { return e.composedPath().some(n => n && n.localName && (/dialog|popup|more-info|bottom-sheet/.test(n.localName) || (n.getAttribute && n.getAttribute("role") === "dialog"))); } catch (x) { return false; } };
  const chain = () => { const d = document.documentElement.style; if (popOpen()) { if (d.overscrollBehavior !== "none") { d.overscrollBehavior = "none"; mine = true; } } else if (mine) { d.overscrollBehavior = ""; mine = false; if (!shown) d.overscrollBehaviorY = "none"; } };   // no scroll chaining / bounce of the page behind an open pop-up (iOS 16+)
  let mine = false;
  for (const t of ["hashchange", "popstate", "location-changed"]) L(window, t, chain);
  document.documentElement.style.overscrollBehaviorY = "none"; offs.push(() => { document.documentElement.style.overscrollBehaviorY = ""; });
  chain(); offs.push(() => { if (mine) document.documentElement.style.overscrollBehavior = ""; });
  L(window, "wheel", e => { if (e.defaultPrevented || popOpen() || inDialog(e)) { wheel = 0; return; } const now = Date.now(), gap = now - wheelAt; wheelAt = now; if (gap > 800) wheel = 0;   // a long pause: a new gesture (mouse wheel clicks come up to ~0.5 s apart)
    if (root && window.scrollY <= 0 && e.deltaY < 0 && now - topAt > SETTLE && (gap > 300 || wheel > 0) && (wheel -= e.deltaY) > WPULL) set(true); if (e.deltaY > 0 || window.scrollY > 0) wheel = 0; }, { passive: true });
  L(window, "touchend", () => { ty = null; if (tapHide) { tapHide = false; set(false); return; } if (shown && (location.hash || "").length <= 1) setTimeout(() => { if (shown && ty === null) document.documentElement.style.overscrollBehaviorY = ""; }, 250); }, { passive: true });   // the pull that showed the bar ends: only a new pull refreshes
  L(window, "touchstart", e => { ty = e.touches[0].clientY; topStart = window.scrollY <= 0 && !popOpen() && !inDialog(e); }, { passive: true });   // the pull must start at the top
  L(window, "touchmove", e => { if (!root || ty === null || e.defaultPrevented) return; const dy = e.touches[0].clientY - ty;
    if (Math.abs(dy) > 10) tapHide = false;   // the finger moves: a pull or a scroll, not a tap
    if (topStart && window.scrollY <= 0 && dy > PULL) set(true); else if (shown && dy < -40) set(false); }, { passive: true });
  // phones: never dock the sidebar (HA docks it in landscape because the screen is wide). Same as the profile setting "Always hide the sidebar"; stored per browser.
  const hideSidebar = () => {
    const ha = document.querySelector("home-assistant");
    if (ha && ha.hass && ha.hass.dockedSidebar !== "always_hidden")
      ha.dispatchEvent(new CustomEvent("hass-dock-sidebar", { detail: { dock: "always_hidden" }, bubbles: true, composed: true }));
  };
  const qa = new URLSearchParams(location.search).get("autohide");
  try { if (qa === "1") localStorage.setItem("autohideHeader", "1"); else if (qa === "0") localStorage.removeItem("autohideHeader"); } catch (e) {}
  const STORED = (() => { try { return localStorage.getItem("autohideHeader") === "1"; } catch (e) { return false; } })();
  const force = () => STORED;
  const follow = () => {   // follow navigation / dashboard re-renders (runs only while this behaviour is on)
    if (!api.on("autohide_header")) { if (root) detach(); return; }
    if (PHONE || TABLET || force()) hideSidebar();
    const hr = find();
    if (!hr) { if (root) detach(); return; }
    if (hr !== root || !hdr || !hdr.isConnected) { if (root) detach(); attach(hr); } else pad();   // pad() also picks up the chip once it has rendered
  };
  follow(); const iv = setInterval(follow, 1000);
  offs.push(() => { clearInterval(iv); clearTimeout(hideT); if (root) detach(); });
}
export function stop() { offs.forEach(f => f()); offs = []; }
