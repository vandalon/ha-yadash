/* YADASH: collapsible groups (Home sections, room groups, the 3D-printer card) without entities or switches.
   A heading's tap_action is fire-dom-event {yadash_fold: key}; Home Assistant emits it as `ll-custom` on window. The state
   (collapsed keys) lives in this browser (localStorage) and is written as CSS variables on <html>: --yadash-fold-<key>: none
   (read by the group's cards: display: var(--yadash-fold-<key>, block)), --yadash-rot-<key>: 180deg (chevron) and --yadash-on-<key>: inline-flex
   (the count on a collapsed heading). No observers.
   A collapsed card must also give up its grid cell, or the cards below do not move up: the CSS hides the card but not the section cell around it.
   Home Assistant removes a cell when its hui-card is hidden, so hui-card's own visibility check is wrapped: a card of a collapsed group (key in
   config.yadash_fold, or the fold variable in its `styles`) counts as hidden. A tap re-runs that check on the cards of that key. */
(() => {
  if (window.__yadashFold) return; window.__yadashFold = true;
  const LS = "yadash-fold", root = document.documentElement;
  let st = {};
  try { st = JSON.parse(localStorage.getItem(LS) || "{}") || {}; } catch (e) { st = {}; }
  const dflt = k => /-totals$/.test(k);   // a "... totals" group (domain tabs: counters) starts folded; st[k] = 0 = you opened it
  const folded = k => (k in st ? !!st[k] : dflt(k));
  const seen = new Set();
  const apply = k => {
    if (folded(k)) { root.style.setProperty("--yadash-fold-" + k, "none"); root.style.setProperty("--yadash-rot-" + k, "180deg"); root.style.setProperty("--yadash-on-" + k, "inline-flex"); }
    else { root.style.removeProperty("--yadash-fold-" + k); root.style.removeProperty("--yadash-rot-" + k); root.style.removeProperty("--yadash-on-" + k); }
  };
  const cards = new Set();   // hui-cards of a group (fold key), seen since load; the disconnected ones are dropped at each tap
  const keyOf = (c) => {
    if (!c || typeof c !== "object") return null;
    if (typeof c.yadash_fold === "string") return c.yadash_fold;
    const m = typeof c.styles === "string" && c.styles.match(/display: var\(--yadash-fold-([a-z0-9-]+), block\)/);
    return m ? m[1] : null;
  };
  customElements.whenDefined("hui-card").then(() => {
    const P = customElements.get("hui-card").prototype, orig = P._updateVisibility;
    if (typeof orig !== "function" || typeof P._setElementVisibility !== "function" || orig.__yadash) return;   // another Home Assistant: the CSS still hides the card (the cell stays)
    const wrapped = function (t) {
      const k = keyOf(this.config);
      if (k) { cards.add(this); if (!seen.has(k)) { seen.add(k); if (dflt(k)) apply(k); } if (folded(k) && !this.__yadashSearch && this._element && this.hass) return void this._setElementVisibility(false); }
      return orig.call(this, t);
    };
    wrapped.__yadash = true; P._updateVisibility = wrapped;
  });
  const refresh = (k) => { for (const c of [...cards]) { if (!c.isConnected) { cards.delete(c); continue; } if (keyOf(c.config) === k) c._updateVisibility(); } };
  Object.keys(st).forEach(apply);
  window.addEventListener("ll-custom", e => {
    const k = e.detail && e.detail.yadash_fold;
    if (typeof k !== "string" || !/^[a-z0-9-]+$/.test(k)) return;
    if (folded(k)) { if (dflt(k)) st[k] = 0; else delete st[k]; } else { if (dflt(k)) delete st[k]; else st[k] = 1; }
    apply(k); refresh(k);
    try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e2) { /* private mode */ }
  });
})();
/* The end of a group you made on Home (engine/generator.py adds it after the group's last card): an empty full-width card, so the
   next card starts on a new row and never sits beside the group's cards, under its heading. */
if (!customElements.get("yadash-group-end")) customElements.define("yadash-group-end", class extends HTMLElement {
  setConfig() { this.style.display = "block"; this.style.height = "0"; }
  getCardSize() { return 0; }
  getGridOptions() { return { columns: 12, rows: "auto" }; }
});
