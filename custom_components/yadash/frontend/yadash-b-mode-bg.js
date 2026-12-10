/* YADASH behaviour "mode background" (always on with a YADASH dashboard; loaded by yadash-behaviour.js): a background per mode.
   With a dark-mode background that differs from the light one, the views use var(--yadash-view-bg) and the dashboard config carries
   yadash_background = { light, dark } (engine/backgrounds.py view_background). This sets the variable from Home Assistant's current mode.
   HA writes its theme on the page root when the mode changes, so a watch on the root's style is enough: no polling. */
let mo = null, offs = [];
const VAR = "--yadash-view-bg";
export function start(api) {
  const root = document.documentElement;
  const set = () => {
    const c = api.config().yadash_background, h = api.hass();
    const v = c ? (h && h.themes && h.themes.darkMode ? c.dark : c.light) : "";
    if (root.style.getPropertyValue(VAR) === v) return;   // also stops the loop: this write is a style change too
    if (v) root.style.setProperty(VAR, v); else root.style.removeProperty(VAR);
  };
  mo = new MutationObserver(set); mo.observe(root, { attributes: true, attributeFilter: ["style", "class"] });
  window.addEventListener("yadash-behaviour", set); offs.push(() => window.removeEventListener("yadash-behaviour", set));
  window.addEventListener("location-changed", set); offs.push(() => window.removeEventListener("location-changed", set));
  set();
  let n = 0; const t = setInterval(() => { set(); if (++n >= 40) clearInterval(t); }, 250); offs.push(() => clearInterval(t));   // a page load: the mode or the dashboard config can come after start (a reload of a domain tab showed the light background in dark mode)
}
export function stop() {
  if (mo) mo.disconnect(); mo = null; offs.forEach(f => f()); offs = [];
  document.documentElement.style.removeProperty(VAR);
}
