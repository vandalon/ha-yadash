/* YADASH behaviour "slider guard": stops sliders from changing by accident while you scroll the dashboard (touch only, mouse is untouched).
   A touch that lands on a horizontal slider is held back from the slider until it shows what it is:
     - moves sideways first (>= slop px, clearly more sideways than up/down) -> it is a slide: the press is handed to the slider and it follows the finger
     - moves up/down first -> it is a scroll: the slider never sees it, the page scrolls normally
     - lifts without moving -> a tap: handed to the slider as usual (tap: false = taps on a slider do nothing); held still longer than
       tap_max ms -> not a tap (that is a long-press, e.g. a hold_action), the slider never sees it
     - a press on a Bubble slider's own icon: slides like the rest of the slider (Bubble itself ignores drags that start there); a tap/hold
       stays the icon's
     - lands within after_scroll ms of the page scrolling (e.g. the touch that stops a flick) -> ignored completely
   Works for Bubble Card sliders, mushroom sliders and HA's own control sliders (tile features, more-info); vertical sliders are left alone.
   Loaded by yadash-behaviour.js when the Slider guard switch is on.
   Options via window.SLIDER_GUARD = { enabled: true, slop: 8, ratio: 1.3, after_scroll: 400, tap: true, tap_max: 450, selectors: [] }
     slop: px of travel before deciding, ratio: how much more sideways than vertical a slide must be,
     after_scroll: ms after a scroll during which slider touches are ignored, selectors: extra CSS selectors that count as a slider. */
let offs = [];
export function start(api) {
  const O = () => window.SLIDER_GUARD || {};
  const BUTTONS = ".bubble-sub-button, button, ha-icon-button, mwc-icon-button";
  const ICON = ".bubble-main-icon-container";   // Bubble's icon inside its slider: a slide from here is handed to the slider element itself
  const vertical = n => (n.classList && (n.classList.contains("fill-orientation-top") || n.classList.contains("fill-orientation-bottom")))
    || n.vertical === true || (n.hasAttribute && n.hasAttribute("vertical"));
  const isSlider = n => {
    if (!n || n.nodeType !== 1) return false;
    if (n.localName === "mushroom-slider" || n.localName === "ha-control-slider") return true;
    if (n.classList.contains("bubble-range-slider") || n.classList.contains("slider-container")) return true;
    if (n.classList.contains("bubble-container") && [...n.children].some(c => c.classList && c.classList.contains("bubble-range-slider"))) return true;   // Bubble slider button: its container holds the range (sibling of the icon/name wrapper) and listens for the drag
    const extra = O().selectors;
    return Array.isArray(extra) && extra.some(s => { try { return n.matches(s); } catch (e) { return false; } });
  };
  // the slider the press landed on (+ whether it landed on Bubble's icon), or null (a button inside the slider, e.g. a power sub-button, keeps its normal behaviour)
  const sliderOf = path => {
    let icon = false;
    for (const n of path) {
      if (!n || n.nodeType !== 1) continue;
      if (n.matches && n.matches(BUTTONS)) return null;
      if (n.matches && n.matches(ICON)) icon = true;
      if (isSlider(n)) {
        const v = path.slice(path.indexOf(n)).find(x => x && x.nodeType === 1 && (isSlider(x) || x.localName === "bubble-card") && vertical(x));
        return v ? null : { el: n, icon };
      }
      if (n.localName === "bubble-card" || n.localName === "hui-card") break;
    }
    return null;
  };

  let st = null, lastScroll = -1e9, eatClickUntil = 0;
  window.__sliderGuardReplay = false;   // true while the held-back press is handed to the slider (other scripts ignore that copy)
  offs.push(api.listen("scroll", () => { lastScroll = performance.now(); }));

  const replay = slide => {
    const d = st.down;
    const ev = new PointerEvent("pointerdown", {
      bubbles: true, cancelable: true, composed: true, pointerId: d.pointerId, pointerType: d.pointerType, isPrimary: true,
      clientX: d.clientX, clientY: d.clientY, screenX: d.screenX, screenY: d.screenY, width: d.width, height: d.height,
      pressure: d.pressure || .5, button: 0, buttons: 1,
    });
    window.__sliderGuardReplay = true;
    try { (slide && st.icon ? st.slider : st.target).dispatchEvent(ev); } catch (e) {}
    window.__sliderGuardReplay = false;
    st.mode = "pass";
  };
  const hold = e => e.stopPropagation();   // at window capture: listeners further down (the slider) never see it, other window listeners still do

  offs.push(api.listen("pointerdown", e => {
    if (document.documentElement.hasAttribute("data-yadash-edit")) return;   // dashboard edit mode: sliders must not act
    if (window.__sliderGuardReplay) return;
    if (st && e.pointerId !== st.id) { if (st.mode !== "pass") st.mode = "block"; return; }   // a second finger: a gesture, never a slide
    st = null;
    const o = O();
    if (o.enabled === false || e.pointerType !== "touch" || !e.isPrimary) return;
    const path = e.composedPath ? e.composedPath() : [];
    const sl = sliderOf(path);
    if (!sl) return;
    const recent = performance.now() - lastScroll < (o.after_scroll ?? 400);
    st = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), target: path[0] || e.target, slider: sl.el, icon: sl.icon, mode: recent ? "block" : "wait",
      down: { pointerId: e.pointerId, pointerType: e.pointerType, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, width: e.width, height: e.height, pressure: e.pressure } };
    hold(e);
  }));

  offs.push(api.listen("pointermove", e => {
    if (!st || e.pointerId !== st.id || st.mode === "pass") return;
    if (st.mode === "block") return hold(e);
    const o = O(), slop = o.slop ?? 8, ratio = o.ratio ?? 1.3;
    const ax = Math.abs(e.clientX - st.x0), ay = Math.abs(e.clientY - st.y0);
    if (ay >= slop && ay > ax) { st.mode = "block"; return hold(e); }   // scroll
    if (ax >= slop && ax >= ratio * ay) { replay(true); return; }          // slide: this move reaches the slider too
    hold(e);
  }));

  // while it may still become a slide, keep the browser from starting a scroll on a clearly sideways move
  offs.push(api.listen("touchmove", e => {
    if (!st || st.mode !== "wait" || e.touches.length !== 1 || !e.cancelable) return;
    const t = e.touches[0], ax = Math.abs(t.clientX - st.x0), ay = Math.abs(t.clientY - st.y0);
    if (ax >= 3 && ax > 2 * ay) e.preventDefault();
  }, { passive: false }));

  offs.push(api.listen("pointerup", e => {
    if (!st || e.pointerId !== st.id) return;
    const m = st.mode;
    const o = O();
    if (m === "wait" && o.tap !== false && performance.now() - st.t0 < (o.tap_max ?? 450)) replay(false);
    else if (m !== "pass") { hold(e); eatClickUntil = performance.now() + 400; }
    st = null;
  }));

  offs.push(api.listen("pointercancel", e => {
    if (!st || e.pointerId !== st.id) return;
    if (st.mode !== "pass") hold(e);
    st = null;
  }));

  offs.push(api.listen("click", e => {
    if (performance.now() < eatClickUntil) { eatClickUntil = 0; e.stopPropagation(); e.preventDefault(); }
  }));
}
export function stop() { offs.forEach(f => f()); offs = []; }
