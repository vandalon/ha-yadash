/* Offline browser fixture for the actual LG card. Run with NODE_PATH pointing to Playwright.
   Each argument is label=script. Use --repro for builds that still contain the reviewed bug. */
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");

const repro = process.argv.includes("--repro");
const touch = process.argv.includes("--touch");
const fixtures = process.argv.slice(2).filter(arg => !arg.startsWith("--")).map(arg => {
  const split = arg.indexOf("=");
  assert.ok(split > 0, "Pass each case as label=path/to/webos-touchpad.js");
  return [arg.slice(0, split), path.resolve(arg.slice(split + 1))];
});
if (!fixtures.length) fixtures.push(["bundled", path.resolve(__dirname,
  "../../custom_components/yadash/cards/webos_pointer/frontend/webos-touchpad.js")]);

const fixture = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{margin:0}webos-touchpad,yadash-webos-touchpad{display:block;width:360px;margin:12px auto}</style>`;
const origin = "http://lg-parity.test";
const expected = {
  defaults: ["netflix", "youtube", "prime video", "hulu"],
  strip: { hide: "prime video", from: "youtube", to: "netflix", hidden: ["netflix", "youtube", "hulu"],
    reordered: ["youtube", "netflix", "hulu"] },
  settings: { hide: "netflix", from: "hulu", to: "youtube", hidden: ["youtube", "prime video", "hulu"],
    reordered: ["hulu", "youtube", "prime video"] },
};

function mount(tag) {
  const entity = "media_player.fixture";
  const config = {
    type: "custom:" + tag, entity, sources: true, settings_button: true,
    source_rows: 1, source_order: ["Netflix", "YouTube", "Prime Video", "Hulu"],
    keep_screen_on: false, haptics: false, volume_repeat: false, yadash_remote_id: "lg-fixture",
  };
  window.serviceCalls = [];
  window.settingsCalls = [];
  window.notifications = [];
  document.addEventListener("hass-notification", event => notifications.push(event.detail.message));
  const saved = () => JSON.parse(localStorage.getItem("mock-managed-card")) || config;

  const el = document.createElement(tag);
  el.setConfig(saved());
  el.hass = {
    user: { id: "fixture-user", is_admin: true },
    states: { [entity]: { state: "on", attributes: {
      source: "Netflix", source_list: ["Netflix", "YouTube", "Prime Video", "Hulu"],
    } } },
    callService(...args) { serviceCalls.push(args); return Promise.resolve(); },
    connection: {
      sendMessage(msg) { serviceCalls.push(msg); },
      sendMessagePromise(msg) {
        if (msg.type.startsWith("lovelace/")) {
          settingsCalls.push(msg.type);
          return Promise.reject(Error("Quick settings must not write the whole dashboard"));
        }
        if (msg.type === "yadash/edit/remote/set") {
          settingsCalls.push(msg.type);
          if (msg.url_path !== "fixture" || msg.remote_id !== config.yadash_remote_id
              || JSON.stringify(msg.before) !== JSON.stringify(saved())) {
            return Promise.reject(Error("Incorrect owner or revision for managed settings"));
          }
          localStorage.setItem("mock-managed-card", JSON.stringify(msg.card));
          return Promise.resolve({ card: msg.card });
        }
        return Promise.resolve({});
      },
    },
  };
  document.body.append(el);
}

async function drag(page, from, to, settings) {
  const point = box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  const a = point(await from.boundingBox()), b = point(await to.boundingBox());
  if (settings) b.y -= 30; // Cross the row midpoint after the mouse's lift threshold.
  if (!touch) {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 8 });
    await page.mouse.up();
    return;
  }
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [a] });
    await page.waitForFunction(settingsList => {
      const root = document.querySelector("webos-touchpad, yadash-webos-touchpad").shadowRoot;
      return settingsList ? root.querySelector(".papp.lift") : root.querySelector("#src")?.style.overflowX === "hidden";
    }, settings);
    for (let step = 1; step <= 8; step++) {
      const next = { x: a.x + (b.x - a.x) * step / 8, y: a.y + (b.y - a.y) * step / 8 };
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [next] });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await session.detach();
  }
}

async function run(browser, label, script, mode) {
  const settings = mode === "settings";
  const scenario = expected[mode];
  const hostScript = path.join(path.dirname(script), "webos-touchpad-host.js");
  const managed = fs.existsSync(hostScript);
  const tag = managed ? "yadash-webos-touchpad" : "webos-touchpad";
  const page = await browser.newPage({ viewport: { width: touch ? 430 : 850, height: 900 }, hasTouch: touch });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  await page.route("**/*", route => route.request().isNavigationRequest() && route.request().url().startsWith(origin + "/")
    ? route.fulfill({ contentType: "text/html", body: fixture }) : route.abort());
  function loc(selector) { return page.locator(tag + " " + selector); }
  const keys = () => loc("#src button[data-k]").evaluateAll(tiles => tiles.map(tile => tile.dataset.k));
  const cog = loc("#cog"), done = loc(".pclose");
  const check = loc(`input[data-app="${scenario.hide}"]`);
  const picker = key => loc(`.papp:has(input[data-app="${key}"]) .pdrag`);
  const rowKeys = () => loc("#prefs input[data-app]").evaluateAll(rows => rows.map(row => row.dataset.app));
  async function load(reload = false) {
    if (reload) await page.reload(); else await page.goto(origin + "/fixture/lg");
    await page.addScriptTag({ path: script });
    if (managed) await page.addScriptTag({ path: hostScript });
    await page.waitForFunction(tag => customElements.get(tag), tag);
    await page.evaluate(mount, tag);
    await loc("#src button[data-k]").first().waitFor();
  }
  try {
    await load();
    assert.deepEqual(await keys(), expected.defaults, label + ": initial source order");
    await cog.click();
    await check.uncheck();
    assert.deepEqual(await keys(), scenario.hidden, label + ": hidden tile");
    if (settings) {
      // The settings list still has the original rows. Drag by what the user sees, while the list is still open.
      assert.deepEqual((await rowKeys()).slice(0, 4), expected.defaults, label + ": rendered settings order before drag");
      await picker(scenario.from).scrollIntoViewIfNeeded();
      await loc("#prefs").evaluate(panel => { panel.scrollTop = panel.scrollHeight; });
    } else {
      await done.click();
      await cog.click();
    }
    const before = await page.evaluate(() => settingsCalls.length);
    if (settings) {
      await drag(page, picker(scenario.from), picker(scenario.to), true);
      await page.waitForFunction(() => !document.querySelector("webos-touchpad, yadash-webos-touchpad").shadowRoot.querySelector(".papp.lift"));
    } else {
      const tile = key => loc(`#src button[data-k="${key}"]`);
      await drag(page, tile(scenario.from), tile(scenario.to), false);
    }
    const afterDrop = repro && settings ? scenario.hidden : scenario.reordered;
    assert.deepEqual(await keys(), afterDrop, label + ": visible order on drop");
    assert.equal(await check.isChecked(), false, label + ": hidden tile must stay hidden at drop");
    await done.click();
    assert.deepEqual(await page.evaluate(() => serviceCalls), [], label + ": edit gestures must not send TV commands");
    const writes = (await page.evaluate(() => settingsCalls)).slice(before);
    await load(true);
    assert.deepEqual(await keys(), repro ? scenario.hidden : scenario.reordered, label + ": order after real page reload");
    await cog.click();
    assert.equal(await check.isChecked(), false, label + ": hidden tile must stay hidden after reload");
    if (repro && !settings) {
      assert.equal(errors.length, 1, label + ": one error from the broken drop");
      assert.match(errors[0], /_appRows.*is not a function/);
      assert.deepEqual(writes, [], label + ": broken drop did not persist");
    } else {
      assert.deepEqual(errors, [], label + ": browser errors");
      assert.ok(writes.length < 2 && writes.every(type => type === "yadash/edit/remote/set"),
        label + ": quick settings may save only the managed card");
      if (!repro) {
        await check.check();
        await done.click();
        const restored = [...scenario.reordered, scenario.hide];
        assert.deepEqual(await keys(), restored, label + ": restoring the hidden tile");
        assert.ok((await page.evaluate(() => settingsCalls)).every(type => type === "yadash/edit/remote/set"),
          label + ": restoring an app must save only its own settings");
        await load(true);
        assert.deepEqual(await keys(), restored, label + ": restored tile persists");
      }
    }
    return { label, mode, input: touch ? "Chromium touch" : "Chromium mouse", reproduced: repro, afterReload: await keys(), errors };
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const [label, script] of fixtures) {
      for (const mode of ["strip", "settings"]) console.log(JSON.stringify(await run(browser, label, script, mode)));
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
