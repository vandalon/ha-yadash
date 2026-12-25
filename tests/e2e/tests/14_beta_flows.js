// Beta checklist flows (see ../CHECKLIST.md): room tiles and pop-ups, light sliders, domain tabs, car switcher, energy tile and
// graphs, chip rows, glass theme, media card look, edit mode Done. Look only for media: never press play, volume or the dial.
const L = require("../lib");
// visible text of an element, shadow DOM included, style and script left out
const TXT = `window.__txt = (e) => { const o = []; const w = (r) => r.childNodes.forEach((n) => { if (n.nodeType === 3) o.push(n.textContent); else if (n.nodeType === 1 && !["STYLE", "SCRIPT"].includes(n.tagName)) { if (n.shadowRoot) w(n.shadowRoot); w(n); } }); if (e.shadowRoot) w(e.shadowRoot); w(e); return o.join(" ").replace(/\\s+/g, " ").trim(); };`;
// center: an element is scrolled into view first (a user's own cards can push a room tile below the screen)
const center = (p, sel, filter = "") => p.evaluate(([s, f]) => { const e = window.__deep(s).filter((x) => x.getClientRects().length && (!f || new RegExp(f).test(window.__txt(x))))[0]; if (!e) return null; e.scrollIntoView({ block: "center", inline: "nearest" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, [sel, filter]);
const count = (p, sel) => p.evaluate((s) => window.__deep(s).filter((x) => x.offsetParent !== null || x.getClientRects().length).length, sel);
const getOpts = (p) => p.evaluate(() => document.querySelector("home-assistant").hass.callWS({ type: "yadash/edit/options/get" }));
const close = async (p) => { await L.clearHash(p); await L.sleep(700); };

module.exports = { name: "beta-flows", viewports: ["desktop", "phone"], async run(t, b, vp) {
  const s = await L.session(b, vp); await s.ctx.addInitScript(TXT); await L.openDash(s); const p = s.page;
  const cfg = await p.evaluate(() => window.__deep("hui-root")[0]?.lovelace?.config || {});

  // 1. Room tiles and pop-ups
  const tiles = await p.evaluate(() => window.__deep("yadash-room-tile").filter((e) => e.offsetParent !== null).map((e) => window.__txt(e)));
  t.ok(tiles.length >= 5, "room tiles are shown", tiles.length + " tiles");
  t.ok(tiles.every((x) => x.length > 1), "every room tile has a name", JSON.stringify(tiles.filter((x) => x.length <= 1)));
  const lr = await center(p, "yadash-room-tile", "Living Room");
  if (t.ok(lr, "Living Room tile found")) {
    await p.mouse.click(lr[0], lr[1]); await L.sleep(2000);
    const pop = await L.popupOpen(p);
    t.ok(pop && /Living Room/.test(pop.text), "a tap on the Living Room tile opens its pop-up", JSON.stringify(pop).slice(0, 200));
    t.ok((await L.cardErrors(p)).length === 0, "Living Room pop-up has no error card", JSON.stringify(await L.cardErrors(p)));
    await t.shot(s, "room-living"); await close(p);
  }

  // 2. Light sliders: Bubble Card sliders, no "Configuration error"
  await L.setHash(p, "#room-office"); await L.sleep(2000);
  const sl = await p.evaluate(() => window.__deep("bubble-card").filter((x) => (x.offsetParent !== null || x.getClientRects().length) && (x.config || x._config || {}).button_type === "slider").length);
  t.ok(sl > 0, "Office pop-up has light sliders (Bubble slider)", sl + " sliders");
  const txt = (await L.popupOpen(p))?.text || "";
  t.ok(!/Configuration error/i.test(txt), "light sliders show no Configuration error", txt.slice(0, 200));
  await t.shot(s, "room-office"); await close(p);
  await L.setHash(p, "#office-lights"); await L.sleep(1800);
  const ol = await L.popupOpen(p);
  t.ok(ol && /Ceiling|RGBW/i.test(ol.text), "the light group pop-up (#office-lights) lists its member lights", JSON.stringify(ol).slice(0, 200));
  await close(p);

  // 3. Domain tabs (on in the demo): views d-<domain> after Home, and they render
  const views = (cfg.views || []).map((v) => v.path);
  t.ok(views[0] === "home" && views.includes("d-light"), "domain tabs follow Home", views.join(","));
  if (views.includes("d-light")) {
    await p.goto(L.H + "/" + L.VIEW.split("/")[0] + "/d-light"); await L.settle(p);
    const n = await count(p, "hui-tile-card, hui-card");
    t.ok(n > 3, "the Lights tab shows cards", n + " cards");
    t.ok((await L.cardErrors(p)).length === 0, "the Lights tab has no error card", JSON.stringify(await L.cardErrors(p)));
    await t.shot(s, "tab-light");
    await L.openDash(s);
  }

  // 4. Car tile and switcher (2+ cars: one tile, one #ev-cars pop-up)
  const car = await p.evaluate(() => { const e = window.__deep("bubble-card").find((x) => x.offsetParent !== null && /#ev-cars/.test(JSON.stringify((x.config || x._config || {}).tap_action || (x.config || x._config || {}).button_action || {}))); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  if (t.ok(car, "one car tile on Home opens #ev-cars")) {
    await p.mouse.click(car[0], car[1]); await L.sleep(2200);
    const sw = await p.evaluate(() => { const e = window.__deep("yadash-ev-cars-card")[0]; if (!e) return null; const r = e.shadowRoot || e; return { btn: [...r.querySelectorAll(".sw button")].map((x) => x.textContent.trim()), sets: r.querySelectorAll(".set").length }; });
    t.ok(sw && sw.btn.length >= 2 && sw.sets === sw.btn.length, "the car pop-up has a switcher with one button per car", JSON.stringify(sw));
    if (sw && sw.btn.length >= 2) {
      const c2 = await p.evaluate(() => { const r = (window.__deep("yadash-ev-cars-card")[0].shadowRoot).querySelectorAll(".sw button")[1].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await p.mouse.click(c2[0], c2[1]); await L.sleep(800);
      const st = await p.evaluate(() => { const r = window.__deep("yadash-ev-cars-card")[0].shadowRoot; return { pressed: [...r.querySelectorAll(".sw button")].map((x) => x.getAttribute("aria-pressed")), shown: [...r.querySelectorAll(".set")].map((x) => !x.hidden) }; });
      t.ok(st.pressed[1] === "true" && st.shown[1] && !st.shown[0], "a tap on the second car shows that car", JSON.stringify(st));
      t.ok((await count(p, "yadash-ev-card")) >= 1, "the car pop-up shows the car card");
    }
    t.ok((await L.cardErrors(p)).length === 0, "car pop-up has no error card", JSON.stringify(await L.cardErrors(p)));
    await t.shot(s, "cars"); await close(p);
  }

  // 5. Energy tile and graphs: 24 price bars on the tile, own graph card in #power, no ApexCharts
  const bars = await p.evaluate(() => { const e = window.__deep("price-bars").find((x) => x.offsetParent !== null); return e ? (e.shadowRoot || e).querySelectorAll(".b").length : -1; });
  t.ok(bars >= 8, "the energy tile shows the price bars (8 or more)", bars + " bars");
  await L.setHash(p, "#power"); await L.sleep(1500);
  await p.waitForFunction(() => { const g = window.__deep("yadash-graph-card").filter((x) => x.getClientRects().length); return g.length && g.every((x) => (x.shadowRoot || x).querySelectorAll("path, polyline, rect").length > 2); }, null, { timeout: 15000 }).catch(() => {});   // history loads first
  const g = await p.evaluate(() => window.__deep("yadash-graph-card").filter((x) => x.getClientRects().length).map((x) => (x.shadowRoot || x).querySelectorAll("path, polyline, rect").length));
  t.ok(g.length > 0 && g.every((n) => n > 2), "the power pop-up draws its graphs with yadash-graph-card", JSON.stringify(g));
  t.ok((await count(p, "apexcharts-card")) === 0, "no ApexCharts card is used");
  t.ok((await L.cardErrors(p)).length === 0, "power pop-up has no error card", JSON.stringify(await L.cardErrors(p)));
  await t.shot(s, "power"); await close(p);

  // 6. Chip rows: no Location chip, no chip outside the screen
  const hashes = await p.evaluate(() => window.__deep("popup-card").map((e) => (e._config || {}).hash));
  t.ok(!hashes.includes("#location"), "the Location chip and pop-up are gone");
  const out = await p.evaluate(() => window.__deep("yadash-chip, .bubble-sub-button").filter(e => e.offsetParent !== null).map((e) => e.getBoundingClientRect()).filter((r) => r.right > 0 && r.left < innerWidth).filter((r) => r.right > innerWidth + 1 || r.left < -1).length);   // off-screen carousel slides are left out
  t.ok(out === 0, "no chip sticks out of the screen", out + " chips outside");

  // 7. Glass theme: Ocean background on the view, see-through sidebar on desktop
  const bg = await p.evaluate(() => { const e = window.__deep("hui-view-background")[0]; return e ? getComputedStyle(e).backgroundImage : "none"; });
  t.ok(/gradient|url/.test(bg), "the view has the glass background", bg.slice(0, 80));
  if (vp === "desktop") {
    const sb = await p.evaluate(() => { const e = window.__deep("ha-sidebar")[0]; return e ? getComputedStyle(e).backgroundColor : ""; });
    t.ok(/rgba\(.*,\s*0?\.\d+\)|rgba\(.*,\s*0\)|transparent/.test(sb), "the desktop sidebar is see-through on the glass view", sb);   // fully transparent counts too (0.4.7 beta01: no layer at all)
  }

  // 8. Media card (look only, never click): each card on screen has its art area and its play button
  const media = await p.evaluate(() => window.__deep("advanced-media-card").map((m) => { const r = m.shadowRoot || m, a = r.querySelector(".art")?.getBoundingClientRect(); return a && a.right > 0 && a.left < innerWidth ? !!(a.width > 20 && r.querySelector(".pp")) : null; }).filter((x) => x !== null));
  t.ok(media.length > 0 && media.every(Boolean), "every media card on screen shows its art area and play button", JSON.stringify(media));

  // 9. Edit mode: move a tile, Done saves it, then put the old settings back
  const before = await getOpts(p);
  const cog = await center(p, ".hd-cog");
  if (t.ok(cog, "the edit gear is shown")) {
    await p.mouse.click(cog[0], cog[1]); await L.sleep(150); await p.mouse.click(cog[0], cog[1]);
    await p.waitForFunction(() => document.documentElement.hasAttribute("data-yadash-edit"), null, { timeout: 15000 }).catch(() => {});
    await L.editReady(p, t); await L.sleep(2500);
    const box = await L.waitFor(p, () => { const o = window.__deep(".hd-outline:not(.hd-hdr):not(.hd-merged):not(.hd-sub)").find((x) => x.offsetWidth > 60 && x.offsetHeight > 40); if (!o) return null; const r = o.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    if (box) { await p.mouse.move(box[0], box[1]); await p.mouse.down(); await L.sleep(650); for (let i = 1; i <= 12; i++) { await p.mouse.move(box[0] + 5 * i, box[1] + 10 * i); await L.sleep(60); } await p.mouse.up(); await L.sleep(1200); }
    t.ok(await L.barBtn(p, "Done"), "Done is in the edit bar");
    await p.waitForFunction(() => !document.documentElement.hasAttribute("data-yadash-edit"), null, { timeout: 30000 }).catch(() => {});
    await L.settle(p, 20000);
    t.ok(!(await p.evaluate(() => document.documentElement.hasAttribute("data-yadash-edit"))), "Done leaves edit mode");
    t.ok((await L.cardErrors(p)).length === 0, "no error card after Done", JSON.stringify(await L.cardErrors(p)));
    t.ok((await count(p, "yadash-room-tile")) >= tiles.length, "the room tiles are all back after Done");
    await t.shot(s, "after-done");
    const after = await getOpts(p);
    if (JSON.stringify(after.options) !== JSON.stringify(before.options)) await p.evaluate(async ([o, r]) => document.querySelector("home-assistant").hass.callWS({ type: "yadash/edit/restore", options: o, base_revision: r }), [before.options, after.revision]).catch((e) => t.ok(false, "restore the settings after Done", String(e)));
  }

  // 10. Check the edit frames on Home and in a room. Home pop-up definitions are saved in Settings (desktop only: adds ~100 cards).
  // The cards are saved straight through the websocket, then all settings are put back as they were.
  if (vp === "desktop") {
    const snap = await getOpts(p); const ws = (m) => p.evaluate((x) => document.querySelector("home-assistant").hass.callWS(x), m);
    try {
      await p.evaluate(() => window.__yadashEditApi.setEdit(true)); await L.sleep(2500);
      t.ok(await L.barBtn(p, "Add card"), "Add card is in the edit bar");
      await p.waitForFunction(() => window.__deep(".hd-types .hd-btn[data-type]").length > 10, null, { timeout: 15000 }).catch(() => {}); await L.sleep(2500);   // HA's own card list fills in a moment later
      const types = await p.evaluate(() => [...new Set(window.__deep(".hd-types .hd-btn[data-type]").map((b) => b.dataset.type))]);
      t.ok(types.length > 40, "the Add card list holds the HA, YADASH and HACS cards", types.length + " types");
      await p.evaluate(() => { const b = window.__deep(".hd-modal .hd-btn").find((x) => /Cancel/.test(x.textContent)); if (b) b.click(); });
      await p.evaluate(() => window.__yadashEditApi.setEdit(false)); await L.sleep(800);
      const cfgs = await p.evaluate(async (types) => {   // each type with its own first setup (getStubConfig), as the dialog starts it
        const h = document.querySelector("home-assistant").hass, ents = Object.keys(h.states), helpers = window.loadCardHelpers ? await window.loadCardHelpers() : null;
        const tm = (pr, ms) => Promise.race([pr, new Promise((r) => setTimeout(r, ms))]);
        const out = [];
        for (const t of types) {
          if (t === "tile:cover") { const e = ents.find((k) => k.startsWith("cover.")); out.push({ type: "tile", ...(e ? { entity: e } : {}), features: [{ type: "cover-open-close" }, { type: "cover-position" }], features_position: "inline" }); continue; }
          const tag = /^custom:/.test(t) ? t.slice(7) : "hui-" + t + "-card";
          if (!/^custom:/.test(t) && helpers && !customElements.get(tag)) { try { helpers.createCardElement({ type: t }); } catch (e) { /* loads it */ } await tm(customElements.whenDefined(tag), 3000); }
          const C = customElements.get(tag); let c = null;
          try { c = C && C.getStubConfig ? await tm(Promise.resolve(C.getStubConfig(h, ents, ents)), 3000) : null; } catch (e) { c = null; }
          out.push({ ...(c && typeof c === "object" && !Array.isArray(c) ? c : {}), type: t });
        }
        return out.sort((a, b) => (a.type === "heading") - (b.type === "heading"));   // a heading last: it starts a group, it must not take the other test cards into it
      }, types);
      cfgs.unshift({ type: "custom:not-installed-card" }, { type: "custom:yadash-e2e-late-card" });   // a card that is not installed (HA shows its error card), and one whose element registers only after the page is drawn (a HACS card that loads late)
      const info = await ws({ type: "yadash/edit/info" });
      const slug = info.rooms["room-living"] ? "room-living" : Object.keys(info.rooms)[0], area = info.rooms[slug].area_id;
      const homeOld = (snap.options.home || {}).extra_cards || [], roomOld = ((snap.options.rooms || {})[area] || {}).extra_cards || [];
      await ws({ type: "yadash/edit/home_cards/set", cards: [...homeOld, ...cfgs] });
      await ws({ type: "yadash/edit/room_cards/set", area_id: area, cards: [...roomOld, ...cfgs] });
      const now = (await getOpts(p)).options;
      const ids = (l, n) => l.slice(n).map((c) => [c.type, (c.view_layout || {}).yadash_id]);
      const homeIds = ids(now.home.extra_cards, homeOld.length), roomIds = ids(now.rooms[area].extra_cards, roomOld.length);
      const previousPopupCount = snap.options.advanced?.custom_popups?.length || 0;
      const popupIds = ids(now.advanced?.custom_popups || [], previousPopupCount);
      const popupTypes = cfgs.filter(c => typeof c.hash === "string" && c.hash &&
        (c.type === "custom:popup-card" || (c.type === "custom:bubble-card" && c.card_type === "pop-up"))).map(c => c.type);
      t.ok(JSON.stringify(popupIds.map(([type]) => type)) === JSON.stringify(popupTypes),
        "Home pop-up definitions are saved in Settings", JSON.stringify(popupIds));
      const allIds = [...homeIds, ...popupIds, ...roomIds].map(([, id]) => id);
      t.ok(homeIds.length + popupIds.length === cfgs.length && roomIds.length === cfgs.length &&
        allIds.every(Boolean) && new Set(allIds).size === allIds.length, "every saved card got its own id",
        JSON.stringify({ home: homeIds.length, popups: popupIds.length, room: roomIds.length, expected: cfgs.length }));
      const check = (list) => p.evaluate((list) => {   // per card: ok, or what is missing
        const api = window.__yadashEditApi, idOf = (n) => ((api.cfgOf(n) || {}).view_layout || {}).yadash_id;
        const up = (n) => n.parentElement || (n.parentNode && n.parentNode.host);
        const group = (ty, id) => { if (ty !== "heading") return null; let n = window.__deep("hui-card").find((x) => idOf(x) === id); for (let k = 0; n && k < 8; k++, n = up(n)) { const it = (api.state.items || []).find((x) => x.t.node === n && x.t.kind === "part"); if (it) return it; } return null; };   // a heading you add in a room starts a group: the group's frame is its frame
        return list.map(([ty, id]) => { const it = (api.state.items || []).find((x) => idOf(x.t.node) === id) || group(ty, id); const xo = it && ((it.outline && it.outline.querySelector(".hd-x")) || (it.group && it.group.querySelector(".hd-x"))); if (it) return [ty, xo ? "ok" : "no x"]; return [ty, window.__deep("hui-card").some((n) => idOf(n) === id) ? "no frame" : "not on page"]; }).filter((x) => x[1] !== "ok");
      }, list);
      await L.openDash(s); await L.sleep(1500);   // the late card is not defined yet: HA draws its error card first
      await p.evaluate(() => { if (!customElements.get("yadash-e2e-late-card")) customElements.define("yadash-e2e-late-card", class extends HTMLElement { setConfig(c) { this.c = c; } set hass(h) { if (!this.textContent) this.textContent = "late card"; } getCardSize() { return 1; } }); });
      await L.sleep(3000);
      t.ok(await p.evaluate(() => window.__deep("yadash-e2e-late-card").some((x) => x.getClientRects().length)), "a card that registers late is drawn without a reload");   // edit mode shows stand-ins: checked before it
      await p.evaluate(() => window.__yadashEditApi.setEdit(true)); await L.sleep(4000);
      const badHome = await check(homeIds);
      const unk = homeIds.find((x) => x[0] === "custom:not-installed-card")[1];   // the card that is not installed: its settings open (the code editor: it has no visual one)
      const at = await p.evaluate((id) => { const api = window.__yadashEditApi; const it = (api.state.items || []).find((x) => ((api.cfgOf(x.t.node) || {}).view_layout || {}).yadash_id === id); if (!it || !it.outline) return null; it.t.node.scrollIntoView({ block: "center" }); const r = it.outline.getBoundingClientRect(); return [r.x + r.width / 2, r.y + Math.min(r.height / 2, 40)]; }, unk);
      if (t.ok(at, "the card that is not installed has a frame")) {
        await L.sleep(800); const at2 = await p.evaluate((id) => { const api = window.__yadashEditApi; const it = (api.state.items || []).find((x) => ((api.cfgOf(x.t.node) || {}).view_layout || {}).yadash_id === id); const r = it.outline.getBoundingClientRect(); return [r.x + r.width / 2, r.y + Math.min(r.height / 2, 40)]; }, unk);
        await p.mouse.click(at2[0], at2[1]);
        await p.waitForFunction(() => window.__deep(".hd-modal ha-yaml-editor").length > 0, null, { timeout: 15000 }).catch(() => {});
        t.ok(await p.evaluate(() => window.__deep(".hd-modal ha-yaml-editor").length > 0), "a tap on it opens its code editor");
        await p.evaluate(() => { const b = window.__deep(".hd-modal .hd-btn").find((x) => /Cancel/.test(x.textContent)); if (b) b.click(); }); await L.sleep(800);
      }
      t.ok(badHome.length === 0, "on Home every added visible card has a frame and an x", JSON.stringify(badHome));
      await L.setHash(p, "#" + slug); await L.sleep(4000);
      const badRoom = await check(roomIds);
      t.ok(badRoom.length === 0, "in the " + slug + " pop-up every added card type has a frame and an x", JSON.stringify(badRoom));
      await t.shot(s, "all-cards-room");
      await p.evaluate(() => window.__yadashEditApi.setEdit(false)); await close(p);
    } finally {
      const cur = await getOpts(p).catch(() => null);
      if (cur && JSON.stringify(cur.options) !== JSON.stringify(snap.options)) await p.evaluate(async ([o, r]) => document.querySelector("home-assistant").hass.callWS({ type: "yadash/edit/restore", options: o, base_revision: r }), [snap.options, cur.revision]).catch((e) => t.ok(false, "remove the test cards (restore the settings)", String(e)));
    }
  }

  t.ok(s.log.pageerrors.length === 0, "no uncaught errors in the beta flows", s.log.pageerrors.join(" | "));
  await s.ctx.close();
} };
