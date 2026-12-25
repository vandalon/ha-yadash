// Standalone browser regression. Run with NODE_PATH pointing to Playwright.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, webkit, devices } = require("playwright");

const root = path.resolve(__dirname, "../../custom_components/yadash");
const events = ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup", "click"];

async function check(browser, device, touch) {
  const page = await browser.newPage(device);
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.route("http://yadash.test/", route => route.fulfill({ contentType: "text/html", body: `
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>
        html { background: white }
        ha-card { display: block }
        .yadash-lite { --yadash-lite-blur: none }
        #background { position: fixed; top: 10px; left: 10px }
      </style>
      <button id="background">Background</button>` }));
    await page.goto("http://yadash.test/");
    if (!touch) {
      await page.addScriptTag({ type: "module", path: path.join(root, "frontend/yadash-behaviour.js") });
      await page.waitForFunction(() => window.__yadash?.behaviour);
    }
    await page.addScriptTag({ path: path.join(root, "cards/popup_card/frontend/popup-card.js") });
    await page.addScriptTag({ path: path.join(root, "cards/sonos_cards/frontend/sonos-favorites.js") });
    await page.evaluate(async types => {
      document.documentElement.classList.add("yadash-lite");
      window.observed = {};
      window.watch = (name, node) => {
        observed[name] = [];
        for (const type of types) node.addEventListener(type, () => observed[name].push(type), true);
      };
      watch("background", document.querySelector("#background"));
      window.makePopup = (hash, closeOnBackdrop) => {
        const popup = document.createElement("popup-card");
        popup.setConfig({ hash, cards: [], close_on_backdrop: closeOnBackdrop, height: "full", top_gap: 80 });
        document.body.append(popup);
        return popup;
      };
      window.room = makePopup("#room", true);
      room.open();
      await room._builtP;
      const player = document.createElement("button");
      player.id = "player";
      player.textContent = "Play / pause";
      room._grid.append(player);
      watch("player", player);
      observed.behaviour = [];
      for (const type of types) window.__yadash?.behaviour.listen(type, event => {
        if (event.composedPath().includes(player)) observed.behaviour.push(type);
      });
      watch("backdrop", room._bd);
      window.favorites = document.createElement("sonos-favorites");
      Object.assign(favorites, {
        _root: favorites.attachShadow({ mode: "open" }),
        _c: { entity: "media_player.fixture" }, _me: () => "media_player.fixture",
        _restored: true, _source: { cache: {} }, _pd: [], _f: "all", _items: [], _nav: [], _q: "Fixture"
      });
      room._grid.append(favorites);
      favorites._render();
    }, events);
    const press = async locator => touch ? locator.tap() : locator.click();
    const at = async (x, y) => touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
    const log = name => page.evaluate(name => observed[name], name);
    const search = page.locator("sonos-favorites .q");
    const openSearch = () => press(page.locator("sonos-favorites [data-search]"));
    await openSearch();
    await search.waitFor();
    await press(page.locator("#player"));
    assert.deepEqual(await log("player"), [], "dismissal gesture must never reach the player");
    assert.deepEqual(await log("behaviour"), [], "dismissal gesture must never reach player behaviours");
    assert.equal(await search.count(), 0, "outside tap closes search");
    assert.equal(await page.evaluate(() => room._open), true, "outside tap keeps room open");
    await press(page.locator("#player"));
    assert.ok((await log("player")).includes("click"), "next real tap reaches the player");

    await openSearch();
    await at(25, 20);
    assert.deepEqual(await log("backdrop"), [], "search dismissal must never reach the room backdrop");
    assert.deepEqual(await log("background"), [], "search dismissal must never reach the dashboard");
    assert.equal(await search.count(), 0);
    assert.equal(await page.evaluate(() => room._open), true);

    await openSearch();
    await press(page.locator("sonos-favorites [data-k=album]"));
    assert.equal(await page.locator("sonos-favorites [data-k=album]").evaluate(chip => chip.classList.contains("on")), true);
    await search.waitFor();
    const playMenu = () => page.evaluate(() => favorites._pmenu({ title: "Test song" }));
    await playMenu();
    await page.evaluate(() => { observed.player = []; });
    await press(page.locator("#player"));
    assert.deepEqual(await log("player"), [], "a tap outside the nested play menu cannot reach the player");
    assert.equal(await page.locator("sonos-favorites .vs2").count(), 0);
    assert.equal(await search.count(), 1, "dismissing the play menu keeps search open");
    await page.evaluate(() => {
      favorites._play = item => { window.played = item.title; };
      favorites._vsheet({ title: "Versions", kind: "track", vers: [
        { title: "First version", kind: "track" }, { title: "Second version", kind: "track" }
      ] });
    });
    await press(page.locator("sonos-favorites [data-n='1']"));
    assert.equal(await page.evaluate(() => window.played), "Second version");
    assert.equal(await search.count(), 1);

    await page.evaluate(() => {
      const dialog = document.createElement("dialog");
      const done = document.createElement("button");
      done.id = "native-done";
      done.textContent = "Done";
      done.onclick = () => dialog.remove();
      dialog.append(done);
      document.body.append(dialog);
      dialog.showModal();
    });
    await press(page.locator("#native-done"));
    assert.equal(await page.locator("dialog").count(), 0, "a native modal above search receives its own tap");
    assert.equal(await search.count(), 1);

    await page.locator("#player").evaluate(node => {
      observed.player = [];
      for (const type of ["pointerdown", "pointercancel"]) {
        node.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, isPrimary: true }));
      }
      favorites.style.visibility = "hidden";
    });
    await press(page.locator("#player"));
    assert.ok((await log("player")).includes("click"), "a hidden layer and its cancelled gesture release the next press");
    await page.evaluate(() => { favorites.style.visibility = ""; });
    await search.waitFor();

    const results = page.locator("sonos-favorites #res");
    await results.evaluate(node => {
      node.style.maxHeight = "100px";
      node.innerHTML = '<div style="height:600px"></div>';
    });
    if (touch) {
      // Playwright's touchscreen sends real taps. Drive the existing swipe handlers with a touch sequence.
      await results.evaluate(node => {
        node.scrollTop = 0;
        const send = (type, x) => {
          const event = new Event(type, { bubbles: true, composed: true });
          const point = { clientX: x, clientY: 400 };
          Object.defineProperties(event, {
            touches: { value: type === "touchend" ? [] : [point] },
            changedTouches: { value: [point] }
          });
          node.dispatchEvent(event);
        };
        send("touchstart", 100);
        send("touchmove", 180);
        send("touchend", 200);
      });
      await search.waitFor({ state: "detached" });
    } else {
      await results.hover();
      await page.mouse.wheel(0, 100);
      await page.waitForFunction(() => favorites._root.querySelector("#res").scrollTop > 0);
      await press(page.locator("sonos-favorites [data-back]"));
    }

    await page.locator("#player").evaluate(node => {
      node.addEventListener("pointerup", () => favorites._root.querySelector("[data-search]").click(), { once: true });
    });
    await press(page.locator("#player"));
    await search.waitFor();
    await at(25, 20);
    assert.equal(await search.count(), 0, "the first real outside tap after opening on pointerup dismisses search");
    assert.equal(await page.evaluate(() => room._open), true);
    await at(25, 20);
    await page.waitForFunction(() => !room._open);
    assert.deepEqual(await log("background"), [], "the room backdrop also protects the dashboard");

    await page.evaluate(async () => {
      window.edit = makePopup("#edit", false);
      edit.open();
      await edit._builtP;
      const save = document.createElement("button");
      save.id = "save";
      save.textContent = "Save";
      edit._grid.append(save);
      watch("save", save);
      watch("editBackdrop", edit._bd);
    });
    await at(25, 20);
    assert.equal(await page.evaluate(() => edit._open), true, "close_on_backdrop=false keeps the edit dialog open");
    assert.ok((await log("editBackdrop")).includes("click"));
    assert.deepEqual(await log("background"), [], "the edit dialog shields the background");
    await press(page.locator("#save"));
    assert.ok((await log("save")).includes("click"));
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

(async () => {
  const profiles = [
    ["iPhone WebKit", webkit, devices["iPhone 13"], true],
    ["desktop Chromium", chromium, { viewport: { width: 1200, height: 900 } }, false]
  ];
  for (const [name, engine, device, touch] of profiles) {
    const browser = await engine.launch();
    try {
      await check(browser, device, touch);
      console.log(`PASS ${name}`);
    } catch (error) {
      console.error(`FAIL ${name}`, error);
      process.exitCode = 1;
    } finally {
      await browser.close();
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
