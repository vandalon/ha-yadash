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
    await p.evaluate(() => { localStorage.removeItem("yadash_lite"); window.dispatchEvent(new Event("yadash-lite-changed")); }); await L.clearHash(p); await L.sleep(800);
    // 7. Domain tab: search filters the tiles; the groups stack without gaps (masonry)
    const paths = await p.evaluate(() => (window.__deep("hui-root")[0]?.lovelace?.config?.views || []).map((v) => [v.path, v.type]));
    const bs = paths.find((v) => v[0] === "d-binary-sensor");
    if (t.ok(bs, "domain tabs: the binary sensor tab exists", JSON.stringify(paths)) ) {
      t.ok(bs[1] === "masonry", "domain tabs: masonry layout (no gaps next to a long list)", bs[1]);
      await p.goto(p.url().split("#")[0].replace(/\/[^/]*$/, "/d-binary-sensor")); await L.sleep(7000);
      const box = await p.evaluate(() => { const s = window.__deep("yadash-tab-search")[0]; if (!s) return null; const r = s.shadowRoot.querySelector("input").getBoundingClientRect(); return [r.left + 20, r.top + r.height / 2]; });
      if (t.ok(box, "domain tabs: a search field is on the tab")) {
        const vis = () => p.evaluate(() => window.__deep("hui-card").filter((c) => (c.config || {}).type === "tile" && c.offsetParent).map((c) => c.config.entity));
        const all = await vis(); await p.mouse.click(box[0], box[1]); await p.keyboard.type("door"); await L.sleep(800); const hit = await vis();
        t.ok(hit.length > 0 && hit.length < all.length, "domain tabs: the search leaves only the matching tiles", hit.length + " of " + all.length);
      }
    }
  } finally {
    await ws(p, { type: "yadash/edit/restore", options: orig }).catch(() => {});
    await s.ctx.close().catch(() => {});
  }
} };
