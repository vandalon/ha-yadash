// Bubble Card hides a card until its style file request ends. After a restart the server is busy and answers late:
// each Bubble tile was then an empty hole. glass.js now shows a dim empty card in its place. Held back here: only that request.
const L = require("../lib");

module.exports = { name: "bubble-wait", viewports: ["desktop"], async run(t, b, vp) {
  const s = await L.session(b, vp), p = s.page;
  let release; const held = new Promise((r) => { release = r; });
  const tiles = () => p.evaluate(() => window.__deep("bubble-card").filter((e) => e.getBoundingClientRect().width > 0).map((e) => {
    const card = e.shadowRoot.querySelector("ha-card"), box = e.shadowRoot.querySelector(".bubble-container");
    return { held: card.hasAttribute("data-bubble-style-hide-mode"), h: Math.round(card.getBoundingClientRect().height),
      box: !!box && getComputedStyle(box).visibility === "visible", content: !!box && [...box.children].some((n) => getComputedStyle(n).visibility === "visible") };
  }));
  try {
    await p.route(/bubble-modules\.yaml/, async (r) => { await held; await r.fulfill({ status: 404, body: "" }).catch(() => {}); });
    await p.goto(L.H + "/" + L.VIEW, { waitUntil: "domcontentloaded" });
    await p.waitForFunction(() => window.__deep && window.__deep("bubble-card").some((e) => e.shadowRoot?.querySelector("ha-card[data-bubble-style-hide-mode] .bubble-container")), null, { timeout: 60000 });
    await L.sleep(2000);
    const w = await tiles();
    t.ok(w.length > 0 && w.every((x) => x.held), "the style file request is held back and Bubble Card hides its cards", JSON.stringify(w));
    t.ok(w.every((x) => x.h >= 40 && x.box && !x.content), "a hidden Bubble card shows an empty card in its place, not a hole", JSON.stringify(w));
    await t.shot(s, "waiting");
    release(); await L.sleep(3000);
    const d = await tiles();
    t.ok(d.length > 0 && d.every((x) => !x.held && x.h >= 40 && x.content), "after the answer each card is drawn as normal", JSON.stringify(d));
  } finally {
    release();
    await s.ctx.close().catch(() => {});
  }
} };
