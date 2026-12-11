/* YADASH behaviour "lite" (core: loaded by yadash-behaviour.js on every YADASH dashboard). Lite mode for older tablets, per device:
   Settings > Style > "Lite mode on this device" stores yadash_lite=1 in this browser (localStorage). With it on, <html> gets the class
   yadash-lite: no blur behind glass cards, pop-ups and menus (their fill 85% opaque in its place: a cool slate in dark mode, near-white in light mode, set from the theme's background so a neutral gray over a warm background does not read brown), no drop shadows, no CSS animations or transitions
   in the page itself, and a tap gives a short brightness flash instead of the spreading light (cards/glass_theme/frontend/glass.js).
   Blurs YADASH writes itself use var(--yadash-lite-blur, blur(...)), so one variable turns them all off, also inside shadow roots. */
const KEY = "yadash_lite";
let style = null;
export const liteOn = () => { try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; } };
const CSS = `html.yadash-lite{--yadash-lite-blur:none !important;--glass-button-blur:none !important;--glass-chip-blur:none !important;--glass-feat-blur:none !important;
  --glass-group-blur:none !important;--glass-track-blur:none !important;--glass-hover-filter:none !important;--popup-card-panel-filter:none !important;--popup-card-blur:0px !important;
  --ha-card-box-shadow:none !important;--ha-card-backdrop-filter:none !important;--popup-card-background-color:var(--card-background-color,#1c1f26) !important}
html.yadash-lite{--yadash-lite-fill:var(--yadash-lite-base,rgba(42,47,58,.85));--ha-card-background:var(--yadash-lite-fill) !important;--popup-card-background:var(--yadash-lite-solid,rgb(42,47,58)) !important;--yadash-lite-popup:var(--yadash-lite-solid,rgb(42,47,58));
  --glass-player-idle-bg:var(--yadash-lite-fill) !important;--sonos-ph-base:var(--yadash-lite-fill) !important;--yadash-slider-background:var(--yadash-lite-fill) !important}
html.yadash-lite *,html.yadash-lite *::before,html.yadash-lite *::after{animation-duration:0s !important;transition-duration:0s !important}`;
const base = () => { const h = document.documentElement, m = /(\d+)\D+(\d+)\D+(\d+)/.exec(getComputedStyle(h).getPropertyValue("--primary-background-color")) || /#(..)(..)(..)/.exec(getComputedStyle(h).getPropertyValue("--primary-background-color"));
  const v = m ? (m[0][0] === "#" ? [1, 2, 3].map((i) => parseInt(m[i], 16)) : [1, 2, 3].map((i) => +m[i])) : [0, 0, 0], dark = v[0] * .3 + v[1] * .59 + v[2] * .11 < 128;
  const f = dark ? "rgba(42,47,58,.85)" : "rgba(250,251,253,.85)"; if (h.style.getPropertyValue("--yadash-lite-base") !== f) { h.style.setProperty("--yadash-lite-base", f); h.style.setProperty("--yadash-lite-solid", dark ? "rgb(42,47,58)" : "rgb(250,251,253)"); } };   // solid: the pop-up panel, fully opaque (owner 2026-12-11)
let mo = null;
const apply = () => { const on = liteOn(); document.documentElement.classList.toggle("yadash-lite", on);
  if (on) { base(); if (!mo) { mo = new MutationObserver(base); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] }); } } else if (mo) { mo.disconnect(); mo = null; }
  if (on && !style) { style = document.createElement("style"); style.id = "yadash-lite-style"; style.textContent = CSS; document.head.append(style); }
  if (!on && style) { style.remove(); style = null; } };
// On every device (not only in Lite mode, owner 2026-12-11): the cards of each closed pop-up are built ahead, one pop-up per idle moment, so the first open is as fast as a second one (owner 2026-12-11: a first open took 0.2-0.7 s on an old tablet).
// Not a pop-up with a camera (no stream may start unseen), not in edit mode, not while a pop-up is open or the tab is hidden.
let preT = 0, preOn = false;
const deep = (root, sel, out = []) => { for (const e of root.querySelectorAll("*")) { if (e.matches(sel)) out.push(e); if (e.shadowRoot) deep(e.shadowRoot, sel, out); } return out; };
const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 400));
const prebuild = () => { clearTimeout(preT); if (!preOn) return;
  preT = setTimeout(() => idle(() => { try {
    if (!preOn) return;
    if (document.hidden || document.documentElement.hasAttribute("data-yadash-edit") || (location.hash || "").length > 1) return prebuild();
    const next = deep(document, "popup-card").find((p) => p._c && !p._builtP && !p._editor && typeof p._build === "function" && !(typeof p._cam === "function" && p._cam()));
    if (!next) return; next._build(); prebuild();
  } catch (e) { /* building ahead is a bonus only */ } }), 1200); };
const preStart = () => { clearTimeout(preT); preT = setTimeout(prebuild, 5000); };   // again after a navigation: a new view has new pop-ups
export function start() { apply(); window.addEventListener("yadash-lite-changed", apply); window.addEventListener("storage", apply);
  preOn = true; preStart(); window.addEventListener("location-changed", preStart); }
export function stop() { window.removeEventListener("yadash-lite-changed", apply); window.removeEventListener("storage", apply);
  preOn = false; clearTimeout(preT); window.removeEventListener("location-changed", preStart); }
