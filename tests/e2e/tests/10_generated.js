// Checks on the generated dashboard config and the integration state (no browser): vacuum + charger plugs, appliances, short climate tiles, Repairs, empty Top bar.
const L = require("../lib");
const walk = (x, f, path = []) => { if (Array.isArray(x)) x.forEach((v, i) => walk(v, f, path.concat(i))); else if (x && typeof x === "object") { f(x, path); for (const k of Object.keys(x)) walk(x[k], f, path.concat(k)); } };
module.exports = { name: "generated", viewports: ["desktop"], async run(t) {
  const h = await L.ha();
  try {
    const cfg = await h.call("lovelace/config", { url_path: "home-dashboard" }); const js = JSON.stringify(cfg);
    t.ok(/vacuum\.robot_vacuum/.test(js), "the robot vacuum is on the dashboard");
    const appl = []; walk(cfg, (o, path) => { if (o.type === "heading" && o.heading === "Appliances") appl.push(path); });
    const apps = []; for (const pth of appl) { const arr = pth.slice(0, -1).reduce((x, k) => x[k], cfg); const next = arr[+pth[pth.length - 1] + 1]; if (next) apps.push(JSON.stringify(next)); }
    t.ok(apps.length > 0, "the Appliances section exists");
    t.ok(!apps.some((a) => /vacuum_charger_plug|plug_3/.test(a)), "the vacuum's charger plug and a neutral plug are not appliances", (apps.join("").match(/vacuum_charger_plug\w*|plug_3\w*/) || [""])[0]);
    t.ok(/washing_machine_power/.test(js), "a real washing machine (power sensor) is an appliance");
    const bad = []; const narrow = (o, inh) => {   // a card in a vertical stack is as wide as the stack (as engine/generator.py strip_short_tile_features): a tile of 6 in a full-row stack is wide
      if (Array.isArray(o)) return o.forEach((x) => narrow(x, inh)); if (!o || typeof o !== "object") return;
      const own = o.grid_options?.columns, c = typeof inh === "number" ? inh : own, e = o.entity || "";
      if (/^climate\./.test(e) && o.type === "tile" && Array.isArray(o.features) && o.features.some((f) => /hvac|target-temp|climate/.test(JSON.stringify(f))) && typeof c === "number" && c < 12) bad.push(e + " (" + c + " columns)");
      for (const [k, v] of Object.entries(o)) narrow(v, o.type === "vertical-stack" && k === "cards" && typeof c === "number" ? c : undefined); };
    narrow(cfg);
    t.ok(bad.length === 0, "tiles narrower than the row have no climate controls", bad.join(", "));
    const hv = []; walk(cfg, (o) => { if (o.type === "tile" && o.entity === "climate.hvac" && (o.tap_action || {}).navigation_path === "#hvac") hv.push(o);   /* the main screen tile (it opens the Hvac pop-up) */ });
    t.ok(hv.length > 0 && hv.every((o) => o.icon === "mdi:power" && (o.icon_tap_action || {}).action === "toggle" && !JSON.stringify(o.features || []).includes("climate-hvac-modes")),
      "the Hvac tile is as the HeatPump one: a power icon (toggle), - and + when wide, no row of mode buttons", JSON.stringify(hv.map((o) => [o.icon, o.features])));
    const noIcon = []; walk(cfg, (o) => { if (o.type === "custom:bubble-card" && o.card_type === "button" && /^switch\./.test(o.entity || "") && !o.icon) noIcon.push(o.entity); });
    t.ok(noIcon.length === 0, "every Bubble switch button has an icon (incl. plugs with a power sensor)", noIcon.join(", "));
    t.ok(/switch\.vacuum_charger_plug/.test(js), "the demo plugs are in the room pop-up Switches section");
    const iss = (await h.call("repairs/list_issues")).issues || [];
    const miss = iss.filter((i) => i.domain === "yadash" && /card/i.test(i.issue_id)); const low = js.toLowerCase();
    // Repairs names the integrations, while the dashboard uses their touchpad card types.
    const remoteTypes = { apple_tv_remote: "custom:atv-touchpad", webos_pointer: "custom:yadash-webos-touchpad" };
    const usedTypes = new Set(); walk(cfg, (card) => { if (typeof card.type === "string") usedTypes.add(card.type); });
    const unused = miss.flatMap((i) => String((i.translation_placeholders || {}).list || "").split(/,\s*/))
      .filter((name) => name && (remoteTypes[name] ? !usedTypes.has(remoteTypes[name])
        : !low.includes(name.toLowerCase().replace(/ card$/, "").replace(/\s+/g, ""))));
    t.ok(unused.length === 0, "Repairs 'cards not set up' lists only cards the dashboard uses", unused.join(", "));
    const o = (await h.call("yadash/edit/options/get")).options;
    t.ok(!(o.general && o.general.chips && o.general.chips.length), "the Top bar is empty by default (no stored chips)", JSON.stringify((o.general || {}).chips));
  } finally { h.close(); }
} };
