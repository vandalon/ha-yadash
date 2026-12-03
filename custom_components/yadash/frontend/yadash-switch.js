// YADASH: while Home Assistant starts, the default dashboard does not exist yet and the browser shows Home instead.
// Show a placeholder for that time and open the default dashboard as soon as it exists.
// Loaded by the integration, and (so that it also runs on a page opened during the start) optionally from
// configuration.yaml:  frontend: extra_module_url: [/local/yadash/yadash-switch.js]
(() => {
  if (window.__yadashSwitch) return;
  window.__yadashSwitch = true;

  const GIVE_UP_MS = 30000;   // Home Assistant runs and the dashboard still is not there: stop covering the page
  const READY_SHARE = 0.9;   // share of the first view's entities that must have a state
  const first = { path: location.pathname, search: location.search };   // before the frontend changes it to /home
  let last = "", dismissed = false, runningSince = 0, cover = null;
  let stale = false;   // this page was loaded before YADASH was: it lacks the card scripts
  let progress = null, sub = null, starting = null;   // what Home Assistant is starting (its popup, shown in the placeholder)

  let ours = null;   // the YADASH dashboard's address: nothing happens unless it is the default dashboard
  fetch("/local/yadash/panel.json", { cache: "no-store" }).then((r) => r.json()).then((d) => { ours = d.panel; }).catch(() => {});

  const under = (path, panel) => path === `/${panel}` || path.startsWith(`/${panel}/`);

  // YADASH only when every default that is set names it: the system one (Settings > Dashboards) and the user's own.
  const defaultPanel = (hass) => {
    let local = null;
    try { local = JSON.parse(localStorage.getItem("defaultPanel")); } catch (e) { /* not set */ }
    const set = [hass.systemData?.default_panel, hass.userData?.default_panel].filter(Boolean);
    return set.length ? (set.every((p) => p === set[0]) ? set[0] : null) : local;
  };

  const toasts = (hidden) => {
    const el = document.querySelector("home-assistant")?.shadowRoot?.querySelector("notification-manager");
    if (el) el.style.display = hidden ? "none" : "";
  };

  const hide = () => {
    cover?.remove();
    cover = progress = starting = null;
    sub?.then((unsubscribe) => unsubscribe()).catch(() => {});
    sub = null;
    toasts(false);
  };

  // The same feed as Home Assistant's own startup popup. That popup stays hidden under the placeholder, which says it instead.
  const follow = (hass) => {
    if (!sub && hass.connection?.subscribeMessage) {
      sub = hass.connection.subscribeMessage((timings) => { starting = timings; }, { type: "subscribe_bootstrap_integrations" });
      sub.catch(() => {});
    }
    const busy = hass.config.state === "NOT_RUNNING" && hass.connected !== false && starting;
    const domain = busy && Object.entries(starting).sort((a, b) => b[1] - a[1])[0]?.[0];   // the longest running one
    const text = hass.connected === false ? "Reconnecting to Home Assistant…" : hass.config.state === "STARTING" ? "Wrapping up startup…"
      : !busy ? "" : !domain ? "Wrapping up startup…" : domain === "yadash" ? "Waiting for YADASH to be loaded into Home Assistant…"
      : `Starting ${hass.localize?.(`component.${domain}.title`) || domain}…`;
    if (progress && progress.textContent !== text) progress.textContent = text;
    toasts(true);
  };

  const dismiss = () => { dismissed = true; hide(); };   // stay in Home Assistant, no switch for this start
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !cover) return;
    e.preventDefault();
    e.stopPropagation();
    dismiss();
  }, true);

  // The brand mark of docs/icon, inline: nothing of YADASH can be fetched yet. Four tiles and the Y joining them.
  const mark = (c) => `<svg viewBox="0 0 200 200" width="112" height="112" aria-hidden="true">`
    + [[0, 0], [108, 0], [108, 108], [0, 108]].map(([x, y]) => `<rect class="t" x="${x + 2}" y="${y + 2}" width="88" height="88"`
      + ` rx="22" fill="${c.tile}" stroke="${c.rim}" stroke-width="2.5"/>`).join("")
    + `<path class="y" d="M50 42 L100 94 L150 42 M100 94 V162" pathLength="1" fill="none" stroke="${c.y}" stroke-width="22"`
    + ` stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 1"/></svg>`;

  const show = (dark) => {
    if (cover) return;
    const c = dark
      ? { bg: "#0b0e1c", glow: "#1b2140", text: "#e8eeff", sub: "#8f9ac4", tile: "#ffffff0d", rim: "#ffffff24", y: "#c9d6ff" }
      : { bg: "#e8eeff", glow: "#fbfcff", text: "#1b2140", sub: "#5a6595", tile: "#ffffffa6", rim: "#3b4a8f33", y: "#3b4a8f" };
    cover = document.createElement("div");
    cover.id = "yadash-switch-cover";
    cover.setAttribute("role", "status");
    cover.style.cssText = "position:fixed;inset:0;z-index:10000;display:flex;flex-direction:column;align-items:center;"
      + "justify-content:center;gap:18px;padding:24px;text-align:center;font-family:Roboto,system-ui,sans-serif;"
      + `background:radial-gradient(circle at 50% 42%,${c.glow},${c.bg} 70%);color:${c.text}`;
    cover.innerHTML = mark(c)
      + `<div style="font-size:30px;font-weight:600;letter-spacing:.32em;margin:10px -.32em 0 0">YADASH</div>`
      + `<div style="font-size:15px;color:${c.sub}">Home Assistant is starting…</div>`;
    progress = document.createElement("div");
    progress.style.cssText = `font-size:13px;min-height:18px;color:${c.sub}`;
    cover.append(progress);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      cover.querySelectorAll(".t").forEach((tile, i) => tile.animate?.(   // the tiles light up one after another
        [{ fill: c.tile }, { fill: "#3ee0ff59", offset: 0.15 }, { fill: "#8b5cf640", offset: 0.35 }, { fill: c.tile, offset: 0.6 }, { fill: c.tile }],
        { duration: 2000, delay: i * 250, iterations: Infinity }));
      cover.querySelector(".y").animate?.([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 900, easing: "ease-out" });
    }
    const skip = document.createElement("button");
    skip.type = "button";
    skip.textContent = "✕";
    skip.title = "Close (Esc)";
    skip.setAttribute("aria-label", "Close");
    skip.style.cssText = "position:absolute;top:calc(env(safe-area-inset-top,0px) + 12px);right:12px;width:40px;height:40px;"
      + `border:0;border-radius:50%;background:transparent;cursor:pointer;font:20px/1 sans-serif;color:${c.sub}`;
    skip.addEventListener("click", dismiss);
    cover.append(skip);
    document.body.append(cover);
  };

  // The entities of the dashboard's first view (not those in its pop-ups). The placeholder can leave once nearly all of
  // them have a state, long before a slow integration that is not on this view has started.
  let wanted = null, asked = false;
  const collect = (node, hass, out) => {
    if (typeof node === "string") { if (/^[a-z_]+\.[a-z0-9_]+$/.test(node) && (hass.states[node] || hass.entities?.[node])) out.add(node); }
    else if (node && typeof node === "object" && node.type !== "custom:popup-card" && node.card_type !== "pop-up") Object.values(node).forEach(v => collect(v, hass, out));
  };
  const ready = (hass, panel) => {
    if (!asked) {
      asked = true;
      hass.callWS({ type: "lovelace/config", url_path: panel })
        .then(c => { const out = new Set(); collect(c?.views?.[0], hass, out); wanted = [...out]; })
        .catch(() => setTimeout(() => { asked = false; }, 2000));
    }
    if (!wanted?.length) return false;   // nothing to go by: wait until Home Assistant runs
    const up = wanted.filter(id => hass.states[id] && hass.states[id].state !== "unavailable").length;
    return up >= wanted.length * READY_SHARE;   // not all: one broken device must not hold the dashboard back
  };

  const check = () => {
    const hass = document.querySelector("home-assistant")?.hass;
    if (!hass?.panels || !hass.config || !hass.userData || !hass.systemData) return;
    const panel = defaultPanel(hass);
    if (!panel || panel !== ours) return hide();
    const path = location.pathname;
    if (under(path, panel)) last = path;

    // The dashboard exists from the start of Home Assistant; its cards only once the integration is loaded. The placeholder
    // stays until the first view has its states, or at the latest until Home Assistant has started.
    const loaded = hass.config.components?.includes("yadash");
    if (!loaded) stale = true;
    if (hass.panels[panel] && loaded && (hass.config.state === "RUNNING" || ready(hass, panel))) {
      // covered: the dashboard opens, whatever page is behind the cover. Cover closed: reload once the dashboard is on screen
      // A page that already has the card scripts and is on the dashboard needs no reload (and must not loop on one).
      const need = stale || !under(path, panel) || !customElements.get("popup-card");
      const go = need && (Boolean(cover) || (stale && under(path, panel)));
      dismissed = false;
      runningSince = 0;
      if (!go) return hide();
      // A full load, so the page also gets the card scripts that did not exist when it was opened.
      // The cover stays until the new page replaces this one. Of the query only external_auth is kept (the companion app
      // needs it): the rest can hold a one-time login code, which must not be used twice.
      const target = under(path, panel) ? path : last || (under(first.path, panel) ? first.path : `/${panel}`);
      clearInterval(timer);
      const app = `${first.search}&${location.search}`.includes("external_auth=1");
      location.replace(target + (app ? "?external_auth=1" : ""));
      return;
    }

    if (hass.config.state !== "RUNNING") runningSince = 0;
    else runningSince ||= Date.now();
    const gaveUp = runningSince && Date.now() - runningSince > GIVE_UP_MS;
    // On every page while Home Assistant starts. Not for a dashboard that goes away later (integration turned off).
    if (!dismissed && !gaveUp && (cover || hass.config.state !== "RUNNING")) {
      show(hass.themes?.darkMode ?? matchMedia("(prefers-color-scheme: dark)").matches);
      follow(hass);
    } else hide();
  };

  const timer = setInterval(check, 250);
})();
