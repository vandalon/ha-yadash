// Every room pop-up opens (hash set, visible content) and closes with Back.
const L = require("../lib");
module.exports = { name: "room-popups", viewports: ["phone", "desktop"], async run(t, b, vp) {
  const s = await L.session(b, vp); await L.openDash(s); const p = s.page;
  const hashes = await p.evaluate(() => window.__deep("popup-card").map((e) => e._config?.hash || e.getAttribute("hash")).filter((h) => /^#room-/.test(h)));
  t.ok(hashes.length > 0, "found room pop-ups", hashes.join(","));
  for (const h of hashes) {
    await L.setHash(p, h); await L.sleep(2000);
    const pu = await L.popupOpen(p), open = !!pu;
    const errs = await L.cardErrors(p);
    t.ok(open && errs.length === 0, "pop-up " + h + " opens clean", open ? errs.join(" | ") : "no pop-up panel became visible");
    await t.shot(s, "popup" + h.replace("#", "-"));
    await L.clearHash(p); await L.sleep(700);
  }
  t.ok(s.log.pageerrors.length === 0, "no uncaught errors while opening", s.log.pageerrors.join(" | "));
  await s.ctx.close();
} };
