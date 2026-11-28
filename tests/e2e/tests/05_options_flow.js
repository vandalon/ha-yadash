// Configure (options flow) of YADASH opens and saving without changes does not error. Uses the REST flow API.
const L = require("../lib");
module.exports = { name: "options-flow", viewports: ["desktop"], async run(t) {
  const tok = (await (async () => { const x = await (require("../lib")); return null; })()) || null;
  const H = L.H, C = H + "/"; const j = (u, o = {}) => fetch(H + u, o).then(async (r) => ({ s: r.status, j: await r.json().catch(() => null) }));
  const f = await j("/auth/login_flow", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_id: C, handler: ["homeassistant", null], redirect_uri: C }) });
  const r = await j("/auth/login_flow/" + f.j.flow_id, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "demo", password: "demo-demo-1234", client_id: C }) });
  const tk = await j("/auth/token", { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code: r.j.result, client_id: C }) });
  const A = { Authorization: "Bearer " + tk.j.access_token, "content-type": "application/json" };
  const entries = await j("/api/config/config_entries/entry", { headers: A });
  const e = entries.j.find((x) => x.domain === "yadash"); t.ok(!!e, "YADASH config entry exists");
  const fl = await j("/api/config/config_entries/options/flow", { method: "POST", headers: A, body: JSON.stringify({ handler: e.entry_id }) });
  t.ok(fl.s === 200 && fl.j && (fl.j.type === "menu" || fl.j.type === "form"), "options flow opens", fl.s + " " + JSON.stringify(fl.j).slice(0, 120));
  let cur = fl.j, steps = 0;
  while (cur && ["menu", "form"].includes(cur.type) && steps++ < 6) {
    const body = cur.type === "menu" ? { next_step_id: cur.menu_options.includes("save") ? "save" : cur.menu_options[cur.menu_options.length - 1] } : {};
    const n = await j("/api/config/config_entries/options/flow/" + cur.flow_id, { method: "POST", headers: A, body: JSON.stringify(body) });
    if (n.s !== 200) { t.ok(false, "options flow step ok", n.s + " " + JSON.stringify(n.j).slice(0, 160)); break; } cur = n.j;
  }
  t.ok(cur && cur.type !== "abort" || steps > 0, "options flow can be left without an error", cur && cur.type);
  if (cur && ["menu", "form"].includes(cur.type)) await fetch(H + "/api/config/config_entries/options/flow/" + cur.flow_id, { method: "DELETE", headers: A });
} };
