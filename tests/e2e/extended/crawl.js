// Phase A: crawl every view and pop-up, normal and edit mode, phone and desktop. Collect problems, click controls once.
const path = require("path"); const L = require("../lib"); const S = require("./scan");
const SKIP = /delete|remove|reset|restart|reboot|erase|discard|lock|unlock|open|close|cover|garage|alarm|disarm|arm|turn off|power|stop|door|shutter|blind|stuur|sluit/i;
const NOISE = /ResizeObserver loop|favicon|DevTools|GL Driver Message|WebGL/i;
function drain(s) { const o = { c: s.log.console.splice(0), p: s.log.pageerrors.splice(0), f: s.log.failed.splice(0) }; return o; }
async function record(F, s, where, steps, shotDir, tag) {
  const o = drain(s); const shot = path.join(shotDir, tag.replace(/[^\w-]+/g, "_") + ".png");
  const take = async () => { await s.page.screenshot({ path: shot }).catch(() => {}); return shot; };
  for (const e of o.p) F.add({ sev: "high", type: "page-error", title: "Uncaught page error: " + e.slice(0, 100), where, steps, evidence: e, shot: await take() });
  for (const u of o.f) F.add({ sev: "med", type: "request", title: "Failed request: " + u.replace(/\?.*$/, ""), where, steps, evidence: u, shot: await take() });
  for (const c of o.c) { if (NOISE.test(c.text) || /Failed to load resource/.test(c.text)) continue; F.add({ sev: c.type === "error" ? "med" : "low", type: "console-" + c.type, title: "Console " + c.type + ": " + c.text.slice(0, 100), where, steps, evidence: c.text, shot: await take() }); }
}
async function scanPage(F, s, where, steps, dir, tag, vp) {
  const p = s.page;
  for (const e of await L.cardErrors(p)) F.add({ sev: "high", type: "error-card", title: "Error card: " + e.slice(0, 90), where, steps, evidence: e, shot: await p.screenshot({ path: path.join(dir, tag + "_err.png") }).then(() => path.join(dir, tag + "_err.png")).catch(() => null) });
  const tx = await S.textIssues(p); const seen = new Set();
  for (const t of tx) { const k = t.match + "|" + t.text; if (seen.has(k)) continue; seen.add(k); const raw = /undefined|null|NaN|object Object|\{\{/.test(t.match) || /^[a-z_]+\.[a-z0-9_]+$/.test(t.match); F.add({ sev: raw || /tts pill|Home carousel|[Tt]alk field|[Qq]uick phrase|\bcogs?\b/i.test(t.match) ? "med" : "low", type: "text", title: (raw ? "Raw value shown: " : "Banned term shown: ") + t.match, where, steps, evidence: "text: " + t.text, shot: await p.screenshot({ path: path.join(dir, tag + "_txt.png") }).then(() => path.join(dir, tag + "_txt.png")).catch(() => null) }); }
  const ly = await S.layoutIssues(p, vp);
  const add = (k, title, sev) => { if (ly[k].length) F.add({ sev, type: "layout-" + k, title, where, steps, evidence: ly[k].join(" | ") }); };
  add("tap", "Tap targets smaller than 44 px on the phone", "low"); add("clip", "Text clipped by its box", "low"); add("outside", "Element reaches outside the viewport", "low"); add("empty", "Control without a label or icon", "low");
  await record(F, s, where, steps, dir, tag);
}
async function views(s) { return s.page.evaluate(() => document.querySelector("home-assistant").hass.callWS({ type: "lovelace/config", url_path: "home-dashboard" }).then((c) => (c.views || []).map((v, i) => ({ i, path: v.path || String(i) }))).catch(() => [{ i: 0, path: "0" }])); }
async function enterEdit(p) { const c = await p.evaluate(() => { const e = window.__deep(".hd-cog")[0]?.getBoundingClientRect(); return e ? [e.x + e.width / 2, e.y + e.height / 2] : null; }); if (!c) return false; await p.mouse.click(c[0], c[1]); await p.waitForFunction(() => document.documentElement.hasAttribute("data-yadash-edit"), null, { timeout: 15000 }).catch(() => {}); await L.sleep(2500); return true; }
async function leaveEdit(p) { await p.evaluate(() => window.__deep(".hd-bar .hd-btn").find((b) => /Cancel/.test(b.textContent))?.click()); await L.sleep(600); await p.evaluate(() => window.__deep(".hd-modal button").find((e) => /Discard/.test(e.textContent))?.click()); await L.sleep(1200); await p.evaluate(() => window.__deep(".hd-bar .hd-done")[0]?.click()); await L.sleep(2000); }

module.exports = async function crawl(C) {
  const { b, F, dir, left } = C;
  for (const [vp, mode] of C.combos || [["phone", "normal"], ["phone", "edit"], ["desktop", "normal"], ["desktop", "edit"]]) {
    if (left() < 60000) return;
    const sd = path.join(dir, "shots", `crawl-${C.tag || "base"}-${vp}-${mode}`); require("fs").mkdirSync(sd, { recursive: true });
    const s = await L.session(b, vp, { lang: C.lang }); const p = s.page; const base = (C.tag ? C.tag + " " : "") + `${vp}/${mode}`;
    try {
      await L.openDash(s); await record(F, s, base + " load", "open the dashboard on " + vp, sd, "load");
      const vs = await views(s);
      for (const v of vs.slice(1)) { await p.goto(L.H + "/home-dashboard/" + v.path, { waitUntil: "domcontentloaded" }); await L.sleep(4000); await scanPage(F, s, base + " view " + v.path, `open /home-dashboard/${v.path}`, sd, "view" + v.i, vp); }
      if (vs.length > 1) await L.openDash(s);
      if (mode === "edit" && !(await enterEdit(p))) { F.add({ sev: "high", type: "edit", title: "Edit mode could not be entered", where: base, steps: "tap the cog" }); continue; }
      await scanPage(F, s, base + " main", `open the dashboard (${mode} mode)`, sd, "main", vp);
      const hashes = await p.evaluate(() => window.__deep("popup-card").map((e) => e._config?.hash).filter(Boolean));
      for (const h of hashes) {
        if (left() < 30000) break; if (/camera|doorbell|cam\b/i.test(h)) continue;
        await L.setHash(p, h); await L.sleep(1800);
        const pu = await L.popupOpen(p);
        if (!pu) { F.add({ sev: "med", type: "popup", title: "Pop-up does not open: " + h.replace(/\d+/g, "#"), where: `${base} ${h}`, steps: `${mode} mode: open ${h}` }); continue; }
        await scanPage(F, s, `${base} ${h}`, `${mode} mode on ${vp}: open the pop-up ${h}`, sd, "pop" + h.replace("#", "-"), vp);
        if (mode === "normal") {   // tap every safe control once
          const n = await p.evaluate((skip) => { const re = new RegExp(skip, "i"); const root = window.__deep("div.panel")[0]; if (!root) return 0; const els = []; const w = (r) => r.querySelectorAll("button, [role=button], mushroom-chip, ha-icon-button").forEach((e) => els.push(e)); const walk = (r) => { w(r); r.querySelectorAll("*").forEach((e) => e.shadowRoot && walk(e.shadowRoot)); }; walk(root); window.__ctl = els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !re.test((e.textContent || "") + (e.getAttribute("aria-label") || "") + (e.title || "")); }).slice(0, 12); return window.__ctl.length; }, SKIP.source);
          for (let i = 0; i < n; i++) {
            const lbl = await p.evaluate((i) => { const e = window.__ctl[i]; if (!e) return null; const l = (e.getAttribute("aria-label") || e.title || e.textContent || e.localName).trim().slice(0, 40); e.click(); return l; }, i);
            await L.sleep(500); await record(F, s, `${base} ${h}`, `tap "${lbl}" in ${h}`, sd, "click" + i, "");
            if (!(await L.popupOpen(p))) { await L.setHash(p, h); await L.sleep(1200); }
          }
        }
        await L.clearHash(p); await L.sleep(500); drain(s);
      }
      if (mode === "edit") for (const label of ["Add card", "Groups", "Settings"]) {   // every dialog opens, closes with Esc
        await L.clearHash(p); await L.sleep(400);
        if (!(await L.barBtn(p, label))) { F.add({ sev: "med", type: "edit", title: `Edit bar has no "${label}" button`, where: base, steps: "enter edit mode" }); continue; }
        await L.sleep(1500); await scanPage(F, s, `${base} ${label} dialog`, `edit mode: tap ${label}`, sd, "dlg-" + label.replace(/ /g, ""), vp);
        await p.keyboard.press("Escape"); await L.sleep(700);
        const open = await p.evaluate(() => window.__deep(".hd-modal").filter((e) => e.offsetWidth > 0).length);
        if (open) { F.add({ sev: "med", type: "dialog", title: `${label} dialog does not close with Esc`, where: base, steps: `edit mode: tap ${label}, press Esc`, shot: await p.screenshot({ path: path.join(sd, "noesc-" + label.replace(/ /g, "") + ".png") }).then(() => path.join(sd, "noesc-" + label.replace(/ /g, "") + ".png")).catch(() => null) }); await p.evaluate(() => window.__deep(".hd-modal .hd-x")[0]?.click()); await L.sleep(500); }
      }
      if (mode === "edit") await leaveEdit(p);
    } catch (e) { F.add({ sev: "med", type: "crawler", title: "Crawler step failed: " + String(e).split("\n")[0].slice(0, 100), where: base, steps: "see crawl.js", evidence: String(e).slice(0, 300) }); }
    await s.ctx.close();
  }
};
