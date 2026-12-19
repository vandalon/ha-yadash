// Maps in a pop-up (real touch events, phone sheet and touch window): a drag on a map (xiaomi-vacuum-map-card, a Leaflet map) pans the map; it does not close the pop-up or swap to the prev / next pop-up. A swipe outside the map still does.
const L = require("../lib");
module.exports = { name: "popup-map-swipe", viewports: ["phone", "desktop"], async run(t, b, vp) {
  const s = await L.session(b, vp, { touch: true }); await L.openDash(s); const p = s.page; const cdp = await s.ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const drag = async ([x0, y0], [x1, y1]) => { await touch("touchStart", [[x0, y0]]); const n = 10; for (let i = 1; i <= n; i++) { await touch("touchMove", [[x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]]); await L.sleep(20); } await touch("touchEnd", []); await L.sleep(800); };
  // a check that the pop-up stays waits 1.5 s more: a swipe-out slide takes a moment, and an early look would miss the close
  // put two stand-in maps at the top of the open pop-up's body; return their centres, the top bar centre and the pop-up state
  const state = () => p.evaluate(() => {
    const o = window.__deep("popup-card").find((x) => x._open); if (!o) return null;
    const c = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; };
    const body = o._panel.querySelector(".body"); let m = body.querySelector("#t-maps");
    if (!m) { m = document.createElement("div"); m.id = "t-maps";
      m.innerHTML = `<xiaomi-vacuum-map-card style="display:block;height:140px;background:#456"></xiaomi-vacuum-map-card><div><div class="leaflet-container" style="height:140px;background:#564"></div></div>`;
      body.prepend(m); body.scrollTop = 0; }
    return { hash: location.hash, sheet: o._panel.classList.contains("sheet"), movable: o._c.movable === true, pn: !!(o._c.prev || o._c.next),
      vac: c(m.firstElementChild), leaf: c(m.querySelector(".leaflet-container")), head: c(o._top), tf: o._panel.style.transform || "none" };
  });
  try {
    await L.sleep(2000);
    for (const hash of ["#room-living-room", "#player-sonos-woonkamer"]) {   // a room pop-up, and a player pop-up with prev / next (the remotes)
    await L.setHash(p, hash); await L.sleep(2000);
    let st = await state(); if (!t.ok(!!st, "a pop-up opens: " + hash, vp)) return;
    if (hash.startsWith("#player") && !t.ok(st.pn, "the player pop-up has prev / next", JSON.stringify(st))) return;
    t.ok(st.sheet === (vp === "phone"), vp === "phone" ? "the phone shows a sheet" : "the wide screen shows a window", JSON.stringify(st));
    await drag(st.vac, [st.vac[0], st.vac[1] + 260]); let a = (await L.sleep(1500), await state());
    t.ok(!!a && a.hash === st.hash && !/translate/.test(a.tf), "a drag down on the vacuum map leaves the pop-up open and still", JSON.stringify(a));
    if (!a) return;
    await drag(a.leaf, [a.leaf[0], a.leaf[1] + 260]); a = (await L.sleep(1500), await state());
    t.ok(!!a && a.hash === st.hash && !/translate/.test(a.tf), "a drag down on a Leaflet map leaves the pop-up open and still", JSON.stringify(a));
    if (!a) return;
    if (a.pn) {
      await drag(a.vac, [a.vac[0] - 200, a.vac[1]]); a = (await L.sleep(1500), await state());
      t.ok(!!a && a.hash === st.hash, "a drag sideways on the map does not swap to the next pop-up", JSON.stringify(a));
      if (!a) return;
      await drag(a.head, [a.head[0] - 220, a.head[1]]); const sw = await state();
      t.ok(!!sw && sw.hash !== st.hash, "a swipe sideways outside the map still swaps the pop-up", JSON.stringify(sw));
      if (sw) a = sw;
    }
    if (a.movable && !a.sheet) { t.ok(true, "movable window: the top bar moves it, so no swipe-down check there"); continue; }
    await drag(a.head, [a.head[0], a.head[1] + 420]); let c = await state(); for (let i = 0; i < 10 && c; i++) { await L.sleep(200); c = await state(); }   // the slide-out can take a moment
    t.ok(!c, "a swipe down outside the map still closes the pop-up", JSON.stringify(c));
    if (c) { await L.clearHash(p); await L.sleep(1000); }
    }
  } finally { await L.clearHash(p).catch(() => {}); await s.ctx.close(); }
} };
