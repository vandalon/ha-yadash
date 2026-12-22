// Full screen for scrypted-camera-card: tap or long press on the video opens the stream full screen.
// Opt in per card with the `fullscreen` option:
//   fullscreen: tap      # a tap on the video
//   fullscreen: hold     # a long press (use this on cards where a tap does something else, e.g. a PTZ camera)
//   fullscreen_hold: 500 # ms for the long press (default 500)
// Taps on the card's own buttons (Talk, Sound, ...) are ignored. On iPhone the video goes into the native player
// (webkitEnterFullscreen), elsewhere the Fullscreen API is used on the video element.
(() => {
  if (window.__camFs) return; window.__camFs = true;
  const TAG = "scrypted-camera-card";
  const go = (card) => {
    const v = card._video;
    try {
      if (v && v.webkitEnterFullscreen && !v.requestFullscreen) v.webkitEnterFullscreen();   // iPhone Safari: only <video> can go full screen
      else if (v && v.requestFullscreen) v.requestFullscreen();
      else if (card.requestFullscreen) card.requestFullscreen();
    } catch (_) {}
  };
  const attach = (card) => {
    card.__fsCleanup?.();
    const mode = card._config && card._config.fullscreen;
    if (!mode || !card.isConnected) return;
    const listeners = new AbortController(), options = { signal: listeners.signal };
    let st = null, timer = null;
    const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };
    card.__fsCleanup = () => { clear(); listeners.abort(); card.__fsCleanup = null; };
    card.addEventListener("pointerdown", (e) => {
      clear();
      if (e.composedPath().some((n) => n.tagName === "BUTTON" || n.tagName === "A")) { st = null; return; }
      st = { x: e.clientX, y: e.clientY, t: Date.now(), moved: false };
      if (mode === "hold") timer = setTimeout(() => { timer = null; if (st && !st.moved) { st.fired = true; go(card); } }, card._config.fullscreen_hold || 500);
    }, options);
    card.addEventListener("pointermove", (e) => {
      if (st && !st.moved && Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10) { st.moved = true; clear(); }
    }, options);
    card.addEventListener("pointerup", () => {
      clear();
      if (st && mode === "tap" && !st.moved && Date.now() - st.t < 350) go(card);
      st = null;
    }, options);
    card.addEventListener("pointercancel", () => { clear(); st = null; }, options);
  };
  customElements.whenDefined(TAG).then(() => {
    const P = customElements.get(TAG).prototype;
    const sc = P.setConfig, cc = P.connectedCallback, dc = P.disconnectedCallback;
    P.setConfig = function (...a) { const r = sc && sc.apply(this, a); attach(this); return r; };
    P.connectedCallback = function (...a) { const r = cc && cc.apply(this, a); attach(this); return r; };
    P.disconnectedCallback = function (...a) { this.__fsCleanup?.(); return dc && dc.apply(this, a); };
    document.querySelectorAll(TAG).forEach(attach);
  });
})();
