// Phase C: option permutations. Each permutation changes ONE option (or one group of rooms), regenerates the dashboard and checks it:
// regenerate answers 200, the HA log has no new ERROR/WARNING from our components, the main view and one pop-up load with no error cards and no uncaught page errors.
// Between permutations the stored options go back to what they were (yadash/edit/restore). Options are patched sparsely, as the editor stores them.
const { execSync } = require("child_process"); const path = require("path"); const L = require("../lib"); const S = require("./scan");
const NAME = (process.env.YADASH_INSTANCE ? "yadash-demo-" + process.env.YADASH_INSTANCE : "yadash-demo");
const sh = (c) => execSync(c, { stdio: ["ignore", "pipe", "pipe"], timeout: 120000 }).toString();
const OURS = "custom_components\\.(yadash|media_carousel|popup_card|sonos_cards|tts_pill|tv_remote|weather_cards|alert_glance|chat_assistant|vacuum_tools|apple_tv_remote|card_styles|glass_theme)";
const FLIPS = { detect_appliances: false, autohide_header: true, strip_area_names: false, haptics: false, slider_guard: false, lazy_load: false, resume_blur: false, warmup: false, esc_close: false,
  chip_placement: false, two_finger_volume: true, device_location: true, use_existing_helpers: true, max_columns: [1, 3, 4], tile_columns: [3, 9, 12], room_popup_width: ["1 column", "2 columns"], dial_turn: [90, 360] };
const ROOM_FLIPS = { color_popup: false, graphs: false, always: true, show_tts: false, tile_alert: false, alert_players: true, dial: false, popup_columns: ["1", "4"], popup_width: ["1 column", "2 columns"], hidden: true };
const HOME_HIDE = ["people", "weather", "cameras", "vacuum", "talk", "climate", "outside", "power", "ev", "locks", "alarm"];
const clone = (x) => JSON.parse(JSON.stringify(x));

module.exports = async function permutations(C) {
  const { b, F, dir, left } = C; const add = (f) => F.add({ where: "options", ...f });
  let ha = await L.ha(); const base = (await ha.call("yadash/edit/options/get")).options; const areas = (await ha.call("config/area_registry/list")).map((a) => a.area_id);
  const list = [];
  for (const [k, v] of Object.entries(FLIPS)) for (const x of Array.isArray(v) ? v : [v]) list.push({ name: `general.${k}=${x}`, patch: (o) => { o.general = { ...(o.general || {}), [k]: x }; } });
  for (const [k, v] of Object.entries(ROOM_FLIPS)) for (const x of Array.isArray(v) ? v : [v]) list.push({ name: `rooms(all).${k}=${x}`, patch: (o) => { o.rooms = o.rooms || {}; for (const a of areas) o.rooms[a] = { ...(o.rooms[a] || {}), [k]: x }; } });
  for (const k of HOME_HIDE) list.push({ name: `home.hidden+=${k}`, patch: (o) => { o.home = { ...(o.home || {}), hidden: [k] }; } });
  list.push({ name: "everything off", patch: (o) => { o.general = { ...(o.general || {}), ...Object.fromEntries(Object.entries(FLIPS).filter(([, v]) => typeof v === "boolean").map(([k, v]) => [k, v])) }; o.home = { ...(o.home || {}), hidden: HOME_HIDE }; } });
  const only = (C.only || "").split(",").filter(Boolean); console.log(`phase C: ${list.length} permutations`);
  const put = async (o) => { const cur = (await ha.call("yadash/edit/options/get")).options; await ha.call("yadash/edit/restore", { options: o, ...(cur ? {} : {}) }); };
  let n = 0;
  const shard = (process.env.YADASH_SHARD || "0/1").split("/").map(Number); let idx = -1;
  for (const p of list) {
    if (!(only.length && !only.some((x) => p.name.includes(x)))) { idx++; if (idx % shard[1] !== shard[0]) continue; }
    if (only.length && !only.some((x) => p.name.includes(x))) continue; if (left() < 120000) { console.log("out of time before " + p.name); break; }
    n++; const t0 = new Date().toISOString(); const steps = "set option " + p.name + ", run yadash.regenerate, open the dashboard";
    try {
      const o = clone(base); p.patch(o); await put(o);
      const r = await ha.api("/api/services/yadash/regenerate", { method: "POST", body: "{}" });
      if (r.s !== 200) add({ sev: "high", type: "options", title: "regenerate fails with " + p.name, steps, evidence: "HTTP " + r.s + " " + JSON.stringify(r.j).slice(0, 200) });
      await L.sleep(4000);
      const s = await L.session(b, "desktop"); await L.openDash(s);
      const errs = await L.cardErrors(s.page);
      for (const e of errs) add({ sev: "high", type: "options", title: `Error card with ${p.name}: ${e.slice(0, 80)}`, steps, evidence: e });
      for (const e of s.log.pageerrors) add({ sev: "high", type: "options", title: `Uncaught page error with ${p.name}: ${e.slice(0, 80)}`, steps, evidence: e });
      for (const t of await S.textIssues(s.page)) add({ sev: "med", type: "options", title: `Raw text '${t.match}' with ${p.name}`, steps, evidence: t.text.slice(0, 160) });
      await s.ctx.close();
      let log = ""; try { log = sh(`docker logs --since ${t0} ${NAME} 2>&1 | grep -E "${OURS}" | grep -E "ERROR|Traceback|WARNING" | head -6`); } catch (e) { /* none */ }
      for (const l of log.split("\n").filter(Boolean)) add({ sev: /ERROR|Traceback/.test(l) ? "high" : "low", type: "ha-log", title: `HA log with ${p.name}: ` + l.replace(/^\S+ \S+ /, "").slice(0, 100), steps, evidence: l.slice(0, 300) });
    } catch (e) { add({ sev: "med", type: "options", title: "Permutation crashed: " + p.name, steps, evidence: String(e).slice(0, 300) }); try { ha.close(); ha = await L.ha(); } catch (e2) { /* next one retries */ } }
  }
  try { await ha.call("yadash/edit/restore", { options: base }); await ha.api("/api/services/yadash/regenerate", { method: "POST", body: "{}" }); } catch (e) { /* best effort */ }
  ha.close(); console.log(`phase C: ${n} permutations run`);
};
