// Dashboard loads clean: no error cards, no uncaught errors, no raw strings. Phone + desktop.
const L = require("../lib"); const BANNED = require("../banned");
module.exports = { name: "dashboard", viewports: ["phone", "desktop"], async run(t, b, vp) {
  const s = await L.session(b, vp); await L.openDash(s);
  t.ok((await L.cardErrors(s.page)).length === 0, "no error or pink cards", (await L.cardErrors(s.page)).join(" | "));
  t.ok(s.log.pageerrors.length === 0, "no uncaught page errors", s.log.pageerrors.join(" | "));
  t.ok(s.log.console.filter((c) => c.type === "error").length === 0, "no console errors", s.log.console.filter((c) => c.type === "error").map((c) => c.text).join(" | "));
  t.ok(s.log.failed.length === 0, "no failed requests", s.log.failed.join(" | "));
  const txt = (await L.allText(s.page)).filter((x) => !/^:host|^\s*[.#@:][\w-]/.test(x));
  const bad = txt.flatMap((x) => BANNED.filter((r) => r.test(x)).map((r) => x.slice(0, 60)));
  t.ok(bad.length === 0, "no banned or raw strings in visible text", bad.slice(0, 6).join(" | "));
  const ov = await s.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  t.ok(ov <= 1, "no horizontal overflow", "overflow " + ov + "px");
  await t.shot(s, "main"); await s.ctx.close();
} };
