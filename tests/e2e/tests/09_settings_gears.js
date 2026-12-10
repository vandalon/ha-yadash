// Settings opens from the main screen and from every room / media pop-up in edit mode, with no error text in the dialog and no console or page error.
// (Regression: "Could not open: X.RUNNING is not a function" on the lazy-loaded Settings dialog, which the old check let pass because it only counted characters.)
const L = require("../lib");
const BAD = /Could not open|Could not|is not a function|is not defined|undefined|TypeError|Reload the page/i;
const NOISE = /ResizeObserver loop|favicon|DevTools|GL Driver Message|WebGL|Failed to load resource/i;
const closeDialog = async (p) => { await p.keyboard.press("Escape"); await L.sleep(600);
  for (let i = 0; i < 2; i++) { const n = await p.evaluate(() => window.__deep(".hd-modal").filter((e) => e.offsetWidth > 0).length); if (!n) return; await p.evaluate(() => window.__deep(".hd-modal .hd-x, .hd-modal .hd-btn").find((e) => /Cancel|Close|×|Discard/i.test(e.innerText || e.title || ""))?.click()); await L.sleep(600); } };
module.exports = { name: "settings-gears", viewports: ["desktop", "phone"], async run(t, b, vp) {
  const s = await L.session(b, vp); await L.openDash(s); const p = s.page;
  const check = async (where) => {
    s.log.console.length = 0; s.log.pageerrors.length = 0;
    if (/^pop-up #player-/.test(where)) { const bar = await p.evaluate(() => window.__deep(".hd-bar .hd-btn").map((e) => (e.textContent + " " + (e.title || "")).trim()).join("|")); t.ok(!/Settings/.test(bar), where + ": no Settings button (player pop-ups have none)", bar); return; }   // the owner removed the gear from player pop-ups: edit bar is Help, Add card, Cards, Done
    const opened = await L.barBtn(p, "Settings"); if (!t.ok(opened, where + ": Settings button exists")) return;
    await L.sleep(2500);
    const txt = await p.evaluate(() => window.__deep(".hd-modal").map((m) => m.innerText).join("\n"));
    const err = await p.evaluate(() => window.__deep(".hd-error").map((e) => e.innerText).join(" | "));
    t.ok(txt.length > 20 && !err && !BAD.test(txt), where + ": Settings opens without an error message", (err || (txt.match(BAD) || [txt.slice(0, 60)])[0]).slice(0, 120));
    const bad = s.log.console.filter((c) => c.type === "error" && !NOISE.test(c.text)).map((c) => c.text.slice(0, 100)).concat(s.log.pageerrors.map((e) => e.slice(0, 100)));
    t.ok(bad.length === 0, where + ": no console or page error while Settings opens", bad.join(" | "));
    await closeDialog(p);
  };
  // enter edit mode from the gear
  const c = await p.evaluate(() => { const e = window.__deep(".hd-cog")[0].getBoundingClientRect(); return [e.x + e.width / 2, e.y + e.height / 2]; });
  await p.mouse.click(c[0], c[1]); await L.sleep(150); await p.mouse.click(c[0], c[1]); await p.waitForFunction(() => document.documentElement.hasAttribute("data-yadash-edit"), null, { timeout: 15000 }); await L.editReady(p, t); await L.sleep(2500);
  await check("main screen");
  const hashes = await p.evaluate(() => window.__deep("popup-card").map((e) => e._config?.hash || e.getAttribute("hash")).filter((h) => /^#(room|player)-/.test(h)));
  t.ok(hashes.length > 0, "found pop-ups", hashes.length + "");
  for (const h of hashes.slice(0, 12)) { await L.setHash(p, h); await L.sleep(1800); await check("pop-up " + h); await L.clearHash(p); await L.sleep(500); }
  await t.shot(s, "settings-gears"); await s.ctx.close();
} };
