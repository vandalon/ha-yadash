/* YADASH behaviour "long press" (always on with a YADASH dashboard; loaded by yadash-behaviour.js).
   Feedback on long press: a medium buzz and a short pulse of the card when the hold registers, a light tick on release (through the haptics switch).
   Only fires on cards that really have a hold_action, so plain taps and scrolling stay quiet.
   Mushroom sliders swallow long presses (they only react to a drag or a quick tap), so a still press that starts on the
   slider of a card with a hold_action (e.g. a room's main light bar -> colour pop-up) runs that hold_action here: the
   slider is cancelled and the rest of that touch is kept away from it, so the brightness does not change.
   Room buttons (tap = pop-up, hold = lights): HA's own hold timer sometimes gets lost, so the hold_action runs here, once. */
let offs = [];
export function start(api) {
  const HOLD = 500, MOVE = 10;   // ms (same as HA's hold), px of finger travel that cancels it
  const buzz = d => api.haptic(d);
  const hasHold = path => path.some(n => {
    const c = n && (n._config || n.config);
    const a = c && c.hold_action && c.hold_action.action;
    return a && a !== "none";
  });
  let hz = false, nativeHeld = false, timer = null, fired = false, x0 = 0, y0 = 0, pid = null, own = null, cancelling = false;
  const holdOf = n => { const c = n && (n._config || n.config); return c && c.hold_action && c.hold_action.action && c.hold_action.action !== "none" ? c : null; };
  const sliderHold = path => {   // [card, slider element] when the press starts on a mushroom / YADASH slider of a card with a hold_action
    const i = path.findIndex(n => n && (n.localName === "mushroom-slider" || (n.classList && [...n.classList].some(c => /range|slider/.test(c)))));
    if (i > 0 && path.slice(0, i).some(n => n && (n.localName === "button" || (n.classList && n.classList.contains("bubble-sub-button"))))) return null;   // its sub-buttons (power, palette) keep their own actions
    if (i < 0) return null;
    const card = path.slice(i).find(n => n && holdOf(n));
    return card ? [card, path[0]] : null;
  };
  const roomBtn = path => path.find(n => n && (n.localName === "mushroom-template-card" || /shortcut/.test(n.localName || "")) && holdOf(n));   // room buttons: tap = pop-up, hold = lights. HA's own hold timer sometimes gets lost, then the release counts as a tap and opens the pop-up
  offs.push(api.listen("action", e => { if (e.detail && e.detail.action === "hold") nativeHeld = true; }));
  // Bubble Card slider with a mouse: when a press ends after a move, Bubble's tap handler of the card keeps its mouse-move listener. The first
  // mouse move after the drag then counts as a scroll for 300 ms, and a click on the power button in that time does nothing.
  // At the release, one far move (only Bubble's leftover listener reacts to it) lets that listener remove itself, and the scroll mark is cleared.
  let bubbleDrag = null;
  const inBubbleSlider = path => path.some(n => n && n.classList && (n.classList.contains("bubble-range-slider") || n.classList.contains("bubble-button-slider-container")))
    && !path.some(n => n && n.classList && n.classList.contains("bubble-sub-button"));
  offs.push(api.listen("pointerdown", e => { bubbleDrag = e.pointerType !== "touch" && inBubbleSlider(e.composedPath ? e.composedPath() : []) ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null; }));
  offs.push(api.listen("pointerup", () => {
    const d = bubbleDrag; bubbleDrag = null; if (!d) return;
    setTimeout(() => {
      document.dispatchEvent(new PointerEvent("pointermove", { bubbles: false, pointerType: "mouse", pointerId: d.id, isPrimary: true, clientX: d.x + 1000, clientY: d.y + 1000 }));
      window.isScrolling = false;
    }, 0);
  }));
  // Bubble Card button with hold_action "none": Bubble runs the tap at the release, however long the press was. A still press of HOLD ms is a hold,
  // and a hold must do nothing. At its release, the scroll mark makes Bubble skip the tap. Then the leftover listener goes and the mark is cleared, as above.
  let bubbleHold = null;
  const noHoldAction = path => {
    if (inBubbleSlider(path)) return false;
    const t = path.find(n => n && n.classList && n.classList.contains("bubble-action"));
    if (!t || !t.dataset) return false;
    try { const h = JSON.parse(t.dataset.holdAction || "null"); return !h || h.action === "none"; } catch (e) { return false; }
  };
  offs.push(api.listen("pointerdown", e => {
    bubbleHold = e.isPrimary && !document.documentElement.hasAttribute("data-yadash-edit") && noHoldAction(e.composedPath ? e.composedPath() : [])
      ? { t: performance.now(), x: e.clientX, y: e.clientY, id: e.pointerId } : null;
  }));
  offs.push(api.listen("pointermove", e => { if (bubbleHold && e.pointerId === bubbleHold.id && Math.hypot(e.clientX - bubbleHold.x, e.clientY - bubbleHold.y) > MOVE) bubbleHold = null; }));
  offs.push(api.listen("pointerup", e => {
    const h = bubbleHold; bubbleHold = null;
    if (!h || e.pointerId !== h.id || performance.now() - h.t < HOLD) return;
    window.isScrolling = true;   // Bubble's tap handler runs after this listener (window capture) and skips the tap
    setTimeout(() => {
      document.dispatchEvent(new PointerEvent("pointermove", { bubbles: false, pointerType: "mouse", pointerId: h.id, isPrimary: true, clientX: h.x + 1000, clientY: h.y + 1000 }));
      window.isScrolling = false;
    }, 0);
  }));
  const clear = () => { clearTimeout(timer); timer = null; };
  const pulse = el => {   // visual confirmation of a hold (as the lift in edit mode): the card dips and brightens once
    const t = el && ((el.shadowRoot && el.shadowRoot.querySelector("ha-card")) || el); if (!t || !t.animate) return;
    try { t.animate([{ transform: "scale(1)", filter: "brightness(1)" }, { transform: "scale(.96)", filter: "brightness(1.35)", offset: .45 }, { transform: "scale(1)", filter: "brightness(1)" }], { duration: 320, easing: "ease-out" }); } catch (err) { /* cue only */ }
  };
  offs.push(api.listen("pointerdown", e => {
    if (document.documentElement.hasAttribute("data-yadash-edit")) return;   // dashboard edit mode: cards must not act
    if (window.__sliderGuardReplay) return;   // slider-guard.js handing a held-back press to its slider: the real press already started the timer
    clear(); fired = false; hz = false;
    if (!e.isPrimary || !hasHold(e.composedPath ? e.composedPath() : [])) return;
    if ((e.composedPath ? e.composedPath() : []).some(n => n && n.dataset && n.dataset.noHold !== undefined)) return;   // element opts out (data-no-hold), e.g. a press-and-hold seek bar: no hold_action, no buzz
    x0 = e.clientX; y0 = e.clientY; pid = e.pointerId;
    const held = (e.composedPath ? e.composedPath() : []).find(n => holdOf(n));   // the card that owns the hold: it pulses when the hold registers
    const sh = sliderHold(e.composedPath ? e.composedPath() : []), rb = sh ? null : roomBtn(e.composedPath ? e.composedPath() : []);
    nativeHeld = false;
    const HM = (window.YADASH_BEHAVIOUR || {}).hold_ms || {};   // optional per pop-up hold time: { "#room-x": 700 } (tiles that register their more-info later)
    const pop = Object.keys(HM).length ? (e.composedPath ? e.composedPath() : []).find(n => n && n.localName === "popup-card" && HM[(n._config || n.config || {}).hash]) : null;
    const holdMs = pop ? HM[(pop._config || pop.config).hash] : HOLD;
    timer = setTimeout(() => {
      timer = null; fired = true; buzz("medium");
      pulse(held);
      if (rb) {   // room button: HA's own hold (fired on release) is unreliable and gets swallowed with the release, so run the hold_action here, once
        hz = true; const ha = document.querySelector("home-assistant"), hass = ha && ha.hass, h = holdOf(rb).hold_action, pa = h.perform_action || h.service;
        try {   // on-screen cue: a bulb pops up over the button, on (yellow) or off (grey); the target is the opposite of the current state of the lights this hold toggles
          const L = (h.data && h.data.lights) || h.target && h.target.entity_id || [], ls = (Array.isArray(L) ? L : [L]).filter(x => typeof x === "string"), anyOn = ls.some(x => hass && hass.states[x] && hass.states[x].state === "on");
          if (ls.length) { const on = !anyOn, sz = Math.round(Math.min(innerWidth, innerHeight) * .8), d = document.createElement("div");   // centred on the screen, 80% of the short side
            d.innerHTML = '<ha-icon icon="' + (on ? "mdi:lightbulb-on" : "mdi:lightbulb-off-outline") + '"></ha-icon>';
            d.style.cssText = "position:fixed;z-index:99998;pointer-events:none;border-radius:50%;display:flex;align-items:center;justify-content:center;left:50%;top:50%;margin:" + (-sz / 2) + "px 0 0 " + (-sz / 2) + "px;width:" + sz + "px;height:" + sz + "px;--mdc-icon-size:" + Math.round(sz * .55) + "px;background:" + (on ? "#fbbf24;color:#222" : "rgba(60,60,64,.92);color:#ddd") + ";box-shadow:0 8px 40px rgba(0,0,0,.5)";
            document.body.appendChild(d);
            d.animate([{ transform: "scale(.3)", opacity: 0 }, { transform: "scale(1.08)", opacity: .95, offset: .3 }, { transform: "scale(1)", opacity: .95, offset: .65 }, { transform: "scale(1)", opacity: 0 }], { duration: 800, easing: "ease-out" }).onfinish = () => d.remove(); }
        } catch (err) { /* cue only */ }
        if (h.action === "navigate") { const np = h.navigation_path || ""; if (np.startsWith("#")) location.hash = np; else { history.pushState(null, "", np); window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } })); } }
        else if (hass && pa && /^(perform-action|call-service)$/.test(h.action)) { const [d, sv] = pa.split("."); hass.callService(d, sv, h.data || h.service_data || {}, h.target); }
        else if (h.action === "more-info") { const id = h.entity || holdOf(rb).entity; if (id) rb.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId: id } })); }   // open the dialog directly (the synthetic "action" event below did nothing for these tiles)
        else { const inner = rb.shadowRoot && rb.shadowRoot.querySelector("ha-card"); if (inner) inner.dispatchEvent(new CustomEvent("action", { bubbles: true, composed: true, detail: { action: "hold" } })); }
        return;
      }
      if (!sh) return;
      own = pid; const [card, slider] = sh;
      cancelling = true;
      try { slider.dispatchEvent(new PointerEvent("pointercancel", { pointerId: pid, pointerType: e.pointerType, isPrimary: true, bubbles: true, composed: true })); } catch (err) {}
      cancelling = false;
      // mushroom cards listen for "action" on their inner ha-card; others (the YADASH light slider) use "hass-action"
      const inner = card.shadowRoot && card.shadowRoot.querySelector("ha-card");
      if (card.localName.startsWith("mushroom") && inner) inner.dispatchEvent(new CustomEvent("action", { bubbles: true, composed: true, detail: { action: "hold" } }));
      else card.dispatchEvent(new CustomEvent("hass-action", { bubbles: true, composed: true, detail: { config: holdOf(card), action: "hold" } }));
    }, holdMs);
  }));
  offs.push(api.listen("pointermove", e => {
    if (timer && e.pointerId === pid && Math.hypot(e.clientX - x0, e.clientY - y0) > MOVE) clear();
  }));
  let eatUntil = 0;   // after a slider hold: iOS sends its click late, onto the pop-up the hold just opened (a light card there = toggle), so eat clicks a little longer
  const up = e => { if (cancelling) return; clear(); if (hz) setTimeout(() => { hz = false; }, 500); if (fired) { fired = false; buzz("light"); } if (own !== null && (!e || e.pointerId === own)) { eatUntil = performance.now() + 700; setTimeout(() => { own = null; }, 0); } };
  ["pointerup", "pointercancel"].forEach(t => offs.push(api.listen(t, up)));
  // after a slider hold fired: the rest of that touch must not reach the slider (no drag, no tap -> no brightness change)
  ["pointermove", "pointerup", "touchend", "click"].forEach(t => offs.push(api.listen(t, e => {   // (touchmove needs no cancel: the pointer events above already keep the slider out)
    if ((own !== null || hz || (t === "click" && performance.now() < eatUntil)) && !cancelling) { api.stopAll(e); if (e.cancelable) e.preventDefault(); }
  }, { passive: false })));
  offs.push(api.listen("scroll", clear));
}
export function stop() { offs.forEach(f => f()); offs = []; }
