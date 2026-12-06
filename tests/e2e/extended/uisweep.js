// UI sweep (see ../UI-TEST-PLAN.md part A): every view, pop-up, edit-mode screen and dialog at one size and one theme. Look only: it never saves,
// it leaves edit mode with a reload, and it answers every call_service in the browser itself, so no tap reaches a device.
// node extended/uisweep.js --size p375|tablet|desktop --theme dark|light --mode normal|edit --out <dir> [--lang nl|de] [--only text]
const fs = require("fs"), path = require("path"); const L = require("../lib"); const S = require("./scan"); const { Findings } = require("./findings");
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const SIZES = { p375: { width: 375, height: 812, touch: true }, tablet: { width: 768, height: 1024, touch: true }, desktop: { width: 1280, height: 900, touch: false } };
const size = arg("--size", "desktop"), theme = arg("--theme", "dark"), mode = arg("--mode", "normal"), only = arg("--only", "");
const combo = `${size}-${theme}-${mode}`; const dir = path.join(arg("--out", path.join(require("os").homedir(), "yadash-demo", "results", "ui-sweep")), combo);
fs.mkdirSync(path.join(dir, "shots"), { recursive: true });
const sleep = L.sleep; const touch = SIZES[size].touch; const oldVp = touch && size === "p375" ? "phone" : "desktop";

// In-page scanner. Returns plain data. ctx = "view" | "popup" | "dialog".
const SCAN = (ctx) => {
  const W = innerWidth, H = innerHeight, out = { overflowX: 0, covered: [], popupOut: null, textOut: [], contrast: [], parity: [], gear: null };
  const up = (e) => e.parentNode instanceof ShadowRoot ? e.parentNode.host : e.parentNode;
  const has = (a, b) => { for (let n = b; n; n = up(n)) if (n === a) return true; return false; };   // a contains b in the composed tree
  const sig = (e) => { const h = e.getRootNode().host; return (h ? h.localName + ">" : "") + e.localName + (typeof e.className === "string" && e.className ? "." + e.className.trim().split(/\s+/).slice(0, 2).join(".") : "") + (e.getAttribute("aria-label") ? "[" + e.getAttribute("aria-label").slice(0, 24) + "]" : ""); };
  const top = (x, y) => { let e = document.elementFromPoint(x, y); while (e && e.shadowRoot) { const n = e.shadowRoot.elementFromPoint(x, y); if (!n || n === e) break; e = n; } return e; };
  const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 2 && r.height > 2 && c.visibility !== "hidden" && c.display !== "none" && +c.opacity > 0.05 && r.bottom > 0 && r.top < H && r.right > 0 && r.left < W; };
  const inter = "button, [role=button], a[href], input, select, ha-switch, mushroom-chip, ha-icon-button, .hd-btn, .hd-cog, yadash-room-tile";
  const doc = document.scrollingElement; out.overflowX = Math.max(0, doc.scrollWidth - W);
  const all = window.__deep("*").filter((e) => e instanceof HTMLElement);
  const box = ctx === "dialog" ? window.__deep(".hd-modal").filter(vis).pop() : ctx === "popup" ? window.__deep("div.panel").find((x) => getComputedStyle(x).position === "fixed" && x.offsetWidth > 150) : null;
  // 1. a control whose centre is under another element
  const seen = new Set();
  for (const e of all) {
    if (!e.matches(inter) || !vis(e)) continue; const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const t = top(x, y); if (!t || has(e, t) || has(t, e)) continue;
    const tc = getComputedStyle(t); if (tc.pointerEvents === "none") continue;
    const ed = (n) => { for (; n; n = up(n)) if (n.classList && (n.classList.contains("hd-cog") || n.classList.contains("hd-bar"))) return true; return false; };
    const cardOf = (n) => { for (; n; n = up(n)) if (["hui-card", "yadash-room-tile"].includes(n.localName)) return n; return null; };
    const eEd = ed(e), tEd = ed(t); if (eEd && tEd) continue;
    if (!eEd && !tEd) { if (box && !has(box, e)) continue; const a = cardOf(e), b2 = cardOf(t); if (!a || !b2 || a === b2 || has(a, b2) || has(b2, a)) continue; }
    else if (eEd && box && ctx === "dialog") continue;   // a dialog over the edit bar is normal
    const k = sig(e) + " under " + sig(t); if (seen.has(k)) continue; seen.add(k);
    out.covered.push({ what: sig(e), by: sig(t), gear: eEd || tEd, at: Math.round(x) + "," + Math.round(y) });
  }
  out.covered = out.covered.slice(0, 15);
  const cog = window.__deep(".hd-cog").find(vis) || null; if (cog) { const r = cog.getBoundingClientRect(); out.gear = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), inside: r.left >= 0 && r.top >= 0 && r.right <= W && r.bottom <= H }; }
  // 2. a pop-up or dialog that is larger than the screen
  if (box) { const r = box.getBoundingClientRect(); if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) out.popupOut = [r.left, r.top, r.right, r.bottom].map(Math.round).join(","); }
  // 3. text that sticks out of its card, 4. low contrast
  const rgba = (s) => { const m = s.match(/[\d.]+/g); return m ? [+m[0], +m[1], +m[2], m[3] === undefined ? 1 : +m[3]] : null; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const tSeen = new Set(), cSeen = new Set();
  for (const e of all) {
    if (e.children.length || !(e.textContent || "").trim() || !vis(e) || ["STYLE", "SCRIPT"].includes(e.tagName)) continue;
    const r = e.getBoundingClientRect(); const txt = e.textContent.trim().slice(0, 40);
    let card = null; for (let n = up(e); n; n = up(n)) if (n.localName === "ha-card") { card = n; break; }
    if (card) { const c = card.getBoundingClientRect(); if (c.width > 20 && (r.right > c.right + 3 || r.left < c.left - 3 || r.bottom > c.bottom + 4)) { const k = sig(card) + "|" + txt; if (!tSeen.has(k)) { tSeen.add(k); out.textOut.push(sig(e) + " '" + txt + "' in " + sig(card)); } } }
    const fg = rgba(getComputedStyle(e).color); if (!fg || fg[3] < 0.5) continue;
    let bg = null; for (let n = e; n && n.nodeType === 1; n = up(n)) { const c = getComputedStyle(n); if (c.backgroundImage !== "none") break; const b = rgba(c.backgroundColor); if (b && b[3] >= 0.7) { bg = b; break; } }
    if (bg) { const a = lum(fg), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (ratio < 2.2) { const k = sig(e); if (!cSeen.has(k)) { cSeen.add(k); out.contrast.push(sig(e) + " '" + txt + "' " + ratio.toFixed(1)); } } }
  }
  out.textOut = out.textOut.slice(0, 10); out.contrast = out.contrast.slice(0, 10);
  // 5. the same card on the main screen and in a pop-up
  for (const e of all) {
    if (!/^(yadash-|mushroom-.*-card$|advanced-media-card$|hui-tile-card$|price-bars$|alert-glance$)/.test(e.localName) || !vis(e)) continue;
    const card = e.shadowRoot && e.shadowRoot.querySelector("ha-card"); const c = card ? getComputedStyle(card) : null; const r = e.getBoundingClientRect();
    const leaf = [...(e.shadowRoot ? window.__deep("*", e.shadowRoot) : [])].find((x) => !x.children.length && (x.textContent || "").trim() && x.offsetWidth > 0 && !["STYLE", "SCRIPT"].includes(x.tagName));
    out.parity.push({ t: e.localName, h: Math.round(r.height), rad: c ? c.borderRadius : "", pad: c ? c.padding : "", bg: c ? c.backgroundColor : "", fs: leaf ? getComputedStyle(leaf).fontSize : "" });
  }
  return out;
};

(async () => {
  const F = new Findings(dir, path.join(__dirname, "known-issues.txt")); const b = await L.pw.chromium.launch();
  L.VIEWPORTS[size] = { width: SIZES[size].width, height: SIZES[size].height };
  const s = await L.session(b, size, { touch, lang: arg("--lang", "") || undefined }); const p = s.page; const parity = []; const index = [];   // --lang nl|de: the language of the browser
  let blocked = 0, cur = "start"; const calls = [];
  await p.routeWebSocket(/\/api\/websocket/, (ws) => {   // answer service calls here: nothing reaches Home Assistant
    const server = ws.connectToServer();
    ws.onMessage((m) => { try { const d = JSON.parse(m); if (d && d.type === "call_service") { blocked++; calls.push({ at: cur, svc: d.domain + "." + d.service, target: JSON.stringify(d.target || d.service_data || {}).slice(0, 120) }); ws.send(JSON.stringify({ id: d.id, type: "result", success: true, result: { context: { id: "blocked" } } })); return; } } catch (e) { /* not JSON */ } server.send(m); });
  });
  const where = (n) => `${size}/${theme}/${mode} ${n}`;
  const shot = async (tag) => { const f = path.join(dir, "shots", tag.replace(/[^a-z0-9-]+/gi, "_") + ".jpg"); await p.screenshot({ path: f, type: "jpeg", quality: 70 }).catch(() => {}); return f; };
  const scan = async (name, ctx) => {
    cur = name; const f = await shot(name); index.push({ name, ctx, shot: f }); const w = where(name), steps = `${size} ${theme} ${mode}: ${name}`;
    const add = (sev, type, title, evidence) => F.add({ sev, type, title, where: w, steps, evidence: String(evidence || "").slice(0, 500), shot: f });
    for (const c of s.log.console.splice(0)) { if (/ResizeObserver loop|Failed to load resource|preload|deprecat/i.test(c.text)) continue; add(c.type === "error" ? "med" : "low", "console-" + c.type, "Console " + c.type + ": " + c.text.slice(0, 100), c.text); }
    for (const e of s.log.pageerrors.splice(0)) add("high", "page-error", "Uncaught error: " + e.slice(0, 100), e);
    for (const r of s.log.failed.splice(0)) { if (/camera_proxy|\/api\/image|media_player_proxy|favicon|\.map$/.test(r)) continue; add("low", "request", "Failed request: " + r.replace(/[?].*/, "").replace(/\d{3,}/g, "#").slice(0, 90), r); }
    for (const e of await L.cardErrors(p).catch(() => [])) add("high", "error-card", "Error card: " + e.slice(0, 90), e);
    const tx = await S.textIssues(p).catch(() => []); for (const t of tx || []) add(/undefined|null|NaN|object Object|\{\{/.test(t.match) ? "med" : "low", "text", "Raw or banned text: " + t.match, t.text);
    const lay = await S.layoutIssues(p, oldVp).catch(() => null);
    if (lay) { if (lay.clip.length) add("low", "layout-clip", "Text clipped by its box: " + lay.clip[0].slice(0, 70), lay.clip.join(" | ")); if (lay.outside.length) add("med", "layout-outside", "Element outside the screen: " + lay.outside[0].slice(0, 70), lay.outside.join(" | ")); if (lay.tap.length && size === "p375") add("low", "layout-tap", "Small tap target: " + lay.tap[0].replace(/\d+x\d+/, "").slice(0, 60), lay.tap.join(" | ")); }
    const r = await p.evaluate(SCAN, ctx).catch((e) => ({ err: String(e) })); if (r.err) { add("low", "sweep", "Scanner failed", r.err); return r; }
    if (r.overflowX > 2) add("med", "overflow-x", `Page is wider than the screen (${ctx})`, r.overflowX + " px");
    for (const c of r.covered) add(c.gear ? "high" : "med", c.gear ? "covered-gear" : "covered", `${c.gear ? "Edit control" : "Control"} under another element: ${c.what} under ${c.by}`, JSON.stringify(c));
    if (r.gear && !r.gear.inside) add("high", "gear-out", "Edit gear is partly outside the screen", JSON.stringify(r.gear));
    if (r.popupOut) add("med", "popup-out", `${ctx === "dialog" ? "Dialog" : "Pop-up"} is larger than the screen`, r.popupOut);
    if (r.textOut.length) add("med", "text-out", "Text sticks out of its card: " + r.textOut[0].slice(0, 80), r.textOut.join(" | "));
    if (r.contrast.length) add("low", "contrast", "Low contrast text: " + r.contrast[0].slice(0, 80), r.contrast.join(" | "));
    for (const x of r.parity) parity.push({ ...x, ctx, name });
    return r;
  };
  await s.ctx.addInitScript(() => { window.__scroller = () => { const v = window.__deep("hui-view, hui-sections-view, hui-masonry-view, hui-panel-view")[0]; const c = [document.scrollingElement]; for (let n = v; n; n = n.parentNode instanceof ShadowRoot ? n.parentNode.host : n.parentNode) if (n.nodeType === 1) c.push(n); return c.find((e) => e.scrollHeight > e.clientHeight + 40 && (e === document.scrollingElement || /auto|scroll/.test(getComputedStyle(e).overflowY))) || document.scrollingElement; }; });
  const scrollMain = (end) => p.evaluate((end) => { const e = window.__scroller(); e.scrollTop = end ? e.scrollHeight : 0; }, end);
  const anchor = () => p.evaluate(() => { const v = window.__deep("hui-view, hui-sections-view, hui-masonry-view, hui-panel-view")[0]; const sc = window.__scroller(); return { top: v ? Math.round(v.getBoundingClientRect().top) : 0, y: Math.round(sc.scrollTop), can: sc.scrollHeight > sc.clientHeight + 40 }; });
  const panelBox = () => p.evaluate(() => { const e = window.__deep("div.panel").find((x) => getComputedStyle(x).position === "fixed" && x.offsetWidth > 150); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: Math.min(innerHeight - 60, r.top + r.height / 2) }; });
  const cdp = await s.ctx.newCDPSession(p);
  const scrollLock = async (name) => {   // scroll far past the end of the pop-up: the page behind must not move
    const a = await anchor(); const c = await panelBox(); if (!c) return;
    if (touch) { for (let i = 0; i < 2; i++) await cdp.send("Input.synthesizeScrollGesture", { x: c.x, y: c.y, yDistance: -900, speed: 3000, gestureSourceType: "touch" }).catch(() => {}); }
    else { await p.mouse.move(c.x, c.y); for (let i = 0; i < 4; i++) { await p.mouse.wheel(0, 2500); await sleep(120); } }
    await sleep(500); const z = await anchor();
    if (Math.abs(z.top - a.top) > 4 || Math.abs(z.y - a.y) > 4) F.add({ sev: "med", type: "scroll-behind", title: "Page scrolls behind an open pop-up (" + (touch ? "touch" : "wheel") + ")", where: where(name), steps: `open ${name}, scroll past its end`, evidence: `page moved ${z.y - a.y || a.top - z.top} px`, shot: await shot(name + "-scrolled") });
  };
  const jump = async (name) => {   // cards that move after the first paint
    await p.evaluate(() => { window.__snap = window.__deep("hui-card, yadash-room-tile").filter((e) => e.offsetWidth > 0).map((e) => { const r = e.getBoundingClientRect(); return { e, t: r.top + scrollY, l: r.left, h: r.height }; }); });
    await L.settle(p, 25000);
    const m = await p.evaluate(() => (window.__snap || []).filter((x) => x.e.isConnected).map((x) => { const r = x.e.getBoundingClientRect(); return { n: (x.e.firstElementChild || x.e).localName, dt: Math.round(r.top + scrollY - x.t), dh: Math.round(r.height - x.h) }; }).filter((x) => Math.abs(x.dt) > 8 || Math.abs(x.dh) > 8));
    if (m.length) F.add({ sev: m.length > 3 ? "med" : "low", type: "late-jump", title: `Cards move after the first paint (${name.replace(/^view /, "")})`, where: where(name), steps: `load ${name}, compare 1 s after the cards show with the settled page`, evidence: m.length + " cards: " + m.slice(0, 6).map((x) => `${x.n} top${x.dt >= 0 ? "+" : ""}${x.dt} h${x.dh >= 0 ? "+" : ""}${x.dh}`).join(", ") });
  };
  const goView = async (vpath, name) => {
    await p.goto(L.H + "/home-dashboard/" + vpath, { waitUntil: "domcontentloaded" });
    await p.waitForFunction(() => window.__deep && window.__deep("yadash-room-tile, hui-card, ha-card").length > 3, null, { timeout: 60000 }).catch(() => {});
    await sleep(1000); if (name) await jump(name); else await L.settle(p, 25000);
  };
  const modals = () => p.evaluate(() => window.__deep(".hd-modal").filter((e) => e.offsetWidth > 0).length);
  const focusTrap = async (name) => {
    const outs = []; for (let i = 0; i < 18; i++) { await p.keyboard.press("Tab"); const o = await p.evaluate(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; if (!a || a === document.body) return "body"; for (let n = a; n; n = n.parentNode instanceof ShadowRoot ? n.parentNode.host : n.parentNode) if (n.classList && n.classList.contains("hd-modal")) return ""; return a.localName + (a.className && typeof a.className === "string" ? "." + a.className.split(" ")[0] : ""); }); if (o) outs.push(o); }
    if (outs.length) F.add({ sev: "low", type: "focus", title: "Tab leaves the open dialog: " + name.replace(/ \d+$/, ""), where: where(name), steps: `open ${name}, press Tab 18 times`, evidence: [...new Set(outs)].join(", ") });
  };

  try {
    const cfg = await (async () => { await goView("home"); await p.evaluate((d) => document.querySelector("home-assistant").dispatchEvent(new CustomEvent("settheme", { detail: { dark: d } })), theme === "dark"); await sleep(1200);   // the theme of this browser profile only
       return p.evaluate(() => document.querySelector("home-assistant").hass.callWS({ type: "lovelace/config", url_path: "home-dashboard" })); })();
    const views = cfg.views.map((v) => v.path); const hashes = [...new Set((JSON.stringify(cfg).match(/"hash":"#[^"]+"/g) || []).map((x) => x.slice(8, -1)))].filter((h) => !only || h.includes(only));
    if (mode === "normal") {
      for (const v of views) { if (only && v !== "home") continue; await goView(v, "view " + v); await scan("view " + v, "view"); if (v === "home") { await scrollMain(true); await sleep(700); await scan("view home bottom", "view"); await scrollMain(false); } }
      await goView("home");
      for (const h of hashes) {
        await L.setHash(p, h); await sleep(1500); const pu = await L.popupOpen(p);
        if (!pu) { F.add({ sev: "med", type: "popup", title: "Pop-up does not open: " + h, where: where(h), steps: "open " + h }); continue; }
        await sleep(900); await scan("pop " + h, "popup"); await scrollLock("pop " + h);
        if (!touch) { await p.keyboard.press("Escape"); await sleep(600); if (await L.popupOpen(p)) F.add({ sev: "low", type: "esc", title: "Pop-up does not close with Esc", where: where(h), steps: `open ${h}, press Esc` }); }
        await L.clearHash(p); await sleep(400); await scrollMain(false); s.log.console.splice(0);
      }
    } else {
      const enter = async () => { const c = await p.evaluate(() => { const e = window.__deep(".hd-cog").find((x) => x.offsetWidth > 0); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); if (!c) return false; await p.mouse.click(c[0], c[1]); await p.waitForFunction(() => window.__deep(".hd-bar").some((e) => e.offsetWidth > 0), null, { timeout: 15000 }).catch(() => {}); await sleep(1200); return p.evaluate(() => window.__deep(".hd-bar").some((e) => e.offsetWidth > 0)); };
      if (!(await enter())) { F.add({ sev: "high", type: "edit", title: "Edit mode could not be entered", where: where("home"), steps: "tap the gear", shot: await shot("no-edit") }); }
      else {
        await scan("edit home", "view"); await scrollMain(true); await sleep(700); await scan("edit home bottom", "view"); await scrollMain(false);
        for (const h of hashes) { await L.setHash(p, h); await sleep(1700); if (!(await L.popupOpen(p))) { F.add({ sev: "med", type: "popup", title: "Pop-up does not open in edit mode: " + h, where: where(h), steps: "edit mode: open " + h }); continue; } const r = await scan("edit pop " + h, "popup"); if (r && !r.gear && !(await p.evaluate(() => window.__deep(".hd-bar").some((e) => e.offsetWidth > 0)))) F.add({ sev: "high", type: "edit", title: "Edit bar is gone in a pop-up", where: where(h), steps: "edit mode: open " + h }); await L.clearHash(p); await sleep(400); }
        for (const label of ["Help", "Add card", "Groups", "Settings"]) {
          if (!(await L.barBtn(p, label))) { F.add({ sev: "med", type: "edit", title: `Edit bar has no "${label}" button`, where: where("bar"), steps: "enter edit mode" }); continue; }
          await sleep(1800); if (!(await modals())) { F.add({ sev: "low", type: "edit", title: `"${label}" opens no dialog`, where: where("bar"), steps: "edit mode: tap " + label, shot: await shot("nodlg-" + label) }); continue; }
          await scan("dlg " + label, "dialog"); if (!touch) await focusTrap("dlg " + label);
          if (label === "Add card") { await p.evaluate(() => { const i = window.__deep(".hd-modal input").find((e) => e.offsetWidth > 0); if (i) { i.focus(); i.value = "gauge"; i.dispatchEvent(new Event("input", { bubbles: true })); } }); await sleep(900); await scan("dlg Add card search", "dialog"); await p.evaluate(() => { const i = window.__deep(".hd-modal input").find((e) => e.offsetWidth > 0); if (i) { i.value = "zzzz-nothing"; i.dispatchEvent(new Event("input", { bubbles: true })); } }); await sleep(900); await scan("dlg Add card no result", "dialog"); }
          if (label === "Settings") {
            const n = await p.evaluate(() => window.__deep(".hd-modal button, .hd-modal .hd-btn").filter((e) => e.offsetWidth > 0 && / settings$/.test(e.textContent.trim())).length);
            for (let i = 0; i < n; i++) {
              if (!(await modals())) { await L.barBtn(p, "Settings"); await sleep(1500); }
              const lbl = await p.evaluate((i) => { const e = window.__deep(".hd-modal button, .hd-modal .hd-btn").filter((e) => e.offsetWidth > 0 && / settings$/.test(e.textContent.trim()))[i]; if (!e) return null; e.scrollIntoView({ block: "center" }); e.click(); return e.textContent.trim(); }, i);
              if (!lbl) continue; await sleep(1500); await scan("set " + lbl, "dialog");
              const before = await modals(); await p.keyboard.press("Escape"); await sleep(700);
              if (before > 1 && (await modals()) >= before) { await p.evaluate(() => { const m = window.__deep(".hd-modal").filter((e) => e.offsetWidth > 0).pop(); const x = m && [...m.querySelectorAll("button")].find((b) => /^(×|Cancel|Close|Back)$/.test(b.textContent.trim())); if (x) x.click(); }); await sleep(600); }
            }
            // scroll the Settings dialog to its end for a second picture
            if (!(await modals())) { await L.barBtn(p, "Settings"); await sleep(1500); }
            await p.evaluate(() => { const m = window.__deep(".hd-modal").filter((e) => e.offsetWidth > 0).pop(); if (!m) return; const sc = [m, ...m.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY)); if (sc) sc.scrollTop = sc.scrollHeight; }); await sleep(600); await scan("dlg Settings end", "dialog");
          }
          for (let k = 0; k < 3 && (await modals()); k++) { await p.keyboard.press("Escape"); await sleep(600); }
          if (await modals()) { F.add({ sev: "med", type: "dialog", title: `${label} dialog does not close with Esc`, where: where("dlg " + label), steps: `edit mode: tap ${label}, press Esc`, shot: await shot("noesc-" + label) }); await p.evaluate(() => window.__deep(".hd-modal button").filter((e) => e.offsetWidth > 0 && /^(×|Cancel|Close)$/.test(e.textContent.trim())).forEach((e) => e.click())); await sleep(600); }
        }
        await p.reload({ waitUntil: "domcontentloaded" }); await sleep(3000);   // leave edit mode with no save
      }
    }
  } catch (e) { F.add({ sev: "med", type: "sweep", title: "Sweep step failed: " + String(e).split("\n")[0].slice(0, 100), where: where("runner"), steps: "see uisweep.js", evidence: String(e.stack || e).slice(0, 400) }); }
  await b.close();
  fs.writeFileSync(path.join(dir, "parity.json"), JSON.stringify(parity)); fs.writeFileSync(path.join(dir, "calls.json"), JSON.stringify(calls, null, 1)); fs.writeFileSync(path.join(dir, "index.json"), JSON.stringify(index));
  const r = F.write(`UI sweep ${combo}. Screens: ${index.length}. Service calls answered in the browser: ${blocked}.`);
  console.log(`${combo}: screens ${index.length}, NEW ${r.nw} (high ${r.newHigh}), known ${r.kn}, blocked calls ${blocked}. ${dir}`);
})();
