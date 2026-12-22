// The setup wizard applies the system default once. Later regeneration preserves the user's choice.
const L = require("../lib");
const get = async (h) => ((await h.call("frontend/get_system_data", { key: "core" })).value) || {};
module.exports = { name: "default-panel", viewports: ["desktop"], async run(t) {
  const h = await L.ha();
  const was = await get(h);
  const set = (panel) => h.call("frontend/set_system_data", { key: "core", value: { ...was, default_panel: panel } });
  const post = (url, body) => h.api(url, { method: "POST", body: JSON.stringify(body) });
  const options = "/api/config/config_entries/options/flow";
  let flow;
  try {
    const { url_path: url } = await h.call("yadash/edit/info");
    const { j: entries } = await h.api("/api/config/config_entries/entry");
    const entry = entries.find((item) => item.domain === "yadash");
    const other = url === "energy" ? "lovelace" : "energy";
    await set(other);
    flow = (await post(options, { handler: entry.entry_id })).j;
    for (let step = 0; step < 8 && ["menu", "form"].includes(flow?.type); step++) {
      let body;
      if (flow.step_id === "init") body = { next_step_id: "wizard" };
      else if (flow.step_id === "default_dashboard") body = { make_default: true };
      else if (flow.step_id === "cards_pick") body = { cards: [] };
      else if (["wiz_basics", "wiz_weather", "wiz_media", "wiz_summary"].includes(flow.step_id)) {
        body = Object.fromEntries((flow.data_schema || []).flatMap((field) => {
          const value = field.description?.suggested_value ?? field.default;
          return value == null ? [] : [[field.name, value]];
        }));
      } else break;
      const next = await post(options + "/" + flow.flow_id, body);
      if (next.s !== 200 || next.j?.errors && Object.keys(next.j.errors).length) {
        throw new Error("Wizard step failed: " + flow.step_id + " (" + next.s + ") " + JSON.stringify(next.j?.errors));
      }
      flow = next.j;
    }
    t.ok(flow?.type === "create_entry", "setup wizard saves the default dashboard choice", flow?.step_id);
    for (let probe = 0; probe < 30 && (await get(h)).default_panel !== url; probe++) await L.sleep(1000);
    t.ok((await get(h)).default_panel === url, "the native Home Assistant default points to YADASH", JSON.stringify(await get(h)));
    await set(other);
    const regenerated = await post("/api/services/yadash/regenerate", {});
    t.ok(regenerated.s === 200 && (await get(h)).default_panel === other,
      "regeneration preserves a later default dashboard choice", JSON.stringify(await get(h)));
  } finally {
    if (["menu", "form"].includes(flow?.type)) await h.api(options + "/" + flow.flow_id, { method: "DELETE" });
    await h.call("frontend/set_system_data", { key: "core", value: was }).catch(() => {});
    h.close();
  }
} };
