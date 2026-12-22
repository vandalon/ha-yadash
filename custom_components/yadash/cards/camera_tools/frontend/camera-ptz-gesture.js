// PTZ controls on scrypted-camera-card for a pan/tilt camera:
//   - four subtle, transparent arrow buttons on the video: a tap = a short nudge (the camera moves for `pulse` ms)
//   - swipe on the video = moves the camera until you stop it; tap on the video = stop
// Opt in per card with a `ptz` option holding the button entities of the camera:
//   ptz: { up: button.x_ptz_up, down: button.x_ptz_down, left: button.x_ptz_left, right: button.x_ptz_right, stop: button.x_ptz_stop,
//          threshold: 30,    # px of finger travel before a swipe starts moving the camera
//          pulse: 400,       # ms a button tap moves the camera
//          invert: false,    # true = both swipe axes reversed (swipe right moves the camera left: drag-the-picture feel)
//          invert_x / invert_y: # reverse only the horizontal / vertical swipe (override `invert` per axis)
//          buttons: true }   # false = swipe/tap only, no arrow buttons; auto = arrow buttons only on devices without touch (laptop/desktop)
// Taps on the card's own buttons (Talk, Sound, ...) are ignored. Vertical page/pop-up scrolling is disabled on that card.
(() => {
  if (window.__camPtz) return; window.__camPtz = true;
  const TAG = "scrypted-camera-card";
  const press = (id) => {
    const ha = document.querySelector("home-assistant");
    if (id && ha && ha.hass) ha.hass.callService("button", "press", {}, { entity_id: id });
  };
  const ARROW = { up: "M7.4 15.4L12 10.8l4.6 4.6L18 14l-6-6-6 6z", down: "M7.4 8.6L12 13.2l4.6-4.6L18 10l-6 6-6-6z",
                  left: "M15.4 16.6L10.8 12l4.6-4.6L14 6l-6 6 6 6z", right: "M8.6 16.6L13.2 12 8.6 7.4 10 6l6 6-6 6z" };
  const POS = { up: "top:8px;left:50%;transform:translateX(-50%)", down: "bottom:8px;left:50%;transform:translateX(-50%)",
                left: "left:8px;top:50%;transform:translateY(-50%)", right: "right:8px;top:50%;transform:translateY(-50%)" };
  const attach = (card) => {
    card.__ptzCleanup?.();
    const cfg = card._config && card._config.ptz;
    if (!cfg || !card.isConnected) return;
    const listeners = new AbortController(), options = { signal: listeners.signal };
    const touchAction = card.style.touchAction, ptzOn = card.__ptzOn;
    card.__ptzOn = true;   // popup-card and media-carousel keep these swipes on the camera
    card.style.touchAction = "none";
    let st = null, stopTimer = null, moving = false, wrap, poll, observer;
    const clearStop = () => { if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; } };
    const stop = () => { clearStop(); moving = false; press(cfg.stop); };
    const move = id => { if (!id) return; clearStop(); moving = true; press(id); };
    card.__ptzCleanup = () => {
      listeners.abort(); clearInterval(poll); observer?.disconnect(); wrap?.remove();
      if (moving) stop();
      card.__ptzOn = ptzOn;
      card.style.touchAction = touchAction; card.__ptzCleanup = null;
    };
    // swipe = start moving (until stopped), tap on the video = stop
    card.addEventListener("pointerdown", (e) => {
      if (e.composedPath().some((n) => n.tagName === "BUTTON" || n.tagName === "A")) return;
      if (st) return;
      try { card.setPointerCapture(e.pointerId); } catch (_) {}
      st = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), done: false };
    }, options);
    card.addEventListener("pointermove", (e) => {
      if (!st || st.id !== e.pointerId || st.done) return;
      const dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < (cfg.threshold || 30)) return;
      st.done = true;
      const sx = (cfg.invert_x === undefined ? cfg.invert : cfg.invert_x) ? -1 : 1, sy = (cfg.invert_y === undefined ? cfg.invert : cfg.invert_y) ? -1 : 1;
      move(Math.abs(dx) > Math.abs(dy) ? (dx * sx > 0 ? cfg.right : cfg.left) : (dy * sy > 0 ? cfg.down : cfg.up));
    }, options);
    card.addEventListener("pointerup", e => {
      if (st?.id !== e.pointerId) return;
      if (!st.done && Date.now() - st.t < 400) stop();
      st = null;
    }, options);
    const cancel = e => { if (st?.id === e.pointerId) { if (st.done && moving) stop(); st = null; } };
    card.addEventListener("pointercancel", cancel, options);
    card.addEventListener("lostpointercapture", cancel, options);
    // subtle arrow buttons: tap = short nudge
    if (cfg.buttons === false) return;
    // auto: touch screens swipe, so the arrows only show where there is no touch at all (mouse/trackpad only)
    if (cfg.buttons === "auto" && (navigator.maxTouchPoints > 0 || matchMedia("(any-pointer: coarse)").matches)) return;
    const mount = () => {
      const v = card._video, host = v && v.parentElement;
      if (!host || wrap?.parentElement === host) return !!host;
      wrap?.remove();
      if (getComputedStyle(host).position === "static") host.style.position = "relative";
      wrap = document.createElement("div");
      wrap.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:3";
      ["up", "down", "left", "right"].forEach((d) => {
        if (!cfg[d]) return;
        const b = document.createElement("button");
        b.setAttribute("aria-label", "Move camera " + d);
        b.style.cssText = "position:absolute;pointer-events:auto;width:40px;height:40px;padding:0;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;"
          + "background:rgba(0,0,0,.38);color:#fff;opacity:.8;border:1px solid rgba(255,255,255,.28);box-shadow:0 1px 4px rgba(0,0,0,.35);-webkit-backdrop-filter:var(--yadash-lite-blur,blur(3px));backdrop-filter:var(--yadash-lite-blur,blur(3px));transition:opacity .15s,background .15s;-webkit-tap-highlight-color:transparent;" + POS[d];
        b.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="' + ARROW[d] + '"/></svg>';
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          move(cfg[d]);
          stopTimer = setTimeout(stop, cfg.pulse || 400);
          b.style.opacity = "1"; b.style.background = "rgba(255,255,255,.35)";
          setTimeout(() => { b.style.opacity = ".8"; b.style.background = "rgba(0,0,0,.38)"; }, 220);
        });
        wrap.appendChild(b);
      });
      host.appendChild(wrap);
      return true;
    };
    // the video element appears once the stream connects, and the card may rebuild its DOM: (re)mount while it is on screen
    let n = 0;
    poll = setInterval(() => { if (++n > 120 || mount()) clearInterval(poll); }, 500);
    observer = new MutationObserver(mount);
    if (card.shadowRoot) observer.observe(card.shadowRoot, { childList: true, subtree: true });
    mount();
  };
  customElements.whenDefined(TAG).then(() => {
    const P = customElements.get(TAG).prototype;
    const sc = P.setConfig, cc = P.connectedCallback, dc = P.disconnectedCallback;
    P.setConfig = function (...a) { const r = sc && sc.apply(this, a); attach(this); return r; };
    P.connectedCallback = function (...a) { const r = cc && cc.apply(this, a); attach(this); return r; };
    P.disconnectedCallback = function (...a) { this.__ptzCleanup?.(); return dc && dc.apply(this, a); };
    document.querySelectorAll(TAG).forEach(attach);
  });
})();
