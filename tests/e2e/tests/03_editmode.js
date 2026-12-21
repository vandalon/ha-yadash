// Edit mode: enter, select, drag a tile in a normal room and in the Entrance room, resize, Cancel leaves the saved options unchanged.
const L = require("../lib");
const getOpts = (p) => p.evaluate(() => document.querySelector("home-assistant").hass.callWS({ type: "yadash/edit/options/get" }).then((r) => JSON.stringify(r.options)));
async function enterEdit(p, t) { const c = await p.evaluate(() => { const e = window.__deep(".hd-cog")[0].getBoundingClientRect(); return [e.x + e.width / 2, e.y + e.height / 2]; }); await p.mouse.click(c[0], c[1]); await L.sleep(150); await p.mouse.click(c[0], c[1]); await p.waitForFunction(() => document.documentElement.hasAttribute("data-yadash-edit"), null, { timeout: 15000 }); await L.editReady(p, t); await L.sleep(2500); }
const cancel = async (p) => {
  if (!(await L.barBtn(p, "Cancel"))) return false;
  const discard = p.getByRole("button", { name: "Discard changes", exact: true });
  const edit = p.locator("html[data-yadash-edit]");
  await Promise.race([discard.waitFor({ timeout: 15000 }), edit.waitFor({ state: "detached", timeout: 15000 })]);
  if (await discard.isVisible()) await discard.click();
  await edit.waitFor({ state: "detached", timeout: 15000 });
  return true;
};
async function hold(p, from, to) { await p.mouse.move(from[0], from[1]); await p.mouse.down(); await L.sleep(650); await p.mouse.move(to[0], to[1], { steps: 12 }); await p.mouse.up(); }

function homeOrder(expected) {
  const api = window.__yadashEditApi;
  const items = (api?.state.items || []).map(({ t }) => t);
  const rect = (item) => (item.box || item.node).getBoundingClientRect();
  const visible = (item) => {
    if (!item || item.kind !== "home" || !item.node.isConnected) return false;
    const r = rect(item);
    return r.width > 0 && r.height > 0 && r.x >= 0 && r.right <= innerWidth && r.y >= 0 && r.bottom <= innerHeight;
  };
  const before = (a, b) => Math.abs(a.y - b.y) < 5 ? a.x < b.x : a.y < b.y;
  if (expected) {
    const [a, b] = expected.pair.map((key) => items.find((item) => item.key === key && item.node.isConnected));
    if (!a || !b) return false;
    return expected.reversed ? before(rect(b), rect(a)) : before(rect(a), rect(b));
  }
  for (const a of items.filter(visible)) {
    const group = api.groupOf(a);
    const b = group?.list[group.index + 1];
    if (!visible(b) || a.key === b.key) continue;
    const ra = rect(a), rb = rect(b);
    if (before(ra, rb)) return { pair: [a.key, b.key], from: [ra.x + ra.width / 2, ra.y + ra.height / 2], to: [rb.x + rb.width * 0.82, rb.y + rb.height / 2] };
  }
  return null;
}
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
  const move = await p.evaluate(homeOrder);
  if (t.ok(move, "two visible Home cards can be reordered")) {
    await hold(p, move.from, move.to);
    const changed = await L.waitFor(p, homeOrder, { pair: move.pair, reversed: true }, 5000);
    t.ok(changed, "drag reverses the visible order of the two Home cards");
    t.ok((await L.cardErrors(p)).length === 0, "no error cards after a drag on the main view");
    await t.shot(s, "edit-drag-main");
    t.ok(await cancel(p), "Cancel is offered after a change");
    t.ok((await getOpts(p)) === before, "Cancel leaves the saved settings unchanged");
    if (changed) {
      await p.evaluate(() => window.__yadashEditApi.setEdit(true));
      await L.editReady(p);
      t.ok(await L.waitFor(p, homeOrder, { pair: move.pair }, 5000), "Cancel restores the visible order");
    }
  }
  // Entrance room
  for (const room of ["#room-entrance", "#room-living-room"]) {
    await L.setHash(p, room); await L.sleep(2000);
    const ok = await p.evaluate(() => document.documentElement.hasAttribute("data-yadash-edit"));
    if (!ok) {
      await p.evaluate(() => window.__yadashEditApi.setEdit(true));
      await L.editReady(p, t);
    }
    const items = await L.waitFor(p, () => window.__deep(".hd-outline").filter((o) => o.offsetWidth > 0).length);
    t.ok(items > 0, room + ": items are selectable in edit mode", items + " outlines");
    await t.shot(s, "edit" + room.replace("#", "-"));
    const g = await p.evaluate(() => { const r = window.__deep(".hd-resz").filter((e) => e.offsetWidth > 0)[0]?.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : null; });
    if (g) { await hold(p, g, [g[0] + 40, g[1]]); t.ok((await L.cardErrors(p)).length === 0, room + ": resize leaves no error card"); const mid = await getOpts(p); t.ok(mid === before, room + ": nothing is written before Done (during the resize draft)", mid === before ? "" : "changed already: " + Object.keys({ ...JSON.parse(before), ...JSON.parse(mid) }).filter((k) => JSON.stringify(JSON.parse(before)[k]) !== JSON.stringify(JSON.parse(mid)[k])).join(",")); }
    const had = await cancel(p);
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
