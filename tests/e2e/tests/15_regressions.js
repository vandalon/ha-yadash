// Regressions of 2026-12-09/10 (one check per bug that the other tests missed): a room card snapped back when dragged to a size it had
// before a size reset, two half-size cards with buttons went under each other, Esc on the speaker group menu closed the pop-up under it,
// the speaker itself in that menu was "This speaker (leave the group)", the domain tab search, Lite mode fill, the hold pulse, card actions.
// The demo's settings are restored at the end. Never press play, volume or the dial: callService is stubbed.
const L = require("../lib");
const ws = (p, m) => p.evaluate((m) => document.querySelector("home-assistant").hass.callWS(m), m);
const opts = async (p) => (await ws(p, { type: "yadash/edit/options/get" })).options;

module.exports = { name: "regressions", viewports: ["desktop"], async run(t, b, vp) {
  const s = await L.session(b, vp); await L.openDash(s); const p = s.page;
  const orig = await opts(p);
  const stub = () => p.evaluate(() => { const h = document.querySelector("home-assistant").hass; window.__calls = []; h.callService = async (...a) => { window.__calls.push(a); }; });
  const use = async (mod) => { const o = JSON.parse(JSON.stringify(orig)); mod(o); await ws(p, { type: "yadash/edit/restore", options: o }); await L.sleep(6000); await p.reload(); await L.openDash(s); await stub(); };
  const edit = async (hash) => { await L.clearHash(p); await L.sleep(800); await p.evaluate(() => window.__yadashEditApi.setEdit(true)); await L.sleep(2500); await L.setHash(p, hash); await L.sleep(4000); };
  const W = (k) => p.evaluate((k) => { const S = window.__yadashEditApi.state; const i = S.items.find((x) => x.t.key === k); const n = i && (i.t.box && i.t.box.isConnected ? i.t.box : i.t.node); return { w: n ? Math.round(n.getBoundingClientRect().width) : 0, draft: (S.draft || []).length }; }, k);
  const drag = async (k, f) => {
    const G = await p.evaluate((k) => { const S = window.__yadashEditApi.state; const i = S.items.find((x) => x.t.key === k); if (!i || !i.resz) return null; const n = i.t.box && i.t.box.isConnected ? i.t.box : i.t.node; n.scrollIntoView({ block: "center" }); const r = i.resz.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: n.getBoundingClientRect().width }; }, k);
    if (!G) return false; await L.sleep(500);
    await p.mouse.move(G.x, G.y); await p.mouse.down(); await p.mouse.move(G.x + G.w * f, G.y, { steps: 10 }); await L.sleep(300); await p.mouse.up(); await L.sleep(2500); return true;
  };
  try {
    await stub();
    // 1. Resize after a size reset: the drag to the old size must stay (it snapped back: the editor read the old stored size)
    await use((o) => { const r = o.rooms.entrance = { ...(o.rooms.entrance || {}), popup_columns: "2" }; r.extra = [...new Set([...(r.extra || []), "lock.back_door"])]; delete r.sizes; });
    await edit("#room-entrance"); const k = "elock.back_door";
    if (t.ok(await drag(k, -0.5), "resize: the lock has a resize grip in edit mode")) {
      await L.barBtn(p, "Done"); await L.sleep(9000);
      await ws(p, { type: "yadash/edit/resize", area_id: "entrance", key: "lock.back_door", columns: null }); await L.sleep(6000);
      await edit("#room-entrance"); const before = await W(k);
      await drag(k, -0.5); await L.sleep(3000); const after = await W(k);
      t.ok(after.draft > 0 && after.w < before.w * 0.7, "resize: after a size reset, a drag to the old size stays (no snap-back)", JSON.stringify({ before, after }));
      await p.evaluate(() => window.__yadashEditApi.setEdit(false)); await L.sleep(1500);
    }
    // 2. Two half-size cards with buttons sit next to each other (they each took a whole row)
    await use((o) => { const r = o.rooms.entrance = { ...(o.rooms.entrance || {}), popup_columns: "2" }; r.extra = [...new Set([...(r.extra || []), "lock.back_door"])]; r.sizes = { "lock.entrance_door": 6, "lock.back_door": 6 }; });
    await L.setHash(p, "#room-entrance"); await L.sleep(4000);
    const pos = await p.evaluate(() => window.__deep("hui-card").filter((c) => c.config && /^lock\.(entrance_door|back_door)$/.test(c.config.entity) && c.getBoundingClientRect().width).map((c) => { const r = c.getBoundingClientRect(); return [c.config.entity, Math.round(r.left), Math.round(r.top)]; }));
    const en = pos.find((x) => x[0] === "lock.entrance_door");   // the back door can also show higher up (a header button): any copy on the same row counts
    t.ok(en && pos.some((x) => x[0] === "lock.back_door" && Math.abs(x[2] - en[2]) < 8 && x[1] !== en[1]), "sizes: two half-size locks sit next to each other", JSON.stringify(pos));
    await L.clearHash(p); await L.sleep(800);
    await ws(p, { type: "yadash/edit/restore", options: orig }); await L.sleep(6000); await p.reload(); await L.openDash(s); await stub();
    // 3. Speaker group menu: the speaker itself by its own name with "(me)"; Esc closes only the menu; the menu closes with its pop-up
    const menu = () => p.evaluate(() => { const d = [...document.querySelectorAll("div[popover]")].find((d) => /^Group /.test(d.getAttribute("aria-label") || "")); return d ? d.textContent : null; });
    const room = await p.evaluate(() => Object.keys(window.__yadashEditApi.state.info.rooms).find((k) => /living/.test(k)));
    await L.setHash(p, "#" + room); await L.sleep(3000);
    await p.evaluate(() => { const h = document.querySelector("home-assistant").hass, st = h.states["media_player.living_room"]; st.attributes = { ...st.attributes, group_members: ["media_player.living_room", "media_player.kitchen"] }; window.dispatchEvent(new CustomEvent("ll-custom", { detail: { sonos_group: "media_player.living_room" } })); });
    await L.sleep(2000); const mt = await menu();
    t.ok(mt && /Living Room \(me\)/.test(mt) && !/This speaker/.test(mt), "group menu: the speaker itself shows its own name with (me)", (mt || "no menu").slice(0, 120));
    await p.keyboard.press("Escape"); await L.sleep(1200);
    t.ok(!(await menu()) && (await p.evaluate(() => location.hash)) === "#" + room, "group menu: Esc closes only the menu, not the pop-up under it");
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("ll-custom", { detail: { sonos_group: "media_player.living_room" } }))); await L.sleep(1500);
    await L.clearHash(p); await L.sleep(1500);
    t.ok(!(await menu()), "group menu: closes when its pop-up closes");
    // 4. Hold: a card with a hold action pulses once when the hold registers
    await p.evaluate(() => { window.__pulse = 0; const o = Element.prototype.animate; Element.prototype.animate = function (k, x) { if (JSON.stringify(k).includes("scale(.96)")) window.__pulse++; return o.call(this, k, x); }; });
    const hc = await p.evaluate(() => { const c = window.__deep("*").find((n) => { const g = n._config || n.config; const r = n.getBoundingClientRect(); return g && g.hold_action && g.hold_action.action && g.hold_action.action !== "none" && r.width > 80 && r.top > 60 && r.bottom < innerHeight; }); if (!c) return null; const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    if (t.ok(hc, "hold: a card with a hold action is on screen")) { await p.mouse.move(hc[0], hc[1]); await p.mouse.down(); await L.sleep(800); const n = await p.evaluate(() => window.__pulse); await p.mouse.up(); await L.sleep(600); await L.clearHash(p); await p.keyboard.press("Escape"); await L.sleep(800); t.ok(n === 1, "hold: the card pulses once when the hold registers", n + " pulses"); }
    // 5. Card editor tap / hold choice reaches the card
    await ws(p, { type: "yadash/edit/card/set", area_id: "entrance", entity_id: "lock.entrance_door", actions: { tap: "more-info", hold: "toggle" } }); await L.sleep(7000);
    await p.reload(); await L.openDash(s); await stub(); await L.setHash(p, "#room-entrance"); await L.sleep(3500);
    const ac = await p.evaluate(() => { const c = window.__deep("hui-card").find((x) => x.config && x.config.entity === "lock.entrance_door"); return c ? [c.config.tap_action, c.config.hold_action] : null; });
    t.ok(ac && ac[0] && ac[0].action === "more-info" && ac[1] && ac[1].action === "toggle", "card actions: the tap and hold chosen in the card editor are on the card", JSON.stringify(ac));
    await L.clearHash(p); await L.sleep(800);
    // 6. Lite mode: the pop-up fill is mostly opaque (it was see-through without the blur)
    await p.evaluate(() => { localStorage.setItem("yadash_lite", "1"); window.dispatchEvent(new Event("yadash-lite-changed")); }); await L.sleep(1500);
    await L.setHash(p, "#" + room); await L.sleep(3500);
    const bg = await p.evaluate(() => { const pp = window.__deep("popup-card").find((x) => x._open); const pn = pp && pp.shadowRoot.querySelector(".panel"); return pn ? getComputedStyle(pn).backgroundColor : null; });
    const al = bg ? +(((/\/\s*([\d.]+)\)/.exec(bg) || /rgba\([^)]*,\s*([\d.]+)\)/.exec(bg) || [0, 1])[1])) : 0;
    t.ok(al >= 0.8, "Lite mode: the pop-up fill is at least 80% opaque", bg);
    const rgb = bg ? (bg.match(/[\d.]+/g) || []).map(Number) : [];
    const dark = await p.evaluate(() => !!document.querySelector("home-assistant").hass.themes.darkMode);
    t.ok(rgb.length >= 3 && (dark ? rgb[2] >= rgb[0] : rgb[0] > 200), "Lite mode: the pop-up fill is cool, not brown (blue at least red in dark mode)", bg + (dark ? " dark" : " light"));   // 2026-12-10: beta8 looked brown
    await p.evaluate(() => { localStorage.removeItem("yadash_lite"); window.dispatchEvent(new Event("yadash-lite-changed")); }); await L.clearHash(p); await L.sleep(800);
    // 7. Domain tab: search filters the tiles; the groups stack without gaps (masonry)
    const paths = await p.evaluate(() => (window.__deep("hui-root")[0]?.lovelace?.config?.views || []).map((v) => [v.path, v.type]));
    const bs = paths.find((v) => v[0] === "d-binary-sensor");
    if (t.ok(bs, "domain tabs: the binary sensor tab exists", JSON.stringify(paths)) ) {
      t.ok(bs[1] === "masonry", "domain tabs: masonry layout (no gaps next to a long list)", bs[1]);
      await p.goto(p.url().split("#")[0].replace(/\/[^/]*$/, "/d-binary-sensor")); await L.sleep(7000);
      const box = await p.evaluate(() => { const s = window.__deep("yadash-tab-search")[0]; if (!s) return null; const r = s.shadowRoot.querySelector("input").getBoundingClientRect(); return [r.left + 20, r.top + r.height / 2]; });
      if (t.ok(box, "domain tabs: a search field is on the tab")) {
        const wd = await p.evaluate(() => { const s = window.__deep("yadash-tab-search")[0], v = window.__deep("hui-masonry-view")[0], c = v && v.shadowRoot.querySelector("#columns"); return s && c ? [Math.round(s.getBoundingClientRect().width), Math.round(c.getBoundingClientRect().width)] : null; });
        t.ok(wd && wd[0] >= wd[1] - 24, "domain tabs: the search field spans the full width, above the columns", JSON.stringify(wd));
        const vis = () => p.evaluate(() => window.__deep("hui-card").filter((c) => (c.config || {}).type === "tile" && c.offsetParent).map((c) => c.config.entity));
        const all = await vis(); await p.mouse.click(box[0], box[1]); await p.keyboard.type("door"); await L.sleep(800); const hit = await vis();
        t.ok(hit.length > 0 && hit.length < all.length, "domain tabs: the search leaves only the matching tiles", hit.length + " of " + all.length);
        await p.goto(p.url().split("#")[0].replace(/\/[^/]*$/, "/d-sensor")); await L.sleep(7000);   // sensors: a device sub-heading, counters in a "... totals" group folded at first
        const sg = await p.evaluate(() => ({ subs: window.__deep("hui-card").filter((c) => (c.config || {}).type === "heading" && c.offsetParent).length,
          folded: window.__deep("yadash-template-chip").filter((x) => / totals/.test(x.shadowRoot ? x.shadowRoot.textContent : "")).length }));
        t.ok(sg.subs > 0, "sensors tab: a device with several sensors gets its own sub-heading", JSON.stringify(sg.subs));
        t.ok(sg.folded > 0, "sensors tab: counters go to a \"... totals\" group", String(sg.folded));
      }
    }
    // 9. A card you added in a room pop-up moves among the room's cards, into their group (2026-12-10: it could only move among your own cards)
    await use((o) => { const r = o.rooms.entrance = { ...(o.rooms.entrance || {}) }; r.extra_cards = [{ type: "picture-entity", entity: "camera.demo_camera", camera_view: "auto", view_layout: { yadash_id: "rg9" } }]; r.extra = [...new Set([...(r.extra || []), "lock.back_door"])]; r.sizes = { "lock.entrance_door": 6, "lock.back_door": 6 }; delete r.own_place; });
    await edit("#room-entrance");
    const rr = await p.evaluate(() => { const S = window.__yadashEditApi.state, f = (k) => { const i = S.items.find((x) => x.t.key === k); if (!i) return null; const r = (i.t.box && i.t.box.isConnected ? i.t.box : i.t.node).getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }; return { cam: f("c0"), lock: f("elock.back_door") }; });
    if (t.ok(rr.cam && rr.lock, "own card: the camera and the lock are in edit mode", JSON.stringify(rr))) {
      await p.mouse.move(rr.cam[0] + rr.cam[2] / 2, rr.cam[1] + rr.cam[3] / 2); await p.mouse.down(); await L.sleep(600);
      await p.mouse.move(rr.lock[0] + rr.lock[2] * .8, rr.lock[1] + rr.lock[3] / 2, { steps: 15 }); await L.sleep(600); await p.mouse.up(); await L.sleep(2500);
      await L.barBtn(p, "Done"); await L.sleep(10000);
      const op = ((await opts(p)).rooms.entrance || {}).own_place || {};
      t.ok(op.rg9 && op.rg9.part === "other" && /^lock\./.test(op.rg9.ref || ""), "own card: dropped by a lock, it is stored in the Devices group next to that lock", JSON.stringify(op));
      await L.setHash(p, "#room-entrance"); await L.sleep(3500);
      const ps = await p.evaluate(() => window.__deep("hui-card").filter((c) => c.config && /^(lock\.entrance_door|lock\.back_door|camera\.demo_camera)$/.test(c.config.entity) && c.getBoundingClientRect().width && c.getBoundingClientRect().top > 120).map((c) => [c.config.entity, Math.round(c.getBoundingClientRect().top)]));
      const lt = (ps.find((x) => x[0] === "lock.entrance_door") || [])[1], ct = (ps.find((x) => x[0] === "camera.demo_camera") || [])[1];
      const lt2 = ((ps.find((x) => x[0] === (op.rg9 || {}).ref) || [])[1]); t.ok(lt2 !== undefined && ct !== undefined && (op.rg9.after ? ct >= lt2 - 8 && ct - lt2 < 130 : Math.abs(lt2 - ct) < 8), "own card: the camera stands right after the lock it was dropped by (same row, or the next row when that row is full)", JSON.stringify({ ps, op }));
      await L.clearHash(p); await L.sleep(800);
    }
    // 13. a camera resized in a room pop-up (a set height) stays inside its cell: the picture fits with margins, it does not overlap the next row (owner 2026-12-10)
    await use((o) => { const r = o.rooms.entrance = { ...(o.rooms.entrance || {}) }; r.extra_cards = (r.extra_cards || []).filter(c => !String(c.type || "").includes("camera")); r.hidden = (r.hidden || []).filter(e => e !== "camera.entrance_camera"); r.sizes = { ...(r.sizes || {}), "camera.entrance_camera": { columns: 8, rows: 2 } }; });
    await L.setHash(p, "#room-entrance"); await L.sleep(5000);
    const cam = await p.evaluate(() => { const c = window.__deep("hui-card").find((c) => c.config?.entity === "camera.entrance_camera" && c.getBoundingClientRect().width > 0), k = c?.firstElementChild?.shadowRoot?.querySelector("ha-card");
      if (!k) return null; const a = c.getBoundingClientRect(), b = k.getBoundingClientRect(); return { rows: c.config.grid_options?.rows, over: Math.round(b.bottom - a.bottom), cell: Math.round(a.height), card: Math.round(b.height) }; });
    t.ok(cam && cam.rows === 2 && cam.card > 0 && cam.over <= 1, "room pop-up: a resized camera stays inside its cell (no overlap with the next row)", JSON.stringify(cam));
    await L.clearHash(p); await L.sleep(800);
    // 14. cards of a set size (rows) stay in their cell: a picture card narrows (margin at the sides), a long card scrolls inside; a quiet alert list with nothing takes no space (owner 2026-12-10, Entree)
    await use((o) => { const r = o.rooms.entrance = { ...(o.rooms.entrance || {}) }; r.extra_cards = [{ type: "picture-entity", entity: "camera.demo_camera", camera_view: "auto", grid_options: { columns: 12, rows: 2 }, view_layout: { yadash_id: "fx1" } }, { type: "markdown", content: Array.from({ length: 30 }, (_, i) => "Line " + i).join("\n\n"), grid_options: { columns: 12, rows: 2 }, view_layout: { yadash_id: "fx2" } }]; });
    await L.setHash(p, "#room-entrance"); await L.sleep(6000);
    const fx = await p.evaluate(() => { const vis = (c) => c.getBoundingClientRect().width > 0, cells = window.__deep("hui-card").filter((c) => vis(c) && c.config && (c.config.type === "picture-entity" || c.config.type === "markdown") && (c.config.grid_options || {}).rows === 2);
      const out = cells.map((c) => { const a = c.getBoundingClientRect(), k = c.firstElementChild, b = k ? k.getBoundingClientRect() : a; return { t: c.config.type, fit: c.getAttribute("yd-fit"), over: Math.round(b.bottom - a.bottom), w: Math.round(b.width), cw: Math.round(a.width) }; });
      const cell = cells.find((c) => c.config.type === "picture-entity"), pc = window.__deep("popup-card").find((x) => (x._kids || []).includes(cell)); let nar = null;
      if (cell && pc) { const d = document.createElement("div"); d.style.cssText = "display:block;aspect-ratio:16/9"; cell.prepend(d); cell.__fit = null; pc._fitFixed(cell);   // a card that keeps its shape (as a Scrypted camera)
        const a = cell.getBoundingClientRect(), b = d.getBoundingClientRect(); nar = { fit: cell.getAttribute("yd-fit"), w: Math.round(b.width), cw: Math.round(a.width), over: Math.round(b.bottom - a.bottom) }; d.style.aspectRatio = "8/1"; cell.__fit = null; pc._fitFixed(cell); const a2 = cell.getBoundingClientRect(), b2 = d.getBoundingClientRect(); nar.low = { fit: cell.getAttribute("yd-fit"), gap: Math.round(a2.bottom - b2.bottom) };   // a lower card: the cell shrinks to it
        d.remove(); cell.__fit = null; pc._fitFixed(cell); }
      const al = window.__deep("alert-list").filter((x) => (x._c || {}).quiet && x.shadowRoot.querySelector("#l") && !x.shadowRoot.querySelector("#l").textContent.trim()).map((x) => getComputedStyle(x.parentNode).display); return { out, al, nar }; });
    const pic = fx.out.find((x) => x.t === "picture-entity"), md = fx.out.find((x) => x.t === "markdown");
    t.ok(pic && pic.over <= 1 && fx.nar && fx.nar.fit === "narrow" && fx.nar.over <= 1 && fx.nar.w < fx.nar.cw, "room pop-up: a picture card of a set size gets narrower and stays in its cell", JSON.stringify({ pic, nar: fx.nar }));
    t.ok(fx.nar && fx.nar.low && fx.nar.low.fit === "shrink" && Math.abs(fx.nar.low.gap) <= 1, "room pop-up: a card lower than its set size gets a smaller cell (no empty strip below it)", JSON.stringify(fx.nar && fx.nar.low));
    t.ok(md && md.over <= 1 && md.fit === "scroll", "room pop-up: a long card of a set size scrolls inside its cell", JSON.stringify(md));
    await L.clearHash(p); await L.sleep(2500); await L.setHash(p, "#room-entrance"); await L.sleep(400);   // the gear check needs a fresh open (it lit for 2 s)
    const lit = await p.evaluate(() => { const c = document.querySelector(".hd-cog"); return c ? c.classList.contains("show") : null; });
    t.ok(lit === false, "room pop-up: opening it does not light the gear (one tap would open settings)", String(lit));   // owner 2026-12-10
    const ox = await p.evaluate(() => { const pc = window.__deep("popup-card").find((x) => x._open); return pc ? getComputedStyle(pc.shadowRoot.querySelector(".body")).overflowX : null; });
    t.ok(ox === "hidden", "room pop-up: the content never scrolls sideways (a too-wide card is cut off)", String(ox));   // owner 2026-12-10: phone pop-up moved sideways until a reload
    t.ok(fx.al.length > 0 && fx.al.every((d) => d === "none"), "room pop-up: a quiet alert list with nothing to show takes no space", JSON.stringify(fx.al));
    await L.clearHash(p); await L.sleep(800);
    await ws(p, { type: "yadash/edit/restore", options: orig }); await L.sleep(6000); await p.reload(); await L.openDash(s); await stub();
    // 10. Player card: a picture that is not square keeps its shape (2026-12-10: an Apple TV still was drawn square, stretched)
    const sh = await p.evaluate(async () => { const c = window.__deep("advanced-media-card").find((x) => x._art && x._crop); if (!c) return "no player card";
      const cv = document.createElement("canvas"); cv.width = 320; cv.height = 180; const g = cv.getContext("2d"); g.fillStyle = "#345"; g.fillRect(0, 0, 320, 180); g.fillStyle = "#ddd"; g.fillRect(100, 40, 120, 100);
      const url = cv.toDataURL(); const el = c._art, keep = el.style.backgroundImage; el.style.backgroundImage = `url("${url}")`; c._crop(url, true);
      await new Promise((r) => setTimeout(r, 1200)); const bs = el.style.backgroundSize; el.style.backgroundImage = keep; el.style.backgroundSize = ""; el.style.backgroundPosition = "";
      const m = /([\d.]+)px ([\d.]+)px/.exec(bs); return m ? +(m[1] / m[2]).toFixed(2) : "size " + bs; });
    t.ok(sh === 1.78, "player card: a 16:9 picture keeps 16:9 (not stretched to a square)", String(sh));
    // 11. Remotes: the card's rounded corner does not cut off the first tile's frame (2026-12-10: top left of the Apple TV and LG remotes)
    for (const [h, tag] of [["#remote-atv", "atv-touchpad"], ["#remote-tv", "yadash-webos-touchpad"]]) {
      await L.setHash(p, h); await L.sleep(3500);
      const cut = await L.waitFor(p, (tag) => {
        const bt = window.__deep(tag).map((el) => el.shadowRoot?.querySelector(".src button")).find((b) => b && b.getBoundingClientRect().width > 0);
        if (!bt) return null; const c = bt.closest("ha-card");
        if (!c) return null; const cs = getComputedStyle(c), rad = parseFloat(cs.borderTopLeftRadius) || 0, r = bt.getBoundingClientRect(), q = c.getBoundingClientRect(), d = Math.min(r.left - q.left, r.top - q.top);
        return { rad, inset: Math.round(d), clips: cs.overflow !== "visible" && rad > 0 && d < rad * 0.3 }; }, tag);
      if (cut) t.ok(!cut.clips, h + ": the card corner does not cut off the first tile", JSON.stringify(cut));
      else if (process.env.YADASH_BETA_FIXTURES === "1") t.ok(false, h + ": the demo remote must show a source tile");
      else t.skip(h + ": the remote shows no source tile for the card corner check");
      await L.clearHash(p); await L.sleep(1200);
    }
    // 12. Home page: no scrollbar when all cards fit (the gear's spacer only when the last card reaches the gear, 2026-12-10)
    { await L.clearHash(p); await p.setViewportSize({ width: 1750, height: 1300 }); await L.sleep(3000); await p.evaluate(() => window.dispatchEvent(new Event("resize"))); await L.sleep(2500);
      const sc = await p.evaluate(() => { let low = 0; for (const c of window.__deep("hui-card")) { const r = c.getBoundingClientRect(); if (r.height) low = Math.max(low, r.bottom); } return { low: Math.round(low), H: document.documentElement.scrollHeight, ih: innerHeight }; });
      if (sc.low < sc.ih - 90) t.ok(sc.H <= sc.ih + 1, "home page: no scrollbar when every card fits", JSON.stringify(sc));
      await p.setViewportSize(L.VIEWPORTS ? (L.VIEWPORTS.desktop || { width: 1280, height: 800 }) : { width: 1280, height: 800 }); await L.sleep(1500); }
    // 8. Curtain card: a touch hold on a dot shows feedback beyond the finger (the dot itself is under the finger): the curtain area flashes
    const cov = await p.evaluate(() => Object.keys(document.querySelector("home-assistant").hass.states).filter((e) => e.startsWith("cover.")).slice(0, 2));
    if (t.ok(cov.length === 2, "curtains: two demo covers for a test card", cov.join(" "))) {
      const fl = await p.evaluate(async (cov) => { await customElements.whenDefined("blind-panels-card"); const c = document.createElement("blind-panels-card");
        c.setConfig({ windows: [{ name: "Test", entity_top: cov[0], entity_bottom: cov[1] }] }); c.hass = document.querySelector("home-assistant").hass;
        c.style.cssText = "position:fixed;left:20px;top:80px;width:360px;z-index:9999"; document.body.append(c); await new Promise((r) => setTimeout(r, 800));
        const d = c.shadowRoot.querySelector(".wall .d"), w = c.shadowRoot.querySelector(".wall"); if (!d || !w) { c.remove(); return "no dot or wall"; }
        let n = 0; const o = w.animate.bind(w); w.animate = (...a) => { n++; return o(...a); };
        const r = d.getBoundingClientRect(), e = { pointerId: 7, isPrimary: true, pointerType: "touch", clientX: r.left + 3, clientY: r.top + 3, bubbles: true, composed: true };
        d.dispatchEvent(new PointerEvent("pointerdown", e)); await new Promise((r) => setTimeout(r, 900)); d.dispatchEvent(new PointerEvent("pointerup", e)); window.dispatchEvent(new PointerEvent("pointerup", e));
        c.remove(); return n; }, cov);
      t.ok(fl === 1, "curtains: a touch hold flashes the curtain area once (visible past the finger)", String(fl));
    }
    // 13. Car pop-up choice tile (Bubble Card select with our styles): a tap on the tile opens the list and a tap on a choice sets it (2026-12-11: our own layer over the tile took the tap).
    //     The demo has no car, so the tile is built here with the style rules read from the generator.
    { const src = require("fs").readFileSync(require("path").join(__dirname, "../../../custom_components/yadash/engine/generator.py"), "utf8");
      const m = src.match(/\.bubble-buttons-container \{ position: absolute[\s\S]*?::after \{[^}]*\}/);
      if (t.ok(!!m, "choice tile: the style rules are in the generator")) {
        const css = m[0].replace(/\\n/g, "\n");
        const made = await p.evaluate(async (css) => { const h = document.querySelector("home-assistant").hass;
          const ent = Object.keys(h.states).find((e) => /^(select|input_select)\./.test(e) && (h.states[e].attributes.options || []).length > 1); if (!ent) return "no select entity";
          const el = (await window.loadCardHelpers()).createCardElement({ type: "custom:bubble-card", card_type: "select", entity: ent, name: "Charge mode", icon: "mdi:lightning-bolt", show_state: true, scrolling_effect: false, styles: css });
          el.hass = h; const box = document.createElement("div"); box.id = "ydsel"; box.style.cssText = "position:fixed;left:10px;top:200px;width:180px;z-index:99999"; box.append(el); document.body.append(box);
          window.__ydSel = []; h.callService = async (...a) => { window.__ydSel.push(a.slice(0, 3)); };   // no real service call
          await new Promise((r) => setTimeout(r, 2500)); return ""; }, css);
        if (t.ok(!made, "choice tile: a test tile on the page", made)) {
          const st = () => p.evaluate(() => { const el = document.querySelector("#ydsel").firstChild, sel = (el.shadowRoot || el).querySelector("ha-select"), dd = sel && sel.shadowRoot && sel.shadowRoot.querySelector("ha-dropdown");
            const cs = getComputedStyle((el.shadowRoot || el).querySelector(".bubble-dropdown-arrow")); return { open: !!(dd && dd.open), arrow: cs.display, calls: window.__ydSel }; });
          const bb = await (await p.$("#ydsel")).boundingBox();
          t.ok((await st()).arrow === "none", "choice tile: our styles are in use (no big pull-down button)");
          await p.mouse.click(bb.x + 120, bb.y + 25); await L.sleep(1200);
          const o = await st(); t.ok(o.open, "choice tile: a tap on the tile opens the list", JSON.stringify(o));
          // an open list: the first tap outside only closes it, the button under the tap gets nothing (dropdown guard, 2026-12-11)
          await p.evaluate(() => { const b = document.createElement("button"); b.id = "ydselbtn"; b.textContent = "x"; b.style.cssText = "position:fixed;left:260px;top:520px;width:80px;height:50px;z-index:99999"; window.__ydBtn = { down: 0, click: 0 };
            b.addEventListener("pointerdown", () => window.__ydBtn.down++); b.addEventListener("click", () => window.__ydBtn.click++); document.body.append(b); });
          await p.mouse.click(300, 545); await L.sleep(900);
          const g1 = await p.evaluate(() => window.__ydBtn), o1 = await st();
          t.ok(!o1.open, "open list: a tap outside closes it", JSON.stringify(o1));
          t.ok(g1.down === 0 && g1.click === 0, "open list: the button under that tap is not pressed", JSON.stringify(g1));
          await p.mouse.click(300, 545); await L.sleep(400);
          const g2 = await p.evaluate(() => window.__ydBtn); t.ok(g2.click === 1, "closed list: the next tap presses the button", JSON.stringify(g2));
          await p.evaluate(() => document.querySelector("#ydselbtn").remove());
          await p.mouse.click(bb.x + 120, bb.y + 25); await L.sleep(1200);
          t.ok((await st()).open, "choice tile: the list opens again after an outside tap");
          const ib = await (await p.evaluateHandle(() => { const el = document.querySelector("#ydsel").firstChild; return [...(el.shadowRoot || el).querySelectorAll("ha-dropdown-item")][1]; })).boundingBox();
          if (ib) { await p.mouse.click(ib.x + ib.width / 2, ib.y + ib.height / 2); await L.sleep(800); }
          const c = await st(); t.ok(c.calls.length === 1 && c.calls[0][1] === "select_option", "choice tile: a tap on a choice sets it", JSON.stringify(c));
        }
        await p.evaluate(() => { const b = document.querySelector("#ydsel"); if (b) b.remove(); });
      }
      // 14. Car pop-up Min. / Max. charge: a number as a list tile, choices in 5 % steps (in kWh: 5 % of the battery size), 2026-12-11
      { const made = await p.evaluate(async () => { const h0 = document.querySelector("home-assistant").hass; window.__ydNum = [];
          const h = { ...h0, callService: async (...a) => { window.__ydNum.push(a.slice(0, 3)); }, states: { ...h0.states,
            "number.t_min": { entity_id: "number.t_min", state: "20.0", attributes: { min: 0, max: 200, step: 0.5, unit_of_measurement: "kWh" } }, "number.t_cap": { entity_id: "number.t_cap", state: "24.5", attributes: {} },
            "number.t_soc": { entity_id: "number.t_soc", state: "85.0", attributes: { min: 0, max: 100, step: 5, unit_of_measurement: "%" } } } };
          const H = await window.loadCardHelpers(), box = document.createElement("div"); box.id = "ydnum"; box.style.cssText = "position:fixed;left:8px;top:150px;width:380px;z-index:99999;display:grid;grid-template-columns:1fr 1fr;gap:8px;grid-auto-rows:56px";
          for (const c of [{ entity: "number.t_min", name: "Min. charge", list: { from: 0, to: 50, capacity: "number.t_cap" } }, { entity: "number.t_soc", name: "Max. charge", list: { from: 50, to: 100 } }]) { const e = H.createCardElement({ type: "custom:yadash-inline-control", ...c }); e.hass = h; box.append(e); }
          document.body.append(box); await new Promise((r) => setTimeout(r, 1500));
          return [...box.children].map((e) => [...e.shadowRoot.querySelectorAll("ha-dropdown-item")].map((i) => i.textContent)); });
        t.ok(made[0].length === 12 && made[0][0] === "0 kWh" && made[0][1] === "1.23 kWh" && made[0][10] === "12.25 kWh", "Min. charge in kWh: 0 to half the battery in steps of 5 %", made[0].join(","));
        t.ok(made[0][11] === "20 kWh", "Min. charge: a current value that is not a step is in the list too", made[0].join(","));
        t.ok(made[1].length === 11 && made[1][0] === "50 %" && made[1][10] === "100 %", "Max. charge in %: 50 to 100 in steps of 5", made[1].join(","));
        const nb = await (await p.$("#ydnum")).boundingBox(); await p.mouse.click(nb.x + 120, nb.y + 28); await L.sleep(1000);
        const io = await (await p.evaluateHandle(() => document.querySelector("#ydnum").children[0].shadowRoot.querySelectorAll("ha-dropdown-item")[4])).boundingBox();
        const act = await p.evaluate(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a ? a.textContent.trim() : ""; });
        t.ok(act === "20 kWh", "open list: the current choice is the marked item, not the first one", act);
        if (t.ok(!!io, "Min. charge: a tap on the tile opens the list")) { await p.mouse.click(io.x + 20, io.y + 15); await L.sleep(700); }
        const nc = await p.evaluate(() => window.__ydNum); t.ok(nc.length === 1 && nc[0][1] === "set_value" && nc[0][2].value === 4.9, "Min. charge: a tap on a choice sets the number", JSON.stringify(nc));
        await p.evaluate(() => document.querySelector("#ydnum").remove()); }
      await p.reload(); await L.sleep(4000); }   // the page gets its real callService back
      // 15. Room pop-up, 2026-12-16: a real click on an x hides (Home Assistant's edit overlay of a card behind the pop-up took it and the card settings opened);
      //     Add card puts the new card outside the groups of your own (it went into the last group)
      { await use((o) => { const r = o.rooms.living_room = { ...(o.rooms.living_room || {}) }; r.extra_cards = [{ type: "heading", heading: "Wash", heading_style: "title" }]; });
        await edit("#room-living-room");
        const xc = await p.evaluate(() => { const S = window.__yadashEditApi.state; const i = S.items.find((x) => x.t.kind === "card" && x.outline.querySelector(".hd-x")); if (!i) return null; const b = i.outline.querySelector(".hd-x"); b.scrollIntoView({ block: "center" }); return i.t.key; });
        if (t.ok(!!xc, "pop-up x: a card in the Living Room pop-up has an x")) {
          await L.sleep(600);
          const c = await p.evaluate((k) => { const i = window.__yadashEditApi.state.items.find((x) => x.t.key === k); const r = i.outline.querySelector(".hd-x").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, xc);
          await p.evaluate(() => { window.__tl15 = []; new MutationObserver(() => { const x = window.__deep(".hd-toast").map((e) => e.textContent).join("|"); if (x) window.__tl15.push(x); }).observe(document.body, { subtree: true, childList: true, characterData: true }); });   // the toast goes away when the pop-up updates after the save
          await p.mouse.click(c[0], c[1]); await L.sleep(2500);
          const r = await p.evaluate(() => ({ modal: window.__deep(".hd-modal").some((e) => e.offsetWidth > 0), toast: [...new Set(window.__tl15)].join("|") }));
          t.ok(!r.modal && /Hidden/.test(r.toast), "pop-up x: a real click hides the card (no settings dialog)", JSON.stringify(r));
          if (r.modal) { await p.keyboard.press("Escape"); await L.sleep(500); }   // Escape also closes the pop-up: only to close a wrong dialog
          if (!(await p.evaluate(() => location.hash === "#room-living-room"))) await edit("#room-living-room");
        }
        const bc = async (re, sel) => { const c = await p.evaluate(([re, sel]) => { const e = window.__deep(sel).find((x) => x.offsetWidth > 0 && new RegExp(re).test(x.textContent + " " + (x.dataset.type || ""))); if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [re, sel]); if (c) await p.mouse.click(c[0], c[1]); return !!c; };
        if (t.ok(await bc("^Add card", ".hd-bar .hd-btn"), "add card: the bar has Add card")) {
          await L.sleep(2500); const st = [await bc("markdown", ".hd-btn[data-type]")]; await L.sleep(4000); st.push(await bc("^\\s*Add\\s*$", ".hd-modal .hd-btn")); await L.sleep(3000);
          st.push(await p.evaluate(() => location.hash + " " + window.__deep(".hd-modal").filter((e) => e.offsetWidth > 0).map((e) => e.textContent.replace(/\s+/g, " ").slice(0, 160)).join("|") + " " + window.__deep(".hd-bar .hd-btn").map((e) => e.textContent.trim()).join("/")));
          st.push(await L.barBtn(p, "Done")); await L.sleep(9000);
          const l = ((await ws(p, { type: "yadash/edit/room/get", area_id: "living_room" })).cards || []).map((x) => x.type === "heading" ? "H:" + x.heading : x.type);
          t.ok(l.join() === "markdown,H:Wash", "add card: a new card goes before the group of your own, not into it", l.join() + " steps " + JSON.stringify(st));
        } }
  } finally {
    await ws(p, { type: "yadash/edit/restore", options: orig }).catch(() => {});
    await s.ctx.close().catch(() => {});
  }
} };
