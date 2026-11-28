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
    const bad = []; walk(cfg, (o) => { const e = o.entity || ""; if (/^climate\./.test(e) && o.type === "tile" && Array.isArray(o.features) && o.features.some((f) => /hvac|target-temp|climate/.test(JSON.stringify(f)))) { const c = o.grid_options?.columns; if (c !== undefined && c !== "full" && c < 12) bad.push(e + " (" + c + " columns)"); } });
    t.ok(bad.length === 0, "tiles narrower than the row have no climate mode buttons", bad.join(", "));
    const noIcon = []; walk(cfg, (o) => { if (/mushroom-template-card/.test(o.type || "") && /^switch\./.test(o.entity || "") && !o.icon) noIcon.push(o.entity); });
    t.ok(noIcon.length === 0, "every switch button built as a template card has an icon (incl. plugs with a power sensor)", noIcon.join(", "));
    t.ok(/switch\.vacuum_charger_plug/.test(js), "the demo plugs are in the room pop-up Switches section");
    const iss = (await h.call("repairs/list_issues")).issues || [];
    const miss = iss.filter((i) => i.domain === "yadash" && /card/i.test(i.issue_id)); const low = js.toLowerCase();
    const unused = miss.flatMap((i) => String((i.translation_placeholders || {}).list || "").split(/,\s*/)).filter((n) => n && !low.includes(n.toLowerCase().replace(/ card$/, "").replace(/\s+/g, "")));
    t.ok(unused.length === 0, "Repairs 'cards not set up' lists only cards the dashboard uses", unused.join(", "));
    const o = (await h.call("yadash/edit/options/get")).options;
    t.ok(!(o.general && o.general.chips && o.general.chips.length), "the Top bar is empty by default (no stored chips)", JSON.stringify((o.general || {}).chips));
  } finally { h.close(); }
} };
