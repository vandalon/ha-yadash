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

  // 2. Light sliders: own card, no Bubble Card, no "Configuration error"
  await L.setHash(p, "#room-office"); await L.sleep(2000);
  const sl = await count(p, "yadash-light-slider");
  t.ok(sl > 0, "Office pop-up has light sliders (yadash-light-slider)", sl + " sliders");
  const txt = (await L.popupOpen(p))?.text || "";
  t.ok(!/Configuration error/i.test(txt), "light sliders show no Configuration error", txt.slice(0, 200));
  t.ok((await count(p, "bubble-card")) === 0, "no Bubble Card is used");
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
  const car = await p.evaluate(() => { const e = window.__deep("mushroom-template-card").find((x) => x.offsetParent !== null && /#ev-cars/.test(JSON.stringify(x._config?.tap_action || {}))); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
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
  const out = await p.evaluate(() => window.__deep("mushroom-chips-card").flatMap((c) => [...(c.shadowRoot || c).querySelectorAll("*")].filter((e) => /chip$/.test(e.localName) && e.offsetParent !== null)).map((e) => e.getBoundingClientRect()).filter((r) => r.right > 0 && r.left < innerWidth).filter((r) => r.right > innerWidth + 1 || r.left < -1).length);   // off-screen carousel slides are left out
  t.ok(out === 0, "no chip sticks out of the screen", out + " chips outside");

  // 7. Glass theme: Ocean background on the view, see-through sidebar on desktop
  const bg = await p.evaluate(() => { const e = window.__deep("hui-view-background")[0]; return e ? getComputedStyle(e).backgroundImage : "none"; });
  t.ok(/gradient|url/.test(bg), "the view has the glass background", bg.slice(0, 80));
  if (vp === "desktop") {
    const sb = await p.evaluate(() => { const e = window.__deep("ha-sidebar")[0]; return e ? getComputedStyle(e).backgroundColor : ""; });
    t.ok(/rgba\(.*,\s*0?\.\d+\)|transparent/.test(sb), "the desktop sidebar is see-through on the glass view", sb);
  }

  // 8. Media card (look only, never click): each card on screen has its art area and its play button
  const media = await p.evaluate(() => window.__deep("advanced-media-card").map((m) => { const r = m.shadowRoot || m, a = r.querySelector(".art")?.getBoundingClientRect(); return a && a.right > 0 && a.left < innerWidth ? !!(a.width > 20 && r.querySelector(".pp")) : null; }).filter((x) => x !== null));
  t.ok(media.length > 0 && media.every(Boolean), "every media card on screen shows its art area and play button", JSON.stringify(media));

  // 9. Edit mode: move a tile, Done saves it, then put the old settings back
  const before = await getOpts(p);
  const cog = await center(p, ".hd-cog");
  if (t.ok(cog, "the edit gear is shown")) {
    await p.mouse.click(cog[0], cog[1]);
    await p.waitForFunction(() => document.documentElement.hasAttribute("data-yadash-edit"), null, { timeout: 15000 }).catch(() => {});
    await L.sleep(2500);
    const box = await p.evaluate(() => { const o = window.__deep(".hd-outline:not(.hd-hdr):not(.hd-merged):not(.hd-sub)").find((x) => x.offsetWidth > 60 && x.offsetHeight > 40); if (!o) return null; const r = o.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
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

  t.ok(s.log.pageerrors.length === 0, "no uncaught errors in the beta flows", s.log.pageerrors.join(" | "));
  await s.ctx.close();
} };
