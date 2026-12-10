// Edit-mode Settings dialog opens, has its sections and no banned or placeholder text.
const L = require("../lib"); const BANNED = require("../banned");
module.exports = { name: "settings-dialog", viewports: ["desktop", "phone"], async run(t, b, vp) {
  const s = await L.session(b, vp); await L.openDash(s); const p = s.page;
  const c = await p.evaluate(() => { const e = window.__deep(".hd-cog")[0].getBoundingClientRect(); return [e.x + e.width / 2, e.y + e.height / 2]; });
  await p.mouse.click(c[0], c[1]); await L.sleep(150); await p.mouse.click(c[0], c[1]); await p.waitForFunction(() => document.documentElement.hasAttribute("data-yadash-edit"), null, { timeout: 15000 }); await L.editReady(p, t); await L.sleep(2500);
  for (const label of ["Settings", "Add card", "Groups"]) {
    if (!t.ok(await L.barBtn(p, label), label + " button exists")) continue;
    await L.sleep(1500);
    const txt = await p.evaluate(() => window.__deep(".hd-modal").map((m) => m.innerText).join("\n"));
    t.ok(txt.length > 20, label + " dialog opens", txt.slice(0, 60));
    // The Add card dialog lists Home Assistant's "Entity" and "Entity filter" cards by their own names, and our "Entity (default card)": those lines are allowed there.
    const chk = label === "Add card" ? txt.split("\n").filter((l) => !["Entity", "Entity filter", "Entity (default card)"].includes(l.trim())).join("\n") : txt;
    const bad = BANNED.filter((r) => r.test(chk)).map((r) => (chk.match(r) || [""])[0]);
    t.ok(bad.length === 0, label + " dialog has no banned or raw terms", bad.join(", "));
    t.ok(!/tts pill|placeholder|lorem/i.test(txt), label + " dialog has no placeholder text");
    const empty = await p.evaluate(() => window.__deep(".hd-modal label, .hd-modal .hd-lbl, .hd-modal h2, .hd-modal h3").filter((e) => !e.textContent.trim() && !e.querySelector("ha-icon")).length);
    t.ok(empty === 0, label + " dialog has no empty labels", empty + " empty");
    await t.shot(s, "dialog-" + label.replace(/ /g, ""));
    await p.keyboard.press("Escape"); await L.sleep(800);
    let still = await p.evaluate(() => window.__deep(".hd-modal").filter((e) => e.offsetWidth > 0).length);
    if (still) { await p.evaluate(() => window.__deep(".hd-modal .hd-x, .hd-modal .hd-btn").find((e) => /Cancel|Close|×|x/i.test(e.innerText || e.title || "x"))?.click()); await L.sleep(800); still = await p.evaluate(() => window.__deep(".hd-modal").filter((e) => e.offsetWidth > 0).length); }
    t.ok(still === 0, label + " dialog can be closed", still + " still open");
  }
  await s.ctx.close();
} };
