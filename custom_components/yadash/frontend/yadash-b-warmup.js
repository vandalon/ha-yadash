/* Prepare pop-ups by caching the weather forecasts and alert templates on the open dashboard.
   Runs one request at a time, only while enabled and the tab is visible. */
let stopRun;

export function start(api) {
  const life = new AbortController(), { signal } = life;
  const jobs = new Set();
  const schedule = (fn, delay) => {
    const timer = setTimeout(() => {
      jobs.delete(timer);
      if (!signal.aborted) fn();
    }, delay);
    jobs.add(timer);
  };
  const once = (h, msg) => new Promise(resolve => {
    if (signal.aborted) { resolve(null); return; }
    let finished = false, unsubscribe;
    const finish = value => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      if (unsubscribe) Promise.resolve().then(unsubscribe).catch(() => {});
      resolve(value);
    };
    const cancel = () => finish(null);
    const timer = setTimeout(cancel, 8000);
    signal.addEventListener("abort", cancel, { once: true });
    Promise.resolve().then(() => signal.aborted ? null : h.connection.subscribeMessage(finish, msg))
      .then(remove => {
        if (!remove) return;
        unsubscribe = remove;
        if (finished) return unsubscribe();
      }).catch(cancel);
  });
  const cards = (node, out) => {
    if (!node || typeof node !== "object") return out;
    if (["custom:weather-panel", "custom:alert-list"].includes(node.type)) out.push(node);
    for (const value of Object.values(node)) cards(value, out);
    return out;
  };
  const hash = text => {
    let n = 0;
    for (let i = 0; i < text.length; i++) n = (n * 31 + text.charCodeAt(i)) | 0;
    return n;
  };
  let last = 0, busy = false;

  async function run() {
    const h = api.hass(), path = location.pathname.split("/")[1];
    const current = () => !signal.aborted && !document.hidden && location.pathname.split("/")[1] === path &&
      api.hass()?.connection === h.connection && api.hass()?.user?.id === h.user?.id;
    if (!h?.connection || !current() || busy || Date.now() - last < 300000) return;
    busy = true;
    try {
      const cfg = await h.callWS({ type: "lovelace/config", url_path: path === "lovelace" ? null : path });
      const seen = new Set();
      for (const card of cards(cfg, [])) {
        if (!current()) return;
        if (card.type === "custom:alert-list" && card.template) {
          const key = "al_cache:" + hash(card.template);
          if (seen.has(key)) continue;
          seen.add(key);
          const m = await once(h, { type: "render_template", template: card.template });
          if (m && current()) {
            try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), n: typeof m.result === "string" ? JSON.parse(m.result) : m.result })); } catch (e) {}
          }
        } else if (card.type === "custom:weather-panel" && card.entity) {
          const f = h.states[card.entity]?.attributes.supported_features || 0;
          const types = [];
          if (f & 1) types.push("daily");
          if (f & 2) types.push("hourly");
          if (!types.length) types.push(f & 4 ? "twice_daily" : "daily");
          for (const type of types) {
            if (!current()) return;
            const key = "wp_cache:" + card.entity + ":" + type;
            if (seen.has(key)) continue;
            seen.add(key);
            const m = await once(h, { type: "weather/subscribe_forecast", forecast_type: type, entity_id: card.entity });
            if (m?.forecast && current()) {
              try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), f: m.forecast })); } catch (e) {}
            }
          }
        }
      }
      if (current()) last = Date.now();
    } catch (e) { /* warmup is optional */ }
    finally { busy = false; }
  }

  const queue = () => schedule(run, 3000);
  const c = api.hass()?.connection;
  c?.addEventListener("ready", queue);
  document.addEventListener("visibilitychange", queue, { signal });
  schedule(run, 5000);
  stopRun = () => {
    life.abort();
    for (const timer of jobs) clearTimeout(timer);
    jobs.clear();
    c?.removeEventListener("ready", queue);
  };
}

export function stop() { stopRun?.(); stopRun = null; }
