/* YADASH: edit mode inside the generated dashboard (any logged-in user).
 *
 * One cog (bottom right) puts the whole dashboard in edit mode, like Home Assistant's own dashboard editor. While
 * editing, everything editable has a light dashed outline (brighter under the pointer) and a tap opens its settings
 * instead of its normal action: a room tile -> room settings (Open room edits the cards of its pop-up); a media player
 * -> player settings (kind, order, remove); a carousel -> its media players; a group heading -> that room group; any other card of the
 * dashboard -> the Home column; in an open room pop-up a card -> show / hide / move, an added card -> edit / move /
 * remove. The bar offers Add card, Groups (in a room pop-up: Add group), Settings and Done (in a room pop-up: Add card, Room settings). ?edit=1
 * in the address opens the dashboard in edit mode (the link in Configure). Dialogs use
 * ha-form with the same forms, labels and option keys as Settings > YADASH > Configure (websocket
 * yadash/edit/*). Leave edit mode with the cog, Done or Esc. Edit mode off = the dashboard is untouched.
 */
(() => {
  const VERSION = (() => {   // the ?v=<content hash> this script was loaded with
    const q = (u) => { try { return new URL(u, location.href).searchParams.get("v"); } catch (e) { return null; } };
    const cs = document.currentScript && q(document.currentScript.src); if (cs) return cs;
    const sc = [...document.querySelectorAll("script[src]")].find((x) => /yadash-edit\.js/.test(x.src)); if (sc && q(sc.src)) return q(sc.src);
    const pe = performance.getEntriesByType("resource").find((x) => /yadash-edit\.js/.test(x.name)); return (pe && q(pe.name)) || "?";
  })();
  const BUILD = "2026-12-25-360";   // bumped on every push of this file: Settings > General shows it
  let RUNNING = VERSION;   // the hash of the file actually served now (the URL's ?v= is fixed at Home Assistant's start; the file is revalidated on every load)
  (async () => {
    try {
      const pe = performance.getEntriesByType("resource").find((x) => /yadash-edit\.js/.test(x.name)); if (!pe || !crypto.subtle) return;
      const buf = await (await fetch(pe.name, { cache: "no-cache" })).arrayBuffer();
      RUNNING = [...new Uint8Array(await crypto.subtle.digest("SHA-1", buf))].slice(0, 4).map((b) => b.toString(16).padStart(2, "0")).join("");
    } catch (e) { /* keep the URL version */ }
    console.info("YADASH editor build " + BUILD + ", " + RUNNING + (RUNNING !== VERSION ? " (loaded as ?v=" + VERSION + ")" : ""));
  })();
  if (window.__yadashEdit) return;
  window.__yadashEdit = true;

  const S = { info: null, infoAt: 0, edit: false, dialog: null, timer: null, localize: null, unsub: null, lastPath: "", seq: 0, expect: 0, busy: false };
  const BUILTIN = [
    ["heading", "Heading (starts a section)"], ["tile", "Tile"], ["entities", "List"], ["button", "Button"], ["glance", "Glance"], ["markdown", "Markdown"],
    ["picture-entity", "Picture"], ["gauge", "Gauge"], ["sensor", "Sensor"], ["history-graph", "History graph"],
    ["statistics-graph", "Statistics graph"], ["thermostat", "Thermostat"], ["light", "Light"], ["media-control", "Media control"],
    ["weather-forecast", "Weather forecast"], ["humidifier", "Humidifier"], ["area", "Area"], ["map", "Map"], ["todo-list", "To-do list"],
    ["calendar", "Calendar"], ["picture-glance", "Picture glance"], ["conditional", "Conditional (shows a card only when a condition is true)"],
    ["vertical-stack", "Vertical stack"], ["horizontal-stack", "Horizontal stack"], ["grid", "Grid"], ["alarm-panel", "Alarm panel"], ["entity", "Entity"],
    ["entity-filter", "Entity filter"], ["statistic", "Statistic"], ["logbook", "Logbook"], ["iframe", "Webpage"], ["picture", "Picture (plain)"],
    ["picture-elements", "Picture elements"], ["plant-status", "Plant status"],
    ["energy-date-selection", "Energy: date picker"], ["energy-usage-graph", "Energy: usage graph"], ["energy-solar-graph", "Energy: solar graph"],
    ["energy-gas-graph", "Energy: gas graph"], ["energy-water-graph", "Energy: water graph"], ["energy-distribution", "Energy: distribution"],
    ["energy-sources-table", "Energy: sources table"], ["energy-devices-graph", "Energy: devices graph"], ["energy-devices-detail-graph", "Energy: devices detail graph"],
    ["energy-grid-neutrality-gauge", "Energy: grid neutrality gauge"], ["energy-solar-consumed-gauge", "Energy: solar consumed gauge"],
    ["energy-carbon-consumed-gauge", "Energy: carbon consumed gauge"], ["energy-self-sufficiency-gauge", "Energy: self-sufficiency gauge"],
    ["tile:cover", "Cover (open, close, position)"], ["clock", "Clock"], ["shopping-list", "Shopping list"], ["toggle-group", "Toggle group"],
    ["distribution", "Distribution"], ["energy-sankey", "Energy: flow (Sankey)"], ["power-sankey", "Power: flow (Sankey)"], ["water-sankey", "Water: flow (Sankey)"],
    ["energy-compare", "Energy: compare"], ["power-sources-graph", "Power: sources graph"],
    ["energy-grid-balance", "Energy: grid balance"], ["water-flow-sankey", "Water: flow per device (Sankey)"], ["shortcut", "Shortcut"], ["alert", "Alert"],
    ["date", "Date"], ["repairs", "Repairs"], ["updates", "Updates"], ["discovered-devices", "Discovered devices"], ["home-summary", "Home summary"],
    ["custom:price-bars", "Energy price bars"], ["custom:vacuum-rooms", "Vacuum rooms"], ["custom:weather-panel", "Weather panel"], ["custom:weather-icon", "Weather icon"],
    ["custom:weather-chart-card", "Weather chart"], ["custom:tts-pill", "Announce field"], ["custom:sonos-favorites", "Sonos favorites"],   // YADASH cards that do not list themselves in window.customCards
  ];

  const ha = () => document.querySelector("home-assistant");
  const hass = () => ha() && ha().hass;
  const el = (tag, props = {}, kids = []) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "style") e.style.cssText = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k in e && typeof v !== "string") e[k] = v;
      else e.setAttribute(k, v);
    }
    for (const c of [].concat(kids)) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  };
  const PH = "custom:yadash-placeholder";
  const cfgOf = (n) => { const c = (n && (n.config || n._config)) || null; const r = c && c.type === PH && c.config ? c.config : c; return r && r.yadash_from ? r.yadash_from : r; };   // a placeholder stands for the real card it holds; a card added "by entity" for its stored form
  const sortKeys = (x) => Array.isArray(x) ? x.map(sortKeys) : (x && typeof x === "object")
    ? Object.fromEntries(Object.keys(x).filter((k) => k !== "grid_options" && k !== "view_layout" && k !== "yadash_fold" && !(x.yadash_fold_head && (k === "yadash_fold_head" || k === "tap_action" || k === "styles"))).sort().map((k) => [k, sortKeys(x[k])])) : x;   // the generator adds these to cards of a group of your own (collapse)
  const same = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
  const pickSame = (list, c, pre) => {   // the index of card c in a list of your own cards; identical cards: in page order (each draw claims one), else the first
    const hits = (list || []).map((a, i) => (same(a, c) && !(idOf(a) && !idOf(c)) ? i : -1)).filter((i) => i >= 0); if (!hits.length) return -1;   // a card with an id is found by its id only: a generated card like it (the same fan) never takes its place
    const cl = S.claimed || (S.claimed = new Set()); const i = hits.find((j) => !cl.has(pre + j)); if (i === undefined) return hits[0]; cl.add(pre + i); return i;
  };
  const REMOTES = new Set(["custom:webos-touchpad", "custom:yadash-webos-touchpad", "custom:atv-touchpad"]);   // remote cards save their own settings (button rows, slider...) into the dashboard: the drawn config holds more keys than the stored one
  const LOOSE = new Set(["grid_options", "view_layout", "styles", "card_mod", "yadash_fold", "yadash_fold_head"]);   // keys the generator, HA or a card itself may add or change: left out of the loose compare
  const loose = (x) => Array.isArray(x) ? x.map(loose) : (x && typeof x === "object") ? Object.fromEntries(Object.keys(x).filter((k) => !LOOSE.has(k)).sort().map((k) => [k, loose(x[k])])) : x;
  const claimFirst = (hits, pre) => { const cl = S.claimed || (S.claimed = new Set()); const k = hits.find((j) => !cl.has(pre + j)); if (k === undefined) return -1; cl.add(pre + k); return k; };   // an own card is outlined once per draw
  const idOf = (c) => (c && c.view_layout && typeof c.view_layout === "object" && c.view_layout.yadash_id) || "";
  const pickOwn = (list, c, pre) => {   // an own card without a saved id (added before ids, or not yet saved): the same config, else the same config without the keys others add, else the same type and entity (remote cards save their own settings)
    const i = pickSame(list, c, pre); if (i >= 0 || !c) return i;
    const L = (list || []).map((a, j) => [a, j]).filter(([a]) => a && a.type === c.type && !idOf(a));   // only own cards without an id: one with an id is found by it (a generated card of the same type and entity must not take its place)
    const lc = JSON.stringify(loose(c)); let k = claimFirst(L.filter(([a]) => JSON.stringify(loose(a)) === lc).map(([, j]) => j), pre); if (k >= 0) return k;
    if (typeof c.entity === "string" && c.entity) k = claimFirst(L.filter(([a]) => a.entity === c.entity).map(([, j]) => j), pre);
    return k;
  };
  const unPh = (c) => !c || typeof c !== "object" || Array.isArray(c) ? c : c.type === PH && c.config ? unPh(c.config) : c.yadash_from ? c.yadash_from : { ...c, ...(Array.isArray(c.cards) ? { cards: c.cards.map(unPh) } : {}), ...(c.card && typeof c.card === "object" ? { card: unPh(c.card) } : {}) };   // a container shown in edit mode holds placeholders: its real config

  // ---------- placeholder cards: edit mode without the real cards (speed on older devices) ----------
  // A flat box as big as the real card was, with its icon, name and kind: no state updates, no timers, no animations, no service calls.
  // Its config is { type: PH, config: <the real card>, ph: { h, w, grid, player } }; cfgOf() hands the real config to the editor, so a
  // placeholder is the same edit item as its card. A carousel's placeholder shows its visible player (_slides / _cur as media-carousel has).
  const CHIPS_T = new Set(["custom:mushroom-chips-card", "custom:yadash-chips-card"]);   // a chips row: Mushroom's, or our own (frontend/yadash-chips.js)
  const KIND_LABELS = { "custom:tts-pill": "Announce field", "picture-entity": "Camera", "picture-glance": "Camera", "picture-elements": "Picture", "entities": "List", "entity": "Entity", "glance": "Overview", "history-graph": "Graph", "statistics-graph": "Graph", "weather-forecast": "Weather", "media-control": "Media player", "todo-list": "To-do list", "markdown": "Text", "vertical-stack": "Group of cards", "horizontal-stack": "Group of cards", "grid": "Group of cards",
    "custom:mushroom-template-card": "Button", "custom:mushroom-entity-card": "Info", "custom:mushroom-chips-card": "Chips", "custom:yadash-chips-card": "Chips", "custom:mushroom-light-card": "Light", "custom:mushroom-cover-card": "Cover", "custom:mushroom-fan-card": "Fan", "custom:mushroom-climate-card": "Climate", "custom:mushroom-media-player-card": "Media player", "custom:mushroom-title-card": "Heading", "custom:media-carousel": "Media players", "custom:apexcharts-card": "Graph", "custom:yadash-graph-card": "Graph", "custom:yadash-graph-bg": "Button", "custom:yadash-light-slider": "Light", "custom:popup-card": "Pop-up", "custom:shortcut": "Button",
    "custom:power-flow-card-plus": "Power flow", "energy-distribution": "Energy flow", "custom:yadash-ev-cars-card": "Cars", "custom:yadash-ev-card": "Car", "custom:yadash-ev-plan-card": "Charge plan", "custom:yadash-ev-control-card": "Car charging",
    "custom:yadash-vacuum-card": "Robot vacuum", "custom:mushroom-vacuum-card": "Robot vacuum", "custom:xiaomi-vacuum-map-card": "Vacuum map", "custom:vacuum-rooms": "Vacuum rooms", "custom:yadash-room-tile": "Room",
    "custom:advanced-media-card": "Media player", "custom:sonos-favorites": "Favorites", "custom:sonos-station": "Radio station", "custom:sonos-radio-banner": "Radio", "custom:price-bars": "Energy prices", "custom:yadash-top-power": "Live top power users",
    "custom:alert-list": "Alerts", "custom:alert-glance": "Alerts", "custom:camera-snapshot-card": "Camera", "custom:atv-touchpad": "Apple TV remote", "custom:webos-touchpad": "TV remote", "custom:yadash-webos-touchpad": "TV remote", "custom:tv-remote-card": "TV remote",
    "custom:weather-panel": "Weather", "custom:weather-icon": "Weather", "custom:blind-panels-card": "Blinds", "custom:blind-dual-card": "Blinds", "custom:chat-assistant": "Assistant", "custom:mushroom-person-card": "Person",
    "custom:mushroom-select-card": "Choice", "custom:mushroom-humidifier-card": "Humidifier", "custom:mhi-ac-card": "Air conditioner", "custom:trail-map-card": "Map", "custom:ha-bambulab-ams-card": "3D printer" };   // a plain name for the edit overlay when a card has no name of its own (never the raw type)
  const subsOf = (c) => { const sb = c && c.type === "custom:bubble-card" ? c.sub_button : null; return Array.isArray(sb) ? sb : sb && typeof sb === "object" ? [...(sb.main || []), ...(sb.bottom || [])].flatMap((g) => (g && Array.isArray(g.group) ? g.group : g ? [g] : [])) : []; };   // Bubble Card sub-buttons (old list form, or main / bottom groups)
  const chipsOf = (c) => (Array.isArray(c && c.chips) ? c.chips : c && c.type === "custom:bubble-card" && c.card_type === "sub-buttons" ? subsOf(c) : []);   // a chips row: Mushroom chips, or a Bubble sub-buttons card
  const bubbleKind = (c) => { const d = String(c.entity || "").split(".")[0], ct = c.card_type || "button";   // a plain name for a Bubble card by what it shows
    if (ct === "sub-buttons") return "Chips"; if (ct === "climate") return d === "humidifier" ? "Humidifier" : "Climate"; if (ct === "select") return "Choice"; if (ct === "separator") return "Heading";
    return { light: "Light", fan: "Fan", vacuum: "Robot vacuum", person: "Person", binary_sensor: "Info", sensor: "Info" }[d] || "Button"; };
  const phKind = (c) => { if (c && c.type === "custom:bubble-card") return bubbleKind(c); if (c && c.type === "custom:yadash-graph-card" && c.total) return String(c.total); const t = String((c && c.type) || "card"); return KIND_LABELS[t] || t.replace(/^custom:/, "").replace(/^(mushroom|yadash)-/, "").replace(/-card$/, "").replace(/-/g, " ").replace(/^./, (x) => x.toUpperCase()); };
  const phLit = (x) => {   // plain text, or the literal words before a template ("Living room{{ ... }}" -> "Living room")
    if (typeof x !== "string") return ""; const i = x.search(/\{\{|\{%|\[\[\[/); const t = (i < 0 ? x : x.slice(0, i)).trim();
    return i < 0 || t.length >= 2 ? t : "";
  };
  const PH_NAV = { "#power": ["Energy", "mdi:flash"], "#alerts": ["Alerts", "mdi:bell-alert"] };   // tiles that open a fixed pop-up: a generic name and icon, not the name of whatever entity feeds them
  const phNav = (c) => { const n = c && c.tap_action && c.tap_action.navigation_path; return typeof n === "string" ? PH_NAV[n] : undefined; };
  function phName(c, hs) {   // what the card is: its own name, its entity, the room it opens, its icon; the card type only as the last resort
    const fn = (e) => { const st = typeof e === "string" && hs && hs.states ? hs.states[e] : null; return (st && st.attributes && st.attributes.friendly_name) || ""; };
    if (c.type === "custom:yadash-graph-card" && c.total) return String(c.total);   // the room's Total graph: "Total", not its first sensor
    if (typeof c.yadash_label === "string" && c.yadash_label) return c.yadash_label;   // a tile whose texts are all templates (the cost tiles): the generator's plain name
    for (const k of ["name", "title", "heading", "label", "primary"]) { const t = phLit(c[k]); if (t) return t; }
    if (phNav(c)) return phNav(c)[0];
    if (fn(c.entity)) return fn(c.entity);
    const fe = firstEntity(c); if (fn(fe)) return fn(fe);
    for (const ch of Array.isArray(c.chips) ? c.chips : []) { const t = ch && (phLit(ch.content) || fn(ch.entity)); if (t) return t; }
    const nav = c.tap_action && c.tap_action.navigation_path;
    if (typeof nav === "string" && nav.length > 1 && nav.startsWith("#")) { const r = S.info && S.info.rooms && S.info.rooms[nav.slice(1)]; return (r && r.name) || nav.slice(1).replace(/^room-/, "").replace(/-/g, " "); }
    if (typeof c.entity === "string" && c.entity) return c.entity;
    if (fe) return fe;
    if (typeof c.icon === "string" && /^[a-z0-9-]+:[a-z0-9-]+$/.test(c.icon)) return c.icon.split(":")[1].replace(/-/g, " ");
    return phKind(c);
  }
  const phIcon = (c) => {   // "mdi:x", or the first icon a template names ("{{ 'mdi:door-open' if ... }}"), or ""
    const x = c && c.icon; if (typeof x !== "string" || !x) return "";
    if (/^[a-z0-9-]+:[a-z0-9-]+$/i.test(x)) return x;
    const m = x.match(/\b(mdi|mdil|phu|hass):[a-z0-9-]+/i); return m ? m[0] : "";
  };
  if (!customElements.get("yadash-placeholder")) customElements.define("yadash-placeholder", class extends HTMLElement {
    setConfig(c) { this._config = c; this._p = (c && c.ph) || {}; if (this.isConnected) this._draw(); }
    set hass(h) { if (this._hass || !h) return; this._hass = h; if (this.isConnected) this._draw(); }   // the first one only (icon, name): never an update
    get hass() { return this._hass; }
    getCardSize() { return Math.max(1, Math.round(((this._p && this._p.h) || 56) / 50)); }
    getGridOptions() { return (this._p && this._p.grid) || {}; }   // the real card's own grid size (measured); the config's grid_options are on top
    connectedCallback() { this._draw(); }
    _draw() {
      const p = this._p || {}, c = (this._config && this._config.config) || {}, hs = this._hass;
      if (p.hide) { this.style.cssText = "display:none"; this.replaceChildren(); return; }   // an overlay (absolute / fixed) or a card that took no room: none in edit mode either
      const car = c.type === "custom:media-carousel";
      const ent = car ? p.player : typeof c.entity === "string" ? c.entity : "";
      const st = ent && hs && hs.states ? hs.states[ent] : null;
      const name = car ? (st && st.attributes && st.attributes.friendly_name) || ent || "Media" : phName(c, hs);
      const kind = car ? "media carousel" : phKind(c);
      const hw = /:host[^{]*\{[^}]*[;{\s]width\s*:\s*(calc\([^;}]*\)|\d+(?:\.\d+)?%)/.exec(JSON.stringify([c.styles || "", c.card_mod || ""]));   // a room pop-up card with a stored size (generator: ":host { width: calc(N% + Mpx) }", older: N%): that width, not the whole row
      const h = p.h > 0 ? p.h : 56, w = p.w || 0, iconOnly = (w > 0 && w < 90) || (h < 28 && w > 0 && w < 200), small = !iconOnly && h < 70;
      this.style.cssText = `display:block;box-sizing:border-box;height:${Math.round(h)}px;min-height:100%;width:${hw ? hw[1] : "100%"};min-width:0;overflow:hidden;border-radius:var(--ha-card-border-radius,12px);background:linear-gradient(var(--ha-card-background,var(--card-background-color,#1c1e24)),var(--ha-card-background,var(--card-background-color,#1c1e24))),var(--primary-background-color,#111);color:var(--primary-text-color,#fff)`
        + (p.fit && w ? `;width:${w}px;margin-left:${p.x || 0}px` : "")   // a chips card: only as big as its chips were, where they were (a card next to it may reach into its cell)
        + (p.fit && w && p.ch ? `;height:${p.ch}px;margin-top:${p.y}px;margin-bottom:${Math.max(0, Math.round(h - p.y - p.ch))}px;border-radius:${Math.round(p.ch / 2)}px` : "");
      this.title = name + " (" + kind + ")"; this.setAttribute("aria-label", name);
      let icon; const ch0 = chipsOf(c).find((x) => x && (phIcon(x) || typeof x.entity === "string")) || {};   // a chips card: its first chip is the icon
      const ic = phIcon(c) || phIcon(ch0);   // its own icon (also the first one named in a template icon), else the first chip's, else the entity's, else a plain one
      const nv = phNav(c);
      const ent2 = ent || (typeof ch0.entity === "string" ? ch0.entity : "") || firstEntity(c) || "", st2 = !car && ent2 && hs && hs.states ? hs.states[ent2] : st;   // the entity of the card / first chip: its own state icon (device class, domain)
      if (ic || nv || !(st2 && hs)) { icon = document.createElement("ha-icon"); icon.icon = ic || (nv && nv[1]) || (car ? "mdi:speaker" : "mdi:card-outline"); }
      else { icon = document.createElement("ha-state-icon"); icon.hass = hs; icon.stateObj = st2; }
      icon.style.cssText = `--mdc-icon-size:${iconOnly ? 20 : small ? 22 : 28}px;flex:none;opacity:.8`;
      const box = document.createElement("div");
      box.style.cssText = `display:flex;height:100%;box-sizing:border-box;padding:4px ${small ? "12px" : "4px"};gap:${small ? 8 : 4}px;align-items:center;justify-content:${small ? "flex-start" : "center"};flex-direction:${small ? "row" : "column"}`;
      const ch = chipsOf(c);
      const heading = c.type === "heading" || (CHIPS_T.has(c.type) && ch.length === 1 && ch[0] && ((ch[0].tap_action || {}).action === "none"));   // a section / group heading: its text only
      if (!heading || iconOnly) box.append(icon);
      if (!iconOnly) {   // small boxes: the icon only (the name is the title / aria-label)
        const txt = (t, css) => { const e = document.createElement("span"); e.textContent = t; e.style.cssText = "max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" + css; return e; };
        const words = document.createElement("div"); words.style.cssText = `display:flex;flex-direction:column;min-width:0;max-width:100%;align-items:${small ? "flex-start" : "center"}`;
        words.append(txt(name, heading ? `font-size:${h < 24 ? 12 : 14}px;font-weight:600;line-height:${Math.max(12, Math.min(20, Math.round(h) - 4))}px` : "font-size:13px;font-weight:500"));
        if (p.note || (!heading && h >= 56 && (!w || w >= 120))) words.append(txt(p.note || kind, "font-size:11px;opacity:.6"));
        box.append(words);
        if (heading) { box.style.padding = "0 14px"; box.style.flexDirection = "row"; box.style.justifyContent = "flex-start"; box.style.alignItems = "center"; words.style.alignItems = "flex-start"; }   // a heading: its text centred in the box height, left with a little room
      }
      if ((CHIPS_T.has(c.type) || (c.type === "custom:bubble-card" && c.card_type === "sub-buttons")) && !heading && ch.length && !iconOnly) {   // a chips row (scenes, ...): every chip as a small pill with its icon and name, not just the first
        const row = document.createElement("div"); row.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;align-items:center;align-content:center;height:100%;box-sizing:border-box;padding:4px 8px;overflow:hidden";
        for (const x of ch) {
          if (!x) continue; const e = typeof x.entity === "string" ? x.entity : "", so = e && hs && hs.states ? hs.states[e] : null;
          const nm = phLit(x.content) || phLit(x.name) || (so && so.attributes && so.attributes.friendly_name) || e || (x.icon ? String(x.icon).split(":")[1] : "") || phKind(x);
          const pill = document.createElement("span"); pill.style.cssText = "display:inline-flex;align-items:center;gap:4px;max-width:100%;min-height:28px;box-sizing:border-box;padding:0 10px 0 6px;border-radius:14px;background:var(--secondary-background-color,rgba(127,127,127,.2));font-size:13px;font-weight:500";
          const ic = document.createElement("ha-icon"); ic.icon = phIcon(x) || (/^[a-z0-9-]+:[a-z0-9-]+$/.test(x.icon || "") ? x.icon : "mdi:checkbox-blank-circle-outline"); ic.style.cssText = "--mdc-icon-size:18px;flex:none;opacity:.8";
          const t = document.createElement("span"); t.textContent = nm; t.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
          pill.append(ic, t); row.append(pill);
        }
        this.replaceChildren(row); return;
      }
      if (car) { box._config = p.slide || null; this._slides = [{ el: box, option: p.option }]; this._cur = 0; }   // the editor's visiblePlayer() reads these
      this.replaceChildren(box);
    }
  });

  function walk(root, visit, max = 20000) {   // depth-first through light DOM + shadow roots
    const stack = [root]; let n = 0;
    while (stack.length && n++ < max) {
      const node = stack.pop();
      if (!node) continue;
      if (visit(node) === false) continue;
      const kids = [];
      if (node.shadowRoot) kids.push(node.shadowRoot);
      for (const c of node.children || []) kids.push(c);
      for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
    }
  }

  async function info(force) {
    const h = hass();
    if (!h || !h.user) return null;
    if (S.info && S.edit && dr().length) return S.info;   // an open draft: the page and the local lists are ahead of the server
    if (!force && S.info && (S.edit || Date.now() - S.infoAt < 60000)) return S.info;   // in edit mode the edits refresh it themselves (info(true)): no minute refetch
    try { S.info = await h.callWS({ type: "yadash/edit/info" }); S.infoAt = Date.now(); } catch (e) { /* a failed call keeps the last good info: editing never ends because of one error */ }
    return S.info;
  }
  const otherTab = () => { const v = location.pathname.split("/")[2]; return !!v && v !== "home" && v !== "0"; };   // a dashboard tab other than the main Home tab (the domain tabs): no edit mode there, its cards stay as they are
  const onDashboard = () => !!(S.info && S.info.managed && location.pathname.split("/")[1] === S.info.url_path);

  async function label(step, name, kind = "data") {
    const h = hass();
    if (!S.localize) { S.locP = S.locP || h.loadBackendTranslation("options", "yadash").then((l) => l, () => h.localize); S.localize = await S.locP; }   // one load, however many labels ask at once
    return S.localize(`component.yadash.options.step.${step}.${kind}.${name}`) || (kind === "data" ? humanize(name) : "");
  }
  const humanize = (k) => { const s = String(k).replace(/_/g, " ").trim(); return s.charAt(0).toUpperCase() + s.slice(1); };   // a field without a label never shows its raw option key (home_auto -> "Home auto"); tests/test_yadash_texts.py checks that every key has one

  // ---------- styles + cog button ----------
  const css = `
    .hd-cog{position:fixed;right:16px;bottom:calc(env(safe-area-inset-bottom,0px) + 16px);z-index:2147483001;width:44px;height:44px;border-radius:50%;border:1px solid transparent;background:transparent;color:var(--primary-text-color);display:flex;align-items:center;justify-content:center;cursor:pointer;opacity:var(--glass-cog-dim,var(--hd-cog-dim,.18));pointer-events:auto;transition:opacity .6s ease,background .6s ease;transform:translateZ(0);will-change:opacity;backdrop-filter:blur(0px);-webkit-backdrop-filter:blur(0px)}   /* own layer: Safari did not repaint the lit state until the mouse left again (measured 2026-12-11: class show, opacity .9, drawn dim). The blur is always there (0 px at rest), so lighting up never adds a blur layer */
    .hd-cog.show{opacity:.9;border-color:transparent;background:var(--glass-button-sheen,none),var(--glass-button-fill,rgba(30,32,38,.45));box-shadow:var(--glass-button-rim,inset 0 0 0 1px rgba(255,255,255,.14));color:var(--glass-button-text,var(--primary-text-color));backdrop-filter:var(--yadash-lite-blur,blur(12px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(12px));transition:opacity .2s ease,background .2s ease}.hd-cog.on{background:var(--primary-color);color:var(--text-primary-color,#fff)}
    /* while dragging, our covers, outlines and handles step aside: they sit on top of the cards and stay put, so the preview (cards moving
       underneath) would look like nothing moved; the ghost and the drop slot show the drag */
    body.hd-dragging .hd-strip,body.hd-dragging .hd-resz{visibility:hidden}body.hd-dragging .hd-outline{opacity:.8;transition:opacity .12s}   /* the outlines stay (faded) while an item is dragged: the page does not look empty */
    body:has(.hd-busy[data-kind=enter]) .hd-bar{z-index:2147483049}   /* the bar stays tappable while the editor prepares (the sheet used to cover it for a few seconds) */
    .hd-ver{align-self:center;font:10px/1 sans-serif;color:#fff;opacity:.55;padding:0 6px 0 4px;white-space:nowrap;pointer-events:none;user-select:none;-webkit-user-select:none}.hd-bar.nover .hd-ver{display:none}
    .hd-bar{transition:opacity .1s ease}.hd-bar.busy{opacity:0;pointer-events:none;transition-duration:.2s}.hd-bar.top{bottom:auto}
    @media (prefers-reduced-motion:reduce){.hd-bar{transition:none}}
    @media (hover:hover){.hd-cog:hover{opacity:.9;border-color:transparent;background:var(--glass-button-sheen,none),var(--glass-button-fill,rgba(30,32,38,.45));box-shadow:var(--glass-button-rim,inset 0 0 0 1px rgba(255,255,255,.14));color:var(--glass-button-text,var(--primary-text-color));backdrop-filter:var(--yadash-lite-blur,blur(12px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(12px));transition:opacity .2s ease,background .2s ease;opacity:1}}   /* a mouse on the gear lights it by CSS alone, also when no mouse event reaches the code (Safari, 2026-12-11); not on touch screens, where :hover stays after a tap */
    .hd-cog.show:hover{opacity:1;background-image:var(--glass-hover-bg,linear-gradient(rgba(255,255,255,.16),rgba(255,255,255,.16)));box-shadow:var(--glass-hover-shadow,var(--glass-button-rim,inset 0 0 0 1px rgba(255,255,255,.3)))}   /* the icon at full strength under the pointer */
    .hd-cog-hint{position:absolute;right:calc(100% + 10px);top:50%;transform:translateY(-50%);padding:8px 12px;border-radius:12px;white-space:nowrap;font-size:13px;font-weight:500;pointer-events:none;color:var(--glass-button-text,var(--primary-text-color));background:var(--glass-button-sheen,none),var(--glass-button-fill,rgba(30,32,38,.75));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(20px));backdrop-filter:var(--yadash-lite-blur,blur(20px));box-shadow:var(--glass-button-rim,inset 0 0 0 1px rgba(255,255,255,.14)),0 6px 20px rgba(0,0,0,.35)}
    .hd-cog.away{opacity:0 !important;pointer-events:none !important;transition:opacity .2s ease}
    @media (prefers-reduced-motion:reduce){.hd-cog{transition:none}}
    .hd-layer{position:absolute;left:0;top:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:2147482990}   /* no overflow-x:clip here: Safari then clipped the whole 0-high layer (no frames). Inside the scroll host (the page, or the pop-up's scroller): the browser scrolls it with the content, no JS follows a scroll */
    .hd-dim{position:absolute;left:0;top:0;pointer-events:none}.hd-dim path{fill:rgba(0,0,0,.28)}
    .hd-outline{position:absolute;box-sizing:border-box;border:2px dashed color-mix(in srgb,var(--k) 75%,transparent);border-radius:12px;pointer-events:none;transition:background .12s,border-color .12s,transform .12s}
    .hd-x{position:absolute;top:-6px;right:-6px;width:28px;height:28px;border-radius:50%;border:1.5px solid #fff;background:rgba(30,32,38,.92);color:#fff;font:600 16px/1 sans-serif;padding:0;display:flex;align-items:center;justify-content:center;pointer-events:auto;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}.hd-x::after{content:"";position:absolute;inset:-8px}.hd-x.edge::after{right:0}.hd-outline>.hd-x{top:2px;right:2px;width:24px;height:24px;font-size:20px;line-height:22px}.hd-x:hover,.hd-x:focus-visible{background-color:#c62828}body.hd-dragging .hd-x{visibility:hidden}
    .hd-outline.hd-hdr,.hd-outline.hd-hdr.hover,.hd-outline.hd-hdr.pressed,.hd-outline.hd-hdr.lifted{border-color:transparent !important;background:transparent !important;box-shadow:none !important;animation:none !important;transform:none !important}   /* a group heading has no border of its own: hover / press / lift light up the group frame only */   /* a group heading: the group frame already shows it */
    .hd-outline.hd-narrow:not(.hd-sub)>.hd-x,.hd-group>.hd-x,.hd-outline[data-kind="talk"]>.hd-x,.hd-outline.hd-sub>.hd-x,.hd-outline.hd-merged>.hd-x,.hd-outline.hd-pill>.hd-x{background-color:rgba(30,32,38,.92);background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 2.5l7 7m0-7l-7 7' stroke='%23fff' stroke-width='1.8' stroke-linecap='round' fill='none'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:center;background-size:11px 11px;border:1.5px solid #fff;color:transparent;font-size:0 !important;line-height:0 !important}.hd-outline.hd-narrow:not(.hd-sub)>.hd-x:hover,.hd-group>.hd-x:hover,.hd-outline[data-kind="talk"]>.hd-x:hover,.hd-outline.hd-sub>.hd-x:hover,.hd-outline.hd-merged>.hd-x:hover{background-color:#c62828}   /* the circled chip only on the small top tiles, the group frames, the assist button and the talk bar; every other tile has the plain x */
    .hd-outline.hd-narrow:not(.hd-sub)>.hd-x{top:-10px;right:-10px;width:22px;height:22px;font-size:17px;line-height:20px}
    .hd-outline.hd-narrow:not(.hd-sub)>.hd-x::after{inset:0}   /* a small tile (the Home top tiles): the x is hit only on itself, not 8 px around it (that covered most of the tile: a tap meant to open it hid it) */
    .hd-group>.hd-x,.hd-outline[data-kind="talk"]>.hd-x{top:-14px;right:-14px;width:26px;height:26px;font-size:15px}   /* the hide chip of a group / floor frame and of the talk bar: round, centred ON the frame's top right corner (the border is 2 px: the chip centre is 1 px inside the outer edge); position() shifts it left where the corner is at the screen edge (hit area 42 px with the ::after) */
    /* HIDE x (owner decision 2026-12-08, do not change without asking): the hide x of an item (a room tile, a card, a section card, a small top tile) is the round chip (dark disc, white rim, red on hover/focus) inside the top-right corner of its outline, on every tile size.
       Round chips (white ring) sit ON the top right corner of a group / floor frame and of the talk bar (shifted left at the screen edge, never clipped), and on the assist chip and the chips next to the talk bar (.hd-sub / .hd-merged). No two x chips may overlap (position() nudges the item's own x down below a group chip). */
    .hd-outline:not(.hd-sub):not(.hd-merged):not(.hd-pill):not([data-kind="talk"])>.hd-x{top:2px;right:2px;width:24px;height:24px;border:1.5px solid #fff;border-radius:50%;background-color:rgba(30,32,38,.92);background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 2.5l7 7m0-7l-7 7' stroke='%23fff' stroke-width='1.8' stroke-linecap='round' fill='none'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:center;background-size:11px 11px;color:transparent;font-size:0;line-height:0;box-shadow:none;text-shadow:none;filter:none}   /* every item's x is the round chip (dark disc, white rim) as on the talk bar, inside the top right corner of its outline; same size and tap area as the old bare x */
    .hd-outline:not(.hd-in):not(.hd-sub):not(.hd-merged):not(.hd-pill):not([data-kind="talk"])>.hd-x{top:-10px;right:-10px}.hd-outline:not(.hd-in):not(.hd-sub):not(.hd-merged):not(.hd-pill):not([data-kind="talk"])>.hd-x.edge{right:-6px}   /* an item outside a group (owner 2026-12-08): the chip sits ON its top right corner, as on the small top tiles and the Announce field, 6 px in at the screen edge; inside a group (hd-in) it stays inside the corner */
    .hd-outline:not(.hd-sub):not(.hd-merged):not(.hd-pill):not([data-kind="talk"])>.hd-x:hover,.hd-outline:not(.hd-sub):not(.hd-merged):not(.hd-pill):not([data-kind="talk"])>.hd-x:focus-visible{background-color:#c62828}
    .hd-outline.hd-sub,.hd-outline.hd-sub.hover,.hd-outline.hd-sub.pressed{border:0 !important;background:none !important;box-shadow:none !important;outline:none !important;animation:none !important}.hd-outline.hd-sub::before,.hd-outline.hd-sub::after{display:none !important}
    .hd-outline.hd-merged::after{content:"";position:absolute;top:2px;bottom:2px;left:var(--hd-div);border-left:1px dashed var(--k);pointer-events:none;opacity:.8}.hd-outline.hd-sub>.hd-resz{display:none}.hd-outline.hd-sub>.hd-x{left:-8px;right:auto;top:-8px;width:22px;height:22px;font-size:17px;line-height:20px}.hd-outline.hd-merged>.hd-x{top:-10px;right:-10px;width:22px;height:22px;font-size:17px;line-height:20px}   /* the assist button's own hide chip: at ITS top left corner, away from the talk field's chip and the mic */   /* the assist button inside the talk field's outline: no frame and no chip of its own */
    .hd-outline.hover{background:rgba(255,152,0,.15);box-shadow:0 0 0 2px rgba(255,152,0,.5),0 0 8px rgba(255,152,0,.4)}   /* hover: a soft orange glow over the whole tile */
    @keyframes hd-fill{from{background:color-mix(in srgb,var(--k) 6%,transparent)}to{background:color-mix(in srgb,var(--k) 55%,transparent)}}
    .hd-outline.pressed{animation:hd-fill .35s linear forwards}
    .hd-outline.lifted{border-style:solid;border-width:3px;background:color-mix(in srgb,var(--k) 30%,transparent);box-shadow:0 0 0 4px color-mix(in srgb,var(--k) 35%,transparent),0 8px 24px rgba(0,0,0,.45);transform:scale(1.03);animation:none}
    .hd-outline:focus-visible{outline:3px solid #fff;outline-offset:2px}
    .hd-mask{position:absolute;isolation:isolate;transform:translateZ(0);box-sizing:border-box;border-radius:12px;background:#1c1e24;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:4px;pointer-events:none;--mdc-icon-size:28px;overflow:hidden}
    .hd-mask span{font-size:13px;font-weight:500;line-height:1.15;max-width:100%;text-align:center;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow-wrap:anywhere}   /* a long name takes two lines before it is cut */
    .hd-mask.small{flex-direction:row;gap:8px;--mdc-icon-size:22px;justify-content:flex-start;padding-left:12px}.hd-mask.small span{font-size:13px;max-width:calc(100% - 34px)}
    .hd-mask.narrow{--mdc-icon-size:20px;gap:1px;padding:2px 3px}.hd-mask.narrow span{font-size:11px}   /* a low, narrow tile (the Home top tiles): icon above the name, the name over two lines */
    .hd-mask.hd-mchips{flex-direction:row;flex-wrap:wrap;align-content:center;justify-content:center;gap:6px 8px;padding:16px 10px 8px;--mdc-icon-size:18px}   /* a chips row: the chips side by side (wrapping), clear of the label pill on the top edge */
    .hd-mchip{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:3px 8px;border-radius:14px;background:rgba(255,255,255,.1);font-size:12px;font-weight:500;line-height:1.1;min-width:0}.hd-mchip span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block;-webkit-line-clamp:unset;max-width:none}
    .hd-mask.tiny{--mdc-icon-size:20px;gap:0}.hd-mask.tiny span{font-size:9px;max-width:100%}
    .hd-outline.hd-pill>.hd-x{top:-10px;right:-10px;left:auto;width:22px;height:22px;font-size:17px;line-height:20px}.hd-mask.hd-iconly span{display:none}.hd-outline.hd-pill.hd-outer>.hd-x{left:-10px;right:auto}
    body.hd-lifted,body.hd-lifted *{user-select:none !important;-webkit-user-select:none !important;-webkit-touch-callout:none !important}
    .hd-outline.pressed{animation:none;background:rgba(255,152,0,.26);box-shadow:0 0 0 3px rgba(255,152,0,.7),0 0 12px rgba(255,152,0,.55)}
    .hd-resz{position:absolute;width:44px;height:44px;display:flex;align-items:center;justify-content:center;pointer-events:auto;cursor:ew-resize;background:none;border:0;padding:0;margin:0;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-user-drag:none;-webkit-tap-highlight-color:transparent}
    .hd-resz{align-items:flex-end;justify-content:flex-end}
    .hd-resz>svg{width:16px;height:16px;margin:0;fill:none;stroke:#fff;stroke-width:1.7;stroke-linecap:round;opacity:.55;filter:drop-shadow(0 0 1.5px rgba(0,0,0,.7))}
    .hd-resz.s>svg{width:14px;height:14px}
    .hd-resz:hover>svg,.hd-resz:focus-visible>svg,.hd-resz:active>svg,body.hd-resizing .hd-resz>svg{opacity:1}
    .hd-resz.c{cursor:nwse-resize}
    .hd-size{position:fixed;z-index:2147483010;pointer-events:none;box-sizing:border-box;border:2px dashed #fff;border-radius:12px;background:rgba(255,255,255,.1)}
    .hd-size b{position:absolute;left:6px;bottom:6px;max-width:calc(100% - 12px);padding:3px 8px;border-radius:10px;background:rgba(30,32,38,.92);color:#fff;font-size:12px;font-weight:500}
    body.hd-resizing,body.hd-resizing *{cursor:ew-resize !important;user-select:none !important;-webkit-user-select:none !important}
    .hd-hint{position:fixed;z-index:2147483047;pointer-events:none;max-width:260px;padding:9px 14px;border-radius:14px;background:rgba(30,32,38,.94);color:#fff;font-size:14px;line-height:1.35;box-shadow:0 2px 10px rgba(0,0,0,.45);opacity:0;transition:opacity .15s ease;text-align:center}
    .hd-hint.on{opacity:1}
    @media (prefers-reduced-motion:reduce){.hd-hint{transition:none}}
    .hd-strip{position:absolute;z-index:2147482995;display:flex;align-items:center;gap:2px;height:24px;padding:0 10px 0 4px;border-radius:12px;background:var(--k,#26a69a);color:#fff;font-size:12px;font-weight:500;box-shadow:0 1px 5px rgba(0,0,0,.5);pointer-events:auto;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;--mdc-icon-size:16px;white-space:nowrap}
    .hd-strip.lifted,.hd-strip.pressed{outline:3px solid #fff}
    .hd-ghost{position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;border:3px solid var(--k);border-radius:12px;background:color-mix(in srgb,var(--k) 38%,rgba(28,30,36,.92));box-shadow:0 14px 34px rgba(0,0,0,.6),0 0 0 4px color-mix(in srgb,var(--k) 40%,transparent);transform:scale(1.04);opacity:.96;display:flex;align-items:center;justify-content:center;color:#fff;font-size:14px;font-weight:500;overflow:hidden}
    .hd-ghost.clip{-webkit-mask-image:linear-gradient(#000 78%,transparent);mask-image:linear-gradient(#000 78%,transparent)}
    .hd-ghost.no{--k:#f44336 !important}
    body.hd-dragging .hd-outline.lifted{visibility:hidden!important}
    .hd-drop.hd-slot{border:3px dashed #fff;background:rgba(79,195,247,.38);box-shadow:0 0 0 2px rgba(0,0,0,.55),0 0 14px rgba(79,195,247,.8)}
    .hd-grphl.hd-hg{border:3px dashed var(--hd-acc,#4fc3f7);background:rgba(79,195,247,.18)}
    .hd-grphl{position:fixed;z-index:2147483004;pointer-events:none;box-sizing:border-box;border:2px solid var(--hd-acc,#4fc3f7);border-radius:12px;background:rgba(79,195,247,.10)}
    .hd-ghost.landed{transform:none !important;box-shadow:none;opacity:.55;border-style:dashed;transition:all .15s ease}
    .hd-drop{position:fixed;z-index:2147483005;pointer-events:none;box-sizing:border-box;border:2px dashed #fff;border-radius:12px;background:rgba(255,255,255,.12)}
    body.hd-dragging,body.hd-dragging *{cursor:grabbing !important;user-select:none !important;-webkit-user-select:none !important}
    body.hd-dragging.no,body.hd-dragging.no *{cursor:not-allowed !important}
    .hd-coach{position:fixed;z-index:2147483045;padding:10px 16px;border-radius:14px;background:#fff;color:#222;font-size:14px;line-height:1.5;box-shadow:0 3px 14px rgba(0,0,0,.45);pointer-events:none}
    .hd-toast{position:fixed;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 16px);z-index:2147483050;padding:10px 16px;border-radius:20px;
      background:rgba(30,32,38,.85);backdrop-filter:var(--yadash-lite-blur,blur(12px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(12px));color:#fff;font-size:14px;pointer-events:none;transition:opacity .4s}
    dialog-form{visibility:visible}   /* HA's own window behind "Add" of a list field: the page under our dialog is hidden, that one must not be */
    .hd-toast.hd-undo{pointer-events:auto;z-index:2147483646}   /* above the dialogs (2147483100) and clickable: .hd-toast itself ignores the pointer */
    .hd-loading{display:flex;justify-content:center;padding:28px 0}.hd-spin{width:28px;height:28px;border-radius:50%;border:3px solid var(--divider-color,#555);
      border-top-color:var(--primary-color);animation:hdspin .8s linear infinite}@keyframes hdspin{to{transform:rotate(360deg)}}
    body.hd-typing .hd-cog,body.hd-typing .hd-cog-zone,body.hd-kb .hd-cog,body.hd-kb .hd-cog-zone{display:none !important}
    body:has(> #yadash-switch-cover) .hd-cog,body:has(> #yadash-switch-cover) .hd-cog-zone{display:none !important}   /* the startup screen (yadash-switch.js) is up: no gear over it */
    html:not([data-yadash-edit]) body.hd-remote .hd-cog,html:not([data-yadash-edit]) body.hd-remote .hd-cog-zone{display:none !important}   /* a remote on screen (the remote cards set hd-remote while visible): no gear over its buttons, so the remote needs no room under it (the build number next to it goes too); edit mode has its own bar */
    .hd-busy{position:fixed;inset:0;z-index:2147483048;background:rgba(17,18,22,.94);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;font-size:15px;touch-action:none;-webkit-user-select:none;user-select:none}
    .hd-busy[data-kind="save"]{z-index:2147483051;background:rgba(17,18,22,.55);font-size:18px;font-weight:500}   /* Done: lighter, the dashboard stays visible behind it; over the edit bar and the hints, so nothing can be tapped while it saves */
    @media (prefers-reduced-motion:reduce){.hd-busy .hd-spin{animation:none;border-style:dotted}}
    .hd-saving{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 80px);z-index:2147483049;display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:18px;background:rgba(30,32,38,.95);color:#fff;font-size:14px;pointer-events:none}
    .hd-saving .hd-spin{width:14px;height:14px;border-width:2px}
    .hd-dbg{pointer-events:none;position:fixed;left:8px;right:8px;top:calc(env(safe-area-inset-top,0px) + 8px);max-height:32vh;overflow:auto;z-index:2147483046;background:rgba(0,0,0,.88);color:#cfe;border-radius:10px;padding:6px 8px;font:11px/1.35 monospace}
    .hd-dbg pre,.hd-dbg .hd-btn{pointer-events:auto}.hd-dbg pre{margin:4px 0 0;white-space:pre-wrap;word-break:break-all;-webkit-user-select:text;user-select:text}.hd-dbg .hd-btn{float:right;padding:2px 10px;min-height:0}
    .hd-cg{position:absolute;pointer-events:none;box-sizing:border-box;border:2px solid #4fa3ff;border-radius:18px;background:rgba(79,163,255,.06);z-index:2147482991}   /* a group of a car pop-up (Car, Charging): one blue frame, its name and its own cog */
    .hd-cg>span{position:absolute;top:-12px;left:14px;background:#4fa3ff;color:#fff;font:600 12px/1 sans-serif;padding:5px 10px;border-radius:12px;white-space:nowrap}
    .hd-cgb{position:absolute;top:-17px;right:40px;width:32px;height:32px;border:0;border-radius:50%;background:#4fa3ff;color:#fff;padding:0;display:flex;align-items:center;justify-content:center;cursor:pointer;pointer-events:auto;box-shadow:0 2px 6px rgba(0,0,0,.4);--mdc-icon-size:18px}
    body.hd-dragging .hd-cg{visibility:hidden}
    .hd-group{position:absolute;pointer-events:none;box-sizing:border-box;border:2px dashed var(--k);border-radius:16px;opacity:.75;z-index:2147482992}
    .hd-layer.hd-lt .hd-group{opacity:1;border-width:3px;border-color:color-mix(in srgb,var(--k) 70%,#000)}   /* light mode: the frame's dashed line was hard to see on the light page (owner 2026-12-08): full strength, darker, thicker; dark mode unchanged */
    .hd-group.on{opacity:1;background:rgba(255,152,0,.13);box-shadow:0 0 0 2px rgba(255,152,0,.5),0 0 10px rgba(255,152,0,.45)}   /* hover / press of a group: one soft orange glow over the whole group (heading and tiles included) */
    .hd-outline.pressed~.hd-group.on,.hd-group.on.pressed{background:rgba(255,152,0,.24)}
    .hd-tint{display:none !important;position:fixed;pointer-events:none;box-sizing:border-box;border-radius:12px;border:2px solid var(--k)}.hd-tint::before{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--k);opacity:.22}
    body.hd-dragging .hd-tint{visibility:hidden}body.hd-dragging .hd-group{visibility:hidden}
    .hd-bar .hd-btn{display:inline-flex;align-items:center;gap:6px;--mdc-icon-size:18px}
    .hd-bar{position:fixed;left:calc(env(safe-area-inset-left,0px) + 8px);right:calc(env(safe-area-inset-right,0px) + 8px);bottom:calc(env(safe-area-inset-bottom,0px) + 16px);margin:0 auto;width:max-content;max-width:min(calc(100vw - 16px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px)),calc(100% - 16px - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px)));box-sizing:border-box;z-index:2147483000;display:flex;gap:6px;align-items:center;flex-wrap:nowrap;overflow:hidden;padding:6px;border-radius:24px;background:rgba(30,32,38,.8);backdrop-filter:var(--yadash-lite-blur,blur(12px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(12px));color:#fff;font-size:14px;white-space:nowrap}
    .hd-bar .hd-btn{flex:none}.hd-bar .hd-btn.primary{margin-left:auto}   /* Done: always whole, always last */
    .hd-bar.compact .hd-btn:not(.primary) .hd-lbl{display:none}.hd-bar.compact .hd-btn:not(.primary){padding-left:10px;padding-right:10px;min-width:40px;justify-content:center}.hd-bar.wrap{flex-wrap:wrap;justify-content:flex-end}
    .hd-btn{border:0;border-radius:18px;padding:8px 14px;font:inherit;cursor:pointer;background:rgba(255,255,255,.12);color:inherit}
    .hd-btn.primary{background:var(--primary-color);color:var(--text-primary-color,#fff)}.hd-btn.warn{background:transparent;color:var(--error-color,#db4437)}
    .hd-btn:disabled{opacity:.5;cursor:default}
    .hd-modal{pointer-events:auto;position:fixed;inset:0;z-index:2147483100;background:var(--primary-background-color,#111);visibility:visible;margin:0;border:0;padding:0;width:100%;height:100%;max-width:none;max-height:none;overflow:hidden;color:inherit;display:flex;align-items:center;justify-content:center}   /* a settings dialog is solid and everything behind it is hidden (setUnder): nothing shows through */
    .hd-panel{width:min(560px,calc(100vw - 24px));max-height:calc(100dvh - 48px);display:flex;flex-direction:column;overflow:hidden;border-radius:24px;box-sizing:border-box;background:var(--ha-dialog-surface-background,var(--card-background-color,#1c1c1c));color:var(--primary-text-color);box-shadow:0 10px 40px rgba(0,0,0,.5)}
    .hd-head{display:flex;align-items:flex-start;gap:8px;padding:18px 14px 4px 22px;touch-action:none}.hd-head h2{flex:1}
    .hd-head .hd-x{top:8px;right:8px}   /* the dialog's close x: fully inside the screen */
    .hd-head .hd-x{flex:none;width:40px;height:40px;border:0;border-radius:50%;background:transparent;color:var(--primary-text-color);font-size:26px;line-height:40px;cursor:pointer}
    .hd-body{overflow:auto;flex:1;min-height:0;padding:4px 22px 8px;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
    .hd-grip{display:none;width:40px;height:4px;border-radius:2px;background:var(--divider-color,#555);margin:8px auto 0}
    .hd-modal.hd-kbopen{box-sizing:border-box;padding-top:env(safe-area-inset-top,0px)}.hd-modal.hd-kbopen .hd-panel .hd-foot{padding-bottom:12px}   /* keyboard up: no home-bar space under the buttons, and the title stays below the status bar */
    @media (max-width:600px){.hd-modal{align-items:flex-end}.hd-panel{width:100vw;max-height:min(92dvh,100%);border-radius:24px 24px 0 0}.hd-grip{display:block}}
    .hd-panel h2{margin:0 0 4px;font-size:22px;font-weight:400}.hd-panel p.hd-sub{margin:0 0 14px;color:var(--secondary-text-color);font-size:14px}
    .hd-panel .hd-foot{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;padding:12px 22px calc(12px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--divider-color);flex:none}.hd-panel .hd-foot .hd-grow{flex:1}
    .hd-panel .hd-btn{background:rgba(127,127,127,.18);color:var(--primary-text-color)}.hd-panel .hd-btn.primary{background:var(--primary-color);color:var(--text-primary-color,#fff)}
    .hd-panel .hd-btn.warn{background:transparent;color:var(--error-color,#db4437)}
    .hd-panel .hd-btn.link{background:transparent;color:var(--primary-color);font-weight:500}.hd-panel .hd-btn.link:active,.hd-panel .hd-btn.link:focus-visible{background:color-mix(in srgb,var(--primary-color) 14%,transparent)}@media (hover:hover){.hd-panel .hd-btn.link:hover{background:color-mix(in srgb,var(--primary-color) 14%,transparent)}}   /* like Home Assistant's "Show code editor" */
    .hd-panel details{margin-top:12px;border-top:1px solid var(--divider-color);padding-top:8px}.hd-panel summary{cursor:pointer;padding:6px 0;font-weight:500}
    .hd-cards .row span.hd-drag,.hd-drag{flex:none;display:inline-flex;align-items:center;padding:6px 4px;margin-left:-4px;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;opacity:.75;border-radius:8px}
    .hd-drag:hover,.hd-drag:focus-visible{opacity:1;background:var(--secondary-background-color)}.hd-drag:active{cursor:grabbing}
    .hd-sort{position:relative}.hd-sort .row{transition:transform .15s}.hd-sort .row.dragging{transition:none;z-index:3;position:relative;background:var(--card-background-color,#1c1c1c);box-shadow:0 6px 18px rgba(0,0,0,.45);border-radius:8px}
    .hd-ph{position:absolute;left:0;right:0;box-sizing:border-box;border:2px dashed var(--primary-color);border-radius:8px;pointer-events:none}
    .hd-cards{margin-top:12px}.hd-cards .row{display:flex;align-items:center;gap:6px;padding:6px 0;border-bottom:1px solid var(--divider-color)}
    .hd-chips{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 6px}.hd-chip{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--divider-color);border-radius:16px;padding:0 4px 0 10px;min-height:32px;font-size:13px;--mdc-icon-size:18px;background:transparent;color:var(--secondary-text-color)}
    .hd-chip:not(.on){border-style:dashed;opacity:.6}.hd-chip .hd-tick{--mdc-icon-size:16px;color:var(--primary-color)}.hd-chip.on{background:color-mix(in srgb,var(--primary-color) 18%,transparent);border-color:var(--primary-color);color:var(--primary-text-color)}.hd-chip button{border:0;background:transparent;color:inherit;font:inherit;cursor:pointer;padding:4px;display:inline-flex;align-items:center;gap:4px;border-radius:12px}
    .hd-cards .row span{flex:1}.hd-search{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid var(--divider-color);
      background:transparent;color:inherit;font:inherit;margin-bottom:8px}
    .hd-search:focus{outline:none;border-color:var(--primary-color,#03a9f4);box-shadow:inset 0 0 0 1px var(--primary-color,#03a9f4)}   /* the focus ring sits inside the field: the scrolling body would clip one outside it */
    .hd-types{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;max-height:50vh;overflow:auto}
    .hd-types button{text-align:left}.hd-preview{pointer-events:none;margin-top:12px;padding:8px;border-radius:12px;border:1px dashed var(--divider-color)}
    .hd-error{color:var(--error-color,#db4437);margin-top:8px}`;
  function kbFit() {   // the open dialog: only the part of the screen above the keyboard
    const v = window.visualViewport, m = S.dialog; if (!v || !m || !m.isConnected) return;
    const kb = v.height < innerHeight - 1 || v.offsetTop > 0;
    m.style.top = kb ? v.offsetTop + "px" : ""; m.style.height = kb ? v.height + "px" : ""; m.style.bottom = kb ? "auto" : ""; m.classList.toggle("hd-kbopen", kb);
  }
  function dialogHost() {   // inside <home-assistant>: its context (translations for the selectors) reaches the form
    const root = ha() && ha().shadowRoot;
    if (!root) return document.body;
    if (!root.getElementById("hd-edit-style")) root.append(el("style", { id: "hd-edit-style" }, css));
    return root;
  }
  // The edit cog is always there but subtle (COG_DIM); it lights up for the first COG_INTRO_MS after the dashboard opens (or is shown again),
  // with the mouse near it (COG_NEAR px), and while it is pressed or focused. Hidden in edit mode.
  const COG_DIM = 0.18, COG_INTRO_MS = 2000, COG_NEAR = 80;
  let cogT = 0, cogNear = false, cogPress = false;
  const cogEl = () => document.querySelector(".hd-cog");
  function cogLit() { const cog = cogEl(); if (!cog) return; const on = cogNear || cogPress || cog.matches(":focus-visible") || Date.now() < (S.cogIntro || 0); if (cog.classList.contains("show") !== on) { cog.classList.toggle("show", on); cog.style.outline = "0 solid transparent"; void cog.offsetWidth; cog.style.outline = ""; } }   // the outline flip + layout read: Safari paints the change at once
  function cogIntro() { S.cogIntro = Date.now() + COG_INTRO_MS; cogLit(); clearTimeout(cogT); cogT = setTimeout(cogLit, COG_INTRO_MS + 20); }
  // the first press only lights the cog (2 s) with a hint; a second press in that time opens edit mode (owner 2026-12-09/10: no settings by accident, also when it was lit)
  function cogClick() {
    const cog = cogEl(); S.cogWasLit = null;
    if (S.edit || !cog || Date.now() < (S.cogArmed || 0)) { S.cogArmed = 0; cogHint(null); return setEdit(!S.edit); }   // a second press within 2 s opens (also when the cog was lit: owner 2026-12-10, always a double press); in edit mode one press closes
    S.cogArmed = Date.now() + COG_INTRO_MS; cogIntro(); cogHint((S.cogTouch ? "Tap" : "Click") + " again to open settings");
  }
  function cogHint(text) {
    const cog = cogEl(); if (!cog) return; let m = cog.querySelector(".hd-cog-hint"); clearTimeout(S.cogHintT);
    if (!text) { if (m) m.remove(); return; }
    if (!m) { m = el("div", { class: "hd-cog-hint" }); cog.append(m); } m.textContent = text;
    S.cogHintT = setTimeout(() => m.remove(), COG_INTRO_MS);
  }
  function cogWatch(cog) {
    cog.style.setProperty("--hd-cog-dim", String(COG_DIM));
    cog.addEventListener("pointerdown", (e) => { S.cogWasLit = cog.classList.contains("show"); S.cogTouch = e.pointerType !== "mouse"; if (S.cogTouch) return; cogPress = true; cogLit(); });   // touch: no change on the press itself (iOS drops the tap when a touch changes the look before the click); the click lights it
    for (const t of ["pointerup", "pointercancel", "pointerleave"]) cog.addEventListener(t, () => { cogPress = false; cogLit(); });
    cog.addEventListener("focus", cogLit); cog.addEventListener("blur", cogLit);
    cog.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && !cogNear) { cogNear = true; cogLit(); } });   // the mouse on the cog always lights it, also when no move event came (the page moved under a still mouse, 2026-12-11)
    cog.addEventListener("mouseover", () => { if (!S.cogTouch && !cogNear && matchMedia("(hover:hover)").matches) { cogNear = true; cogLit(); } });
    cogIntro();
  }
  for (const t of ["pointerup", "pointercancel"]) window.addEventListener(t, () => { if (cogPress) { cogPress = false; cogLit(); } }, true);   // a press that ends off the cog (it was hidden by edit mode) must not keep it lit
  window.addEventListener("pointermove", (e) => {   // a mouse near the cog lights it (not a touch: a tap left "near" set on phones)
    if (e.pointerType !== "mouse") return;
    const cog = cogEl(); if (!cog) return; const r = cog.getBoundingClientRect(); if (!r.width) { cogNear = false; return; }   // hidden (edit mode): the mouse left it, so it is dim again when it shows after Done
    const near = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) < COG_NEAR;
    if (near !== cogNear) { cogNear = near; cogLit(); }
  }, { passive: true, capture: true });   // capture: a card or pop-up under the mouse that stops its pointer events (player, remotes) must not keep the cog dim
  window.addEventListener("location-changed", () => { if ((location.hash || "").length <= 1) cogIntro(); });   // the dashboard shown again after navigating; not when a pop-up opens (owner 2026-12-10: a lit cog opened settings on one tap)
  document.addEventListener("visibilitychange", () => { if (!document.hidden) cogIntro(); });
  // The cog fades out (.away: opacity 0, no pointer events) while something clickable of the dashboard sits under its centre (e.g. a chat card's send button).
  // Checked on events only (no timer): pop-up open/close (again after its animation), scroll end, resize, a tap. Own UI (cog, bar, dialogs) does not count.
  // <pure>
  const clickableLike = (tag, role, cursor) => /^(button|a|input|select|textarea|summary|ha-icon-button|ha-button|mwc-button|ha-switch|ha-slider)$/.test(tag) || /^(button|link|switch|slider|checkbox|tab|menuitem)$/.test(role || "") || cursor === "pointer";
  const coverFrac = (c, b) => { const a = b.width * b.height; if (!(a > 0)) return 0; const w = Math.min(c.right, b.right) - Math.max(c.left, b.left), h = Math.min(c.bottom, b.bottom) - Math.max(c.top, b.top); return w > 0 && h > 0 ? (w * h) / a : 0; };   // share of the clickable's rect that the cog covers
  // </pure>
  function stackAt(root, x, y, out, seen = new Set(), depth = 0) {   // every element under the point, recursing into shadow roots (root.elementsFromPoint of a shadow root lists the host and the outer stack again: each root and element once, depth capped)
    if (depth > 12 || seen.has(root)) return out; seen.add(root);
    for (const e of root.elementsFromPoint(x, y)) { if (seen.has(e)) continue; seen.add(e); out.push(e); if (e.shadowRoot) stackAt(e.shadowRoot, x, y, out, seen, depth + 1); }
    return out;
  }
  let cogAway = false, cogMiss = 0, cogCT = [], cogOff = [0, 0];   // cogOff: the shift that keeps the cog off a control (it never hides any more: an added card under it hid the way into edit mode)   // the verdict lives here, not on the element: re-applied whenever the element is (re)made or its class is reset
  const T0 = performance.now();
  function cogLog(line) { try { if (!dbgOn()) return; const a = ((S.dbg = S.dbg || {}).cog = S.dbg.cog || []); a.unshift(Math.round(performance.now() - T0) + "ms " + line); if (a.length > 15) a.length = 15; dbgShow(); } catch (_) { /* debug never breaks the editor */ } }
  const cogApply = (cog, why) => { try { if (cog.classList.contains("away") !== cogAway) { cog.classList.toggle("away", cogAway); cogLog("APPLY " + why + ": .away " + cogAway + " (was " + !cogAway + ")"); } } catch (_) { /* the cog never breaks editing */ } };
  function cogCheck(why) {
    const cog = cogEl(); if (!cog) return; const r = cog.getBoundingClientRect(), rs = [r.left, r.top, r.width, r.height].map(Math.round).join(",");
    const skip = !r.width ? "display:none" : document.body.classList.contains("hd-typing") ? "hd-typing" : document.body.classList.contains("hd-kb") ? "hd-kb" : "";
    if (skip) { cogLog(why + " SKIP " + skip + " rect " + rs + " away=" + cogAway); return; }   // cog display:none (typing, keyboard up: the page may be shifted): keep the last verdict
    const cover = (r) => {   // is a control of the dashboard under the cog at rect r?
    let away = false, hits = 0, top = null, bad = false, tested = 0;
      try {
        const xs = [r.left + r.width / 2, r.left + 3, r.right - 3], ys = [r.top + r.height / 2, r.top + 3, r.bottom - 3];   // the centre first: a control that covers over half of the cog always covers its centre
        const area = (b) => b.width * b.height, ownUi = (e) => e === cog || e === document.documentElement || e === document.body || (e.closest && e.closest(".hd-cog,.hd-cog-zone,.hd-bar,.hd-modal,.hd-layer,.hd-dbg"));
        for (const y of ys) for (const x of xs) { if (hits === 0 && tested === 1 || away) break; tested++; try {   // per sample point: the smallest real control (button, link, input, role) under it; a cursor:pointer wrapper only when there is none
          let best = null, bestA = 1e12, wrap = null, be = null;
          for (const e of stackAt(document, x, y, [])) {
            if (ownUi(e)) continue;
            let b = e.getBoundingClientRect(), a = area(b); if (!(a > 0)) continue;
            if (clickableLike(e.localName, e.getAttribute("role"), "")) {
              const q = e.shadowRoot && e.shadowRoot.querySelector("button,[role=button],a,input");   // a host (ha-icon-button...): the visible rect is its inner control
              if (q) { const qb = q.getBoundingClientRect(); if (area(qb) > 0 && area(qb) < a) { b = qb; a = area(qb); } }
              if (a < bestA) { best = b; bestA = a; be = e; }
            } else if (!wrap && getComputedStyle(e).cursor === "pointer") { const p = e.parentElement || (e.getRootNode() && e.getRootNode().host); if (!p || getComputedStyle(p).cursor !== "pointer") { wrap = b; be = be || e; } }
          }
          const c = best || wrap; if (c) hits++;
          const f = coverFrac(r, c || { width: 0, height: 0 });
          if (c && (!top || f > top.f)) top = { f, e: be, b: c };
          if (f > 0.5) away = true;
        } catch (err) { bad = true; cogLog(why + " ERROR " + err); } }   // one bad point must not kill the check; stop at once when the centre has no control (clearly fine) or one hit is enough
      } catch (err) { bad = true; cogLog(why + " ERROR " + err); }
      return { away, bad, hits, tested, top };
    };
    const off = cogOff, base = { left: r.left - off[0], right: r.right - off[0], top: r.top - off[1], bottom: r.bottom - off[1], width: r.width, height: r.height };   // where the cog sits without a shift
    const at = (dx, dy) => ({ left: base.left + dx, right: base.right + dx, top: base.top + dy, bottom: base.bottom + dy, width: base.width, height: base.height });
    // The cog always shows: a control under it moves it to the first free place (up the right edge, then up the left edge); none free = it stays, visible
    const left = -(base.left - 16), cands = [[0, 0]]; for (let k = 1; k <= 8; k++) cands.push([0, -64 * k]); for (let k = 0; k <= 8; k++) cands.push([left, -64 * k]);
    let pick = [0, 0], res = null;
    for (const [dx, dy] of cands) { const c = at(dx, dy); if (c.top < 60 || c.left < 0) continue; res = cover(c); if (res.bad) { pick = off; break; } if (!res.away) { pick = [dx, dy]; break; } }
    cogMiss = 0; cogAway = false;
    if (pick[0] !== off[0] || pick[1] !== off[1]) { cogOff = pick; cog.style.translate = pick[0] || pick[1] ? pick[0] + "px " + pick[1] + "px" : ""; cogLog(why + " MOVED to " + pick.join(",")); }
    const top = res && res.top, hits = res ? res.hits : 0, tested = res ? res.tested : 0;
    try { if (dbgOn()) cogLog(why + " rect " + rs + " hits " + hits + "/" + tested + " best " + (top ? top.e.localName + (top.e.id ? "#" + top.e.id : "") + (top.e.className && top.e.className.baseVal === undefined ? "." + String(top.e.className).trim().replace(/\s+/g, ".") : "") + " [" + [top.b.left, top.b.top, top.b.width, top.b.height].map(Math.round).join(",") + "] cover " + top.f.toFixed(2) : "-") + " " + (away ? "HIT" : "miss") + " miss#" + cogMiss + " -> away=" + cogAway); } catch (_) {}
    cogApply(cog, "check " + why);
  }
  const cogSoon = (ms, why, settle) => { cogCT.forEach(clearTimeout); cogCT = [setTimeout(() => { cogCheck(why); if (cogAway || settle) cogCT.push(setTimeout(() => cogCheck(why + "#2"), settle ? (ms === 80 ? 720 : 700) : 500)); if (settle) cogCT.push(setTimeout(() => cogCheck(why + "#3"), ms === 80 ? 1920 : 1600)); }, ms)]; };   // a pop-up: 0.08, 0.8 and 2 s; #3: the first pop-up after a reload loads its cards and slides in slower   // one debounced check (scroll end, tap, focus...); a second only to confirm that the cog may come back, or after a pop-up animation ("settle"). No periodic tick.
  for (const t of ["scroll", "wheel", "touchend"]) window.addEventListener(t, () => cogSoon(200, t), { capture: true, passive: true });
  for (const t of ["resize", "orientationchange", "click"]) window.addEventListener(t, () => cogSoon(t === "click" ? 450 : 200, t), { capture: true, passive: true });
  for (const t of ["hashchange", "popstate", "location-changed"]) window.addEventListener(t, () => cogSoon(80, t, true));   // again once the pop-up animation has ended
  setTimeout(() => cogCheck("load"), 1500);
  for (const t of ["show-dialog", "dialog-closed", "opened", "closed"]) window.addEventListener(t, () => cogSoon(300, t, true), { capture: true, passive: true });   // an HA dialog (the Assistant chat) opening or closing: no hash change, and its content lays out after the animation
  for (const t of ["focusin", "focusout"]) document.addEventListener(t, () => cogSoon(600, t), true);   // the keyboard closing (the page shifts back) must re-judge, not keep a verdict taken while shifted
  if (window.visualViewport) visualViewport.addEventListener("resize", () => cogSoon(600, "visualViewport"));
  setTimeout(() => { if (dbgOn()) new MutationObserver((ms) => { for (const m of ms) if (m.target === document.body) { const c = document.body.classList; cogLog("body class typing=" + c.contains("hd-typing") + " kb=" + c.contains("hd-kb")); } else cogLog("cog " + m.attributeName + " changed: class='" + m.target.className + "' display='" + m.target.style.display + "'"); }).observe(document.body, { attributes: true, attributeFilter: ["class"] }) }, 0);
  let barT = 0;
  const BAR_HIDE_PX = 30, BAR_SLOW = 0.08, BAR_BACK_MS = 120;   // hide after 30 px of real movement; back 120 ms after it stops, or at once when it slows under 0.08 px/ms (80 px/s: the tail of a fling, never while a finger is down)
  const busyBar = (ms = 250) => { if (!S.edit) return; const b = document.querySelector(".hd-bar"); if (!b) return; b.classList.add("busy"); clearTimeout(barT); barT = setTimeout(() => { if (!G) b.classList.remove("busy"); else busyBar(); }, ms); };   // the bar steps aside while the page moves or an item is held
  const barBack = () => { if (G) return; const b = document.querySelector(".hd-bar"); if (b && b.classList.contains("busy")) { clearTimeout(barT); b.classList.remove("busy"); } };
  const barMv = {}, barPos = new WeakMap(); let barTouch = null;
  const barMove = (kind, d) => {   // d: px moved by this event; each kind (scroll, wheel, touch) counts apart, so one gesture is not counted twice
    if (!S.edit || G) return;
    const now = performance.now(), m = barMv[kind] || (barMv[kind] = { acc: 0, t: 0 }), dt = now - m.t; m.t = now;
    if (dt > BAR_BACK_MS) { m.acc = 0; if (!d) return; }   // a new movement starts from zero
    else if (!barTouch && d / Math.max(dt, 8) < BAR_SLOW) { m.acc = 0; barBack(); return; }   // slow creep or a fling's tail: counts as stopped
    m.acc += d; if (m.acc >= BAR_HIDE_PX) busyBar(BAR_BACK_MS);
  };
  window.addEventListener("scroll", (e) => { const t = e.target, n = t === document || t === window ? document.scrollingElement : t; if (!n) return; const x = n.scrollLeft, y = n.scrollTop, p = barPos.get(n); barPos.set(n, { x, y }); barMove("scroll", p ? Math.abs(x - p.x) + Math.abs(y - p.y) : 0); }, { capture: true, passive: true });
  window.addEventListener("wheel", (e) => barMove("wheel", (Math.abs(e.deltaX) + Math.abs(e.deltaY)) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1)), { capture: true, passive: true });
  window.addEventListener("touchstart", (e) => { const t = e.touches[0]; barTouch = t ? { x: t.clientX, y: t.clientY } : null; }, { capture: true, passive: true });
  for (const t of ["touchend", "touchcancel"]) window.addEventListener(t, (e) => { if (!e.touches.length) barTouch = null; }, { capture: true, passive: true });
  window.addEventListener("touchmove", (e) => { const t = e.touches[0]; if (!t) return; const p = barTouch; barTouch = { x: t.clientX, y: t.clientY }; barMove("touch", p ? Math.abs(t.clientX - p.x) + Math.abs(t.clientY - p.y) : 0); }, { capture: true, passive: true });   // scroll does not cross shadow roots: the wheel and the touch show it too
  // The cog steps aside while typing (a text field has focus: the on-screen keyboard is up), also inside shadow DOM; visualViewport as a fallback
  const typing = (n) => !!n && n.nodeType === 1 && (n.isContentEditable || n.localName === "textarea" || (n.localName === "input" && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test(n.type || "")));
  document.addEventListener("focusin", (e) => { if (typing(e.composedPath()[0])) document.body.classList.add("hd-typing"); }, true);
  document.addEventListener("focusout", (e) => { if (typing(e.composedPath()[0])) setTimeout(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; if (!typing(a)) document.body.classList.remove("hd-typing"); }, 50); }, true);
  if (window.visualViewport) visualViewport.addEventListener("resize", () => document.body.classList.toggle("hd-kb", visualViewport.height < innerHeight * 0.75));
  // A dialog stays above the on-screen keyboard: iOS does not shrink the page for it, so an open dialog is sized to the part that shows
  if (window.visualViewport) for (const t of ["resize", "scroll"]) visualViewport.addEventListener(t, kbFit);
  function ensureUi() {
    if (!document.getElementById("hd-edit-style")) document.head.append(el("style", { id: "hd-edit-style" }, css));
    let cog = document.querySelector(".hd-cog");
    if (!cog) {
      cog = el("div", { class: "hd-cog", title: "Edit the dashboard", role: "button", tabindex: "0", onclick: (e) => cogClick(e) },
        el("ha-icon", { icon: "mdi:cog" }));
      document.body.append(cog);
      cogWatch(cog); cogLog("cog element CREATED"); cogApply(cog, "created"); if (dbgOn()) new MutationObserver((ms) => ms.forEach((m) => cogLog("cog " + m.attributeName + " changed: class='" + cog.className + "' display='" + cog.style.display + "'"))).observe(cog, { attributes: true, attributeFilter: ["class", "style"] });
    }
    return cog;
  }

  // ---------- what is editable ----------
  const CONTAINERS = new Set(["custom:yadash-ev-cars-card", "custom:popup-card", "custom:media-carousel", "conditional", "vertical-stack", "horizontal-stack", "grid",
    "sections", "masonry", "panel", "sidebar"]);   // views and sections hold cards; they are not cards themselves
  const SECTION = new WeakMap();
  function inRoomsSection(n) {   // a chips row in the section with the room tiles = a floor heading
    for (let x = n, i = 0; x && i < 60; x = x.parentNode || x.host, i++) {
      const c = cfgOf(x);
      if (x.tagName === "HUI-SECTION" || (c && c.type === "grid" && Array.isArray(c.cards))) {
        if (!SECTION.has(x)) SECTION.set(x, JSON.stringify(c || {}).includes('"navigation_path":"#room-'));
        return SECTION.get(x);
      }
    }
    return false;
  }
  const keyOf = (c) => JSON.stringify(sortKeys(c)).slice(0, 300);
  const openRoom = () => S.info && S.info.rooms[(location.hash || "").slice(1)];
  const carHash = () => {   // the Cars pop-up (two or more cars): the car shown in it, so edit mode works on that car's own pop-up
    let h = null;
    walk(document.body, (n) => { if (n.localName !== "yadash-ev-cars-card") return; const v = n.shadowRoot && [...n.shadowRoot.querySelectorAll(".set[data-hash]")].find((x) => !x.hidden); if (v) { h = v.dataset.hash; return false; } });
    return h;
  };
  const openPop = () => location.hash === "#ev-cars" ? carHash() : S.info && (S.info.popups || []).includes(location.hash) ? location.hash : null;   // an open Home pop-up (#power, #weather, ...)
  const lightsRoom = () => { const m = /^#(.+)-lights$/.exec(location.hash || ""); return (m && S.info && (S.info.rooms["room-" + m[1]] || S.info.rooms[m[1]])) || null; };   // a room's "all lights" pop-up: tap a light for its settings (no drag)
  function pkey(c) {   // as engine/generator.py pkey: type|entity of a generated pop-up card
    if (c && c.type === "conditional" && c.card) c = c.card;
    let e = c && c.entity;
    if (typeof e !== "string") { const es = c && c.entities; e = Array.isArray(es) && es.length ? (typeof es[0] === "object" ? es[0].entity : es[0]) : ""; }
    return (c && (c.yadash_type || c.type) || "") + "|" + (typeof e === "string" ? e : "");   // yadash_type: the type a Bubble card replaced (saved sizes keep their key)
  }

  function findPopup(room) {
    let popup = null;
    walk(document.body, (n) => { const c = cfgOf(n); if (c && c.type === "custom:popup-card" && c.hash === "#" + room) { popup = n; return false; } });
    return popup;
  }

  function classify(n, room) {   // a node with a card config -> edit target, or null
    const c = cfgOf(n);
    const pop = !room && openPop();
    const yid = idOf(c);   // a card you added carries its own id (saved with it): found by it, whatever its type or what was added to its config
    if (yid) {
      const L = pop ? (S.pops[pop] || {}).added : room ? S.roomCards[room.area_id] : homeCards();
      const i = (L || []).findIndex((a) => idOf(a) === yid);
      if (i >= 0) { (S.claimed || (S.claimed = new Set())).add((pop ? "a" + pop + ":" : room ? "c" + room.area_id + ":" : "hc") + i); return pop ? { kind: "custom", key: "c" + i, hash: pop, index: i, node: n } : room ? { kind: "custom", key: "c" + i, area: room.area_id, index: i, node: n } : { kind: "custom", key: "hc" + i, area: "home", home: true, index: i, node: n }; }
    }
    if (pop) {   // in a Home pop-up: its own cards, and its generated cards (also stacks, e.g. the cost tiles row)
      const P = S.pops[pop]; if (!c || !c.type || (!P && pop !== "#openings")) return null;
      const i = P ? pickOwn(P.added, c, "a" + pop + ":") : -1;
      if (i >= 0) return { kind: "custom", key: "c" + i, hash: pop, index: i, node: n };
      if (pop === "#openings" && c.type !== "custom:popup-card") return { kind: "home", key: "xopenings-pop", section: "doors", whole: true, label: (cfgOf(findPopup("openings")) || {}).name || "Doors and windows", node: n };   // the doors pop-up is one card: one frame round all its doors, windows and headings (the first one claims it), tap = its settings; hide one sensor with Hidden there
      const k = pkey(c);
      const keys = new Set((P?.cards || []).map((x) => x.key));
      const holds = (x) => !!x && typeof x === "object" && ((x !== c && keys.has(pkey(x))) || (Array.isArray(x.cards) && x.cards.some(holds)) || holds(x.card));   // a layout stack around the pop-up's cards (columns on wide screens) is not a card
      if (keys.has(k) && !(c.cards || []).some(holds)) return { kind: "card", key: "q" + k, hash: pop, pkey: k, node: n };
      return null;
    }
    if (room && c?.yadash_appliance) return { kind: "card", key: "e" + c.yadash_appliance, area: room.area_id, entity: c.yadash_appliance, node: n };
    if (c && c.type === "custom:media-carousel") return { kind: "carousel", key: "m" + (room ? room.area_id : ""), area: room ? room.area_id : null, ...(!room && !pop ? { main: true } : {}), node: n };   // main: the main screen's own carousel (not one in a pop-up): it has an x
    if (room && c && CONTAINERS.has(c.type) && c.type !== "custom:popup-card") { const i = pickSame(S.roomCards[room.area_id], unPh(c), "c" + room.area_id + ":"); if (i >= 0) return { kind: "custom", key: "c" + i, area: room.area_id, index: i, node: n }; }
    if (!room && c && CONTAINERS.has(c.type) && c.type !== "custom:popup-card") { const i = pickSame(homeCards(), unPh(c), "hc"); if (i >= 0) return { kind: "custom", key: "hc" + i, area: "home", home: true, index: i, node: n }; }   // the same on the main screen   // a stack, grid or conditional card you added: one card of your own (the generated ones stay containers)
    if (!c || typeof c !== "object" || !c.type || CONTAINERS.has(c.type) || c.views || c.sections) return null;
    const pmap = S.info.player_map || Object.fromEntries((S.info.players || []).map((e) => [e, e]));
    if (!room) { const i = pickOwn(homeCards(), c, "hc"); if (i >= 0) return { kind: "custom", key: "hc" + i, area: "home", home: true, index: i, node: n }; }   // a card added to the Home column (also a group heading)
    if (room && c.type === "custom:alert-list" && c.area) return null;   // the room's warnings at the top of its pop-up: not a card you edit (it stays real, hidden while all is fine)
    if (room) {
      if ((c.type === "custom:yadash-graph-card" || c.type === "custom:apexcharts-card") && c.series && c.series[0] && c.series[0].entity) return { kind: "card", key: (c.total ? "gt" : "g") + c.series.map((x) => x.entity).join(), area: room.area_id, entity: c.series[0].entity, ...(c.total ? { total: true } : {}), node: n };   // a sensor graph is its own item (its sensor can have a card elsewhere in the pop-up)
      if (c.type === "custom:tts-pill" && (c.players || [])[0]) return { kind: "talk", key: "t" + room.area_id, entity: pmap[c.players[0]] || c.players[0], area: room.area_id, node: n };   // a room's talk field: its own dialog (show, text, speakers, presets)
      const rc = S.roomCards[room.area_id] || []; let i = pickOwn(rc, c, "c" + room.area_id + ":");   // a card you added, before the player check: a remote card of your own names a player too
      if (i < 0 && typeof c.entity === "string" && pmap[c.entity]) return { kind: "player", key: "p" + pmap[c.entity], entity: pmap[c.entity], area: room.area_id, node: n };
      if (i < 0) { const ty = rc.map((a, j) => (a.type === c.type && !idOf(a) ? j : -1)).filter((j) => j >= 0); if (ty.length === 1 && !(typeof c.entity === "string" && pmap[c.entity])) i = ty[0]; }   // the only own card of this type: the generator may have rewritten a key (styles, card_mod...) so the configs differ
      if (i >= 0) return { kind: "custom", key: "c" + i, area: room.area_id, index: i, node: n };
      if (typeof c.entity === "string" && /^[a-z_]+\.[a-z0-9_]+$/.test(c.entity)) return { kind: "card", key: "e" + c.entity, area: room.area_id, entity: c.entity, node: n };
      if (c.type === "custom:blind-panels-card") return { kind: "blinds", key: "b" + room.area_id, area: room.area_id, node: n };   // the curtains panel: its settings are the room's
      const mineIn = ((S.roomGroups || {})[room.area_id] || []).flat();   // a card without its own entity (the curtains panel): the first device of the room it shows
      let fe = ""; const scan = (x) => { if (fe) return; if (typeof x === "string") { if (mineIn.includes(x)) fe = x; } else if (x && typeof x === "object") for (const v of Object.values(x)) scan(v); };
      scan(c);
      if (fe) return { kind: "card", key: "e" + fe, area: room.area_id, entity: fe, node: n };
      return null;
    }
    const nav = (c.tap_action && c.tap_action.navigation_path) || "", p = nav;
    if (p && p.startsWith("#room-") && S.info.rooms[p.slice(1)]) return { kind: "room", key: p, area: S.info.rooms[p.slice(1)].area_id, slug: p.slice(1), node: n };
    if (typeof c.entity === "string" && pmap[c.entity]) return { kind: "player", key: "p" + pmap[c.entity], entity: pmap[c.entity], node: n };
    const head = c.type === "heading" ? c.heading : CHIPS_T.has(c.type) && inRoomsSection(n) ? (((c.chips || [])[0] || {}).tap_action || {}).yadash_group || ((c.chips || [])[0] || {}).content : undefined;   // yadash_group: the group name when the heading shows another text (Other shown as Rooms)
    if (c.type === "heading" || (CHIPS_T.has(c.type) && inRoomsSection(n))) {   // a Home group heading (a room group or the Outside group); a group a Home section makes opens that section
      const secs = (((S.info.home_units || {}).sections || {}).items) || {}; const section = Object.keys(secs).find((k) => (secs[k] || []).includes("group:" + head));
      return { kind: "floors", key: "h" + keyOf(c), floor: head || null, ...(section ? { section } : {}), node: n };
    }
    if (nav === "#openings") return { kind: "home", key: "x" + keyOf(c), section: "doors", node: n };   // the Doors and windows tile: its own section (not Alerts)
    const section = homeSection(c);
    return section ? { kind: "home", key: "x" + keyOf(c), section, node: n } : null;   // only what a Home section generates; any other card (personal parts: car, AC tiles, ...) is not editable
  }

  const homeCards = () => (S.info && S.info.home_cards) || [];   // the cards added to the Home column (home.extra_cards)
  function homeSection(c) {   // the Home section a generated card belongs to (null = the whole Home column dialog)
    const map = S.info.home_map || {}; const j = JSON.stringify(c);
    for (const e of j.match(/[a-z_]+\.[a-z0-9_]+/g) || []) if (map[e]) return map[e];
    const nav = (c.tap_action && c.tap_action.navigation_path) || "";
    if (nav.startsWith("#ev-")) return "ev";
    if (nav === "#alarm") return "alarm";   // the alarm tile (automatic panel: no entity in the options to match)
    if (nav === "#locks") return "locks";   // an electric car tile
    if (c.type === "custom:camera-snapshot-card" || nav === "#cameras") return "cameras";
    if (c.type === "custom:weather-icon" || nav === "#weather") return "weather";
    if (nav === "#people" || c.icon === "mdi:account-multiple") return "people";
    if (c.type === "custom:tts-pill") return "talk";
    if (j.includes('"#assistant"') || c.type === "custom:chat-assistant") return "assist";
    if (j.includes('"#alerts"') || c.type === "custom:alert-glance" || /alerts_(errors|warnings)/.test(j)) return "alerts";
    if (c.type === "custom:power-flow-card-plus" || c.type === "energy-distribution" || c.type === "custom:apexcharts-card" || c.type === "custom:yadash-graph-card" || c.type === "custom:price-bars") return "power";
    return null;
  }

  function headBox(n) {   // a group heading: outline only its own line (the first chip / heading text), not the section around it
    let box = null;
    walk(n, (x) => { if (box) return false; if (x !== n && x.localName && /^(mushroom-template-chip|mushroom-chip|yadash-template-chip|yadash-chip|hui-heading-card|ha-card|yadash-placeholder)$/.test(x.localName)) { box = x; return false; } });
    return box && box.getBoundingClientRect().height > 0 ? box : null;
  }

  function pillBox(n) {   // a talk field's bar: the nearest box around its text field that also holds the Presets button
    let inp = null, pb = null; walk(n, (x) => { if (!inp && x.localName === "input") inp = x; if (!pb && x.classList && x.classList.contains("pbtn")) pb = x; });
    for (let e = inp && inp.parentElement; e; e = e.parentElement) if (!pb || e.contains(pb)) { const r = e.getBoundingClientRect(); if (r.width >= 60 && r.height >= 20) return e; }
    return null;
  }
  function sizedBox(n) {   // the first descendant (also in shadow roots) that has a size
    let box = null;
    walk(n, (x) => { if (box) return false; if (x !== n && x.getBoundingClientRect && x.getBoundingClientRect().width >= 1 && x.getBoundingClientRect().height >= 1) { box = x; return false; } });
    return box;
  }

  const holdsPopup = (c) => !!c && typeof c === "object" && (c.type === "custom:popup-card" || holdsPopup(c.card) || (Array.isArray(c.cards) && c.cards.some(holdsPopup)));   // a pop-up, also inside a conditional card or a stack
  const popupDefinition = (cfg) => {
    const c = cfg?.type === "conditional" ? cfg.card : cfg;
    return typeof c?.hash === "string" && c.hash &&
      (c.type === "custom:popup-card" || (c.type === "custom:bubble-card" && c.card_type === "pop-up")) ? c : null;
  };
  const popHash = (n) => { const c = cfgOf(n); return c && c.type === "custom:popup-card" && typeof c.hash === "string" ? c.hash : null; };
  function foreignPop() {   // a pop-up we do not edit is open (climate, locks, personal ones...): nothing behind or inside it is outlined
    const h = location.hash || ""; if (!h || h === "#" || !S.info || openRoom() || openPop() || lightsRoom()) return false;
    let found = false; walk(document.body, (n) => { if (popHash(n) === h) { found = true; return false; } });
    return found;
  }
  const invisible = (e) => {   // an element the user cannot see (faded out, hidden): it gets no outline
    for (let x = e; x && x !== document.body; x = x.parentElement || (x.getRootNode && x.getRootNode().host)) {
      if (x.nodeType !== 1) continue; const c = getComputedStyle(x);
      if (c.visibility === "hidden" || c.display === "none" || parseFloat(c.opacity) < 0.05) return true;
    }
    return false;
  };
  function noFrame(c) {   // guard: a card you added must get a frame in edit mode; say so in the console when one does not
    const w = S.warned || (S.warned = new Set()); const k = c.type + "|" + idOf(c); if (w.has(k)) return; w.add(k);
    console.warn("YADASH edit: a card you added has no frame (type " + c.type + ", id " + idOf(c) + ")");
  }
  const MIN_KEYS = ["display", "min-height", "min-width", "position"];   // what the small box of an empty own card sets (and puts back after edit mode)
  function targets() {
    if (!S.info || foreignPop() || otherTab()) return { list: [], room: null };   // nothing is known before the dashboard info arrived
    S.claimed = new Set();   // identical cards of your own: each one is claimed once per draw (pickSame)
    const out = []; const keys = new Set(); const dupRooms = {}; const room = openRoom(); const pop = !room && openPop();
    const lr = !room && !pop && lightsRoom();
    let root = room || pop || lr ? findPopup((location.hash || "").slice(1)) : document.body;
    if (lr && !root) walk(document.body, (n) => { if (popHash(n) === location.hash) { root = n; return false; } });
    if (root) walk(root, (n) => {
      if (n === root) return;
      const c = cfgOf(n);
      if (c && c.type && n.localName === "hui-card" && !holdsPopup(c)) inertOn(n);   // not a pop-up's own host: its handle (swipe down to close), X and backdrop keep working; the cards inside it are inert themselves
      if (c?.yadash_popup_definition || (c?.type === "conditional" && c.card?.yadash_popup_definition)) return false;
      if (c && c.type === "custom:popup-card" && c.hash !== location.hash && !idOf(c)) return false;   // generated pop-ups outside the one being edited
      const t = lr ? (c && (/^custom:(mushroom-light-card|yadash-light-slider)$/.test(c.type) || (c.type === "custom:bubble-card" && c.button_type === "slider")) && c.entity ? { kind: "card", key: "e" + c.entity, area: lr.area_id, entity: c.entity, node: n, fixed: true } : null) : classify(n, room);
      if (!t) { if (idOf(c) && n.localName === "hui-card") noFrame(c); return; }
      if (keys.has(t.key) && t.kind === "room" && !room) { const b = n.getBoundingClientRect().width < 1 ? sizedBox(n) : null; const r = (b || n).getBoundingClientRect(); if (r.width >= 30 && r.height >= 20) (dupRooms[t.key] = dupRooms[t.key] || []).push({ ...t, box: b, rect: r }); return false; }   // the same room opened from elsewhere (a top tile): kept aside, the group's own tile is chosen below
      if (!keys.has(t.key)) {
        if (t.whole) { let g = n; for (let k = 0; g && k < 12 && !(g.classList && g.classList.contains("grid") && g.parentElement && g.parentElement.classList.contains("popup-card-body")); k++) g = g.parentElement || (g.parentNode && g.parentNode.host); t.box = g && g.classList && g.classList.contains("grid") ? g : null; }   // the whole pop-up body
        else if (t.kind === "floors" || (t.kind === "home" && t.section === "outside")) t.box = headBox(n);
        else if ((cfgOf(n) || {}).type === "custom:tts-pill") t.box = pillBox(n) || (n.getBoundingClientRect().width < 1 ? sizedBox(n) : null);   // the talk field: its painted bar (its host carries margins)
        else if (n.getBoundingClientRect().width < 1) t.box = sizedBox(n);   // a hui-card wrapper is display: contents (0 x 0): outline its first real element
        else if (n.localName === "hui-card" && n.firstElementChild && n.firstElementChild.localName === "yadash-placeholder" && n.firstElementChild.getBoundingClientRect().width >= 1 && n.firstElementChild.getBoundingClientRect().width < n.getBoundingClientRect().width - 4) t.box = n.firstElementChild;   // a stand-in narrower than its row (a stored size): outline the stand-in, so the grip sits on its edge
        let r = (t.box || n).getBoundingClientRect();
        if (t.kind === "custom" && (r.width < 30 || r.height < 20)) {   // a card of your own that shows nothing now (a conditional card that is off): a small box in edit mode, so it can be tapped, moved or removed
          for (const x of new Set([gridCell(n), n].filter(Boolean))) { if (x.dataset.hdMin) continue; x.dataset.hdMin = "1"; x.dataset.hdOld = JSON.stringify(MIN_KEYS.map((k) => [k, x.style.getPropertyValue(k), x.style.getPropertyPriority(k)])); x.style.setProperty("display", "block", "important"); x.style.setProperty("min-height", "56px", "important"); x.style.setProperty("min-width", "120px", "important"); if (/^(absolute|fixed)$/.test(getComputedStyle(x).position)) x.style.setProperty("position", "relative", "important"); (S.minCards = S.minCards || []).push(x); }
          t.box = null; r = n.getBoundingClientRect();
        }
        if (r.width >= 30 && r.height >= 20 && !invisible(t.box || n)) { keys.add(t.key); t.rect = r; out.push(t); }   // also off screen: positions follow every frame
      }
      return false;
    });
    { const secOf = (n) => { for (let x = n, i = 0; x && i < 80; x = x.parentNode || x.host, i++) if (x.localName === "hui-section" || x.localName === "hui-grid-section") return x; return null; };   // a room shown twice: the tile in the section of the group headings is the room item
      const heads = new Set(out.filter((x) => x.kind === "floors").map((x) => secOf(x.node)).filter(Boolean));
      if (heads.size) for (const [k, list] of Object.entries(dupRooms)) { const i = out.findIndex((x) => x.key === k); if (i < 0 || heads.has(secOf(out[i].node))) continue; const alt = list.find((x) => heads.has(secOf(x.node))); if (alt) out[i] = alt; } }
    // a target that only wraps two or more others (a stray container) is not an item of its own
    const wraps = (a, b) => b.left >= a.left - 1 && b.right <= a.right + 1 && b.top >= a.top - 1 && b.bottom <= a.bottom + 1;
    const pruned = out.filter((t) => { if (!["home", "card"].includes(t.kind) || t.whole) return true; const a = (t.box || t.node).getBoundingClientRect(); return out.filter((u) => u !== t && wraps(a, (u.box || u.node).getBoundingClientRect())).length < 2; });
    out.length = 0; out.push(...pruned);
    if (!room && !pop) {   // the same player shown twice (a player card and a second card of it with another key, e.g. a location player): outlines of Home players / carousels that cover each other are one item, the carousel, else the larger, stays
      const R = (t) => (t.box || t.node).getBoundingClientRect(), A = (r) => r.width * r.height;
      const cover = (p, q) => { const w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top); return w > 0 && h > 0 ? (w * h) / Math.min(A(p), A(q)) : 0; };
      const med = out.filter((t) => t.kind === "player" || t.kind === "carousel").sort((x, y) => (y.kind === "carousel") - (x.kind === "carousel") || A(R(y)) - A(R(x)));   // the carousel first, then the larger
      const drop = new Set(); med.forEach((t, i) => { if (!drop.has(t) && med.slice(0, i).some((u) => !drop.has(u) && cover(R(t), R(u)) > 0.6)) drop.add(t); });
      if (drop.size) { const keep = out.filter((t) => !drop.has(t)); out.length = 0; out.push(...keep); }
    }
    if (room && root && S.roomParts && (S.roomParts[room.area_id] || []).length > 1) { try { addParts(out, room, root); } catch (err) { console.warn("YADASH edit: sections", err); dbgSet("sections error", String(err && err.stack || err).slice(0, 300)); } }   // a failure here loses the sections, not every outline
    return { list: out, room };
  }
  function topCards(root) {   // the cards a pop-up lists itself: the nearest cards below its own, not those inside a stack
    const res = [];
    const visit = (n) => {
      const kids = n.shadowRoot ? [n.shadowRoot, ...(n.children || [])] : [...(n.children || [])];
      for (const k of kids) {
        if (k.nodeType === 1) { const c = cfgOf(k); if (c && c.type && c.type !== "custom:popup-card") { res.push(k); continue; } }
        visit(k);
      }
    };
    visit(root); return res;
  }
  // A card host is often display: inline (or contents): CSS transforms do nothing there (Chromium and WebKit alike), so the preview moves the first sized descendant instead.
  const flat = (e) => { const d = getComputedStyle(e).display; return d === "inline" || d === "contents" || d === "none"; };
  function transformable(n) {   // the first descendant (also in shadow roots) that has a size and a box a transform can move
    let box = null;
    walk(n, (x) => { if (box) return false; if (x !== n && x.getBoundingClientRect && x.getBoundingClientRect().width >= 1 && x.getBoundingClientRect().height >= 1 && !flat(x)) { box = x; return false; } });
    return box;
  }
  const solid = (e) => (flat(e) || e.getBoundingClientRect().width < 1 ? transformable(e) || sizedBox(e) || e : e);
  const memberBox = solid;
  const PART_GAP = "28px";
  function realBoxes(n, out = [], d = 0) {   // the elements that really have a box: a card host is display: contents (a clip-path there does nothing), so go down to its first boxes, also through shadow roots
    if (!n || n.nodeType !== 1 || d > 8) return out;
    if (getComputedStyle(n).display !== "contents") { out.push(n); return out; }
    for (const c of [...(n.shadowRoot ? n.shadowRoot.children : []), ...n.children]) if (c.localName !== "style" && c.localName !== "script") realBoxes(c, out, d + 1);
    return out;
  }
  function clipUnder(t) {   // the real card is clipped away completely, in the same pass as its stand-in is placed (not merely covered): WebKit paints composited layers above a cover, and a scroll never shows the card while the stand-in catches up. clip-path leaves its box and measuring alone; restored when edit mode ends
    const n = t && t.node && t.node.isConnected ? (gridCell(t.node) || t.node) : null; if (!n) return;
    for (const b of realBoxes(n)) { if (!b.style || b.style.clipPath === "inset(100%)" || b.classList.contains("hd-mask")) continue;
      (S.clips = S.clips || []).push([b, b.style.getPropertyValue("clip-path")]); b.style.setProperty("clip-path", "inset(100%)"); b.style.setProperty("-webkit-clip-path", "inset(100%)"); }
  }
  function addParts(out, room, root) {   // the parts (sections) of a room pop-up: lights, motion, ... each one unit; the server says which card is in which part
    const parts = S.roomParts[room.area_id] || []; const labels = Object.fromEntries(((S.roomOrder || {})[room.area_id] || []).map((o) => [o.key, o.label]));
    const tops = topCards(root);
    const { ranges } = planParts(tops.map((n) => cfgOf(n) || {}), parts, (S.info && S.info.player_map) || Object.fromEntries(((S.info && S.info.players) || []).map((e) => [e, e])));
    if (dbgOn()) dbgSet("parts", ranges.map(([s0, e, p]) => (p ? p.key : "-") + " @" + s0 + "-" + e + (p ? " (" + p.ids.length + " ids: " + p.ids.join(", ") + ")" : "")).concat(["tops: " + tops.map((n) => uidOf(cfgOf(n))).join(", ")]));
    let gapped = false;
    ranges.forEach(([s0, end, p]) => {
      if (!p) return;   // a fence (a player the server has no part for): no section
      const members = tops.slice(s0, end).filter((m) => (cfgOf(m) || {}).type !== "custom:tts-pill" && solid(m).getBoundingClientRect().width >= 1); if (!members.length) return;   // a hidden card (a conditional player that is off) is no member
      const first = members[0]; const head = (cfgOf(first) || {}).type === "heading";
      const gc = gridCell(first); if (gc && gc.style.marginTop !== PART_GAP) { gc.style.setProperty("margin-top", PART_GAP); (S.partGaps = S.partGaps || []).push(gc); gapped = true; }   // room above each part for its label pill, frame and x chip: they never cover the part before it (removed when edit mode ends)
      const t = { kind: "part", key: "part:" + room.area_id + ":" + p.key, part: p.key, area: room.area_id, label: labels[p.key] || p.key, members, node: first, strip: !head };
      if (head) { const i = out.findIndex((x) => x.node === first); if (i >= 0) { t.box = out[i].box || headBox(first); out.splice(i, 1); } else t.box = headBox(first); }   // the heading is the handle (no strip on top of it)
      else t.box = memberBox(first);
      const r = (t.box || first).getBoundingClientRect(); if (r.width < 30) return;
      t.rect = r; out.push(t);
    });
    if (gapped) setTimeout(() => S.edit && !G && draw(), 0);   // the page moved down: measure again
  }

  function fromEvent(ev) {   // the edit target of an event (innermost card first), and whether it hit a card at all
    S.viaGroup = false;   // set again only when the target comes from the empty part of a group (targetAt)
    const room = openRoom(); let card = false;
    const path = ev.composedPath();
    const st = path.find((n) => n instanceof Element && n.__t); if (st) return { target: st.__t, card: true };   // the label strip of a part
    // our own UI, and Home Assistant's own dialogs, pickers and pop-overs (also those it puts in the page body): events pass through untouched
    // (the card editor inside our dialog holds the config of the card being edited, which must not count as a dashboard card)
    if (path.some((n) => n instanceof Element && ((n.classList && (n.classList.contains("hd-modal") || n.classList.contains("hd-dbg") || n.classList.contains("hd-bar") || n.classList.contains("hd-toast") || n.classList.contains("hd-cog") || n.classList.contains("hd-cogb") || n.classList.contains("hd-cgb") || n.classList.contains("hd-gripb") || n.classList.contains("hd-resz") || n.classList.contains("hd-x")))
      || /dialog|popover|overlay|menu-surface|^ha-md-menu|^ha-menu|^mwc-menu|^ha-select$|^ha-picker/.test(n.localName)))) return { ui: true };
    if (S.foreign && path.some((n) => n instanceof Element && popHash(n) === location.hash)) return {};   // inside a pop-up we do not edit: its own controls keep working
    const pb = path.find((n) => n instanceof Element && n.classList && n.classList.contains("pbtn") && !n.classList.contains("cbtn"));
    if (pb) {   // the Presets button of a talk field: its own Talk presets dialog
      const pill = path.find((n) => n instanceof Element && (cfgOf(n) || {}).type === "custom:tts-pill");
      const pc = pill && cfgOf(pill);
      if (pc) return { target: { kind: "presets", key: "t", target: room ? (pc.players || [])[0] : "home", node: pill }, card: true };
    }
    if (room || openPop() || lightsRoom()) { const t = byPosition(ev); if (t) return { target: t, card: true }; }   // inert cards: a touch can land on the page behind a pop-up, so the item under the finger decides
    for (const n of path) {   // a tap anywhere in a carousel edits that carousel (not the player under the finger)
      if (!(n instanceof Element)) continue;
      const c = cfgOf(n);
      if (!c || !c.type) continue;
      if (c.type === "custom:popup-card") break;
      if (c.type === "custom:media-carousel") return { target: classify(n, room), card: true };
    }
    for (const n of ev.composedPath()) {
      if (!(n instanceof Element)) continue;
      if (n.classList && (n.classList.contains("hd-bar") || n.classList.contains("hd-dbg") || n.classList.contains("hd-modal") || n.classList.contains("hd-cog") || n.classList.contains("hd-cogb") || n.classList.contains("hd-cgb") || n.classList.contains("hd-gripb") || n.classList.contains("hd-resz") || n.classList.contains("hd-x"))) return { ui: true };
      const c = cfgOf(n);
      if (!c || !c.type) continue;
      if (c.type === "custom:popup-card") break;   // pop-up chrome (handle, close) keeps working
      card = true;
      const t = classify(n, room);
      if (t) return { target: t, card };
    }
    { const t = byPosition(ev); if (t) return { target: t, card: true }; }
    return { card };
  }
  function xAt(ev) {   // the shown hide x (of an item or a group frame) under the pointer, by position
    const c = (ev.changedTouches && ev.changedTouches[0]) || ev; if (c.clientX === undefined) return null;
    if (ev.composedPath().some((n) => n instanceof Element && ((n.classList && ["hd-modal", "hd-bar", "hd-toast", "hd-dbg", "hd-layer"].some((k) => n.classList.contains(k))) || /dialog|popover|menu-surface|^ha-md-menu|^ha-menu|^mwc-menu|^ha-select$|^ha-picker/.test(n.localName)))) return null;   // a button of a dialog, the bar or a toast over an x: that button, not the x (Add in the card dialog hid a card, 2026-12-17)
    for (const i of S.items || []) for (const f of [i.outline, i.group]) {
      const b = f && f.style.display !== "none" && [...f.children].find((e) => e.classList.contains("hd-x")); if (!b) continue;
      const r = b.getBoundingClientRect(); if (r.width > 0 && c.clientX >= r.left && c.clientX <= r.right && c.clientY >= r.top && c.clientY <= r.bottom) return b;
    }
    return null;
  }
  function byPosition(ev) {   // cards are inert while editing (pointer-events: none): the item under the finger is found by position
    const c = (ev.touches && ev.touches[0]) || (ev.changedTouches && ev.changedTouches[0]) || ev;
    return c.clientX === undefined ? null : targetAt(c.clientX, c.clientY);
  }
  function targetAt(x, y) {   // the smallest editable item that contains the point
    let best = null, ba = 1e12;
    for (const i of S.items || []) {
      if (i.t.kind === "part" && i.t.strip) continue; if (i.outline.style.display === "none") continue;
      const e = i.t.box && i.t.box.isConnected ? i.t.box : i.t.node; if (!e.isConnected) continue;
      const r = e.getBoundingClientRect(); if (r.width < 1 || x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const a = r.width * r.height; if (a < ba) { ba = a; best = i.t; }
    }
    S.viaGroup = false;
    if (!best) {   // nothing under the point: the empty part of a group (gaps, padding, free cells) is the group's own handle; the smallest group that holds the point
      let ga = 1e12;
      for (const i of S.items || []) { const g = i.grect; if (!g || x < g.l || x > g.r || y < g.t || y > g.b) continue; const a = (g.r - g.l) * (g.b - g.t); if (a < ga && dragInfo(i.t)) { ga = a; best = i.t; S.viaGroup = true; } }
    }
    return best;
  }
  // While editing no card may act on a touch: every card host is inert (pointer-events inherit into its shadow tree); restored when editing ends.
  function inertOn(n) { if (!S.inert) S.inert = new Set(); if (!S.inert.has(n)) { S.inert.add(n); n.style.setProperty("pointer-events", "none"); } }
  function inertOff() { for (const n of S.inert || []) n.style.removeProperty("pointer-events"); S.inert = null; }

  const nameOf = (t) => {   // what the user calls the item (for labels)
    if (t.kind === "part") return t.label;
    if (t.total) return "Total";   // the room's Total graph
    if (t.kind === "floors" && t.floor) return t.floor;
    if (t.kind === "room") { const r = S.info && S.info.rooms && S.info.rooms[String(t.key).replace(/^#/, "")]; return (r && r.name) || t.key; }
    if (t.kind === "player") { const st = hass().states[t.entity]; return (st && st.attributes && st.attributes.friendly_name) || t.entity; }
    const c = cfgOf(t.node) || {}; const n = c.name || c.primary || c.title || c.heading;   // heading: a section heading you made
    if (typeof n === "string" && n && !n.includes("{{")) return n;
    const st = typeof c.entity === "string" && hass().states[c.entity];
    return (st && st.attributes && st.attributes.friendly_name) || (KINDS[t.kind] || [])[2] || "";
  };
  function visiblePlayer(t) {   // the player of the slide a carousel shows now: { entity, el }
    let n = t.node; if (n && !n._slides) { if (!(t.car && t.car.isConnected)) { t.car = null; walk(n, (m) => { if (t.car) return false; if (m._slides) { t.car = m; return false; } }); } n = t.car; }   // the carousel inside a card host (hui-card)
    const sl = n && n._slides && n._slides[n._cur]; if (!sl || !sl.el) return null;
    const pmap = (S.info && S.info.player_map) || Object.fromEntries(((S.info && S.info.players) || []).map((e) => [e, e]));
    let ent = null;
    walk(sl.el, (m) => { const c = cfgOf(m); const e = c && typeof c.entity === "string" && pmap[c.entity]; if (e) { ent = e; return false; } });
    return ent ? { entity: ent, el: sl.el } : null;
  }
  // Rooms and Home tiles that open a pop-up: a tap opens that pop-up (its cards are edited inside), a long press (500 ms, a move of 10 px cancels) or a right-click opens the settings.
  const navOf = (t) => {
    if (!t) return null;
    if (t.kind === "room") return t.key;
    if (t.kind === "home") { const c = cfgOf(t.node); const p = c && c.tap_action && c.tap_action.navigation_path; return typeof p === "string" && p.startsWith("#") ? p : null; }
    return null;
  };
  // ---------- hints: a short bubble next to the item during a gesture ----------
  // Shown for the first HINT_GESTURES gestures, then only when something is held for a while without moving (or a move is not allowed). Setting: Settings > General > How editing works.
  const HINT_GESTURES = 5, HINT_LONG_MS = 600;
  const hintsOn = () => { try { return localStorage.getItem("yadash_hints") !== "0"; } catch (e) { return true; } };
  const hintCount = () => { try { return parseInt(localStorage.getItem("yadash_hint_count") || "0", 10) || 0; } catch (e) { return 0; } };
  const bumpHints = () => { try { localStorage.setItem("yadash_hint_count", String(hintCount() + 1)); } catch (e) { /* no storage */ } };
  const hintNew = () => hintsOn() && hintCount() < HINT_GESTURES;   // a beginner: every step is explained
  // haptics: one tick when an item is lifted. HA's "haptic" event reaches the companion apps; navigator.vibrate covers Android browsers.
  // The switch is the dashboard's own one (Settings > Dashboard behaviour > Haptic feedback): yadash-behaviour.js stops the event and vibrate() when it is off, so there is no second switch here.
  function haptic() {
    const tick = () => { try { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); } catch (e) { /* none */ } };
    tick();
    try { if (navigator.vibrate) navigator.vibrate(15); } catch (e) { /* none */ }
  }
  function showHint(text, rect, force) {
    if (!hintsOn() || !text) return hideHint();
    if (!force && !hintNew()) return hideHint();
    let h = S.hint; if (!h) { h = S.hint = el("div", { class: "hd-hint", role: "status" }); document.body.append(h); }
    if (h.textContent !== text) h.textContent = text;
    const w = h.offsetWidth, hh = h.offsetHeight; const above = rect.top - hh - 10 > 8;
    h.style.left = Math.max(8, Math.min(innerWidth - w - 8, rect.left + rect.width / 2 - w / 2)) + "px"; h.style.top = Math.max(8, above ? rect.top - hh - 10 : Math.min(innerHeight - hh - 8, rect.bottom + 10)) + "px";
    h.classList.add("on");
  }
  function hideHint() { clearTimeout(S.hintT); if (S.hint) { S.hint.remove(); S.hint = null; } }

  // ---------- gestures ----------
  // Tap = the normal action (open the room / pop-up; other items: their settings). Press and hold (350 ms) LIFTS the item: moving it drags it
  // (mouse: a press and a move of 6 px drags at once), releasing without moving opens its settings. A right-click opens the settings.
  // Touch: moving before the hold completed is a scroll (cancels the gesture); once lifted, touchmove is cancelled so the page stays put.
  const HOLD_MS = 350;
  let G = null;
  const outlineOf = (t) => { const x = S.items && S.items.find((i) => i.t.key === t.key); return x && x.outline; };
  const groupLit = (t, on) => {   // a section / group held: its whole outline and every one of its cards light up (a tint box per card, made once per hold)
    const x = S.items && S.items.find((i) => i.t.key === t.key); if (x && x.group) x.group.classList.toggle("on", on);
    document.querySelectorAll(".hd-tint").forEach((e) => e.remove());
    const layer = S.layer; if (!on || !x || !x.group || !layer) return;
    const k = (KINDS[t.kind] || KINDS.home)[1];
    for (const b of groupBoxes(x.t)) { const q = b.getBoundingClientRect(); if (q.width < 1 || q.height < 1) continue; layer.append(el("div", { class: "hd-tint", style: `--k:${k};left:${q.left}px;top:${q.top}px;width:${q.width}px;height:${q.height}px` })); }
  };
  function openAt(t, x, y, held) {   // a carousel is one unit: a tap or right-click opens the carousel; a hold + release on its visible player card opens that player
    if (t.kind === "carousel" && held) {
      const p = visiblePlayer(t);
      if (p) { const q = p.el.getBoundingClientRect(); if (x > q.left + 12 && x < q.right - 12 && y > q.top + 12 && y < q.bottom - 12) return run(() => playerDialog({ entity: p.entity })); }
    }
    return open(t);
  }
  function endGesture() {
    if (!G) return;
    if (G.state === "drag" && G.drag) { try { G.drag.cancel(); } catch (e) { console.warn("YADASH edit: drag cancel", e); } }   // a drag that is still running (edit mode ended, a second finger): its ghost, transforms and loop go away; after a drop this is a no-op
    hideHint(); if (G.state === "lifted" || G.state === "drag") bumpHints();
    clearTimeout(G.timer); const o = outlineOf(G.t); if (o) o.classList.remove("pressed", "lifted"); groupLit(G.t, false);
    document.body.classList.remove("hd-lifted"); G = null;
  }
  function lift() {
    if (!G || G.state !== "down") return;
    G.state = "lifted"; busyBar(); haptic();
    { const t0 = G.t, di = movable(t0) || hgFor(t0); const txt = di ? "Move to reorder. Let go to put it back." : navOf(t0) ? "Let go to open" : t0.kind === "carousel" && visiblePlayer(t0) ? "Let go for this player" : "Let go for settings";   /* a lifted item that can move: letting go puts it back (a short tap opens it) */ const r = () => (t0.box || t0.node).getBoundingClientRect();
      clearTimeout(S.hintT); if (hintNew()) showHint(txt, r()); else S.hintT = setTimeout(() => { if (G && G.state === "lifted") showHint(txt, r(), true); }, HINT_LONG_MS); }
    const o = outlineOf(G.t); if (o) { o.classList.remove("pressed"); o.classList.add("lifted"); }
    document.body.classList.add("hd-lifted");
    if (movable(G.t) || hgFor(G.t)) { G.still = true; if (G.x === undefined) { G.x = G.x0; G.y = G.y0; } try { if (!beginDrag()) G.still = false; } catch (e) { G.state = "lifted"; G.still = false; console.warn("YADASH edit: drag at lift", e); } }   // the drag window shows as soon as the hold turns into drag mode; a release without moving still opens (below)
  }
  function beginDrag() { const hf = hgFor(G.t), inG = !!hf && !!hgOfIdx(hf.idx); const mv = inG ? null : movable(G.t); const dr = inG ? hgDrag(G.t, hf, G) : mv ? startDrag(mv, G) : null; if (dr) { G.state = "drag"; G.drag = dr; document.body.classList.add("hd-lifted"); if (G.timer) clearTimeout(G.timer); return true; } return false; }
  function onMove(ev) {
    G.x = ev.clientX; G.y = ev.clientY;
    const d = Math.hypot(ev.clientX - G.x0, ev.clientY - G.y0);
    if (G.state === "drag") { if (G.still && d > 6) G.still = false; G.drag.move(ev.clientX, ev.clientY); return; }
    const drag = beginDrag;
    if (G.state === "down") {
      if (G.mouse && (ev.buttons & 1) && d > 6) { if (!drag()) { endGesture(); S.tappedAt = Date.now() + 1500; } }
      else if (!G.mouse && d > 10) { endGesture(); S.tappedAt = Date.now() + 1500; }   // the finger moved before the hold: a scroll
    } else if (G.state === "lifted" && d > 6) { if (!drag() && d > 14) { endGesture(); S.tappedAt = Date.now() + 1500; } }
  }
  window.addEventListener("pointermove", (ev) => {
    if (!S.edit || !G || (ev.pointerId !== undefined && G.pid !== undefined && ev.pointerId !== G.pid)) return;
    if (G.mouse && ev.pointerType === "mouse" && !(ev.buttons & 1)) { endGesture(); return; }   // the button went up unseen: the gesture is over
    onMove(ev);
  }, { capture: true });
  window.addEventListener("touchmove", (ev) => { if (G && (G.state === "lifted" || G.state === "drag") && ev.cancelable) ev.preventDefault(); }, { capture: true, passive: false });
  // The gesture listeners sit on the DOCUMENT (capture), added when edit mode starts: scripts that listen there too (the pop-up's scroll guard) were registered earlier,
  // so they still see every touch, while the cards below never get one: in edit mode no card runs its own tap / hold / slider / toggle action.
  const GESTURE_EVENTS = ["pointerdown", "pointerup", "pointercancel", "mousedown", "mouseup", "touchstart", "touchend", "click", "dblclick", "contextmenu"];
  const gestureHandlers = GESTURE_EVENTS.map((type) => [type, (ev) => {

      if (!S.edit) return;
      if (document.querySelector(".hd-busy") && !(G && (type === "pointerup" || type === "pointercancel"))) { ev.stopImmediatePropagation(); return; }   // the view is being drawn again: no new gestures (the end of a running one is always handled)
      if (G && ev.pointerId !== undefined && G.pid !== undefined && ev.pointerId !== G.pid && (type === "pointerup" || type === "pointercancel" || type === "pointerdown") && (G.state !== "down" || type !== "pointerdown")) { if (type === "pointerdown") ev.stopImmediatePropagation(); return; }   // a second finger neither starts nor ends a gesture
      if (G && (type === "pointerup" || type === "pointercancel")) {   // the end of a gesture, wherever the finger is
        const g = G; const x = ev.clientX, y = ev.clientY;
        if (type === "pointercancel") { if (g.state === "drag") g.drag.cancel(); endGesture(); S.tappedAt = Date.now() + 1500; return; }
        S.tappedAt = Date.now();
        if (g.state === "drag" && g.still && Math.hypot(x - g.x0, y - g.y0) <= 6) { try { g.drag.cancel(); } catch (e) { /* gone */ } g.state = "lifted"; g.drag = null; endGesture(); S.tappedAt = Date.now() + 1500; ev.stopImmediatePropagation(); return; }   // held, never moved: the item goes back, nothing opens (a short tap opens it)
        if (g.state === "drag") {
          try { dbgMark("pointerup"); g.drag.up(x, y); }
          catch (e) { try { g.drag.cancel(); } finally { fail("Could not move it. Try again.", e); } }
          finally { endGesture(); }
        }
        else if (g.state === "lifted") { endGesture(); if (g.via) return ev.stopImmediatePropagation(); const nav = navOf(g.t); if (nav) location.hash = nav; else openAt(g.t, x, y, true); }   // a tile that opens a room or pop-up opens it; its settings are in that pop-up's bar (or a right-click)
        else { endGesture(); if (!g.via && Math.hypot(x - g.x0, y - g.y0) < 12) { const nav = navOf(g.t); if (nav) location.hash = nav; else openAt(g.t, x, y); } }
        ev.stopImmediatePropagation(); return;
      }
      const xb = !G && (openRoom() || openPop()) && xAt(ev);   // an x in an open pop-up: Home Assistant's edit overlay of a card on the page behind can sit on top of it and take the click (the card's settings opened in place of the hide)
      if (xb) { ev.stopImmediatePropagation(); if (ev.cancelable) ev.preventDefault(); if (type === "click") xb.click(); return; }
      const hit = fromEvent(ev);
      if (hit.ui || !hit.card) return;
      ev.stopImmediatePropagation();
      if (type === "click" || type === "contextmenu" || type === "dblclick" || type === "mousedown") ev.preventDefault();   // no text selection, no native drag that would cancel our pointer
      if (type === "pointerdown" && hit.target && ev.button <= 0) {
        if (S.dragging) return;   // the last drop is still saving: no new lift on top of its preview
        endGesture();
        G = { via: !!S.viaGroup, t: hit.target, x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, state: "down", mouse: ev.pointerType === "mouse", pid: ev.pointerId };
        const o = outlineOf(G.t); if (o) o.classList.add("pressed"); groupLit(G.t, true);
        G.timer = setTimeout(lift, HOLD_MS);
        if (hintNew()) { const t0 = G.t; S.hintT = setTimeout(() => { if (G && G.state === "down") showHint("Keep holding…", (t0.box || t0.node).getBoundingClientRect()); }, 120); }
      }
      if (type === "contextmenu" && hit.target) { endGesture(); S.tappedAt = Date.now(); openAt(hit.target, ev.clientX, ev.clientY); }
      if (type === "click" && hit.target && Date.now() - (S.tappedAt || 0) > 700) openAt(hit.target, ev.clientX, ev.clientY);
  }]);
  // Belt and braces: while editing nothing on the dashboard may act. Service calls leaving through the websocket are dropped (a call that only
  // asks for data, return_response, still goes), more-info and card actions are stopped. Our own edit commands (yadash/...) are not touched.
  function connOf() { const ha = document.querySelector("home-assistant"); return ha && ha.hass && ha.hass.connection; }
  // ---------- the draft: layout changes of an edit session are queued and saved with ONE batch on Done ----------
  var DRAFT_OPS = new Set(["part_place", "list_place", "card/set", "room_place", "room_move", "part_hide", "room_hide", "group_hide", "group_place", "home_place", "resize", "room_cards/set", "home_cards/set", "popup/set", "room_own_place"]);   // stage 1: tile moves and hides that are already on the page
  function dr() { return S.draft || (S.draft = []); }
  function draftKey() { return "yadash_draft:" + location.pathname.split("/")[1]; }
  const cancelBtn = () => el("button", { class: "hd-btn hd-cancel", onclick: () => cancelEdit() }, [el("ha-icon", { icon: "mdi:close" }), "Cancel"]);
  function draftLabel() {
    const b = document.querySelector(".hd-bar .hd-done"); if (!b) return;
    b.textContent = dr().length ? "Done (" + draftCount() + ")" : "Done";
    const bar0 = b.closest(".hd-bar"); if (bar0) fitBar(bar0);   // the label got wider ("Done (12)"): the bar is fitted again, not only when Cancel appears
    const c = b.parentNode.querySelector(".hd-cancel");   // Cancel only exists while there is a pending change
    const dirty = dr().length > 0 || !!S.dirty;   // a pending draft, or changes already saved at once (pop-up order, part / list moves, card edits)
    if (dirty && !c) { b.before(cancelBtn()); const bar = b.closest(".hd-bar"); bar && fitBar(bar); } else if (!dirty && c) c.remove();
  }
  function draftSave() { draftLabel(); }   // the draft lives in memory only: a page refresh is a Cancel
  try { sessionStorage.removeItem(draftKey()); } catch (e) { /* no storage */ }   // a draft stored by an older build is dropped, never restored
  function queueOp(m) {
    const op = { ...m }; delete op.id; delete op.undo; delete op.__draft; const d = dr(), nm = op.type.slice(12), same = (f) => { const i = d.findIndex(f); return i < 0 ? null : d.splice(i, 1)[0]; };
    if (nm === "resize") {   // a later size of the same item replaces the earlier one; the lists the editor reads follow
      const k = (o) => [o.area_id, o.hash, o.home_uid, o.key].join("|"); same((x) => x.type === op.type && k(x) === k(op));
      const r = op.area_id && Object.values((S.info && S.info.rooms) || {}).find((z) => z.area_id === op.area_id);
      if (r) { if (op.key) r.sizes = { ...(r.sizes || {}), [op.key]: op.rows !== undefined && op.rows !== null ? { columns: op.columns, rows: op.rows } : op.columns }; else r.columns = op.columns; }
    } else if (nm === "home_cards/set" || nm === "room_cards/set") {   // the card lists of Home / a room: the last one wins; the list back at what it was before the draft: no op at all
      const home = nm === "home_cards/set", bk = home ? "home" : op.area_id, B = (S.dBase = S.dBase || {});
      if (!(bk in B)) B[bk] = JSON.stringify(home ? (S.info && S.info.home_cards) || [] : (S.roomCards || {})[op.area_id] || []);
      const i0 = d.findIndex((x) => x.type === op.type && (home || x.area_id === op.area_id)); if (i0 >= 0) d.splice(i0, 1);
      if (home) { if (S.info) S.info.home_cards = op.cards; } else (S.roomCards = S.roomCards || {})[op.area_id] = op.cards;
      if (home) {   // a queued Home order of a unit that is in a group of yours now: dropped (the batch would refuse it, a grouped card has no place in that order)
        const inG = new Set(); let g = false; for (const c of op.cards || []) { if (c && c.type === "heading") { g = true; continue; } if (g && c) inG.add(c.type === "custom:yadash-unit" ? String(c.unit || "") : "home:" + uidOf(c)); }
        for (let i = d.length - 1; i >= 0; i--) if (d[i].type === "yadash/edit/home_place" && (inG.has(d[i].item) || inG.has(d[i].ref))) d.splice(i, 1);
      }
      if (JSON.stringify(op.cards) === B[bk] && !S.flushing) { delete B[bk]; draftSave(); return; }
      if (i0 >= 0) { d.splice(Math.min(i0, d.length), 0, op); draftSave(); return; }   // at the place of the first one: a later Home order that needs it (out of a group) stays after it
    }
    else if (nm === "popup/set") {   // fields of the same pop-up are merged (a later value wins)
      const e = same((x) => x.type === op.type && x.hash === op.hash); if (e) Object.assign(op, { ...e, ...op });
      const P = (S.pops = S.pops || {})[op.hash]; if (P) for (const f of ["hidden", "order", "added"]) if (f in op) P[f] = op[f];
    } else if (/_hide$/.test(op.type) && d.some((x) => JSON.stringify(x) === JSON.stringify(op))) return;
    d.push(op); draftSave();
  }
  function draftCount() {   // the changes the Done button counts: a card list op stands for every card added, removed or changed in it since the draft began (two added cards: 2)
    return dr().reduce((n, o) => {
      const nm = String(o.type || "").slice(12), home = nm === "home_cards/set";
      if (home || nm === "room_cards/set") { const bj = (S.dBase || {})[home ? "home" : o.area_id]; if (bj) { try { const A = JSON.parse(bj).map((c) => JSON.stringify(c)), B = (o.cards || []).map((c) => JSON.stringify(c));
        return n + Math.max(1, B.filter((x) => !A.includes(x)).length, A.filter((x) => !B.includes(x)).length); } catch (e) { /* count it once */ } } }
      if (S.dTied && S.dTied.has(o) && dr().some((x) => x.type === "yadash/edit/home_cards/set")) return n;   // the place of a card taken out of a group: part of that one move, counted with the card list
      return n + 1; }, 0);
  }
  function discardDraft() { S.addedPh = []; S.draft = []; S.hideBack = {}; S.dBase = {}; draftSave(); }
  // hides in the draft (a group / room): the dialogs that list them show the draft, and showing one again just drops its queued op
  const hideKey = (c) => c.type + "|" + (c.name || c.area_id);
  function applyDraftHides(gs) {   // the server's groups with the draft's hides applied (mutates and returns gs)
    const g0 = new Set(dr().filter((o) => o.type === "yadash/edit/group_hide" && o.hidden !== false).map((o) => o.name)), r0 = new Set(dr().filter((o) => o.type === "yadash/edit/room_hide" && o.hidden !== false).map((o) => o.area_id));
    for (const g of gs || []) { if (g0.has(g.name)) g.hidden = true; for (const r of g.rooms || []) if (r0.has(r.area_id)) r.shown = false; }
    return gs;
  }
  function cancelDraftHide(call) {   // true: the hide was only queued, it is dropped (the page shows it again), nothing is written
    const k = hideKey(call), i = dr().findIndex((o) => hideKey(o) === k && o.hidden !== false); if (i < 0) return false;
    dr().splice(i, 1); draftSave(); const b = (S.hideBack || {})[k]; if (S.hideBack) delete S.hideBack[k]; if (b) b(); return true;
  }
  async function flushDraft(onReply) {   // onReply(res): called as soon as the batch is saved, before the page refresh (Done does not wait for that)
     // one batch with every queued op (one write, one regeneration); resolves with the reply, null when nothing was queued
    if (S.flushing) { if (onReply && S.flushRep) S.flushRep.then(onReply); return S.flushing; }
    if (!dr().length) return null;
    let rep, rj; S.flushRep = new Promise((r, j) => { rep = r; rj = j; }); S.flushRep.catch(() => {});   // the batch reply of the running flush (a second caller's onReply waits for it too)
    S.flushing = (async () => {
      const ops = dr().slice(); let base = S.rev || S.snapRev; await watchUpdates();
      if (!base) base = (await hass().callWS({ type: "yadash/edit/options/get" })).revision;
      const upd = nextUpdate(); doneMark("batch sent"); const res = await hass().callWS({ type: "yadash/edit/batch", base_revision: base, ops });
      const sent = new Set(ops);
      S.draft = dr().filter(op => !sent.has(op));
      for (const op of ops) {
        const key = op.type === "yadash/edit/home_cards/set" ? "home" : op.type === "yadash/edit/room_cards/set" ? op.area_id : null;
        if (key && S.dBase) {
          if (S.draft.some(next => next.type === op.type && next.area_id === op.area_id)) S.dBase[key] = JSON.stringify(op.cards);
          else delete S.dBase[key];
        }
      } draftSave(); if (res && res.revision) S.rev = res.revision; doneMark("batch reply"); rep(res); if (onReply) onReply(res);
      if (!res || res.changed !== false) await refreshSoon(upd);
      doneMark("refresh done"); S.flushing = null;   // loadRoomCards waits for a running flush: it must not wait for this one
      S.roomCards = {}; S.pops = {}; await loadRoomCards().catch(() => {});
      return res;
    })().catch((e) => { rj(e); throw e; }).finally(() => { S.flushing = null; });
    return S.flushing;
  }
  async function flushFirst() {   // a call that needs the saved state: every queued op goes out first, in order; the call waits for the batch reply, not for the page refresh after it
    while (dr().length) {
      if (S.flushing) { await S.flushRep; if (dr().length) await S.flushing; continue; }   // ops queued after the running batch: its refresh ends first, then they go in a batch of their own
      await new Promise((ok, no) => { flushDraft(ok).then(ok, no); });
    }
  }
  // A pop-up opened or closed does NOT save the draft: it stays open until Done (Cancel drops it all). The draft only goes out early when a non-draft edit needs the saved state (sendMessagePromise below keeps the order).
  window.addEventListener("beforeunload", (e) => { if (S.edit && dr().length) { e.preventDefault(); e.returnValue = ""; } });   // a reload / leaving the page with unsaved edit-mode changes: the browser asks first (the draft lives in memory only)
  function addMark(label, reset) { if (reset || !S.addT) { S.addT = []; S.addT.t0 = performance.now(); } const t = S.addT; t.push(label + " +" + Math.round(performance.now() - t.t0)); console.info("YADASH edit: add card " + t[t.length - 1]); if (dbgOn()) dbgSet("add", t.slice()); }
  function doneMark(label) { const t = S.doneT; if (!t) return; t.push(label + " +" + Math.round(performance.now() - t.t0)); console.info("YADASH edit: done " + t[t.length - 1]); if (dbgOn()) dbgSet("done", t.slice()); }
  async function doneEdit() {   // Done: the draft goes out as one batch, then edit mode ends with ONE Undo
    if (S.flushing) return;
    S.doneT = []; S.doneT.t0 = performance.now(); doneMark("click");
    busyOn("save", "Saving…", 30000);   // the whole view dims with a spinner until the new page is there (owner 2026-12-11: the small message was easy to miss)
    const wait = { remove: () => busyOff("save") };
    try {
      const first = new Promise((ok, no) => { const f = flushDraft(S.ph ? null : ok); (f || Promise.resolve(null)).then(ok, no); });   // with placeholders: wait for the new page, leaving now would draw the old sizes first; else the batch reply is enough (the page shows the draft)
      const res = await first;
      if (dr().length) {
        wait.remove();
        notice("New changes are waiting. Tap Done to save them.");
        return;
      }
      wait.remove(); setEdit(false); doneMark("edit mode left");
      if (res && res.undo) undoToast(res.undo, "Saved.");
    }
    catch (e) {
      wait.remove();
      if (e && e.code === "stale") { if (await ask("Changed on another device", "Someone changed the dashboard on another device. Nothing was saved. Discard your changes and reload, or keep editing?", "Discard and reload", "Keep editing")) { discardDraft(); await refetch(); await info(true); S.edit && draw(); } }
      else fail("Could not save. Your changes are kept. Tap Done to try again, or Cancel.", e);
    }
  }
  const isAction = (m) => m && m.type === "call_service" && !m.return_response;
  function guardActions(on) {
    const c = connOf();
    if (on && c && !c.__yadashGuard) {
      const orig = { sendMessage: c.sendMessage, sendMessagePromise: c.sendMessagePromise };
      c.__yadashGuard = orig;
      c.sendMessage = function (m, ...r) { if (S.edit && isAction(m)) { console.debug("YADASH: blocked in edit mode", m.domain + "." + m.service); return undefined; } return orig.sendMessage.call(this, m, ...r); };
      c.sendMessagePromise = function (m, ...r) { if (m && m.__probe) { c.__yadashSeen = true; return Promise.resolve({ ok: true }); }   // F1: the self-test at edit start; it never leaves the page
        const dflag = !!(m && m.__draft); if (dflag) { m = { ...m }; delete m.__draft; }   // our own marker never goes to the server
        if (S.edit && isAction(m)) { console.debug("YADASH: blocked in edit mode", m.domain + "." + m.service); return Promise.resolve({ context: null }); }
        const self = this, edit = S.edit && m && typeof m.type === "string" && m.type.startsWith("yadash/edit/"), nm = edit ? m.type.slice(12) : "";
        if (edit && dflag && DRAFT_OPS.has(nm) && m.hidden !== false) {   // a layout action that is already on the page: it joins the draft, nothing is sent until Done
          queueOp(m); Promise.resolve().then(() => { if (!S.saving) { const w = S.waiters || []; S.waiters = []; for (const f of w) f("same"); } }); return Promise.resolve({ ok: true, changed: false, draft: true });
        }
        const send = () => { const pr = orig.sendMessagePromise.call(self, m, ...r);
          if (!(edit && pr && pr.then)) return pr;
          S.saving = (S.saving || 0) + 1;   // an edit call: when its only answer says nothing changed (changed: false) no regeneration and no lovelace_updated follow, so nobody waits for one
          return pr.then((res) => { S.saving--; if (res && res.revision) S.rev = res.revision;
            if (res && res.changed === true) { S.wBusy = (S.wAt || 0) > (S.updAt || 0) && Date.now() - S.wAt < 15000; S.wAt = Date.now(); }   // wBusy: an earlier write had no lovelace_updated yet, so the next one may be the older one (refreshSoon)
            if (res && res.changed !== false && !/(^|\/)(get|info)$|^groups_get$|^hidden_get$|^restore$|^revert$/.test(nm) && !S.dirty) { S.dirty = true; draftLabel(); } if (res && res.changed === false && !S.saving) { const w = S.waiters || []; S.waiters = []; for (const f of w) f("same"); } return res; }, (e) => { S.saving--; throw e; }); };
        return edit && dr().length && !m.preview && !/(^|\/)(get|info)$|^groups_get$|^hidden_get$|^batch$|^restore$|^revert$/.test(nm) ? flushFirst().then(send) : send(); };   // the queued draft goes first; this call goes as soon as the batch is saved (the page refresh after it runs on)
    } else if (!on && c && c.__yadashGuard) { c.sendMessage = c.__yadashGuard.sendMessage; c.sendMessagePromise = c.__yadashGuard.sendMessagePromise; delete c.__yadashGuard; }
  }
  for (const t of ["hass-more-info", "hass-action", "ll-custom"]) window.addEventListener(t, (e) => {   // card actions that do not go through the websocket
    if (!S.edit) return; const path = e.composedPath();
    if (path.some((n) => n instanceof Element && n.classList && (n.classList.contains("hd-modal") || n.classList.contains("hd-layer")))) return;   // our own dialogs (a card preview in the editor stays inert anyway)
    e.stopImmediatePropagation(); e.preventDefault(); console.debug("YADASH: blocked in edit mode", t);
  }, true);
  addEventListener("pagehide", () => guardActions(false));
  const noNativeDrag = (e) => { if (S.edit) e.preventDefault(); };
  const noCardKeys = (e) => {   // Enter / Space on a focused dashboard card must not run its action while editing (our own outlines, dialogs and fields keep their keys)
    if (!S.edit || (e.key !== "Enter" && e.key !== " ")) return;
    const path = e.composedPath(); if (path.some((n) => n instanceof Element && (n.closest ? n.closest(".hd-layer,.hd-modal,.hd-bar,.hd-cog,ha-dialog,ha-md-dialog,ha-form,ha-selector,mwc-menu,ha-menu") : false))) return;
    const hit = fromEvent(e); if (hit.card || (path[0] instanceof Element && path[0].closest && path[0].closest("hui-card,ha-card"))) { e.preventDefault(); e.stopImmediatePropagation(); }
  };
  function bindGestures(on) {
    if (!!S.bound === on) return; S.bound = on;
    document[on ? "addEventListener" : "removeEventListener"]("dragstart", noNativeDrag, true);
    for (const t of ["keydown", "keyup"]) document[on ? "addEventListener" : "removeEventListener"](t, noCardKeys, true);
    for (const [type, fn] of gestureHandlers) document[on ? "addEventListener" : "removeEventListener"](type, fn, { capture: true });
  }
  window.addEventListener("pointermove", (ev) => {   // not "mousemove": a touch tap sends one too (iOS, before click) and the redraw it causes makes iOS drop that click: the first tap on a bar button did nothing
    if (!S.edit || S.dialog || G || ev.pointerType !== "mouse") return;
    const hit = fromEvent(ev); const key = hit.target ? hit.target.key : null;
    if (key !== S.hover) { S.hover = key; draw(); if (hit.target) groupLit(hit.target, true); }   // a section / group heading under the mouse: the whole group lights up (draw() cleared the old tint)
  }, { passive: true });

  function coach() {   // once: the three gestures
    if (S.coachDone || S.dialog || !S.items || !S.items.length) return;
    let seen = false; try { seen = !!localStorage.getItem("yadash_coach_gestures"); } catch (e) { /* no storage */ }
    if (seen) return;
    S.coachDone = true;
    const b = el("div", { class: "hd-coach", role: "status" }, [el("div", {}, [el("b", {}, "Tap"), ": open. A room opens its pop-up."]), el("div", {}, [el("b", {}, "Hold and drag"), ": move."]), el("div", {}, [el("b", {}, "Right-click"), ": settings."])]);
    const close = () => { b.remove(); try { localStorage.setItem("yadash_coach_gestures", "1"); } catch (e) { /* ignore */ } };
    const t = setTimeout(close, 10000);
    window.addEventListener("pointerdown", () => { clearTimeout(t); close(); }, { once: true, capture: true });   // any touch dismisses it (it never blocks the tile under it)
    document.body.append(b);
    b.style.left = Math.max(8, (innerWidth - b.offsetWidth) / 2) + "px"; b.style.bottom = "calc(env(safe-area-inset-bottom,0px) + 84px)";
  }

  // ---------- drag and drop on the dashboard (a room pop-up or a Home pop-up): a card moves inside its own group ----------
  // The Home column: its cards are units with ids (as engine/generator.py uid): type|first entity inside; the server says which unit a card belongs to
  // <ids> pure (docs/yadash/test_colplan.js)
  const firstEntity = (c) => {
    const first = (x) => {
      if (x && typeof x === "object") {
        if (x.type === PH && x.config) return first(x.config);   // a card in a stack shown as a placeholder: its real config
        if (x.yadash_appliance) return x.yadash_appliance;
        if (typeof x.entity === "string" && x.entity) return x.entity;
        for (const k of ["entities", "cards", "card"]) { const v = x[k]; for (const y of Array.isArray(v) ? v : v ? [v] : []) { const r = y && typeof y === "object" ? first(y) : typeof y === "string" && y.includes(".") ? y : ""; if (r) return r; } }
      }
      return "";
    };
    return first(c && c.type === "conditional" && c.card ? c.card : c || {});
  };
  const uidOf = (c) => { c = c && c.type === "conditional" && c.card ? c.card : c || {}; if (c.type === PH && c.config) c = c.config; return (c.yadash_type || c.type || "") + "|" + firstEntity(c); };   // a card converted to Bubble keeps its first type in yadash_type: the ids of home_units (order, sizes) are made before the conversion
  // </ids>
  const room0 = () => !!(openRoom() || openPop());
  const homeUnit = (t) => {   // { kind: "items" | "tiles", id } of a Home column card, or null
    const u = (S.info && S.info.home_units) || {}; if (!(["home", "carousel", "player"].includes(t.kind) || t.home) || !u.map || room0()) return null;
    if (t.home) { const id = (u.extra || [])[t.index]; return id ? { kind: "items", id } : null; }   // an added card: its unit (a group: the heading + its cards)
    const bar = cfgOf(t.node) || {};   // the talk bar: its two cards only change places with each other. Not by id: the assist button's chips id is also a media player chips row's
    if (bar.type === "custom:tts-pill") return { kind: "bar", id: "talk" };
    if (CHIPS_T.has(bar.type) && JSON.stringify(bar).includes('"#assistant"')) return { kind: "bar", id: "assist" };
    const id = uidOf(cfgOf(t.node));
    if ((u.tiles || []).includes(id)) return { kind: "tiles", id };   // before the map: the map also holds every top tile (-> its unit, e.g. the "top-tiles" stack of five or more): a tile moves within the row
    if (u.map[id]) return { kind: "items", id: u.map[id] };
    return null;
  };
  const combId = (t) => {   // the id of a Home unit or room group heading in the combined Home sequence (info.home_units.items holds the groups), or null
    const items = ((S.info && S.info.home_units) || {}).items || []; if (room0() || foreignPop() || !items.some((u) => String(u).startsWith("group:"))) return null;
    const hu = homeUnit(t); const id = t.kind === "floors" ? "group:" + t.floor : hu && (hu.kind === "items" || inItems(hu)) ? hu.id : null;
    return id && items.includes(id) ? id : null;
  };
  const inItems = (hu) => !!hu && (((S.info && S.info.home_units) || {}).items || []).includes(hu.id);   // a unit that is also in the sequence of the page's units (e.g. Energy, a tile, and Alerts): the server moves it next to a unit of the other list too
  const sameSeq = (a, b) => !!a && !!b && (a.kind === b.kind || (inItems(a) && inItems(b)));
  function unitNode(t, unitId) {   // the card the whole unit is (a stack around the card that was found): its box is what moves
    let best = null;
    for (let e = t.node; e; e = e.parentElement || (e.getRootNode && e.getRootNode().host)) {
      if (e.nodeType !== 1) continue; const c = cfgOf(e); if (!c) continue;
      if (uidOf(c) === unitId.replace(/#\d+$/, "")) best = e; else if (best && c.type && c.type !== "conditional") break;
    }
    return best;
  }
  const listOf = (room, e) => { const L = (S.roomLists || {})[room.area_id] || {}; for (const k of ["sliders", "openings", "devices", "appliances"]) if ((L[k] || []).length > 1 && L[k].includes(e)) return [k, L[k]]; return null; };
  function dragInfo(t) {   // the group this item can be reordered in: { all: [the targets of the group, in page order] } or null
    const room = openRoom(); const pop = !room && openPop();
    if (combId(t)) {   // a Home unit or a Home group (heading + its cards): one sequence; a unit of several cards counts once
      const firsts = new Map(); for (const x of (S.items || []).map((z) => z.t)) { const id = combId(x); if (id && !firsts.has(id)) firsts.set(id, x.key); }
      if (firsts.size < 2) return null;
      return { same: (x) => { const id = combId(x); return !!id && firsts.get(id) === x.key; }, room: null, pop: null, unit: homeUnit(t) };
    }
    if (!room && !pop && !foreignPop() && t.kind === "floors" && ((S.info && S.info.groups) || []).includes(t.floor)) {   // a group heading of the Home screen moves among the groups
      const same = (x) => x.kind === "floors" && ((S.info && S.info.groups) || []).includes(x.floor);
      return (S.items || []).filter((x) => same(x.t)).length < 2 ? null : { same, room: null, pop: null };
    }
    if (room && t.kind === "part") { const n = (S.items || []).filter((x) => x.t.kind === "part").length; return n < 2 ? null : { same: (x) => x.kind === "part", room, pop: null }; }
    if (!room && !pop && !foreignPop() && (["home", "carousel", "player"].includes(t.kind) || t.home)) {   // a Home column card: its unit moves among the units (tiles: among the top tiles)
      const hu = homeUnit(t); if (!hu) return null;
      const all = (S.items || []).map((x) => x.t).filter((x) => sameSeq(homeUnit(x), hu));
      const firsts = new Map(); for (const x of all) { const id = homeUnit(x).id; if (!firsts.has(id)) firsts.set(id, x.key); }
      if (firsts.size < 2) return null;
      return { same: (x) => { const h2 = homeUnit(x); return sameSeq(h2, hu) && firsts.get(h2.id) === x.key; }, room: null, pop: null, unit: hu };
    }
    if (!room && !pop && !foreignPop() && t.kind === "room") {   // a room tile of the Home screen moves inside its group
      const sl = (x) => String(x.key).replace(/^#/, ""); const g = ((S.info && S.info.group_rooms) || []).find((l) => l.includes(sl(t))); if (!g || (g.length < 2 && ((S.info.group_names || []).filter(Boolean).length < 2))) return null;   // alone in its group: it can still move into another group
      return { same: (x) => x.kind === "room" && g.includes(sl(x)), room: null, pop: null };
    }
    if (!room && !pop) return null;
    const P = pop && S.pops && S.pops[pop]; let same;
    const mixed = room && t.kind === "card" && t.entity ? listOf(room, t.entity) : null;
    if (mixed) same = (x) => x.kind === "card" && mixed[1].includes(x.entity);   // lists that mix kinds move as one: the light sliders (main + featured), the doors and windows
    else if (room && t.kind === "card" && t.entity) {
      const g = ((S.roomGroups || {})[room.area_id] || []).find((l) => l.includes(t.entity)) || [t.entity], pt = partOf(t), pk = pt && pt.part;
      const ownHere = (x) => x.kind === "custom" && !x.home && !!pk && (partOf(x) || {}).part === pk;   // the cards you added in the same group: it moves among them too (your card's place is stored next to it)
      if (g.length < 2 && !(S.items || []).some((x) => ownHere(x.t))) return null;
      same = (x) => (x.kind === "card" && g.includes(x.entity)) || ownHere(x);
    } else if (room && t.kind === "custom") same = (x) => (x.kind === "custom" && !x.home) || (x.kind === "card" && !!x.entity);   // a card of your own (also a lone one: a hold lifts the card itself, not its part) goes anywhere among the room's cards, into any group (rooms.<r>.own_place)
    else if (pop && t.kind === "card" && t.pkey) {   // inside the column (layout stack) it sits in: a card keeps its column on wide screens
      if (!P || (P.cards || []).length < 2) return null;
      const col = (x) => { for (let e = x.node.parentElement || (x.node.getRootNode() || {}).host; e; e = e.parentElement || (e.getRootNode() || {}).host) if (/^hui-(vertical|horizontal)-stack-card$/.test(e.localName) || e.localName === "popup-card") return e; return null; };
      const mine = col(t); same = (x) => x.kind === "card" && !!x.pkey && col(x) === mine;
    }
    else if (pop && t.kind === "custom") { if (!P || (P.added || []).length < 2) return null; same = (x) => x.kind === "custom"; }
    else return null;
    return { same, room, pop };
  }
  function partOf(t) {   // in a room pop-up: the part (section) a card without its own group sits in (a media player, its carousel, the talk field...), which a hold drags instead
    if (!openRoom() || t.kind === "part" || !t.node) return null;
    for (const x of S.items || []) { const p = x.t; if (p.kind !== "part" || !p.members) continue;
      for (let e = t.node; e; e = e.parentElement || (e.getRootNode && e.getRootNode().host)) if (p.members.includes(e)) return dragInfo(p) ? p : null; }
    return null;
  }
  function outHead(t) {   // an outdoor card of the Outside group (no unit of its own): the group's heading target, so a hold drags the whole group
    if (t.kind !== "home" || t.section !== "outside" || room0()) return null;
    const ids = ((((S.info || {}).home_units || {}).sections || {}).items || {}).outside || [];
    const h = (S.items || []).map((x) => x.t).find((x) => x.kind === "floors" && ids.includes("group:" + x.floor));
    return h && dragInfo(h) ? h : null;
  }
  const movable = (t) => t.fixed ? null : (dragInfo(t) ? t : partOf(t) || outHead(t));   // what a hold on t moves: t itself, its part, its group heading, or nothing
  function groupOf(t) {   // the items of t's group (page order) and t's place in it
    const di = dragInfo(t); if (!di) return null;
    const list = S.items.map((x) => x.t).filter((x) => x.node.isConnected && di.same(x));
    let index = list.findIndex((x) => x.key === t.key);
    if (index < 0 && homeUnit(t)) { const hu = homeUnit(t); index = list.findIndex((x) => { const h2 = homeUnit(x); return hu && h2 && h2.id === hu.id; }); }   // another card of the same unit
    return index < 0 ? null : { list, index, ...di };
  }
  function scroller(n) {   // the nearest ancestor (through shadow roots) that scrolls vertically
    for (let e = n; e; e = e.parentElement || (e.getRootNode && e.getRootNode().host)) {
      if (e.nodeType !== 1) continue;
      const o = getComputedStyle(e).overflowY; if ((o === "auto" || o === "scroll") && e.scrollHeight > e.clientHeight + 2) return e;
    }
    return null;
  }
  // <planParts> pure (docs/yadash/test_colplan.js): the card configs of a pop-up (page order) + the server's parts -> the section ranges. byId: server id -> index in cfgs.
  function planParts(cfgs, parts, pm) {
    const seen = {}; const byId = new Map(), headings = new Map();
    cfgs.forEach((c, i) => {
      const u = uidOf(c); const k = (seen[u] = (seen[u] || 0) + 1); byId.set(k > 1 ? u + "#" + k : u, i);
      if (c.type === "heading" && c.yadash_part && !headings.has(c.yadash_part)) headings.set(c.yadash_part, i);
    });
    const starts = [];
    const own = (p) => { const x = p.ids.filter((i) => !/^heading\|/.test(i)); return x.length ? x : p.ids; };   // a heading by its cards: all headings share one id, numbered in page order, so a part moved in edit mode (before Done) would take another part's heading number
    for (const p of parts) {
      if (p.key === "tts") continue;   // the talk field is fixed (first): no part, no drop place; a hold + release still opens its dialog
      const heading = headings.get(p.key) ?? -1;
      let s0 = heading >= 0 ? heading : Math.min(...own(p).map(i => byId.get(i) ?? Infinity));
      if (!isFinite(s0)) continue;
      // Older dashboards have no section marker. Only claim a heading if the part actually has one.
      if (heading < 0 && s0 > 0 && p.ids.some(i => /^heading\|/.test(i)) && cfgs[s0].type !== "heading" &&
          cfgs[s0 - 1].type === "heading" && !cfgs[s0 - 1].yadash_part) s0 -= 1;
      starts.push([s0, p]);
    }
    // a media player (its stack, a carousel) is a section of its own: never part of the section around it (its part when the server has one, else a fence)
    const media = cfgs.map((c, i) => (c.type === "custom:media-carousel" || !!pm[firstEntity(c)] ? i : -1)).filter((i) => i >= 0);
    const owner = (i) => parts.find((q) => q.key !== "tts" && q.ids.some((id) => byId.get(id) === i)) || null;
    const lastOf = (p) => Math.max(...own(p).map(i => (/^heading\|/.test(i) ? headings.get(p.key) : null) ?? byId.get(i) ?? -1)) + 1;
    return { byId, ranges: sectionRanges(cfgs.length, starts, media.map((i) => [i, owner(i)]), lastOf) };
  }
  // </planParts>
  // <sectionRanges> pure (docs/yadash/test_colplan.js): the card ranges of a pop-up's sections. starts: [[index, part]] (a section from its first card or
  // heading), media: [[index, its part or null]] (a player: a section of one card, or a fence), lastOf(part): the end of the last section (its own last card + 1).
  // -> [[start, end, part or null]], no overlaps, a player never inside another section.
  function sectionRanges(count, starts, media, lastOf) {
    const at = new Map();
    for (const [i, p] of starts) if (!at.has(i)) at.set(i, p);
    const last = new Map(); for (const [i, p] of media) if (p) last.set(p, i);   // a part of several player cards (one conditional per source): they are one section, first to last
    const done = new Set();
    for (const [i, p] of media) {
      if (p && done.has(p)) continue; if (p) done.add(p);
      const e = p ? last.get(p) : i;
      if (p) for (const [k, v] of [...at]) if ((v === p && k !== i) || (k > i && k <= e)) at.delete(k);   // the player's own part: just the player(s)
      const was = at.get(i); at.set(i, p || null);
      if (e + 1 < count && !at.has(e + 1)) at.set(e + 1, was && was !== p ? was : null);   // after it: the section that started on it, else a fence until the next one starts
    }
    const idx = [...at.keys()].sort((a, b) => a - b); const seen = new Set(); const out = [];
    idx.forEach((i, k) => {
      const p = at.get(i); const end = k + 1 < idx.length ? idx[k + 1] : p ? Math.min(count, Math.max(i + 1, lastOf(p))) : i + 1;
      if (end > i) out.push([i, end, p && !seen.has(p) ? p : null]); if (p) seen.add(p);   // a part cut in two by a player: its first range only
    });
    return out;
  }
  // </sectionRanges>
  // <roomMove> a room tile dragged onto another group, pure (docs/yadash/test_roommove.js runs it with node): cands = the items of the page
  // [{ kind: "room" | "floors", group: the group's name (null: Other, no rules), area: the room's area id (rooms), rect, mine: it is in the lifted tile's own group }], pt = the pointer.
  // -> null (not over another group's item), "bad" (over one that cannot take a room), or { group, ref (area id or null = first), after, rect } : a tile = before / after it (its
  // left / right half), a group heading = first in that group.
  function firstUnit(hu, skip) {   // the first Home unit that is no top tile (home_units.items without home_units.tiles), not `skip`: the card a drop over the tile row goes before / after
    const tiles = (hu && hu.tiles) || []; return ((hu && hu.items) || []).find((u) => !tiles.includes(u) && u !== skip && !String(u).startsWith("group:")) || null;
  }
  function roomSlot(cands, group, ref, after, hl, hdr) {   // where the room sits after the save: the tile's own cell, the next free cell of that row, else the first cell of the next row; always inside the group
    const T = cands.filter((c) => c.kind === "room" && c.group === group).map((c) => c.rect), gap = 8;
    const fl = cands.find((c) => c.kind === "floors" && c.group === group); if (fl) hl = fl.rect; if (fl && !hdr) hdr = fl.hdr;   // the group box, not the tile that was hit
    const clamp = (q) => T.length && hl ? { left: Math.max(hl.left, Math.min(q.left, hl.left + hl.width - q.width)), top: Math.max(hl.top, q.top), width: q.width, height: q.height } : q;
    if (!hl) hl = (T[0] ? { left: Math.min(...T.map((r) => r.left)), top: Math.min(...T.map((r) => r.top)), width: Math.max(...T.map((r) => r.left + r.width)) - Math.min(...T.map((r) => r.left)), height: Math.max(...T.map((r) => r.top + r.height)) - Math.min(...T.map((r) => r.top)) } : null);
    const rc = ref ? cands.find((c) => c.kind === "room" && c.group === group && c.area === ref) : null;
    if (rc) { const q = rc.rect; if (!after) return clamp({ left: q.left, top: q.top, width: q.width, height: q.height });
      const nx = q.left + q.width + gap; if (!hl || nx + q.width <= hl.left + hl.width + 1) return clamp({ left: nx, top: q.top, width: q.width, height: q.height });
      const cw = Math.min(...T.map((r) => r.width)), ch = Math.min(...T.map((r) => r.height));   // a new row: one ordinary cell (a full-width tile above must not make the slot full width)
      return clamp({ left: Math.min(...T.map((r) => r.left)), top: q.top + q.height + gap, width: cw, height: ch }); }
    if (T.length) { const f = T.reduce((a, r) => (r.top < a.top - 4 || (Math.abs(r.top - a.top) <= 4 && r.left < a.left) ? r : a), T[0]); return clamp({ left: f.left, top: f.top, width: f.width, height: f.height }); }   // the first cell
    return hdr ? { left: hdr.left, top: hdr.top + hdr.height + gap, width: Math.min(hdr.width, 160), height: 72 } : null;   // an empty group: under its heading
  }
  function roomMoveTarget(cands, pt) {   // a floors cand: rect = the whole group (heading + tiles), hdr = its heading, last = its last room (a drop on the empty part of the group appends)
    const inR = (q) => pt.x >= q.left && pt.x <= q.left + q.width && pt.y >= q.top && pt.y <= q.top + q.height;
    for (const c of cands) {   // a tile first: before / after it
      if (c.kind !== "room" || c.mine || !inR(c.rect)) continue;
      if (!c.group) return "bad";
      const wide = !!c.grp && c.rect.width > 0.8 * c.grp.width;   // a full-width tile: its upper half is "before", its lower half "after" (a new row), not left / right
      const after = wide ? pt.y > c.rect.top + c.rect.height / 2 : pt.x > c.rect.left + c.rect.width / 2;
      return { group: c.group, ref: c.area, after, rect: wide ? { left: c.rect.left, top: c.rect.top + (after ? c.rect.height / 2 : 0), width: c.rect.width, height: c.rect.height / 2 } : { left: c.rect.left + (after ? c.rect.width / 2 : 0), top: c.rect.top, width: c.rect.width / 2, height: c.rect.height }, hl: c.grp || c.rect, slot: roomSlot(cands, c.group, c.area, after, c.grp || c.rect, null) };
    }
    for (const c of cands) {   // then the group itself: its heading puts the room first, its empty part last
      if (c.kind !== "floors" || c.mine) continue;
      let hit = inR(c.rect);
      if (!hit && c.group) {   // just below the group (a full last row, the gap to the next group): still this group, the last place
        const bot = c.rect.top + c.rect.height, nxt = Math.min(Infinity, ...cands.filter((z) => z.kind === "floors" && z !== c && z.rect.top >= bot - 1 && z.rect.left < c.rect.left + c.rect.width && z.rect.left + z.rect.width > c.rect.left).map((z) => z.rect.top));
        hit = pt.x >= c.rect.left && pt.x <= c.rect.left + c.rect.width && pt.y > bot && pt.y <= Math.min(bot + 48, nxt);
      }
      if (!hit) continue;
      if (!c.group) return "bad";
      const head = !c.hdr || inR(c.hdr);
      if (!head) {   // inside the group, on no tile (the gap between two tiles, the free end of a row): the nearest place of that row, not the end of the group
        const row = cands.filter((z) => z.kind === "room" && !z.mine && z.group === c.group && pt.y >= z.rect.top - 7 && pt.y <= z.rect.top + z.rect.height + 7).sort((a, b) => a.rect.left - b.rect.left);
        if (row.length && inR(c.rect)) {
          const nx = row.find((z) => z.rect.left + z.rect.width / 2 > pt.x), r = nx || row[row.length - 1], aft2 = !nx;
          return { group: c.group, ref: r.area, after: aft2, rect: { left: r.rect.left + (aft2 ? r.rect.width / 2 : 0), top: r.rect.top, width: r.rect.width / 2, height: r.rect.height }, hl: c.rect, slot: roomSlot(cands, c.group, r.area, aft2, c.rect, c.hdr) };
        }
      }
      const ref = head || !c.last ? null : c.last, aft = !head && !!c.last;
      return { group: c.group, ref, after: aft, rect: head ? (c.hdr || c.rect) : c.rect, hl: c.rect, slot: roomSlot(cands, c.group, ref, aft, c.rect, c.hdr) };
    }
    return null;
  }
  // </roomMove>
  // <colPlan> a drag preview in columns, pure (docs/yadash/test_colplan.js runs it with node): R = the items' rects, from = the lifted one, to = where it lands.
  // Only the items in the lifted one's column band move: those it passes, by its own height + the gap next to it (gaps, also negative ones, stay as they were);
  // the slot is its own size where it lands. A target in another column: the slot there, nothing moves.
  // A row of the band (items side by side, all overlapped by the lifted one: it is too wide to sit beside any of them) moves as one: the lifted item
  // lands before the row's first item (moving up) or after its last (moving down), as the stored order and the regenerated grid do.
  function rowOf(R, from, to) {   // the band items in the same row as item to (to itself included), the lifted one left out
    const f = R[from], t = R[to]; const inBand = (q) => q.left < f.left + f.width - 24 && q.left + q.width > f.left + 24;
    const row = R.map((q, j) => j).filter((j) => j !== from && inBand(R[j]) && Math.abs(R[j].top - t.top) < 24);
    const apart = row.every((a, i) => row.every((b, k) => k <= i || R[a].left + R[a].width - 24 <= R[b].left || R[b].left + R[b].width - 24 <= R[a].left));   // truly side by side (never stacked or one inside the other)
    return apart ? row : [to];
  }
  function rowTo(R, from, to) {   // where the lifted item really lands for a pointer over item to: the row's first (up) / last (down) item in page order
    if (to < 0 || to === from || !R[to]) return to;
    const f = R[from]; if (!(R[to].left < f.left + f.width - 24 && R[to].left + R[to].width > f.left + 24)) return to;   // another column: no row there
    const row = rowOf(R, from, to); if (row.length < 2) return to;
    return R[to].top < R[from].top ? Math.min(...row) : Math.max(...row);
  }
  function colPlan(R, from, to, below, right) {   // below: the pointer is in the lower half of item to (another page column: it lands after it, else before; unset: by page order)
    const f = R[from]; const dy = R.map(() => 0);
    if (to < 0 || to === from || !R[to]) return { dy, slot: null };
    const inBand = (q) => q.left < f.left + f.width - 24 && q.left + q.width > f.left + 24;
    const band = R.map((q, j) => j).filter((j) => inBand(R[j])).sort((a, b) => R[a].top - R[b].top);
    if (band.indexOf(to) < 0) {   // a target outside the lifted one's band: in the other page column (the rooms column) the lifted one leaves its column and goes in there
      const col = (j) => {   // the page column of item j: the x range of the items whose ranges touch it (a grid's own gaps are 8 px, the gap between columns is wider)
        let L = R[j].left, Rr = R[j].left + R[j].width, grow = true;
        while (grow) { grow = false; for (const q of R) if (q.left <= Rr + 12 && q.left + q.width >= L - 12 && (q.left < L || q.left + q.width > Rr)) { L = Math.min(L, q.left); Rr = Math.max(Rr, q.left + q.width); grow = true; } }
        return [L, Rr];
      };
      const cf = col(from), ct = col(to);
      if (ct[0] <= cf[1] && cf[0] <= ct[1]) {   // the same page column (a narrow item beside it): nothing moves; beside the target (its row, free columns) the pointer's side decides before / after it in the order, the grid then flows them into one row
        const beside = right !== undefined && Math.abs(R[to].top - f.top) < Math.max(24, f.height / 2), aft = beside ? !!right : undefined;
        const w = Math.min(f.width, ct[1] - ct[0]), lx = beside && aft ? R[to].left + R[to].width + 8 : R[to].left;
        return { dy, after: aft, row: beside ? [to] : undefined, beside, slot: { left: beside ? Math.max(ct[0], Math.min(lx, ct[1] - w)) : R[to].left, top: R[to].top, width: f.width, height: f.height } };
      }
      const inCol = (q, c) => q.left >= c[0] - 1 && q.left + q.width <= c[1] + 1;
      const pf = band.indexOf(from), gA = pf + 1 < band.length ? R[band[pf + 1]].top - (f.top + f.height) : 8;
      band.forEach((j, p) => { if (p > pf) dy[j] = -(f.height + gA); });   // its own column closes up
      const after = below !== undefined ? !!below : to > from;
      const tc = R.map((q, j) => j).filter((j) => j !== from && inCol(R[j], ct)).sort((a, b) => R[a].top - R[b].top);
      const row = tc.filter((j) => Math.abs(R[j].top - R[to].top) < 24); if (!row.length) row.push(to);   // the target's row there (items side by side: the lifted one lands before / after the whole row)
      const tTop = Math.min(...row.map((j) => R[j].top)), tBot = Math.max(...row.map((j) => R[j].top + R[j].height)), t = { left: R[to].left, top: tTop, height: tBot - tTop };
      const nx = tc.find((j) => R[j].top >= t.top + t.height - 1); const g = nx !== undefined ? R[nx].top - (t.top + t.height) : 8;
      tc.forEach((j) => { if (R[j].top >= (after ? t.top + t.height - 1 : t.top - 1)) dy[j] = f.height + g; });   // the target column opens: the items from the drop place on move down
      const w = Math.min(f.width, ct[1] - ct[0]);
      return { dy, after, row, slot: { left: Math.max(ct[0], Math.min(t.left, ct[1] - w)), top: after ? t.top + t.height + g : t.top, width: w, height: f.height } };
    }
    const row = rowOf(R, from, to); const wide = row.length > 1;   // the lifted one covers a whole row: the row is the target
    const pf = band.indexOf(from), pt = wide ? (R[to].top < f.top ? Math.min(...row.map((j) => band.indexOf(j))) : Math.max(...row.map((j) => band.indexOf(j)))) : band.indexOf(to);
    const gapAt = (p) => (p >= 0 && p + 1 < band.length ? R[band[p + 1]].top - (R[band[p]].top + R[band[p]].height) : null);   // the gap below the item at rank p (negative: they overlap)
    const gA = gapAt(pf), gB = gapAt(pf - 1);
    const Dn = f.height + (gA !== null ? gA : gB !== null ? gB : 8), Up = f.height + (gB !== null ? gB : gA !== null ? gA : 8);
    const inRow = (j) => wide && row.includes(j);
    band.forEach((j, p) => { if (pt > pf && (p > pf && p <= pt || inRow(j))) dy[j] = -Dn; else if (pt < pf && (p >= pt && p < pf || inRow(j))) dy[j] = Up; });
    const rTop = wide ? Math.min(...row.map((j) => R[j].top)) : R[to].top, rBot = wide ? Math.max(...row.map((j) => R[j].top + R[j].height)) : R[to].top + R[to].height;
    return { dy, slot: { left: f.left, top: pt > pf ? rBot - f.height : rTop, width: f.width, height: f.height } };
  }
  // </colPlan>
  // ---------- Home groups of your own (a heading in home.extra_cards starts one): a Home card moves into a group, inside it, or out of it ----------
  const HREF = "custom:yadash-unit";   // the home.extra_cards entry for a generated Home unit moved into a group (engine/generator.py puts the unit there)
  const hgList = () => { const L = homeCards(), out = []; L.forEach((c, i) => { if (c && c.type === "heading") out.push({ h: i, name: String(c.heading || "").trim() || "Group" }); }); out.forEach((g, k) => { g.end = k + 1 < out.length ? out[k + 1].h : L.length; }); return out; };
  const hgOfIdx = (i) => (i >= 0 ? hgList().find((g) => i > g.h && i < g.end) || null : null);
  function hgFor(t) {   // a Home card that can go into a group: { idx } (its place in home.extra_cards) or { idx: -1, unit } (a generated unit in no group), or null
    if (!t || !t.node || room0() || foreignPop() || !S.info || !hgList().length) return null;
    const L = homeCards();
    if (t.home) return L[t.index] && L[t.index].type !== "heading" ? { idx: t.index } : null;
    if (!["home", "card", "player"].includes(t.kind)) return null;
    const ref = (u) => L.findIndex((c) => c && c.type === HREF && String(c.unit || "").replace(/#\d+$/, "") === u);   // already moved into a group: its entry there
    const own = uidOf(cfgOf(t.node)) || "", mp = (S.info.home_units || {}).map || {}, ent = own.split("|")[1], j0 = [own, mp[own], ...(ent ? Object.keys(mp).filter((k) => k.split("|")[1] === ent && mp[k] === mp[own]) : [])].filter(Boolean).map((u) => ref(String(u).replace(/#\d+$/, ""))).find((i) => i >= 0); if (j0 !== undefined) return { idx: j0 };
    const hu = homeUnit(t); if (!hu || hu.kind !== "items" || /^(media|home:|group:)/.test(hu.id)) return null;   // a generated Home unit (also a card in a stack, e.g. a climate card): not the media players, a top tile or a room group
    const id = hu.id.replace(/#\d+$/, ""); if (!id || /\|$/.test(id)) return null;   // a unit with no entity (the alerts row): stays
    const j = ref(id); if (j >= 0) return { idx: j };
    return { idx: -1, unit: hu.id };
  }
  function hgRects(skipKey) {   // each group: the box of its heading and its cards together, and each card's box (plain numbers, measured now)
    const its = (S.items || []).map((x) => x.t).filter((x) => x.node.isConnected);
    const box = (x) => { const q = (x.box || x.node).getBoundingClientRect(); return { left: q.left, top: q.top, width: q.width, height: q.height }; };
    return hgList().map((g) => {
      const head = its.find((x) => x.home && x.index === g.h); if (!head) return null;
      const mem = its.filter((x) => x.key !== skipKey).map((x) => ({ x, f: hgFor(x) })).filter((m) => m.f && m.f.idx > g.h && m.f.idx < g.end).map((m) => ({ idx: m.f.idx, r: box(m.x) })).filter((m) => m.r.width >= 1);
      const hr = box(head); let l = hr.left, tp = hr.top, r = hr.left + hr.width, b = hr.top + hr.height + (mem.length ? 0 : 56);   // an empty group: its heading and room for a card under it
      for (const m of mem) { l = Math.min(l, m.r.left); tp = Math.min(tp, m.r.top); r = Math.max(r, m.r.left + m.r.width); b = Math.max(b, m.r.top + m.r.height); }
      return { ...g, mem, rect: { left: l, top: tp, width: r - l, height: b - tp } };
    }).filter(Boolean);
  }
  function hgHit(gs, x, y, dy) {   // the group under the pointer (boxes measured at the lift, dy: scrolled since): the group, and the card it lands beside (at, after), or null
    const sh = (q) => ({ left: q.left, top: q.top - dy, width: q.width, height: q.height });
    for (const g of gs) {
      const R = sh(g.rect); if (x < R.left - 8 || x > R.left + R.width + 8 || y < R.top - 8 || y > R.top + R.height + 8) continue;
      for (const m of g.mem) { const q = sh(m.r); if (x >= q.left && x <= q.left + q.width && y >= q.top && y <= q.top + q.height) { const wide = q.width > R.width * 0.75; return { ...g, R, q, at: m.idx, after: wide ? y > q.top + q.height / 2 : x > q.left + q.width / 2, wide }; } }
      return { ...g, R };   // its heading or a free spot: at the end of the group
    }
    return null;
  }
  function hgCards(f, hit) {   // home.extra_cards after the move; hit null: out of its group (an added card goes before the first group, a generated one back to its own place)
    const L = homeCards().slice(); let item;
    if (f.idx >= 0) { item = L[f.idx]; L.splice(f.idx, 1); } else item = { type: HREF, unit: f.unit };
    const fix = (i) => (f.idx >= 0 && i > f.idx ? i - 1 : i);
    let to;
    if (!hit) { if (item.type === HREF) return L; to = fix(hgList()[0].h); }
    else to = hit.at !== undefined ? fix(hit.at) + (hit.after ? 1 : 0) : fix(hit.end);
    L.splice(to, 0, item); return L;
  }
  function hgShow(hit, hl, drop) {   // the target: the whole group framed, a bar where the card lands
    if (!hit) { hl.style.display = "none"; drop.style.display = "none"; return; }
    Object.assign(hl.style, { display: "", left: hit.R.left - 6 + "px", top: hit.R.top - 6 + "px", width: hit.R.width + 12 + "px", height: hit.R.height + 12 + "px" });
    if (!hit.q) { drop.style.display = "none"; return; }
    const q = hit.q, bar = hit.wide ? { left: q.left, top: (hit.after ? q.top + q.height : q.top) - 4, width: q.width, height: 8 } : { left: (hit.after ? q.left + q.width : q.left) - 4, top: q.top, width: 8, height: q.height };
    Object.assign(drop.style, { display: "", left: bar.left + "px", top: bar.top + "px", width: bar.width + "px", height: bar.height + "px" });
  }
  const hgCell = (t) => t && t.node && t.node.isConnected ? gridCell(t.box || t.node) : null;
  function hgOut(t, grid, x, y) {   // a card leaving its group: the Home card outside every group of yours next to the pointer (it lands before / after it), or null
    let best = null, bd = 1e9;
    for (const c of (S.items || []).map((i) => i.t)) {
      if (!c || c === t || c.key === t.key || !(["home", "carousel", "player"].includes(c.kind) || c.home) || hgHead(c)) continue;
      const hu = homeUnit(c); if (!hu || hu.kind !== "items" || /^group:/.test(hu.id)) continue;
      const f = hgFor(c); if (f && hgOfIdx(f.idx)) continue;
      const cell = hgCell(c); if (!cell || cell.parentNode !== grid || cell.closest(".hd-new")) continue;
      const q = cell.getBoundingClientRect(); if (q.width < 1 || q.height < 1) continue;
      const dx = Math.max(q.left - x, 0, x - q.right), dy = Math.max(q.top - y, 0, y - q.bottom), d = dx * dx + dy * dy;
      if (d < bd) { bd = d; const wide = q.width > grid.getBoundingClientRect().width * 0.75; best = { t: c, cell, q, id: hu.id, wide, after: wide ? y > q.top + q.height / 2 : x > q.left + q.width / 2 }; }
    }
    return best && bd <= 120 * 120 ? best : null;
  }
  function hgSpot(t, idx, hit, out) {   // where the card goes: { at: the cell it goes before / after, after }, or null
    const cell = hgCell(t); if (!cell) return null; const grid = cell.parentNode;
    let at = null, after = true;
    if (out) { at = out.cell; after = out.after; }
    else if (hit) {
      const cellOf = (i) => { const m = (S.items || []).map((z) => z.t).find((z) => z.key !== t.key && (z.home ? z.index === i : (hgFor(z) || {}).idx === i)); return hgCell(m); };
      if (hit.at !== undefined) { at = cellOf(hit.at); after = !!hit.after; }
      else { for (let i = hit.end - 1; i >= hit.h && !at; i--) if (i !== idx) at = cellOf(i); after = true; }   // at the end of the group: after its last card (or its heading)
    }
    return at && at !== cell && at.parentNode === grid ? { cell, at, after } : null;
  }
  function hgMove(cell, at, after, from) {   // the cell goes before / after another one; every card that moves slides there (from: where the moved one starts, e.g. the ghost)
    const grid = cell.parentNode, kids = [...grid.children], r0 = new Map(kids.map((k) => [k, k.getBoundingClientRect()]));
    if (at) { if (after) at.after(cell); else at.before(cell); }
    for (const k of kids) {
      const a = k === cell && from ? from : r0.get(k), b = k.getBoundingClientRect(); if (!a || b.width < 1) continue;
      const dx = a.left - b.left, dy = a.top - b.top; if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      k.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  }
  function hgPlace(t, idx, hit, out, from) {   // the dropped card moves on the page at once (draft: nothing is saved until Done) and slides into place; false: it cannot (the page waits for the save)
    try { const sp = hgSpot(t, idx, hit, out); if (!sp) return false; hgMove(sp.cell, sp.at, sp.after, from); return true; }
    catch (e) { console.warn("YADASH edit: group place", e); return false; }
  }
  async function hgCommit(t, cards, name, placed, out, item) {   // placed: the page shows it already, so the change joins the draft (saved at Done); else one save now and the page rebuilds
    if (!placed) return commitMove(t, { hg: { cards, name } }, false, false, undefined, false);
    await hass().callWS({ type: "yadash/edit/home_cards/set", cards, undo: true, __draft: true });
    if (out && item && out.id && out.id !== item) await hass().callWS({ type: "yadash/edit/home_place", kind: "items", item, ref: out.id, after: !!out.after, __draft: true }).then(() => { const o = dr().slice().reverse().find((x) => x.type === "yadash/edit/home_place" && x.item === item); if (o) (S.dTied = S.dTied || new WeakSet()).add(o); draftLabel(); });   // out of the group: at the spot it was dropped (one move: Done counts it once)
    setTimeout(() => { if (S.edit && !G) draw(); }, 260);   // the outlines after the slide
  }
  function hgDrag(t, f, g0) {   // a card in a group of your own: over a group it lands there (beside a card, or at the end), elsewhere it leaves the group
    const src = t.box || t.node, q0 = src.getBoundingClientRect(); if (q0.width < 1) return null;
    const k = KINDS[t.kind] || KINDS.custom, own = hgOfIdx(f.idx);
    const w = Math.min(q0.width, 240, innerWidth - 40), h = Math.min(q0.height, 56), ox = Math.min(g0.x0 - q0.left, w / 2), oy = Math.min(g0.y0 - q0.top, h / 2);   // a small ghost under the pointer: the cards it passes stay visible
    const ghost = el("div", { class: "hd-ghost", style: `--k:${k[1]};left:${g0.x0 - ox}px;top:${g0.y0 - oy}px;width:${w}px;height:${h}px;opacity:.92` }, el("span", {}, nameOf(t)));
    const drop = el("div", { class: "hd-drop hd-slot", style: "display:none" }), hl = el("div", { class: "hd-grphl hd-hg", style: "display:none" });
    document.body.append(ghost, hl, drop); document.body.classList.add("hd-dragging"); S.dragging = true; S.dragT = t;
    const cell0 = gridCell(src), grid0 = cell0 && cell0.parentNode, next0 = cell0 && cell0.nextSibling;
    const op = src.style.opacity, cs0 = cell0 ? { outline: cell0.style.outline, offset: cell0.style.outlineOffset, radius: cell0.style.borderRadius } : null;
    src.style.opacity = "0"; if (cell0) Object.assign(cell0.style, { outline: "2px dashed " + k[1], outlineOffset: "-2px", borderRadius: "12px" });   // the card itself is the placeholder: an empty dashed box where it lands
    if (S.layer) S.layer.style.visibility = "hidden";   // the outlines and group frames are drawn again after the drop (the cards move while you drag)
    const sc = scroller(t.node), sy = () => (sc ? sc.scrollTop : scrollY), y0s = sy();
    let gs = hgRects(t.key), gy = y0s, x = g0.x0, y = g0.y0, hit = null, out = null, raf = 0, ended = false, moved = false, last = null;
    const update = () => {
      ghost.style.left = Math.max(0, Math.min(x - ox, innerWidth - w)) + "px"; ghost.style.top = y - oy + "px";
      const q = cell0 && cell0.getBoundingClientRect(), onSlot = q && x >= q.left && x <= q.right && y >= q.top && y <= q.bottom;
      if (!onSlot) {   // over the placeholder: it stays (no flicker); elsewhere it moves to the spot under the pointer and the cards around it move aside
        hit = hgHit(gs, x, y, sy() - gy); out = !hit && grid0 ? hgOut(t, grid0, x, y) : null;
        const sp = hit || out ? hgSpot(t, f.idx, hit, out) : null;
        if (sp && (sp.at.previousElementSibling === cell0 && !sp.after || sp.at.nextElementSibling === cell0 && sp.after)) last = { hit, out };   // already there
        else if (sp) { hgMove(cell0, sp.at, sp.after); moved = true; last = { hit, out }; gs = hgRects(t.key); gy = sy(); }
      }
      const L = last || {}; hgShow(L.hit || null, hl, drop); drop.style.display = "none";
      const gr = ghost.getBoundingClientRect();
      showHint(L.hit ? (own && L.hit.h === own.h ? "Drop to place it here" : "Move to " + L.hit.name) : L.out ? "Drop to take it out of " + (own ? own.name : "the group") : "Drop to place it here", gr);
    };
    const loop = () => { if (ended) return; const e = 70; if (y < e || y > innerHeight - e) { const d = y < e ? -12 : 12; if (sc) sc.scrollTop += d; else scrollBy(0, d); } try { update(); } catch (er) { console.warn("YADASH edit: group drag", er); } raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    const finish = (commit) => {
      if (ended) return; ended = true; cancelAnimationFrame(raf); hideHint();
      const from = ghost.getBoundingClientRect(); src.style.opacity = op; if (cell0) Object.assign(cell0.style, { outline: cs0.outline, outlineOffset: cs0.offset, borderRadius: cs0.radius });
      ghost.remove(); hl.remove(); drop.remove(); document.body.classList.remove("hd-dragging", "hd-lifted", "no"); S.dragging = false; S.dragT = null; if (S.layer) S.layer.style.visibility = "";
      const back = () => { if (moved && cell0 && grid0) { if (next0 && next0.parentNode === grid0) grid0.insertBefore(cell0, next0); else grid0.append(cell0); } draw(); };   // nothing changes: the card goes back to its old place
      const hitL = last ? last.hit : null, outL = last ? last.out : null;
      if (!commit || (!hitL && !outL)) { back(); return; }
      const cards = hgCards(f, hitL);
      if (JSON.stringify(cards) === JSON.stringify(homeCards()) && !outL) { back(); return; }
      const L = homeCards(), it = f.idx >= 0 ? L[f.idx] : null, item = !hitL && it ? (it.type === HREF ? String(it.unit || "") : "home:" + uidOf(it)) : null;   // its unit id once it is out of the group
      const placed = !!(moved && cell0 && cell0.parentNode === grid0); if (placed) hgMove(cell0, null, false, from); else back();   // the card is in its new place already: it only lands there from the ghost
      Promise.resolve(hgCommit(t, cards, hitL ? hitL.name : "", placed, outL, item)).catch((e) => { fail("Could not move it. Try again.", e); refetch().then(() => S.edit && !G && draw()).catch(() => {}); });
    };
    return { move(nx, ny) { x = nx; y = ny; }, up(nx, ny) { x = nx; y = ny; update(); finish(true); }, cancel() { finish(false); } };
  }

  function dropPreview(parents, infoKeys = []) {
    const order = [...new Set(parents)].map(parent => [parent, [...parent.childNodes]]);
    const state = Object.fromEntries(infoKeys.map(key => [key, structuredClone(S.info[key])]));
    return (saved) => {
      if (saved) return;
      for (const [parent, children] of order) if (parent.isConnected && children.every(child => child.isConnected)) parent.append(...children);
      Object.assign(S.info, state);
      if (S.edit) draw();
    };
  }

  function startDrag(t, g0) {   // the lifted item: a ghost follows the pointer, the others shift out of the way, a dashed slot shows where it lands
    const grp0 = groupOf(t); if (!grp0) return null; const grp = { ...grp0, list: grp0.list.slice() };   // the drag sorts and swaps its own copy
    const uOf = (i) => { const hu = homeUnit(i); return hu && hu.kind === "items" && !i.home ? hu.id : null; };   // a Home unit that may have several cards (the media players around the carousel)
    const held = grp.list[grp.index] !== t && uOf(t) && uOf(grp.list[grp.index]) === uOf(t); if (held) grp.list[grp.index] = t;   // the card held stands for its unit (never the unit's first, maybe hidden, card)
    if (grp.list.some((i) => !i.node.isConnected || (i.kind === "part" && i.members.some((m) => !m.isConnected)))) { setTimeout(() => S.edit && !G && draw(), 0); return null; }   // the view was drawn again (a refresh, the placeholders): items first, then a drag
    const k = KINDS[t.kind] || KINDS.home;
    const boxOf = (i) => { const hu = homeUnit(i); if (hu && hu.kind === "items" && !i.home) { if (!i.ubox || !i.ubox.isConnected) { const n = unitNode(i, hu.id); i.ubox = n ? solid(n) : null; } if (i.ubox) return i.ubox; } return solid(i.box && i.box.isConnected ? i.box : i.node); };
    const tilesOf = (i) => groupTiles(i).map(solid);   // a Home group moves as its heading plus its cards (the ghost, the preview and the drop slot have their full height)
    const mates = (i) => { const id = (homeUnit(i) || {}).id; if (!id) return [boxOf(i)]; return [...new Set((S.items || []).map((x) => x.t).filter((x) => x.node.isConnected && (homeUnit(x) || {}).id === id).map((x) => (x.home ? boxOf(x) : solid(x.box && x.box.isConnected ? x.box : x.node))))]; };   // an added Home group: its heading and all its cards (also generated cards moved into it, which are no added cards): they move as one block
    let multi = false, own0 = null; const UB = new Map();   // a Home unit of several cards: the boxes that measure and move it (set below)
    const boxesOf = (i) => UB.get(i) || boxesOf0(i);
    const boxesOf0 = (i) => i.kind === "part" ? i.members.filter((m) => m.isConnected).map(memberBox) : i.kind === "floors" ? [boxOf(i), ...tilesOf(i)] : i.home ? mates(i) : [boxOf(i)];
    {   // the lifted card: only its own box. Another unit of several cards: its visible leaf cards (never a hidden one, a wrapper around other cards, or one
        // over other units' cards); their union only when it stays near the main card's size, else that card alone (an odd DOM never makes a page-tall unit)
      const vis = (e) => { const q = e.getBoundingClientRect(); return q.width >= 1 && q.height >= 1 && (e.checkVisibility ? e.checkVisibility({ visibilityProperty: true }) : getComputedStyle(e).visibility !== "hidden"); };
      const inside = (o, e) => { for (let x = o; x; x = x.parentElement || (x.getRootNode && x.getRootNode().host)) if (x === e) return true; return false; };
      const own = new Map(grp.list.map((i) => [i, boxOf(i)])); own0 = own.get(t);
      const cut = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 4 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4;
      for (const i of grp.list) {
        const id = uOf(i); if (!id) continue;
        const others = grp.list.filter((x) => x !== i && uOf(x) !== id).map((x) => own.get(x)).filter(vis);
        if (i === t) {   // its own box; one over other units' cards (a host around the column): a box of the held card that is not
          const ok = (e) => e && vis(e) && !others.some((o) => inside(o, e) || cut(o.getBoundingClientRect(), e.getBoundingClientRect()));
          UB.set(i, [[own.get(i), t.box, solid(t.node), sizedBox(t.node), transformable(t.node)].find(ok) || own.get(i)]); continue; }
        const cards = [...new Set((S.items || []).map((x) => x.t).filter((x) => x.node.isConnected && uOf(x) === id).map(boxOf))].filter(vis);
        if (cards.length < 2) continue;
        const leaves = cards.filter((e) => !cards.some((o) => o !== e && inside(o, e)) && !others.some((o) => inside(o, e) || cut(o.getBoundingClientRect(), e.getBoundingClientRect())));
        if (!leaves.length) continue;
        const R = leaves.map((e) => e.getBoundingClientRect()); const main = R.reduce((m, q) => (q.width * q.height > m.width * m.height ? q : m));
        const U = { left: Math.min(...R.map((q) => q.left)), right: Math.max(...R.map((q) => q.right)), top: Math.min(...R.map((q) => q.top)), bottom: Math.max(...R.map((q) => q.bottom)) };
        UB.set(i, U.bottom - U.top <= main.height * 1.5 + 16 && !others.some((o) => cut(o.getBoundingClientRect(), U)) ? leaves : [leaves[R.indexOf(main)]]); multi = true;
      }
    }
    if (held || multi || (UB.get(t) && UB.get(t)[0] !== own0)) {   // the units now measure by other cards than their first: page order = where those are (a media card at the very top never puts the carousel first)
      const top = (i) => Math.min(...boxesOf(i).map((e) => e.getBoundingClientRect()).filter((q) => q.height >= 1).map((q) => q.top)), left = (i) => Math.min(...boxesOf(i).map((e) => e.getBoundingClientRect().left));
      const T = new Map(grp.list.map((i) => [i, [top(i), left(i)]])); const ok = grp.list.every((i) => isFinite(T.get(i)[0]));
      if (ok) { grp.list.sort((a, b) => Math.abs(T.get(a)[0] - T.get(b)[0]) > 4 ? T.get(a)[0] - T.get(b)[0] : T.get(a)[1] - T.get(b)[1]); grp.index = grp.list.indexOf(t); }
    }
    const clip = (() => { const s0 = room0() ? popScroller(findPopup((location.hash || "").slice(1))) : null; const q = s0 ? s0.getBoundingClientRect() : null;   // a pop-up: its sheet (whatever its width); the page: the screen
      return { l: Math.max(0, q ? q.left : 0), r: Math.min(innerWidth, q ? q.right : innerWidth) }; })();
    const rectU = (i) => { let l = 1e9, tp = 1e9, r = -1e9, b = -1e9; for (const e of boxesOf(i)) { const q0 = e.getBoundingClientRect(); if (q0.width < 1 || q0.height < 1) continue; const q = { left: Math.max(clip.l, q0.left), right: Math.max(Math.max(clip.l, q0.left) + 1, Math.min(clip.r, q0.right)), top: q0.top, bottom: q0.bottom }; l = Math.min(l, q.left); tp = Math.min(tp, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); } return { left: l, top: tp, width: r - l, height: b - tp }; };   // every member counts (clamped, never dropped)
    const rU = rectU(t); const cap = t.kind === "part" ? Math.max(56, Math.round(innerHeight * 0.4)) : Infinity;   // a tall section: the ghost is capped (under the finger), its bottom fades out
    const r0 = rU.height > cap ? { left: rU.left, width: rU.width, height: cap, top: Math.min(Math.max(rU.top, g0.y0 - cap / 2), rU.top + rU.height - cap) } : rU;
    { const gw = Math.min(r0.width, innerWidth - 40); r0.left = Math.max(20, Math.min(r0.left, innerWidth - gw - 20)); r0.width = gw; }   // the ghost stays on the screen (room for its 1.04 scale)
    S.liftRects = new Map((S.items || []).map((x) => { const n = x.t.box && x.t.box.isConnected ? x.t.box : x.t.node; const r = n && n.isConnected ? n.getBoundingClientRect() : null; return [x.t, r && r.width ? { left: r.left, top: r.top + (popScroller(findPopup((location.hash || "").slice(1))) || { scrollTop: 0 }).scrollTop, width: r.width, height: r.height, sc: true } : null]; }));   // where every card stood at the lift (the drop compares the pointer with these, not with the cards that moved aside)
    { const sh = room0() ? popScroller(findPopup((location.hash || "").slice(1))) : null; const rr = (q) => q && [q.left, q.top, q.width, q.height].map(Math.round).join(","); dbgSet("drag", { kind: t.kind, label: nameOf(t), from: grp.index, items: grp.list.length, scroller: rr(sh && sh.getBoundingClientRect()), dragged: rr(rU), ghost: rr(r0), clip: [clip.l, clip.r].map(Math.round).join("-"), rects: grp.list.map((i) => rr(rectU(i))).join(" | ") }); console.debug("YADASH edit: drag", JSON.stringify(S.dbg.drag)); }   // pop-ups and the Home screen
    const ghost = el("div", { class: "hd-ghost" + (rU.height > cap ? " clip" : ""), style: `--k:${k[1]};left:${r0.left}px;top:${r0.top}px;width:${r0.width}px;height:${r0.height}px` }, el("span", {}, nameOf(t) + (t.kind === "part" ? " (" + t.members.length + ")" : "")));
    const drop = el("div", { class: "hd-drop hd-slot", style: "display:none" }), hl = el("div", { class: "hd-grphl", style: "display:none" });
    document.body.append(ghost, hl, drop); document.body.classList.add("hd-dragging"); S.dragging = true; S.dragT = t;
    const sc = (room0() && popScroller(findPopup((location.hash || "").slice(1)))) || scroller(t.node); const sc0 = sc ? sc.scrollTop : scrollY;   // a pop-up: its sheet scrolls (auto-scroll at the edges reaches the last section)
    const items = grp.list, from = grp.index;
    const rects0 = items.map((i) => rectU(i));
    const saved = items.map((i) => boxesOf(i).map((b) => [b, b.style.transform, b.style.transition, b.style.opacity]));
    const moving = new Set(saved.flat().map(([b]) => b));
    // the lifted original is hidden while it moves (only the ghost shows): visibility on its card hosts too, so a card that paints outside the moved box
    // (a media player in a stack / conditional, its absolute chips, a carousel) or animates its own opacity never stays visible in its old place
    const hidden = [...new Set([...(t.kind === "part" ? t.members : [t.node]), ...boxesOf(t)])].filter((e) => e && e.style).map((e) => [e, e.style.getPropertyValue("visibility"), e.style.getPropertyPriority("visibility")]);   // every box the preview may shift (a group's tiles too): never "another group"
    const soloEls = (() => { const z = S.items.find((q) => q.t === t); return z && z.solo ? [z.solo.outline, z.solo.mask, z.solo.resz].filter(Boolean) : []; })();
    if (t.home) { const id = (homeUnit(t) || {}).id; if (id) for (const x of S.items || []) if (x.t !== t && x.t.node.isConnected && (homeUnit(x.t) || {}).id === id) { const o = outlineOf(x.t); if (o) soloEls.push(o); } }   // a group you made: the frames of its cards go with it (no empty frames where they were)
    for (const e of soloEls) e.style.visibility = "hidden";   // the card of a one-card part moves with the part
    const vertical = items.length > 1 && (rects0.every((q) => Math.abs(q.left - rects0[0].left) < 24)   // one column: items of any height stack
      || t.kind === "part" || t.kind === "floors" || !!combId(t));   // sections, groups and Home units: a column each (colPlan works per column band, also in a two-column layout)
    const plan = (tt) => { const q = tt >= 0 && items[tt] ? R(tt) : null; return colPlan(rects0, from, tt, tilesHit ? false : q ? y > q.top + q.height / 2 : undefined, q ? x > q.left + q.width / 2 : undefined); };   // the pointer half decides before / after in the other page column
    for (const sv of saved) for (const [b] of sv) b.style.transition = "transform .18s ease";
    let x = g0.x0, y = g0.y0, ref = null, raf = 0, to = from, ord = null, xt = null;
    let hg = null; const hgF = (() => { const f = hgFor(t); return f && !hgOfIdx(f.idx) ? f : null; })(), hgG = hgF ? hgRects(t.key) : null;   // a Home card in no group of your own: over a group it goes into it
    const flowed = new Map(), flows = new Map(); let flowSlot = null;   // flowed: grid cells moved aside by the preview -> their own transform and transition
    const cellsFor = (i) => withEnd(i, [...new Set(boxesOf0(i).map(gridCell).filter(Boolean))]);
    const flow = (j, after, swap) => {   // lifted and target in one CSS grid: the browser itself lays out the new order (never painted) and says where every cell lands, whatever its width and height
      const mine = cellsFor(t), theirs = cellsFor(items[j]), par = mine[0] && mine[0].parentNode;
      const key = [j, after, swap, par && par.offsetHeight, par && par.children.length].join(); if (flows.has(key)) return flows.get(key);   // a card that changed height mid-drag: measured again
      let out = null;
      if (t.kind !== "part" && par && theirs.length && [...mine, ...theirs].every((c) => c.parentNode === par) && !mine.some((c) => theirs.includes(c))) {
        const kids = [...par.children].filter((c) => c.style), sorted = kids.slice().sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1)), dom = (l) => sorted.filter((c) => l.includes(c));
        const A = dom(mine), B = dom(theirs); let next = sorted.filter((c) => !A.includes(c));
        if (swap) next = sorted.map((c) => (A.includes(c) ? (c === A[0] ? B : []) : B.includes(c) ? (c === B[0] ? A : []) : [c])).flat();
        else next.splice(next.indexOf(after ? B[B.length - 1] : B[0]) + (after ? 1 : 0), 0, ...A);
        const at = () => kids.map((c) => [c.offsetLeft, c.offsetTop]);   // offsets ignore the preview's transforms
        const was = at(), keep = kids.map((c) => c.style.order);
        next.forEach((c, n) => { c.style.order = n; }); const now = at();
        kids.forEach((c, n) => { c.style.order = keep[n]; });
        const moves = new Map(kids.map((c, n) => [c, [now[n][0] - was[n][0], now[n][1] - was[n][1]]]));
        const box = (pos) => { const R2 = kids.map((c, n) => ({ c, x: pos[n][0], y: pos[n][1] })).filter((q) => A.includes(q.c) && q.c.offsetHeight); if (!R2.length) return null;
          const l = Math.min(...R2.map((q) => q.x)), tp = Math.min(...R2.map((q) => q.y)); return [l, tp, Math.max(...R2.map((q) => q.x + q.c.offsetWidth)) - l, Math.max(...R2.map((q) => q.y + q.c.offsetHeight)) - tp]; };
        const b0 = box(was); next.forEach((c, n) => { c.style.order = n; }); const b1 = box(now); kids.forEach((c, n) => { c.style.order = keep[n]; });   // a unit of several cards: all of them together, in the old and the new order
        const bot = (pos) => Math.max(0, ...kids.map((c, n) => pos[n][1] + c.offsetHeight));   // the grid's content height, old and new order: it grows when a tall card gets a row of its own
        if (b0 && b1) out = { moves, mine, par, dh: bot(now) - bot(was), delta: [b1[0] - b0[0], b1[1] - b0[1]], grow: [b1[2] - b0[2], b1[3] - b0[3]] };
      }
      flows.set(key, out); return out;
    };
    const inRect = (q) => x >= q.left && x <= q.left + q.width && y >= q.top && y <= q.top + q.height;
    const landing = (v) => { const f = rects0[from]; return { left: f.left + v.delta[0], top: f.top - off() + v.delta[1], width: f.width + v.grow[0], height: f.height + v.grow[1] }; };
    const aim = () => {   // every insert and swap, by where the lifted card then lands: the landing place whose centre is nearest to the held card's centre.
      // So every place can be chosen (also places that overlap), and moving the card further onto the shown spot keeps that spot. null: no CSS grid here (the rules below decide).
      const mine = cellsFor(t), par = mine[0] && mine[0].parentNode; if (!par || !par.getBoundingClientRect) return null;
      const g = par.getBoundingClientRect(), under = items.findIndex((_, j) => j !== from && inRect(R(j)));
      if (x < g.left - 8 || x > g.right + 8 || y < g.top - 8 || (y > g.bottom + 8 && under >= 0)) return null;
      if (under >= 0 && !flow(under, under > from, false)) return null;   // over a card outside this grid
      const f = rects0[from], cx = f.left + f.width / 2 + (x - g0.x0), cy2 = f.top + f.height / 2 + (y - g0.y0);
      const dist = (q) => Math.hypot(q.left + q.width / 2 - cx, q.top + q.height / 2 - cy2);
      let best = { to: from, d: dist(R(from)), rank: -1, n: 0 }, any = false;
      items.forEach((_, j) => { if (j !== from) for (const [after, swap] of [[false, false], [true, false], [j > from, true]]) {
        const v = flow(j, after, swap); if (!v) continue; any = true; if (!v.delta[0] && !v.delta[1]) continue;
        const d = dist(landing(v)), rank = !swap ? 1 : canSwap(from, j) ? 0 : 2, n = [...v.moves].filter(([c, m]) => !v.mine.includes(c) && (m[0] || m[1])).length;
        // the same landing place by several orders: a swap of equal cards, else an insert, a swap of unlike cards only when nothing else gets there
        if (d < best.d - 1 || (Math.abs(d - best.d) <= 1 && best.rank >= 0 && (rank < best.rank || (rank === best.rank && n < best.n)))) best = { to: j, after, swap, d, rank, n };
      } });
      return any ? best : null;
    };
    let grown = null;   // [grid, its own padding-bottom, margin-bottom]: the grid takes the preview's height, so its group frame and the groups below follow
    const regrow = (par, dh) => {
      if (grown && (grown[0] !== par || !dh)) { grown[0].style.paddingBottom = grown[1]; grown[0].style.marginBottom = grown[2]; grown = null; }
      if (!par || !dh) return;
      if (!grown) { grown = [par, par.style.paddingBottom, par.style.marginBottom]; grown.push(parseFloat(getComputedStyle(par).paddingBottom) || 0, parseFloat(getComputedStyle(par).marginBottom) || 0); }
      par.style.paddingBottom = grown[3] + Math.max(0, dh) + "px"; par.style.marginBottom = grown[4] + Math.min(0, dh) + "px"; wake();
    };
    const unflow = () => { for (const [c, v] of flowed) { c.style.transform = v[0]; c.style.transition = v[1]; } flowed.clear(); regrow(null, 0); };
    let GF = null;   // the room group frames in the lifted Home card's column (measured once, at the first frame)
    const xMove = t.kind === "room" && !room0() && !foreignPop() && !!((S.info && S.info.group_names) || []).length;   // a Home room tile may also move into another group
    const A0 = (k) => ((S.info.rooms || {})[String(k).replace(/^#/, "")] || {}).area_id, areaOf = A0;
    const grpIdx = (i) => i.kind === "floors" ? (i.floor === S.info.group_other && !S.info.group_names.includes(i.floor) ? S.info.group_names.indexOf(null) : S.info.group_names.indexOf(i.floor)) : S.info.group_rooms.findIndex((l) => l.includes(String(i.key).replace(/^#/, "")));
    const groupName = (i) => { const k = grpIdx(i); return k < 0 ? null : S.info.group_names[k] || S.info.group_other || null; };   // Other (no rules) by its name: a room dropped there leaves its group; null: unknown
    const off = () => (sc ? sc.scrollTop : scrollY) - sc0;   // how far the container scrolled since the lift
    const R = (i) => { const q = rects0[i]; const top = q.top - off(); return { left: q.left, top, width: q.width, height: q.height, right: q.left + q.width, bottom: top + q.height }; };
    const canSwap = (a, b) => {   // two items of the same size exchange places truthfully; stacks, sections and items of other sizes insert instead
      const unit = (i) => { const hu = homeUnit(i); return !!hu && hu.kind === "items"; };
      if (t.kind === "part" || unit(t) || unit(items[b])) return false;
      return Math.abs(rects0[a].width - rects0[b].width) <= 6 && Math.abs(rects0[a].height - rects0[b].height) <= 6;
    };
    const ratioOf = (j) => {   // how much of the lifted item covers item j (of the smaller of the two); a pointer inside item j counts as half
      const q = R(j); const gx = r0.left + (x - g0.x0), gy = r0.top + (y - g0.y0);
      const w = Math.min(gx + r0.width, q.right) - Math.max(gx, q.left), h = Math.min(gy + r0.height, q.bottom) - Math.max(gy, q.top);
      const inside = x >= q.left && x <= q.right && y >= q.top && y <= q.bottom;
      return Math.max(inside ? 0.5 : 0, w > 0 && h > 0 ? (w * h) / Math.min(r0.width * r0.height, q.width * q.height) : 0);
    };
    const GROUP_SHIFT = true, cy = new Map();   // the groups below the source / target move aside while aiming (no overlap); cy: how far each cand moved, so the target is tested against where it is drawn
    const XC = new Map(), xm = new Map(); let gk = "", xgrow = 0, tilesHit = false, tilesQ = null, tilesAfter = false;   // tilesHit: a Home unit / group over the row of top tiles (another list): it goes first in its own list   // XC: the other groups' items measured once; xm: the tiles of the target group moved aside (box -> its old transform)
    const clearGap = () => { for (const [b, v] of xm) { b.style.transform = v[0]; b.style.transition = v[1]; } xm.clear(); cy.clear(); gk = ""; xgrow = 0; };
    let gcellR = null;
    const setGap = (cands, xr) => {   // xr: the target as measured before the groups moved (xt is in drawn coordinates)
        // the tiles from the landing cell on move one cell on (the last one to the next free cell), like the neighbours do inside a group; true when any moved
      const key = xt ? [xt.group, xt.ref, xt.after].join("|") : ""; if (key === gk) return xm.size > 0; clearGap(); gk = key; gcellR = null; if (!xt) return false;
      const gi = S.info.group_names.indexOf(xt.group), me = areaOf(t.key); const L = ((S.info.group_rooms[gi] || []).map((k) => areaOf(k)).filter((a) => a && a !== me)).map((a) => cands.find((c) => c.kind === "room" && c.area === a)).filter(Boolean);
      let k = 0; if (xt.ref) { const r = L.findIndex((c) => c.area === xt.ref); k = r < 0 ? L.length : r + (xt.after ? 1 : 0); }
      const ov = (a, b) => a.left < b.left + b.width - 2 && b.left < a.left + a.width - 2 && a.top < b.top + b.height - 2 && b.top < a.top + a.height - 2;
      if (xr.slot && k < L.length && !L.slice(k).some((c) => ov(c.rect, xr.slot))) k = L.length;   // the landing cell is a hole in the grid (an empty cell beside a tile): nothing moves on, the group does not grow
      gcellR = k < L.length ? L[k].rect : xr.slot || xr.rect;   // the cell the tile lands in: the white slot sits there while the tiles from it on move one cell on
      // the frames follow: the target group grows by the row its last tile may open, the groups below it move down; the own group shrinks when its last row empties, the groups below it move up
      const tf = cands.find((c) => c.kind === "floors" && c.group === xt.group), sf = cands.find((c) => c.kind === "floors" && c.mine);
      const n0 = items.length, shrink = sf && n0 >= 2 && rects0[n0 - 1].top > rects0[n0 - 2].top + 4 ? Math.round(rects0[n0 - 1].height + 8) : 0;
      const sD = tf && sf && shrink && tf.group !== sf.group && tf.rect.top >= sf.rect.top + sf.rect.height - 1 ? -shrink : 0;   // the target group lies below the group the tile leaves: it moves up with it
      if (sD) gcellR = { ...gcellR, top: gcellR.top + sD };
      for (let j = k; j < L.length; j++) {
        const a = L[j].rect, b = j + 1 < L.length ? L[j + 1].rect : roomSlot(cands, xt.group, L[j].area, true, null, null) || a, bx = boxOf(L[j].item);
        xm.set(bx, [bx.style.transform, bx.style.transition]); bx.style.transition = "transform .18s ease"; bx.style.transform = `translate(${b.left - a.left}px,${b.top - a.top + sD}px)`;
      }
      const lastB = L.length ? (k < L.length ? roomSlot(cands, xt.group, L[L.length - 1].area, true, null, null) : xr.slot) : xr.slot;
      xgrow = tf && lastB ? Math.max(0, Math.round(lastB.top + lastB.height - (tf.rect.top + tf.rect.height))) : 0;
      if (GROUP_SHIFT && ((xgrow && tf) || sD || (shrink && sf))) for (const c of cands) {
        if (!c.item || c.mine) continue; let d = 0;
        if (c.group === xt.group) { if (!sD) continue; d = sD; cy.set(c.item, d); const bx = boxOf(c.item); if (!xm.has(bx)) { xm.set(bx, [bx.style.transform, bx.style.transition]); bx.style.transition = "transform .18s ease"; bx.style.transform = `translate(0px,${d}px)`; } continue; }
        if (xgrow && tf && c.rect.top >= tf.rect.top + tf.rect.height - 1) d += xgrow;
        if (shrink && sf && c.group !== sf.group && c.rect.top >= sf.rect.top + sf.rect.height - 1) d -= shrink;
        if (!d) continue; cy.set(c.item, d); const bx = boxOf(c.item); if (!xm.has(bx)) xm.set(bx, [bx.style.transform, bx.style.transition]); bx.style.transition = "transform .18s ease"; bx.style.transform = `translate(0px,${d}px)`;
      }
      if (dbgOn()) dbgSet("xgap", "group " + xt.group + " tiles " + L.length + " landing " + k + " shifted " + xm.size + " grow " + xgrow + " cands " + cands.length + " " + [...xm.keys()].map((b) => b.localName + (b.className ? "." + String(b.className).split(" ")[0] : "")).join(","));
      return xm.size > 0;
    };
    const update = () => {
      ghost.style.top = r0.top + (y - g0.y0) + "px";
      ghost.style.left = Math.max(0, Math.min(r0.left + (x - g0.x0), innerWidth - r0.width)) + "px";   // never past the screen edge
      let bad = false, badBy = ""; xt = null; tilesHit = false; tilesQ = null; const tilesRow = [];
      const cands = [];
      if (t.kind !== "part") for (const i of (S.items || []).map((z) => z.t)) {   // a pointer over an item of another group: not allowed (a room tile: it moves into that group)
        if (!i.node.isConnected || i.kind === "part" || items.some((m) => m.key === i.key || (uOf(i) && uOf(m) === uOf(i)))) continue;   // a card of a unit in the list (the media unit's other cards) is that unit
        if (xMove && (i.kind === "room" || i.kind === "floors")) {   // measured once (the first frame): the gap that opens below moves the tiles, the hit-test must not follow them
          let c0 = XC.get(i);
          if (c0 === undefined) {
            const bx = boxOf(i), q0 = !moving.has(bx) && bx.getBoundingClientRect(); const fr = (r) => ({ left: r.left, top: r.top, width: r.width, height: r.height });
            if (!q0 || q0.width < 1) c0 = false;
            else if (i.kind === "floors") { const bs = groupBoxes(i).map((b) => b.getBoundingClientRect()).filter((r) => r.width >= 1), gi = grpIdx(i), lr = (S.info.group_rooms[gi] || []).map((k) => areaOf(k)).filter((a) => a && a !== areaOf(t.key)).pop();   // group_rooms holds room keys (slugs), the move uses area ids
             
              const u = bs.reduce((a, r) => ({ l: Math.min(a.l, r.left), t: Math.min(a.t, r.top), r: Math.max(a.r, r.right), b: Math.max(a.b, r.bottom) }), { l: q0.left, t: q0.top, r: q0.right, b: q0.bottom });
              c0 = { kind: "floors", group: groupName(i), area: null, hdr: fr(q0), last: lr || null, rect: { left: u.l, top: u.t, width: u.r - u.l, height: u.b - u.t }, item: i, T: off() }; c0.mine = !!c0.group && c0.group === groupName(t); }   // the own group: left to the normal reorder
            else c0 = { kind: "room", group: groupName(i), area: areaOf(i.key), rect: fr(q0), item: i, T: off() };
            XC.set(i, c0);
          }
          if (c0) { const d = c0.T - off(), sh = (q) => ({ left: q.left, top: q.top + d, width: q.width, height: q.height }); cands.push({ ...c0, rect: sh(c0.rect), hdr: c0.hdr && sh(c0.hdr) }); }
          continue;
        }
        const bx = boxOf(i); if (moving.has(bx)) continue;
        const q = bx.getBoundingClientRect(); if (q.width < 1) continue;
        const hu = homeUnit(i), mine = homeUnit(t), tilish = hu && hu.kind === "tiles" && !(inItems(hu) && inItems(mine)) && (combId(t) || (mine && mine.kind === "items")); if (tilish) tilesRow.push(q);
        if (x >= q.left && x <= q.right && y >= q.top && y <= q.bottom) { if (tilish) { tilesHit = true; tilesQ = q; } else { bad = true; badBy = i.kind + ":" + nameOf(i); } }
      }
      if (!tilesHit && !bad && tilesRow.length) { const row = tilesRow.filter((q) => y >= q.top && y <= q.bottom), rr = row.length ? Math.max(...row.map((q) => q.right)) : 0, wall = Math.min(...rects0.filter((q, j) => j !== from && q.left >= rr).map((q) => q.left));   // wall: the other page column (a room group beside the tiles) is no free space of the tile row
        if (row.length && x > rr && x < wall) { tilesHit = true; tilesQ = row.reduce((a, q) => (q.right > a.right ? q : a)); } }   // the free space right of the tiles in their row counts as "after the last one"
      tilesAfter = !!tilesQ && x > tilesQ.left + tilesQ.width / 2;
      for (const c of cands) if (c.kind === "room") { const f = cands.find((z) => z.kind === "floors" && z.group === c.group); if (f) c.grp = f.rect; }   // a tile hit lights up its whole group
      const shiftC = (c, d) => { const mv = (q) => q && { ...q, top: q.top + d }; return { ...c, rect: mv(c.rect), hdr: mv(c.hdr), grp: mv(c.grp) }; };
      if (cands.length) { const m = roomMoveTarget(cy.size ? cands.map((c) => (cy.has(c.item) ? shiftC(c, cy.get(c.item)) : c)) : cands, { x, y }); if (m === "bad") bad = true; else xt = m;
        const own = cands.find((c) => c.kind === "floors" && c.mine); if (xt && own && x >= own.rect.left && x <= own.rect.left + own.rect.width && y >= own.rect.top && y <= own.rect.top + own.rect.height) xt = null; }   // inside the own group (where it was at the lift) it stays a reorder: the next group, drawn a row higher once the tile leaves, never holds the move there
      const unT = (q, d) => q && { ...q, top: q.top - d };
      const dT = xt ? (() => { const f = cands.find((z) => z.kind === "floors" && z.group === xt.group); return (f && cy.get(f.item)) || 0; })() : 0;
      const had = cy.size, gapOn = setGap(cands, dT ? { ...xt, slot: unT(xt.slot, dT), rect: unT(xt.rect, dT) } : xt);
      hg = hgG && !xt ? hgHit(hgG, x, y, off()) : null;
      if (xt && cy.size !== had) { const m2 = roomMoveTarget(cands.map((c) => (cy.has(c.item) ? shiftC(c, cy.get(c.item)) : c)), { x, y }); if (m2 && m2 !== "bad") xt = m2; }   // the groups moved: the target is read again where they are drawn   // the target group opens a gap at the landing cell
      const inQ8 = (q, d) => x >= q.left - 8 && x <= q.left + q.width + 8 && y >= q.top + (d || 0) - 8 && y <= q.top + (d || 0) + q.height + 8;
      if (!bad && !xt && !tilesHit && xMove && cands.some((c) => c.kind === "floors") && !cands.some((c) => c.kind === "floors" && inQ8(c.rect))) { bad = true; badBy = "room outside the groups"; }   // a room tile outside every room group (e.g. on a section you made): it cannot land there
      if (!bad && !xt && !hg && !["room", "floors", "part"].includes(t.kind) && !room0() && !foreignPop()) {   // a Home card over the room groups under the Home column (phone): no drop there
        if (!GF) { const f0 = rects0[from], cx0 = f0.left + f0.width / 2;
          GF = (S.items || []).map((z) => z.t).filter((i) => i.kind === "floors" && i.node.isConnected && ((S.info && S.info.groups) || []).includes(i.floor)).map((i) => {
            const bs = groupBoxes(i).map((b) => b.getBoundingClientRect()).filter((r) => r.width >= 1); if (!bs.length) return null;
            const l = Math.min(...bs.map((r) => r.left)), r = Math.max(...bs.map((r) => r.right)), tp = Math.min(...bs.map((r) => r.top)), b = Math.max(...bs.map((r) => r.bottom));
            return l <= cx0 && r >= cx0 ? { left: l, top: tp, width: r - l, height: b - tp, T: off() } : null; }).filter(Boolean); }   // only groups in the lifted card's own column (stacked under it)
        if (GF.some((q) => inQ8(q, q.T - off())) || (GF.length && y > Math.max(...GF.map((q) => q.top + q.T - off() + q.height)))) { bad = true; badBy = "room groups"; }   // over a group, or in the space under the last one (the page scrolled to its end)
      }
      let best = -1, br = 0;
      items.forEach((_, j) => { if (j === from) return; const r = ratioOf(j); if (r > br) { br = r; best = j; } });
      const keep = to !== from && ratioOf(to) >= 0.2 && !(br > ratioOf(to) + 0.15);   // a little hysteresis: the item under the lifted one stays chosen while it is still mostly covered
      let target = keep ? to : br >= 0.3 ? best : from, endZone = false, holeQ = null;
      { const gx = r0.left + (x - g0.x0) + r0.width / 2, gy = r0.top + (y - g0.y0) + r0.height / 2, same = (j) => Math.abs(rects0[j].width - r0.width) <= 6 && Math.abs(rects0[j].height - r0.height) <= 6;
        let under = items.findIndex((_, j) => { const q = R(j); return same(j) && gx >= q.left && gx <= q.right && gy >= q.top && gy <= q.bottom; });   // an item of the lifted one's size: the middle of the copy decides (what you see, also when you hold it at its edge)
        if (under < 0) under = items.findIndex((_, j) => inRect(R(j)));   // else the pointer decides: a tall item covers several at once
        if (under >= 0) target = under; }
      const pick = t.kind !== "room" && t.kind !== "part" && !bad && !tilesHit && !xt ? aim() : null; if (pick) target = pick.to;   // a CSS grid: the drop is chosen by where the card would land
      if (t.kind === "room" && !xt && !bad && !tilesHit) {   // the empty part at the end of the own group (right of the last tile in an odd row, below the last row): the last place
        const fm = cands.find((c) => c.kind === "floors" && c.mine), inQ = (q) => x >= q.left && x <= q.left + q.width && y >= q.top && y <= q.top + q.height;
        if (fm && inQ(fm.rect) && !rects0.some(inQ)) {
          let last = -1; rects0.forEach((q, j) => { if (last < 0 || q.top > rects0[last].top + 4 || (Math.abs(q.top - rects0[last].top) <= 4 && q.left > rects0[last].left)) last = j; });
          const L = last >= 0 && rects0[last]; if (L && (y > L.top + L.height - 4 || (y >= L.top && x > L.left + L.width))) { target = last; endZone = true; }   // the slot shows where the tile ends up: the tiles close up its old place (so it can be the other column)
        }
        if (fm && inQ(fm.rect) && !rects0.some(inQ) && !endZone) {   // a hole in the middle of the grid (the empty cell right of a tile in a row that is not the last): the lifted tile lands there, right after that row's last tile
          const row = rects0.map((_, j) => j).filter((j) => j !== from && y >= rects0[j].top - 7 && y <= rects0[j].top + rects0[j].height + 7);
          if (row.length) {
            const tl = row.reduce((a, j) => (rects0[j].left > rects0[a].left ? j : a), row[0]), q = rects0[tl], hl = q.left + q.width + 8;
            if (x > q.left + q.width && hl + rects0[from].width <= fm.rect.left + fm.rect.width + 1) { target = from > tl ? (tl + 1 === from ? from : tl + 1) : tl; holeQ = { left: hl, top: q.top, width: rects0[from].width, height: rects0[from].height }; }
          }
        }
      }
      const noop = tilesHit && combId(t) === firstUnit(S.info.home_units) && !tilesAfter;   // already the first unit and the pointer on the left half: nothing changes
      to = tilesHit && !bad ? noop || !firstUnit(S.info.home_units, combId(t)) ? from : from === 0 ? Math.min(1, items.length - 1) : 0 : target; const over = to !== from && !bad && !xt && !hg;
      const land = over && vertical ? rowTo(rects0, from, to) : to;   // a lifted item too wide to sit beside the row under it: before / after that whole row
      const swap = over && (pick ? pick.swap : land === to && !endZone && !holeQ && canSwap(from, to));   // the free space after the last tile: a plain move to the end, never a swap
      const pp = over && vertical && land === to ? plan(to) : null, pa = pp ? pp.after : undefined;   // the other page column: the side the slot shows, before the row's first / after its last
      ref = over ? { t: items[pa === undefined ? land : pa ? Math.max(...pp.row) : Math.min(...pp.row)], after: pa !== undefined ? pa : land > from, swap } : null;
      if (over && tilesHit && ref) ref = { t: { forceId: firstUnit(S.info.home_units, combId(t)), kind: "home", key: "_first" }, after: tilesAfter, swap: false };   // over the top tiles: the first place of the Home sequence (the grid then flows it beside them)
      if (over && dbgOn() && pp && pp.beside !== undefined) dbgSet("homebeside", "from " + from + " to " + to + " beside " + pp.beside + " after " + pa + " rects " + rects0.map((q, j) => j + ":" + [q.left, q.top, q.width, q.height].map(Math.round).join(",")).join(" | "));   // Home cards: where a drop beside a card lands
      if (dbgOn() && !room0()) { const v = "from " + from + " to " + to + " best " + best + " ratio " + br.toFixed(2) + " bad " + bad + (badBy ? " by " + badBy : "") + " tilesHit " + tilesHit + (tilesHit ? " after " + tilesAfter : "") + " xt " + !!xt + " over " + over + " land " + land + " vertical " + vertical + " ref " + (ref ? items.indexOf(ref.t) + (ref.after ? " after" : " before") : "none") + (pp && pp.beside !== undefined ? " beside " + pp.beside : ""); if (v !== S.lastHover) { S.lastHover = v; dbgSet("homehover", v); } }   // every hover: why a drop does or does not change something
      ghost.classList.toggle("no", !over && bad && !hg); document.body.classList.toggle("no", !over && bad && !hg);
      if (!g0.still) { const gr = ghost.getBoundingClientRect();   // what a drop does right now (not before the finger moves: the lift hint stays, "Let go for settings")
        if (hg) showHint("Move to " + hg.name, gr);
        else if (xt) showHint("Move to " + xt.group, gr);
        else if (!over && bad) showHint(t.kind === "room" && !room0() ? (badBy === "room outside the groups" ? "Cannot drop here. Drop it in a room group." : "Cannot drop here. Room tiles only move between floors.") : badBy === "room groups" ? "Cannot drop here" : "Cannot move it to another group", gr, true);
        else if (over) showHint(swap ? "Drop on another item to swap" : "Drop to place here", gr);
        else showHint(pick ? "It stays where it is" : "Move onto another item", gr); }
      const order = items.map((_, j) => j).filter((j) => j !== from); if (over && !tilesHit) order.splice(land, 0, from); else if (!(xt && !vertical)) order.splice(from, 0, from);   // over another group: the own group closes the gap of the lifted tile
      ord = order;
      const after = pick ? pick.after : to > from, fl = over && !xt && !tilesHit && !holeQ ? flow(to, after, swap) : null; flowSlot = null;
      if (fl) { ref = { t: items[to], after, swap }; flowSlot = landing(fl); }
      else unflow();
      items.forEach((_, j) => {   // the preview: the item under the lifted one takes its place (swap), or the neighbours make room (insertion)
        if (j === from) { for (const [b] of saved[j]) b.style.opacity = "0"; for (const [e] of hidden) e.style.setProperty("visibility", "hidden", "important"); return; }
        if (fl) { for (const [b, tr] of saved[j]) b.style.transform = tr; return; }   // the grid cells move instead (below)
        const a = R(j); let n = swap ? (j === to ? R(from) : a) : R(order.indexOf(j));
        if (!swap && vertical) n = { left: a.left, top: rects0[j].top + (over && !tilesHit ? plan(to).dy[j] : 0) - off() };
        if ((xt || tilesHit) && vertical && j > from) { const f0 = rects0[from], lower = items.map((_, k) => rects0[k]).filter((q, k) => k !== from && q.top > f0.top + 4 && q.left < f0.left + f0.width - 24 && q.left + q.width > f0.left + 24); if (lower.length && rects0[j].top > f0.top + 4 && rects0[j].left < f0.left + f0.width - 24 && rects0[j].left + rects0[j].width > f0.left + 24) n = { left: a.left, top: n.top - (Math.min(...lower.map((q) => q.top)) - f0.top) }; }   // the lifted card's old place closes up (no empty box) while the landing is elsewhere   // a column: the items passed move by the lifted one's height + gap
        const dx = n.left - a.left, dy = n.top - a.top;
        for (const [b, tr] of saved[j]) b.style.transform = (dx || dy) && !(holeQ && over) ? `translate(${dx}px,${dy}px)` : tr;   // into a hole: nothing moves aside
      });
      if (fl) for (const [c, [dx, dy]] of fl.moves) {
        if (fl.mine.includes(c) || (!flowed.has(c) && !dx && !dy)) continue;
        if (!flowed.has(c)) { flowed.set(c, [c.style.transform, c.style.transition]); c.style.transition = "transform .18s ease"; void c.offsetWidth; }
        const v = dx || dy ? `translate(${dx}px,${dy}px)` : flowed.get(c)[0]; if (c.style.transform !== v) { c.style.transform = v; wake(); }
      }
      if (fl) regrow(fl.par, fl.dh);
      if (over) { const q = flowSlot ? flowSlot : swap ? R(to) : !vertical ? { left: R(to).left, top: R(to).top, width: rects0[from].width, height: rects0[from].height } : (() => { const sl = plan(to).slot; return { left: sl.left, top: sl.top - off(), width: sl.width, height: sl.height }; })();   // the slot = where the item lands (a column: its own height at its new top)
        Object.assign(drop.style, { display: "", left: q.left + 3 + "px", top: q.top + 3 + "px", width: q.width - 6 + "px", height: q.height - 6 + "px" }); }
      else if (xt && gapOn && gcellR) { Object.assign(drop.style, { display: "", left: gcellR.left + 3 + "px", top: gcellR.top + 3 + "px", width: gcellR.width - 6 + "px", height: gcellR.height - 6 + "px" }); }   // the white slot shows the landing cell, as inside a group
      else if (xt && gapOn) drop.style.display = "none";
      else if (xt) { const q = xt.slot || xt.rect; if (dbgOn()) { const rr = (z) => z ? [z.left, z.top, z.width, z.height].map(Math.round).join(",") : "none"; const v = "slot " + rr(xt.slot) + " rect " + rr(xt.rect) + " group " + xt.group + " ref " + xt.ref + " after " + xt.after; if (v !== S.lastSlotDbg) { S.lastSlotDbg = v; dbgSet("xslot", v); } } Object.assign(drop.style, { display: "", left: q.left + 3 + "px", top: q.top + 3 + "px", width: q.width - 6 + "px", height: q.height - 6 + "px" }); }   // another group: the slot shows the side of the tile it lands on
      else if (pick) { const q = R(from); Object.assign(drop.style, { display: "", left: q.left + 3 + "px", top: q.top + 3 + "px", width: q.width - 6 + "px", height: q.height - 6 + "px" }); }   // the old place is the nearest: the slot says so
      else drop.style.display = "none";
      if (holeQ && over) Object.assign(drop.style, { display: "", left: holeQ.left + 3 + "px", top: holeQ.top - off() + 3 + "px", width: holeQ.width - 6 + "px", height: holeQ.height - 6 + "px" });   // the white slot sits on the hole
      if (over && tilesHit && tilesQ) { const f = rects0[from], w = f.width, left = tilesAfter ? tilesQ.left + tilesQ.width + 8 : Math.max(0, tilesQ.left - w - 8); Object.assign(drop.style, { display: "", left: left + 3 + "px", top: tilesQ.top + 3 + "px", width: w - 6 + "px", height: f.height - 6 + "px" }); }   // beside the tile: left of it before, right of it after
      if (xt && xt.hl) Object.assign(hl.style, { display: "", left: xt.hl.left - 4 + "px", top: xt.hl.top - 4 + "px", width: xt.hl.width + 8 + "px", height: xt.hl.height + 8 + xgrow + "px" }); else hl.style.display = "none";   // the whole target group (heading + tiles)
      hl.classList.toggle("hd-hg", !!hg); if (hg) hgShow(hg, hl, drop);
    };
    const loop = () => {   // auto-scroll near the top / bottom edge
      const edge = 70, top = Math.max(0, sc ? sc.getBoundingClientRect().top : 0), bot = Math.min(innerHeight, sc ? sc.getBoundingClientRect().bottom : innerHeight);   // the visible part of the scroller (a sheet can reach below the screen)
      const dy = y < top + edge ? -12 : y > bot - edge ? 12 : 0;
      if (dy) { if (sc) sc.scrollBy(0, dy); else scrollBy(0, dy); }
      if (!S.edit || !ghost.isConnected || !S.items) { finish(false); return; }   // edit mode ended under the drag
      try { update(); } catch (e) { if (S.dragErr !== String(e)) { S.dragErr = String(e); console.warn("YADASH edit: drag frame", e); dbgSet("dragerr", String((e && e.stack) || e).slice(0, 400)); } }   // one bad frame never freezes the ghost: the next frame follows the pointer again
      raf = requestAnimationFrame(loop);
    };
    const restore = () => {
      for (const sv of saved) for (const [b, tr, ts, op] of sv) { b.style.transform = tr; b.style.transition = ts; b.style.opacity = op; }
      for (const [e, v, pr] of hidden) { if (v) e.style.setProperty("visibility", v, pr); else e.style.removeProperty("visibility"); }
      for (const e of soloEls) e.style.visibility = "";
      unflow(); clearGap(); ghost.remove(); drop.remove(); hl.remove(); S.dragging = false; draw();
    };
    let ended = false;
    const finish = (commit) => {
      if (ended) return; ended = true;
      cancelAnimationFrame(raf); removeEventListener("keydown", key, true); dbgMark("finish start");
      hideHint(); document.body.classList.remove("hd-dragging", "no");
      if (commit && hg) {   // into a group of your own: one save of the Home cards
        const cards = hgCards(hgF, hg), from = ghost.getBoundingClientRect(); drop.style.display = "none"; hl.style.display = "none"; document.body.classList.remove("hd-lifted"); restore();
        const placed = hgPlace(t, hgF.idx, hg, null, from);   // the card slides into the group now; the save waits for Done
        Promise.resolve(hgCommit(t, cards, hg.name, placed)).catch((e) => { fail("Could not move it. Try again.", e); refetch().then(() => S.edit && !G && draw()).catch(() => {}); }); return;
      }
      if (commit && xt && !ref) {   // into another group: the tile moves in the DOM at once (next to its new neighbour), the editor state follows, the save runs in the background; only a failure reconciles
        const m = xt, a = String(t.key).replace(/^#/, ""), gr = S.info.group_rooms, snap = gr.map((l) => l.slice()), tg = m.group === S.info.group_other ? S.info.group_names.indexOf(null) : S.info.group_names.indexOf(m.group);
        getSelection()?.removeAllRanges(); drop.style.display = "none"; hl.style.display = "none";
        const gcell = (n) => { for (let k = 0; n && k < 40; k++) { if (n.parentElement && getComputedStyle(n.parentElement).display === "grid") return n; n = n.parentElement || (n.parentNode && n.parentNode.host); } return null; };   // the grid item itself (a card host is display:contents: its inner box is no grid item)
        const tb = gcell(t.node), fl = S.items.map((z) => z.t).find((z) => z.kind === "floors" && z.floor === m.group && z.node.isConnected);
        const rt = m.ref ? S.items.map((z) => z.t).find((z) => z.kind === "room" && z.node.isConnected && A0(z.key) === m.ref) : null;
        const first = !rt && fl ? groupTiles(fl)[0] : null;
        let before = null, par = null;   // insert tb before `before` in `par`
        if (rt) { const rb = gcell(rt.node); if (rb) { par = rb.parentNode; before = m.after ? rb.nextSibling : rb; } }
        else if (first && gcell(first)) { const fb = gcell(first); par = fb.parentNode; before = fb; }
        else if (fl && gcell(fl.node)) { const hb = gcell(fl.node); par = hb.parentNode; before = hb.nextSibling; }   // an empty group: right after its heading
        let moved = false; dbgMark("target found, same parent: " + !!(tb && par && par === tb.parentNode) + ", container: " + !!par);
        if (tb && par && before !== tb && !tb.contains(par)) { try { par.insertBefore(tb, before); moved = true; } catch (e) { /* the ghost below stands in */ } }
        if (a && tg >= 0) { for (const l of gr) { const k = l.indexOf(a); if (k >= 0) l.splice(k, 1); } const l = gr[tg], rk = rt ? String(rt.key).replace(/^#/, "") : null, r = rk ? l.indexOf(rk) : -1; l.splice(r >= 0 ? r + (m.after ? 1 : 0) : 0, 0, a); }   // the next draw() already matches
        const fail = () => { gr.forEach((l, k) => l.splice(0, l.length, ...snap[k])); refetch().then(() => S.edit && !G && draw()); };
        const p = Promise.resolve(commitMove(t, { xg: m }, false, false, undefined, moved)); dbgMark("commitMove started (moved=" + moved + ")");
        if (moved) { document.body.classList.remove("hd-lifted"); restore(); dbgMark("restore done"); p.catch(fail); return; }   // done on screen: the ghost is gone, the page refreshes quietly behind it
        const slot = m.slot; ghost.classList.add("landed"); if (slot) Object.assign(ghost.style, { left: slot.left + "px", top: slot.top + "px", width: slot.width + "px", height: slot.height + "px" });   // no container found: the ghost stands in until the refreshed page is there
        const end = (bad) => { if (bad === true) gr.forEach((l, k) => l.splice(0, l.length, ...snap[k])); document.body.classList.remove("hd-lifted"); ghost.style.opacity = "0"; setTimeout(restore, 200); };
        p.then(() => end(false), () => end(true)); return;
      }
      document.body.classList.remove("hd-lifted");
      if (!(commit && ref)) { restore(); return; }
      if (t.kind === "room" && ref.t && ref.t.kind === "room" && !room0()) {   // a room tile dropped in its own group: the tile cell takes its place in the grid at once (a swap: the two cells exchange), the ghost is gone, the save and the refresh follow quietly
        const tb = gridCell(t.node), rb = gridCell(ref.t.node);
        if (!(tb && rb && tb !== rb && tb.parentNode === rb.parentNode)) dbgMark("tile place skipped: cells " + !!tb + "/" + !!rb + " same parent " + !!(tb && rb && tb.parentNode === rb.parentNode));
        if (tb && rb && tb !== rb && tb.parentNode === rb.parentNode) {
          const rollback = dropPreview([tb.parentNode], ["group_rooms"]), gr = S.info.group_rooms || [], ts = String(t.key).replace(/^#/, ""), rs = String(ref.t.key).replace(/^#/, "");
          try {
            if (ref.swap) { const ma = document.createComment(""), mb = document.createComment(""); tb.before(ma); rb.before(mb); mb.before(tb); ma.before(rb); ma.remove(); mb.remove(); }
            else rb.parentNode.insertBefore(tb, ref.after ? rb.nextSibling : rb);
            for (const l of gr) { const i = l.indexOf(ts), j = l.indexOf(rs); if (i < 0 || j < 0) continue; if (ref.swap) { l[i] = rs; l[j] = ts; } else { l.splice(i, 1); l.splice(l.indexOf(rs) + (ref.after ? 1 : 0), 0, ts); } }
            document.body.classList.remove("hd-lifted"); restore(); dbgMark("restore done (tile placed)");
            commitMove(t, ref.t, ref.after, ref.swap, undefined, true).then(rollback, () => rollback(false)); return;
          } catch (e) { dbgMark("tile place failed: " + (e && e.message)); /* the ghost below stands in */ }
        }
      }
      if (!room0() && ref.t && ref.t.forceId) { let ft = items.find((i) => combId(i) === ref.t.forceId), aft = ref.after; if (!ft) { ft = items.find((i) => i !== t && combId(i)); aft = false; }   // the forced unit is the strip of top tiles itself (no drag item): before the first item after the strip
        if (ft && ft !== t) ref = { t: ft, after: aft, swap: false }; }   // over the top tiles: the first unit itself is the target, so the cells move below and the move joins the draft (it waits for Done)
      try { dbgMark("branch: t " + t.kind + (t.home ? "/home" : "") + " ref " + (ref.t && ref.t.kind) + " swap " + !!ref.swap + " forceId " + !!(ref.t && ref.t.forceId) + " combId " + !!combId(t) + "/" + !!(ref.t && combId(ref.t)) + " homeUnit " + JSON.stringify(homeUnit(t)) + "/" + JSON.stringify(ref.t && homeUnit(ref.t)) + " room0 " + !!room0()); } catch (e) { /* debug only */ }
      if (!room0() && ref.t && !ref.t.forceId && (t.kind === "floors" || combId(t) || homeUnit(t)) && (ref.t.kind === "floors" || combId(ref.t) || homeUnit(ref.t))) {   // a Home group or unit dropped on the Home page: its cells take the new place in the grid at once, the move is queued
        const cellsOf = (i) => { const out = []; for (const b of boxesOf0(i)) { const c = gridCell(b); if (c && !out.includes(c)) out.push(c); } return withEnd(i, out).sort((x, y) => (x.compareDocumentPosition(y) & 4 ? -1 : 1)); };
        let mine = cellsOf(t), theirs = cellsOf(ref.t), par = mine[0] && mine[0].parentNode;
        if (mine.length === 1 && theirs.length === 1 && mine[0] === theirs[0] && t.node && ref.t.node) {   // top tiles: both sit in the one grid cell of their stack: the two tile nodes (siblings under the nearest common parent) are what move
          const chain = (n) => { const o = []; for (let e = n; e; e = e.parentNode) o.push(e); return o; };
          const ca = chain(t.node), cb = chain(ref.t.node), lca = ca.find((x) => cb.includes(x)), ia = ca.indexOf(lca) - 1, ib = cb.indexOf(lca) - 1;
          if (lca && ia >= 0 && ib >= 0 && ca[ia] !== cb[ib]) { mine = [ca[ia]]; theirs = [cb[ib]]; par = lca; }
        }
        const tpar = theirs.length && theirs[0].parentNode;   // a Home card dropped among the room groups (another grid, e.g. the other page column): its cells go into that grid, the move joins the draft like every other move
        if (par && mine.every((c) => c.parentNode === par) && tpar && theirs.every((c) => c.parentNode === tpar) && !mine.some((c) => theirs.includes(c))) {
          let b = ref.after ? theirs[theirs.length - 1].nextSibling : theirs[0]; while (b && mine.includes(b)) b = b.nextSibling;
          const ia = combId(t), ib = combId(ref.t), ha = homeUnit(t), hb = homeUnit(ref.t), hu = S.info.home_units || {};
          const mv = (arr, a0, b0) => { if (!Array.isArray(arr)) return; const i = arr.indexOf(a0); if (i < 0 || arr.indexOf(b0) < 0) return; arr.splice(i, 1); arr.splice(arr.indexOf(b0) + (ref.after ? 1 : 0), 0, a0); };
          const kd = ha && hb && ha.kind === hb.kind && ha.kind !== "bar" ? ha.kind : "items", same = (arr, a0, b0) => { if (!Array.isArray(arr) || arr.indexOf(a0) < 0 || arr.indexOf(b0) < 0) return false; const c = arr.filter((x) => x !== a0); c.splice(c.indexOf(b0) + (ref.after ? 1 : 0), 0, a0); return JSON.stringify(c) === JSON.stringify(arr); };
          if (!ref.swap && (ia && ib ? same(hu.items, ia, ib) : ha && hb ? same(hu[kd], ha.id, hb.id) : false)) { dbgMark("cells: order unchanged, nothing moves"); document.body.classList.remove("hd-lifted"); restore(); return; }   // New b: the drop leaves the stored order as it is (e.g. the last Home card before the first room group, dropped at the top of the room column): the card stays, as the draft does (it showed there, uncounted and not saved)
          try {
            const rollback = dropPreview([par, tpar], ["home_units", "groups", "group_names", "group_rooms"]);
            dbgMark("cells " + mine.length + "/" + theirs.length + " same parent " + (par === tpar));
            if (ref.swap) { const ma = document.createComment(""), mb = document.createComment(""); mine[0].before(ma); theirs[0].before(mb); for (const c of mine) mb.before(c); for (const c of theirs) ma.before(c); ma.remove(); mb.remove(); }   // a swap: the two sets of cells exchange places
            else for (const c of mine) tpar.insertBefore(c, b);
            const pr = Promise.resolve(commitMove(t, ref.t, ref.after, ref.swap, undefined, true));   // commitMove reads the old order first (the "nothing to save" check), the lists below follow
            const xs = (arr, a0, b0) => { if (!Array.isArray(arr)) return; const i = arr.indexOf(a0), j = arr.indexOf(b0); if (i < 0 || j < 0) return; arr[i] = b0; arr[j] = a0; };
            if (ref.swap) {
              if (ia && ib) { xs(hu.items, ia, ib); if (t.kind === "floors" && ref.t.kind === "floors") { const gn = S.info.group_names || [], gi = gn.indexOf(t.floor), gj = gn.indexOf(ref.t.floor); if (gi >= 0 && gj >= 0) for (const k of ["group_names", "group_rooms"]) { const l = S.info[k]; if (Array.isArray(l)) { const m = l[gi]; l[gi] = l[gj]; l[gj] = m; } } xs(S.info.groups, t.floor, ref.t.floor); } }
              else if (ha && hb) xs(hu[ha.kind], ha.id, hb.id);
              else if (t.kind === "floors" && ref.t.kind === "floors") xs(S.info.groups, t.floor, ref.t.floor);
            }
            else if (ia && ib) { mv(hu.items, ia, ib); if (t.kind === "floors" && ref.t.kind === "floors") { const gn = (S.info.group_names || []).slice(), gi = gn.indexOf(t.floor); if (gi >= 0) { gn.splice(gi, 1); const at = gn.indexOf(ref.t.floor) + (ref.after ? 1 : 0); if (at >= (ref.after ? 1 : 0)) for (const k of ["group_names", "group_rooms"]) { const l = S.info[k]; if (Array.isArray(l)) { const [m] = l.splice(gi, 1); l.splice(at, 0, m); } } } mv(S.info.groups, t.floor, ref.t.floor); } }
            else if (ha && hb) mv(hu[ha.kind], ha.id, hb.id);
            else if (t.kind === "floors" && ref.t.kind === "floors") { mv(S.info.groups, t.floor, ref.t.floor); }
            document.body.classList.remove("hd-lifted"); restore(); dbgMark("restore done (cells placed)"); pr.then(rollback, () => rollback(false)); for (const ms of [250, 900, 2000]) setTimeout(() => { if (S.edit && !G) { const n0 = (S.layer || { children: [] }).children.length; draw(); dbgMark("redraw +" + ms + " layer " + n0 + " -> " + (S.layer || { children: [] }).children.length); } }, ms);   // the moved cards may be re-rendered by their stack: the outlines are drawn again from the page as it is then
            return;
          } catch (e) { dbgMark("home cells failed: " + (e && e.message)); /* the ghost below stands in */ }
        } else dbgMark("home cells skipped: par " + !!par + " mine " + mine.length + " theirs " + theirs.length + " sameParent " + !!(par && mine.every((c) => c.parentNode === par) && theirs.every((c) => c.parentNode === par)));
      }
      if (room0() && ref.t && !ref.t.forceId) {   // a move inside a pop-up (a section or a card): its cells take the new place at once and the move joins the draft, like a move on Home (Done saves it, Cancel drops it)
        const cellsP = (i) => { const out = []; for (const b of (i.kind === "part" ? i.members.filter((m) => m.isConnected) : [i.node])) { const c = gridCell(b); if (c && !out.includes(c)) out.push(c); } return out.sort((x, y) => (x.compareDocumentPosition(y) & 4 ? -1 : 1)); };
        const mine = cellsP(t), theirs = cellsP(ref.t), par = mine[0] && mine[0].parentNode;
        if (par && theirs.length && mine.concat(theirs).every((c) => c.parentNode === par) && !mine.some((c) => theirs.includes(c))) {
          try {
            const rollback = dropPreview([par]);
            let b = ref.after ? theirs[theirs.length - 1].nextSibling : theirs[0]; while (b && mine.includes(b)) b = b.nextSibling;
            if (ref.swap) { const ma = document.createComment(""), mb = document.createComment(""); mine[0].before(ma); theirs[0].before(mb); for (const c of mine) mb.before(c); for (const c of theirs) ma.before(c); ma.remove(); mb.remove(); }
            else for (const c of mine) par.insertBefore(c, b);
            const pr = Promise.resolve(commitMove(t, ref.t, ref.after, ref.swap, undefined, true));
            document.body.classList.remove("hd-lifted"); restore(); dbgMark("restore done (pop-up cells placed)");
            pr.then(rollback, () => rollback(false)); for (const ms of [250, 900]) setTimeout(() => { if (S.edit && !G) draw(); }, ms);
            return;
          } catch (e) { dbgMark("pop-up cells failed: " + (e && e.message)); /* the ghost below stands in */ }
        } else dbgMark("pop-up cells skipped: mine " + mine.length + " theirs " + theirs.length);
      }
      // optimistic drop: the previewed order stays and the ghost settles into the landing slot until the saved dashboard has refreshed
      const sw = ref.swap, q = flowSlot ? flowSlot : sw ? R(to) : { left: vertical ? plan(to).slot.left : R(ord.indexOf(from)).left, top: (vertical ? plan(to).slot.top : rects0[ord.indexOf(from)].top) - off() };
      if (!matchMedia("(prefers-reduced-motion:reduce)").matches) ghost.style.transition = "left .15s ease,top .15s ease,transform .15s ease";
      ghost.style.transform = "none"; ghost.style.left = q.left + "px"; ghost.style.top = q.top + "px";
      drop.style.display = "none";
      Promise.resolve(commitMove(t, ref.t, ref.after, ref.swap, restore)).finally(restore);
    };
    const key = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); endGesture(); finish(false); S.tappedAt = Date.now() + 1500; } };
    addEventListener("keydown", key, true);
    loop();
    return { move(nx, ny) { x = nx; y = ny; }, up(nx, ny) { x = nx; y = ny; update(); finish(true); }, cancel() { finish(false); } };
  }
  async function commitMove(t, ref, after, swap, onShown, draft, keyboard = false) {   // draft: its saves join the draft (a __draft marker in each message, no global flag)
      // onShown: called as soon as the regenerated dashboard is there (the drag leftovers can go then, before the slower tail)   // one save at the drop (a swap of two apart items: two saves, one Undo), then the dashboard regenerates
    const room = openRoom(); const pop = !room && openPop();
    const A = (k) => ((S.info.rooms || {})[String(k).replace(/^#/, "")] || {}).area_id;
    const placeCall = (a, b, aft) => {   // "a goes before / after b" with the order key of the kind
      if (room && a.kind === "part") return { type: "yadash/edit/part_place", area_id: room.area_id, key: a.part, ref: b.part, after: aft };
      if (b.forceId) { const id = combId(a) || (homeUnit(a) || {}).id; return id ? { type: "yadash/edit/home_place", kind: "items", item: id, ref: b.forceId, after: aft } : null; }   // dropped over the top tiles: before the first unit of the sequence (by id: the drag list is only the cards outlined on the page)
      if (combId(a) && combId(b)) return { type: "yadash/edit/home_place", kind: "items", item: combId(a), ref: combId(b), after: aft };   // the combined Home sequence
      if (!room && !pop && (["home", "carousel", "player"].includes(a.kind) || a.home)) { const x = homeUnit(a), y = homeUnit(b); return x && y ? { type: "yadash/edit/home_place", kind: x.kind === y.kind && x.kind !== "bar" ? x.kind : "items", item: x.id, ref: y.id, after: aft } : null; }
      if (!room && !pop && a.kind === "floors") return { type: "yadash/edit/group_place", name: a.floor, ref: b.floor, after: aft };
      if (!room && !pop && a.kind === "room") return { type: "yadash/edit/room_place", area_id: A(a.key), ref: A(b.key), after: aft };
      if (room && a.kind === "card") { const la = listOf(room, a.entity); if (la && la[1].includes(b.entity)) return { type: "yadash/edit/list_place", area_id: room.area_id, list: la[0], entity: a.entity, ref: b.entity, after: aft }; }
      if (room && a.kind === "card") return { type: "yadash/edit/card/set", area_id: room.area_id, entity_id: a.entity, place: { entity: b.entity, after: aft } };
      return null;
    };
    const move = (arr, from, to) => { const a = arr.slice(); const [m] = a.splice(from, 1); a.splice(to, 0, m); return a; };
    const exch = (arr, a, b) => { const c = arr.slice(); [c[a], c[b]] = [c[b], c[a]]; return c; };
    const place = (len, from, refIdx) => { let to = refIdx + (after ? 1 : 0); if (from < to) to -= 1; return Math.max(0, Math.min(len - 1, to)); };
    let calls = [], done = null, local = null;   // local: a pop-up list as the draft holds it now (the next move builds on it)
    if (dbgOn()) dbgSet("commit", { t: t.key, ref: ref && (ref.key || (ref.hg ? "hg" : ref.xg ? "xg" : "?")), after: !!after, swap: !!swap });
    if (!keyboard && room && (t.kind === "custom" || t.kind === "card") && S.ptrXY) {   // your card and the room's cards: the card under the pointer is the reference, its left half = before, right half = after (the grid's landing slot can name a card elsewhere)
      const scN = (popScroller(findPopup((location.hash || "").slice(1))) || { scrollTop: 0 }).scrollTop, [px, py0] = S.ptrXY, py = py0 + scN;   // page positions at the lift, the pointer in the same frame
      const rr = (x) => { const q = S.liftRects && S.liftRects.get(x); return q ? { left: q.left, top: q.top, width: q.width, height: q.height, right: q.left + q.width, bottom: q.top + q.height } : null; };
      const under = (S.items || []).map((x) => x.t).find((x) => x !== t && ((x.kind === "custom" && !x.home) || (x.kind === "card" && x.entity)) && (t.kind === "custom" || x.kind === "custom") && (() => { const r = rr(x); return r && r.width && px >= r.left && px <= r.right && py >= r.top && py <= r.bottom; })());
      if (under) { const r = rr(under); ref = under; after = px > r.left + r.width / 2; swap = false; }
    }
    if (!keyboard && room && t.kind === "custom" && ref && ref.kind === "custom" && !after) {   // "before your card X" with a room card right before X on the page: the same spot is "after that room card" (it joins that card's group)
      const R = (x) => { const n = x.box && x.box.isConnected ? x.box : x.node; const r = n && n.isConnected ? n.getBoundingClientRect() : null; return r && r.width ? r : null; };
      const seq = (S.items || []).map((x) => x.t).filter((x) => x !== t && R(x) && ((x.kind === "custom" && !x.home) || (x.kind === "card" && x.entity))).sort((a, b) => { const p = R(a), q = R(b); return Math.abs(p.top - q.top) > 8 ? p.top - q.top : p.left - q.left; });
      const k = seq.indexOf(ref), pv = k > 0 ? seq[k - 1] : null; if (pv && pv.kind === "card" && (partOf(pv) || {}).part === (partOf(ref) || {}).part) { ref = pv; after = true; }
    }
    if (ref && ref.hg) { calls = [{ type: "yadash/edit/home_cards/set", cards: ref.hg.cards, undo: true }]; done = ref.hg.name ? "Moved to " + ref.hg.name + "." : "Moved out of the group."; }   // a Home card into / inside / out of a group of your own
    else if (ref && ref.xg) { calls = [{ type: "yadash/edit/room_move", area_id: A(t.key), group: ref.xg.group, ...(ref.xg.ref ? { ref: ref.xg.ref, after: ref.xg.after } : {}) }]; done = "Moved to " + ref.xg.group + "."; }
    else if (room && t.kind === "card" && ref && ref.kind === "custom") {   // a room card dropped by a card you added: that card's place is stored on the other side of it
      const id = idOf((S.roomCards[room.area_id] || [])[ref.index]), pt = partOf(t); if (!id) return;
      calls = [{ type: "yadash/edit/room_own_place", area_id: room.area_id, card_id: id, part: (pt && pt.part) || "other", ref: t.entity, after: !after }]; }
    else if (room && t.kind === "custom" && ref && ref.kind === "card") {   // dropped by a card of the room: it joins that card's group, before / after it
      const id = idOf((S.roomCards[room.area_id] || [])[t.index]), pt = partOf(ref); if (!id) return;
      calls = [{ type: "yadash/edit/room_own_place", area_id: room.area_id, card_id: id, part: (pt && pt.part) || "other", ref: ref.entity, after: !!after }]; done = pt && pt.label ? "Moved to " + pt.label + "." : null; }
    else if (room && t.kind === "custom") { const l = S.roomCards[room.area_id] || []; const id = idOf(l[t.index]); const nl = swap ? exch(l, t.index, ref.index) : move(l, t.index, place(l.length, t.index, ref.index)); calls = [{ type: "yadash/edit/room_cards/set", area_id: room.area_id, cards: nl, undo: true }, ...(id ? [{ type: "yadash/edit/room_own_place", area_id: room.area_id, card_id: id }] : [])]; local = () => { S.roomCards[room.area_id] = nl; }; }   // among your own cards: back to their own order (a place by a room card is dropped)
    else if (pop && t.kind === "card") {
      const P = S.pops[pop]; const rank = new Map((P.order || []).map((k, i) => [k, i]));
      const keys = (P.cards || []).map((c, i) => [c.key, i]).sort((a, b) => (rank.has(a[0]) ? rank.get(a[0]) : 1000 + a[1]) - (rank.has(b[0]) ? rank.get(b[0]) : 1000 + b[1])).map((p) => p[0]);
      const from = keys.indexOf(t.pkey), to = keys.indexOf(ref.pkey); if (from < 0 || to < 0) return;
      const no = swap ? exch(keys, from, to) : move(keys, from, place(keys.length, from, to)); calls = [{ type: "yadash/edit/popup/set", hash: pop, order: no, undo: true }]; local = () => { P.order = no; };
    } else if (pop && t.kind === "custom") { const l = (S.pops[pop] || {}).added || []; const nl = swap ? exch(l, t.index, ref.index) : move(l, t.index, place(l.length, t.index, ref.index)); calls = [{ type: "yadash/edit/popup/set", hash: pop, added: nl, undo: true }]; local = () => { if (S.pops[pop]) S.pops[pop].added = nl; }; }
    else {
      const c1 = placeCall(t, ref, after); if (!c1) return; calls = [c1];
      if (!swap && c1.type === "yadash/edit/home_place") { const cur = ((S.info.home_units || {})[c1.kind]) || [], nxt = cur.filter((u) => u !== c1.item), at = nxt.indexOf(c1.ref); if (at >= 0) { nxt.splice(at + (c1.after ? 1 : 0), 0, c1.item); if (JSON.stringify(nxt) === JSON.stringify(cur)) return; } }   // the same order again: nothing to save, nothing to wait for
      const seq = swap && c1.type === "yadash/edit/home_place" ? ((S.info.home_units || {})[c1.kind]) || [] : null, si = seq ? seq.indexOf(c1.item) : -1, sj = seq ? seq.indexOf(c1.ref) : -1;
      const g = swap && !(si >= 0 && sj >= 0) ? groupOf(t) : null;
      if (si >= 0 && sj >= 0) {   // Home: an exact exchange in the stored order (hidden units keep their places)
        c1.after = si < sj; if (Math.abs(si - sj) > 1) calls.push({ type: c1.type, kind: c1.kind, item: c1.ref, ref: seq[si < sj ? si + 1 : si - 1], after: si > sj });
      }
      if (g) {   // a swap of two items that are not neighbours: the other one then goes to the place the lifted one left
        const i = g.index, jx = g.list.findIndex((x) => x.key === ref.key);
        if (jx >= 0 && Math.abs(i - jx) > 1) { const nb = i < jx ? g.list[i + 1] : g.list[i - 1]; const c2 = nb && placeCall(ref, nb, i > jx); if (c2) calls.push(c2); }
      }
    }
    const wait = el("div", { class: "hd-toast" }, "Saved, updating…"); document.body.append(wait);
    try {
      let undo = null, upd = null; await watchUpdates();
      let giveUndo; const undoP = new Promise((r) => { giveUndo = r; }); undoToast(undoP, done || (swap ? "Swapped." : "Moved."));   // the Undo toast is there at once; its button waits for the save
      const tSave = Date.now(); let early = 0, shown = false; const show = () => { clearInterval(early); if (!shown && onShown) { shown = true; onShown(); } };
      if (onShown) early = setInterval(() => { if (Date.now() - tSave > 15000) clearInterval(early); else if ((S.updAt || 0) >= tSave && (S.lvSetAt || 0) > S.updAt) { clearInterval(early); setTimeout(show, 80); } }, 40);   // HA's panel set the new config: the drag leftovers go now, not after the quiet wait for more updates
      dbgMark("ws send"); let changed = false; for (const c of calls) { upd = nextUpdate(); const res = await hass().callWS(draft ? { ...c, __draft: true } : c); dbgMark("ws reply"); if (!res || res.changed !== false) changed = true; if (res && res.undo && !undo) { undo = res.undo; giveUndo(undo); } }   // the update of the last save is the one to wait for
      giveUndo(undo); if (!undo) dropUndo();
      if (draft && local) local();
      if (!changed) { clearInterval(early); wait.remove(); dropUndo(); return !!draft; }   // the saved order equals the shown one: no regeneration, nothing to wait for
      try { await refreshSoon(upd); } finally { clearInterval(early); } dbgMark("refreshed"); show(); wait.remove(); S.roomCards = {}; S.pops = {}; await loadRoomCards(); dbgMark("all done"); return true;
    } catch (e) { dropUndo(); wait.remove(); fail(e && e.code === "not_movable" && e.message ? e.message : "Could not move it. Try again.", e); refetch().then(() => S.edit && !G && draw()).catch(() => {}); if (ref && ref.xg) throw e; }
  }

  // ---------- resize by dragging the right edge (snaps to grid columns) ----------
  // Resizable: the room tiles of the Home screen (width in columns of 12, per room: rooms.<r>.tile_columns, steps of 3) and the cards of a Home pop-up
  // (1-12 columns: generated cards home.popups[hash].sizes[key], added cards their own grid_options). A room pop-up has handles only on its own cards (extra cards, incl. a camera card): their grid_options.
  function drawn12(t) {   // the share of its row a room pop-up card is drawn with, in columns of 12 (0: not measurable): the first box around it that is wider (the pop-up element itself can measure 0 px)
    const n0 = t.box || t.node, inner = n0.localName === "hui-card" && n0.firstElementChild ? n0.firstElementChild : n0;   // the card itself: a Bubble card gets its width inside the hui-card box
    const w = inner.getBoundingClientRect().width || n0.getBoundingClientRect().width; let root = 0; if (!w) return 0;
    for (let e = n0.parentElement || (n0.getRootNode() || {}).host; e && e !== document.body; e = e.parentElement || (e.getRootNode() || {}).host) { const ew = e.getBoundingClientRect().width; if (ew > w + 2) { root = ew; break; } }
    if (!root) { const pp = findPopup((location.hash || "").slice(1)); root = pp ? pp.getBoundingClientRect().width : 0; }
    return root > 0 ? Math.max(1, Math.min(12, Math.round(w / root * 12))) : 0;
  }
  function resizeInfo(t) {
    const room = openRoom(); const pop = !room && openPop();
    if (room && t.kind === "custom" && t.index !== undefined && !t.home) {   // an own card of a room pop-up (also a camera card): its grid_options in the room's extra cards
      const cf = (S.roomCards[room.area_id] || [])[t.index] || cfgOf(t.node) || {}; const g = cf.grid_options || {}; const st = roomStep(room);   // steps of one cell of the room's row (a phone: of its 2): the generator draws only whole cells (or the whole row)
      const fixed = /^(tile|button|heading|entity|custom:mushroom-(template|entity|chips|title)-card|custom:yadash-chips-card|custom:bubble-card|custom:yadash-entity)$/.test(cf.type || "") && !(cf.features && cf.features.length);   // an Entity card: its default card, one row
      const dn = drawn12(t);   // as drawn (the card list can be behind the page after an Undo), else as the generator draws it
      return { cur: dn ? Math.max(st, Math.min(12, Math.round(dn / st) * st)) : ownCols(room, cf), min: st, max: 12, step: st, rows: !fixed, curRows: typeof g.rows === "number" ? g.rows : null };
    }
    if (room && t.kind !== "custom") {   // a generated card of a room pop-up (entity), the carousel, a media player: width only, rooms.<r>.sizes[key] (columns of 12, steps of 4 = a third; the pop-up grid has 3 columns). On a phone the drawn share counts, not the stored one (the stored size is a wide-screen size: a stored 12 on a half-width tile made the drag to 12 look like no change and it snapped back)
      const k = sizeKey(t); if (!k) return null;
      const st = (room.sizes || {})[k]; let c = st && typeof st === "object" ? st.columns : st;
      { const d = drawn12(t); if (d) c = d; else if (!(c >= 1)) c = 12; }   // the drawn share counts, not the stored size: the stored list can be behind the page (a size reset or an Undo leaves it at the old value, and a drag to that value then looked like no change and snapped back)
      const pcol = parseInt(room.popup_columns, 10) || 0, gc = (pcol >= 2 && pcol <= 4 ? pcol : 0) || gridCols(t), st4 = phoneW() ? (pcol === 1 ? 12 : 6) : gc >= 2 && gc <= 4 ? 12 / gc : 4;   // a phone: halves (the generator draws at most 2 a row there)   // a card outside a grid (a lone lock tile): the room's own column count (Pop-up columns) gives the steps   // 12 / tracks of its grid (3 -> 4, 2 -> 6, 4 -> 3); a full-width card: thirds
      const hh = /^(picture-entity|picture-glance|custom:[a-z-]*camera[a-z-]*)$/.test((cfgOf(t.node) || {}).type || "");   // a card whose height can change: a camera card
      return { cur: Math.max(st4, Math.min(12, Math.round(c / st4) * st4)), min: st4, max: 12, step: st4, rows: hh, curRows: hh && st && typeof st === "object" && typeof st.rows === "number" ? st.rows : null };
    }
    if (room || foreignPop()) return null;
    const hu = !pop && homeUnit(t);
    if (hu && /^custom:(mushroom-chips-card|yadash-chips-card|tts-pill)$/.test((cfgOf(t.node) || {}).type || "")) return null;   // the assist button and the talk field: no resize handle (their width is not a setting)
    const cam = !pop && t.home && t.index !== undefined && /^custom:camera-snapshot-card$/.test((homeCards()[t.index] || {}).type || "");
    if (!pop && t.home && t.index !== undefined && homeCards()[t.index] && (cam || !hu) && (homeCards()[t.index] || {}).type !== "heading") {   // a camera card added to Home (width and height), or a card added in this edit session (no Home unit until Done): its own grid_options
      const g = (homeCards()[t.index] || {}).grid_options || {}, cw = homeGridW(t);
      const c = g.columns !== undefined && g.columns !== "full" ? parseInt(g.columns, 10) || 6 : cw > 0 ? Math.round((t.box || t.node).getBoundingClientRect().width / cw * 12) : 6;
      return { cur: Math.max(2, Math.min(12, c)), min: 2, max: 12, step: 1, rows: cam, curRows: cam && typeof g.rows === "number" ? g.rows : null };
    }
    if (hu && !String(hu.id).startsWith("group:") && !(hu.kind === "tiles" && ((S.info.home_units || {}).tiles || []).length >= 5)) {   // a Home top tile or unit: home.sizes[uid], columns of 12 (3-12)
      const cw = homeGridW(t); if (!(cw > 0)) return null;
      return { cur: Math.max(3, Math.min(12, Math.round((t.box || t.node).getBoundingClientRect().width / cw * 12))), min: 3, max: 12, step: 1, rows: false, curRows: null };
    }
    if (!pop && t.kind === "room") { const r = (S.info.rooms || {})[String(t.key).replace(/^#/, "")]; return r ? { cur: r.columns || 3, min: 3, max: 12, step: 3 } : null; }
    if (pop && (t.kind === "card" && t.pkey || t.kind === "custom")) {
      const cf = cfgOf(t.node) || {};
      const queued = dr().findLast(op => op.type === "yadash/edit/resize" && op.hash === pop && op.key === t.pkey);
      const own = t.kind === "custom" ? S.pops[pop]?.added?.[t.index]?.grid_options : null;
      const g = { ...(own || cf.grid_options || {}), ...(queued && { columns: queued.columns, ...("rows" in queued && { rows: queued.rows }) }) };
      const c = g.columns === undefined || g.columns === "full" ? 12 : parseInt(g.columns, 10) || 12;
      // a height only for cards whose height can change (features, media, stacks, text, graphs...); fixed one-line tiles and buttons have none
      const fixed = /^(tile|button|heading|entity|custom:mushroom-(template|entity|chips|title)-card|custom:yadash-chips-card|custom:bubble-card|custom:yadash-room-tile)$/.test(cf.type || "") && !(cf.features && cf.features.length);
      return { cur: Math.max(1, Math.min(12, c)), min: 1, max: 12, step: 1, rows: !fixed, curRows: typeof g.rows === "number" ? g.rows : null };
    }
    return null;
  }
  const roomW = (n) => `calc(${Math.round(n * 1e5 / 12) / 1e3}% + ${Math.round((n * 8 / 12 - 8) * 1e3) / 1e3}px)`;   // n columns of 12 as wide as n/12 of a grid with 8 px gaps (one cell of a 2-column grid: 50% - 4px), as engine/generator.py
  function roomCols(room) { const pc = parseInt(room && room.popup_columns, 10); return pc >= 1 && pc <= 4 ? pc : 3; }
  const phoneW = () => matchMedia("(max-width: 600px)").matches;   // a phone: the generator's phone_columns apply (at most 2 cells a row)
  const roomStep = (room) => 12 / (phoneW() ? Math.min(2, roomCols(room)) : roomCols(room));   // one cell of a room pop-up's row, in columns of 12   // the columns of a room pop-up's tile grids (rooms.<r>.popup_columns, else 3), as engine/generator.py
  function ownCols(room, cf) {   // the width (columns of 12) the generator draws a card of your own in a room pop-up with: no size = one cell of the tile grid, else whole cells (rounded down) or the whole row
    const st = roomStep(room), g = (cf && cf.grid_options) || {};
    if (g.columns === undefined) return cf && cf.type === "custom:camera-snapshot-card" || (phoneW() && !(parseInt(room && room.popup_columns, 10) >= 1)) ? 12 : st;   // a phone without Pop-up columns: one card a row (as the devices)
    const n = g.columns === "full" ? 12 : parseInt(g.columns, 10) || 12;
    if (typeof g.rows === "number" || cf.type === "custom:camera-snapshot-card") return Math.max(1, Math.min(12, n));   // with a height (or a camera card): the pop-up's own 12 columns, any share
    return n >= 12 ? 12 : Math.max(st, Math.floor(n / st) * st);
  }
  function homeGridW(t) {   // the width of the grid a Home card sits in (12 columns), 0 when none is found
    const n = t.box || t.node;
    for (let e = n.parentElement || (n.getRootNode() || {}).host, i = 0; e && e !== document.body && i < 10; e = e.parentElement || (e.getRootNode() || {}).host, i++) {
      const cs = getComputedStyle(e); if (cs.display === "grid" && cs.gridTemplateColumns && cs.gridTemplateColumns.split(" ").length >= 4) return e.getBoundingClientRect().width;
    }
    return 0;
  }
  function gridCols(t) {   // the tracks of the tile grid a pop-up card sits in (0: not in a grid): the width steps are one track, so what is dragged is what the generator draws
    const n = t.box || t.node;
    for (let e = n.parentElement || (n.getRootNode() || {}).host, i = 0; e && e !== document.body && i < 8; e = e.parentElement || (e.getRootNode() || {}).host, i++) {
      const cs = getComputedStyle(e); if (cs.display === "grid" && cs.gridTemplateColumns && cs.gridTemplateColumns !== "none") { const k = cs.gridTemplateColumns.split(" ").length; if (k > 1) return k; }
    }
    return 0;
  }
  const sizeKey = (t) => t.kind === "carousel" ? "carousel" : t.total ? "power_total" : (t.kind === "card" || t.kind === "player") && t.area && t.entity ? t.entity : null;   // as engine/generator.py _szkey
  function resizeBtn(t, mode = "w") {   // one grip in the bottom-right corner. mode: w = width only (left-right arrow), wh = width and height (diagonal double arrow); the arrows say what this object can do
    const k = KINDS[t.kind] || KINDS.home; const nm = nameOf(t);
    const what = mode === "w" ? "left / right: narrower / wider" : "left / right: width, up / down: height";
    const b = el("button", { type: "button", class: "hd-resz" + (mode === "wh" ? " c" : ""), style: `--k:${k[1]}`, title: "Drag to resize " + nm + " (arrow keys: " + what + "; press Delete to reset the size)", "aria-label": "Resize " + nm, draggable: "false" });
    b.innerHTML = mode === "wh" ? '<svg viewBox="0 0 16 16"><path d="M14 3L3 14M14 8L8 14M14 13L13 14"/></svg>' : '<svg viewBox="0 0 16 16"><path d="M14 3L3 14M14 8L8 14M14 13L13 14"/></svg>';
    b.addEventListener("dragstart", (e) => e.preventDefault());
    b.addEventListener("pointerdown", (ev) => { if (ev.button > 0) return; ev.preventDefault(); ev.stopPropagation(); startResize(t, b, ev, mode); });
    b.addEventListener("keydown", (ev) => {
      const ri = resizeInfo(t); if (!ri) return;
      if (ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); if (mode === "w") commitSize(t, null); else commitSize(t, null, null); return; }
      const dw = ev.key === "ArrowLeft" ? -1 : ev.key === "ArrowRight" ? 1 : 0, dh = mode === "wh" ? (ev.key === "ArrowDown" ? -1 : ev.key === "ArrowUp" ? 1 : 0) : 0; if (!dw && !dh) return;
      ev.preventDefault();
      if (dh) { const cur = ri.curRows || Math.max(1, Math.round(((t.box || t.node).getBoundingClientRect().height + ROW_GAP) / (ROW_PX + ROW_GAP))); const n = Math.max(1, Math.min(12, cur + dh)); if (n !== ri.curRows) commitSize(t, ri.cur, n); return; }
      const n = Math.max(ri.min, Math.min(ri.max, ri.cur + dw * ri.step)); if (n !== ri.cur) commitSize(t, n);
    });
    return b;
  }
  const ROW_PX = 56, ROW_GAP = 8;   // Home Assistant's sections grid: one row is 56 px, 8 px apart
  function startResize(t, h, ev, mode = "w") {
    const ri = resizeInfo(t); if (!ri) return;
    try { h.setPointerCapture(ev.pointerId); } catch (e) { /* optional */ }
    const r0 = (t.box || t.node).getBoundingClientRect(); let unit = r0.width / ri.cur;
    if (openRoom()) {   // a card of a room pop-up (generated or your own): one column = 1/12 of the container it sits in, measured once (the item's own width / its stored columns drifts: grid gaps, phone layout, a stored value the layout does not show)
      let cw = r0.width; for (let e = (t.box || t.node).parentElement || ((t.box || t.node).getRootNode() || {}).host; e && e !== document.body; e = e.parentElement || (e.getRootNode() || {}).host) { const w = e.getBoundingClientRect().width; if (w > r0.width + 2) { cw = w; break; } }
      unit = cw / 12;
    }
    if (!openPop() && !openRoom() && homeUnit(t)) { const cw = homeGridW(t); if (cw > 0) unit = cw / 12; }   // a Home card: one column = 1/12 of its grid
    const hint0 = hintNew(); let raf = 0, liveBack = null, liveCols = ri.cur; let cols = ri.cur, x = ev.clientX, y = ev.clientY;
    const rows0 = ri.curRows; let rows = rows0;
    const k = KINDS[t.kind] || KINDS.home;
    const box = el("div", { class: "hd-size", style: `left:${r0.left}px;top:${r0.top}px;width:${r0.width}px;height:${r0.height}px;border-color:${k[1]}` }); const lab = el("b", {}, "");
    box.append(lab); document.body.append(box); document.body.classList.add("hd-resizing"); S.dragging = true;
    const narrow = innerWidth < 600;
    const update = () => {
      if (mode !== "h") { const w = r0.width + (x - ev.clientX); cols = Math.max(ri.min, Math.min(ri.max, Math.round(w / unit / ri.step) * ri.step)); }
      if (mode !== "w") { const hh = r0.height + (y - ev.clientY); rows = Math.max(1, Math.min(12, Math.round((hh + ROW_GAP) / (ROW_PX + ROW_GAP)))); }
      const hpx = rows ? rows * ROW_PX + (rows - 1) * ROW_GAP : r0.height;
      box.style.width = cols * unit + "px"; box.style.height = hpx + "px";
      if (mode !== "h" && cols !== liveCols) { liveCols = cols; if (liveBack) liveBack(); liveBack = optimisticSize(t, cols); }   // the card itself follows the snapped width while dragging (room pop-up cards)
      lab.textContent = (hint0 ? "Drag to resize · " : "") + cols + " of 12 columns" + (ri.rows ? " · " + (rows ? rows + (rows === 1 ? " row" : " rows") + " (" + Math.round(hpx) + " px)" : "auto height (" + Math.round(r0.height) + " px)") : "") + (narrow ? " (size on wide screens)" : "");
    };
    update();
    const end = (commit) => {
      cancelAnimationFrame(raf); h.removeEventListener("pointermove", move); h.removeEventListener("pointerup", up); h.removeEventListener("pointercancel", cancel); removeEventListener("keydown", key, true);
      if (liveBack) { liveBack(); liveBack = null; }   // the save applies the size again (commitSize)
      if (commit) dbgMark("pointerup");
      box.remove(); document.body.classList.remove("hd-resizing"); S.dragging = false; draw();
      bumpHints();
      if (commit && mode === "w" && cols !== ri.cur) commitSize(t, cols);
      else if (commit && mode !== "w" && (cols !== ri.cur || rows !== rows0)) commitSize(t, cols, rows);
    };
    const move = (e) => { x = e.clientX; y = e.clientY; if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); };   // one cheap preview per frame
    const up = (e) => { x = e.clientX; y = e.clientY; cancelAnimationFrame(raf); raf = 0; update(); end(true); }; const cancel = () => end(false);
    const key = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end(false); } };
    h.addEventListener("pointermove", move); h.addEventListener("pointerup", up); h.addEventListener("pointercancel", cancel); addEventListener("keydown", key, true);
  }
  async function commitSize(t, cols, rows) {   // one save at the release, with Undo; the dashboard regenerates. rows: undefined = width only, null = auto height
    const pop = openPop(); let call = null; const rm = openRoom();
    if (rm && t.kind === "custom") {
      const l = (S.roomCards[rm.area_id] || []).slice(); if (!l[t.index]) return; const c = { ...l[t.index] };
      const g = { ...(c.grid_options || {}) };
      if (cols === null) delete g.columns; else g.columns = cols;
      if (rows === null) delete g.rows; else if (rows !== undefined) g.rows = rows;
      if (Object.keys(g).length) c.grid_options = g; else delete c.grid_options;
      l[t.index] = c; call = { type: "yadash/edit/room_cards/set", area_id: rm.area_id, cards: l, undo: true };
    }
    else if (rm && sizeKey(t)) call = { type: "yadash/edit/resize", area_id: rm.area_id, key: sizeKey(t), columns: cols, ...(rows !== undefined ? { rows } : {}) };
    else if (!pop && !rm && t.home && t.index !== undefined && (rows !== undefined || !homeUnit(t)) && homeCards()[t.index]) {   // a camera card added to Home, or a card added in this edit session (no Home unit yet): its size in its own grid_options
      const l = homeCards().slice(), c = { ...l[t.index] }, g = { ...(c.grid_options || {}) };
      if (cols === null) delete g.columns; else g.columns = cols;
      if (rows === null) delete g.rows; else if (rows !== undefined) g.rows = rows;
      if (Object.keys(g).length) c.grid_options = g; else delete c.grid_options;
      l[t.index] = c; call = { type: "yadash/edit/home_cards/set", cards: l, undo: true };
    }
    else if (!pop && !rm && homeUnit(t)) call = { type: "yadash/edit/resize", home_uid: homeUnit(t).id, columns: cols };
    else if (!pop && t.kind === "room") call = { type: "yadash/edit/resize", area_id: ((S.info.rooms || {})[String(t.key).replace(/^#/, "")] || {}).area_id, columns: cols };
    else if (pop && t.kind === "card") call = { type: "yadash/edit/resize", hash: pop, key: t.pkey, columns: cols, ...(rows !== undefined ? { rows } : {}) };
    else if (pop && t.kind === "custom") {
      const l = ((S.pops[pop] || {}).added || []).slice(); const c = { ...l[t.index] }; if (!l[t.index]) return;
      const g = { ...(c.grid_options || {}) };
      if (cols === null) delete g.columns; else g.columns = cols;
      if (rows === null) delete g.rows; else if (rows !== undefined) g.rows = rows;
      if (Object.keys(g).length) c.grid_options = g; else delete c.grid_options;
      l[t.index] = c; call = { type: "yadash/edit/popup/set", hash: pop, added: l, undo: true };
    }
    if (!call) return;
    const back = optimisticSize(t, cols, rows); dbgMark("optimistic applied"); requestAnimationFrame(() => { try { draw(); } catch (e) { /* optional */ } });   // the new size is on screen at once; the save and the regenerated page follow in the background
    const wait = el("div", { class: "hd-toast" }, "Saved, updating…"); document.body.append(wait);
    // asDraft: a size of an item in a pop-up is a draft change too (Cancel / Undo undo it), even when no preview could be drawn: the page shows it after Done
    try { await watchUpdates(); const upd = nextUpdate(); dbgMark("ws send"); const asDraft = cols !== null && (rows === undefined || typeof rows === "number" || !!back.applied) && (!!back.applied || !!(rm || pop)); const res = await hass().callWS(asDraft ? { ...call, __draft: true } : call); dbgMark("ws reply"); if (!asDraft && rm && call.type === "yadash/edit/resize" && call.key) { const sz = { ...(rm.sizes || {}) }; if (cols === null) delete sz[call.key]; else sz[call.key] = rows !== undefined && rows !== null ? { columns: cols, rows } : cols; rm.sizes = sz; }   /* a size saved at once (a reset): the editor's list follows */ wait.remove(); if (res && res.undo) undoToast(res.undo, cols === null ? "Size reset." : "Resized."); Promise.resolve(refreshSoon(upd)).then(() => dbgMark("lovelace_updated"), () => {}); if (!(res && res.draft)) { S.roomCards = {}; S.pops = {}; S.infoAt = 0; loadRoomCards().catch(() => {}); } }   // a drafted size: the lists the editor reads already hold it
    catch (e) { back(); wait.remove(); fail("Could not resize it. Try again.", e); S.roomCards = {}; S.pops = {}; S.infoAt = 0; loadRoomCards().catch(() => {}); }
  }
  function optimisticSize(t, cols, rows) {   // the grid item spans the new share at once (the neighbours reflow as the browser does); kept through the refresh, the regenerated page replaces it. Returns the undo of that.
    const none = () => {};
    try {
      if (cols === null || cols === undefined) return none;
      if (t.box && t.box.localName === "yadash-placeholder" && /%$/.test(t.box.style.width)) {   // a stand-in with a stored width (a full-row room card): it follows the new share of its row
        const ph = t.box, ow = ph.style.width; ph.style.width = Math.round(cols * 1000 / 12) / 10 + "%";
        const undo = () => { ph.style.width = ow; }; undo.applied = true; return undo;
      }
      const n = t.box || t.node; let c = gridCell(n), gc = 0;
      for (let i = 0; c && i < 6; i++) { const cs = getComputedStyle(c.parentElement || c); gc = cs.display === "grid" ? (cs.gridTemplateColumns || "").split(" ").length : 0; if (gc > 1) break; c = c.parentElement ? gridCell(c.parentElement) : null; }
      if (c && gc > 1) {
        const oc = c.style.gridColumn, orow = c.style.gridRow, omh = c.style.minHeight, par = c.parentElement, ogt = par.style.gridTemplateRows; c.style.gridColumn = "span " + Math.max(1, Math.min(gc, Math.round(cols * gc / 12)));
        let fixedRow = false;
        if (typeof rows === "number") {   // a grid with fixed row heights (a room pop-up: "120px 120px 32px ..."): the tracks come from the page itself, a preview would overlap the rows below; the height waits for the refreshed page
          const tr = (getComputedStyle(par).gridTemplateRows || "").split(" "); fixedRow = tr.length > 1 && tr.every((v) => /px$/.test(v));
        }
        let phEl = null, phH = "";
        if (typeof rows === "number" && !fixedRow) { c.style.gridRow = "span " + rows; c.style.minHeight = rows * ROW_PX + (rows - 1) * ROW_GAP + "px";
          walk(c, (x) => { if (phEl) return false; if (x.localName === "yadash-placeholder") { phEl = x; return false; } }); if (phEl) { phH = phEl.style.height; phEl.style.height = c.style.minHeight; } }   // the placeholder fills the grown cell (it kept its own inline height); the spanned rows grow to the new height, so the items below are pushed down and not overlapped
        const undo = () => { c.style.gridColumn = oc; c.style.gridRow = orow; c.style.minHeight = omh; par.style.gridTemplateRows = ogt; if (phEl) phEl.style.height = phH; }; undo.applied = true; return undo;
      }
      if (!openRoom() || t.kind === "custom") return none;
      const old = n.style.width; n.style.width = cols >= 12 ? "" : roomW(cols); const undo = () => { n.style.width = old; }; undo.applied = true; return undo;
    } catch (e) { return none; }
  }
  // In edit mode a button shows only its icon and name: the badges, sensor values and state texts inside it are covered (nothing in the config changes).
  const chipItems = (c) => (Array.isArray(c.chips) ? c.chips : []).map((x) => { if (!x) return null; const lb = phLit(x.content) || phLit(x.name) || (typeof x.entity === "string" && hass() && hass().states[x.entity] ? hass().states[x.entity].attributes.friendly_name : "") || ""; return lb ? { x, label: lb } : null; }).filter(Boolean);
  const maskLabel = (t) => {   // a real name, or null (nothing sensible to show: no cover)
    if (t.kind === "room") return nameOf(t);
    if (t.whole) return t.label;   // the doors pop-up as one card: its name
    if (t.kind === "carousel") return "Media players";   // the media carousel: one stand-in, whatever player it shows
    const c = cfgOf(t.node) || {}; const n = c.name || c.primary || c.title;
    if (typeof n === "string" && n && !n.includes("{{")) return n;
    if (chipItems(c).length > 1) return chipItems(c).map((x) => x.label).join(" · ");   // a chips row (scenes, groups): every chip, whatever the first one is
    const st = (t.kind === "card" ? t.entity : typeof c.entity === "string" ? c.entity : null); const o = st && hass() && hass().states[st];
    if (o && o.attributes && o.attributes.friendly_name) return o.attributes.friendly_name;
    const ch = Array.isArray(c.chips) ? c.chips.map((x) => x && (phLit(x.content) || phLit(x.name) || (hass().states[x.entity] || { attributes: {} }).attributes.friendly_name)).filter(Boolean) : [];
    if (ch.length > 1) return ch.slice(0, 3).join(" · ") + (ch.length > 3 ? " …" : "");   // a chips row (scenes): its chips, as text
    return t.kind === "room" ? null : phName(c, hass()) || nameOf(t) || null;   // any other outlined element: a generic label (its own name, entity, icon or kind), never nothing
  };
  const hasPh = (n) => { let f = false; if (n) walk(n, (x) => { if (x.localName === "yadash-placeholder") { f = true; return false; } }, 400); return f; };   // is this card already a placeholder (the pop-ups' cards are not swapped)
  const maskable = (t) => (!S.ph || !hasPh(t.node)) && !["part", "floors", "talk"].includes(t.kind) && !!maskLabel(t);   // every outlined element hides its real content behind an opaque stand-in (group headings and the talk field are text only)   // placeholders already show only icon + name
  function maskEl(t) {
    const c = cfgOf(t.node) || {}; const ch0 = chipsOf(c).find((x) => x && (phIcon(x) || typeof x.entity === "string")) || {};
    const ent = t.kind === "card" ? t.entity : typeof c.entity === "string" ? c.entity : typeof ch0.entity === "string" ? ch0.entity : firstEntity(c) || null;   // the card's entity, else its first chip's
    const st = ent && hass() && hass().states[ent]; let icon;
    if (t.kind === "room") icon = el("ha-icon", { icon: "mdi:door" });
    else if (t.kind === "carousel") icon = el("ha-icon", { icon: "mdi:speaker-multiple" });
    else if (t.whole) icon = el("ha-icon", { icon: "mdi:door-open" });
    else if (t.kind === "player") icon = el("ha-icon", { icon: "mdi:speaker" });
    else if (c.type === "custom:tts-pill") icon = null;   // the talk field: its stand-in shows no empty ring (the generic fallback icon), the text only
    else if (st && !phIcon(c) && !phIcon(ch0)) { icon = document.createElement("ha-state-icon"); icon.hass = hass(); icon.stateObj = st; }
    else icon = el("ha-icon", { icon: phIcon(c) || phIcon(ch0) || "mdi:checkbox-blank-circle-outline" });
    const cl = t.kind === "card" || t.kind === "custom" ? chipItems(c) : [];
    if (cl.length > 1) {   // a chips row: one icon + name per chip, all of them listed
      const chip = ({ x, label }) => { const o = typeof x.entity === "string" && hass() && hass().states[x.entity]; let ic;
        if (o && !phIcon(x)) { ic = document.createElement("ha-state-icon"); ic.hass = hass(); ic.stateObj = o; } else ic = el("ha-icon", { icon: phIcon(x) || "mdi:checkbox-blank-circle-outline" });
        return el("div", { class: "hd-mchip", title: label }, [ic, el("span", {}, label)]); };
      return el("div", { class: "hd-mask hd-mchips", style: "display:none" }, cl.map(chip));
    }
    return el("div", { class: "hd-mask", style: "display:none" }, [icon, el("span", { title: maskLabel(t) }, maskLabel(t))].filter(Boolean));
  }
  function fitBar(bar) {   // the bar never runs off the screen: labels go first (icons stay, with a tooltip), then it wraps; Done stays whole
    for (const b of bar.querySelectorAll(".hd-btn")) {
      for (const n of [...b.childNodes]) if (n.nodeType === 3 && n.textContent.trim()) { const lbl = n.textContent.trim(); b.replaceChild(el("span", { class: "hd-lbl" }, lbl), n); b.title = lbl; b.setAttribute("aria-label", lbl); }
    }
    bar.classList.remove("compact", "wrap", "nover");
    if (bar.scrollWidth > bar.clientWidth + 1) bar.classList.add("compact");   // labels go first, then the build number, then the bar wraps
    if (bar.scrollWidth > bar.clientWidth + 1) bar.classList.add("nover");
    if (bar.scrollWidth > bar.clientWidth + 1) bar.classList.add("wrap");
  }
  function hookScrollers(list) {   // a scroll does not cross a shadow root to the window listener: every scrolling box of the open pop-up wakes the outline loop itself (re-checked at a touch / wheel: a pop-up that was rebuilt has new boxes)
    if (!list) { const h = (location.hash || "").slice(1), root = h && findPopup(h); if (!root) return; list = []; walk(root, (n) => { if (n.nodeType === 1 && n.scrollHeight > n.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(n).overflowY)) list.push(n); }); }
    for (const n of list) if (!n.__hdScr) { n.__hdScr = 1; n.addEventListener("scroll", () => { if (S.edit) wake(400); }, { passive: true }); }
  }
  // The floating cog never covers content: in an open pop-up (normal view) its scroll area gets room under the last tile, so the tile scrolls up clear of the cog.
  // Edit mode has its own room for the bar (reserveBar); the cog is hidden then.
  const IS_PHONE = () => matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) <= 500;   // a phone (the cog is always in the same corner)
  function reserveCog() {
    S.cogPad = S.cogPad || new Map();
    const release = () => { for (const [n, v] of S.cogPad) { if (v[0]) n.style.setProperty("padding-bottom", v[0], v[1]); else n.style.removeProperty("padding-bottom"); } S.cogPad.clear(); };
    const cog = document.querySelector(".hd-cog"), h = (location.hash || "").slice(1);
    const sp = document.querySelector(".hd-cogspace");
    if (!h && !S.edit && cog && cog.style.display !== "none") {   // the page itself: room under its end, so the last section scrolls up clear of the cog (a box that widens the scrollable area, like the bar's in edit mode; it must be painted a little: Safari ignores a hidden or fully transparent one)
      let box = sp; if (!box) { box = el("div", { class: "hd-cogspace", style: "position:relative;top:0;width:2px;pointer-events:none;background:rgba(127,127,127,.01);height:76px;padding-bottom:env(safe-area-inset-bottom,0px)" }); document.body.append(box); }
      if (document.documentElement.scrollHeight !== S.cogTotal || !box.style.top) {   // only when the page changed height: measuring hides the box, and a shorter page would pull the scroll position up
        const y0 = scrollY; box.style.display = "none"; const H = document.documentElement.scrollHeight;   // the page's own height, measured without the box
        let low = 0; if (H <= innerHeight + 1) walk(document.body, (n) => { if (n.nodeType === 1 && n.localName === "hui-card") { const r = n.getBoundingClientRect(); if (r.height) low = Math.max(low, r.bottom); } });
        if (H <= innerHeight + 1 && low < innerHeight - 76) { box.style.top = "0px"; S.cogTotal = document.documentElement.scrollHeight; return release(); }   // the page does not scroll and its last card ends above the cog: no room needed (else a scrollbar for nothing, 2026-12-10)
        box.style.display = ""; box.style.top = "0px";
        const F = box.getBoundingClientRect().top + y0, top = Math.round(H - F) + "px"; box.style.top = top;   // in the flow of the body (Safari does not count an absolute box), moved down to the end of the page
        if (Math.abs(scrollY - y0) > 1) scrollTo(scrollX, y0);
        S.cogTotal = document.documentElement.scrollHeight;
      }
      return release();
    }
    if (sp) sp.remove();
    if (S.edit || !cog || cog.style.display === "none" || !h || document.body.classList.contains("hd-remote")) return release();   // a remote on screen hides the gear: no room under it
    let best = S.cogBest;
    if (!best || !best.isConnected || S.cogHash !== h) {   // the pop-up's scroll area, found once per pop-up (a whole-document walk): again only after a hash change or a rebuild
      S.cogBest = null; const root = findPopup(h); if (!root) return release();
      let bh = 0; best = null; walk(root, (n) => { if (n.nodeType === 1 && /auto|scroll/.test(getComputedStyle(n).overflowY) && n.clientHeight > bh) { bh = n.clientHeight; best = n; } });
      if (!best) return release();
      S.cogBest = best; S.cogHash = h;
      if (window.ResizeObserver) { S.cogRO = S.cogRO || new ResizeObserver(() => { try { reserveCog(); } catch (e) { /* the page is in between */ } }); S.cogRO.disconnect(); S.cogRO.observe(best); }   // its size changes: placed again at once
    }
    for (const [n, v] of [...S.cogPad]) if (n !== best || !n.isConnected) { if (v[0]) n.style.setProperty("padding-bottom", v[0], v[1]); else n.style.removeProperty("padding-bottom"); S.cogPad.delete(n); }
    const r = best.getBoundingClientRect(), c = cog.getBoundingClientRect();
    const hit = r.bottom > c.top - 4 && r.right > c.left - 4 && r.left < c.right + 4;   // the scroll area reaches the cog's corner
    if (!hit) return release();
    const want = "calc(env(safe-area-inset-bottom,0px) + 48px)";   // owner 2026-12-09: 48 px (was 76, then 60)
    if (!S.cogPad.has(best)) S.cogPad.set(best, [best.style.getPropertyValue("padding-bottom"), best.style.getPropertyPriority("padding-bottom")]);
    if (best.style.getPropertyValue("padding-bottom") !== want) best.style.setProperty("padding-bottom", want, "important");
  }
  setInterval(() => { if (!document.hidden) try { reserveCog(); } catch (e) { /* the page is in between */ } }, 1200);
  { let rem = false; new MutationObserver(() => { const r = document.body.classList.contains("hd-remote"); if (r !== rem) { rem = r; try { reserveCog(); } catch (e) { /* the page is in between */ } } }).observe(document.body, { attributes: true, attributeFilter: ["class"] }); }   // a remote appears or goes: its room under the gear at once, not at the next tick
  for (const t of ["hashchange", "popstate", "location-changed"]) window.addEventListener(t, () => { if (IS_PHONE()) for (let d = 0; d <= 340; d += 30) setTimeout(() => { try { reserveCog(); } catch (e) { /* not there yet */ } }, d); setTimeout(reserveCog, 350); setTimeout(reserveCog, 1000); });   // phone: the room is there before the pop-up slides in, so it opens at its final height
  function reserveBar() {   // the bar never covers content: room is kept for it at the end of the page / pop-up, or at the top of a bottom sheet (the bar moves there)
    const bar = document.querySelector(".hd-bar"); if (!bar) return;
    const room = openRoom(); const pop = !room && openPop();
    const root = (room || pop) && findPopup((location.hash || "").slice(1));
    const scrollers = []; if (root) walk(root, (n) => { if (n.nodeType === 1 && /auto|scroll/.test(getComputedStyle(n).overflowY) && n.clientHeight > 0) scrollers.push(n); });
    let sheet = null; for (const n of scrollers) { const r = n.getBoundingClientRect(); if (!sheet || r.height > sheet.height) sheet = r; }
    const top = !!sheet && sheet.bottom >= innerHeight - 2 && sheet.width >= innerWidth * 0.9;   // a bottom sheet (pop-up docked to the bottom edge, full width): the bar sits at its top
    bar.classList.toggle("top", top);
    let below = sheet ? sheet.top + 12 : 8;   // below the sheet's drag handle (the pill that closes it by a swipe down): never on top of it
    if (top) walk(root, (n) => { if (n.nodeType === 1 && /(^|\s|-)(grip|handle)(\s|-|$)/.test(typeof n.className === "string" ? n.className : "")) { const r = n.getBoundingClientRect(); if (r.height > 0 && r.top < sheet.top + 80) below = Math.max(below, r.bottom + 10); } });
    if (top) bar.style.top = Math.max(below, 8) + "px"; else bar.style.removeProperty("top");
    const bh = Math.ceil(bar.getBoundingClientRect().height);
    const pad = top ? Math.max(bh + 20, Math.ceil(bar.getBoundingClientRect().bottom - sheet.top + 8)) : Math.ceil(innerHeight - bar.getBoundingClientRect().top + 8);
    document.querySelector(".hd-spacer")?.remove();
    if (!root && !foreignPop()) {   // the page: an absolute box widens the scrollable area (not while a pop-up is open: the page behind it must stay put)
      const H = document.documentElement.scrollHeight;
      document.body.append(el("div", { class: "hd-spacer", style: `position:absolute;left:0;top:${H}px;width:1px;height:${pad}px;pointer-events:none` }));
    }
    S.padded = S.padded || new Map();
    const prop = top ? "padding-top" : "padding-bottom";
    for (const [n, v] of [...S.padded]) if (v[3] !== prop) { for (const [k, o, pr] of [["padding-top", v[0], v[1]], ["padding-bottom", v[0], v[1]]]) if (k === v[3]) { if (o) n.style.setProperty(k, o, pr); else n.style.removeProperty(k); } S.padded.delete(n); }
    lockPage(!!root);
    hookScrollers(scrollers);
    for (const n of scrollers) { if (!S.padded.has(n)) S.padded.set(n, [n.style.getPropertyValue(prop), n.style.getPropertyPriority(prop), 0, prop]); n.style.setProperty(prop, pad + "px", "important"); n.style.setProperty("overscroll-behavior", "contain"); n.style.setProperty("touch-action", "pan-y"); }
  }
  function lockPage(on) {   // while a pop-up is open the page behind it cannot scroll or be dragged along
    // Only what we set is undone: the pop-up may lock the page itself (overflow hidden) and unlock it on close; restoring an old "hidden" would freeze the page.
    const els = [document.documentElement, document.body];
    if (on && !S.locked) {
      S.locked = [];
      for (const e of els) for (const [k, v] of [["overflow", "hidden"], ["overscroll-behavior", "none"]]) if (e.style.getPropertyValue(k) !== v) { e.style.setProperty(k, v); S.locked.push([e, k, v]); }
    } else if (!on && S.locked) { for (const [e, k, v] of S.locked) if (e.style.getPropertyValue(k) === v) e.style.removeProperty(k); S.locked = null; }
  }
  function releaseBar() {
    document.querySelector(".hd-spacer")?.remove(); lockPage(false);
    for (const [n, v] of S.padded || []) { if (v[0]) n.style.setProperty(v[3], v[0], v[1]); else n.style.removeProperty(v[3]); n.style.removeProperty("overscroll-behavior"); n.style.removeProperty("touch-action"); } S.padded = null;
  }
  const DRAW_SAFETY_MS = 5000;
  const drawStale = () => !S.items || !S.items.length || location.hash !== S.drawnHash || Date.now() - (S.drawnAt || 0) > DRAW_SAFETY_MS || S.items.some((x) => !x.t.node.isConnected);   // no items yet, another pop-up, a rebuilt view
  function layerHost() {   // where the overlay lives: the open pop-up's own scroller, else the page (both scroll it natively)
    const h = (location.hash || "").slice(1);
    if (h && (openRoom() || openPop())) { const sc = popScroller(findPopup(h)); if (sc) return sc; }
    return document.body;
  }
  function ensureLayer() {
    const host = layerHost(); let l = S.layer;
    if (l && l.isConnected && l.parentNode === host) return l;
    dropLayer();
    l = S.layer = el("div", { class: "hd-layer" });
    if (host !== document.body) {
      const rt = host.getRootNode();
      if (rt && rt.host && !rt.querySelector("style[data-hd]")) rt.prepend(el("style", { "data-hd": "1" }, css));   // the overlay's CSS inside the pop-up's shadow root
      if (getComputedStyle(host).position === "static") { S.hostPos = [host, host.style.getPropertyValue("position")]; host.style.setProperty("position", "relative"); }   // the layer's containing block
    }
    host.append(l); S.sig = ""; return l;
  }
  function dropLayer() {
    if (S.layer) S.layer.remove(); S.layer = null;
    if (S.hostPos) { const [h, v] = S.hostPos; if (v) h.style.setProperty("position", v); else h.style.removeProperty("position"); S.hostPos = null; }
  }
  function draw() { try { drawInner(); } finally { barGuard(); } }   // however the draw ends (an error in the middle too), Done is there
  // Done must ALWAYS be there and tappable in edit mode. The bar is only built at the end of drawInner(), so an error before it, a gesture that never ended
  // (the page stays frozen, the bar stays faded out) or a bar left hidden would leave neither Cancel nor Done. This runs after every draw and every tick.
  function barGuard() {
    if (!S.edit) return;
    try {
      if (G && G.state !== "drag" && Date.now() - (S.ptrAt || Date.now()) > 6000) { console.warn("YADASH edit: a gesture that never ended was dropped"); endGesture(); }   // no pointer event for 6 s: the lift is stuck
      let bar = document.querySelector(".hd-bar"), fresh = false;
      if (!bar || !bar.querySelector(".hd-done")) {
        if (bar) console.warn("YADASH edit: the bar had no Done, rebuilt"); else console.debug("YADASH edit: the bar is built by the guard (first draw ended early)");   // no bar at all = the first draw of edit mode ended before building it: normal, not a warning
        if (!bar) bar = el("div", { class: "hd-bar" });
        bar.replaceChildren(...[dr().length || S.dirty ? cancelBtn() : null, el("button", { class: "hd-btn primary hd-done", onclick: () => doneEdit() }, dr().length ? "Done (" + draftCount() + ")" : "Done")].filter(Boolean)); fresh = true;
      }
      if (bar.parentNode !== document.body) document.body.append(bar);
      if (bar.style.display === "none") bar.style.display = "";
      { const vv = window.visualViewport, wide = !!vv && innerWidth - vv.width > 1;   // the page is wider than the screen (the layout viewport is wider than what shows): the bar is kept inside what shows, not inside the wider page
        const was = bar.dataset.vv || "";
        if (wide) { const k = Math.round(vv.offsetLeft) + "," + Math.round(vv.width); if (k !== was) { bar.dataset.vv = k; bar.style.setProperty("left", (vv.offsetLeft + 8) + "px"); bar.style.setProperty("right", Math.max(0, Math.round(innerWidth - vv.offsetLeft - vv.width) + 8) + "px"); bar.style.setProperty("margin", "0 auto");   /* centred in what shows */ bar.style.setProperty("max-width", (vv.width - 16) + "px"); fitBar(bar); } }
        else if (was) { delete bar.dataset.vv; for (const q of ["left", "right", "margin", "max-width"]) bar.style.removeProperty(q); fitBar(bar); } }
      { const r = bar.getBoundingClientRect(); if (bar.scrollWidth > bar.clientWidth + 1 || r.right > innerWidth + 1 || r.left < -1) fitBar(bar); }   // wider than the screen (a longer label, a rotation, a resize): fit it again
      if (!(S.dialog && S.dialog.isConnected) && bar.style.visibility === "hidden") { if (under) setUnder(false); bar.style.removeProperty("visibility"); }
      if (bar.classList.contains("busy")) { bar._busyAt = bar._busyAt || Date.now(); if (Date.now() - bar._busyAt > 3000) { bar.classList.remove("busy"); bar._busyAt = 0; } } else bar._busyAt = 0;   // faded out for good: no
      if (fresh) { fitBar(bar); reserveBar(); setTimeout(() => { if (S.edit && !G) draw(); }, 0); }   // the full bar comes with the next draw
    } catch (e) { console.warn("YADASH edit: bar guard", e); }
  }
  window.addEventListener("resize", () => { if (S.edit) barGuard(); });
  if (window.visualViewport) for (const t of ["resize", "scroll"]) window.visualViewport.addEventListener(t, () => { if (S.edit) barGuard(); });
  for (const t of ["pointerdown", "pointermove", "pointerup", "pointercancel", "touchstart", "touchmove", "touchend", "touchcancel", "mousemove"]) window.addEventListener(t, () => { S.ptrAt = Date.now(); }, { capture: true, passive: true });
  for (const t of ["pointermove", "pointerup"]) window.addEventListener(t, (e) => { S.ptrXY = [e.clientX, e.clientY]; }, { capture: true, passive: true });   // where the pointer was last (a drop between your cards and the room's cards: the card under it)
  const RO_SZ = new WeakMap();   // the size of each outlined card at the last look
  function itemWatch() {   // a card that changes size after it was outlined (a calendar that loads its events, an image): the outlines and group frames are drawn again
    if (!window.ResizeObserver || !S.edit) return;
    S.itemRO = S.itemRO || new ResizeObserver((es) => {
      let ch = false; for (const e of es) { const r = e.target.getBoundingClientRect(), o = RO_SZ.get(e.target); RO_SZ.set(e.target, [r.width, r.height]); if (o && (Math.abs(o[0] - r.width) > 1 || Math.abs(o[1] - r.height) > 1)) ch = true; }
      if (ch && S.edit) { clearTimeout(S.roT); S.roT = setTimeout(() => { if (S.edit && !S.dragging && !G) draw(); }, 150); }
    }); S.roSeen = S.roSeen || new WeakSet();
    for (const x of S.items || []) { const n = x.t && (x.t.box || x.t.node); if (n && n.isConnected && !S.roSeen.has(n)) { const r = n.getBoundingClientRect(); RO_SZ.set(n, [r.width, r.height]); S.roSeen.add(n); S.itemRO.observe(n); } }
  }
  function drawInner() {
    if (!S.edit || S.dragging || G) return;
    setTimeout(itemWatch, 0);
    S.drawnAt = Date.now(); S.drawnHash = location.hash;   // not while a gesture or a drag runs: the item being held must stay in the page
    if ((S.addedPh || []).length) S.addedPh = S.addedPh.filter((a) => { if (phReal(a.cfg) <= (PH_BASE.get(a.cfg) || 0)) return true; a.wrap.remove(); return false; });   // the page shows the card itself now (a refresh drew the draft): its stand-in goes, no copy beside it
    const lost = (S.addedPh || []).filter((a) => !a.wrap.isConnected);   // a drafted card's stand-in the page dropped (a refresh rebuilt the grid): put it back
    if (lost.length) { S.addedPh = S.addedPh.filter((a) => a.wrap.isConnected); for (const a of lost) { let ok = null; try { ok = phAdded(a.area, a.cfg, true); } catch (e) { /* no grid yet */ } if (!ok) { a.tries = (a.tries || 0) + 1; S.addedPh.push(a); if (a.tries < 40) setTimeout(() => { if (S.edit) draw(); }, 300); } } }   // no grid yet: kept, the next draw tries again
    const layer = ensureLayer();
    const { list, room } = targets();
    S.foreign = !list.length && foreignPop();
    S.count = list.length;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "hd-dim"); svg.innerHTML = '<path fill-rule="evenodd"/>';   // dims what is not editable
    S.items = list.map((t) => { try {
      const k = KINDS[t.kind] || KINDS.home;
      const strip = t.kind === "part" && t.strip;
      const grouped = t.kind === "part" || (t.kind === "floors" && ((S.info && S.info.groups) || []).includes(t.floor)) || hgHead(t);   // also a group you made: one frame around its heading and cards
      const groupEl = grouped ? el("div", { class: "hd-group", style: `--k:${k[1]};display:none` }) : null;
      const outline = el("div", { class: strip ? "hd-strip" : "hd-outline" + (t.key === S.hover ? " hover" : "") + ((t.kind === "floors" || t.kind === "part") && grouped ? " hd-hdr" : ""), "data-kind": t.kind, ...(navOf(t) ? { "data-nav": "1" } : {}), style: `--k:${k[1]}`, tabindex: "0", role: "button", "aria-label": nameOf(t) + ": Enter opens the settings" + (dragInfo(t) ? ", arrow keys move it" : "") });
      if (strip) { outline.append(el("ha-icon", { icon: "mdi:drag" }), t.label); outline.__t = t; }
      if (hideable(t)) ((t.kind === "floors" || t.kind === "part") && groupEl ? groupEl : outline).append(el("button", { type: "button", class: "hd-x", title: "Hide " + nameOf(t), "aria-label": "Hide " + nameOf(t), onclick: (ev) => { ev.stopPropagation(); hideCard(t); } }, "×"));   // a group's chip sits on its frame's top right corner   // quick hide of a generated card (custom cards keep their own remove)
      outline.addEventListener("keydown", (ev) => {   // keyboard: Enter = settings, arrows = move one place inside the group
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openAt(t, 0, 0); return; }
        const d = ev.key === "ArrowUp" || ev.key === "ArrowLeft" ? -1 : ev.key === "ArrowDown" || ev.key === "ArrowRight" ? 1 : 0; if (!d) return;
        const g = groupOf(t); if (!g) return; const j = g.index + d; if (j < 0 || j >= g.list.length) return;
        ev.preventDefault();
        if (S.keyMove) return;
        S.keyMove = true;
        commitMove(t, g.list[j], d > 0, false, undefined, false, true).finally(() => {
          S.keyMove = false;
          if (!S.edit) return;
          draw();
          (S.items || []).find(item => item.t.key === t.key)?.outline.focus();
        });
      });
      return { t, outline, group: groupEl,
        mask: maskable(t) ? maskEl(t) : null, ...(() => { const ri = resizeInfo(t); return ri ? { resz: resizeBtn(t, ri.rows ? "wh" : "w") } : {}; })() };
    } catch (e) { console.warn("YADASH edit: item skipped", t.kind, e); return null; } }).filter(Boolean);   // one odd card never blanks the others
    for (const x of S.items) {   // a part that is only the media carousel / a player (the "Media player" section): its frame would sit around the card's own outline = two borders. One unit: the card's outline stays, the part's frame is not drawn; the strip stays as its label / drag handle, and the card's outline, stand-in and grip are hidden while the part is dragged (the ghost is the one thing that moves)
      if (x.t.kind !== "part" || !x.group) continue; const ms = x.t.members || []; if (ms.length !== 1) continue;
      const m = S.items.find((i) => i !== x && (i.t.kind === "carousel" || i.t.kind === "player") && (ms[0] === i.t.node || (ms[0].contains && ms[0].contains(i.t.node)) || (i.t.node.contains && i.t.node.contains(ms[0]))));
      if (m) x.solo = m;
    }
    S.svg = S.foreign ? null : svg; S.sig = "";
    layer.replaceChildren(...(S.foreign ? [] : [svg]), ...S.items.map((x) => x.mask).filter(Boolean), ...S.items.flatMap((x) => [x.group, x.outline, x.resz]).filter(Boolean));
    position(); coach(); wake();
    if (!G && S.hover) { const hv = S.items.find((i) => i.t.key === S.hover); if (hv && hv.group) groupLit(hv.t, true); }   // a hovered group stays lit when the outlines are drawn again
    let bar = document.querySelector(".hd-bar");
    if (!bar) { bar = el("div", { class: "hd-bar" }); document.body.append(bar); }
    const pop = !room && openPop(); const P = pop && S.pops && S.pops[pop];
    bar.replaceChildren(...[
      el("span", { id: "hd-build", class: "hd-ver", title: "Editor build" }, "build " + BUILD.split("-").pop()),   // the build number lives IN the bar while editing (it used to float over the tiles and their x chips); fitBar drops it first on a narrow screen
      el("button", { class: "hd-btn", title: "Help", "aria-label": "Help", onclick: () => helpDialog() }, el("ha-icon", { icon: "mdi:help-circle-outline" })),
      P ? el("button", { class: "hd-btn", onclick: () => run(() => pickType(pop, P.name, P.added || [])) }, [el("ha-icon", { icon: "mdi:plus" }), "Add card"]) : null,
      P ? el("button", { class: "hd-btn", onclick: () => run(() => popupDialog(pop)) }, [el("ha-icon", { icon: "mdi:card-multiple-outline" }), "Cards"]) : null,
      P && P.section ? el("button", { class: "hd-btn", onclick: () => run(() => homeSectionDialog(P.section)) }, [el("ha-icon", { icon: "mdi:cog" }), "Settings"]) : null,
      room ? el("button", { class: "hd-btn", onclick: () => run(() => cardDialog(room.area_id, room.name, null)) }, [el("ha-icon", { icon: "mdi:plus" }), "Add card"]) : null,
      room ? el("button", { class: "hd-btn", onclick: () => run(() => groupDialog(room.area_id)) }, [el("ha-icon", { icon: "mdi:view-grid-plus-outline" }), "Add group"]) : null,
      room ? el("button", { class: "hd-btn", onclick: () => run(() => roomDialog(room.area_id)) }, [el("ha-icon", { icon: "mdi:cog-outline" }), "Settings"]) : null,
      room || pop ? null : el("button", { class: "hd-btn", onclick: () => run(() => cardDialog("home", "Main screen", null)) }, [el("ha-icon", { icon: "mdi:plus" }), "Add card"]),
      room || pop ? null : el("button", { class: "hd-btn", onclick: () => run(() => groupDialog("home")) }, [el("ha-icon", { icon: "mdi:view-grid-plus-outline" }), "Groups"]),
      room || pop ? null : el("button", { class: "hd-btn", onclick: () => run(() => settingsDialog()) }, [el("ha-icon", { icon: "mdi:cog-outline" }), "Settings"]),
      dr().length || S.dirty ? cancelBtn() : null,
      el("button", { class: "hd-btn primary hd-done", onclick: () => doneEdit() }, dr().length ? "Done (" + draftCount() + ")" : "Done")].filter(Boolean));
    fitBar(bar); bar.dataset.version = BUILD + " " + RUNNING;
    reserveBar();
  }

  // Highlights follow their cards: every animation frame the positions are read from the cards themselves (scrolling
  // in any container, the header hiding, carousel swipes, resize, rotation); the DOM is only touched when something moved.
  function stripSheet() {   // the visible box of the open pop-up's scroller (cached; looked up again when it was rebuilt)
    const h = (location.hash || "").slice(1); if (!h) return null;
    if (!S.sheetEl || !S.sheetEl.isConnected || S.sheetHash !== h) { S.sheetHash = h; S.sheetEl = popScroller(findPopup(h)); }
    return S.sheetEl ? S.sheetEl.getBoundingClientRect() : null;
  }
  function position() {
    if (!S.items || !S.svg) return;
    if (!S.layer || !S.layer.isConnected) { if (S.edit && !S.dragging && !G) draw(); return; }
    const LR = S.layer.getBoundingClientRect(), OX = LR.left, OY = LR.top;   // the layer's own corner: every coordinate below is relative to it, so a scroll changes none of them
    const I = 3;   // inset: every item its own outline, with a gap between neighbours
    const rects = S.items.map((x) => x.t.node.isConnected ? (x.t.box && x.t.box.isConnected ? x.t.box : x.t.node).getBoundingClientRect() : null);
    const sig = innerWidth + "x" + innerHeight + (S.dragging ? "d" : "") + ":" + rects.map((r, i) => r ? [r.left - OX, r.top - OY, r.width, r.height].map(Math.round).join(",") + (S.items[i].t.kind === "carousel" ? (() => { const p = visiblePlayer(S.items[i].t); if (!p) return ""; const q = p.el.getBoundingClientRect(); return "|" + p.entity + [q.left - OX, q.top - OY, q.width].map(Math.round).join(","); })() : "") : "-").join(";");
    if (sig === S.sig) return;
    S.sig = sig; S.liveUntil = Math.max(S.liveUntil || 0, Date.now() + 300);   // something moved: keep following (momentum scrolling sends no more events)
    let holes = "";
    S.items.forEach((x, i) => {
      const r = rects[i]; const show = r && r.width >= 30 && r.height >= 20 && !(S.dragging && x.t === S.dragT);   // the lifted item: no outline, stand-in or dim hole at its old place
      x.outline.style.display = show ? "" : "none";
      if (x.mask) x.mask.style.display = "none";
      if (x.group) x.group.style.display = "none";
      x.grect = null;
      if (x.resz) x.resz.style.display = "none";
      if (!show) return;
      x.t.rect = r;
      if (x.group && x.solo) { x.group.style.display = "none"; x.grect = null; }
      else if (x.group) {   // the whole section / group: heading + its cards (a part's members, a Home group's room tiles)
        const boxes = groupBoxes(x.t);
        let l = 1e9, tp = 1e9, rt = -1e9, bt = -1e9; for (const e of boxes) { const q = e.getBoundingClientRect(); if (q.width < 1 || q.height < 1) continue; l = Math.min(l, q.left); tp = Math.min(tp, q.top); rt = Math.max(rt, q.right); bt = Math.max(bt, q.bottom); }
        x.grect = rt > l ? { l: l - 5, t: tp - 5, r: rt + 5, b: bt + 5 } : null;
        if (rt > l) Object.assign(x.group.style, { display: "", left: l - 5 - OX + "px", top: tp - 5 - OY + "px", width: rt - l + 10 + "px", height: bt - tp + 10 + "px" }); else x.group.style.display = "none";   // just outside the cards' own outlines
      }
      if (x.t.kind === "part" && x.t.strip) {
        const sh = stripSheet(), ty = r.top - 12, off = sh ? ty < sh.top + 2 || ty + 24 > sh.bottom : false;   // the label scrolls away with its part (it was pinned at the top edge before: it looked frozen)
        Object.assign(x.outline.style, { display: off ? "none" : "", left: r.left + 8 - OX + "px", top: Math.max(2, ty) - OY + "px" }); return;
      }   // a small label strip on the first card of the part: centred on its top edge (the gap above and the card padding), never over the first chip or text
      Object.assign(x.outline.style, { left: r.left + I - OX + "px", top: r.top + I - OY + "px", width: r.width - 2 * I + "px", height: r.height - 2 * I + "px" });
      x.outline.classList.toggle("hd-narrow", r.width < 130);   // a small tile (the Home top tiles): its hide chip sits on the corner, half outside, never over the label
      if (x.mask) { const ok = true; clipUnder(x.t); Object.assign(x.mask.style, { display: ok ? "" : "none", paddingLeft: "", left: r.left - 1 - OX + "px", top: r.top - 1 - OY + "px", width: r.width + 2 + "px", height: r.height + 2 + "px" }); x.mask.classList.toggle("small", r.height < 70 && r.width >= 130); x.mask.classList.toggle("narrow", r.height < 70 && r.width >= 60 && r.width < 130); x.mask.classList.toggle("tiny", r.width < 60); }
      if (x.resz) { const sz = Math.max(18, Math.min(44, r.bottom - I - 4 - (r.top + I + 36), r.width / 2)); x.resz.classList.toggle("s", sz < 36 || r.height < 90);   // hit area: 44 px, smaller on small tiles; it only grows up / left inside the tile and stays 8 px below the x (top-right)
        Object.assign(x.resz.style, { display: "", width: sz + "px", height: sz + "px", left: r.right - I - 4 - sz - OX + "px", top: r.bottom - I - 4 - sz - OY + "px" }); }
      const w = Math.max(0, r.width - 2 * I - 20), h = Math.max(0, r.height - 2 * I - 20);
      holes += `M${r.left + I - OX} ${r.top + I + 10 - OY}a10 10 0 0 1 10 -10h${w}a10 10 0 0 1 10 10v${h}a10 10 0 0 1 -10 10h-${w}a10 10 0 0 1 -10 -10z`;
    });
    { const ty = (x) => (cfgOf(x.t.node) || {}).type, shown = (x) => x.outline.style.display !== "none";   // the talk field is pulled over the assist button's cell: two separate boxes, the assist one ends where the talk one starts
      const pill = S.items.find((x) => shown(x) && (x.t.kind === "talk" || ty(x) === "custom:tts-pill"));
      for (const cx of S.items) { if (!pill || cx === pill || !shown(cx) || !(cx.t.kind === "assist" || CHIPS_T.has(ty(cx)))) continue;
        const a = cx.outline.getBoundingClientRect(), b = pill.outline.getBoundingClientRect();
        if (!(a.right > b.left - 30 && a.left < b.right + 30 && a.top < b.bottom && b.top < a.bottom && a.width < b.width)) continue;
        const after = a.left + a.width / 2 > b.left + b.width / 2;   // swapped: the assist button sits right of the talk field
        cx.outline.classList.add("hd-pill"); pill.outline.classList.add("hd-pill"); if (cx.mask) cx.mask.classList.add("hd-iconly");   // round hide chips; the small box shows its icon only
        cx.outline.classList.toggle("hd-outer", !after); pill.outline.classList.toggle("hd-outer", after);   // each chip on the side away from the other box (hd-outer: left)
        const w = Math.max(24, after ? a.right - b.right - 6 : b.left - 6 - a.left), left = after ? Math.max(a.right - w, b.right + 6) : a.left;
        const place = (x, l, wd) => { const dx = parseFloat(x.outline.style.left) + l - x.outline.getBoundingClientRect().left + "px"; x.outline.style.left = dx; x.outline.style.width = wd + "px"; if (x.mask) Object.assign(x.mask.style, { left: dx, width: wd + "px", paddingLeft: "0px", overflow: "hidden" }); };
        place(cx, left, w);
        const over = after ? b.right - (left - 6) : a.left + w + 6 - b.left;   // a very narrow assist box: the talk box gives way
        if (over > 0) place(pill, after ? b.left : b.left + over, b.width - over); } }
    carGroups(OX, OY);
    S.layer.classList.toggle("hd-lt", !!(hass() && hass().themes && hass().themes.darkMode === false));   // light mode: stronger group frames (CSS .hd-lt)
    xChips();
    const host = S.layer.parentNode, DW = host === document.body ? document.documentElement.clientWidth : host.scrollWidth, DH = host === document.body ? Math.max(innerHeight, document.documentElement.scrollHeight) : host.scrollHeight;   // the dim covers the whole scrolling content
    S.svg.setAttribute("width", DW); S.svg.setAttribute("height", DH);
    S.svg.firstChild.setAttribute("d", `M0 0H${DW}V${DH}H0Z${holes}`);
  }
  function carGroups(OX, OY) {   // the groups of a car pop-up (cards that carry yadash_group): a frame around each, with its name and a cog that opens the group's settings (a tap on a card opens only that card)
    const m = new Map();
    for (const x of S.items) { if (!x.t.hash || x.outline.style.display === "none" || !x.t.rect) continue; const g = (cfgOf(x.t.node) || {}).yadash_group; if (!g) continue;
      const k = g.battery + "|" + g.group, r = x.t.rect, e = m.get(k) || { g, t: x.t, l: 1e9, tp: 1e9, rt: -1e9, bt: -1e9 };
      e.l = Math.min(e.l, r.left); e.tp = Math.min(e.tp, r.top); e.rt = Math.max(e.rt, r.right); e.bt = Math.max(e.bt, r.bottom); m.set(k, e); }
    S.cg = S.cg || new Map();
    for (const [k, d] of [...S.cg]) if (!m.has(k) || !d.isConnected) { d.remove(); S.cg.delete(k); }
    for (const [k, e] of m) {
      let d = S.cg.get(k);
      if (!d) { const nm = e.g.name + " group";
        d = el("div", { class: "hd-cg" }, [el("span", {}, nm), el("button", { type: "button", class: "hd-cgb", title: nm + ": settings", "aria-label": nm + ": settings", onclick: (ev) => { ev.stopPropagation(); run(() => popCardDialog({ ...d.__cgT, groupOnly: d.__g })); } }, el("ha-icon", { icon: "mdi:cog" }))]);
        S.layer.append(d); S.cg.set(k, d); }
      d.__cgT = e.t; d.__g = e.g; Object.assign(d.style, { left: e.l - 5 - OX + "px", top: e.tp - 5 - OY + "px", width: e.rt - e.l + 10 + "px", height: e.bt - e.tp + 10 + "px" });
    }
  }
  function xChips() {   // the round hide chips of the group / floor frames and the talk bar sit ON their top right corner; at the screen edge they shift left (still on the outline, never clipped); no x may overlap another (an item's own x is nudged down)
    const pp = (location.hash || "").length > 1 ? findPopup((location.hash || "").slice(1)) : null, pq = pp && pp.getBoundingClientRect();
    const bound = Math.min(document.documentElement.clientWidth, pq && pq.width > 0 ? pq.right : 1e9) - 2, chips = [];
    const frames = (S.items || []).filter((x) => x.group && x.group.style.display !== "none").map((x) => x.group.getBoundingClientRect());
    for (const x of S.items || []) { if (x.group || x.outline.style.display === "none") continue; const r = x.outline.getBoundingClientRect(); x.outline.classList.toggle("hd-in", frames.some((q) => r.left >= q.left - 1 && r.right <= q.right + 1 && r.top >= q.top - 1 && r.bottom <= q.bottom + 1)); }   // hd-in: the item sits inside a group / floor frame (its x stays inside its corner); every other item has its x ON its corner
    for (const x of S.items || []) {
      const g = x.group && x.group.style.display !== "none" ? x.group : x.t.kind === "talk" && x.outline.style.display !== "none" ? x.outline : null; if (!g) continue;
      const b = [...g.children].find((c) => c.classList.contains("hd-x")); if (!b) continue;
      b.style.right = ""; const over = g.getBoundingClientRect().right + 14 - bound; if (over > 0) b.style.right = -14 + over + "px"; chips.push(b);
    }
    for (const x of S.items || []) {
      const b = [...x.outline.children].find((c) => c.classList.contains("hd-x")); if (!b || chips.includes(b) || x.outline.style.display === "none") continue;
      b.style.top = ""; if (!chips.length) continue; const r = b.getBoundingClientRect();
      for (const c of chips) { const q = c.getBoundingClientRect(); if (r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top) { b.style.top = 2 + Math.ceil(q.bottom - r.top) + 1 + "px"; break; } }
    }
    const W = document.documentElement.clientWidth; for (const b of S.layer ? S.layer.querySelectorAll(".hd-x") : []) b.classList.toggle("edge", b.getBoundingClientRect().right + 8 > W);   // the larger tap area of an x at the screen edge stops at the x itself: it made the phone page wider than the screen (sideways scroll)
  }
  function withEnd(t, cells) {   // a group you made: its end card's grid cell (the empty full-width card after its last card) moves with it
    if (!t || !t.home || !cells.length) return cells;
    const last = cells.slice().sort((x, y) => (x.compareDocumentPosition(y) & 4 ? -1 : 1)).pop(), n = last && last.nextElementSibling;
    return n && isGroupEnd(n) && !cells.includes(n) ? cells.concat(n) : cells;
  }
  function isGroupEnd(cell) {   // a grid cell that holds the end card of a group you made (the card itself, or its stand-in in edit mode)
    if (!cell || !cell.querySelector) return false; if (cell.querySelector("yadash-group-end")) return true;
    const hc = cell.querySelector("hui-card"); return !!hc && JSON.stringify(cfgOf(hc) || hc.config || {}).includes("custom:yadash-group-end");
  }
  function hgHead(t) { return !!(t && t.home && !room0() && !foreignPop() && (homeCards()[t.index] || {}).type === "heading"); }   // the heading of a Home group you made
  function hgMembers(t) {   // the boxes of the cards in a Home group you made (cards you added, generated cards moved into it)
    const g = hgList().find((x) => x.h === t.index); if (!g) return [];
    return (S.items || []).map((y) => y.t).filter((y) => y !== t && y.node.isConnected).filter((y) => { const f = hgFor(y); return f && f.idx > g.h && f.idx < g.end; }).map((y) => (y.box && y.box.isConnected ? y.box : solid(y.node)));
  }
  function groupBoxes(t) { if (hgHead(t)) return [t.box && t.box.isConnected ? t.box : t.node].concat(hgMembers(t)); return t.kind === "part" ? t.members.filter((m) => m.isConnected).map(memberBox) : [t.box && t.box.isConnected ? t.box : t.node].concat(groupTiles(t)); }   // heading + cards of a section / Home group
  function groupTiles(t) {   // the cards of a Home group heading (their boxes): its room tiles, and the page grid items after the heading up to the next group or Home unit (cards that are no edit item of their own move too)
    const gi = ((S.info && S.info.groups) || []).indexOf(t.floor); const sl = ((S.info && S.info.group_rooms) || [])[gi] || [];
    const top = (t.box && t.box.isConnected ? t.box : solid(t.node)).getBoundingClientRect().top - 4;
    const all = (S.items || []).map((y) => y.t).filter((y) => y !== t && y.node.isConnected), mineRoom = (y) => y.kind === "room" && sl.includes(String(y.key).replace(/^#/, ""));
    const mine = all.filter(mineRoom).map((y) => (y.box && y.box.isConnected ? y.box : solid(y.node)));
    let it = t.node; for (let k = 0; it && k < 40; k++) { const up = it.parentElement || (it.parentNode && it.parentNode.host); if (!up) { it = null; break; } if (it.parentElement && getComputedStyle(it.parentElement).display === "grid") break; it = up; }
    const others = all.filter((y) => y.kind === "floors" || (y.kind === "room" && !mineRoom(y)) || (homeUnit(y) || {}).kind === "items");   // the next group, another group's room, a Home unit
    const inside = (e, n) => { for (let x = n; x; x = x.parentElement || (x.getRootNode && x.getRootNode().host)) if (x === e) return true; return false; };
    for (let sib = it && it.parentElement ? it.nextElementSibling : null; sib; sib = sib.nextElementSibling) {
      if (others.some((y) => inside(sib, y.node))) break;
      if (mine.some((b) => inside(sib, b) || inside(b, sib))) continue;
      const own = all.filter((y) => inside(sib, y.node)).map((y) => (y.box && y.box.isConnected ? y.box : solid(y.node)));   // the edit items in it: their own boxes (what the drag measures and moves)
      for (const b of own.length ? own : [solid(sib)]) if (b.getBoundingClientRect().height >= 1) mine.push(b);
    }
    return mine.filter((b) => b.getBoundingClientRect().top >= top);
  }
  // The outlines follow the page frame by frame only while something can move them: a scroll, a resize, a touch or mouse gesture, a drag, and
  // LIVE_MS after a draw or a pop-up opening; otherwise the loop sleeps (no work while the editor sits idle) and the next event wakes it.
  const LIVE_MS = 1200;
  function frame() {
    if (!S.edit) { S.raf = 0; return; }
    position();
    if (!S.dragging && !G && Date.now() > (S.liveUntil || 0)) { S.raf = 0; return; }
    S.raf = requestAnimationFrame(frame);
  }
  function wake(ms = LIVE_MS) { S.liveUntil = Math.max(S.liveUntil || 0, Date.now() + ms); if (S.edit && !S.raf) S.raf = requestAnimationFrame(frame); }
  for (const ev of ["scroll", "wheel", "pointerdown", "pointermove", "touchmove", "resize", "transitionend", "animationend"]) window.addEventListener(ev, () => { if (S.edit) wake(); }, { capture: true, passive: true });
  let hookT = 0; for (const ev of ["pointerdown", "touchstart", "wheel", "keydown"]) window.addEventListener(ev, () => { if (S.edit && Date.now() - hookT > 400) { hookT = Date.now(); try { hookScrollers(); } catch (e) { /* no pop-up */ } } }, { capture: true, passive: true });
  if (window.visualViewport) for (const ev of ["resize", "scroll"]) visualViewport.addEventListener(ev, () => { if (S.edit) wake(); }, { passive: true });

  // the room data the edit mode needs without the room dialog's forms; an older integration (before the restart) knows no `lite`: the full reply
  const roomGetLite = (area) => hass().callWS({ type: "yadash/edit/room/get", area_id: area, lite: true }).catch((e) => { if (e && e.code === "invalid_format") return hass().callWS({ type: "yadash/edit/room/get", area_id: area }); throw e; });
  const loads = new Map();   // one request at a time per room / pop-up: a slow reply must not be asked again on every tick (the replies pile up and each one redraws the outlines)
  async function once(store, key, load) {   // true only for the caller that fetched
    const cur = loads.get(key);
    if (cur && cur.store === store) { await cur.p; return false; }
    const e = { store, p: load() }; loads.set(key, e);
    try { await e.p; } finally { if (loads.get(key) === e) loads.delete(key); }
    return true;
  }
  async function loadRoomCards() {   // the added cards of every room (to recognise them on the page)
    if (S.flushing) { try { await S.flushing; } catch (e) { /* the save reports its own error */ } }
    S.roomCards = S.roomCards || {};
    const room = openRoom(); const pop = !room && openPop();
    S.pops = S.pops || {}; let got = false;
    if (pop && !(pop in S.pops)) {
      const pops = S.pops;   // a failed request stores nothing: the next tick asks again
      try { got = await once(pops, pop, async () => { pops[pop] = await hass().callWS({ type: "yadash/edit/popup/get", hash: pop }); }); } catch (e) { console.warn("YADASH edit: pop-up info", e); }
    }
    if (room && !(room.area_id in S.roomCards)) {
      const store = S.roomCards;
      got = await once(store, room.area_id, async () => { try { const rd = await roomGetLite(room.area_id); S.roomCards[room.area_id] = rd.cards || []; (S.roomGroups = S.roomGroups || {})[room.area_id] = Object.values(rd.groups || {}); (S.roomParts = S.roomParts || {})[room.area_id] = rd.parts || []; (S.roomLists = S.roomLists || {})[room.area_id] = { sliders: rd.sliders || [], openings: rd.openings || [], devices: rd.devices || [], appliances: rd.appliances || [] }; (S.roomOrder = S.roomOrder || {})[room.area_id] = rd.order || []; }
      catch (e) { S.roomCards[room.area_id] = []; } });
    }
    return got;   // true: new data arrived (the outlines need drawing again)
  }

  function restoreEdit(options, cancel = false) {
    if (!hass().user.is_admin) return hass().callWS({ type: "yadash/edit/revert", base_revision: cancel ? S.rev : options._revision, ...(cancel ? { since_revision: S.snapRev } : {}) });
    return hass().callWS({ type: "yadash/edit/restore", options, ...(cancel && S.snapRev ? { since_revision: S.snapRev } : {}) });
  }
  async function cancelEdit() {
    try {
      if (!S.snap) { notice("Cannot cancel these changes. Tap Done to keep them."); return; }
      const now = (await hass().callWS({ type: "yadash/edit/options/get" })).options; const had = dr().length > 0;
      if (JSON.stringify(now) !== JSON.stringify(S.snap) || had) {
        S.expect = 0;
        const ok = await confirmDialog("Cancel editing?", "All changes made since you entered edit mode are discarded.", null, null, "Discard changes", "Keep editing");
        if (!ok) return;
        if (JSON.stringify(now) === JSON.stringify(S.snap)) { discardDraft(); S.roomCards = {}; S.pops = {}; await refetch(); await info(true); setEdit(false); return; }
        const upd = nextUpdate(); await restoreEdit(S.snap, true); refreshSoon(upd);   // refused when someone else saved meanwhile (their edit is never thrown away)
        discardDraft();
        S.roomCards = {}; S.pops = {}; clearTimeout(S.undoT); dropUndo();
      }
      setEdit(false);
    } catch (e) { fail("Could not cancel. Saved changes are still in place.", e); }
  }
  // F1: the call guard patches hass.connection. If this Home Assistant sends callWS another way, drafts and blocked taps would go out live without a sign: prove at edit start that a probe call passes the guard, else leave edit mode with a notice
  async function guardSelfTest() {
    const c = connOf(); if (!c) return; c.__yadashSeen = false;
    let seen = false; try { await hass().callWS({ type: "yadash/edit/probe", __probe: true }); seen = !!c.__yadashSeen; } catch (e) { seen = !!c.__yadashSeen; }
    if (seen || !S.edit) return;
    console.warn("YADASH edit: the call guard is bypassed by this Home Assistant version");
    setEdit(false);
    const t = el("div", { class: "hd-toast" }, "Editing is not available with this Home Assistant version. Nothing was changed.");
    document.body.append(t); setTimeout(() => { t.style.opacity = "0"; }, 5000); setTimeout(() => t.remove(), 5600);
  }
  function closeEmptyRoom() {   // edit mode ended (Done, Cancel) with the pop-up of a room open that has nothing to show: it closes, with the room tile's notice (normal taps never open it)
    if (S.edit || (location.hash || "").length < 2) return; let tile = null, pop = null;
    const walk = (r) => { for (const e of r.querySelectorAll("*")) { if (e.shadowRoot) walk(e.shadowRoot); const c = e._c;
      if (!tile && e.localName === "yadash-room-tile" && c && c.empty && c.tap_action && c.tap_action.navigation_path === location.hash) tile = e;
      if (!pop && e.localName === "popup-card" && e._open && c && c.hash === location.hash) pop = e; } };
    walk(document); if (!tile) return;
    if (pop && typeof pop.close === "function") pop.close(); else { history.replaceState(history.state, "", location.pathname + location.search); window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: true } })); }
    notice(tile._c.empty, 3000);
  }
  function setEdit(on) {
    if (!on && S.edit) for (const ms of [400, 2500]) setTimeout(closeEmptyRoom, ms);   // after Done the page is built again: the room may have content now (then it stays open)
    if (on && !S.edit) {
      S.dirty = false; S.snap = null; hass().callWS({ type: "yadash/edit/options/get", begin: true }).then((r) => { if (S.edit) { S.snap = r.options; S.rev = S.snapRev = r.revision; } }).catch(() => {}); }   // the starting state, for Cancel
    if (!on) { S.dirty = false; S.addedPh = []; if (S.itemRO) { S.itemRO.disconnect(); S.itemRO = null; S.roSeen = null; } }
    if (!on && G && G.state === "drag" && G.drag) { try { G.drag.cancel(); } catch (e) { /* the drag is gone anyway */ } }   // before S.items goes: a running drag never reads a dead page
    if (!on) { (S.clips || []).forEach(([n, v]) => { n.style.removeProperty("-webkit-clip-path"); if (v) n.style.setProperty("clip-path", v); else n.style.removeProperty("clip-path"); }); S.clips = []; }
    if (!on) { (S.partGaps || []).forEach((c) => c.style.removeProperty("margin-top")); S.partGaps = []; }
    if (!on) { (S.minCards || []).forEach((x) => { delete x.dataset.hdMin; let old = []; try { old = JSON.parse(x.dataset.hdOld || "[]"); } catch (e) { /* none */ } delete x.dataset.hdOld; for (const k of MIN_KEYS) x.style.removeProperty(k); for (const [k, v, pr] of old) if (v) x.style.setProperty(k, v, pr); }); S.minCards = []; }   // the small boxes of empty cards of your own: their own inline styles back (a pop-up card's host keeps its position)   // the small boxes of empty cards of your own
    S.edit = on; bindGestures(on); guardActions(on); document.documentElement.toggleAttribute("data-yadash-edit", on);
    if (on) { try { reserveCog(); } catch (e) { /* nothing to release */ } guardSelfTest(); }
    if (on) setTimeout(() => { if (S.edit) dlg(); }, 400);   // the dialogs load while the editor settles, so the first tap does not wait for the network
    dbgShow();
    try { if (on) phOn().catch((e) => console.warn("YADASH edit: placeholders", e)); else phOff(); } catch (e) { console.warn("YADASH edit: placeholders", e); }   // after the guard: nothing that is torn down or built may call a service   // other scripts (hold actions...) stay quiet while editing
    document.querySelector(".hd-cog")?.classList.toggle("on", on);
    { const c1 = document.querySelector(".hd-cog"), z1 = document.querySelector(".hd-cog-zone"); if (c1) { cogLog("setEdit(" + on + "): display " + (on ? "none" : "''")); c1.style.display = on ? "none" : ""; } if (z1) z1.style.display = on ? "none" : ""; }
    clearInterval(S.timer);
    endGesture(); document.querySelectorAll(".hd-ghost, .hd-drop, .hd-grphl").forEach((e) => e.remove()); S.dragging = false; document.body.classList.remove("hd-dragging", "hd-lifted", "no");   // a gesture left from before never blocks the drawing
    if (on) {
      watchUpdates();
      S.roomCards = {};
      let hint = "Edit mode: tap to open, hold and drag to move";
      try { /* the coachmark explains the gestures once */ } catch (e) { /* no storage: the plain hint */ }
      const toast = el("div", { class: "hd-toast" }, hint);
      document.body.append(toast); setTimeout(() => { toast.style.opacity = "0"; }, 2600); setTimeout(() => toast.remove(), 3100);
      const tick = async () => {   // also when a pop-up was already open: every tick draws again until its items are known
        barGuard();
        guardActions(S.edit);
        if (S.layer) S.layer.classList.toggle("hd-lt", !!(hass() && hass().themes && hass().themes.darkMode === false));   // a theme switch while editing: the group frames follow within a tick
        let got = false; try { got = await loadRoomCards(); } catch (e) { console.warn("YADASH edit: room info", e); }
        if (got || drawStale()) try { draw(); } catch (e) { console.warn("YADASH edit: draw", e); }   // a full draw walks the whole page: only when something changed (and every DRAW_SAFETY_MS), not on every tick
      };
      tick(); S.timer = setInterval(tick, 700);
      wake();
    } else {
      inertOff();
      dropLayer(); document.querySelector(".hd-bar")?.remove(); S.items = null; S.svg = null;
      releaseBar();
    }
  }

  // ---------- dialogs ----------
  function modal(title, sub, body, buttons) {   // centred dialog; a bottom sheet on phones (sticky footer, X, swipe down, Back)
    if (S.expect === -1) return el("div", { class: "hd-panel" });   // the loading sheet was closed meanwhile: do not pop up
    const replacing = !!S.dialog;
    if (replacing) { S.dialog.remove(); S.dialog = null; }   // one dialog replaces another: keep its history entry
    const head = el("div", { class: "hd-head" }, [el("div", { style: "flex:1;min-width:0" }, [el("h2", { id: "hd-dialog-title" }, title), sub ? el("p", { class: "hd-sub" }, sub) : null]),
      el("button", { class: "hd-x", title: "Close", "aria-label": "Close", onclick: () => closeDialog() }, "×")]);
    const scroll = el("div", { class: "hd-body" }, body);
    const panel = el("div", { class: "hd-panel", role: "dialog", "aria-modal": "true", "aria-labelledby": "hd-dialog-title", tabindex: "-1" }, [el("div", { class: "hd-grip" }), head, scroll,
      el("div", { class: "hd-foot" }, buttons)]);
    panel.append = (...n) => scroll.append(...n);   // errors etc. go in the scrolling body
    // tap outside closes, but only when the press also started outside: the click that follows the tap which opened
    // the dialog lands on this backdrop and must not close it again (that needed a second tap)
    let downOnBackdrop = false;
    const m = el("div", { class: "hd-modal", onpointerdown: (e) => { downOnBackdrop = e.target === m; },
      onclick: () => { downOnBackdrop = false; } }, panel);   // a tap outside no longer closes: a missed tap lost the work in the dialog (close with ×, Cancel or Esc)
    let y0 = null;   // swipe down on the header closes (phone sheet)
    head.addEventListener("touchstart", (e) => { y0 = e.touches[0].clientY; }, { passive: true });
    head.addEventListener("touchend", (e) => { if (y0 != null && e.changedTouches[0].clientY - y0 > 70) closeDialog(); y0 = null; });
    m.setAttribute("popover", "manual");   // top layer: above any pop-up that is open (a z-index cannot beat the top layer)
    dialogHost().append(m); S.dialog = m; kbFit(); try { m.showPopover(); } catch (e) { /* an old browser: the z-index is enough */ } setUnder(true);
    panel.focus({ preventScroll: true });
    if (!replacing && !(history.state && history.state.hdDialog)) history.pushState({ ...(history.state || {}), hdDialog: true }, "");   // Back closes the dialog
    return panel;
  }
  let under = null;   // what is hidden behind an open dialog: [element, old visibility, old priority]
  function setUnder(on) {   // the page (and our own edit chips, header, pop-ups) is hidden while a dialog is open: visibility only, so nothing jumps; the dialog itself stays visible
    if (!on) { (under || []).forEach(([e, v, pr]) => { if (v) e.style.setProperty("visibility", v, pr); else e.style.removeProperty("visibility"); }); under = null; return; }
    if (under) return; under = [];
    const hide = (e) => { if (e && e.style && e.localName !== "style" && e.localName !== "script" && !under.some((u) => u[0] === e)) { under.push([e, e.style.getPropertyValue("visibility"), e.style.getPropertyPriority("visibility")]); e.style.setProperty("visibility", "hidden", "important"); } };
    for (const e of document.body.children) if (e.id !== "hd-toast" && !e.classList.contains("hd-toast")) hide(e);   // home-assistant itself is hidden: its dialog child shows again (visibility: visible)
    for (const e of (ha() && ha().shadowRoot ? ha().shadowRoot.children : [])) if (e !== S.dialog && !e.classList.contains("hd-toast")) hide(e);
  }
  setInterval(() => { if (under && !(S.dialog && S.dialog.isConnected)) setUnder(false); }, 1000);   // a dialog that went away without closeDialog never leaves the page hidden
  function closeDialog(fromBack) {
    if (S.expect > 0) S.expect = -1;
    if (!S.dialog) return;
    const parent = S.dialog.roomDialog;
    S.dialog.remove(); S.dialog = null;
    if (parent) {   // Return from an appliance card picker/editor with the unsaved room form intact.
      S.dialog = parent; dialogHost().append(parent);
      try { parent.showPopover(); } catch (e) { /* older browser */ }
      parent.querySelector(".hd-panel")?.focus({ preventScroll: true });
      if (fromBack === true) history.pushState({ ...(history.state || {}), hdDialog: true }, "");
      return;
    }
    setUnder(false);
    if (!fromBack && history.state && history.state.hdDialog) { S.ownBack = true; S.ownPop = Date.now(); history.back(); }   // its popstate is ours, not a user's Back
  }
  window.addEventListener("popstate", () => {
    if (S.ownBack) { S.ownBack = false; return; }   // a late popstate of our own Back must not close a dialog opened meanwhile
    if (S.dialog && !(history.state && history.state.hdDialog)) closeDialog(true);   // back on our own entry = a window above ours closed (HA's "Add"): our dialog stays
  });
  // ---------- dialogs: in yadash-b-edit-dialogs.js, loaded on the first use ----------
  const DLG_URL = (() => { const s = document.currentScript && document.currentScript.src || ([...document.querySelectorAll("script[src]")].find((x) => /yadash-edit\.js/.test(x.src)) || {}).src || (performance.getEntriesByType("resource").find((x) => /yadash-edit\.js/.test(x.name)) || {}).name; try { return new URL("yadash-b-edit-dialogs.js", s).href; } catch (e) { return null; } })();
  let dlgP = null;
  function dlg() {   // the dialog code, loaded once; a failed load shows a notice and gives dialogs that do nothing (a retry on the next tap)
    if (dlgP) return dlgP;
    const gone = new Proxy({}, { get: () => () => {} });
    return (dlgP = new Promise((res) => {
      const fail1 = (e) => { dlgP = null; fail("Could not open this. Reload the page and try again.", e); res(gone); };
      if (!DLG_URL) return fail1(new Error("no script url"));
      const s = document.createElement("script"); s.src = DLG_URL;
      s.onload = () => { try { res(window.__yadashDialogs({ BUILD, S, BUILTIN, hass, el, info, label, openRoom, homeCards, nameOf, hintsOn, onMove, dr, hideKey, applyDraftHides, cancelDraftHide, flushDraft, addMark, draw, groupTiles, roomGetLite, loadRoomCards, setEdit, modal, closeDialog, dropUndo, undoToast, leaveEdit, fail, confirmDialog, dbgOn, dbgSet, dbgShow, gridCell, run, open, lovelacePanel, phOn, phOff, phPend, phAdded, phRemoved, popupDefinition, watchUpdates, nextUpdate, refreshSoon, get RUNNING() { return RUNNING; } })); } catch (e) { fail1(e); } };
      s.onerror = () => fail1(new Error("load failed")); document.head.append(s);
    }));
  }
  function playerDialog(...a) { return dlg().then((d) => d["playerDialog"](...a)); }
  function hideCard(...a) { return dlg().then((d) => d["hideCard"](...a)); }
  function helpDialog(...a) { return dlg().then((d) => d["helpDialog"](...a)); }
  function pickType(...a) { return dlg().then((d) => d["pickType"](...a)); }
  function popupDialog(...a) { return dlg().then((d) => d["popupDialog"](...a)); }
  function homeSectionDialog(...a) { return dlg().then((d) => d["homeSectionDialog"](...a)); }
  function cardDialog(...a) { return dlg().then((d) => d["cardDialog"](...a)); }
  function groupDialog(...a) { return dlg().then((d) => d["groupDialog"](...a)); }
  function roomDialog(...a) { return dlg().then((d) => d["roomDialog"](...a)); }
  function settingsDialog(...a) { return dlg().then((d) => d["settingsDialog"](...a)); }
  function popCardDialog(...a) { return dlg().then((d) => d["popCardDialog"](...a)); }
  function editCard(...a) { return dlg().then((d) => d["editCard"](...a)); }
  function entityDialog(...a) { return dlg().then((d) => d["entityDialog"](...a)); }
  function graphDialog(...a) { return dlg().then((d) => d["graphDialog"](...a)); }
  function talkDialog(...a) { return dlg().then((d) => d["talkDialog"](...a)); }
  function carouselDialog(...a) { return dlg().then((d) => d["carouselDialog"](...a)); }
  function presetsDialog(...a) { return dlg().then((d) => d["presetsDialog"](...a)); }
  function formDialog(...a) { return dlg().then((d) => d["formDialog"](...a)); }


  const UNDO_MS = 3000;   // the Undo toast always goes after 3 s, also with a pointer or finger on it (a hover pause kept it on screen)
  const dropUndo = () => { for (const root of [document, dialogHost()]) root.querySelectorAll(".hd-undo").forEach((n) => n.remove()); };   // the undo toast sits in the dialog host (a shadow root, where ":scope >" finds nothing: old toasts stayed forever)
  function undoToast(prev, label) {   // prev: the options to go back to, or a promise of them (the toast is there at once; Undo waits for the save to answer). A new one replaces the old one
    dropUndo(); clearTimeout(S.undoT);
    const t = el("div", { class: "hd-toast hd-undo", popover: "manual", style: "visibility:visible;inset:auto auto calc(env(safe-area-inset-bottom,0px) + 80px) 50%;margin:0;border:0;overflow:visible;opacity:1;top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 80px);display:flex;gap:12px;align-items:center;transition:opacity .3s ease" }, [el("span", {}, label || "Reset."),
      el("button", { class: "hd-btn primary", onclick: async (ev) => { ev.preventDefault(); ev.stopPropagation(); clearTimeout(S.undoT); t.style.opacity = "0"; setTimeout(() => t.remove(), 400); try { const pv = await prev; if (!pv) return; const upd = nextUpdate(); await restoreEdit(pv); refreshSoon(upd); S.roomCards = {}; S.pops = {}; await loadRoomCards(); } catch (e) { fail("Could not undo. Try again.", e); } } }, "Undo")]);
    const gone = () => { t.style.opacity = "0"; setTimeout(() => t.remove(), 300); };
    dialogHost().append(t); try { t.showPopover(); } catch (e) { /* older browsers: it stays a plain toast */ } S.undoT = setTimeout(gone, UNDO_MS);   // a popover in the top layer, shown after any open dialog: dialogs are top-layer popovers too, a z-index cannot get above them
  }
  function leaveDialog(n) {   // 3 ways out when the draft has changes: "save" | "discard" | "keep" (closing the dialog = keep editing)
    return new Promise((resolve) => {
      let done = false; const end = (v) => { if (done) return; done = true; closeDialog(); resolve(v); };
      modal("Leave edit mode?", null, el("p", {}, n + (n === 1 ? " change is" : " changes are") + " not saved yet."), [
        el("button", { class: "hd-btn", onclick: () => end("keep") }, "Keep editing"), el("span", { class: "hd-grow" }),
        el("button", { class: "hd-btn warn", onclick: () => end("discard") }, "Discard"), el("button", { class: "hd-btn primary", onclick: () => end("save") }, "Done")]);
      const poll = setInterval(() => { if (!done && !(S.dialog && S.dialog.isConnected)) { done = true; clearInterval(poll); resolve("keep"); } else if (done) clearInterval(poll); }, 400);   // Esc / back closed it: stay in edit mode
    });
  }
  async function discardAndLeave(msg) {   // the draft was never sent: nothing to take back on the server; the page shows the saved state again
    discardDraft(); S.roomCards = {}; S.pops = {};
    try { await refetch(); await info(true); } catch (e) { /* the next refresh shows it */ }
    setEdit(false);
    if (msg) { const t = el("div", { class: "hd-toast" }, msg); document.body.append(t); setTimeout(() => t.remove(), 4000); }
  }
  async function leaveEdit(ask) {   // leave edit mode without losing a draft unseen: ask (Esc, Edit floors) or discard with a notice (the page went away). true when edit mode is off afterwards
    if (!S.edit) return true;
    const n = dr().length; if (!n) { setEdit(false); return true; }
    if (!ask) { await discardAndLeave(n + (n === 1 ? " unsaved change was" : " unsaved changes were") + " discarded."); return true; }
    const c = await leaveDialog(n);
    if (c === "save") { await doneEdit(); return !S.edit; }
    if (c === "discard") { await discardAndLeave(); return true; }
    return false;
  }
  function notice(text, ms = 4500) {   // a plain message at the bottom, above any open dialog (a top-layer popover like the Undo toast); replaces the previous one
    document.querySelectorAll(".hd-notice").forEach((x) => x.remove());
    const t = el("div", { class: "hd-toast hd-notice", popover: "manual", style: "visibility:visible;inset:auto auto calc(env(safe-area-inset-bottom,0px) + 80px) 50%;margin:0;border:0;overflow:visible;opacity:1;top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 80px);transition:opacity .3s ease" }, text);
    dialogHost().append(t); try { t.showPopover(); } catch (e) { /* older browsers: it stays a plain toast */ }
    setTimeout(() => { t.style.opacity = "0"; }, ms); setTimeout(() => t.remove(), ms + 400);
  }
  function fail(text, e) { console.warn("YADASH edit: " + text, e); notice(text); }   // the raw error goes to the console, the person reads plain words
  function ask(title, text, okLabel, noLabel) { return confirmDialog(title, text, null, null, okLabel, noLabel).then((r) => !!r); }
  function confirmDialog(title, text, items, checkLabel, okLabel = "Reset", noLabel = "Cancel") {   // -> { check } or null; a list of what changes and an optional checkbox
    return new Promise((resolve) => {
      let box = null; const body = el("div", {}, [el("p", {}, text), items ? el("ul", {}, items.map((i) => el("li", {}, i))) : null,
        checkLabel ? el("label", { style: "display:flex;gap:8px;align-items:center;margin-top:8px" }, [box = el("input", { type: "checkbox" }), checkLabel]) : null].filter(Boolean));
      let done = false; const end = (v) => { if (done) return; done = true; closeDialog(); resolve(v); };
      modal(title, null, body, [el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: () => end(null) }, noLabel),
        el("button", { class: "hd-btn warn", onclick: () => end({ check: !!(box && box.checked) }) }, okLabel)]);
      const poll = setInterval(() => { if (!done && !(S.dialog && S.dialog.isConnected)) { done = true; clearInterval(poll); resolve(null); } else if (done) clearInterval(poll); }, 400);   // C15: X, Esc or Back closed it: that is "no"
    });
  }

  // Settings > General > Show debug info: a small panel with the build, the last pop-up drag, save timings and the sections found (Copy for the chat)
  const dbgOn = () => { try { return localStorage.getItem("yadash_debug") === "1"; } catch (e) { return false; } };
  function dbgMark(label) {   // drop timing (debug on): ms since the pointer-up, shown in the debug panel as "drop: ..."
    if (!dbgOn()) return; const n = performance.now(); if (label === "pointerup") S.dropT = { t0: n, rows: [] }; if (!S.dropT) return;
    S.dropT.rows.push(label + " +" + Math.round(n - S.dropT.t0)); dbgSet("drop", S.dropT.rows); console.debug("YADASH edit: drop", label, Math.round(n - S.dropT.t0));
  }
  function dbgSet(k, v) { try { (S.dbg = S.dbg || {})[k] = v; dbgShow(); } catch (_) { /* debug never breaks the editor */ } }
  function dbgText() { const d = S.dbg || {}; return ["YADASH editor " + BUILD + " (" + RUNNING + ") " + innerWidth + "x" + innerHeight + " " + (/Version\/[\d.]+.*Safari|Chrome\/[\d.]+|Firefox\/[\d.]+/.exec(navigator.userAgent) || ["?"])[0].replace(/ .*/, "") + " " + (location.hash || "")].concat(Object.keys(d).map((k) => k + ": " + (Array.isArray(d[k]) ? "\n  " + d[k].join("\n  ") : JSON.stringify(d[k])))).join("\n"); }
  function dbgShow() {
    let b = document.querySelector(".hd-dbg"); if (!dbgOn() || (!S.edit && !(S.dbg && S.dbg.cog))) { if (b) b.remove(); return; }
    if (!b) {
      const pre = el("pre", {}); const copy = el("button", { class: "hd-btn", onclick: () => {
        const t = pre.textContent; const sel = () => { const r = document.createRange(); r.selectNodeContents(pre); const g = getSelection(); g.removeAllRanges(); g.addRange(r); };
        try { navigator.clipboard.writeText(t).then(() => { copy.textContent = "Copied"; }, sel); } catch (e) { sel(); } } }, "Copy");
      b = el("div", { class: "hd-dbg" }, [copy, pre]); document.body.append(b);
    }
    const t = dbgText(); const pre = b.querySelector("pre"); if (pre.textContent !== t) pre.textContent = t;
  }
  function hideable(t) { if (t.whole) return false; return (t.kind === "custom" && !!t.area && !t.home && t.index !== undefined) || (t.home && t.kind === "custom" && t.index !== undefined) || (t.kind === "custom" && !!t.hash && t.index !== undefined) || (t.kind === "card" && ((t.area && t.entity) || (t.hash && t.pkey))) || (t.kind === "player" && !!t.entity) || (t.kind === "home" && !!t.section) || (t.kind === "room" && !!t.area) || (t.kind === "talk" && !!t.area) || (t.kind === "floors" && !!t.floor) || (t.kind === "part" && !!t.area && !["header", "tts"].includes(t.part)) || (t.kind === "carousel" && !!t.main); }   // a room carousel has no on/off of its own: no x; the main screen carousel hides as the Home section "media"
  function gridCell(n) { for (let k = 0; n && k < 40; k++) { if (n.parentElement && getComputedStyle(n.parentElement).display === "grid") return n; n = n.parentElement || (n.parentNode && n.parentNode.host); } return null; }

  const KINDS = {   // icon, colour, name of each kind of item (the colour of its outline; the icon / name label the grip and the ghost)
    room: ["mdi:door", "#03a9f4", "Room"], player: ["mdi:play-circle", "#ab47bc", "Media player"], talk: ["mdi:message-text-outline", "#ab47bc", "Announce field"], carousel: ["mdi:view-carousel", "#ab47bc", "Media players"], home: ["mdi:home", "#4caf50", "Main screen section"],
    floors: ["mdi:floor-plan", "#ffa726", "Room group"], blinds: ["mdi:blinds", "#ff7043", "Shutters"], part: ["mdi:view-sequential", "#26a69a", "Section"], card: ["mdi:card-outline", "#03a9f4", "Card"], custom: ["mdi:pencil", "#ff9800", "Custom card"] };
  async function run(fn) {   // immediate feedback: a loading sheet at once, repeat taps ignored while it loads
    if (S.busy) return;
    S.busy = true; const seq = ++S.seq;
    if (!S.dialog) modal("Loading…", null, el("div", { class: "hd-loading" }, el("div", { class: "hd-spin" })), [el("button", { class: "hd-btn", onclick: () => closeDialog() }, "Cancel")]);
    S.expect = seq;
    try { await fn(); }
    catch (e) {
      if (S.expect === seq && S.dialog) S.dialog.querySelector(".hd-body").append(el("div", { class: "hd-error" }, "Could not open: " + (e.message || e.code || e)));
    } finally { S.busy = false; if (S.expect === seq || S.expect === -1) S.expect = 0; }   // -1: the sheet was closed while fn ran; it must not block the next dialog (Cancel)
  }

  function open(t) { return run(() => openNow(t)); }
  function openNow(t) {
    if (t.kind === "part" && !t.strip) { const h = cfgOf(t.node) || {}; return dlg().then((d) => d["headingDialog"](t.area, t.part, h.heading || t.label)); }   // a tap on a heading: rename it
    if (t.kind === "room" || t.kind === "part" || t.kind === "blinds") return roomDialog(t.area);
    if (t.kind === "card" && t.hash) return popCardDialog(t);
    if (t.kind === "custom" && t.home) return editCard("home", "Main screen", homeCards(), t.index, homeCards()[t.index]);
    if (t.kind === "custom" && t.hash) { const P = S.pops[t.hash]; return editCard(t.hash, P.name, P.added || [], t.index, P.added[t.index]); }
    if (t.kind === "card") { const c = cfgOf(t.node); const series = c && (c.type === "custom:yadash-graph-card" || c.type === "custom:apexcharts-card") && (c.series || []).map((x) => x.entity); return series && series.length ? graphDialog({ ...t, series }) : entityDialog(t); }
    if (t.kind === "player") return playerDialog(t);
    if (t.kind === "talk") return talkDialog(t);
    if (t.kind === "carousel") return carouselDialog(t.area);
    if (t.kind === "presets") return presetsDialog(t.target);
    if (t.kind === "floors") return t.section ? homeSectionDialog(t.section) : formDialog("floors", t.floor);
    if (t.kind === "home") return homeSectionDialog(t.section, homeUnit(t));
    const room = Object.values(S.info.rooms).find((r) => r.area_id === t.area);
    return cardDialog(t.area, room ? room.name : t.area, t.index, S.roomCards[t.area]);
  }

  // ---------- placeholder edit mode (option A: the config, not the DOM) ----------
  // Edit start: every real card is measured (one walk), then the panel's in-memory config is swapped for a copy where each card is a placeholder
  // of that size; stacks, grids, conditionals and pop-ups stay (they only hold cards). The panel's `lovelace` setter is wrapped, so every refresh
  // while editing (a save -> lovelace_updated -> refetch, HA's own reload) is turned into placeholders again. Done / Esc / leaving: the setter is
  // restored and the config fetched again (real cards); a page reload only when they are not back after 6 s. Scroll and the open pop-up stay.
  try { localStorage.removeItem("yadash_real_cards"); } catch (e) { /* no storage */ }   // the old "Show real cards while editing" switch is gone: edit mode always uses the light stand-ins
  const PH_KEEP = new Set(["custom:yadash-ev-cars-card", "vertical-stack", "horizontal-stack", "grid", "conditional", "custom:popup-card", "custom:popup-swipe",   // hold cards: stay real
    "custom:tts-pill"]);   // the talk field stays real: on phones it is position: fixed (narrow_style), a box in the flow would move the page
  const PH_LAYOUT = ["grid_options", "layout_options", "visibility", "view_layout"];   // what the view / section / pop-up reads from a card's config
  const phDone = new WeakSet();   // configs that are placeholder copies already
  const phHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + s.length.toString(36); };
  const phRealType = (c) => !!c && typeof c === "object" && typeof c.type === "string" && c.type !== PH && !c.views && !c.sections;
  const phHolds = (c) => PH_KEEP.has(c.type);
  function phCache() {   // measured sizes by config (hash of its JSON), kept for the next edit session; they hold for one screen width
    if (!S.phSizes) { try { S.phSizes = JSON.parse(localStorage.getItem("yadash_ph_sizes") || "null"); } catch (e) { S.phSizes = null; } }
    if (!S.phSizes || !S.phSizes.m || Math.abs((S.phSizes.w || 0) - innerWidth) > 2) S.phSizes = { w: innerWidth, m: {} };
    return S.phSizes.m;
  }
  function phStore() {
    try { const m = phCache(); const ks = Object.keys(m); for (const k of ks.slice(0, Math.max(0, ks.length - 800))) delete m[k]; localStorage.setItem("yadash_ph_sizes", JSON.stringify(S.phSizes)); } catch (e) { /* no storage: this session only */ }
  }
  function phRect(e) { let r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) { const b = sizedBox(e); if (b) r = b.getBoundingClientRect(); } return r; }   // a hui-card host is display: contents
  function phGridOf(e) {   // the card element's own grid size (not the config's): what the placeholder reports to the sections grid
    const ce = (e && e._element) || e; if (!ce || typeof ce.getGridOptions !== "function" || ce.localName === "hui-card") return null;
    try { const g = ce.getGridOptions(); return g && typeof g === "object" ? JSON.parse(JSON.stringify(g)) : null; } catch (err) { return null; }
  }
  const phOverlayCfg = (c) => c.type === "custom:sonos-loading" || /position\s*:\s*(absolute|fixed)/.test(JSON.stringify([c.style || "", c.card_mod || ""])) || /:host[^{]*\{[^}]*position\s*:\s*(absolute|fixed)/.test(typeof c.styles === "string" ? c.styles : "");   // card styles: only the card's own :host rule (a ::after badge inside a tile is no overlay)   // drawn on top of another card
  function phNote(c, e) {   // one real card's size (by config object and JSON hash); an overlay or a card that takes no room: hidden in edit mode too
    const ce = e._element || (e.localName === "hui-card" ? e.firstElementChild || e : e); let pos = "";
    try { pos = getComputedStyle(ce).position; } catch (err) { /* not an element */ }
    let rec = null; const r = phRect(e);
    if (pos === "absolute" || pos === "fixed") rec = { h: 0, w: 0, hide: true };   // on top of another card (price bars, alert glance, chips, sonos-loading, the fixed top bar): no room of its own
    else if (r.width < 1 || r.height < 1) { if (!ce.getClientRects || !ce.getClientRects().length) return; rec = { h: 0, w: 0, hide: true }; }   // not rendered (a conditional that is off): no size; rendered but empty: none
    if (rec) { (S.phObj = S.phObj || new WeakMap()).set(c, rec); try { phCache()[phHash(JSON.stringify(c))] = rec; } catch (err) { /* odd config */ } return "0"; }
    rec = { h: Math.round(r.height * 10) / 10, w: Math.round(r.width) };
    if (CHIPS_T.has(c.type)) {   // the chips themselves, not the full-width host
      let l = 1e9, rt = -1e9, tp = 1e9, bt = -1e9; walk(e, (m) => { if (m.localName && /-chip$/.test(m.localName)) { const q = m.getBoundingClientRect(); if (q.width >= 1) { l = Math.min(l, q.left); rt = Math.max(rt, q.right); tp = Math.min(tp, q.top); bt = Math.max(bt, q.bottom); } return false; } });
      if (rt > l && rt - l < r.width - 4) { rec.w = Math.round(rt - l); rec.x = Math.round(l - r.left); rec.fit = true; rec.ch = Math.round(bt - tp); rec.y = Math.max(0, Math.round(tp - r.top)); }   // the chips' own box inside the card
    }
    const g = phGridOf(e) || phGridOf(e.firstElementChild); if (g) rec.grid = g;
    if (c.type === "custom:media-carousel") { let car = e._slides ? e : null; if (!car) walk(e, (m) => { if (car) return false; if (m._slides) { car = m; return false; } }); if (car && car._cur >= 0) rec.cur = car._cur; }
    (S.phObj = S.phObj || new WeakMap()).set(c, rec);
    try { phCache()[phHash(JSON.stringify(c))] = rec; } catch (err) { /* odd config */ }
    return rec.h + "x" + rec.w;
  }
  function phMeasure(root) {   // one walk: every real card under root; a stack / pop-up also maps its child configs to its child elements (a card may hold a copy of its config)
    if (!root) return ""; const seen = new Set(); let sig = "";   // measured in this walk (sizes change with the screen: always measured again)
    walk(root, (n) => {
      if (n.nodeType !== 1) return;
      if (n.localName === "yadash-placeholder") return false;
      const c = n.config || n._config; if (!phRealType(c)) return;
      if (phHolds(c)) {
        const kids = n._cards || n._kids, list = c.cards;
        if (Array.isArray(kids) && Array.isArray(list) && kids.length === list.length) list.forEach((x, i) => { if (phRealType(x) && !phHolds(x) && kids[i] && kids[i].getBoundingClientRect && !seen.has(x)) { seen.add(x); sig += phNote(x, kids[i]) + ";"; } });
        return;
      }
      if (!seen.has(c)) { seen.add(c); sig += phNote(c, n) + ";"; }
      return false;   // its inside is the card's own business
    });
    return sig;   // the sizes in page order: equal twice = the cards have settled
  }
  async function phSettle() {   // measure until the sizes stop changing (cards that load late: charts, players): two frames apart, ~1.5 s at most
    const t0 = Date.now(); const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    let a = phMeasure(document.body); await frames(); let b = phMeasure(document.body);
    while (a !== b && Date.now() - t0 < 1500 && S.edit) { await new Promise((r) => setTimeout(r, 300)); a = b; b = phMeasure(document.body); }
  }
  function phGuess(c) {   // no measure (a pop-up not opened since the last session, a new card): grid rows, else a height by type
    const g = c.grid_options || {}; if (typeof g.rows === "number") return g.rows * ROW_PX + (g.rows - 1) * ROW_GAP;
    const t = c.type || "";
    if (t === "heading") return 32;
    if (CHIPS_T.has(t)) return 36;
    if (t === "custom:bubble-card") return c.card_type === "sub-buttons" ? 44 : c.card_layout === "large-2-rows" ? 120 : 56;
    if (t === "entities" || t === "glance") return 56 + 40 * Math.max(1, (c.entities || []).length);
    if (/^(tile|button|entity)$|^custom:(mushroom-[a-z-]+-card|yadash-light-slider|yadash-room-tile)$/.test(t)) return 56 + 48 * ((c.features || []).length);
    if (t === "vertical-stack") return (c.cards || []).reduce((s, x) => s + (x && typeof x === "object" ? phGuess(x) + 8 : 0), 0) || 120;
    return 120;
  }
  function phCard(c, row) {   // a card config -> its placeholder (a container: the same with its cards as placeholders). row: a child of a horizontal stack
    if (!phRealType(c) || Array.isArray(c)) return c;
    if (S.phPending && S.phPending.length && !phHolds(c) && S.phPending.some((x) => same(x, c))) return c;   // just added / edited: real until measured (phPend)
    if (phHolds(c)) {
      const o = { ...c }; if (Array.isArray(c.cards)) o.cards = c.cards.map((x) => phCard(x, c.type === "horizontal-stack")); if (Array.isArray(c.cars)) o.cars = c.cars.map((k) => ({ ...k, cards: (k.cards || []).map((x) => phCard(x)) }));   // the Cars pop-up: each car's cards
      if (c.card && typeof c.card === "object" && !Array.isArray(c.card)) o.card = phCard(c.card, row);
      return o;
    }
    let m = S.phObj && S.phObj.get(c); if (!m) { try { m = phCache()[phHash(JSON.stringify(c))]; } catch (e) { m = null; } }
    const ph = { h: m ? m.h : phGuess(c), w: m ? m.w : 0 }; if (m && m.grid) ph.grid = m.grid;
    if (m ? m.hide : phOverlayCfg(c)) ph.hide = true;
    if (m && m.fit) { ph.fit = true; ph.x = m.x; if (m.ch > 0) { ph.ch = m.ch; ph.y = m.y || 0; } }
    if (c.type === "custom:media-carousel") {   // the slide it showed: its player
      const sl = Array.isArray(c.slides) ? c.slides : []; const s = sl[m && m.cur >= 0 && m.cur < sl.length ? m.cur : 0] || {}; const fc = (s.cards || [])[0];
      ph.option = s.option; ph.player = fc ? firstEntity(fc) : ""; ph.slide = { type: (fc && fc.type) || "", entity: ph.player };
    }
    const o = { type: PH, config: c, ph }; for (const k of PH_LAYOUT) if (c[k] !== undefined) o[k] = c[k];
    return o;
  }
  function phConfig(conf) {
    const o = { ...conf, views: (conf.views || []).map((v, vi) => {
      if (!v || typeof v !== "object" || vi > 0) return v;   // stand-ins on the main Home tab only
      const w = { ...v }; if (Array.isArray(v.cards)) w.cards = v.cards.map((x) => phCard(x));
      const talkRow = (x, i, a) => !!x && CHIPS_T.has(x.type) && (!!a[i + 1] && a[i + 1].type === "custom:tts-pill" || !!a[i - 1] && a[i - 1].type === "custom:tts-pill" && JSON.stringify(x).includes('"#assistant"'));   // the chip beside the talk field, either side: the field reaches into its cell (negative margins), both stay real
      if (Array.isArray(v.sections)) w.sections = v.sections.map((s) => (s && Array.isArray(s.cards) ? { ...s, cards: s.cards.map((x, i, a) => (talkRow(x, i, a) ? x : phCard(x))) } : s));
      return w;
    }) };
    phDone.add(o); return o;
  }
  function lovelacePanel() { let p = null; walk(document.body, (n) => { if (n.tagName === "HA-PANEL-LOVELACE") { p = n; return false; } }); return p; }
  const phOurs = (v) => !!v && !!v.config && Array.isArray(v.config.views) && (!S.info || !v.urlPath || v.urlPath === S.info.url_path);
  function phWrap(v) {
    if (!S.ph || !phOurs(v) || phDone.has(v.config)) return v;
    try { return { ...v, config: phConfig(v.config) }; } catch (e) { console.warn("YADASH edit: placeholders", e); return v; }
  }
  function phHook(panel) {   // wrap the panel's `lovelace` setter (Lit accessor on its prototype); false when HA's panel looks different: real cards then
    if (panel.__yadashPh) return true;
    if (Object.prototype.hasOwnProperty.call(panel, "lovelace")) return false;
    let d = null; for (let p = Object.getPrototypeOf(panel); p && !d; p = Object.getPrototypeOf(p)) d = Object.getOwnPropertyDescriptor(p, "lovelace") || null;
    if (!d || !d.get || !d.set) return false;
    Object.defineProperty(panel, "lovelace", { configurable: true, enumerable: true, get() { return d.get.call(this); }, set(v) { const k = S.edit && panel.isConnected ? phScroll() : null; S.lvSetAt = Date.now(); d.set.call(this, phWrap(v)); if (k && (k.y || k.py)) phRestoreScroll(k); } });   // every new config in edit mode rebuilds the view or pop-up: stay where the user was
    panel.__yadashPh = true; return true;
  }
  function phUnhook(panel) { if (panel && panel.__yadashPh) { delete panel.lovelace; delete panel.__yadashPh; } }
  function popScroller(root) {   // the pop-up's own scroller (the tallest one)
    let best = null, bh = 0; if (root) walk(root, (n) => { if (n.nodeType === 1 && n.scrollHeight > n.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(n).overflowY) && n.clientHeight > bh) { bh = n.clientHeight; best = n; } });
    return best;
  }
  function phScroll() { const h = location.hash || ""; const sc = h.length > 1 ? popScroller(findPopup(h.slice(1))) : null; return { y: scrollY, hash: h, py: sc ? sc.scrollTop : 0 }; }
  function phRestoreScroll(k, ms = 2000) {   // the view is drawn again: back to where it was (a few tries while cards load; a touch or wheel of the user stops it)
    if (!k) return; const t0 = Date.now(); let stop = false; const quit = () => { stop = true; };
    for (const e of ["wheel", "touchstart", "pointerdown", "keydown"]) addEventListener(e, quit, { once: true, capture: true, passive: true });
    const go = () => {
      if (stop || (location.hash || "") !== k.hash) return;
      if (Math.abs(scrollY - k.y) > 2) scrollTo(0, k.y);
      if (k.py) { const sc = popScroller(findPopup(k.hash.slice(1))); if (sc && Math.abs(sc.scrollTop - k.py) > 2) sc.scrollTop = k.py; }
      if (Date.now() - t0 < ms) setTimeout(go, 150);
    };
    requestAnimationFrame(go);
  }
  const phLeft = () => { let f = false; walk(document.body, (n) => { if (f) return false; if (n.localName === "yadash-placeholder") { f = true; return false; } }); return f; };
  // A plain overlay while the view is drawn again (edit start: the swap to placeholders; edit end: the real cards coming back): the user does not
  // watch the layout settle. Opaque, no blur; removed once the page stopped changing for ~300 ms, at the latest after cap ms.
  function busyOn(kind, text, cap) {
    let b = document.querySelector(".hd-busy");
    if (!b) { b = el("div", { class: "hd-busy", role: "status", "aria-live": "polite" }, [el("div", { class: "hd-spin" }), el("span", {}, "")]); document.body.append(b); }
    b.dataset.kind = kind; b.lastChild.textContent = text;
    clearTimeout(S.busyCap); S.busyCap = setTimeout(() => busyOff(kind), cap);
  }
  function busyOff(kind) { const b = document.querySelector(".hd-busy"); if (b && (!kind || b.dataset.kind === kind)) { clearTimeout(S.busyCap); b.remove(); } }
  function settled(cap) {   // resolves when the page height (and an open pop-up's) stayed the same for ~300 ms, or after cap ms
    return new Promise((res) => {
      const t0 = Date.now(); let last = "", since = Date.now();
      const look = () => {
        const h = location.hash || ""; const sc = h.length > 1 ? popScroller(findPopup(h.slice(1))) : null;
        const sig = document.documentElement.scrollHeight + ":" + (sc ? sc.scrollHeight : 0);
        if (sig !== last) { last = sig; since = Date.now(); }
        if (Date.now() - since >= 300 || Date.now() - t0 > cap) { res(); return; }
        setTimeout(look, 100);
      };
      requestAnimationFrame(() => requestAnimationFrame(look));
    });
  }
  addEventListener("pagehide", () => busyOff());
  async function phOn() {   // edit start: measure the real cards (settled), then the view again with placeholders
    if (S.ph || S.phBusy) return;
    const panel = lovelacePanel(); if (!panel || !phOurs(panel.lovelace)) return;
    busyOn("enter", "Preparing the editor…", 2500);
    const hash0 = location.hash.length > 1 ? location.hash : "";   // a pop-up that was open when editing started: the swap below redraws the view and drops it
    S.phBusy = true; try { await phSettle(); phStore(); } catch (e) { console.warn("YADASH edit: measure", e); } finally { S.phBusy = false; }
    if (!S.edit || S.ph || !panel.isConnected) { busyOff("enter"); return; }   // edit mode ended meanwhile
    if (!phHook(panel)) { busyOff("enter"); console.warn("YADASH edit: no placeholders (the dashboard panel looks different), real cards stay"); return; }
    S.ph = true; S.phPanel = panel; S.phReal = panel.lovelace;
    const k = phScroll();
    try { panel.lovelace = panel.lovelace; } catch (e) { console.warn("YADASH edit: placeholders", e); }   // the setter turns it into placeholders
    phRestoreScroll(k);
    settled(1500).then(() => {
      busyOff("enter");
      reopenPop(hash0, () => S.edit);   // open it again, now with its placeholders (no new history entry, no page load)
    });
  }
  function reopenPop(h, still) {   // the view was rebuilt (editing starts or ends): the new pop-up card does not know its #hash is open. Once it exists and is closed, flip the hash for a moment
    if (!h) return;
    const t0 = Date.now();
    const look = () => {
      if (!still() || location.hash !== h || Date.now() - t0 > 4000) return;
      let pc = null; walk(document.body, (n) => { if (pc) return false; if (n.localName !== "popup-card" || !n.isConnected) return; const c = cfgOf(n); if (c && c.hash === h) { pc = n; return false; } });   // the pop-up element itself (its hui-card wrapper has the same config but no _open: that flipped the hash and closed an open pop-up)
      if (!pc) { setTimeout(look, 100); return; }   // not built yet
      if (pc._open) return;   // already showing: leave it alone
      location.replace("#"); setTimeout(() => { if (still() && location.hash === "#") location.replace(h); }, 120);
    };
    setTimeout(look, 50);
  }
  function phOff() {   // edit end: the real cards from a freshly fetched config (soft); a page reload only when they are not back after ~6 s
    if (!S.ph) return;
    S.ph = false; const panel = S.phPanel, real = S.phReal; S.phPanel = S.phReal = null;
    phUnhook(panel);
    const here = !!panel && panel.isConnected && onDashboard(); const k = here ? phScroll() : null;
    const hash1 = location.hash.length > 1 ? location.hash : "";   // a pop-up open while editing ends: the rebuilt view drops it too
    const fallback = () => { try { if (panel && real) panel.lovelace = real; } catch (e) { /* the reload below */ } };
    try { if (panel && typeof panel._fetchConfig === "function") Promise.resolve(panel._fetchConfig(false)).catch(fallback); else fallback(); } catch (e) { fallback(); }
    busyOff("enter");
    if (!here) return;   // left the dashboard: the panel holds the real config again for the next visit
    busyOn("exit", "Updating the dashboard…", 6500);
    const t0 = Date.now();
    const look = () => {
      if (S.edit || S.ph || !onDashboard()) { busyOff("exit"); return; }   // editing again meanwhile, or another page now (Open in Home Assistant): no reload there
      if (phOurs(panel.lovelace) && !phDone.has(panel.lovelace.config) && !phLeft()) { phRestoreScroll(k); settled(Math.max(300, 6000 - (Date.now() - t0))).then(() => { busyOff("exit"); reopenPop(hash1, () => !S.edit); }); return; }
      if (Date.now() - t0 > 6000) { try { sessionStorage.setItem("yadash_scroll", JSON.stringify({ ...k, path: location.pathname, t: Date.now() })); } catch (e) { /* no storage */ } location.reload(); return; }
      setTimeout(look, 500);
    };
    setTimeout(look, 400);
  }
  function phPend(cfg) {   // a card just added or edited: real once after the save, measured in its real place (stable ~300 ms, 1.5 s at most), then a placeholder of that size
    if (!S.ph) return; (S.phPending = S.phPending || []).push(cfg); const t0 = Date.now();
    const drop = () => { S.phPending = (S.phPending || []).filter((x) => x !== cfg); };
    const look = async () => {
      if (!S.ph) { drop(); return; }
      let n = null; walk(document.body, (x) => { if (n) return false; if (x.localName === "hui-card" && x.config && x.config.type !== PH && same(x.config, cfg)) { n = x; return false; } });
      if (!n) { if (Date.now() - t0 < 12000) setTimeout(look, 250); else drop(); return; }
      let last = -1, since = Date.now(); const t1 = Date.now();
      while (Date.now() - t1 < 1500) { await new Promise((r) => setTimeout(r, 100)); const h = Math.round(phRect(n).height); if (h !== last) { last = h; since = Date.now(); } else if (Date.now() - since >= 300) break; }
      drop();
      try { phNote(n.config, n); phStore(); if (n.isConnected && S.ph) n.config = phCard(n.config); } catch (e) { console.warn("YADASH edit: new card size", e); }
      setTimeout(() => S.edit && draw(), 50);
    };
    setTimeout(look, 400);
  }
  // Add / remove a card while editing with placeholders: the change shows at once (optimistic); the refresh after the save draws the pop-up
  // from the new config (placeholders again), which replaces these. A failed save undoes them.
  const phItems = (area) => (S.items || []).map((x) => x.t).filter((t) => t.kind === "custom" && t.node && t.node.isConnected && (area.startsWith("#") ? t.hash === area : t.area === area));
  const PH_BASE = new WeakMap();   // an added card's config: how many cards like it the page showed when it was added
  const phReal = (cfg) => { const u = uidOf(cfg); return (S.items || []).filter((x) => x.t && x.t.node && x.t.node.isConnected && !x.t.node.closest(".hd-new") && uidOf(cfgOf(x.t.node) || {}) === u).length; };   // real cards (not a stand-in) of this kind and entity on the page now
  function phAdded(area, cfg, again) {   // again: a stand-in the page dropped is put back (draw): no scrolling   // also with the real cards on: a stand-in until Done saves the card and the page rebuilds
    if (area === "home" && popupDefinition(cfg)) return null;
    try {
      if (!again && !PH_BASE.has(cfg)) PH_BASE.set(cfg, phReal(cfg));
      const slug = area.startsWith("#") ? area.slice(1) : (location.hash || "").slice(1); const pop = findPopup(slug);
      const last = phItems(area).sort((a, b) => a.index - b.index).pop();
      const host = last ? (last.node.closest(".hd-new") || gridCell(last.node) || last.node) : null;   /* the grid cell, not an element inside it: a heading of yours put the stand-in into its cell */ const pe = pop && (pop._grid ? pop : pop._element || (pop.querySelector && pop.querySelector("popup-card")) || (pop.shadowRoot && pop.shadowRoot.querySelector("popup-card")) || pop);   // the card element may sit in a wrapper (hui-card)
      const homeGrid = () => { if (area !== "home" || host) return null; const hn = (S.items || []).map((x) => x.t).find((t) => t.node && t.node.isConnected && (t.kind === "carousel" || t.kind === "talk" || t.home)); const gc = hn && gridCell(hn.node); return gc ? gc.parentNode : null; };   // Home without a card of its own yet: the Home column is the grid of its top cards
      const grid = host ? host.parentNode : homeGrid() || pe && ((pe._grid && pe._grid.isConnected && pe._grid) || (pe.shadowRoot && pe.shadowRoot.querySelector(".grid")) || pe._grid); if (!grid) { addMark("no grid: pop " + !!pop + " pe " + (pe && pe.localName) + " _grid " + !!(pe && pe._grid) + " last " + !!last + " area " + area);
        if (again) return null;   // a dialog is still open over the page (its items are not drawn then): the next draw, once it is closed, puts the stand-in in
        (S.addedPh = S.addedPh || []).push({ wrap: { isConnected: false, remove() {} }, area, cfg }); requestAnimationFrame(() => setTimeout(() => { if (S.edit) draw(); }, 60));
        return () => { for (const x of (S.addedPh || []).filter((x) => x.cfg === cfg)) x.wrap.remove(); S.addedPh = (S.addedPh || []).filter((x) => x.cfg !== cfg); }; }
      const g = cfg.grid_options || {}; const rm = area !== "home" && !area.startsWith("#") ? Object.values((S.info && S.info.rooms) || {}).find((r) => r.area_id === area) : null;
      const cols = rm && cfg.type !== "heading" ? ownCols(rm, cfg) : g.columns === undefined ? (area === "home" && !["heading", "custom:camera-snapshot-card"].includes(cfg.type) ? 6 : 12) : g.columns === "full" ? 12 : Math.max(1, Math.min(12, parseInt(g.columns, 10) || 12));
      // Home: an added card without its own size gets 6 columns in the generator (a heading 12), so its stand-in has that width too. A room pop-up: one cell of its tile grid (Pop-up columns), as the generator draws it
      const tr = (getComputedStyle(grid).gridTemplateColumns || "").split(" ").length, span = !rm ? "span " + cols : cols >= 12 ? "1 / -1" : tr >= 12 ? "span " + cols : "span " + Math.max(1, Math.round(cols * tr / 12));   // the grid it goes into: the pop-up's own 12 columns, or a tile grid of the room (2-4 columns)
      const ph = { h: cfg.type === "tile" || (cfg.type === "custom:yadash-entity" && cols < 12) ? 56 : phGuess(cfg), w: 0, note: "Adding…" };   // a stand-in until the saved card is measured in its real place; an entity in a cell is a one-row tile (no controls)
      const n = document.createElement("yadash-placeholder"); n.setConfig({ type: PH, config: cfg, ph }); n.hass = hass();
      const wrap = el("div", { class: "hd-new", style: `grid-column:${span}` }, n);
      if (area === "home") {   // after the last card of the Home column, before the pop-up rows at its end
        const isPop = (k) => { const c = cfgOf(k) || {}; return c.type === "custom:popup-card" || c.card_type === "pop-up"; }, kids = [...grid.children].filter((k) => k !== wrap);
        let at = null; for (let i = kids.length - 1; i >= 0; i--) if (!isPop(kids[i]) && kids[i].getBoundingClientRect().height > 1) { at = kids[i]; break; }
        const own = (S.items || []).map((x) => x.t).filter((t) => t.home && t.index !== undefined && t.node && t.node.isConnected && !t.node.closest(".hd-new")).sort((p, q) => p.index - q.index).pop(), oc = own && gridCell(own.node);   // the saved list gets the card at its end: after your last own card (in a group of yours: inside that group)
        if (oc && oc.parentNode === grid) at = oc;
        const ends = kids.filter(isGroupEnd), endC = ends.length && oc && oc.parentNode === grid && (ends[ends.length - 1].compareDocumentPosition(oc) & 2) ? ends[ends.length - 1] : null;   // the last own card is in a group of yours: the new card goes at that group's end (after all its cards, also generated ones moved in), before its end card
        if (endC) endC.before(wrap); else if (host) grid.insertBefore(wrap, host.nextSibling); else if (at) at.after(wrap); else grid.append(wrap);
      } else if (host && host.nextSibling) grid.insertBefore(wrap, host.nextSibling);
      else if (host || area.startsWith("#") || area === "home") grid.append(wrap);
      else {   // a room pop-up without own cards: the generator puts an added card into the 'Devices' section (a camera card: 'Cameras'), right after the lights block
        const cam = /camera/.test(String(cfg.type || "")) || String(cfg.entity || "").startsWith("camera."), lab = cam ? "Cameras" : "Devices";
        const kids = [...grid.children], isH = (k) => { const c = cfgOf(k); return (c && c.type === "heading") || /heading/.test(k.localName || ""); };
        const hText = (k) => { const c = cfgOf(k) || {}; return String(c.heading || c.title || k.textContent || "").trim(); };
        const dv = kids.findIndex((k) => isH(k) && (cam ? /^cameras?$/i : /^devices$/i).test(hText(k)));
        const dv2 = cam && dv < 0 ? kids.findIndex((k) => isH(k) && /^devices$/i.test(hText(k))) : -1;   // no Cameras section: it comes right after the devices (as the generator orders the parts)
        if (dv >= 0 && kids[dv + 1]) kids[dv + 1].after(wrap);   // the Devices (Cameras) grid is there: the card joins it
        else if (dv2 >= 0 && kids[dv2 + 1]) { wrap.prepend(el("div", { style: "height:24px;margin-bottom:8px;font:600 14px/24px sans-serif;opacity:.7;padding-left:4px" }, lab)); kids[dv2 + 1].after(wrap); }
        else {   // no Devices section yet: the real card comes with a heading of its own (24 px + 8 px gap), so the stand-in carries the space
          wrap.prepend(el("div", { style: "height:24px;margin-bottom:8px;font:600 14px/24px sans-serif;opacity:.7;padding-left:4px" }, lab));
          const hs = kids.map((k, i) => (isH(k) ? i : -1)).filter((i) => i >= 0), at = hs.find((i) => !/^lights?$/i.test(hText(kids[i])));   // before the first section that is not the lights block: never inside a group frame
          if (at !== undefined) kids[at].before(wrap); else grid.append(wrap);
        }   // else after the first section (the lights block)
      }
      requestAnimationFrame(() => setTimeout(() => { if (S.edit) { draw(); addMark("outline and x drawn"); } }, 60));   // after the first paint: the dialog is gone and the placeholder is there before the page walk runs
      (S.addedPh = S.addedPh || []).push({ wrap, area, cfg });   // remembered: draw() puts it back when a page refresh drops it (a draft card has no real card until Done)
      if (!again) try { wrap.style.scrollMarginBottom = "120px"; wrap.style.scrollMarginTop = "70px"; wrap.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (e) { /* older browsers */ }   // a long pop-up: the new card is at its end
      return () => { S.addedPh = (S.addedPh || []).filter((x) => x.wrap !== wrap); wrap.remove(); };
    } catch (e) { console.warn("YADASH edit: new card placeholder", e); return null; }
  }
  function phRemoved(area, index) {
    if (!S.ph) return null;
    const t = phItems(area).find((x) => x.index === index); if (!t) return null;
    const n = t.node, d = n.style.getPropertyValue("display"); n.style.setProperty("display", "none");
    setTimeout(() => S.edit && draw(), 50);
    return () => { if (d) n.style.setProperty("display", d); else n.style.removeProperty("display"); };
  }
  try {   // after the last-resort reload: back to the place on the page
    const k = JSON.parse(sessionStorage.getItem("yadash_scroll") || "null"); sessionStorage.removeItem("yadash_scroll");
    if (k && Date.now() - k.t < 30000 && k.path === location.pathname) setTimeout(() => phRestoreScroll(k, 6000), 800);
  } catch (e) { /* no storage */ }
  window.addEventListener("hashchange", () => {   // a pop-up opened outside edit mode: its real cards measured once (sizes for the next edit session)
    if (S.edit || !S.info) return; const h = location.hash || ""; if (h.length < 2) return;
    setTimeout(() => { if (!S.edit && location.hash === h && (openRoom() || openPop())) { try { phMeasure(findPopup(h.slice(1))); phStore(); } catch (e) { /* sizes are a nicety */ } } }, 1500);
  });

  // A #room-X in the URL whose room is hidden (its group or switch is off) has no pop-up in the page: back to the plain home, so nothing acts on a pop-up that is not open.
  function dropGhostRoom(tries) {
    const h = location.hash || ""; if (!/^#room-/.test(h) || !S.info || !onDashboard()) return;
    let rooms = 0, mine = false; walk(document.body, (n) => { const c = cfgOf(n); if (c && c.type === "custom:popup-card" && /^#room-/.test(c.hash || "")) { rooms++; if (c.hash === h) { mine = true; return false; } } });
    if (mine) return;
    if (rooms) { history.replaceState(history.state, "", location.pathname + location.search); window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: true } })); cogSoon(80, "ghost-room"); }
    else if (tries > 0) setTimeout(() => dropGhostRoom(tries - 1), 1000);   // the page is not built yet
  }
  window.addEventListener("hashchange", () => setTimeout(() => dropGhostRoom(0), 600));
  info().then(() => dropGhostRoom(8));

  // ---------- page refresh after a change ----------
  // After a save the integration regenerates the dashboard and HA fires lovelace_updated: the page then fetches the new config (no page reload).
  // The subscription is made when edit mode starts (and before each save), so the event of the first save is not missed.
  function watchUpdates() {
    const h = hass(); if (S.unsub || S.subbing || !h) return S.subbing || Promise.resolve();
    S.subbing = h.connection.subscribeEvents((ev) => {
      if (ev && ev.data && S.info && ev.data.url_path && ev.data.url_path !== S.info.url_path) return;
      S.updAt = Date.now();
      const w = S.waiters || []; S.waiters = []; for (const f of w) f(true);
    }, "lovelace_updated").then((u) => { S.unsub = u; }).catch(() => {}).finally(() => { S.subbing = null; });
    S.sameSub = S.sameSub || h.connection.subscribeEvents((ev) => {   // the regeneration left the dashboard the same: no lovelace_updated follows, so the waiters end now ("same": nothing to fetch) and not after 12 s
      if (ev && ev.data && S.info && ev.data.url_path && ev.data.url_path !== S.info.url_path) return;
      const w = S.waiters || []; S.waiters = []; for (const f of w) f("same");
    }, "yadash_dashboard_unchanged").catch(() => null);   // a user who is no administrator cannot subscribe to it: the 12 s timeout stays the fallback
    return S.subbing;
  }
  function nextUpdate(ms = 12000) {   // resolves at the next lovelace_updated of this dashboard (true), or after ms (false)
    return new Promise((res) => { const f = (v) => { clearTimeout(t); res(v); }; const t = setTimeout(() => { S.waiters = (S.waiters || []).filter((x) => x !== f); res(false); }, ms); (S.waiters = S.waiters || []).push(f); });
  }
  function refetch() {
    let panel = null;
    walk(document.body, (n) => { if (n.tagName === "HA-PANEL-LOVELACE") { panel = n; return false; } });
    if (panel && typeof panel._fetchConfig === "function") {   // no panel (another page): nothing to refresh
      const k = S.ph ? phScroll() : null; const p = Promise.resolve(panel._fetchConfig(false));   // placeholders: the setter turns the new config into placeholders again
      if (k) p.then(() => phRestoreScroll(k), () => {});
      return p.catch(() => {});
    }
    return Promise.resolve();
  }
  function refreshSoon(pending) {   // the 4 x 500 ms quiet wait is skipped when the update is the one of our last write (no earlier write pending, it came after that write's reply)   // pending: a nextUpdate() taken before the save call (an event that comes before the call returns still counts)
    watchUpdates();
    const p = (pending || nextUpdate()).then(async (got) => { if (got === true && (S.wBusy !== false || (S.updAt || 0) < (S.wAt || 0))) for (let k = 0; k < 4; k++) { if (!(await nextUpdate(500))) break; } return got; });   // a coalesced older regeneration may come first: refetch only once the updates stop
    return p.then((got) => got === "same" ? false : new Promise((r) => setTimeout(r, 120)).then(() => (S.lvSetAt || 0) > (S.updAt || 0) ? null : refetch()).then(() => { if (!room0()) info(true).then(() => S.edit && !G && draw()); return got; }));   // the Home screen: new units (added cards) need the new info   // resolves once the new config is fetched and set   // HA's own panel fetched the new config after the last update already (lovelace set after it): a second fetch would rebuild the view and pop-up again (flicker)
  }

  // ---------- page watcher ----------
  async function check() {
    const path = location.pathname;
    const inf = await info(path !== S.lastPath); S.lastPath = path;
    const show = !!inf && onDashboard() && inf.can_edit !== false; escGuard(show);   // can_edit false: only administrators can edit (YADASH settings)
    const cog = document.querySelector(".hd-cog");
    if (!otherTab()) S.tabLeaveFailed = false;
    if (show && otherTab() && S.edit && !S.tabLeave && !S.tabLeaveFailed) {   // New a: you went from Home to another view tab while editing: edit mode ends there. A draft is saved as with Done (its Undo shows), so no move is lost unseen
      S.tabLeave = true; (dr().length ? doneEdit() : Promise.resolve(setEdit(false))).catch((e) => console.warn("YADASH edit: leave on tab change", e)).finally(() => { S.tabLeave = false; S.tabLeaveFailed = !!S.edit; if (!S.edit) check(); }); return; }
    if (show && otherTab() && !S.edit) { if (cog) cog.style.display = "none"; const z = document.querySelector(".hd-cog-zone"); if (z) z.style.display = "none"; }   // the other view tabs (Lights, ...): no gear, no edit mode there
    else if (show) { const c0 = ensureUi(); const d0 = S.edit ? "none" : ""; if (c0.style.display !== d0) cogLog("check(): display '" + c0.style.display + "' -> '" + d0 + "'"); c0.style.display = d0; cogApply(c0, "check()"); const z = document.querySelector(".hd-cog-zone"); if (z) z.style.display = S.edit ? "none" : ""; }   // in edit mode the bar has Done: no cog
    else if (cog) { if (cog.style.display !== "none") cogLog("check(): hidden (not on a dashboard)"); cog.style.display = "none"; const z = document.querySelector(".hd-cog-zone"); if (z) z.style.display = "none"; }
    if (!show && S.edit && inf) leaveEdit(false);   // only when the info really says this is no managed dashboard
    if (show && !otherTab() && /[?&]edit=1\b/.test(location.search)) {   // the "Edit the dashboard" link in Configure
      history.replaceState(history.state, "", location.pathname + location.hash);
      if (!S.edit) setEdit(true);
    }
  }
  window.addEventListener("location-changed", check);
  window.addEventListener("popstate", check);
  const redraw = (e) => { if (!S.edit) return; if (e && e.type === "popstate" && Date.now() - (S.ownPop || 0) < 1500) return;   // our own history.back() after a dialog closes is no page change: no clear and full redraw (it froze Safari 1-2 s after Add)
     S.items = []; S.layer && S.layer.replaceChildren(); draw(); clearTimeout(S.hashT); S.hashT = setTimeout(() => S.edit && draw(), 450); };   // no stale outlines after a pop-up opens or closes
  window.addEventListener("hashchange", redraw); window.addEventListener("popstate", redraw); window.addEventListener("location-changed", redraw);
  window.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); if (S.dialog) closeDialog(); else if (S.edit) leaveEdit(true); } });
  // Esc must not make Safari leave full screen: while a managed dashboard shows, its default action is cancelled last (bubble phase, so every handler above ran first); Safari may still ignore this
  const escStop = (e) => { if (e.key === "Escape") e.preventDefault(); };
  function escGuard(on) { if (!!S.escOn === !!on) return; S.escOn = !!on; for (const t of ["keydown", "keyup"]) window[on ? "addEventListener" : "removeEventListener"](t, escStop, false); }
  setInterval(() => { if (!document.hidden && (S.edit || !document.querySelector(".hd-cog"))) check(); }, 3000);   // only while editing (leaves-the-dashboard watch) or until the cog first exists; navigation fires location-changed
  setTimeout(check, 1500);
  window.__yadashEditApi = { state: S, undoToast, targetAt, fromEvent, targets, setEdit, same, homeSection, gesture: () => G, topCards, uidOf, findPopup, dragInfo, groupOf, BUILTIN, cfgOf };   // for tests
})();

// "Entity" in Add card: one entity that YADASH turns into its default card (the same card a room shows for it) when the dashboard is built.
// Until then (a draft in edit mode) it shows as a plain tile.
(() => {
  if (customElements.get("yadash-entity")) return;
  class YadashEntityEditor extends HTMLElement {
    setConfig(c) { this._c = { ...c }; this._draw(); }
    set hass(h) { this._h = h; if (this._p) this._p.hass = h; else this._draw(); }
    _draw() {
      if (!this._h || !this._c) return;
      if (!this._p) { this._p = document.createElement("ha-entity-picker"); this._p.label = "Entity"; this._p.addEventListener("value-changed", (e) => { this._c = { ...this._c, entity: e.detail.value }; this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._c }, bubbles: true, composed: true })); }); this.append(this._p); }
      this._p.hass = this._h; this._p.value = this._c.entity || "";
    }
  }
  customElements.define("yadash-entity-editor", YadashEntityEditor);
  class YadashEntity extends HTMLElement {
    static getConfigElement() { return document.createElement("yadash-entity-editor"); }
    static getStubConfig() { return { type: "custom:yadash-entity", entity: "" }; }
    setConfig(c) { this._c = c; this._t = null; this._draw(); }
    set hass(h) { this._h = h; this._draw(); }
    async _draw() {
      if (!this._h || !this._c) return;
      if (!this._t) { const hp = await window.loadCardHelpers(); this._t = hp.createCardElement({ type: "tile", entity: this._c.entity || "sun.sun" }); this.replaceChildren(this._t); }
      this._t.hass = this._h;
    }
    getCardSize() { return 1; }
    getGridOptions() { return { columns: 6, rows: 1 }; }
  }
  customElements.define("yadash-entity", YadashEntity);
})();
