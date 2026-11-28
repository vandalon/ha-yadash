/* YADASH: collapsible groups (Home sections, room groups, the 3D-printer card) without entities or switches.
   A heading's tap_action is fire-dom-event {yadash_fold: key}; Home Assistant emits it as `ll-custom` on window. The state
   (collapsed keys) lives in this browser (localStorage) and is written as CSS variables on <html>: --yadash-fold-<key>: none
   (read by the group's cards: display: var(--yadash-fold-<key>, block)) and --yadash-rot-<key>: 180deg (chevron). No observers. */
(() => {
  if (window.__yadashFold) return; window.__yadashFold = true;
  const LS = "yadash-fold", root = document.documentElement;
  let st = {};
  try { st = JSON.parse(localStorage.getItem(LS) || "{}") || {}; } catch (e) { st = {}; }
  const apply = k => {
    if (st[k]) { root.style.setProperty("--yadash-fold-" + k, "none"); root.style.setProperty("--yadash-rot-" + k, "180deg"); }
    else { root.style.removeProperty("--yadash-fold-" + k); root.style.removeProperty("--yadash-rot-" + k); }
  };
  Object.keys(st).forEach(apply);
  window.addEventListener("ll-custom", e => {
    const k = e.detail && e.detail.yadash_fold;
    if (typeof k !== "string" || !/^[a-z0-9-]+$/.test(k)) return;
    if (st[k]) delete st[k]; else st[k] = 1;
    apply(k);
    try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e2) { /* private mode */ }
  });
})();
