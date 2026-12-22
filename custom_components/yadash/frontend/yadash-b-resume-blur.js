/* YADASH behaviour "resume blur" (loaded by yadash-behaviour.js when the Resume cover switch is on): on first load / full refresh until the entities are in, and while the app comes back from the background (or the connection to HA is down), a blurred layer with a spinner
   covers the page, so stale data can't be tapped. Gone as soon as the connection is live again (ping answered / "ready").
    Options via window.RESUME_BLUR = { minHidden: 15 } (seconds hidden before it shows).
   The connection is bound at start, when the app comes back and when the page is shown again (no timer). */
let offs = [], el = null, hideT = null, failT = null, wd = null, iv = null;
export function start(api) {
  const MIN = ((window.RESUME_BLUR || {}).minHidden || 15) * 1000;
  el = null;
  let hiddenAt = 0, bound = null, initial = true, active = true, resumeT, probe = 0;
  offs.push(() => { active = false; clearTimeout(resumeT); });
  const conn = () => { const ha = document.querySelector("home-assistant"); return ha && ha.hass && ha.hass.connection; };
  const show = () => {
    if (!active) return;
    clearTimeout(hideT); clearTimeout(failT);
    if (!el) {
      el = document.createElement("div");
      el.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.35);backdrop-filter:var(--yadash-lite-blur,blur(14px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(14px));opacity:0;transition:opacity .2s;touch-action:none";
      el.innerHTML = '<style>@keyframes rb{to{transform:rotate(360deg)}}</style><div style="width:34px;height:34px;border-radius:50%;border:3px solid rgba(255,255,255,.25);border-top-color:#fff;animation:rb .8s linear infinite"></div>';
      ["touchstart", "touchmove", "click", "pointerdown"].forEach(t => el.addEventListener(t, e => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); }, { passive: false }));
      document.body.appendChild(el);
    }
    requestAnimationFrame(() => { if (el) el.style.opacity = "1"; });
    failT = setTimeout(hide, 10000);   // never stay stuck
    // watchdog: while the cover shows after the first load, ask the server every second; an answered ping means we're live, whatever the events did (a missed "ready" kept the cover up)
    if (!initial && !wd) wd = setInterval(() => { const c = conn(), cover = el; if (!cover || !c) return; Promise.race([c.sendMessagePromise({ type: "ping" }), new Promise((_, r) => setTimeout(r, 1200))]).then(() => { if (active && el === cover) hide(100); }).catch(() => {}); }, 1000);
  };
  const hide = (delay = 0) => { clearTimeout(hideT); hideT = setTimeout(() => { clearTimeout(failT); clearInterval(wd); wd = null; initial = false; if (!el) return; const e = el; el = null; e.style.opacity = "0"; setTimeout(() => e.remove(), 250); }, delay); };
  const bind = () => { const c = conn(); if (!c || bound === c) return; bound = c; const r = () => hide(150); c.addEventListener("disconnected", show); c.addEventListener("ready", r); offs.push(() => { try { c.removeEventListener("disconnected", show); c.removeEventListener("ready", r); } catch (e) { /* old socket */ } }); };   // "ready" = reconnected, entities follow right after
  bind();   // (re)bound on every return to the app below and on each check
  // first load / full refresh: covered until the entities have arrived and the dashboard had a moment to render (max 10 s, see show())
  const t0 = Date.now();
  if (performance.now() < 15000) { show(); iv = setInterval(() => { const ha = document.querySelector("home-assistant"), n = ha && ha.hass && ha.hass.states ? Object.keys(ha.hass.states).length : 0; if (n > 20 && Date.now() - t0 > 1200) { clearInterval(iv); hide(900); } else if (Date.now() - t0 > 10000) clearInterval(iv); }, 300); }   // only right after a page load (not when a YADASH page is opened later)
  const vis = () => {
    bind();
    if (document.hidden) { hiddenAt = Date.now(); clearTimeout(resumeT); probe++; return; }
    if (!hiddenAt || Date.now() - hiddenAt < MIN) return; hiddenAt = 0;
    const c = conn(); if (!c) { show(); return hide(1500); }
    const id = ++probe, current = () => active && id === probe && c === conn();
    clearTimeout(resumeT);
    resumeT = setTimeout(() => { if (current()) show(); }, 500);   // only a slow or dead socket gets the cover
    const ok = () => { if (current()) { clearTimeout(resumeT); if (el) hide(150); } };
    Promise.race([c.sendMessagePromise({ type: "ping" }), new Promise((_, r) => setTimeout(r, 1500))]).then(ok).catch(() => { if (current() && c.reconnect) c.reconnect(true); });
  };
  document.addEventListener("visibilitychange", vis); offs.push(() => document.removeEventListener("visibilitychange", vis));
}
export function stop() { offs.forEach(f => f()); offs = []; if (el) { el.remove(); el = null; } clearTimeout(hideT); clearTimeout(failT); clearInterval(wd); clearInterval(iv); wd = null; }
