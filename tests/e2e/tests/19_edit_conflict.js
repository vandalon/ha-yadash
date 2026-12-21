// Two independent editor sessions start from the same revision and try to save different Home cards.
const L = require("../lib");
const ws = (p, msg) => p.evaluate((m) => document.querySelector("home-assistant").hass.callWS(m), msg);
const options = (p) => ws(p, { type: "yadash/edit/options/get" });
const done = (p) => p.locator(".hd-bar .hd-done");

async function draft(p, revision, cards) {
  await p.waitForFunction(() => !!window.__yadashEditApi);
  await p.evaluate(() => window.__yadashEditApi.setEdit(true));
  await L.editReady(p);
  await p.locator(".hd-busy").waitFor({ state: "detached" });
  await p.waitForFunction((rev) => window.__yadashEditApi.state.snapRev === rev, revision);
  // Use the editor's draft route so this test isolates saving from the card picker.
  const result = await ws(p, { type: "yadash/edit/home_cards/set", cards, __draft: true });
  if (!result.draft) throw new Error("The card edit did not stay in the browser draft");
  await done(p).filter({ hasText: "Done (1)" }).waitFor();
}

module.exports = { name: "edit-conflict", viewports: ["desktop"], async run(t, browser, vp) {
  const first = await L.session(browser, vp);
  let second, before, saved;
  const winner = "First browser's conflict test card";
  const loser = "Second browser's conflict test card";
  try {
    second = await L.session(browser, vp);
    await Promise.all([L.openDash(first), L.openDash(second)]);
    before = await options(first.page);
    if (!before.revision) throw new Error("The server did not return an edit revision");
    const cards = before.options.home?.extra_cards || [];
    await Promise.all([
      draft(first.page, before.revision, [...cards, { type: "markdown", content: winner }]),
      draft(second.page, before.revision, [...cards, { type: "markdown", content: loser }]),
    ]);
    t.ok((await options(first.page)).revision === before.revision, "both edits are still drafts before Done");

    await done(first.page).evaluate((button) => button.click());
    const outcome = await L.waitFor(first.page, () => {
      if (!document.documentElement.hasAttribute("data-yadash-edit")) return "saved";
      const notice = document.querySelector(".hd-modal, .hd-toast");
      return /could not save|changed on another device/i.test(notice?.textContent || "") ? notice.textContent : null;
    }, null, 15000);
    if (!t.ok(outcome === "saved", "the first editor finishes saving", outcome || "Edit mode stayed open")) return;
    saved = await options(first.page);
    const content = (snapshot) => snapshot.options.home?.extra_cards?.map((card) => card.content) || [];
    if (!t.ok(saved.revision !== before.revision && content(saved).includes(winner), "the first browser saved its card")) return;

    await done(second.page).evaluate((button) => button.click());
    const conflict = second.page.locator(".hd-modal").filter({ hasText: "Changed on another device" });
    await conflict.waitFor({ timeout: 15000 });
    t.ok((await conflict.textContent()).includes("Nothing was saved"), "the second browser explains the stale save was refused");
    const after = await options(second.page);
    t.ok(after.revision === saved.revision && content(after).includes(winner) && !content(after).includes(loser),
      "the second save left the first browser's revision and card in place");

    await conflict.getByRole("button", { name: "Discard and reload", exact: true }).click();
    await done(second.page).filter({ hasText: /^Done$/ }).waitFor();
    await L.openDash(second);
    await second.page.getByText(winner, { exact: true }).waitFor({ timeout: 15000 });
    t.ok(await second.page.getByText(loser, { exact: true }).count() === 0, "the reloaded dashboard shows only the first card");
  } finally {
    try {
      if (saved && saved.revision !== before.revision) {
        await ws(first.page, { type: "yadash/edit/restore", options: before.options, base_revision: saved.revision });
      }
    } finally {
      await Promise.all([first.ctx.close(), second?.ctx.close()]);
    }
  }
} };
