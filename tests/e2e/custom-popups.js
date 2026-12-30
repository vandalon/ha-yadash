// Run against a disposable, seeded HA worker: HA_URL=http://127.0.0.1:PORT node tests/e2e/custom-popups.js
const assert = require("node:assert/strict");
const L = require("./lib");

const heading = { type: "heading", heading: "Popup fixture controls", heading_style: "title" };
const nav = (name, hash) => ({ type: "button", name, tap_action: { action: "navigate", navigation_path: hash } });
const popup = (hash, name, content) => ({
  type: "custom:popup-card", hash, name, show_header: true, width: "460px",
  cards: [{ type: "markdown", content }],
});
const camera = { type: "picture-entity", entity: "camera.demo_camera", camera_view: "live", grid_options: { columns: 6, phone_columns: 12 } };
const yamlOnly = { type: "custom:fixture-yaml-only", extra: { enabled: true } };
const maintenance = {
  ...popup("fixture-maintenance", "Fixture maintenance", "Maintenance fixture contents"),
  cards: [
    { type: "markdown", content: "Maintenance fixture contents", grid_options: { columns: 12, rows: 2 } },
    camera, yamlOnly,
  ],
  extra_popup_option: { keep: true },
};
const conditional = {
  type: "conditional", conditions: [{ condition: "screen", media_query: "(min-width: 1px)" }],
  card: popup("#fixture-conditional", "Fixture conditional", "Conditional fixture contents"),
  grid_options: { columns: 8 },
};
const bubble = { type: "custom:bubble-card", card_type: "pop-up", hash: "#fixture-bubble", name: "Fixture Bubble", styles: "opaque settings" };
const placed = (card, id) => ({ ...card, view_layout: { yadash_id: id } });
const options = {
  general: { autohide_header: false },
  home: {
    extra_cards: [
      placed(nav("Open maintenance", "#fixture-maintenance"), "fixture-nav"),
      placed(heading, "fixture-heading"),
      placed(maintenance, "fixture-legacy1"),
      placed(conditional, "fixture-legacy2"),
      placed(nav("Open conditional", "#fixture-conditional"), "fixture-nav2"),
    ],
    order: ["home:custom:popup-card|", "home:grp:Popup fixture controls"],
  },
  advanced: { custom_popups: [placed(popup("#fixture-advanced", "Fixture advanced", "Advanced fixture contents"), "fixture-legacy3"), bubble] },
};

async function editMode(page) {
  await page.waitForFunction(() => window.__yadashEditApi);
  await page.evaluate(() => window.__yadashEditApi.setEdit(true));
  assert.ok(await L.editReady(page), "edit outlines are ready");
  await page.locator(".hd-busy").waitFor({ state: "detached" });
}

async function checkHome(page) {
  const { tiles, placeholders } = await page.evaluate(() => {
    const cfg = node => {
      const c = node.config || node._config;
      return c?.type === "custom:yadash-placeholder" ? c.config : c;
    };
    const tiles = window.__yadashEditApi.state.items
      .map(({ t }) => cfg(t.node))
      .filter(c => c?.view_layout?.yadash_id?.startsWith("fixture-legacy"))
      .map(c => c.name || c.card?.name);
    const popups = window.__deep("popup-card").filter(c => c._c?.hash?.startsWith("#fixture-"));
    const placeholders = popups.filter(c => !c._ph.hidden || c._item?.getBoundingClientRect().height > 0)
      .map(c => c._c.hash);
    return { tiles, placeholders };
  });
  assert.deepEqual(tiles, [], "legacy definitions have no Home edit outlines or handles");
  assert.deepEqual(placeholders, [], "popup definitions leave no placeholder rows");
}

async function scenario(browser, vp) {
  const ha = await L.ha();
  const iphone = L.pw.devices["iPhone 13"];
  const client = vp === "phone" ? { newContext: options => browser.newContext({ ...options, ...iphone }) } : browser;
  const session = await L.session(client, vp);
  const group = "f-home-popup-fixture-controls";
  await session.ctx.addInitScript(key => localStorage.setItem("yadash-fold", JSON.stringify({ [key]: 1 })), group);
  const { page } = session;
  page.setDefaultTimeout(15000);
  const panel = page.getByRole("dialog");
  const section = panel.locator("details").filter({ has: page.getByText("Custom pop-ups", { exact: true }) });
  const row = name => section.locator(".row").filter({ hasText: name });
  const yaml = panel.locator("ha-yaml-editor");
  const btn = name => panel.getByRole("button", { name, exact: true });
  const field = name => panel.locator("ha-form ha-selector-text input").nth(name === "Name" ? 0 : 1);
  const markdownEditor = panel.locator("hui-markdown-card-editor");
  const markdownContent = markdownEditor.locator(".cm-content");
  const fillCode = async (editor, value) => {
    await editor.press("ControlOrMeta+a");
    await page.keyboard.insertText(value);
  };
  const readYaml = () => yaml.evaluate(el => el.defaultValue);
  const savedPopups = async () => (await ha.call("yadash/edit/custom_popups/get")).cards;
  const cardRow = name => panel.locator(".hd-cards .row").filter({ hasText: name });
  const regenerate = () => ha.call("call_service", { domain: "yadash", service: "regenerate", return_response: true });
  const checkNavigation = async (label, hash, content) => {
    await page.locator("hui-button-card").filter({ hasText: label }).click();
    await page.waitForFunction(h => location.hash === h, hash);
    await page.waitForFunction(({ hash, content }) => window.__deep("popup-card").some(c =>
      c._c?.hash === hash && c._open && window.__deep("ha-markdown", c.shadowRoot)
        .some(m => (m.shadowRoot?.textContent || m.textContent).includes(content))), { hash, content });
    await L.clearHash(page);
    await page.waitForFunction(() => !window.__deep("popup-card").some(c => c._open));
  };
  try {
    await ha.call("yadash/edit/restore", { options });
    await regenerate();
    await L.openDash(session);
    await page.waitForFunction(key => document.documentElement.style.getPropertyValue("--yadash-fold-" + key) === "none", group);
    await editMode(page);
    await checkHome(page);
    assert.ok((await ha.call("yadash/edit/info")).home_cards.some(c => c.name === "Open maintenance"), "navigation card remains on Home");
    await page.locator(".hd-bar").getByRole("button", { name: "Settings", exact: true }).click();
    await panel.getByText("Custom pop-ups", { exact: true }).click();
    await row("Fixture advanced").waitFor();
    await row("Fixture conditional").waitFor();
    await row("Fixture maintenance").getByRole("button", { name: "Edit" }).click();
    await field("Name").fill("Edited maintenance");
    const markdown = cardRow("Markdown");
    await markdown.getByRole("button", { name: "Edit" }).click();
    await markdownEditor.waitFor();
    if (vp === "phone") await btn("Close").tap(); else await btn("Close").click();
    await panel.getByRole("heading", { name: "Edit pop-up" }).waitFor();
    await markdown.getByRole("button", { name: "Edit" }).click();
    await fillCode(markdownContent, "Edited maintenance contents");
    await btn("Save").click();
    await cardRow("fixture-yaml-only").getByRole("button", { name: "Edit" }).click();
    assert.deepEqual(await readYaml(), yamlOnly);
    await fillCode(yaml.locator(".cm-content"), "type: custom:fixture-yaml-only\nextra:\n  enabled: false\n");
    await btn("Save").click();
    await btn("Show code editor").click();
    const edited = {
      ...placed(maintenance, "fixture-legacy1"),
      name: "Edited maintenance",
      cards: [{ ...maintenance.cards[0], content: "Edited maintenance contents" }, camera, { ...yamlOnly, extra: { enabled: false } }],
    };
    assert.deepEqual(await readYaml(), edited);
    await btn("Show visual editor").click();
    await btn("Show code editor").click();
    assert.deepEqual(await readYaml(), edited);
    await btn("Save").click();
    await row("Edited maintenance").waitFor();

    await row("Fixture conditional").getByRole("button", { name: "Edit" }).click();
    await field("Name").fill("Edited conditional");
    const wrapped = placed({ ...conditional, card: { ...conditional.card, name: "Edited conditional" } }, "fixture-legacy2");
    await btn("Show code editor").click();
    assert.deepEqual(await readYaml(), wrapped);
    await btn("Save").click();
    await row("Edited conditional").waitFor();

    await row("Fixture Bubble").getByRole("button", { name: "Edit" }).click();
    assert.deepEqual(await readYaml(), bubble);
    assert.equal(await btn("Show visual editor").count(), 0);
    await btn("Cancel").click();

    await section.getByRole("button", { name: "Add pop-up" }).click();
    await field("Name").fill("Fixture created");
    await field("Hash").fill("#fixture-created");
    await btn("Add card").click();
    await btn("Cancel").click();
    await panel.getByRole("heading", { name: "New pop-up" }).waitFor();
    await btn("Add card").click();
    await panel.locator('[data-type="markdown"]').click();
    await fillCode(markdownContent, "New contents");
    await btn("Add").click();
    await btn("Add card").click();
    await panel.locator('[data-type="markdown"]').click();
    await fillCode(markdownContent, "Second card");
    await btn("Add").click();
    const cardRows = panel.locator(".hd-cards .row");
    await cardRows.last().getByRole("button", { name: "Drag to reorder" }).press("ArrowUp");
    await cardRows.last().getByRole("button", { name: "Remove", exact: true }).click();
    await btn("Tap again to remove").click();
    await btn("Add").click();
    const created = (await savedPopups()).find(c => c.hash === "#fixture-created");
    assert.equal(created.name, "Fixture created");
    assert.equal(created.cards.length, 1);
    assert.equal(created.cards[0].content, "Second card");

    await row("Fixture created").getByRole("button", { name: "Edit" }).click();
    await field("Hash").fill("#fixture-canceled");
    await cardRow("Markdown").getByRole("button", { name: "Edit" }).click();
    await fillCode(markdownContent, "This card edit will be canceled with the pop-up");
    await btn("Save").click();
    await btn("Cancel").click();
    assert.deepEqual((await savedPopups()).find(c => c.hash === "#fixture-created"), created);

    await row("Fixture created").getByRole("button", { name: "Edit" }).click();
    await panel.locator(".hd-foot").getByRole("button", { name: "Remove", exact: true }).click();
    await btn("Tap again to remove").click();
    await row("Fixture created").waitFor({ state: "detached" });
    await panel.getByRole("button", { name: "Cancel", exact: true }).click();
    await checkHome(page);
    await L.barBtn(page, "Done");
    await page.waitForFunction(() => !document.documentElement.hasAttribute("data-yadash-edit"));

    for (let i = 0; i < 2; i++) {
      await regenerate();
      await L.openDash(session);
      await checkNavigation("Open maintenance", "#fixture-maintenance", "Edited maintenance contents");
      await page.evaluate(key => window.dispatchEvent(new CustomEvent("ll-custom", { detail: { yadash_fold: key } })), group);
      await checkNavigation("Open conditional", "#fixture-conditional", "Conditional fixture contents");
    }
    const saved = (await ha.call("yadash/edit/options/get")).options;
    assert.deepEqual(saved.home.order, ["home:grp:Popup fixture controls"]);
    assert.equal(saved.advanced.custom_popups.length, 4);
    assert.deepEqual(saved.advanced.custom_popups.find(c => c.type === "conditional"), wrapped);
    assert.deepEqual(saved.advanced.custom_popups.find(c => c.hash === "fixture-maintenance"), edited);
    assert.deepEqual(saved.advanced.custom_popups.find(c => c.hash === "#fixture-bubble"), bubble);
  } catch (error) {
    console.error(await page.evaluate(() => window.__deep(".hd-modal,.hd-toast").map(e => e.textContent.trim().slice(0, 400))));
    console.error(session.log);
    throw error;
  } finally {
    await session.ctx.close();
    ha.close();
  }
}

(async () => {
  const base = process.env.HA_URL && new URL(process.env.HA_URL);
  assert.ok(base && ["localhost", "127.0.0.1"].includes(base.hostname) &&
    base.port && !["8123", "8124"].includes(base.port), "Use a disposable local HA worker.");
  for (const [engine, vp] of [[L.pw.chromium, "desktop"], [L.pw.webkit, "phone"]]) {
    const browser = await engine.launch();
    try {
      await scenario(browser, vp);
      console.log(`PASS ${engine.name()} / ${vp}`);
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
