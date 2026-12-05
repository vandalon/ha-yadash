/* YADASH behaviour: the page behind an open overlay does not scroll.
   A wheel, trackpad or touch scroll over a full-screen overlay (volume and dial overlays, remote pop-ups, player menus,
   edit dialogs, HA dialogs) only scrolls what inside the overlay can still scroll; it never chains to the page behind
   (which also showed HA's top bar). Room pop-ups (popup-card) have their own guard for their panel. Always on (CORE). */
let offs = [];
export function start() {
  const L = (t, type, fn, o) => { t.addEventListener(type, fn, o); offs.push(() => t.removeEventListener(type, fn, o)); };
  const scrolls = (n, ax) => { const cs = getComputedStyle(n); return /(auto|scroll)/.test(ax ? cs.overflowX : cs.overflowY) && (ax ? n.scrollWidth > n.clientWidth + 1 : n.scrollHeight > n.clientHeight + 1); };
  const can = (path, dx, dy) => {   // dx / dy: finger movement (positive = content would move toward the start)
    const ax = Math.abs(dx) > Math.abs(dy), d = ax ? dx : dy;
    return path.some(n => n && n.nodeType === 1 && scrolls(n, ax) && (ax
      ? (d > 0 ? n.scrollLeft > 0 : n.scrollLeft + n.clientWidth < n.scrollWidth - 1)
      : (d > 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1)));
  };
  const is = (n, s) => { try { return n.matches(s); } catch (x) { return false; } };
  // the overlay in the path: a fixed layer that covers the screen and is clearly above the page (modal / popover / high z-index / outside the page itself)
  const overlay = path => {
    const page = path.some(n => n && n.localName === "home-assistant-main");
    for (let i = 0; i < path.length; i++) {
      const n = path[i]; if (!n || n.nodeType !== 1 || n === document.documentElement || n === document.body) continue;
      if (is(n, ":modal")) return i;
      const cs = getComputedStyle(n); if (cs.position !== "fixed") continue;
      const r = n.getBoundingClientRect(); if (r.width < innerWidth * 0.9 || r.height < innerHeight * 0.9) continue;
      if (is(n, ":popover-open") || (parseInt(cs.zIndex, 10) || 0) >= 100 || !page) return i;
    }
    return -1;
  };
  const guard = (e, dx, dy) => {
    const path = e.composedPath(), k = overlay(path); if (k < 0) return;
    if (!can(path.slice(0, k + 1), dx, dy)) e.preventDefault();
  };
  L(document, "wheel", e => { if (e.cancelable && !e.ctrlKey && !e.defaultPrevented) guard(e, -e.deltaX, -e.deltaY); }, { capture: true, passive: false });
  let x0 = 0, y0 = 0, t0 = 0, have = false;
  L(document, "touchstart", e => { const t = e.touches[0]; if (t) { x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); have = true; } }, { capture: true, passive: true });
  for (const t of ["touchend", "touchcancel"]) L(document, t, () => { have = false; }, { capture: true, passive: true });
  L(document, "touchmove", e => {
    const t = e.touches[0]; if (!t || !e.cancelable || e.defaultPrevented || e.touches.length > 1) return;
    if (!have || Date.now() - t0 > 4000) { x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); have = true; return; }   // the touchstart never reached us
    guard(e, t.clientX - x0, t.clientY - y0);
  }, { capture: true, passive: false });
}
export function stop() { offs.forEach(f => f()); offs = []; }
