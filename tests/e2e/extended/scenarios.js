// Phase D: scenario variants of the HA set-up. Each starts from reset.sh, changes the demo, regenerates, crawls (smoke) and checks scenario-specific facts.
const path = require("path"), { execSync } = require("child_process"); const L = require("../lib"); const crawl = require("./crawl");
const DEMO = path.join(__dirname, "..", "demo"); const sh = (c) => execSync(c, { cwd: DEMO, stdio: ["ignore", "pipe", "pipe"], timeout: 300000 }).toString();
const regen = (ha) => ha.api("/api/services/yadash/regenerate", { method: "POST", body: "{}" });
const NAME = (process.env.YADASH_INSTANCE ? "yadash-demo-" + process.env.YADASH_INSTANCE : "yadash-demo");
const restart = () => { sh("docker restart " + NAME + " >/dev/null; source ./env.sh; wait_ready"); };
const sleep = L.sleep;
const SCEN = [
  { name: "no-chat-assistant", restart: true, async setup(ha) { const e = (await ha.api("/api/config/config_entries/entry")).j.find((x) => x.domain === "chat_assistant"); if (e) await ha.api("/api/config/config_entries/entry/" + e.entry_id, { method: "DELETE" }); },
    async check(C, s, add) { const p = s.page; await L.setHash(p, "#assistant"); await sleep(2500); const pu = await L.popupOpen(p); const el = await p.evaluate(() => !!customElements.get("chat-assistant")); const errs = await L.cardErrors(p);
      if ((pu || errs.length) && !el) add({ sev: "high", type: "scenario", title: "[NU1] Assistant pop-up exists without the chat-assistant card", steps: "remove the chat_assistant integration, open #assistant", evidence: errs.join(" | ") || (pu && pu.text.slice(0, 120)) }); } },
  { name: "no-media-players", restart: true, async setup(ha) { for (const e of await ha.call("config/entity_registry/list")) if (e.entity_id.startsWith("media_player.")) await ha.call("config/entity_registry/update", { entity_id: e.entity_id, disabled_by: "user" }).catch(() => {}); } },
  { name: "no-music-assistant", restart: true, async setup(ha) { const e = (await ha.api("/api/config/config_entries/entry")).j.find((x) => x.domain === "music_assistant"); if (e) await ha.api("/api/config/config_entries/entry/" + e.entry_id, { method: "DELETE" }); try { sh("docker stop yadash-ma >/dev/null"); } catch (e2) { /* ok */ } },
    async check(C, s, add) { const txt = await L.allText(s.page); if (txt.some((t) => /no favorites|favorites/i.test(t) && t.length < 40)) add({ sev: "med", type: "scenario", title: "[NU2] 'Favorites' text shown without Sonos or Music Assistant", steps: "remove Music Assistant, look at the player pop-ups", evidence: txt.filter((t) => /favorites/i.test(t) && t.length < 40).join(" | ") }); } },
  { name: "no-areas-no-floors", async setup(ha) { for (const a of await ha.call("config/area_registry/list")) await ha.call("config/area_registry/delete", { area_id: a.area_id }); for (const f of await ha.call("config/floor_registry/list")) await ha.call("config/floor_registry/delete", { floor_id: f.floor_id }); } },
  { name: "one-floor", async setup(ha) { const fl = await ha.call("config/floor_registry/list"); const keep = fl.find((f) => f.name === "Ground floor") || fl[0]; for (const a of await ha.call("config/area_registry/list")) await ha.call("config/area_registry/update", { area_id: a.area_id, floor_id: keep.floor_id }); for (const f of fl) if (f.floor_id !== keep.floor_id) await ha.call("config/floor_registry/delete", { floor_id: f.floor_id }); } },
  { name: "negative-floors", async setup(ha) { let lv = -1; for (const f of await ha.call("config/floor_registry/list")) await ha.call("config/floor_registry/update", { floor_id: f.floor_id, name: f.name, level: lv-- }); } },
  { name: "long-names", async setup(ha) { let n = 0; for (const a of await ha.call("config/area_registry/list")) await ha.call("config/area_registry/update", { area_id: a.area_id, name: `Room ${++n} with an extremely long name that goes on and on to test the layout of tiles and headers` }); n = 0; for (const e of (await ha.call("config/entity_registry/list")).filter((x) => /^(light|cover|lock|fan)\./.test(x.entity_id)).slice(0, 8)) await ha.call("config/entity_registry/update", { entity_id: e.entity_id, name: `Device ${++n} also has a very long friendly name that should wrap or truncate nicely` }).catch(() => {}); } },
  { name: "many-rooms", async setup(ha) { const fl = (await ha.call("config/floor_registry/list"))[0]; for (let i = 1; i <= 32; i++) await ha.call("config/area_registry/create", { name: "Extra room " + i, floor_id: fl && fl.floor_id }); } },
  { name: "lang-nl", lang: "nl", async setup(ha) { await ha.call("config/core/update", { language: "nl" }).catch(() => {}); }, translated: true },
  { name: "lang-de", lang: "de", async setup(ha) { await ha.call("config/core/update", { language: "de" }).catch(() => {}); }, translated: true },
];
const EN = /\b(Settings|Cancel|Done|Add card|Save|Groups|Delete|Show on the dashboard|Reset|Close)\b/;
module.exports = async function scenarios(C) {
  const { b, F, dir, left } = C; F.suppress = new Set(JSON.parse(require("fs").readFileSync(path.join(__dirname, "baseline.json"), "utf8")));   // findings already in the plain A+B run are not repeated per scenario
  const only = (C.only || "").split(",").filter(Boolean);
  const shard = (process.env.YADASH_SHARD || "0/1").split("/").map(Number); let idx = -1;
  for (const sc of SCEN) {
    if (!(only.length && !only.includes(sc.name))) { idx++; if (idx % shard[1] !== shard[0]) continue; }
    if (only.length && !only.includes(sc.name)) continue; if (left() < 240000) { console.log("out of time before " + sc.name); return; }
    console.log("scenario " + sc.name); const add = (f) => F.add({ where: sc.name, ...f });
    try {
      sh("./reset.sh >/dev/null"); const ha = await L.ha(); const t0 = new Date().toISOString();
      try { await sc.setup(ha); } catch (e) { add({ sev: "low", type: "scenario", title: "Scenario set-up failed: " + sc.name, steps: "see scenarios.js", evidence: String(e).slice(0, 200) }); }
      if (sc.restart) { ha.close(); restart(); } else { await sleep(3000); }
      let ha2; for (let i = 0; i < 12; i++) { try { ha2 = await L.ha(); await regen(ha2); break; } catch (e) { if (i === 11) throw e; await sleep(10000); } } await sleep(8000); ha2.close();
      const r = await crawl({ ...C, tag: sc.name, combos: [["phone", "normal"], ["desktop", "normal"], ["desktop", "edit"]], lang: sc.lang, left: () => Math.min(left(), 360000) });
      const s = await L.session(b, "desktop", { lang: sc.lang }); await L.openDash(s);
      if (sc.check) await sc.check(C, s, add);
      if (sc.translated) { const en = (await L.allText(s.page)).filter((t) => EN.test(t) && t.length < 40); if (en.length) add({ sev: "med", type: "i18n", title: "English text on the dashboard in " + sc.lang, steps: "set the language to " + sc.lang + ", open the dashboard", evidence: [...new Set(en)].slice(0, 8).join(" | ") }); const c2 = await s.page.evaluate(() => window.__deep(".hd-cog")[0]?.getBoundingClientRect().toJSON()); if (c2) { await s.page.mouse.click(c2.x + c2.width / 2, c2.y + c2.height / 2); await sleep(3000); const bar = await s.page.evaluate(() => window.__deep(".hd-bar")[0]?.textContent || ""); if (EN.test(bar)) add({ sev: "med", type: "i18n", title: "Edit-mode bar is not translated in " + sc.lang, steps: "language " + sc.lang + ", enter edit mode", evidence: bar.slice(0, 120) }); } }
      await s.ctx.close();
      let log = ""; try { log = sh(`docker logs --since ${t0} ${NAME} 2>&1 | grep -E "custom_components\\.(yadash|media_carousel|popup_card|sonos_cards|tts_pill|tv_remote|weather_cards|alert_glance|chat_assistant|vacuum_tools|apple_tv_remote|card_styles|glass_theme)" | grep -E "ERROR|Traceback|WARNING" | head -12`); } catch (e) { /* none */ }
      for (const l of log.split("\n").filter(Boolean)) add({ sev: /ERROR|Traceback/.test(l) ? "high" : "low", type: "ha-log", title: "HA log: " + l.replace(/^\S+ \S+ /, "").slice(0, 110), steps: "scenario " + sc.name + ", docker logs yadash-demo", evidence: l.slice(0, 300) });
    } catch (e) { add({ sev: "med", type: "scenario", title: "Scenario crashed: " + sc.name, steps: "see scenarios.js", evidence: String(e).slice(0, 300) }); }
  }
  try { sh("./reset.sh >/dev/null"); } catch (e) { /* best effort */ }
};
