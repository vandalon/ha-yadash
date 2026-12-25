/* YADASH behaviour "dropdown guard" (core). While a Home Assistant list (ha-dropdown: a select, a Bubble Card select, a menu) is open,
   the first tap outside it only closes the list. The button, card or slider under the finger does not get that tap.
   (HA's own list has no layer behind it: a tap outside closed the list AND pressed what was under it. Owner 2026-12-11.)
   An open list also shows the current choice as the marked item, not the first one.
   The open lists are followed by their own events (wa-show / wa-after-hide reach the window), so a tap costs no search of the page. */
let offs = [];
const TAGS = /^(ha-dropdown|wa-dropdown)$/;
export function start(api) {
  const open = new Set();
  let guard = 0;   // > now: the tap that closed a list is still on its way (pointerup, mouse and touch events, click): all swallowed
  const on = (t, fn) => { window.addEventListener(t, fn, true); offs.push(() => window.removeEventListener(t, fn, true)); };
  const dd = (e) => { const n = e.composedPath()[0]; return n && n.localName && TAGS.test(n.localName) ? n : null; };
  // The list opens with the current choice marked, not the first one (owner 2026-12-11). HA marks the first item; the item of the current value gets the focus.
  const hostOf = (n, tag) => { for (let i = 0; n && i < 8; i++) { const r = n.getRootNode && n.getRootNode(); n = r && r.host; if (n && n.localName === tag) return n; } return null; };
  const current = (d) => {
    const items = d.getItems ? d.getItems() : [...d.querySelectorAll("ha-dropdown-item")]; if (!items.length) return null;
    let it = items.find((i) => i.classList.contains("on") || i.checked || i.hasAttribute("selected") || i.getAttribute("aria-checked") === "true"); if (it) return it;
    const sel = hostOf(d, "ha-select"), bc = hostOf(d, "bubble-card"), h = api.hass();
    let v = sel && sel.value != null && sel.value !== "" ? sel.value : null;
    if (v == null && bc && bc.config && bc.config.entity && h && h.states[bc.config.entity] && !bc.config.select_attribute) v = h.states[bc.config.entity].state;
    return v == null ? null : items.find((i) => String(i.value) === String(v)) || null;
  };
  const mark = (d) => { try { if (!(d.open || d.hasAttribute("open"))) return; const it = current(d); if (it && it.focus) { it.focus({ preventScroll: false }); if (it.scrollIntoView) it.scrollIntoView({ block: "nearest" }); } } catch (x) { /* a list of another kind */ } };
  on("wa-show", (e) => { const n = dd(e); if (n) { open.add(n); requestAnimationFrame(() => requestAnimationFrame(() => mark(n))); } });
  on("wa-after-show", (e) => { const n = dd(e); if (n) mark(n); });
  on("wa-after-hide", (e) => { const n = dd(e); if (n) open.delete(n); });
  const live = () => { for (const n of [...open]) if (!n.isConnected || !(n.open || n.hasAttribute("open"))) open.delete(n); return open.size; };
  const down = (e) => {
    if (e.isPrimary === false && guard && Date.now() < guard) { api.stopAll(e); return; }
    guard = 0;   // a fresh press after a cancel or scroll has no compatibility click from the old tap
    if (!open.size || !live()) return;
    const path = e.composedPath();
    if ([...open].some((n) => path.includes(n))) return;   // a tap in the list itself (a choice, its scroll bar) or on its own field
    for (const n of [...open]) { try { n.open = false; } catch (x) { /* gone */ } }
    guard = Date.now() + 1500; api.stopAll(e);
  };
  const mid = (e) => { if (guard && Date.now() < guard) api.stopAll(e); };
  const up = (e) => { if (guard && Date.now() < guard) { api.stopAll(e); guard = Math.min(guard, Date.now() + 500); } };   // no click follows a scroll or a drag: the guard ends soon
  const click = (e) => { if (guard && Date.now() < guard) { api.stopAll(e); e.preventDefault(); guard = 0; } };
  // first in line: the other behaviours (hold actions, sliders) must not see the tap either
  for (const [t, fn] of [["pointerdown", down], ["mousedown", mid], ["touchstart", mid], ["pointerup", up], ["mouseup", mid], ["touchend", mid], ["click", click]]) offs.push(api.listen(t, fn, { first: true }));
}
export function stop() { offs.forEach((f) => f()); offs = []; }
