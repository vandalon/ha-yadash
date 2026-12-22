// Regression checks for previously reported issues NU1 and NU2.
const L = require("../lib");
module.exports = { name: "known-issues", viewports: ["desktop"], async run(t, b, vp) {
  const s = await L.session(b, vp); await L.openDash(s); const p = s.page;
  // NU1: the Assistant chip must not open a pop-up with "Custom element doesn't exist: chat-assistant"
  const ce = await p.evaluate(() => !!customElements.get("chat-assistant"));
  const hasPopup = await p.evaluate(() => window.__deep("popup-card").some((e) => (e._config?.hash || "") === "#assistant"));
  t.ok(!hasPopup || ce, "[NU1] Assistant pop-up only exists when custom:chat-assistant is loaded", "popup=" + hasPopup + " element=" + ce);
  // NU2: a player pop-up must not hold only the "no Favorites" text for a non-Sonos player
  await L.setHash(p, "#player-walkman-remote");
  const pu = await L.popupOpen(p, 5000); t.ok(!!pu, "player pop-up opens"); const txt = pu?.text || "";
  t.ok(pu && !/no favorites/i.test(txt), "[NU2] non-Sonos player pop-up does not show raw 'no Favorites'", (txt.match(/.{0,30}no favorites.{0,30}/i) || [""])[0]);
  t.ok(pu && !/does not support browsing media/i.test(txt), "[NU2] non-Sonos player pop-up does not show the raw text 'Player does not support browsing media'", (txt.match(/.{0,30}browsing media/i) || [""])[0]);
  await t.shot(s, "nu2"); await s.ctx.close();
} };
