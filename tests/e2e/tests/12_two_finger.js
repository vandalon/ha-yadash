// Two-finger volume dial on a room pop-up (phone, real touch events through CDP): turning two fingers changes a player's volume, the pop-up does not scroll or move
// while the dial runs, and one finger scrolls again afterwards. Volumes are put back.
const L = require("../lib");
const vols = async (h) => Object.fromEntries(((await h.api("/api/states")).j || []).filter((x) => x.entity_id.startsWith("media_player.") && x.attributes.volume_level !== undefined).map((x) => [x.entity_id, x.attributes.volume_level]));
module.exports = { name: "two-finger-dial", viewports: ["phone"], async run(t, b, vp) {
  const h = await L.ha(); const before = await vols(h);
  const s = await L.session(b, vp, { touch: true }); await L.openDash(s); const p = s.page; const cdp = await s.ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  try {
    await L.setHash(p, "#room-living-room"); await L.sleep(2500);
    const pu = await L.popupOpen(p); if (!t.ok(!!pu, "living room pop-up opens")) return;
    const probe = () => p.evaluate(() => { const d = [...document.querySelectorAll("div.panel")].find((e) => getComputedStyle(e).position === "fixed"); const sc = d && [d, ...d.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(e).overflowY)); return { top: sc ? sc.scrollTop : -1, tf: d ? getComputedStyle(d).transform : "" }; });
    const p0 = await probe(); const cx = 195, cy = 420, R = 120;
    await touch("touchStart", [[cx - R, cy], [cx + R, cy]]);
    for (let a = 0; a <= 70; a += 7) { const r = (-a * Math.PI) / 180; await touch("touchMove", [[cx - R * Math.cos(r), cy - R * Math.sin(r)], [cx + R * Math.cos(r), cy + R * Math.sin(r)]]); await L.sleep(60); }
    await touch("touchEnd", []); await L.sleep(1800);
    const p1 = await probe(), after = await vols(h);
    const changed = Object.keys(after).filter((k) => Math.abs(after[k] - (before[k] ?? after[k])) > 0.01);
    t.ok(changed.length > 0, "turning two fingers changes the volume of a player", JSON.stringify({ before, after }).slice(0, 200));
    t.ok(p1.top === p0.top && p1.tf === p0.tf, "the pop-up neither scrolls nor moves while the dial runs", JSON.stringify([p0, p1]));
    if (p0.top >= 0) {   // one finger scrolls again
      await touch("touchStart", [[cx, 600]]); for (let y = 600; y >= 300; y -= 30) { await touch("touchMove", [[cx, y]]); await L.sleep(30); } await touch("touchEnd", []); await L.sleep(600);
      t.ok((await probe()).top > p1.top, "one finger scrolls the pop-up again afterwards");
    }
    await t.shot(s, "two-finger");
  } finally {
    for (const [k, v] of Object.entries(before)) await h.api("/api/services/media_player/volume_set", { method: "POST", body: JSON.stringify({ entity_id: k, volume_level: v }) }).catch(() => {});
    h.close(); await s.ctx.close();
  }
} };
