// The settings gear steps aside only while a remote covers it (Apple TV remote from Main and from the room, TV remote): on a phone it hides, on a desktop it stays visible. It comes back when the pop-up closes; edit mode keeps its bar.
const L = require("../lib");
const cog = (p) => p.evaluate(() => { const c = document.querySelector(".hd-cog"); if (!c) return { shown: false, remote: document.body.classList.contains("hd-remote") }; const r = c.getBoundingClientRect(); return { shown: getComputedStyle(c).display !== "none" && r.width > 0, remote: document.body.classList.contains("hd-remote") }; });
const pad = (p) => p.evaluate(() => window.__deep("div.panel *").filter((n) => n.offsetParent !== null && /auto|scroll/.test(getComputedStyle(n).overflowY)).map((n) => n.style.getPropertyValue("padding-bottom")).filter((v) => /76px/.test(v)).length);   // the room kept under the gear (76 px)
async function enterEdit(p, t) { const c = await p.evaluate(() => { const e = window.__deep(".hd-cog")[0].getBoundingClientRect(); return [e.x + e.width / 2, e.y + e.height / 2]; }); await p.mouse.click(c[0], c[1]); await L.sleep(150); await p.mouse.click(c[0], c[1]); await p.waitForFunction(() => document.documentElement.hasAttribute("data-yadash-edit"), null, { timeout: 15000 }); await L.editReady(p, t); await L.sleep(2500); }
module.exports = { name: "remote-gear", viewports: ["phone", "desktop"], async run(t, b, vp) {
  const s = await L.session(b, vp); await L.openDash(s); const p = s.page;
  const hashes = await p.evaluate(() => window.__deep("popup-card").map((e) => e._config?.hash || e.getAttribute("hash")).filter((h) => /^#remote-(atv|tv)(-home)?$/.test(h)));
  t.ok(hashes.some((h) => /atv/.test(h)), "the demo has an Apple TV remote pop-up", hashes.join(","));
  t.ok((await cog(p)).shown, "gear shown on the Main screen");
  for (const h of hashes) {
    await L.setHash(p, h); await L.sleep(2500);
    const c = await cog(p), open = !!(await L.popupOpen(p));
    if (vp === "phone") {   // the remote covers the gear: it steps aside
      t.ok(open && c.remote && !c.shown, "phone: gear hidden while " + h + " covers it", JSON.stringify(c));
      t.ok((await pad(p)) === 0, "no room kept under the gear in " + h);
    } else t.ok(open && !c.remote && c.shown, "desktop: gear stays visible while " + h + " is open (the remote does not cover it)", JSON.stringify(c));
    if (h === hashes[0]) await t.shot(s, "remote" + h.replace("#", "-"));
    await L.clearHash(p); await L.sleep(1500);
    const c2 = await cog(p);
    t.ok(c2.shown && !c2.remote, "gear back after " + h + " closed", JSON.stringify(c2));
  }
  await enterEdit(p, t);
  await L.setHash(p, hashes[0]); await L.sleep(2500);
  const bar = await p.evaluate(() => { const b0 = window.__deep(".hd-bar")[0]; return b0 && getComputedStyle(b0).display !== "none" ? b0.textContent.replace(/\s+/g, " ") : ""; });
  t.ok(/Done/.test(bar), "edit mode: the edit bar (with Done) stays usable over a remote", bar);
  await t.shot(s, "remote-edit");
  await L.clearHash(p); await L.sleep(800);
  t.ok(s.log.pageerrors.length === 0, "no uncaught errors", s.log.pageerrors.join(" | "));
  await s.ctx.close();
} };
