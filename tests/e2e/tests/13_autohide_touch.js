// Hide the top bar (phone, real touch events): a swipe inside an open pop-up does not reveal the header or scroll the page; on the main screen a pull-down at the top shows it and a swipe up hides it again.
const L = require("../lib");
const hdr = (p) => p.evaluate(() => { try { const r = document.querySelector("home-assistant").shadowRoot.querySelector("home-assistant-main").shadowRoot.querySelector("ha-panel-lovelace").shadowRoot.querySelector("hui-root"); const h = r.shadowRoot.querySelector(".header"); return { hidden: /-110%|-100%/.test(h.style.transform), tf: h.style.transform, y: window.scrollY }; } catch (e) { return null; } });
module.exports = { name: "autohide-touch", viewports: ["phone"], async run(t, b, vp) {
  const s = await L.session(b, vp, { touch: true }); await L.openDash(s); const p = s.page; const cdp = await s.ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const swipe = async (x, y0, y1) => { await touch("touchStart", [[x, y0]]); const n = 10; for (let i = 1; i <= n; i++) { await touch("touchMove", [[x, y0 + ((y1 - y0) * i) / n]]); await L.sleep(25); } await touch("touchEnd", []); await L.sleep(700); };
  try {
    await L.sleep(2500); const h0 = await hdr(p);
    if (!t.ok(!!h0, "the header can be found")) return;
    if (!t.ok(h0.hidden, "the header is hidden by default", JSON.stringify(h0))) return;
    await L.setHash(p, "#room-living-room"); await L.sleep(2500);
    t.ok(!!(await L.popupOpen(p)), "a pop-up opens");
    await swipe(195, 250, 560); const h1 = await hdr(p);
    t.ok(h1.hidden && h1.y === h0.y, "swiping down inside a pop-up leaves the header hidden and the page where it was", JSON.stringify(h1));
    const still = !!(await L.popupOpen(p)); if (!still) { await L.setHash(p, "#room-living-room"); await L.sleep(2000); }   // a swipe down may close the pop-up
    await swipe(195, 400, 700); const h2 = await hdr(p);
    t.ok(h2.hidden, "a second swipe down (content at the top) still does not reveal it", JSON.stringify({ ...h2, popupStayedOpenAfterFirstSwipe: still }));
    await L.clearHash(p); await L.sleep(1200);
    await swipe(195, 200, 560); const h3 = await hdr(p);
    t.ok(!h3.hidden, "on the main screen a pull down at the top shows the header", JSON.stringify(h3));
    // the bar shows: a second pull that starts on the page (not on the bar) may refresh: the bar stays and the page is free to pull (owner 2026-12-10: only a pull on the bar refreshed)
    await L.sleep(400); await touch("touchStart", [[195, 300]]); for (let i = 1; i <= 6; i++) { await touch("touchMove", [[195, 300 + i * 30]]); await L.sleep(25); }
    const ov = await p.evaluate(() => document.documentElement.style.overscrollBehaviorY); const h3b = await hdr(p); await touch("touchEnd", []); await L.sleep(700);
    t.ok(!h3b.hidden && ov !== "none", "a second pull that starts on the page keeps the bar and lets the page pull (refresh)", JSON.stringify({ ov, hidden: h3b.hidden }));
    await touch("touchStart", [[195, 300]]); await L.sleep(60); await touch("touchEnd", []); await L.sleep(700); const h3c = await hdr(p);
    t.ok(h3c.hidden, "a tap on the page (no pull) still hides the bar", JSON.stringify(h3c));
    await swipe(195, 200, 560);   // show it again for the swipe-up check
    await swipe(195, 560, 200); const h4 = await hdr(p);
    t.ok(h4.hidden, "a swipe up hides it again", JSON.stringify(h4));
    await t.shot(s, "autohide");
  } finally { await s.ctx.close(); }
} };
