// Edit mode: enter, select, drag a tile in a normal room and in the Entrance room, resize, Cancel leaves the saved options unchanged.
const L = require("../lib");
const getOpts = (p) => p.evaluate(() => document.querySelector("home-assistant").hass.callWS({ type: "yadash/edit/options/get" }).then((r) => JSON.stringify(r.options)));
async function enterEdit(p, t) { const c = await p.evaluate(() => { const e = window.__deep(".hd-cog")[0].getBoundingClientRect(); return [e.x + e.width / 2, e.y + e.height / 2]; }); await p.mouse.click(c[0], c[1]); await L.sleep(150); await p.mouse.click(c[0], c[1]); await p.waitForFunction(() => document.documentElement.hasAttribute("data-yadash-edit"), null, { timeout: 15000 }); await L.editReady(p, t); await L.sleep(2500); }
const cancel = async (p) => { if (!(await L.barBtn(p, "Cancel"))) return false; await L.sleep(800); await p.evaluate(() => window.__deep(".hd-modal button, .hd-modal .hd-btn").find((e) => /Discard/.test(e.textContent))?.click()); return true; };   // Cancel asks "Cancel editing?": Discard changes
async function hold(p, from, to) { await p.mouse.move(from[0], from[1]); await p.mouse.down(); await L.sleep(650); for (let i = 1; i <= 12; i++) { await p.mouse.move(from[0] + (to[0] - from[0]) * i / 12, from[1] + (to[1] - from[1]) * i / 12); await L.sleep(60); } await p.mouse.up(); await L.sleep(1200); }
module.exports = { name: "edit-mode", viewports: ["desktop", "phone"], async run(t, b, vp) {
  const s = await L.session(b, vp); await L.openDash(s); const p = s.page;
  const before = await getOpts(p);
  await enterEdit(p, t);
  const n = await L.waitFor(p, () => window.__deep(".hd-outline").length);
  t.ok(n > 0, "edit mode shows outlines", n + " outlines");
  const bar = await p.evaluate(() => window.__deep(".hd-bar")[0]?.textContent.replace(/\s+/g, " "));
  t.ok(/Add card/.test(bar || "") && /Settings/.test(bar || "") && /Done/.test(bar || ""), "edit bar has Add card, Settings, Done", bar);
  await t.shot(s, "edit-main");
  // drag a Home card that can move onto the next card of its list (a top tile cannot leave its strip, a tiny drag changes nothing), then Cancel
  const box = await p.evaluate(() => { const api = window.__yadashEditApi; if (!api) return null; const ok = (x) => x && x.kind === "home" && x.node && x.node.isConnected;
    const t = (api.state.items || []).map((z) => z.t).find((x) => { const g = ok(x) && api.groupOf(x); return g && ok(g.list[g.index + 1]); }); if (!t) return null;
    const g = api.groupOf(t), c = (n) => { const r = n.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }; return [...c(t.box || t.node), ...c(g.list[g.index + 1].box || g.list[g.index + 1].node)]; });
  if (box) { await hold(p, [box[0], box[1]], [box[2], box[3]]); t.ok((await L.cardErrors(p)).length === 0, "no error cards after a drag on the main view"); await t.shot(s, "edit-drag-main"); }
  t.ok(await cancel(p), "Cancel is offered after a change");
  await L.sleep(1500);
  t.ok((await getOpts(p)) === before, "Cancel leaves the saved settings unchanged");
  // Entrance room
  for (const room of ["#room-entrance", "#room-living-room"]) {
    await L.setHash(p, room); await L.sleep(2000);
    const ok = await p.evaluate(() => document.documentElement.hasAttribute("data-yadash-edit"));
    if (!ok) { await enterEdit(p, t); }
    const items = await L.waitFor(p, () => window.__deep(".hd-outline").filter((o) => o.offsetWidth > 0).length);
    t.ok(items > 0, room + ": items are selectable in edit mode", items + " outlines");
    await t.shot(s, "edit" + room.replace("#", "-"));
    const g = await p.evaluate(() => { const r = window.__deep(".hd-resz").filter((e) => e.offsetWidth > 0)[0]?.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : null; });
    if (g) { await hold(p, g, [g[0] + 40, g[1]]); t.ok((await L.cardErrors(p)).length === 0, room + ": resize leaves no error card"); const mid = await getOpts(p); t.ok(mid === before, room + ": nothing is written before Done (during the resize draft)", mid === before ? "" : "changed already: " + Object.keys({ ...JSON.parse(before), ...JSON.parse(mid) }).filter((k) => JSON.stringify(JSON.parse(before)[k]) !== JSON.stringify(JSON.parse(mid)[k])).join(",")); }
    const had = await cancel(p); await L.sleep(1500);
    { // build 301+: a resize in a pop-up is a draft. Nothing may be written before Done, and Cancel must restore.
      const keys = (o) => Object.keys({ ...JSON.parse(before), ...JSON.parse(o) }).filter((k) => JSON.stringify(JSON.parse(before)[k]) !== JSON.stringify(JSON.parse(o)[k])).join(",");
      const o = await getOpts(p);
      t.ok(o === before, room + ": after the resize and Cancel the saved settings are unchanged (Cancel offered: " + had + ")", o === before ? "" : "changed keys: " + keys(o));
      if (o !== before) {   // clean up so later checks start from the saved state
        await p.evaluate(async (snap) => { const h = document.querySelector("home-assistant").hass; const g = await h.callWS({ type: "yadash/edit/options/get" }); await h.callWS({ type: "yadash/edit/restore", options: JSON.parse(snap), base_revision: g.revision }); }, before).catch(() => {});
        await L.sleep(1500);
      }
    }
    await L.clearHash(p); await L.sleep(600);
  }
  const endO = await getOpts(p); t.ok(endO === before, "saved settings still unchanged after all edits were cancelled", endO === before ? "" : Object.keys({ ...JSON.parse(before), ...JSON.parse(endO) }).filter((k) => JSON.stringify(JSON.parse(before)[k]) !== JSON.stringify(JSON.parse(endO)[k])).join(","));
  t.ok(s.log.pageerrors.length === 0, "no uncaught errors in edit mode", s.log.pageerrors.join(" | "));
  await s.ctx.close();
} };
