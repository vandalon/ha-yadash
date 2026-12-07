// UI walk of a Home Assistant flow dialog (see ../UI-TEST-PLAN.md part C): the first set-up of YADASH, or its Configure flow.
// At every step it takes a picture at three sizes and tests that the dialog fits. It CHANGES the Home Assistant it runs on: use a worker copy.
// HA_URL=http://localhost:8125 node extended/uiwizard.js --flow setup|configure --picks "Wizard|Set up step by step" --out <dir> [--stop-before-finish]
const fs = require("fs"), path = require("path"); const L = require("../lib");
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const flow = arg("--flow", "setup"), picks = arg("--picks", "").split(";;").filter(Boolean).map((x) => new RegExp(x, "i")), name = arg("--name", flow), maxSteps = parseInt(arg("--max", "14"));
const dir = path.join(arg("--out", path.join(require("os").homedir(), "yadash-demo", "results", "ui-wizard")), name); fs.mkdirSync(dir, { recursive: true });
const SIZES = { p375: { width: 375, height: 812 }, tablet: { width: 768, height: 1024 }, desktop: { width: 1280, height: 900 } }; const sleep = L.sleep;

const INFO = () => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== "hidden"; };
  const host = window.__deep("dialog-data-entry-flow, dialog-box, ha-dialog, ha-wa-dialog, ha-md-dialog").filter((e) => e.shadowRoot || e.children.length);
  const inside = host.flatMap((h) => [h, ...window.__deep("*", h), ...(h.shadowRoot ? window.__deep("*", h.shadowRoot) : [])]).filter((e) => e instanceof HTMLElement && vis(e));
  if (!inside.length) return null;
  const surf = inside.filter((e) => e.matches("dialog, .mdc-dialog__surface, [role=dialog], [role=alertdialog], .dialog, [part~=dialog], [part~=panel]")).sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0];
  if (!surf) return null; const r = surf.getBoundingClientRect(); const W = innerWidth, H = innerHeight; const issues = [];
  if (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1) issues.push("dialog outside the screen: " + [r.left, r.top, r.right, r.bottom].map(Math.round).join(","));
  const leaf = inside.filter((e) => !e.children.length && (e.textContent || "").trim() && !["STYLE", "SCRIPT"].includes(e.tagName));
  for (const e of leaf) { const x = e.getBoundingClientRect(); if (x.right > r.right + 2 || x.left < r.left - 2) issues.push("text outside the dialog: " + e.textContent.trim().slice(0, 50)); if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== "visible" && getComputedStyle(e).textOverflow !== "ellipsis") issues.push("text clipped: " + e.textContent.trim().slice(0, 50)); }
  for (const e of inside) if (e.scrollWidth > e.clientWidth + 6 && /auto|scroll/.test(getComputedStyle(e).overflowX) && e.clientWidth > 80) issues.push("sideways scroll in " + e.localName + (e.className && typeof e.className === "string" ? "." + e.className.split(" ")[0] : ""));
  const step = inside.find((e) => /^step-flow-/.test(e.localName)); const text = [...new Set(leaf.map((e) => e.textContent.trim()))].join(" | ").slice(0, 900);
  const opts = inside.filter((e) => e.matches("ha-md-list-item, ha-list-item, mwc-list-item, ha-list-item-button")).map((e) => e.textContent.trim().replace(/\s+/g, " ").slice(0, 80));
  const btns = inside.filter((e) => e.matches("ha-button, mwc-button, button")).map((e) => (e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40)).filter(Boolean);
  const fields = inside.filter((e) => e.matches("ha-form *")).filter((e) => /^(ha-textfield|ha-selector-[a-z]+|ha-formfield|ha-switch|ha-checkbox|ha-select)$/.test(e.localName)).map((e) => e.localName);
  return { step: step ? step.localName : "", rect: [r.left, r.top, r.width, r.height].map(Math.round), issues: [...new Set(issues)].slice(0, 12), text, opts: [...new Set(opts)], btns: [...new Set(btns)], fields: [...new Set(fields)] };
};
const CLICK = (re) => { const rx = new RegExp(re.source, re.flags); const host = window.__deep("dialog-data-entry-flow, dialog-box, ha-dialog, ha-wa-dialog, ha-md-dialog"); const all = host.flatMap((h) => [...window.__deep("*", h), ...(h.shadowRoot ? window.__deep("*", h.shadowRoot) : [])]).filter((e) => e.offsetWidth > 0 && e.matches("ha-md-list-item, ha-list-item, mwc-list-item, ha-list-item-button, ha-button, mwc-button, button")); const e = all.find((x) => rx.test((x.textContent || "").trim().replace(/\s+/g, " "))); if (!e) return null; e.scrollIntoView({ block: "center" }); e.click(); return (e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60); };

(async () => {
  const b = await L.pw.chromium.launch(); L.VIEWPORTS.wiz = SIZES.desktop; const s = await L.session(b, "wiz"); const p = s.page; const log = [];
  await s.ctx.addInitScript(() => localStorage.setItem("selectedTheme", JSON.stringify({ dark: true })));
  if (flow === "setup") await p.goto(L.H + "/config/integrations/dashboard/add?domain=yadash", { waitUntil: "domcontentloaded" });
  else { await p.goto(L.H + "/config/integrations/integration/yadash", { waitUntil: "domcontentloaded" }); await sleep(6000); const c = await p.evaluate(() => { const e = window.__deep("ha-button, mwc-button, ha-icon-button, a, ha-md-menu-item, ha-list-item").filter((x) => x.offsetWidth > 0).find((x) => /^Configure$/i.test((x.textContent || "").trim()) || /configure/i.test(x.getAttribute("aria-label") || x.title || "")); if (!e) return false; e.click(); return true; }); if (!c) log.push({ error: "no Configure button" }); }
  await sleep(6000);
  for (let i = 0; i < maxSteps; i++) {
    await p.setViewportSize(SIZES.desktop); await sleep(700); const info = await p.evaluate(INFO).catch((e) => ({ err: String(e) }));
    if (!info) { log.push({ i, end: "no dialog", url: p.url() }); break; }
    const entry = { i, ...info, sizes: {} };
    for (const [k, v] of Object.entries(SIZES)) { await p.setViewportSize(v); await sleep(900); const x = await p.evaluate(INFO).catch(() => null); const f = path.join(dir, `step${String(i).padStart(2, "0")}-${k}.jpg`); await p.screenshot({ path: f, type: "jpeg", quality: 70 }); entry.sizes[k] = { rect: x && x.rect, issues: x ? x.issues : ["dialog not found at this size"], shot: f }; }
    await p.setViewportSize(SIZES.desktop); await sleep(500);
    entry.console = s.log.console.splice(0).map((c) => c.type + ": " + c.text.slice(0, 160)); entry.pageerrors = s.log.pageerrors.splice(0);
    const text = info.text || ""; let did = null;
    if (process.argv.includes("--stop-before-finish") && /creates? the dashboard|Finish|Success|Created configuration/i.test(text) && i > 1 && !picks.length) { entry.stopped = true; log.push(entry); break; }
    if (picks.length) { did = await p.evaluate(CLICK, { source: picks[0].source, flags: "i" }).catch(() => null); if (did) picks.shift(); }
    if (!did) did = await p.evaluate(CLICK, { source: "^(Submit|Next|OK|Finish|Yes|Continue|Skip and finish)$", flags: "i" }).catch(() => null);
    entry.clicked = did; log.push(entry); if (!did) break; await sleep(4500);
  }
  fs.writeFileSync(path.join(dir, "walk.json"), JSON.stringify(log, null, 1)); await b.close();
  for (const e of log) console.log(`#${e.i} ${e.step || e.end || e.error || ""} | ${(e.text || "").slice(0, 110)} | opts: ${(e.opts || []).join(" / ").slice(0, 120)} | btns: ${(e.btns || []).join(",")} | clicked: ${e.clicked} | issues: ${JSON.stringify(Object.fromEntries(Object.entries(e.sizes || {}).map(([k, v]) => [k, v.issues])))}${e.console && e.console.length ? " | console: " + e.console.join(" ; ").slice(0, 200) : ""}`);
})();
