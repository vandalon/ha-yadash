// Standalone browser regression. Run with NODE_PATH pointing to Playwright.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, webkit, devices } = require("playwright");

const root = path.resolve(__dirname, "../../custom_components/yadash/cards");
const hint = ".hint";

async function check(browser, device, touch) {
  const page = await browser.newPage(device);
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.route("http://yadash.test/", route => route.fulfill({ contentType: "text/html", body: `
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>
        html { background: white; --popup-card-background: rgba(235,235,235,.85) }
        #dashboard, .player-stack { position: relative }
        #dashboard { margin-top: 250px; width: min(500px, 100%) }
        .chip { position: absolute; z-index: 3; right: 12px; top: 8px }
        .controls { height: 141px; display: grid; place-items: center }
        .spacer { height: 140vh }
      </style>
      <main id="dashboard"></main><div class="spacer"></div>` }));
    async function boot() {
      await page.goto("http://yadash.test/");
      await page.addScriptTag({ path: path.join(root, "popup_card/frontend/popup-card.js") });
      await page.addScriptTag({ path: path.join(root, "sonos_cards/frontend/advanced-media-card.js") });
      await page.evaluate(setup);
    }
    async function setup() {
      window.calls = [];
      function player(parent, id, state) {
        const stack = document.createElement("div");
        stack.className = "player-stack";
        const chip = document.createElement("button");
        chip.className = "chip";
        chip.textContent = "Volume";
        const card = document.createElement("advanced-media-card");
        card.id = id;
        const entity = "media_player." + id;
        card.setConfig({ entity, tap_action: { action: "navigate", navigation_path: "#remote" } });
        stack.append(card, chip);
        parent.append(stack);
        card.hass = {
          states: { [entity]: { state, attributes: { media_title: id, friendly_name: id, supported_features: 1 } } },
          callService: async (domain, service, data) => { calls.push([domain, service, data.entity_id]); },
          callWS: async () => ({})
        };
        return card;
      }
      function popup(hash) {
        const pop = document.createElement("popup-card");
        pop.setConfig({ hash, cards: [], height: "full", top_gap: 80, width: 580 });
        document.body.append(pop);
        return pop;
      }
      window.room = popup("#room");
      window.remote = popup("#remote");
      room.shadowRoot.append(document.querySelector("style").cloneNode(true));
      await room._build();
      player(room._grid, "apple-tv", "playing");
      room._grid.insertAdjacentHTML("beforeend", '<div class="controls"><button id="lights">Lights</button></div><div class="spacer"></div>');
      document.querySelector("#dashboard").style.display = "none";
      player(document.querySelector("#dashboard"), "fireplace", "playing");
      player(document.querySelector("#dashboard"), "music", "playing").parentElement.hidden = true;
      window.lightTaps = 0;
      room._grid.querySelector("#lights").onclick = () => lightTaps++;
    }

    const fireplace = page.locator("#fireplace");
    const appleTV = page.locator("#apple-tv");
    const press = locator => touch ? locator.tap() : locator.click();
    const shows = locator => locator.locator(hint).waitFor({ state: "visible" });
    const hides = locator => locator.locator(hint).waitFor({ state: "hidden" });
    async function checkAnchor(card) {
      const bounds = await card.evaluate(el => {
        const { x, y, width, height } = el.shadowRoot.querySelector(".c").getBoundingClientRect();
        const box = el.shadowRoot.querySelector(".hint").getBoundingClientRect();
        return [box.x - x, box.y - y, box.width - width, box.height - height];
      });
      assert.ok(bounds.every(delta => Math.abs(delta) < 1), "hint follows its own player");
    }

    const revealDashboard = () => page.evaluate(() => { document.querySelector("#dashboard").style.display = ""; });
    await boot();
    await revealDashboard();
    await shows(fireplace);
    await page.evaluate(() => { document.querySelector("#music").parentElement.hidden = false; });
    await page.waitForFunction(() => document.querySelector("#music")._vis === true);
    await checkAnchor(fireplace);
    assert.equal(await page.locator(hint).count(), 1, "one hint across playing cards");
    const chipCovered = await fireplace.evaluate(el => {
      const { x, y, width, height } = el.parentElement.querySelector(".chip").getBoundingClientRect();
      return document.elementFromPoint(x + width / 2, y + height / 2) === el;
    });
    assert.equal(chipCovered, true, "the hint covers the player's own volume chip");

    await page.evaluate(() => room.open());
    await hides(fireplace);
    assert.equal(await fireplace.evaluate(el => el.parentElement.getAttribute("style")), null, "hint leaves the stack's inline styles alone");
    assert.equal(await page.evaluate(() => localStorage.getItem("yadash_player_hint")), null);
    await press(page.locator("#lights"));
    assert.equal(await page.evaluate(() => lightTaps), 1, "room controls receive the tap");
    await page.evaluate(() => room.close());
    await shows(fireplace);
    await press(fireplace.locator(".hint .ok"));
    assert.equal(await page.evaluate(() => localStorage.getItem("yadash_player_hint")), "1");
    assert.equal(await page.evaluate(() => location.hash), "", "OK does not open the remote");
    await press(fireplace.locator('[data-a="pp"]'));
    assert.deepEqual(await page.evaluate(() => calls), [["media_player", "media_play_pause", "media_player.fireplace"]]);
    await press(fireplace.locator(".t"));
    await page.waitForFunction(() => remote._open);
    await boot();
    await revealDashboard();
    await page.waitForFunction(() => document.querySelector("#fireplace")._vis === true);
    assert.equal(await page.evaluate(() => localStorage.getItem("yadash_player_hint")), "1");
    assert.equal(await page.locator(hint).count(), 0, "OK persists across page loads");

    await page.evaluate(() => localStorage.removeItem("yadash_player_hint"));
    await boot();
    await page.evaluate(async () => {
      room.warm(true);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      room.open();
      document.querySelector("#dashboard").style.display = "";
    });
    await shows(appleTV);
    await hides(fireplace);
    await checkAnchor(appleTV);
    await page.waitForFunction(() => {
      room._body.scrollTop = room._body.scrollHeight;
      return room._body.scrollTop > 141;
    });
    await hides(appleTV);
    await page.evaluate(() => { room._body.scrollTop = 0; });
    await shows(appleTV);
    await checkAnchor(appleTV);
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: viewport.height, height: viewport.width });
    await shows(appleTV);
    await checkAnchor(appleTV);
    await page.evaluate(() => remote.open());
    await hides(appleTV);
    await page.evaluate(() => remote.close());
    await shows(appleTV);
    await press(appleTV.locator(".hint .ok"));
    await press(appleTV.locator('[data-a="pp"]'));
    assert.deepEqual(await page.evaluate(() => calls), [["media_player", "media_play_pause", "media_player.apple-tv"]]);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

(async () => {
  for (const [engine, device, touch] of [
    [chromium, { viewport: { width: 1100, height: 850 } }, false],
    [webkit, devices["iPhone 15"], true]
  ]) {
    const browser = await engine.launch();
    try { await check(browser, device, touch); console.log(`PASS ${engine.name()} ${touch ? "iPhone touch" : "desktop mouse"}`); }
    catch (error) { console.error(`FAIL ${engine.name()}`, error); process.exitCode = 1; }
    finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
