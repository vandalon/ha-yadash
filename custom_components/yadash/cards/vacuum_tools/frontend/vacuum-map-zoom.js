/* vacuum-map-zoom: default zoom + synced zoom memory for xiaomi-vacuum-map-card.
   Per floor (taken from the card's map_source camera) the view {s: scale, x, y} is kept in input_text.vacuum_map_view
   (JSON, x/y as fractions of the map size) so every device shares it. Without a saved view the DEF zoom, centred, is used. */
(() => {
  if (window.__vmz) return; window.__vmz = true;
  const ENT = "input_text.vacuum_map_view", DEF = {};
  const hass = () => document.querySelector("home-assistant")?.hass;
  const read = () => { try { return JSON.parse(hass()?.states[ENT]?.state || "{}") || {}; } catch (e) { return {}; } };
  const bind = card => {
    const pz = card.shadowRoot?.querySelector("#map-zoomer");
    if (!pz || !pz.setTransform || pz.__vmz) return false;
    const w = pz.offsetWidth, h = pz.offsetHeight;
    if (w < 100 || h < 100) return false;
    pz.__vmz = true;
    const key = (card.config?.map_source?.camera || "").replace(/^image\.\w+?_dust_/, "");
    const v = read()[key] || { s: DEF[key] || 1 };
    const s = v.s, x = v.x ?? -(s - 1) / 2, y = v.y ?? -(s - 1) / 2;
    let applying = true;
    pz.setTransform({ scale: s, x: x * w, y: y * h, allowChangeEvent: false });
    setTimeout(() => { applying = false; }, 300);
    let t;
    pz.addEventListener("change", () => {
      if (applying) return;
      clearTimeout(t);
      t = setTimeout(() => {
        const W = pz.offsetWidth, H = pz.offsetHeight, r = n => Math.round(n * 1000) / 1000;
        const all = read(); all[key] = { s: r(pz.scale), x: r(pz.x / W), y: r(pz.y / H) };
        hass()?.callService("input_text", "set_value", { entity_id: ENT, value: JSON.stringify(all) });
      }, 800);
    });
    return true;
  };
  // find xiaomi-vacuum-map-card elements (they live in nested shadow roots) and bind each once
  const scan = root => root.querySelectorAll("*").forEach(e => {
    if (e.localName === "xiaomi-vacuum-map-card") bind(e);
    if (e.shadowRoot) scan(e.shadowRoot);
  });
  // no polling: look a few times (the card renders and sizes late) when the page changes to a vacuum pop-up or view, and once at load
  let burst = [];
  const kick = () => { burst.forEach(clearTimeout); burst = [0, 400, 1000, 2000, 4000].map(ms => setTimeout(() => { if (!document.hidden && /vacuum/.test(location.hash + location.pathname)) scan(document); }, ms)); };
  for (const t of ["hashchange", "popstate", "location-changed"]) window.addEventListener(t, kick);
  kick();
})();
