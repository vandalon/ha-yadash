/* YADASH behaviour "sem links" (core: loaded by yadash-behaviour.js on every YADASH dashboard). The SEM cards link to the other SEM screens
   as views next to the open one (/<dashboard>/plan, /insights, /devices): that is the layout of SEM's own dashboard. YADASH shows all SEM cards
   on one tab (/<dashboard>/sem), so such a link goes to that tab, scrolled to the card of that screen. */
let off = null;
const panel = () => { try { return document.querySelector("home-assistant").shadowRoot.querySelector("home-assistant-main").shadowRoot.querySelector("ha-panel-lovelace"); } catch (e) { return null; } };
const deep = (r, sel) => { for (const n of r.querySelectorAll("*")) { if (n.matches(sel)) return n; if (n.shadowRoot) { const f = deep(n.shadowRoot, sel); if (f) return f; } } return null; };
export function start() {
  let timer = 0, target = null;
  const go = () => {
    const path = location.pathname;
    if (path === target) return;
    clearTimeout(timer); target = null;
    const m = path.match(/^\/([^/]+)\/(plan|insights|devices)\/?$/); if (!m) return;
    const p = panel(), views = (p && p.panel && p.panel.url_path === m[1] && p.lovelace && p.lovelace.config && p.lovelace.config.views) || [];
    if (!views.some(v => v.path === "sem") || views.some(v => v.path === m[2])) return;
    const destination = target = "/" + m[1] + "/sem";
    history.replaceState(history.state, "", destination);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: true } }));
    let n = 0;
    const find = () => {
      if (target !== destination || location.pathname !== destination) return;
      const c = deep(panel()?.shadowRoot || document, "sem-next-" + m[2] + "-card");
      if (c && c.getBoundingClientRect().height > 20) c.scrollIntoView({ block: "start", behavior: "smooth" });
      else if (++n < 30) timer = setTimeout(find, 100);
    };
    timer = setTimeout(find, 50);
  };
  window.addEventListener("location-changed", go);
  window.addEventListener("popstate", go);
  off = () => {
    clearTimeout(timer); target = null;
    window.removeEventListener("location-changed", go);
    window.removeEventListener("popstate", go);
  };
  go();
}
export function stop() { if (off) off(); off = null; }
