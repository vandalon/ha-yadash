// Edit-mode UI test with changes (see ../UI-TEST-PLAN.md part B): select, drag (mouse or touch), resize, add a card, Done, at one size.
// It takes pictures during a drag and right after a drop, and it tests rules after each action. It SAVES once (Done) and then puts the old options back.
// node extended/uiedit.js --size p375|tablet|desktop --out <dir>
const fs = require("fs"), path = require("path"); const L = require("../lib"); const { Findings } = require("./findings");
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const SIZES = { p375: { width: 375, height: 812, touch: true }, tablet: { width: 768, height: 1024, touch: true }, desktop: { width: 1280, height: 900, touch: false } };
const size = arg("--size", "desktop"), touch = SIZES[size].touch, DASH = arg("--dash", "home-dashboard");
const dir = path.join(arg("--out", path.join(require("os").homedir(), "yadash-demo", "results", "ui-edit")), size); fs.mkdirSync(path.join(dir, "shots"), { recursive: true });
const sleep = L.sleep; const log = [];

const STATE = () => {   // what the edit layer shows now
  const v = (e) => e.offsetWidth > 0 && getComputedStyle(e).visibility !== "hidden" && +getComputedStyle(e).opacity > 0.05;
  const up = (e) => e.parentNode instanceof ShadowRoot ? e.parentNode.host : e.parentNode; const has = (a, b) => { for (let n = b; n; n = up(n)) if (n === a) return true; return false; };
  const outs = window.__deep(".hd-outline").filter(v); const items = outs.filter((e) => !e.matches(".hd-hdr, .hd-merged, .hd-sub") && e.offsetWidth > 60 && e.offsetHeight > 40);
  const rects = items.map((e) => { const r = e.getBoundingClientRect(); return { e, l: r.left, t: r.top, r: r.right, b: r.bottom }; }); const over = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const a = rects[i], b = rects[j]; if (has(a.e, b.e) || has(b.e, a.e)) continue; const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.b, b.b) - Math.max(a.t, b.t); if (w > 6 && h > 6 && w * h > 0.25 * Math.min((a.r - a.l) * (a.b - a.t), (b.r - b.l) * (b.b - b.t))) over.push([Math.round(a.l), Math.round(a.t), Math.round(b.l), Math.round(b.t)].join(",")); }
  const bar = window.__deep(".hd-bar")[0]; const bs = bar ? getComputedStyle(bar) : null; const br = bar ? bar.getBoundingClientRect() : null;
  const cls = (c) => window.__deep("." + c).filter((e) => e.offsetWidth > 0).length;
  return { edit: document.documentElement.hasAttribute("data-yadash-edit"), outlines: outs.length, items: items.length, overlap: over.slice(0, 5),
    bar: bar ? { shown: v(bar) && br.top < innerHeight && br.bottom > 0 && bs.pointerEvents !== "none", op: bs.opacity, top: Math.round(br.top), tr: bs.transform.slice(0, 40) } : null,
    dragging: cls("hd-dragging"), lifted: cls("hd-lifted"), ghost: cls("hd-ghost"), drop: cls("hd-drop"), resizing: cls("hd-resizing"), mask: cls("hd-mask"),
    toast: window.__deep(".hd-toast").filter(v).map((e) => e.textContent.trim().slice(0, 80)), modal: window.__deep(".hd-modal").filter(v).length,
    modalText: window.__deep(".hd-modal").filter(v).map((e) => { const h = e.querySelector("h2"); return (h ? h.textContent.trim() : "") + " :: " + [...e.querySelectorAll("button, .hd-btn")].filter((x) => x.offsetWidth > 0).map((x) => x.textContent.trim().slice(0, 24)).filter(Boolean).slice(0, 30).join(" | "); }).join(" ## ").slice(0, 700),
    done: (window.__deep(".hd-bar .hd-done")[0] || {}).textContent, tiles: window.__deep("yadash-room-tile").filter((e) => e.offsetWidth > 0).length, y: Math.round((window.__scroller ? window.__scroller() : document.scrollingElement).scrollTop) };
};
const ITEMS = (inPanel) => { const root = inPanel ? window.__deep("div.panel").find((x) => getComputedStyle(x).position === "fixed" && x.offsetWidth > 150) : null; const list = (root ? window.__deep(".hd-outline", root) : window.__deep(".hd-outline")).filter((e) => e.offsetWidth > 60 && e.offsetHeight > 40 && !e.matches(".hd-hdr, .hd-merged, .hd-sub")); return list.map((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, top: r.top, left: r.left }; }).filter((r) => r.top > 70 && r.y < innerHeight - 90 && r.x > 0 && r.x < innerWidth); };

(async () => {
  const F = new Findings(dir, path.join(__dirname, "known-issues.txt")); const b = await L.pw.chromium.launch(); L.VIEWPORTS[size] = { width: SIZES[size].width, height: SIZES[size].height };
  const s = await L.session(b, size, { touch }); const p = s.page; const cdp = await s.ctx.newCDPSession(p);
  await s.ctx.addInitScript(() => { localStorage.setItem("selectedTheme", JSON.stringify({ dark: true })); window.__scroller = () => { const v = window.__deep("hui-view, hui-sections-view, hui-masonry-view, hui-panel-view")[0]; const c = [document.scrollingElement]; for (let n = v; n; n = n.parentNode instanceof ShadowRoot ? n.parentNode.host : n.parentNode) if (n.nodeType === 1) c.push(n); return c.find((e) => e.scrollHeight > e.clientHeight + 40 && (e === document.scrollingElement || /auto|scroll/.test(getComputedStyle(e).overflowY))) || document.scrollingElement; }; });
  const where = (n) => `${size} edit ${n}`; let n = 0;
  const shot = async (tag) => { const f = path.join(dir, "shots", String(++n).padStart(2, "0") + "-" + tag.replace(/[^a-z0-9-]+/gi, "_") + ".jpg"); await p.screenshot({ path: f, type: "jpeg", quality: 70 }).catch(() => {}); return f; };
  const st = () => p.evaluate(STATE); const add = (sev, type, title, name, evidence, f) => F.add({ sev, type, title, where: where(name), steps: `${size}, edit mode: ${name}`, evidence: typeof evidence === "string" ? evidence : JSON.stringify(evidence).slice(0, 500), shot: f });
  const getOpts = () => p.evaluate(() => document.querySelector("home-assistant").hass.callWS({ type: "yadash/edit/options/get" }).then((r) => r.options));
  const down = async (x, y) => touch ? cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] }) : (await p.mouse.move(x, y), p.mouse.down());
  const move = async (x, y) => touch ? cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y, id: 1 }] }) : p.mouse.move(x, y);
  const upp = async () => touch ? cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }) : p.mouse.up();
  const tap = async (x, y) => touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y);
  const rules = async (name, before, f) => {   // what must hold after any action
    const z = await st(); log.push({ name, state: z });
    if (z.overlap.length) add("high", "edit-overlap", "Items overlap after: " + name.replace(/ \(.*/, ""), name, z.overlap, f);
    if (z.dragging || z.lifted || z.ghost || z.drop || z.resizing) add("med", "edit-leftover", "Drag marks stay after: " + name.replace(/ \(.*/, ""), name, { dragging: z.dragging, lifted: z.lifted, ghost: z.ghost, drop: z.drop, resizing: z.resizing }, f);
    if (z.edit && !z.modal && z.bar && !z.bar.shown) add("high", "edit-bar", "Edit bar does not come back after: " + name.replace(/ \(.*/, ""), name, z.bar, f);
    if (before && z.items < before.items - 1 && !z.modal) add("med", "edit-count", "Items are gone after: " + name.replace(/ \(.*/, ""), name, `${before.items} -> ${z.items}`, f);
    for (const e of await L.cardErrors(p).catch(() => [])) add("high", "error-card", "Error card after: " + name + ": " + e.slice(0, 60), name, e, f);
    for (const e of s.log.pageerrors.splice(0)) add("high", "page-error", "Uncaught error in edit mode: " + e.slice(0, 90), name, e, f);
    for (const c of s.log.console.splice(0)) if (c.type === "error" && !/Failed to load resource|ResizeObserver/.test(c.text)) add("med", "console-error", "Console error in edit mode: " + c.text.slice(0, 90), name, c.text, f);
    return z;
  };
  const drag = async (name, a, bpt, opts = {}) => {
    const before = await st(); await down(a.x, a.y); await sleep(700); const steps = 14; let mid = null;
    for (let i = 1; i <= steps; i++) { await move(a.x + (bpt.x - a.x) * i / steps, a.y + (bpt.y - a.y) * i / steps); await sleep(60); if (i === 8) { mid = await st(); mid.shot = await shot(name + "-mid"); } }
    if (opts.holdMs) await sleep(opts.holdMs); const end = await st(); await upp(); await sleep(90); const f1 = await shot(name + "-drop"); await sleep(1300); const f2 = await shot(name + "-after");
    log.push({ name, mid, end });
    if (mid && !(mid.dragging || mid.lifted || mid.ghost || mid.resizing)) add("med", "edit-nofeedback", `No drag feedback during: ${name}`, name, mid, mid.shot);
    if (mid && mid.bar && mid.bar.shown && !opts.resize) add("low", "edit-bar-drag", "Edit bar stays visible during a drag", name, mid.bar, mid.shot);
    const z = await rules(name, before, f2); return { before, mid, end, after: z, f1, f2 };
  };
  let snap = null;
  try {
    await p.goto(L.H + "/" + DASH + "/home", { waitUntil: "domcontentloaded" }); await p.waitForFunction(() => window.__deep && window.__deep("yadash-room-tile, hui-card, ha-card").length > 3, null, { timeout: 60000 }).catch(() => {}); await L.settle(p, 25000);
    snap = await getOpts(); const tiles0 = (await st()).tiles;
    const c = await p.evaluate(() => { const e = window.__deep(".hd-cog").find((x) => x.offsetWidth > 0); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    const t0 = Date.now(); await tap(c[0], c[1]); await p.waitForFunction(() => document.documentElement.hasAttribute("data-yadash-edit"), null, { timeout: 15000 }).catch(() => {}); const tEnter = Date.now() - t0; await sleep(2500);
    let z = await rules("enter", null, await shot("enter")); if (!z.edit) throw new Error("edit mode did not start"); log.push({ tEnter });
    // select
    let it = await p.evaluate(ITEMS, false); if (it.length < 3) throw new Error("fewer than 3 items on the main screen: " + it.length);
    await tap(it[0].x, it[0].y); await sleep(1200); z = await rules("tap an item", null, await shot("tap-item")); log.push({ tapItem: z.modalText });
    for (let k = 0; k < 2 && (await st()).modal; k++) { await p.keyboard.press("Escape"); await sleep(500); await p.evaluate(() => window.__deep(".hd-modal .hd-x").filter((e) => e.offsetWidth > 0).forEach((e) => e.click())); await sleep(500); }
    // drag on the main screen
    it = await p.evaluate(ITEMS, false); const tgt = it.find((x, i) => i > 0 && (Math.abs(x.top - it[0].top) > 30 || Math.abs(x.left - it[0].left) > 60)) || it[1];
    const d1 = await drag("drag main (item 1 onto another)", it[0], { x: tgt.x + 6, y: tgt.y + 6 }); const it2 = await p.evaluate(ITEMS, false);
    if (JSON.stringify(it2.map((x) => [Math.round(x.left), Math.round(x.top), Math.round(x.w)])) === JSON.stringify(it.map((x) => [Math.round(x.left), Math.round(x.top), Math.round(x.w)])) && !(d1.after.toast || []).length) add("low", "edit-noop", "A drag onto another item changes nothing and shows no message", "drag main", "", d1.f2);
    // drag to the bottom edge: the page must scroll
    it = await p.evaluate(ITEMS, false); const y0 = (await st()).y; const d2 = await drag("drag to the bottom edge", it[0], { x: it[0].x, y: SIZES[size].height - 12 }, { holdMs: 1800 });
    if (d2.end.y - y0 < 20) add("low", "edit-autoscroll", "The page does not scroll while you hold a drag at the bottom edge", "drag to the bottom edge", `scroll ${y0} -> ${d2.end.y}`, d2.mid && d2.mid.shot);
    await p.evaluate(() => { window.__scroller().scrollTop = 0; }); await sleep(500);
    // resize
    const hz = await p.evaluate(() => { const e = window.__deep(".hd-resz").find((x) => { const r = x.getBoundingClientRect(); return x.offsetWidth > 0 && r.top > 70 && r.bottom < innerHeight - 90; }); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; });
    if (!hz) { log.push({ resize: "no handle visible" }); } else { if (touch && (hz.w < 24 || hz.h < 24)) add("low", "edit-handle", "Resize handle is small for a finger", "resize", `${Math.round(hz.w)}x${Math.round(hz.h)} px`, null); await drag("resize main (+90 px)", hz, { x: hz.x + (size === "p375" ? -90 : 90), y: hz.y }, { resize: true }); }
    // room pop-up
    await L.setHash(p, "#room-living-room"); await sleep(2200); z = await rules("open room pop-up", null, await shot("room-popup"));
    const pit = await p.evaluate(ITEMS, true); log.push({ popupItems: pit.length });
    if (pit.length >= 2) { await drag("drag in a room pop-up", pit[0], { x: pit[1].x + 6, y: pit[1].y + 6 }); const a0 = await p.evaluate(() => { const v = window.__deep("yadash-room-tile")[0]; return v ? v.getBoundingClientRect().top : 0; }); void a0; }
    else add("med", "edit-popup", "A room pop-up has fewer than 2 items to move in edit mode", "room pop-up", String(pit.length), await shot("room-popup-items"));
    const phz = await p.evaluate(() => { const root = window.__deep("div.panel").find((x) => getComputedStyle(x).position === "fixed" && x.offsetWidth > 150); const e = root && window.__deep(".hd-resz", root).find((x) => x.offsetWidth > 0); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    if (phz) await drag("resize in a room pop-up", phz, { x: phz.x - 80, y: phz.y }, { resize: true });
    await L.clearHash(p); await sleep(700);
    // Add card
    await L.barBtn(p, "Add card"); await sleep(1800); await shot("add-card"); const picked = await p.evaluate(() => { const e = window.__deep(".hd-modal button").filter((x) => x.offsetWidth > 0).find((x) => /^Markdown/.test(x.textContent.trim())); if (!e) return null; e.click(); return e.textContent.trim(); }); await sleep(2000);
    z = await rules("Add card: pick Markdown", null, await shot("add-card-picked")); log.push({ picked, afterPick: z.modalText });
    const fin = await p.evaluate(() => { const e = window.__deep(".hd-modal .hd-btn, .hd-modal button").filter((x) => x.offsetWidth > 0).reverse().find((x) => /^(Add|Add card|Save|OK|Done)$/.test(x.textContent.trim())); if (!e) return null; e.click(); return e.textContent.trim(); }); await sleep(2200);
    z = await rules("Add card: confirm", null, await shot("add-card-done")); log.push({ fin, afterAdd: { modal: z.modal, items: z.items, toast: z.toast, done: z.done } });
    for (let k = 0; k < 3 && (await st()).modal; k++) { await p.keyboard.press("Escape"); await sleep(600); }
    if ((await st()).modal) { add("med", "dialog", "A dialog stays open after Add card and Esc", "Add card", (await st()).modalText, await shot("add-card-stuck")); await p.evaluate(() => window.__deep(".hd-modal .hd-x").filter((e) => e.offsetWidth > 0).forEach((e) => e.click())); await sleep(600); }
    // Done: save
    z = await st(); log.push({ beforeDone: z.done }); const t1 = Date.now(); await p.evaluate(() => { const e = window.__deep(".hd-bar .hd-done")[0]; if (e) e.click(); });
    const toasts = []; let gone = 0; for (let i = 0; i < 80; i++) { await sleep(250); const q = await st().catch(() => null); if (!q) continue; for (const t of q.toast) if (!toasts.includes(t)) toasts.push(t); if (i === 2) await shot("done-saving"); if (!q.edit && !gone) { gone = Date.now() - t1; } if (gone && i > 12 && !q.toast.length) break; }
    await L.settle(p, 30000); const fDone = await shot("done-after"); z = await rules("Done", null, fDone); log.push({ toasts, doneMs: gone, tilesBefore: tiles0, tilesAfter: z.tiles });
    if (!gone) add("high", "edit-done", "Edit mode does not end after Done", "Done", toasts, fDone);
    if (z.tiles !== tiles0) add("high", "edit-done", "Room tiles differ after Done", "Done", `${tiles0} -> ${z.tiles}`, fDone);
    if (gone > 8000) add("low", "edit-done", "Done takes more than 8 seconds", "Done", gone + " ms", fDone);
  } catch (e) { F.add({ sev: "med", type: "sweep", title: "Edit test step failed: " + String(e).split("\n")[0].slice(0, 100), where: where("runner"), steps: "see uiedit.js", evidence: String(e.stack || e).slice(0, 400), shot: await shot("failed") }); }
  // put the old options back
  if (snap) { const r = await p.evaluate(async (sn) => { const h = document.querySelector("home-assistant").hass; const g = await h.callWS({ type: "yadash/edit/options/get" }); if (JSON.stringify(g.options) === JSON.stringify(sn)) return "same"; await h.callWS({ type: "yadash/edit/restore", options: sn, base_revision: g.revision }); return "restored"; }, snap).catch((e) => "restore failed: " + e); log.push({ restore: r }); console.log("options: " + r); await sleep(6000); }
  await b.close(); fs.writeFileSync(path.join(dir, "log.json"), JSON.stringify(log, null, 1));
  const r = F.write(`UI edit test ${size}.`); console.log(`${size}: NEW ${r.nw} (high ${r.newHigh}). ${dir}`);
})();
