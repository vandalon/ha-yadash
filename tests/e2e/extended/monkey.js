// Phase B: seeded random edit-mode sequences with invariants. The seed and the action list are in every finding, so a failure replays.
const path = require("path"); const L = require("../lib"); const S = require("./scan");
const rng = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const getOpts = (p) => p.evaluate(() => document.querySelector("home-assistant").hass.callWS({ type: "yadash/edit/options/get" }).then((r) => ({ o: r.options, rev: r.revision })));
const restore = (p, snap) => p.evaluate(async (s) => { const h = document.querySelector("home-assistant").hass; const g = await h.callWS({ type: "yadash/edit/options/get" }); if (JSON.stringify(g.options) === JSON.stringify(s)) return "same"; await h.callWS({ type: "yadash/edit/restore", options: s, base_revision: g.revision }); return "restored"; }, snap);
module.exports = async function monkey(C) {
  const { b, F, dir, left } = C; const seed = C.seed, steps = C.steps; const R = rng(seed); const pick = (a) => a[Math.floor(R() * a.length)];
  for (const vp of ["desktop", "phone"]) {
    if (left() < 90000) return;
    const sd = path.join(dir, "shots", "monkey-" + vp); require("fs").mkdirSync(sd, { recursive: true });
    const s = await L.session(b, vp); const p = s.page; const acts = []; let snap = null;
    const fail = async (sev, title, evidence) => { const shot = path.join(sd, "fail-" + acts.length + ".png"); await p.screenshot({ path: shot }).catch(() => {}); F.add({ sev, type: "monkey", title, where: `${vp} seed=${seed} step=${acts.length}`, steps: `seed ${seed}, viewport ${vp}, actions: ${acts.slice(-8).join(" > ")}`, evidence, shot }); };
    try {
      await L.openDash(s); snap = (await getOpts(p)).o;
      const c = await p.evaluate(() => { const e = window.__deep(".hd-cog")[0].getBoundingClientRect(); return [e.x + e.width / 2, e.y + e.height / 2]; }); await p.mouse.click(c[0], c[1]); await L.sleep(3000);
      const rooms = await p.evaluate(() => window.__deep("popup-card").map((e) => e._config?.hash).filter((h) => /^#room-/.test(h)));
      const count = () => p.evaluate(() => window.__deep(".hd-outline:not(.hd-merged)").filter((o) => o.offsetWidth > 0).length);
      const hold = async (f, to) => { await p.mouse.move(f[0], f[1]); await p.mouse.down(); await L.sleep(650); for (let i = 1; i <= 10; i++) { await p.mouse.move(f[0] + (to[0] - f[0]) * i / 10, f[1] + (to[1] - f[1]) * i / 10); await L.sleep(50); } await p.mouse.up(); await L.sleep(1200); };
      for (let n = 0; n < steps && left() > 45000; n++) {
        const editing = await p.evaluate(() => document.documentElement.hasAttribute("data-yadash-edit"));
        if (!editing) { const c2 = await p.evaluate(() => { const e = window.__deep(".hd-cog")[0]?.getBoundingClientRect(); return e ? [e.x + e.width / 2, e.y + e.height / 2] : null; }); if (c2) { await p.mouse.click(c2[0], c2[1]); await L.sleep(2500); acts.push("re-enter-edit"); } }
        const a = pick(["select", "select", "drag", "drag", "resize", "resize", "goto", "cancel", "done", "undo"]);
        const before = await count(); const hash0 = await p.evaluate(() => location.hash); let note = a;
        try {
          if (a === "goto") { const h = R() < 0.25 ? "" : pick(rooms); note += " " + (h || "main"); h ? await L.setHash(p, h) : await L.clearHash(p); await L.sleep(1800); }
          else if (a === "select" || a === "drag") { const t = await p.evaluate((k) => { const os = window.__deep(".hd-outline:not(.hd-merged):not(.hd-hdr)").filter((o) => o.offsetWidth > 20 && o.offsetHeight > 20); if (!os.length) return null; const o = os[k % os.length]; const r = o.getBoundingClientRect(); return { at: [r.x + r.width / 2, r.y + r.height / 2], label: (o.getAttribute("aria-label") || "").split(":")[0] }; }, Math.floor(R() * 1000));
            if (t) { note += " " + t.label; if (a === "select") { await p.mouse.click(...t.at); await L.sleep(700); } else await hold(t.at, [t.at[0] + (R() - 0.5) * 240, t.at[1] + (R() - 0.5) * 240]); } }
          else if (a === "resize") { const g = await p.evaluate((k) => { const gs = window.__deep(".hd-resz").filter((e) => e.offsetWidth > 0); if (!gs.length) return null; const r = gs[k % gs.length].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, Math.floor(R() * 1000)); if (g) await hold(g, [g[0] + (R() - 0.5) * 160, g[1] + (R() < 0.3 ? (R() - 0.5) * 100 : 0)]); }
          else if (a === "undo") { const u = await p.evaluate(() => { const bt = window.__deep(".hd-toast button").find((x) => /Undo/i.test(x.textContent)); if (bt) { bt.click(); return true; } return false; }); note += u ? "" : " (none)"; await L.sleep(1500); }
          else if (a === "cancel") { const had = await p.evaluate(() => { const bt = window.__deep(".hd-bar .hd-btn").find((x) => /Cancel/.test(x.textContent)); if (bt) { bt.click(); return true; } return false; }); await L.sleep(700); if (had) { await p.evaluate(() => window.__deep(".hd-modal button").find((e) => /Discard/.test(e.textContent))?.click()); await L.sleep(2500); const now = (await getOpts(p)).o; const d = Object.keys({ ...snap, ...now }).filter((k) => JSON.stringify(snap[k]) !== JSON.stringify(now[k])); acts.push(note); if (d.length) { await fail("high", "Cancel did not restore the saved settings", "changed keys: " + d.join(",")); await restore(p, snap); } continue; } }
          else if (a === "done") { const had = await p.evaluate(() => { const bt = window.__deep(".hd-bar .hd-done")[0]; if (bt) { bt.click(); return true; } return false; }); await L.sleep(5000); if (had) { const r = await restore(p, snap); note += " (restored:" + r + ")"; await L.sleep(3000); } }
        } catch (e) { await fail("med", "Monkey action threw: " + String(e).split("\n")[0].slice(0, 90), String(e).slice(0, 300)); }
        acts.push(note);
        // invariants
        const t0 = Date.now(); const alive = await Promise.race([p.evaluate(() => 1 + 1), L.sleep(5000).then(() => -1)]);
        if (alive !== 2 || Date.now() - t0 > 3000) await fail("high", "Page not responsive after an action", "evaluate took " + (Date.now() - t0) + "ms");
        for (const e of s.log.pageerrors.splice(0)) await fail("high", "Uncaught page error during edit actions: " + e.slice(0, 80), e);
        for (const e of s.log.console.splice(0)) if (e.type === "error" && !/Failed to load resource|ResizeObserver/.test(e.text)) await fail("med", "Console error during edit actions: " + e.text.slice(0, 80), e.text);
        const ce = await L.cardErrors(p); if (ce.length) await fail("high", "Error card after an edit action: " + ce[0].slice(0, 70), ce.join(" | "));
        const after = await count(); const hash1 = await p.evaluate(() => location.hash); const modal = await p.evaluate(() => window.__deep(".hd-modal").some((m) => m.offsetWidth > 0));
        if (modal) { for (const x of await S.rawEntityIds(p)) { const shot = path.join(sd, "id-" + acts.length + ".png"); await p.screenshot({ path: shot }).catch(() => {}); F.add({ sev: "med", type: "text", title: "Raw id shown in an item dialog: " + x.replace(/[a-z0-9_]+$/, "…"), where: `${vp} seed=${seed}`, steps: `edit mode: select an item (${acts.slice(-1)[0]}) and read the dialog`, evidence: x, shot }); } await p.evaluate(() => window.__deep(".hd-modal .hd-x, .hd-modal button").find((e) => /Cancel|×/.test(e.textContent))?.click()); await L.sleep(500); } if (["select", "drag", "resize"].includes(a) && after < before && hash0 === hash1 && !modal) await fail("med", `Item count dropped after ${a} (${before} -> ${after})`, "outlines before/after");
        if (a !== "goto" && after === 0 && await p.evaluate(() => document.documentElement.hasAttribute("data-yadash-edit"))) await fail("med", "No selectable items in edit mode", "0 outlines");
      }
    } catch (e) { await fail("med", "Monkey run failed: " + String(e).split("\n")[0].slice(0, 90), String(e).slice(0, 300)); }
    try { if (snap) { await L.clearHash(p); await restore(p, snap); } } catch (e) { /* best effort */ }
    require("fs").writeFileSync(path.join(dir, `monkey-${vp}-seed${seed}.log`), acts.join("\n")); await s.ctx.close();
  }
};
