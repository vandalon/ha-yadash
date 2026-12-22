/* YADASH dashboard behaviour: the one loader for the built-in touch and loading behaviours. Auto-loaded by the YADASH integration.
   Each behaviour lives in its own file (yadash-b-<name>.js, served but not auto-loaded) and is imported only when its switch is on
   and a YADASH dashboard is open; switching it off calls its stop(), no reload needed.
   Scope: the open dashboard's config carries "yadash" (written by the integration) and its switches in config.yadash_behaviour
   (from the integration options, Dashboard behaviour). Other pages: nothing runs, except paths listed in
   window.YADASH_BEHAVIOUR = { extra_paths: ["my-dashboard"], flags: { two_finger_volume: true } } (set by your own dashboard resource).
   No polling: the scope is checked on navigation, on a dashboard update, when the app comes back, and a few times while a page loads.
   Shared input: ONE capture-phase window listener per event type; behaviours subscribe with api.listen(type, fn, { passive }).
   Haptics: every card's window "haptic" event (and navigator.vibrate) passes one gate here: off = no feedback anywhere on the dashboard.
   Lazy loading: hooks customElements.whenDefined here (it must be in place before the first card asks). */
(() => {
  const Y = window.__yadash = window.__yadash || {};
  if (Y.behaviour) return;
  const DEF = { haptics: true, slider_guard: true, lazy_load: true, resume_blur: true, warmup: true, esc_close: true, chip_placement: true, two_finger_volume: true, autohide_header: true };
  const FILES = { long_press: "long-press", player_menus: "player-menus", slider_guard: "slider-guard", resume_blur: "resume-blur", warmup: "warmup",
    esc_close: "esc-close", chip_placement: "chip-placement", two_finger_volume: "two-finger", autohide_header: "autohide-header", scroll_guard: "scroll-guard", color_dots: "color-dots", narrow: "narrow", sem_links: "sem-links", mode_bg: "mode-bg", lite: "lite", select_toggle: "select-toggle", dropdown_guard: "dropdown-guard" };
  const CORE = ["long_press", "player_menus", "scroll_guard", "color_dots", "narrow", "sem_links", "mode_bg", "lite", "select_toggle", "dropdown_guard"];   // part of the dashboard's own cards (hold actions, volume and group chips, no page scroll behind an overlay): on whenever a YADASH dashboard is open

  // ---- scope + flags ----
  const seg = () => location.pathname.split("/")[1] || "";
  const panel = () => { try { return document.querySelector("home-assistant").shadowRoot.querySelector("home-assistant-main").shadowRoot.querySelector("ha-panel-lovelace"); } catch (e) { return null; } };
  const KEY = "yadash_behaviour_paths";
  let known = {}; try { known = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { known = {}; }
  const remember = (s, f) => { if (JSON.stringify(known[s] || null) === JSON.stringify(f)) return; if (f) known[s] = f; else delete known[s]; try { localStorage.setItem(KEY, JSON.stringify(known)); } catch (e) { /* private mode */ } };
  const userOn = a => { if (!a) return false; if (a === true || !Array.isArray(a.users) || !a.users.length) return true; const u = Y.hass() && Y.hass().user; return !!u && a.users.includes(u.id); };
  let ready = false;   // the open page's config was read (else the remembered flags of this path are used)
  const read = () => {
    const s = seg(), X = window.YADASH_BEHAVIOUR || {}, p = panel();
    const c = p && p.panel && p.panel.url_path === s && p.lovelace && p.lovelace.config;
    ready = !!c;
    if (c && c.yadash) { const f = { ...DEF, ...(c.yadash_behaviour || {}), autohide_header: userOn(c.autohide_header) }; remember(s, f); return f; }
    if ((X.extra_paths || []).includes(s)) return { ...DEF, ...(X.flags || {}), ...(c && "autohide_header" in c ? { autohide_header: userOn(c.autohide_header) } : {}) };
    if (c) { remember(s, null); return null; }
    return known[s] || null;
  };
  Y.hass = () => { const h = document.querySelector("home-assistant"); return h && h.hass; };
  Y.flags = null;
  Y.on = k => !!(Y.flags && Y.flags[k]);
  Y.config = () => { const p = panel(); return (p && p.lovelace && p.lovelace.config) || {}; };

  // ---- shared input hub: one capture listener per event type ----
  const subs = {}, mode = {};
  function disp(e) {
    const l = subs[e.type]; if (!l || !l.length) return;
    for (const s of l.slice()) { try { s.fn(e); } catch (x) { console.warn("YADASH behaviour:", x); } if (e.__ydStop) break; }
  }
  const ensure = type => {
    const active = (subs[type] || []).some(s => s.active) ? "active" : "passive";
    if (mode[type] === active) return;
    if (mode[type]) window.removeEventListener(type, disp, { capture: true });
    window.addEventListener(type, disp, { capture: true, passive: active === "passive" }); mode[type] = active;
  };
  const listen = (type, fn, o) => {   // o.passive === false: this subscriber may call preventDefault (touch events default to passive)
    const s = { fn, active: !!o && o.passive === false || !/^(touch|wheel|scroll)/.test(type) };
    (subs[type] = subs[type] || [])[o && o.first ? "unshift" : "push"](s); ensure(type);   // o.first: before the other behaviours (the dropdown guard)
    return () => { subs[type] = (subs[type] || []).filter(x => x !== s); ensure(type); };
  };
  const stopAll = e => { e.stopImmediatePropagation(); e.__ydStop = true; };   // stops the event AND the other behaviours' subscribers

  // ---- haptics: one gate for every card ----
  Y.haptic = kind => { try { window.dispatchEvent(new CustomEvent("haptic", { detail: kind || "light" })); } catch (e) { /* old browser */ } };
  const hapticsOff = () => !!Y.flags && Y.flags.haptics === false;
  window.addEventListener("haptic", e => { if (hapticsOff()) e.stopImmediatePropagation(); }, true);   // at the target, capture listeners run first: HA's own listener never sees it
  if (navigator.vibrate) { const v = navigator.vibrate.bind(navigator); try { navigator.vibrate = p => hapticsOff() ? false : v(p); } catch (e) { /* read-only in some browsers */ } }

  // ---- lazy loading: big card scripts load when a card of their type is first used ----
  // Default: the scripts YADASH bundles lazily. Your own list: window.LAZY_RESOURCES = [{ tags: ["my-card", /^prefix-/], urls: ["/local/x.js"] }]
  // (also when it is set after this file ran: tags asked for meanwhile load then). Your own list works on every dashboard; the default only on YADASH ones.
  const BUNDLED = [{ tags: ["weather-chart-card"], urls: ["/weather_cards/weather-chart-card.js?v=2"] }];
  let own = window.LAZY_RESOURCES; const asked = new Set(), done = new Set();
  const find = (list, tag) => (list || []).find(x => (x.tags || []).some(t => t instanceof RegExp ? t.test(tag) : t === tag));
  const load = r => { if (done.has(r)) return; done.add(r); r.urls.reduce((p, u) => p.then(() => import(u)), Promise.resolve()).catch(e => { done.delete(r); console.warn("YADASH lazy loading:", e); }); };
  const lazy = tag => {
    const r = find(own, tag); if (r) return load(r);
    if (!Array.isArray(own)) asked.add(tag);
    const b = find(BUNDLED, tag); if (b && (Y.flags || !ready)) load(b);   // before the page is known: load (a missed card stays broken)
  };
  try { Object.defineProperty(window, "LAZY_RESOURCES", { configurable: true, get: () => own, set: v => { own = v; asked.forEach(t => { if (find(v, t)) lazy(t); }); asked.clear(); } }); } catch (e) { /* defined elsewhere */ }
  const wd = customElements.whenDefined.bind(customElements);
  customElements.whenDefined = tag => { try { lazy(tag); } catch (e) { /* never break HA */ } return wd(tag); };

  // ---- behaviours ----
  const api = { listen, stopAll, haptic: Y.haptic, hass: Y.hass, config: Y.config, on: Y.on, flags: () => Y.flags || {} };
  const active = {};
  const want = k => !!Y.flags && (CORE.includes(k) || !!Y.flags[k]) && (k !== "two_finger_volume" || !window.__rotVol);   // __rotVol: your own dial owns two-finger touches
  const apply = () => {
    const f = read(); const changed = JSON.stringify(f) !== JSON.stringify(Y.flags); Y.flags = f;
    if (changed) window.dispatchEvent(new CustomEvent("yadash-behaviour", { detail: f }));
    if (f?.lazy_load === false) BUNDLED.forEach(load);
    for (const k of Object.keys(FILES)) {
      if (want(k) && !active[k]) {
        active[k] = "loading";
        import(new URL("yadash-b-" + FILES[k] + ".js", import.meta.url).pathname).then(m => {
          if (!want(k)) { delete active[k]; return; }
          active[k] = m; try { m.start(api); } catch (e) { console.warn("YADASH behaviour " + k + ":", e); }
        }, e => { delete active[k]; console.warn("YADASH behaviour " + k + ":", e); });
      } else if (!want(k) && active[k] && active[k] !== "loading") {
        try { active[k].stop(); } catch (e) { console.warn("YADASH behaviour " + k + ":", e); }
        delete active[k];
      }
    }
  };
  Y.behaviour = { apply, listen, active };
  // checks: now, while the page loads (the dashboard config arrives late), after navigation, a dashboard update, coming back
  const burst = () => { apply(); [300, 1000, 2500, 5000, 10000].forEach(t => setTimeout(() => { if (!ready || t <= 1000) apply(); }, t)); };
  burst();
  window.addEventListener("location-changed", () => setTimeout(burst, 0));
  window.addEventListener("popstate", () => setTimeout(apply, 0));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) apply(); });
  let sub = null;
  const subscribe = () => { const h = Y.hass(); if (sub || !h || !h.connection) return false; sub = h.connection.subscribeEvents(() => setTimeout(apply, 800), "lovelace_updated").catch(() => { sub = null; }); return true; };
  if (!subscribe()) { let n = 0; const t = setInterval(() => { if (subscribe() || ++n > 30) clearInterval(t); }, 1000); }   // only until HA is connected (once per page load)
})();
