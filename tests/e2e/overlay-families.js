// Standalone. Run with NODE_PATH pointing to Playwright.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, webkit, devices } = require("playwright");

const repo = path.resolve(__dirname, "../..");
const root = path.join(repo, "custom_components/yadash");
const eventTypes = ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup", "click"];
const speaker = "media_player.test";
const add = (page, file) => page.addScriptTag({ path: path.join(root, file) });
const card = (page, dir, file) => add(page, `cards/${dir}/frontend/${file}.js`);
const withAccess = (page, file, expose) => page.addScriptTag({
  content: fs.readFileSync(path.join(root, file), "utf8") + "\n" + expose
});
const dispatch = (page, detail) => page.evaluate(detail => {
  window.dispatchEvent(new CustomEvent("ll-custom", { detail }));
}, detail);

function generatedPopups() {
  return JSON.parse(execFileSync(process.env.PYTHON || "python3", ["-B", "-c", `
import json
import sys
sys.path.insert(0, "tests")
from test_yadash import gen, _walk

def popup(name, cards):
    return {"type": "custom:popup-card", "hash": "#" + name, "height": "full", "top_gap": 80, "cards": cards}

def own_card(id):
    return {"type": "custom:overlay-fixture-card", "id": id}

child = popup("user-child", [own_card("child")])
child["view_layout"] = {"yadash_id": "id-from-user-editor"}
hidden = {"type": "conditional", "conditions": [{"condition": "state", "entity": "binary_sensor.fixture", "state": "on"}],
          "card": popup("user-hidden", [own_card("shown-on-condition")])}
parent = popup("user-popup", [own_card("parent"), child, hidden])
dashboard = gen({"home": {"extra_cards": [parent]}})
result = [c for c in dashboard["config"]["views"][0]["sections"][0]["cards"]
          if c.get("card", c).get("hash", "").startswith("#user-")]
assert len(result) == 3
assert any(c.get("yadash_popup_ref") == "#user-child" for c in _walk(result[0]))
print(json.dumps(result))
`], { cwd: repo, encoding: "utf8" }));
}

async function setup(page) {
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://yadash.test") return route.abort();
    if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: `
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>#background{position:fixed;z-index:1;left:8px;top:8px;width:94px;height:40px} ha-card{display:block}</style>
      <button id="background">Background</button>` });
    const file = path.join(root, url.pathname);
    if (file.startsWith(root + path.sep) && file.endsWith(".js") && fs.existsSync(file)) {
      return route.fulfill({ path: file, contentType: "text/javascript" });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto("http://yadash.test/");
  await page.evaluate(({ eventTypes, speaker }) => {
    document.documentElement.classList.add("yadash-lite");
    window.logs = {};
    window.watch = (name, node) => {
      logs[name] = [];
      for (const type of eventTypes) node.addEventListener(type, () => logs[name].push(type), true);
    };
    watch("background", document.querySelector("#background"));
    window.hassFixture = {
      states: {
        [speaker]: { entity_id: speaker, state: "playing", attributes: { group_members: [speaker], volume_level: 0.3 } },
        "media_player.peer": { state: "idle", attributes: { group_members: ["media_player.peer"], volume_level: 0.3 } },
        "light.one": { state: "on", attributes: {} }, "light.two": { state: "on", attributes: {} },
        "vacuum.test": { state: "docked", attributes: {} },
        "select.mode": { entity_id: "select.mode", state: "vacuum", attributes: { options: ["vacuum", "mop"] } }
      },
      user: { id: "fixture" }, themes: {}, locale: {},
      callService: async (...args) => { (window.calls ||= []).push(args); },
      callWS: async message => message.type === "chat_assistant/config" ? { replace_assist: true } : {},
      connection: Object.assign(new EventTarget(), { sendMessagePromise: async () => ({ content: [] }) })
    };
  }, { eventTypes, speaker });
}

async function playerMenus(page) {
  await page.evaluate(async () => {
    const handlers = await import("/frontend/yadash-b-player-menus.js");
    handlers.start({ hass: () => hassFixture });
  });
}

function assertQuiet(page, name = "background") {
  return page.evaluate(name => logs[name], name).then(log => assert.deepEqual(log, [], name + " saw the dismissal"));
}

function assertClick(page, name = "background") {
  return page.evaluate(name => logs[name], name).then(log => assert.ok(log.includes("click"), name + " missed the next click: " + log));
}

const families = {
  async group(page, tap) {
    await playerMenus(page);
    await dispatch(page, { sonos_group: speaker });
    await page.getByRole("dialog", { name: /Group/ }).waitFor();
    await tap();
    await assertQuiet(page);
    assert.equal(await page.getByRole("dialog", { name: /Group/ }).count(), 0);
    await tap();
    await assertClick(page);
  },
  async volume(page, tap) {
    await playerMenus(page);
    await dispatch(page, { vol_slider: speaker });
    await page.getByRole("slider").waitFor();
    await tap();
    await assertQuiet(page);
    assert.equal(await page.locator("[popover]:has(#b)").evaluate(node => node.style.opacity), "0");
    await tap();
    await assertClick(page);
  },
  async "advanced-media-confirmation"(page, tap) {
    await withAccess(page, "cards/sonos_cards/frontend/advanced-media-card.js", "window.askFixture = askMove;");
    await page.evaluate(() => askFixture({ title: "Move?", text: "Playback", yes: "Move", no: "Cancel" }));
    await page.locator("#amc-ask").waitFor();
    await tap();
    await assertQuiet(page);
    assert.equal(await page.locator("#amc-ask").count(), 0);
    await tap();
    await assertClick(page);
  },
  async "advanced-media-queue"(page, tap) {
    await withAccess(page, "cards/sonos_cards/frontend/advanced-media-card.js", "window.queueFixture = openQueue;");
    await page.evaluate(() => queueFixture(hassFixture, "fixture"));
    await page.locator("#sp-queue").waitFor();
    await tap();
    await assertQuiet(page);
    assert.equal(await page.locator("#sp-queue").count(), 0);
    await tap();
    await assertClick(page);
  },
  async "advanced-media-opening-gesture"(page, tap) {
    await card(page, "sonos_cards", "advanced-media-card");
    await page.evaluate(() => {
      const el = document.createElement("advanced-media-card");
      const target = document.querySelector("#background");
      el._eatClick();
      target.click();   // the opening press's compatibility click
      el._eatClick();   // another opener whose click is cancelled by the browser
    });
    await assertQuiet(page);
    await tap();
    await assertClick(page);
  },
  async "confirmation-over-group"(page, tap, press) {
    await playerMenus(page);
    await dispatch(page, { sonos_group: speaker });
    await withAccess(page, "cards/sonos_cards/frontend/advanced-media-card.js", "window.askFixture = askMove;");
    await page.evaluate(() => askFixture({ title: "Move?", text: "Playback", yes: "Move", no: "Cancel" }));
    await page.locator("#amc-ask").waitFor();
    await tap();
    await assertQuiet(page);
    assert.equal(await page.locator("#amc-ask").count(), 0);
    assert.equal(await page.getByRole("dialog", { name: /Group/ }).count(), 1);
    assert.equal(await page.evaluate(() => (window.calls || []).length), 0);
    await press(page.locator("[data-ent='media_player.peer']"));
    assert.deepEqual(await page.evaluate(() => window.calls?.map(call => call[1])), ["join"]);
    await tap();
    assert.equal(await page.getByRole("dialog", { name: /Group/ }).count(), 0);
    await assertQuiet(page);
    await tap();
    await assertClick(page);
  },
  async "vacuum-mode"(page, tap, press) {
    await add(page, "frontend/yadash-vacuum-feature.js");
    await page.evaluate(() => {
      const el = document.createElement("yadash-vacuum-feature");
      el.setConfig({ mode_entity: "select.mode" });
      el.hass = hassFixture;
      el.context = { entity_id: "vacuum.test" };
      el.style.cssText = "position:fixed;right:10px;top:90px";
      document.body.append(el);
    });
    await page.addStyleTag({ content: "yadash-vacuum-feature { width: 140px; min-height: 36px }" });
    await page.locator("yadash-vacuum-feature .mbtn").evaluate(node => { node.style.cssText = "display:block;width:40px;height:36px"; });
    await press(page.locator("yadash-vacuum-feature .mbtn"));
    await page.getByText("Mop only", { exact: true }).waitFor();
    await tap();
    await assertQuiet(page);
    assert.equal(await page.getByText("Mop only", { exact: true }).count(), 0);
    await tap();
    await assertClick(page);
  },
  async "master-entity-list"(page, tap) {
    await add(page, "frontend/yadash-master.js");
    await page.evaluate(() => {
      const el = document.createElement("yadash-master-card");
      el.setConfig({ name: "Fixture devices", entities: ["light.one", "light.two"] });
      el.hass = hassFixture;
      document.body.append(el);
      el._info();
    });
    await page.getByRole("dialog", { name: "Fixture devices" }).waitFor();
    await tap();
    await assertQuiet(page);
    assert.equal(await page.getByRole("dialog", { name: "Fixture devices" }).count(), 0);
    await tap();
    await assertClick(page);
  },
  async "editor-dialog"(page, tap, press) {
    const file = fs.readFileSync(path.join(root, "frontend/yadash-edit.js"), "utf8");
    const marker = "window.__yadashEditApi =";
    assert.ok(file.includes(marker));
    await page.addScriptTag({ content: file.replace(marker, "window.editFixture = (...args) => { ensureUi(); return modal(...args); }; " + marker) });
    await page.evaluate(() => {
      const ha = document.createElement("home-assistant");
      ha.attachShadow({ mode: "open" });
      ha.hass = hassFixture;
      document.body.append(ha);
      editFixture("Fixture edit", null, document.createTextNode("Edit contents"), []);
    });
    await page.locator(".hd-modal").waitFor();
    await tap();
    await assertQuiet(page);
    assert.equal(await page.locator(".hd-modal").count(), 1);
    await page.evaluate(() => {
      const state = window.__yadashEditApi.state;
      const parent = state.dialog;
      editFixture("Child editor", null, document.createTextNode("Child contents"), []);
      state.dialog.roomDialog = parent;
    });
    await tap();
    assert.equal(await page.locator(".hd-modal h2").textContent(), "Child editor");
    await assertQuiet(page);
    await press(page.locator(".hd-modal .hd-x"));
    assert.equal(await page.locator(".hd-modal h2").textContent(), "Fixture edit");
    await press(page.locator(".hd-modal .hd-x"));
    await page.locator(".hd-modal").waitFor({ state: "detached" });
    await tap();
    await assertClick(page);
  },
  async "user-generated-popup"(page, tap, press) {
    await card(page, "popup_card", "popup-card");
    await page.evaluate(configs => {
      customElements.define("overlay-fixture-card", class extends HTMLElement {
        setConfig(c) {
          const button = document.createElement("button");
          button.id = c.id; button.textContent = c.id;
          this.replaceChildren(button);
          watch(c.id, button);
        }
      });
      window.loadCardHelpers = async () => ({ createCardElement(config) {
        const node = document.createElement(config.type.replace(/^custom:/, ""));
        node.setConfig(config);
        return node;
      } });
      window.userPopups = {};
      window.mountUserPopup = config => {
        const el = document.createElement("popup-card");
        el.setConfig(config);
        userPopups[config.hash] = el;
        document.body.append(el);
        return el;
      };
      for (const config of configs) {
        if (config.type === "conditional") window.userConditional = config;
        else mountUserPopup(config);
      }
      window.setFixtureCondition = enabled => {
        const { conditions: [cond], card } = userConditional;
        hassFixture.states[cond.entity] = { state: enabled ? "on" : "off" };
        if (hassFixture.states[cond.entity].state === cond.state) mountUserPopup(card);
        else userPopups[card.hash]?.remove();
      };
      userPopups["#user-popup"].open();
    }, generatedPopups());
    await press(page.locator("#parent"));
    await assertClick(page, "parent");
    await tap();
    await assertQuiet(page);
    await page.waitForFunction(() => !userPopups["#user-popup"]._open);
    await tap();
    await assertClick(page);
    await page.evaluate(() => {
      const button = document.querySelector("#background");
      button.addEventListener("pointerup", () => userPopups["#user-popup"].open(), { once: true });
    });
    await tap();
    assert.equal(await page.evaluate(() => userPopups["#user-popup"]._open), true);
    await page.evaluate(() => { logs.background = []; });
    await tap();
    await page.waitForFunction(() => !userPopups["#user-popup"]._open);
    await assertQuiet(page);
    await page.evaluate(() => {
      logs.background = [];
      userPopups["#user-popup"].open();
    });
    await page.locator("#parent").evaluate(node => {
      logs.parent = [];
      node.onclick = () => userPopups["#user-popup"]._kids.find(k => k._c?.yadash_popup_ref).open();
    });
    await press(page.locator("#parent"));
    await page.locator("#child").waitFor();
    await press(page.locator("#child"));
    await assertClick(page, "child");
    await page.evaluate(() => { logs.parent = []; });
    await tap();
    await assertQuiet(page);
    await assertQuiet(page, "parent");
    await page.waitForFunction(() => userPopups["#user-popup"]._open && !userPopups["#user-child"]._open);
    await tap();
    await page.waitForFunction(() => !userPopups["#user-popup"]._open);
    await page.evaluate(() => {
      setFixtureCondition(false);
      history.replaceState(null, "", "#user-hidden");
      window.dispatchEvent(new CustomEvent("location-changed"));
    });
    await tap();
    await assertClick(page);
    await page.evaluate(() => {
      logs.background = [];
      setFixtureCondition(true);
    });
    await press(page.locator("#shown-on-condition"));
    await assertClick(page, "shown-on-condition");
    await tap();
    await page.waitForFunction(() => !userPopups["#user-hidden"]._open);
    await assertQuiet(page);
  },
  async "ha-dropdown-guard"(page, tap) {
    await page.addScriptTag({ url: "http://yadash.test/frontend/yadash-behaviour.js", type: "module" });
    await page.evaluate(async () => {
      const { start } = await import("/frontend/yadash-b-dropdown-guard.js");
      start({
        listen: window.__yadash.behaviour.listen, hass: () => hassFixture,
        stopAll: e => { e.stopImmediatePropagation(); e.__ydStop = true; }
      });
      window.openDropdown = () => {
        const el = document.createElement("ha-dropdown");
        el.open = true;
        document.body.append(el);
        el.dispatchEvent(new CustomEvent("wa-show", { bubbles: true, composed: true }));
        return el;
      };
      window.dropdown = openDropdown();
    });
    await tap();
    await assertQuiet(page);
    assert.equal(await page.evaluate(() => dropdown.open), false);
    await tap();
    await assertClick(page);
    await page.evaluate(() => {
      dropdown = openDropdown();
      logs.background = [];
      const target = document.querySelector("#background");
      for (const type of ["pointerdown", "pointercancel"]) {
        target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, isPrimary: true }));
      }
    });
    await tap();
    await assertClick(page);
  },
  async "chat-assistant"(page, tap, press) {
    await page.evaluate(() => {
      const ha = document.createElement("home-assistant");
      ha.hass = hassFixture;
      document.body.append(ha);
    });
    await card(page, "chat_assistant", "chat-assistant");
    await page.evaluate(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
      window.dispatchEvent(new CustomEvent("show-dialog", { detail: { dialogTag: "ha-voice-command-dialog" } }));
    });
    const chat = page.locator("chat-assistant");
    await chat.waitFor();
    if (page.viewportSize().width > 600) {
      await tap();
      await assertQuiet(page);
      assert.equal(await chat.count(), 0);
    } else {
      await tap();   // the portrait chat panel itself fills the screen
      await assertQuiet(page);
      assert.equal(await chat.count(), 1);
      await press(chat.locator(".xclose"));
    }
    await tap();
    await assertClick(page);
  },
  async "chat-confirmation"(page, tap, press) {
    await card(page, "chat_assistant", "chat-assistant");
    await page.evaluate(() => {
      const chat = document.createElement("chat-assistant");
      chat.style.cssText = "position:fixed;inset:0;z-index:5";
      chat.setConfig({ height: "100%", autofocus: false });
      chat.hass = hassFixture;
      document.body.append(chat);
      watch("history", chat._q(".hist"));
      chat._ask(true);
    });
    await tap();
    await assertQuiet(page);
    await assertQuiet(page, "history");
    assert.equal(await page.locator("chat-assistant .ask").isVisible(), false);
    await press(page.locator("chat-assistant .hist"));
    assert.equal(await page.locator("chat-assistant .dr").isVisible(), true);
    await tap();
    await assertQuiet(page);
    assert.equal(await page.locator("chat-assistant .dr").isVisible(), true);
    await press(page.locator("chat-assistant .dclose"));
    assert.equal(await page.locator("chat-assistant .dr").isVisible(), false);
  },
  async "startup-cover"(page, tap, press) {
    const file = fs.readFileSync(path.join(root, "frontend/yadash-switch.js"), "utf8");
    const end = file.lastIndexOf("})();");
    assert.ok(end > 0);
    await page.addScriptTag({ content: file.slice(0, end) + "\nshow(false);\n" + file.slice(end) });
    const cover = page.locator("#yadash-switch-cover");
    await cover.waitFor();
    await tap();
    await assertQuiet(page);
    assert.equal(await cover.count(), 1);
    await press(cover.getByRole("button", { name: "Close" }));
    await tap();
    await assertClick(page);
  },
  async "resume-cover"(page, tap) {
    await page.evaluate(async () => {
      const ha = document.createElement("home-assistant");
      ha.hass = hassFixture;
      document.body.append(ha);
      const { start } = await import("/frontend/yadash-b-resume-blur.js");
      start();
    });
    const cover = page.locator('div[style*="2147483000"]:has(> style)');
    await cover.waitFor();
    await tap();
    await assertQuiet(page);
    assert.equal(await cover.count(), 1);
    await page.evaluate(() => hassFixture.connection.dispatchEvent(new Event("ready")));
    await cover.waitFor({ state: "detached" });
    await tap();
    await assertClick(page);
  },
  async "gesture-hud"(page, tap) {
    await page.addScriptTag({ url: "http://yadash.test/frontend/yadash-behaviour.js", type: "module" });
    await page.evaluate(async speaker => {
      hassFixture.states[speaker].attributes.supported_features = 4;
      const { start } = await import("/frontend/yadash-b-two-finger.js");
      start({
        listen: window.__yadash.behaviour.listen, hass: () => hassFixture,
        flags: () => ({ dial: { home: speaker } }),
        stopAll: e => { e.stopImmediatePropagation(); e.__ydStop = true; }
      });
      window.hudTouch = (type, touches) => {
        const event = new Event(type, { bubbles: true, cancelable: true, composed: true });
        Object.defineProperty(event, "touches", { value: touches });
        document.querySelector("#background").dispatchEvent(event);
      };
      const light = document.createElement("mushroom-light-card");
      light._config = { entity: "light.one" };
      light.style.cssText = "display:block;width:60px;height:60px";
      document.body.append(light);
    }, speaker);
    for (const [endX, value] of [[300, "30%"], [150, "100%"]]) {
      await page.evaluate(endX => {
        logs.background = [];
        hudTouch("touchstart", [{ clientX: 100, clientY: 200 }, { clientX: endX, clientY: 200 }]);
      }, endX);
      const hud = page.locator(`[popover]:has(#v:text('${value}'))`);
      await hud.waitFor();
      await tap();
      await assertQuiet(page);
      await page.evaluate(() => hudTouch("touchend", []));
      await tap();
      await assertClick(page);
      await hud.waitFor({ state: "hidden" });
    }
  }
};

for (const [tag, dir] of [["atv-touchpad", "apple_tv_remote"], ["webos-touchpad", "webos_pointer"]]) {
  families[tag + "-volume"] = async (page, tap) => {
    await card(page, dir, tag);
    if (dir === "webos_pointer") await card(page, dir, "webos-touchpad-host");
    await page.evaluate(tag => {
      const el = document.createElement(tag);
      el.setConfig({ entity: "media_player.test", volume_entity: "media_player.test", volume_slider: true });
      el.hass = hassFixture;
      document.body.append(el);
    }, dir === "webos_pointer" ? "yadash-webos-touchpad" : tag);
    const element = dir === "webos_pointer" ? "yadash-webos-touchpad" : tag;
    await page.locator(`${element} #vol`).evaluate(button => button.click());
    const pop = page.locator(`${element} #vpop`);
    await pop.waitFor();
    await tap();
    await assertQuiet(page);
    assert.equal(await pop.evaluate(node => node.style.opacity), "0");
    await tap();
    await assertClick(page);
  };
}

(async () => {
  const selected = process.argv.slice(2);
  for (const name of selected) assert.ok(families[name], "Unknown family: " + name);
  for (const [name, engine, device, touch, only] of [
    ["iPhone WebKit", webkit, devices["iPhone 13"], true],
    ["desktop Chromium", chromium, { viewport: { width: 1200, height: 900 } }, false],
    ["iPhone landscape WebKit", webkit, devices["iPhone 13 landscape"], true, "chat-assistant"]
  ]) {
    const browser = await engine.launch();
    try {
      for (const [family, check] of Object.entries(families)) {
        if ((only && family !== only) || (selected.length && !selected.includes(family))) continue;
        const page = await browser.newPage(device);
        page.setDefaultTimeout(4000);
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        try {
          await setup(page);
          await check(page, () => touch ? page.touchscreen.tap(25, 23) : page.mouse.click(25, 23),
            locator => touch ? locator.tap() : locator.click());
          assert.deepEqual(errors.filter(error => !/^ResizeObserver loop/.test(error)), []);
          console.log(`PASS ${name} / ${family}`);
        } catch (error) {
          console.error(`FAIL ${name} / ${family}: ${error.stack}`, errors);
          process.exitCode = 1;
        } finally {
          await page.close();
        }
      }
    } finally {
      await browser.close();
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
