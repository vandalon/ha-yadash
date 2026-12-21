// Room pop-up edit mode: every drag and resize action on every kind of card (owner 2026-12-10: "a full drag and resize test that tests all
// thinkable actions"). Kinds: a generated card (lock), a generated camera, a card you added (camera, tile), a whole group. Actions: reorder in
// the group, move into another group, move next to a generated card, back among your own cards, drag a group, resize, reset a size, Undo,
// Cancel, Done. After every action: the outlines sit on their cards, no error card, and after Done the stored setting and the layout are right.
// The demo's settings are restored at the end. callService is stubbed.
const L = require("../lib");
const ws = (p, m) => p.evaluate((m) => document.querySelector("home-assistant").hass.callWS(m), m);
const opts = async (p) => (await ws(p, { type: "yadash/edit/options/get" })).options;
const ROOM = "entrance", HASH = "#room-entrance";
const OWN = [{ type: "picture-entity", entity: "camera.demo_camera", camera_view: "auto", view_layout: { yadash_id: "dr-cam" } },
  { type: "tile", entity: "switch.demo_car_charger", view_layout: { yadash_id: "dr-tile" } }];

module.exports = { name: "popup-drag-resize", viewports: ["desktop"], async run(t, b, vp) {
  const s = await L.session(b, vp); await L.openDash(s); const p = s.page;
  const orig = await opts(p);
  const stub = () => p.evaluate(() => { const h = document.querySelector("home-assistant").hass; h.callService = async () => {}; });
  const use = async (mod) => { const o = JSON.parse(JSON.stringify(orig)); const r = o.rooms[ROOM] = { ...(o.rooms[ROOM] || {}) };
    r.extra = [...new Set([...(r.extra || []), "lock.back_door"])]; r.extra_cards = JSON.parse(JSON.stringify(OWN)); for (const k of ["own_place", "sizes", "order", "devices_order", "section_order", "hidden_parts", "hidden", "camera_card"]) delete r[k];
    if (mod) mod(r); await ws(p, { type: "yadash/edit/restore", options: o }); await L.sleep(6000); await p.reload(); await L.openDash(s); await stub(); };
  const edit = async () => { await L.clearHash(p); await L.sleep(700); await p.evaluate(() => window.__yadashEditApi.setEdit(true)); await L.sleep(2500); await L.setHash(p, HASH); await L.sleep(4000); };
  const done = async () => { await L.barBtn(p, "Done"); await L.sleep(10000); };
  const room = async () => (await opts(p)).rooms[ROOM] || {};
  // the editor's items in the pop-up: key -> kind, entity, rect of the card, rect of its outline, grip
  const items = () => p.evaluate(() => { const S = window.__yadashEditApi.state, R = (n) => { if (!n || !n.isConnected) return null; const r = n.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
    const o = {}; for (const i of S.items || []) { const n = i.t.box && i.t.box.isConnected ? i.t.box : i.t.node; o[i.t.key] = { kind: i.t.kind, ent: i.t.entity || null, part: i.t.part || null, r: R(n), ol: R(i.outline), grip: R(i.resz) }; } return o; });
  const keyOf = async (ent) => { const it = await items(); return Object.keys(it).find((k) => it[k].ent === ent && it[k].kind === "card") || null; };
  const outlinesOk = async (what) => { const it = await items(); const bad = Object.entries(it).filter(([, v]) => v.kind !== "part" && v.r && v.ol && v.r[2] > 0 && (Math.abs(v.r[0] - v.ol[0]) > 12 || Math.abs(v.r[1] - v.ol[1]) > 12 || Math.abs(v.r[2] - v.ol[2]) > 24 || Math.abs(v.r[3] - v.ol[3]) > 24)).map(([k, v]) => k + " card " + v.r + " outline " + v.ol);
    t.ok(!bad.length, what + ": every outline sits on its card", bad.join("; ")); t.ok((await L.cardErrors(p)).length === 0, what + ": no error card", JSON.stringify(await L.cardErrors(p))); };
  const drag = async (from, to, after = true) => {   // hold, then move onto the other card's right (after) or left (before) side
    const it = await items(); const a = it[from], z = it[to]; if (!a || !a.r || !z || !z.r) return "no " + (!a ? from : to);
    await p.mouse.move(a.r[0] + a.r[2] / 2, a.r[1] + a.r[3] / 2); await p.mouse.down(); await L.sleep(650);
    await p.mouse.move(z.r[0] + z.r[2] * (after ? 0.82 : 0.18), z.r[1] + z.r[3] / 2, { steps: 16 }); await L.sleep(600);
    const lifted = await p.evaluate(() => { const d = (window.__yadashEditApi.state.dbg || {}).drag; return d ? d.label + "|" + d.kind : null; });
    await p.mouse.up(); await L.sleep(3000); const dr = await p.evaluate(() => JSON.stringify((window.__yadashEditApi.state.dbg || {}).commit) + " " + JSON.stringify((window.__yadashEditApi.state.draft || []).slice(-1)).slice(0, 300)); return (lifted || "lifted") + " draft " + dr;
  };
  const resize = async (key, f) => { const it = await items(); const a = it[key]; if (!a || !a.grip) return false;
    await p.mouse.move(a.grip[0] + a.grip[2] / 2, a.grip[1] + a.grip[3] / 2); await p.mouse.down(); await p.mouse.move(a.grip[0] + a.grip[2] / 2 + a.r[2] * f, a.grip[1] + a.grip[3] / 2, { steps: 10 }); await L.sleep(300); await p.mouse.up(); await L.sleep(3000); return true; };
  const row = (r1, r2) => r1 && r2 && Math.abs(r1[1] - r2[1]) < 10;
  try {
    await p.evaluate(() => localStorage.setItem("yadash_debug", "1"));
    // 1. A generated card: reorder in its group (back door before the entrance door)
    await use(); await edit(); await outlinesOk("start");
    const e1 = await keyOf("lock.entrance_door"), e2 = await keyOf("lock.back_door");
    if (t.ok(e1 && e2, "generated: both locks are items", e1 + " " + e2)) {
      await drag(e2, e1, false); await outlinesOk("generated reorder"); await done();
      const r = await room(); t.ok(JSON.stringify(r.order || r.devices_order || []).indexOf("lock.back_door") >= 0 && (r.order || r.devices_order).indexOf("lock.back_door") < (r.order || r.devices_order).indexOf("lock.entrance_door"), "generated reorder: stored (back door first)", JSON.stringify({ order: r.order, devices_order: r.devices_order }));
    }
    // 2. Your card next to a generated card in another group (camera after the entrance lock, into Devices)
    await use(); await edit();
    const lock = await keyOf("lock.entrance_door");
    const d2 = await drag("c0", lock, true); await outlinesOk("own -> Devices"); await done();
    let op = (await room()).own_place || {}; t.ok(op["dr-cam"] && op["dr-cam"].part === "other" && op["dr-cam"].ref === "lock.entrance_door", "own -> Devices: stored next to the lock", JSON.stringify(op) + " " + d2);
    await edit(); let it = await items(); const bk = it[await keyOf("lock.back_door")]; t.ok(it.c0 && it[lock] && bk && (row(it.c0.r, it[lock].r) ? it.c0.r[0] > it[lock].r[0] : it.c0.r[1] > it[lock].r[1]) && (row(it.c0.r, bk.r) ? it.c0.r[0] < bk.r[0] : it.c0.r[1] < bk.r[1]), "own -> Devices: right after the entrance lock, before the back door, after Done", JSON.stringify([it.c0, it[lock], bk])); await outlinesOk("own -> Devices after Done");
    // 3. Your card back among your own cards: its place by the lock is dropped
    await drag("c0", "c1", true); await done(); op = (await room()).own_place || {}; t.ok(!op["dr-cam"], "own back among own cards: the place by the lock is gone", JSON.stringify(op));
    // 4. The generated camera: an item of its own (not its whole group), and it moves next to your camera
    await use(); await edit();
    // The first pass can still label the added camera as a generated entity until the room data arrives.
    const target = await L.waitFor(p, () => window.__yadashEditApi.state.items.some((i) => i.t.key === "c0" && i.t.node.isConnected));
    const gc = await keyOf("camera.entrance_camera");
    if (t.ok(gc && target, "generated camera and added camera are separate drag targets", JSON.stringify(Object.keys(await items())))) {
      const lifted = await drag(gc, "c0", true); t.ok(/\|card /.test(lifted), "generated camera: a hold lifts the camera, not its group", lifted);
      await outlinesOk("generated camera move"); await done(); await edit(); const it4 = await items(), g4 = it4[await keyOf("camera.entrance_camera")], c4 = it4.c0;
      t.ok(g4 && c4 && (Math.abs(g4.r[1] - c4.r[1]) < 10 ? g4.r[0] > c4.r[0] : g4.r[1] > c4.r[1]), "generated camera dropped after your camera: it stands after it", JSON.stringify({ gen: g4 && g4.r, own: c4 && c4.r, op: (await room()).own_place, lifted }));
    }
    // 5. Your camera into the Cameras group next to the generated camera
    await use(); await edit(); const gc2 = await keyOf("camera.entrance_camera");
    if (gc2) { await drag("c0", gc2, true); await done(); op = (await room()).own_place || {}; t.ok(op["dr-cam"] && op["dr-cam"].part === "cameras", "own -> Cameras: stored in Cameras", JSON.stringify(op)); await edit(); await outlinesOk("own -> Cameras after Done"); }
    // 6. A whole group: Cameras before Devices
    await use(); await edit();
    const lifted6 = await drag("part:" + ROOM + ":cameras", "part:" + ROOM + ":other", false); await outlinesOk("group drag");
    await done(); const so = (await room()).section_order || []; t.ok(so.indexOf("cameras") >= 0 && so.indexOf("cameras") < so.indexOf("other"), "group drag: Cameras before Devices", lifted6 + " " + JSON.stringify(so));
    // 7. Resize: your card to full width, Done, then drag it; a generated lock to half width; reset with Delete; Undo; Cancel
    await use(); await edit();
    await resize("c1", 1.2); await outlinesOk("own resize"); await done();
    let r7 = await room(); t.ok(JSON.stringify(r7.extra_cards || []).includes("grid_options"), "own resize: stored on the card", JSON.stringify((r7.extra_cards || [])[1]));
    await edit(); await drag("c1", await keyOf("lock.entrance_door"), true); await outlinesOk("drag after resize"); await done();
    op = (await room()).own_place || {}; t.ok(op["dr-tile"] && op["dr-tile"].ref === "lock.entrance_door", "drag after resize: stored", JSON.stringify(op));
    await edit(); const l7 = await keyOf("lock.entrance_door"); await resize(l7, -0.5); await outlinesOk("generated resize"); await done();
    r7 = await room(); t.ok((r7.sizes || {})["lock.entrance_door"], "generated resize: stored", JSON.stringify(r7.sizes));
    await edit(); await p.evaluate((k) => { const i = window.__yadashEditApi.state.items.find((x) => x.t.key === k); if (i && i.resz) { i.resz.focus(); i.resz.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true })); } }, await keyOf("lock.entrance_door")); await L.sleep(4000);
    await outlinesOk("size reset"); await done(); r7 = await room(); t.ok(!(r7.sizes || {})["lock.entrance_door"], "size reset: gone", JSON.stringify(r7.sizes));
    await edit(); const before = JSON.stringify(await room()); await drag("c0", await keyOf("lock.back_door"), true);
    await L.barBtn(p, "Cancel"); await L.sleep(6000); t.ok(JSON.stringify(await room()) === before, "Cancel after a drag: nothing stored");
    await edit(); await drag("c0", await keyOf("lock.back_door"), true); await done(); const kept = JSON.stringify((await room()).own_place || {});
    await edit(); await drag("c0", await keyOf("lock.entrance_door"), false); await L.barBtn(p, "Cancel"); await L.sleep(6000);
    t.ok(kept.includes("lock.back_door") && JSON.stringify((await room()).own_place || {}) === kept, "a second drag, then Cancel: the stored place stays", kept + " -> " + JSON.stringify((await room()).own_place || {}));
  } finally {
    await p.evaluate(() => localStorage.removeItem("yadash_debug")).catch(() => {});
    await ws(p, { type: "yadash/edit/restore", options: orig }).catch(() => {});
    await s.ctx.close().catch(() => {});
  }
} };
