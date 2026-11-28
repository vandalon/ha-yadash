// Main screen media carousel: exists, slides have a speaker chip, the chip icons inside one chip group are all different.
const L = require("../lib");
module.exports = { name: "media-carousel", viewports: ["desktop", "phone"], async run(t, b, vp) {
  const s = await L.session(b, vp); await L.openDash(s); const p = s.page;
  const info = await p.evaluate(() => {
    const c = window.__deep("media-carousel")[0]; if (!c) return null;
    const deepIn = (root, sel) => { const o = []; const w = (x) => { x.querySelectorAll(sel).forEach((e) => o.push(e)); x.querySelectorAll("*").forEach((e) => e.shadowRoot && w(e.shadowRoot)); }; w(root); return o; };
    const raw = [deepIn(c.shadowRoot || c, ".chip-container").flatMap((g) => deepIn(g, "ha-icon")).filter((i) => { const r = i.getBoundingClientRect(); return r.x >= 0 && r.x < innerWidth && r.y > 0 && r.y < innerHeight; }).map((i) => (i.getAttribute("icon") || i.icon || "?") + "|" + Math.round(i.getBoundingClientRect().x))].map((g) => [...new Set(g)].map((x) => x.split("|")[0]));
    return { raw, box: c.getBoundingClientRect().toJSON() };
  });
  if (!t.ok(!!info, "media carousel is on the main screen")) { await s.ctx.close(); return; }
  info.atv = await (async () => ((await (await fetch(L.H + "/api/states/media_player.living_room_apple_tv", { headers: { Authorization: "Bearer " + (await L.apiToken()) } })).json()).state === "playing"))();   // the playing Apple TV slide has no speaker chips
  t.ok(info.box.height > 60, "carousel is visible", Math.round(info.box.height) + "px high");
  const dup = info.raw.map((g) => g.filter((x, i) => g.indexOf(x) !== i)).filter((d) => d.length);
  t.ok(dup.length === 0, "chip icons on the visible slide are all different (shown twice per chip: icon + ripple duplicate is ignored)", JSON.stringify(dup));
  t.ok(info.atv || info.raw.some((g) => g.length >= 2), "(the Apple TV slide has no chips) a slide has more than one chip (input chip next to the speaker chip)", JSON.stringify(info.raw.slice(0, 4)));
  t.ok((await L.cardErrors(p)).length === 0, "carousel has no error cards");
  await t.shot(s, "carousel"); await s.ctx.close();
} };
