/* YADASH behaviour "select toggle" (core). A Bubble Card select: a tap on its arrow (or the card) while the list is open must close the list.
   The open list closes on the press, and the click that follows opened it again at once (in a pop-up, on touch). So a press that starts
   while the list of that card is open swallows the click that follows. */
let offs = [];
const openDd = (path) => { for (const n of path) { if (n && n.localName === "bubble-card") { const r = n.shadowRoot; const d = r && r.querySelector("ha-dropdown"); return d && (d.open || d.hasAttribute("open")) ? n : null; } } return null; };
export function start() {
  let card = null, at = 0;
  const down = (e) => { const c = openDd(e.composedPath()); if (!c) return; const inList = e.composedPath().some((n) => n && n.localName && /dropdown-item|menu-item|mwc-list-item/.test(n.localName)); if (!inList) { card = c; at = Date.now(); } };
  const click = (e) => { if (!card || Date.now() - at > 800) { card = null; return; } if (e.composedPath().includes(card)) { e.stopPropagation(); e.preventDefault(); } card = null; };
  window.addEventListener("pointerdown", down, true); window.addEventListener("click", click, true);
  offs = [() => window.removeEventListener("pointerdown", down, true), () => window.removeEventListener("click", click, true)];
}
export function stop() { offs.forEach((f) => f()); offs = []; }
