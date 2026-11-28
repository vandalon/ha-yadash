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
  offs.push(api.listen("keydown", e => {
    if (e.key !== "Escape" || !e.isTrusted) return;
    const d = topDialog(); if (!d) return;
    setTimeout(() => { const n = topDialog(); if (n && n === d) close(n); }, (window.ESC_CLOSE && window.ESC_CLOSE.delay) || 60);
  }));
  // Esc must never leave the app (iPad Safari home-screen app treats an unhandled Esc as 'back / exit'): cancel its default last (bubble phase, so handlers that check defaultPrevented ran first)
  const esc = e => { if (e.key === "Escape") e.preventDefault(); };
  ["keydown", "keyup"].forEach(t => { window.addEventListener(t, esc, false); offs.push(() => window.removeEventListener(t, esc, false)); });
}
export function stop() { offs.forEach(f => f()); offs = []; }
