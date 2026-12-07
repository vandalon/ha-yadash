/* YADASH behaviour "chip rows" (always on with a YADASH dashboard, loaded by yadash-behaviour.js): the fixed top bar of chips on Home in full-width rows.
   The bar is the mushroom-chips-card whose card_mod :host block sets --yadash-chip-rows (engine/generator.py chips_bar).
   Rows: as many chips per row as fit at the widest chip's own width; N chips go into the fewest rows, row sizes differ by at most one, bigger rows first
   (5 -> 3+2, 7 -> 4+3, 8 -> 4+4). Every chip in a row gets the same width, together the full width. Recomputed on a width change and when a chip shows, hides or changes text.
   Not counted (and hidden): a conditional chip whose condition is not met, a template chip with no icon and no text (a count chip at 0).
   Reaches into mushroom (.chip-container, mushroom-chip, ha-card): re-check after big mushroom updates. */
let offs = [];
const seen = new Set();   // WeakRefs of the bars
const TAGS = ["yadash-chips-card", "mushroom-chips-card"], MARK = "--yadash-chip-rows";   // our own chips card (frontend/yadash-chips.js) has the same inner parts

export function rows(n, per) {   // the row sizes for n chips with at most per in a row
  if (n < 1) return [];
  const r = Math.ceil(n / Math.max(1, per)), base = Math.floor(n / r), extra = n % r;
  return Array.from({ length: r }, (_, i) => base + (i < extra ? 1 : 0));
}

const isBar = cfg => {   // card_mod or card_styles' `styles` (string, or "." / "" for this level)
  const cm = cfg && cfg.card_mod, sy = cfg && cfg.styles;
  const st = sy ? (typeof sy === "string" ? sy : sy["."] || sy[""]) : cm && (typeof cm.style === "string" ? cm.style : cm.style && (cm.style["."] || cm.style[""]));
  return typeof st === "string" && st.includes(MARK);
};
const inner = k => { const r = k.shadowRoot; if (r) return r.querySelector("yadash-chip, mushroom-chip"); const c = k.firstElementChild; return c ? inner(c) : null; };   // a conditional chip holds its chip in its light DOM
const full = k => { if (k.hidden) return false; const m = inner(k); return !m || !!m.querySelector("*") || !!m.textContent.trim(); };

function lay(el) {
  const cc = el.shadowRoot && el.shadowRoot.querySelector(".chip-container"); if (!cc) return;
  const kids = [...cc.children], shown = kids.filter(full);
  watch(el, cc, kids);
  kids.forEach(k => {   // back to the chips' own width, to measure them
    k.style.removeProperty("grid-column"); k.style.setProperty("flex", "0 0 auto", "important");
    if (!shown.includes(k)) k.style.setProperty("display", "none", "important"); else k.style.removeProperty("display");
    const m = inner(k), hc = m && m.shadowRoot && m.shadowRoot.querySelector("ha-card");
    if (m) m.style.removeProperty("display"); if (hc) hc.style.removeProperty("width");
  });
  cc.style.removeProperty("display"); cc.style.removeProperty("grid-template-columns");
  const n = shown.length; if (!n) return;
  const gap = parseFloat(getComputedStyle(cc).columnGap) || 8, avail = cc.clientWidth;
  const w = Math.max(...shown.map(k => k.getBoundingClientRect().width));
  const rs = rows(n, Math.floor((avail + gap) / (w + gap))), big = rs[0], small = rs[rs.length - 1];
  const cols = big === small ? big : big * small;   // a grid both row sizes divide (big = small + 1)
  cc.style.setProperty("display", "grid", "important");
  cc.style.setProperty("grid-template-columns", "repeat(" + cols + ", minmax(0, 1fr))", "important");
  const nBig = rs.filter(x => x === big).length * big;
  shown.forEach((k, i) => {
    k.style.removeProperty("flex");
    k.style.setProperty("grid-column", "span " + cols / (i < nBig ? big : small));
    const m = inner(k); if (!m) return;
    m.style.setProperty("display", "block");
    const hc = m.shadowRoot && m.shadowRoot.querySelector("ha-card");
    if (hc) { hc.style.setProperty("width", "100%"); hc.style.setProperty("box-sizing", "border-box"); hc.style.setProperty("justify-content", "center"); }
  });
}

const queue = el => { if (el.__chipRowsQ) return; el.__chipRowsQ = requestAnimationFrame(() => { el.__chipRowsQ = 0; if (el.isConnected) lay(el); }); };
function watch(el, cc, kids) {   // a new chip, a chip shown or hidden, a chip's text: lay out again (own style changes are not watched)
  if (!el.__chipRowsMo) {
    el.__chipRowsMo = new MutationObserver(() => queue(el));
    el.__chipRowsRo = new ResizeObserver(() => { const w = cc.clientWidth; if (w !== el.__chipRowsW) { el.__chipRowsW = w; queue(el); } });
    el.__chipRowsRo.observe(cc); el.__chipRowsMo.observe(cc, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    el.__chipRowsRoots = new WeakSet();
  }
  const roots = [];
  const add = k => { if (k.shadowRoot) roots.push(k.shadowRoot); for (const c of k.children) add(c); };
  kids.forEach(add);
  for (const r of roots) if (!el.__chipRowsRoots.has(r)) { el.__chipRowsRoots.add(r); el.__chipRowsMo.observe(r, { childList: true, subtree: true, characterData: true }); }
}
const track = el => { if (el.__chipRowsRef) return; el.__chipRowsRef = new WeakRef(el); seen.add(el.__chipRowsRef); queue(el); };
const unwatch = el => { if (el.__chipRowsMo) { el.__chipRowsMo.disconnect(); el.__chipRowsRo.disconnect(); el.__chipRowsMo = el.__chipRowsRo = null; } };

export function start() {
  for (const TAG of TAGS) customElements.whenDefined(TAG).then(C => {
    if (!C.prototype.__chipRows) {   // patched once: every render of a bar (new config, new chips) lays it out again
      C.prototype.__chipRows = true;
      const orig = C.prototype.updated;
      C.prototype.updated = function () { const r = orig && orig.apply(this, arguments); if (this.__chipRowsOn && isBar(this._config)) { track(this); queue(this); } return r; };
    }
    C.prototype.__chipRowsOn = true;
    const scan = root => root.querySelectorAll("*").forEach(n => { if (n.localName === TAG && isBar(n._config)) track(n); if (n.shadowRoot) scan(n.shadowRoot); });
    scan(document);   // bars drawn before this file loaded
  });
  const vis = () => { if (!document.hidden) for (const r of seen) { const el = r.deref(); if (el) queue(el); else seen.delete(r); } };
  document.addEventListener("visibilitychange", vis);
  offs.push(() => {
    document.removeEventListener("visibilitychange", vis);
    for (const TAG of TAGS) { const C = customElements.get(TAG); if (C) C.prototype.__chipRowsOn = false; }
    for (const r of seen) { const el = r.deref(); if (el) { unwatch(el); el.__chipRowsRef = null; } }
    seen.clear();
  });
}
export function stop() { offs.forEach(f => f()); offs = []; }
