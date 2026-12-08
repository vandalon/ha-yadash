/* YADASH behaviour "narrow cards" (always on with a YADASH dashboard; loaded by yadash-behaviour.js).
   A Bubble climate card, light / fan slider or vacuum card that really is narrow on the screen shows no controls: no plus and minus,
   no buttons, no slider. Narrow = at most about half of its row (the nearest grid above it: a section, a grid card, a pop-up grid), or under 240 px.
   The width is measured on the page (a ResizeObserver), so it follows the screen size, rotation and a resize in edit mode.
   The card gets the attribute yadash-narrow; its own styles (engine/bubble.py NARROW_CSS) hide the controls.
   A narrow slider works as an on / off button: a tap toggles the light or fan, the icon and a hold keep their own actions. */
let offs = [], ro = null;
const NARROW_PX = 240, SHARE = 0.6;
const ours = c => !!c && (!!c.yadash_one_line || c.card_type === "climate" || (c.card_type === "button" && (c.button_type === "slider" || String(c.entity || "").startsWith("vacuum."))));
const rowOf = el => { for (let p = el, i = 0; i < 14; i++) { p = p.parentElement || (p.parentNode && p.parentNode.host); if (!p) break;
  const d = getComputedStyle(p).display; if (d === "grid" || d === "inline-grid") return p; } return null; };
const whole = el => {   // a one-line tile (engine/generator.py cost tiles, yadash_one_line): narrow -> its amount as a whole number ("16.8 kWh" -> "17 kWh"), wide -> as sent
  const s = (el.shadowRoot || el).querySelector(".bubble-state"); if (!s) return;
  if (s.textContent !== s.__ydShown) s.__ydRaw = s.textContent;   // Bubble wrote a new text
  const t = el.hasAttribute("yadash-narrow") ? s.__ydRaw.replace(/\d+[.,]\d+/g, m => String(Math.round(parseFloat(m.replace(",", "."))))) : s.__ydRaw;
  s.__ydShown = t; if (s.textContent !== t) s.textContent = t;
  if (!s.__ydMo) { s.__ydMo = new MutationObserver(() => whole(el)); s.__ydMo.observe(s, { childList: true, characterData: true, subtree: true }); }
};
const measure = el => {
  const w = el.offsetWidth; if (!w) return;   // hidden (a closed pop-up): measured when it shows
  const row = rowOf(el), rw = row ? row.clientWidth : 0;
  el.toggleAttribute("yadash-narrow", w < NARROW_PX || (rw > 0 && w < rw * SHARE));
  if (el.config && el.config.yadash_one_line) whole(el);
};
export function start(api) {
  const seen = new WeakSet(), inRow = new Map();   // row element -> the cards measured against it
  ro = new ResizeObserver(es => es.forEach(e => { if (e.target.localName === "bubble-card") measure(e.target); (inRow.get(e.target) || []).forEach(measure); }));
  const watch = el => { if (seen.has(el) || !ours(el.config)) return; seen.add(el); ro.observe(el); const row = rowOf(el);
    if (row) { if (!inRow.has(row)) { inRow.set(row, []); ro.observe(row); } inRow.get(row).push(el); } };
  const scan = root => { for (const el of root.querySelectorAll("*")) { if (el.localName === "bubble-card") watch(el); if (el.shadowRoot) scan(el.shadowRoot); } };
  const P = customElements.get("bubble-card");
  const hook = C => { const p = C && C.prototype; if (!p || p.__ydNarrow) return; p.__ydNarrow = true; const sc = p.setConfig;
    p.setConfig = function (c) { const r = sc.apply(this, arguments); if (ours(c)) requestAnimationFrame(() => { if (this.isConnected) watch(this); measure(this); }); return r; }; };
  if (P) hook(P); else customElements.whenDefined("bubble-card").then(() => hook(customElements.get("bubble-card")));
  const again = () => { try { scan(document); } catch (e) { /* page not ready */ } };
  again(); const t = setInterval(again, 2000); setTimeout(() => clearInterval(t), 20000);   // cards built before this module started
  offs.push(() => clearInterval(t));
  // a narrow slider: no slide; a short tap toggles it
  const narrowSlider = path => {
    const card = path.find(n => n && n.localName === "bubble-card");
    if (!card || !card.hasAttribute("yadash-narrow") || !card.config || card.config.button_type !== "slider") return null;
    if (path.some(n => n && n.classList && (n.classList.contains("bubble-main-icon-container") || n.classList.contains("bubble-sub-button")))) return null;   // the icon keeps its action
    return card;
  };
  let down = null;
  offs.push(api.listen("pointerdown", e => {
    const card = narrowSlider(e.composedPath ? e.composedPath() : []); down = null;
    if (!card || !e.isPrimary) return;
    down = { card, x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    e.stopPropagation();   // Bubble's slider never sees the press (other behaviours, e.g. the hold, still do)
  }));
  offs.push(api.listen("pointermove", e => { if (down && e.pointerId === down.id) { if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) down.moved = true; e.stopPropagation(); } }));
  offs.push(api.listen("pointerup", e => {
    const d = down; if (!d || e.pointerId !== d.id) return; down = null; e.stopPropagation();
    if (d.moved || performance.now() - d.t >= 500) return;   // a scroll or a hold: no toggle
    const ent = d.card.config.entity, h = api.hass(); if (!h || !ent) return;
    api.haptic("light"); h.callService(ent.split(".")[0], "toggle", { entity_id: ent });
  }));
  offs.push(api.listen("click", e => { if (narrowSlider(e.composedPath ? e.composedPath() : [])) e.stopPropagation(); }));
}
export function stop() { offs.forEach(f => f()); offs = []; if (ro) ro.disconnect(); ro = null; }
