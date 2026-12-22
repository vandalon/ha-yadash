/* YADASH behaviour "color dots" (always on with a YADASH dashboard; loaded by yadash-behaviour.js): the color dots of the color pop-ups.
   The dots are the General color presets, the same for every light (engine/generator.py color_popup). A dot's hold and the "+" dot fire
   Home Assistant's "fire-dom-event" action with { yadash_color: { op, entity, index } }:
     - hold on a dot: the light's color now goes into that dot
     - tap on "+": the light's color now is added as a new dot (at most 12; the "+" is not there at 12)
   A short message with Undo confirms it. Administrators only (the server refuses the others). A light that is off, or white now, changes nothing.
   A dot is removed in the YADASH settings (General, color presets). */
let offs = [];
const COLOR_MODES = new Set(["hs", "xy", "rgb", "rgbw", "rgbww"]);
export function start(api) {
  const ha = () => document.querySelector("home-assistant");
  const toast = (message, action) => { const h = ha(); if (h) h.dispatchEvent(new CustomEvent("hass-notification", { bubbles: true, composed: true, detail: { message, duration: action ? 6000 : 4000, ...(action ? { action } : {}) } })); };
  const call = msg => ha().hass.callWS({ type: "yadash/edit/color_presets/set", ...msg });
  const fail = e => toast(e && e.code === "unauthorized" ? "Only administrators can change the colors." : "The color was not saved" + (e && e.message ? ": " + e.message : "."));
  offs.push(api.listen("ll-custom", e => {
    const d = e.detail && e.detail.yadash_color; if (!d) return;
    const hass = ha() && ha().hass, st = hass && hass.states[d.entity], a = (st && st.attributes) || {};
    const rgb = st && st.state === "on" && COLOR_MODES.has(a.color_mode) && Array.isArray(a.rgb_color) ? a.rgb_color.slice(0, 3).map(x => Math.round(x)) : null;
    if (!rgb) { toast(st && st.state === "on" ? "The light has no color now (it is white). Nothing was saved." : "The light is off. Turn it on in a color first. Nothing was saved."); return; }
    api.haptic("medium");
    call(d.op === "add" ? { op: "add", rgb } : { op: "save", index: d.index, rgb }).then(r => {
      toast(d.op === "add" ? "Color added" : "Color saved", { text: "Undo", action: () => call({ op: "undo", presets: r.before, expected: r.presets }).then(() => toast("Undone"), fail) });
    }, fail);
  }));
}
export function stop() { offs.forEach(f => f()); offs = []; }
