/* YADASH behaviour "esc close" (loaded by yadash-behaviour.js when the Escape closes dialogs switch is on): global module. Esc closes the topmost Home Assistant dialog (entity search / quick bar, more-info, voice, ...) even when focus is not inside it.
   Runs after HA's own handling: if the dialog is still open ~60 ms after the key, it is closed here. Pop-ups (Bubble Card) are handled elsewhere.
   Also cancels the default action of Esc (keeps iPad Safari home-screen apps open). Config (optional): window.ESC_CLOSE = { delay: 60 } */
let offs = [];
export function start(api) {
  const root = () => { const h = document.querySelector("home-assistant"); return h && h.shadowRoot; };
  const isDlg = n => n.localName && /(^|-)dialog(s)?$|^ha-quick-bar$|^ha-voice-command-dialog$/.test(n.localName);
  const openIn = n => { const s = n.shadowRoot, q = "ha-dialog[open],ha-md-dialog[open],ha-wa-dialog[open],mwc-dialog[open],ha-adaptive-dialog[open]"; return n.hasAttribute("open") || !!(s && s.querySelector(q)) || (n.open === true); };
  const topDialog = () => { const r = root(); if (!r) return null; const all = [...r.children].filter(isDlg).filter(openIn); return all[all.length - 1] || null; };   // later in the DOM = opened later = on top
  const close = d => {
    for (const f of ["closeDialog", "close", "closeDialogs"]) if (typeof d[f] === "function") { try { d[f](); return; } catch (e) { /* next */ } }
    const i = d.shadowRoot && d.shadowRoot.querySelector("ha-dialog[open],ha-md-dialog[open],ha-wa-dialog[open],mwc-dialog[open],ha-adaptive-dialog[open]");
    if (i) { try { i.open = false; } catch (e) { /* ignore */ } i.removeAttribute("open"); i.dispatchEvent(new CustomEvent("closed", { bubbles: true, composed: true })); }
    d.dispatchEvent(new CustomEvent("dialog-closed", { bubbles: true, composed: true, detail: { dialog: d.localName } }));
  };
  let closeTimer;
  offs.push(() => clearTimeout(closeTimer));
  offs.push(api.listen("keydown", e => {
    if (e.key !== "Escape" || !e.isTrusted || e.repeat) return;
    const d = topDialog(); if (!d) return;
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => { const n = topDialog(); if (n && n === d) close(n); }, (window.ESC_CLOSE && window.ESC_CLOSE.delay) || 60);
  }));
  // The first Esc closes the open YADASH pop-up, also when the focus is in a text field of that pop-up (popup-card alone only leaves the field then).
  // A HA dialog or another modal over the pop-up closes first (one at a time, top first).
  const deep = (r, sel, out = []) => { for (const n of r.querySelectorAll("*")) { if (n.matches(sel)) out.push(n); if (n.shadowRoot) deep(n.shadowRoot, sel, out); } return out; };
  const openPop = () => deep(document, "popup-card").find(p => p._open) || null;
  const shownModal = r => [...r.querySelectorAll('[aria-modal="true"]')].some(m => !m.hidden && m.getClientRects().length);
  offs.push(api.listen("keydown", e => {
    if (e.key !== "Escape" || !e.isTrusted || e.defaultPrevented) return;
    const t = e.composedPath()[0]; if (!t || !(t.localName === "input" || t.localName === "textarea" || t.isContentEditable)) return;   // outside a text field: popup-card closes the pop-up itself
    const p = openPop(); if (!p || !e.composedPath().includes(p)) return;   // a field of another place (an edit dialog, a HA dialog): that one handles Esc
    const ha = root(); if (topDialog() || shownModal(document) || (ha && shownModal(ha))) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (t.blur) t.blur(); p.close();
  }));
  // Esc must never leave the app: Safari leaves full screen (an iPad home-screen app: 'back / exit') on an Esc that nobody cancelled.
  // Cancel it early (document, capture: after the window capture handlers above and in popup-card, which check defaultPrevented), again last (window, bubble) and on its keyup within 3 s.
  let escAt = 0;
  const early = e => { if (e.key === "Escape") { escAt = Date.now(); e.preventDefault(); } };
  const late = e => { if (e.key === "Escape") e.preventDefault(); };
  const up = e => { if (e.key === "Escape" && Date.now() - escAt < 3000) e.preventDefault(); };
  const on = (tg, ty, f, c) => { tg.addEventListener(ty, f, c); offs.push(() => tg.removeEventListener(ty, f, c)); };
  on(document, "keydown", early, true); on(window, "keydown", late, false); on(window, "keyup", up, false); on(document, "keyup", up, true);
}
export function stop() { offs.forEach(f => f()); offs = []; }
