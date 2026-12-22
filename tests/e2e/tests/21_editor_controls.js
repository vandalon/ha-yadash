// The Kitchen washer, stock Apple TV icons and Energy totals are part of the synthetic demo.
const L = require("../lib");
const modal = ".hd-modal .hd-panel";
const valueChanged = (form, patch) => form.dispatchEvent(new CustomEvent("value-changed", { detail: { value: { ...form.data, ...patch } } }));

async function search(t, p) {
  await p.goto(L.H + "/" + L.VIEW.replace(/\/[^/]*$/, "/d-sensor"));
  const field = p.locator("yadash-tab-search input:visible").first();
  await field.waitFor();
  const id = "sensor.solar_inverter_energy";
  const visible = id => window.__deep("hui-card").some(c => c.config?.entity === id && c.offsetWidth);
  await p.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--yadash-fold-f-d-sensor-energy-totals").trim() === "none");
  const folded = !(await p.evaluate(visible, id));
  await field.fill(id);
  const found = await L.waitFor(p, id => {
    const tiles = window.__deep("hui-card").filter(c => c.config?.type === "tile" && c.offsetWidth);
    return tiles.length === 1 && tiles[0].config.entity === id;
  }, id, 3000);
  await p.keyboard.press("Tab");
  const focused = await p.locator("yadash-tab-search .x:focus").count();
  await p.keyboard.press("Enter");
  const cleared = await field.inputValue() === "";
  t.ok(focused && cleared && await field.evaluate(e => e.matches(":focus")), "Tab and Enter clear search and return focus");
  if (!cleared) await field.fill("");
  const restored = await L.waitFor(p, id => !window.__deep("hui-card").some(c => c.config?.entity === id && c.offsetWidth), id, 2000);
  t.ok(folded && found && restored, "search reveals a folded sensor and clearing restores the fold", JSON.stringify({ folded, found, restored }));
}

async function editor(t, p) {
  const tile = p.locator("yadash-room-tile:visible").filter({ hasText: "Kitchen" }).first().locator("ha-card");
  await tile.focus();
  const focus = await tile.evaluate(e => e.matches(":focus"));
  if (focus) await p.keyboard.press("Enter");
  t.ok(focus && await L.waitFor(p, () => location.hash === "#room-kitchen"), "Kitchen opens from the keyboard");
  if (focus) { await L.clearHash(p); await L.sleep(600); }
  await p.evaluate(() => window.__yadashEditApi.setEdit(true));
  await L.editReady(p); await p.locator(".hd-busy").waitFor({ state: "detached" });
  await L.barBtn(p, "Settings");
  const panel = p.locator(modal);
  await panel.locator("h2").filter({ hasText: /^Settings$/ }).waitFor();
  t.ok(await p.getByRole("dialog", { name: "Settings", exact: true }).count() === 1 &&
    await panel.evaluate(e => e.matches(":focus-within")), "Settings is named and takes initial focus");
  await p.keyboard.press("Escape"); await panel.waitFor({ state: "detached" });
  await p.waitForFunction(() => !history.state?.hdDialog);
  await L.setHash(p, "#room-kitchen");
  await p.waitForFunction(() => window.__deep(".hd-bar").some(b => b.textContent.includes("Add group")));
  await L.barBtn(p, "Settings");
  const appliances = panel.locator("details").filter({ has: p.locator("summary").filter({ hasText: /^Appliances/ }) });
  const washer = appliances.locator(".hd-chip").filter({ hasText: /washing machine/i }).first();
  const visibility = washer.locator("[aria-pressed]");
  await visibility.click();
  const reset = appliances.getByRole("button", { name: "Reset to automatic", exact: true });
  await reset.focus(); await p.keyboard.press("Enter");
  const entered = await visibility.getAttribute("aria-pressed") === "true";
  if (entered) await visibility.click();
  await reset.focus(); await p.keyboard.press("Space");
  t.ok(entered && await visibility.getAttribute("aria-pressed") === "true", "Enter and Space reset appliance visibility");
  await washer.locator("[aria-label=Settings]").click();
  const form = appliances.locator("ha-form").first();
  const warning = appliances.getByRole("alert");
  await form.evaluate(valueChanged, { entity: "" });
  t.ok(await warning.filter({ hasText: "Choose a running sensor" }).isVisible(), "clearing a running sensor gives an immediate warning");
  await form.evaluate(valueChanged, { entity: "sensor.washing_machine_power" });
  await appliances.locator("ha-form").last().evaluate(valueChanged, { add: "binary_sensor.outside" });
  await appliances.locator(".hd-chip [aria-label=Settings]").last().click();
  await form.evaluate(valueChanged, { entity: "sensor.washing_machine_power" });
  t.ok(await warning.filter({ hasText: "different running sensor" }).isVisible(), "reassigning a second appliance to the same sensor warns before saving");
  await reset.click();
  await washer.locator("[aria-label=Settings]").click();
  await form.evaluate(valueChanged, { card: "custom" });
  await panel.locator("[data-type=tile]").waitFor();
  await panel.getByRole("button", { name: "Cancel", exact: true }).click();
  await washer.waitFor();
  await p.goBack();
  const closed = await L.waitFor(p, () => !window.__yadashEditApi.state.dialog, null, 1500);
  t.ok(closed, "one Back closes room settings after canceling the appliance picker");
  if (!closed) await p.goBack();
  await panel.waitFor({ state: "detached" });

  await L.barBtn(p, "Add card");
  await panel.locator("[data-type=tile]").click();
  await panel.getByText("Show code editor", { exact: true }).click();
  const yaml = panel.locator("ha-yaml-editor");
  const change = cfg => yaml.evaluate((el, value) => el.dispatchEvent(new CustomEvent("value-changed", { detail: { value, isValid: true } })), cfg);
  const add = panel.getByRole("button", { name: "Add", exact: true });
  await change({ type: "tile" });
  const blocked = await add.isDisabled();
  await change({ type: "tile", entity: "sensor.washing_machine_power" });
  t.ok(blocked && await add.isEnabled(), "Tile needs an entity before Add and recovers when corrected");
  await panel.locator(".hd-x").click();
  await p.waitForFunction(() => !history.state?.hdDialog);

  // Another connection renames the washer while the room editor still holds the old list.
  await L.barBtn(p, "Settings");
  await washer.locator("[aria-label=Settings]").click();
  await form.evaluate(valueChanged, { card: "tile" });
  const other = await L.ha(), area_id = "kitchen", id = "sensor.washing_machine_power";
  let saved;
  try {
    const read = () => other.call("yadash/edit/appliances/get", { area_id });
    const { items, appliance_revision } = await read();
    const name = "Concurrent washer edit";
    items.find(x => x.entity === id).name = name;
    saved = await other.call("yadash/edit/appliances/set", { area_id, items, appliance_revision });
    await panel.locator(".hd-foot .primary").click();
    await p.waitForFunction(() => !window.__yadashEditApi.state.dialog || window.__deep(".hd-error").some(e => e.textContent.includes("Could not save")));
    const after = await read();
    t.ok(after.items.find(x => x.entity === id).name === name && await panel.getByText(/Appliances changed/).count() === 1,
      "stale appliance Save keeps the other editor's rename and reports a conflict");
  } finally {
    try {
      if (saved) {
        // Even a regression that accepts the second save must leave the fixture intact.
        // Allow rollback only if this browser made every write since the simulated rename.
        const { _revision, ...options } = saved.undo;
        const { revision } = await other.call("yadash/edit/options/get");
        await p.evaluate(msg => document.querySelector("home-assistant").hass.callWS(msg),
          { type: "yadash/edit/restore", options, since_revision: _revision, base_revision: revision });
      }
    }
    finally { other.close(); }
  }
}

module.exports = { name: "editor-controls", viewports: ["desktop"], async run(t, browser, vp) {
  const s = await L.session(browser, vp), p = s.page;
  p.setDefaultTimeout(12000);
  try {
    const icons = await Promise.all(["Apple-TV", "Music", "Photos"].map(name => p.request.get(L.H + "/apple_tv_remote/stock/" + name + ".svg")));
    t.ok(icons.every(r => r.ok() && r.headers()["content-type"]?.includes("image/svg")), "demo serves all three stock Apple TV icons");
    await search(t, p);
    await L.openDash(s);
    await editor(t, p);
  } finally { await s.ctx.close(); }
} };
