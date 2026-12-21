// Shared helpers for the YADASH e2e suite. Node + Playwright. Deterministic: fixed viewports, token login, waits for the warm-up overlay.
const fs = require("fs"), path = require("path");
const pw = require("playwright");
const H = process.env.HA_URL || "http://localhost:8124", C = H + "/";
const VIEW = process.env.YADASH_PATH || "home-dashboard/0";
const VIEWPORTS = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 900 } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEEP = `window.__deep = (sel, root = document) => { const out = []; const walk = (r) => { r.querySelectorAll(sel).forEach((e) => out.push(e)); r.querySelectorAll("*").forEach((e) => e.shadowRoot && walk(e.shadowRoot)); }; walk(root); return out; };`;

async function token(user = "demo", pass = "demo-demo-1234") {
  const j = (u, b) => fetch(H + u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json());
  const f = await j("/auth/login_flow", { client_id: C, handler: ["homeassistant", null], redirect_uri: C });
  const r = await j("/auth/login_flow/" + f.flow_id, { username: user, password: pass, client_id: C });
  const t = await fetch(H + "/auth/token", { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code: r.result, client_id: C }) }).then((r) => r.json());
  return { ...t, hassUrl: H, clientId: C, expires: Date.now() + 1.8e6 };
}

// One test session: a browser context + page that records console errors/warnings, page errors and failed requests.
// Minimal HA websocket client (node 22 global WebSocket) for scenario set-up: const ha = await L.ha(); await ha.call("config/area_registry/list")
async function ha() {
  const tok = (await token()).access_token; const ws = new WebSocket(H.replace("http", "ws") + "/api/websocket"); let id = 0; const pend = new Map();
  await new Promise((res, rej) => { ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.type === "auth_required") ws.send(JSON.stringify({ type: "auth", access_token: tok })); else if (d.type === "auth_ok") { ws.onmessage = (m2) => { const r = JSON.parse(m2.data); const p = pend.get(r.id); if (p) { pend.delete(r.id); r.success === false ? p.rej(new Error(JSON.stringify(r.error))) : p.res(r.result); } }; res(); } }; ws.onerror = rej; });
  const api = (p, o = {}) => fetch(H + p, { signal: AbortSignal.timeout(90000), ...o, headers: { Authorization: "Bearer " + tok, "content-type": "application/json" } }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => null) }));
  return { call: (type, payload = {}) => new Promise((res, rej) => { const i = ++id; const to = setTimeout(() => { pend.delete(i); rej(new Error("timeout: " + type)); }, 60000); pend.set(i, { res: (v) => { clearTimeout(to); res(v); }, rej: (e) => { clearTimeout(to); rej(e); } }); ws.send(JSON.stringify({ id: i, type, ...payload })); }), api, close: () => ws.close() };
}
async function session(browser, vpName, opts = {}) {
  const ctx = await browser.newContext({ viewport: VIEWPORTS[vpName], deviceScaleFactor: 1, locale: opts.locale || "en-US", ...(opts.touch ? { hasTouch: true, isMobile: true } : {}) });
  const tok = await token(opts.user, opts.pass);   // another demo user (README: the test users)
  await ctx.addInitScript((t) => { localStorage.setItem("hassTokens", JSON.stringify(t)); }, tok);
  if (opts.lang) await ctx.addInitScript((l) => { localStorage.setItem("selectedLanguage", JSON.stringify(l)); }, opts.lang);
  await ctx.addInitScript(DEEP);
  const page = await ctx.newPage();
  const log = { console: [], pageerrors: [], failed: [] };
  // Bubble Card asks for its optional /local/bubble/bubble-modules.yaml; a 404 there is Bubble Card's, not a YADASH error.
  const BUBBLE_OPT = /bubble-modules\.yaml|\/local\/[^/?]+_banner\.png/;   // optional files that may be missing by design: Bubble Card modules, a radio station's banner (/local/<Station>_banner.png, probed while a station plays)
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !BUBBLE_OPT.test((m.location() || {}).url || "")) log.console.push({ type: m.type(), text: m.text().slice(0, 300) }); });
  page.on("pageerror", (e) => log.pageerrors.push(String(e).slice(0, 300)));
  page.on("response", (r) => { if (r.status() >= 400 && !BUBBLE_OPT.test(r.url())) log.failed.push(r.status() + " " + r.url().replace(H, "")); });
  page.on("requestfailed", (r) => log.failed.push("FAILED " + r.url().replace(H, "")));
  return { ctx, page, log, vp: vpName };
}

// Open the dashboard and wait for the warm-up (blur / spinner overlay) to end.
async function openDash(s, hash = "") {
  const p = s.page;
  await p.goto(H + "/" + VIEW + hash, { waitUntil: "domcontentloaded" });
  await p.waitForFunction(() => !!document.querySelector("home-assistant")?.shadowRoot?.querySelector("home-assistant-main"), null, { timeout: 60000 });
  await p.waitForFunction(() => window.__deep("yadash-room-tile, hui-card, ha-card").length > 3, null, { timeout: 90000 }).catch(() => {});
  await settle(p);
}
async function settle(p, max = 40000) {   // overlay gone and DOM quiet
  const t0 = Date.now(); let last = -1, same = 0;
  while (Date.now() - t0 < max) {
    const n = await p.evaluate(() => window.__deep("*").length).catch(() => -1);
    const overlay = await p.evaluate(() => window.__deep("[class*=warmup], [id*=warmup], [class*=loading-overlay], ha-circular-progress, ha-spinner").filter((e) => e.offsetParent !== null && getComputedStyle(e).opacity !== "0").length).catch(() => 0);
    same = n === last ? same + 1 : 0; last = n;
    if (same >= 3 && !overlay) return;
    await sleep(1000);
  }
}
const cardErrors = (p) => p.evaluate(() => window.__deep("hui-error-card, hui-warning").map((e) => { const c = e._config || e.config || {}; return ((c.origConfig && c.origConfig.type) || c.type || e.localName) + ": " + String(c.message || c.error || e.shadowRoot?.textContent || e.textContent || "").replace(/\s+/g, " ").trim().slice(0, 140); }));
// All visible text under the page, shadow DOM included.
const allText = (p) => p.evaluate(() => { const out = []; const walk = (r) => { r.childNodes.forEach((n) => { if (n.nodeType === 3) { const t = n.textContent.trim(); if (t) out.push(t); } else if (n.nodeType === 1) { if (["STYLE", "SCRIPT"].includes(n.tagName)) return; walk(n.shadowRoot || n); if (n.shadowRoot) n.childNodes.forEach(() => {}); } }); }; walk(document.body); return out; });

// Test runner context helpers
function makeT(name, dir) {
  const checks = []; const t = {
    name, dir, checks,
    ok: (c, msg, info = "") => { checks.push({ ok: !!c, msg, info: String(info).slice(0, 400) }); return !!c; },
    skip: (msg) => { checks.push({ ok: false, skip: true, msg }); },
    shot: (s, n) => s.page.screenshot({ path: path.join(dir, n + ".png") }).catch(() => {}),
  };
  return t;
}
// Look again before a check decides that something is missing or wrong: the edit layer and pop-ups can draw late.
// It must show within 0.5 s (SOON_MS). Later is a bug of its own: "slow", with the time. Never (by LATE_MS) is "missing".
const SOON_MS = 500, LATE_MS = 5000;
// timeTo runs fn in the page until it returns a truthy value or max ms pass. Returns { v, ms }: the last value and the time.
async function timeTo(p, fn, arg = null, max = LATE_MS) {
  const t0 = Date.now();
  for (;;) { const v = await p.evaluate(fn, arg).catch(() => undefined); const ms = Date.now() - t0; if (v || ms >= max) return { v, ms }; await sleep(100); }
}
// waitFor: the same retry, up to 0.5 s, and returns only the value.
const waitFor = async (p, fn, arg = null, ms = SOON_MS) => (await timeTo(p, fn, arg, ms)).v;
// soon: a check that fn shows within 0.5 s. Records PASS, or FAIL "slow: N ms" or FAIL "missing after 5 s". Returns the value.
async function soon(t, p, fn, msg, arg = null) {
  const r = await timeTo(p, fn, arg, LATE_MS);
  t.ok(r.v && r.ms <= SOON_MS, msg, !r.v ? "missing after " + LATE_MS / 1000 + " s" : r.ms > SOON_MS ? "slow: " + r.ms + " ms" : r.ms + " ms");
  return r.v;
}
// Edit mode is on and its outlines show (the edit layer is drawn). Use it before any tap or check in edit mode.
// With t, it also checks that the outlines show within 0.5 s after edit mode is on.
async function editReady(p, t = null, ms = 15000) {
  await p.waitForFunction(() => document.documentElement.hasAttribute("data-yadash-edit"), null, { timeout: ms }).catch(() => {});
  const fn = () => window.__deep(".hd-outline").filter((o) => o.offsetWidth > 0).length;
  return t ? soon(t, p, fn, "edit outlines show within 0.5 s after edit mode is on") : (await timeTo(p, fn, null, LATE_MS)).v;
}
// The open pop-up is a fixed div.panel (popup-card). Returns {w,h,text} or null.
const popupOpen = (p, ms = SOON_MS) => waitFor(p, () => { const e = window.__deep("div.panel").find((x) => { const r = x.getBoundingClientRect(); return getComputedStyle(x).position === "fixed" && r.width > 150 && r.height > 80; }); return e ? { w: e.offsetWidth, h: e.offsetHeight, text: (() => { const out = []; const walk = (r) => r.childNodes.forEach((n) => { if (n.nodeType === 3) { const s = n.textContent.trim(); if (s) out.push(s); } else if (n.nodeType === 1 && !["STYLE", "SCRIPT"].includes(n.tagName)) { if (n.shadowRoot) walk(n.shadowRoot); walk(n); } }); walk(e); return out.join(" ").replace(/\s+/g, " ").slice(0, 600); })() } : null; }, null, ms);
const setHash = (p, h) => p.evaluate((x) => { location.hash = x; }, h);
const clearHash = (p) => p.evaluate(() => { history.replaceState(null, "", location.pathname); window.dispatchEvent(new HashChangeEvent("hashchange")); });
// Click a bar button by its label (labels are hidden on a phone, so match textContent / title).
const barBtn = (p, label) => p.evaluate((l) => { const b = window.__deep(".hd-bar .hd-btn").find((e) => (e.textContent + " " + (e.title || "") + " " + (e.getAttribute("aria-label") || "")).includes(l)); if (!b) return false; b.click(); return true; }, label);
const apiToken = async () => (await token()).access_token;
module.exports = { ha, apiToken, SOON_MS, timeTo, waitFor, soon, editReady, popupOpen, setHash, clearHash, barBtn, pw, H, VIEW, VIEWPORTS, sleep, session, openDash, settle, cardErrors, allText, makeT, DEEP };
