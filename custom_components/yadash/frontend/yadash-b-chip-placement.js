/* YADASH behaviour "chip placement" (loaded by yadash-behaviour.js when the Chip placement fix switch is on): Safety net for mushroom-chips-card chips that are positioned with card_mod or card_styles `styles`
   (:host{position:fixed|absolute;...}): when card_mod styles late (slow load, resume, re-render) such chips briefly or permanently sit in the grid flow (e.g. below the top bar / below a media player).
   Remembers every chips card whose card_mod style has a :host block with position fixed/absolute and, while it is not positioned, applies that :host block as inline style.
   Such chips are also kept invisible until they are positioned AND the card they sit on is drawn (positioned ancestor has a height; fixed ones: positioned), with a 5 s fallback so they never stay hidden.
   Checks right after setConfig, on a short timer, and on resume / pageshow. Reaches into mushroom (setConfig, card_mod config keys): re-check after big updates. */
let offs = [], on = false, sw = 0;
const seen = new Set();   // module level: the mushroom patch (made once) keeps adding to it
export function start(api) {
  const TAGS = ["yadash-chips-card", "mushroom-chips-card"];   // our own chips card (frontend/yadash-chips.js) and Mushroom's
  const hostBlock = el => {
    const cfg = el._config || el.config || {}, cm = cfg.card_mod, sy = cfg.styles;   // card_mod or card_styles' `styles` (string, or "." / "" for this level)
    const st = sy ? (typeof sy === "string" ? sy : sy["."] || sy[""]) : cm && (typeof cm.style === "string" ? cm.style : cm.style && (cm.style["."] || cm.style[""]));
    const m = typeof st === "string" && /(?:^|[}\s]):host\s*\{([^}]*)\}/.exec(st);
    return m && /position\s*:\s*(fixed|absolute)/.test(m[1]) ? m[1] : null;
  };
  const anchor = el => { for (let n = el.parentNode || el.getRootNode().host; n; n = n.parentNode || (n.host || null)) { if (n.nodeType === 1 && getComputedStyle(n).position !== "static") return n; } return null; };
  const show = el => { if (el.__chipHidden) { el.__chipHidden = false; el.style.removeProperty("visibility"); } };
  const fix = el => {
    if (!el.isConnected) return;
    const css = el.__chipCss; if (!css) return;
    const want = /position\s*:\s*(fixed|absolute)/.exec(css)[1];
    if (getComputedStyle(el).position !== want) {
      for (const d of css.split(";")) {
        const i = d.indexOf(":"); if (i < 0) continue;
        const k = d.slice(0, i).trim(), v = d.slice(i + 1).replace(/!important/, "").trim();
        if (k && v) el.style.setProperty(k, v, "important");
      }
    }
    if (getComputedStyle(el).position !== want) return;
    const a = want === "absolute" ? anchor(el) : el;
    if (a && (want === "fixed" || a.getBoundingClientRect().height > 40) || Date.now() - el.__chipT > 5000) show(el);
  };
  const sweep = () => { for (const r of seen) { const el = r.deref(); if (!el) seen.delete(r); else fix(el); } };
  const patch = TAG => {
    const C = customElements.get(TAG); if (!C || C.prototype.__chipPlacement) return;
    C.prototype.__chipPlacement = true;
    const orig = C.prototype.setConfig;
    C.prototype.setConfig = function (cfg) {
      const r = orig.apply(this, arguments);
      const css = on ? hostBlock({ _config: cfg }) : null;   // switched off: mushroom as it is (the patch stays, it is a no-op)
      if (css) {
        this.__chipCss = css; this.__chipT = Date.now(); this.__chipHidden = true;
        this.style.setProperty("visibility", "hidden", "important");
        if (!this.__chipRef) { this.__chipRef = new WeakRef(this); seen.add(this.__chipRef); }
        [0, 150, 400, 1200, 3000, 5200].forEach(t => setTimeout(() => fix(this), t));
        if (!sw) sw = setInterval(() => { if (!document.hidden) sweep(); if (![...seen].some(r => { const el = r.deref(); return el && el.__chipHidden; })) { clearInterval(sw); sw = 0; } }, 2000);   // only while a chip still waits to be positioned
      }
      return r;
    };
  };
  on = true; for (const TAG of TAGS) customElements.whenDefined(TAG).then(() => patch(TAG));
  const vis = () => { if (!document.hidden) { sweep(); setTimeout(sweep, 500); } }, ps = () => { sweep(); setTimeout(sweep, 500); };
  document.addEventListener("visibilitychange", vis); window.addEventListener("pageshow", ps);
  offs.push(() => { on = false; clearInterval(sw); sw = 0; document.removeEventListener("visibilitychange", vis); window.removeEventListener("pageshow", ps); for (const r of seen) { const el = r.deref(); if (el) show(el); } seen.clear(); });
}
export function stop() { offs.forEach(f => f()); offs = []; }
