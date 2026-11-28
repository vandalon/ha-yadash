/* YADASH behaviour "warmup" (loaded by yadash-behaviour.js when the Prepare pop-ups switch is on): A few seconds after the dashboard has loaded (and again after a reconnect, at most every 5 min) it fetches the data
   that pop-ups would otherwise load when opened and stores it in localStorage where the cards read it (custom:weather-panel forecast, custom:alert-list result).
   It finds the cards by scanning the current dashboard's config, so nothing is hardcoded. Runs one request at a time, only when the tab is visible. */
let offs = [];
export function start(api) {
  const ha = () => document.querySelector("home-assistant"), hass = () => { const h = ha(); return h && h.hass; };
  const hash = t => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return h; };
  const once = (h, msg, ms = 8000) => new Promise(res => {   // first message of a subscription, then unsubscribe
    let done = false, unsub = null; const fin = v => { if (done) return; done = true; res(v); if (unsub) unsub(); };
    h.connection.subscribeMessage(m => fin(m), msg).then(u => { unsub = u; if (done) u(); }).catch(() => fin(null));
    setTimeout(() => fin(null), ms);
  });
  const cards = (n, out) => { if (Array.isArray(n)) n.forEach(x => cards(x, out)); else if (n && typeof n === "object") { if (n.type === "custom:weather-panel" || n.type === "custom:alert-list") out.push(n); Object.values(n).forEach(v => typeof v === "object" && cards(v, out)); } return out; };
  let last = 0, busy = false;
  const run = async () => {
    const h = hass(); if (!h || busy || document.hidden || Date.now() - last < 3e5) return; busy = true; last = Date.now();
    try {
      const seg = location.pathname.split("/")[1], cfg = await h.callWS({ type: "lovelace/config", url_path: seg === "lovelace" ? null : seg });
      const seen = new Set();
      for (const c of cards(cfg, [])) {
        if (c.type === "custom:alert-list" && c.template && !seen.has(c.template)) {
          seen.add(c.template); const m = await once(h, { type: "render_template", template: c.template });
          if (m) { try { localStorage.setItem("al_cache:" + hash(c.template), JSON.stringify({ t: Date.now(), n: typeof m.result === "string" ? JSON.parse(m.result) : m.result })); } catch (e) {} }
        } else if (c.type === "custom:weather-panel" && c.entity && !seen.has(c.entity)) {
          seen.add(c.entity); const s = h.states[c.entity], f = (s && s.attributes.supported_features) || 0;
          for (const [bit, t] of [[1, "daily"], [2, "hourly"]]) if (f & bit) {
            const m = await once(h, { type: "weather/subscribe_forecast", forecast_type: t, entity_id: c.entity });
            if (m && m.forecast) { try { localStorage.setItem("wp_cache:" + c.entity + ":" + t, JSON.stringify({ t: Date.now(), f: m.forecast })); } catch (e) {} }
          }
        }
      }
    } catch (e) {}
    busy = false;
  };
  const idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 5000 }) : setTimeout(fn, 1000));
  const t1 = setTimeout(() => idle(run), 5000);   // after the page settled: 5 s of quiet first
  const c = hass() && hass().connection, rd = () => setTimeout(() => idle(run), 3000);
  if (c) { c.addEventListener("ready", rd); offs.push(() => { try { c.removeEventListener("ready", rd); } catch (e) { /* old socket */ } }); }
  const vis = () => { if (!document.hidden) setTimeout(() => idle(run), 3000); };
  document.addEventListener("visibilitychange", vis);
  offs.push(() => { clearTimeout(t1); document.removeEventListener("visibilitychange", vis); });
}
export function stop() { offs.forEach(f => f()); offs = []; }
