// Browser regressions for device controls. The page uses fake Home Assistant services and hardware.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../../../custom_components/yadash");
const card = (folder, file) => "cards/" + folder + "/frontend/" + file + ".js";

async function fixture(browser, scripts, run) {
  const page = await browser.newPage();
  try {
    await page.clock.install();
    for (const script of scripts) await page.addScriptTag({ path: path.join(root, script) });
    return await run(page);
  } finally { await page.close(); }
}

module.exports = { name: "device-lifecycle", viewports: ["desktop"], async run(t, browser) {
  const camera = await fixture(browser, [
    card("camera_tools", "camera-door-button"), card("camera_tools", "camera-ptz-gesture"),
    card("camera_tools", "camera-fullscreen"),
  ], async page => {
    await page.evaluate(() => {
      document.body.innerHTML = "<home-assistant></home-assistant>";
      window.calls = [];
      document.querySelector("home-assistant").hass = {
        states: { "lock.new": { state: "locked" } },
        async callService(domain, service, data, target) {
          window.calls.push((target || data).entity_id);
          if (domain === "lock") throw new Error("Denied");
        },
      };
      customElements.define("scrypted-camera-card", class extends HTMLElement {
        constructor() {
          super(); this.attachShadow({ mode: "open" });
          this.shadowRoot.innerHTML = "<div><video></video></div>";
          this._video = this.shadowRoot.querySelector("video");
          this._video.requestFullscreen = () => window.calls.push("fullscreen");
        }
        setConfig(c) { this._config = c; }
      });
    });
    return page.evaluate(async () => {
      const el = document.createElement("scrypted-camera-card");
      document.body.append(el);
      el.setConfig({ door: "lock.old", ptz: { right: "button.old", stop: "button.stop" }, fullscreen: "tap" });
      el.setConfig({ door: "lock.new", ptz: { right: "button.new", stop: "button.stop" }, fullscreen: false });
      const button = el.shadowRoot.querySelector('button[aria-label="Open door"]');
      button.click();
      await Promise.resolve(); await Promise.resolve();
      const rejected = button.getAttribute("aria-label") === "Could not open" && window.calls.join() === "lock.new";
      const point = (type, x) => el.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x, isPrimary: true }));
      point("pointerdown", 10); point("pointermove", 90); point("pointerup", 90);
      const current = el.__ptzOn && window.calls.includes("button.new") && !window.calls.includes("button.old");
      point("pointerdown", 10); point("pointerup", 10);
      const fullscreenOff = !window.calls.includes("fullscreen");
      el.setConfig({});
      const count = window.calls.length;
      point("pointerdown", 10); point("pointermove", 90); point("pointerup", 90);
      return { rejected, current, fullscreenOff, disabled: !el.__ptzOn && !el.shadowRoot.querySelector("button") && window.calls.length === count };
    });
  });
  t.ok(camera.current && camera.fullscreenOff && camera.disabled, "camera controls use the new configuration and stop when turned off");
  t.ok(camera.rejected, "camera door button reports a rejected command without a success state");

  const pulse = await fixture(browser, [card("camera_tools", "camera-ptz-gesture")], async page => {
    await page.evaluate(async () => {
      document.body.innerHTML = "<home-assistant></home-assistant>";
      window.calls = [];
      document.querySelector("home-assistant").hass = { callService: (_, __, ___, data) => window.calls.push(data.entity_id) };
      customElements.define("scrypted-camera-card", class extends HTMLElement {
        constructor() { super(); this.attachShadow({ mode: "open" }); this.shadowRoot.innerHTML = "<div><video></video></div>"; this._video = this.shadowRoot.querySelector("video"); }
        setConfig(c) { this._config = c; }
      });
      await Promise.resolve();
      const el = document.createElement("scrypted-camera-card");
      document.body.append(el);
      el.setConfig({ ptz: { right: "button.move", stop: "button.stop", pulse: 400 } });
      el.shadowRoot.querySelector("button").click();
      for (const type of ["pointerdown", "pointercancel"]) el.dispatchEvent(new PointerEvent(type, { pointerId: 1, isPrimary: true }));
    });
    await page.clock.runFor(450);
    return page.evaluate(() => window.calls.join());
  });
  t.ok(pulse === "button.move,button.stop", "an interrupted gesture leaves the PTZ arrow's stop command in place", pulse);

  const door = await fixture(browser, [], async page => {
    await page.evaluate(() => {
      window.DOOR_OPENER = { camera: "camera.fixture", lock: "lock.fixture" };
      const ha = document.body.appendChild(document.createElement("home-assistant"));
      ha.attachShadow({ mode: "open" }).appendChild(document.createElement("ha-more-info-dialog"))._entityId = "camera.fixture";
      ha.hass = { callService: async () => { throw new Error("Denied"); } };
    });
    await page.addScriptTag({ path: path.join(root, card("front_door_tools", "door-opener")) });
    await page.clock.runFor(450);
    await page.evaluate(() => document.querySelector("button").click());
    return page.locator("button").textContent();
  });
  t.ok(door === "Could not open", "more-info door button reports a rejected command", door);

  const mic = await fixture(browser, [card("tts_pill", "tts-pill")], async page => {
    return page.evaluate(async () => {
      const waits = [], tracks = [], contexts = [];
      Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: () => new Promise(resolve => waits.push(resolve)) } });
      window.AudioContext = class {
        constructor() { contexts.push(this); this.state = "running"; }
        async resume() {}
        async close() { this.state = "closed"; }
        createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
        createScriptProcessor() { return { connect() {}, disconnect() {} }; }
      };
      const c = { players: ["media_player.fixture"] }, el = document.createElement("tts-pill");
      const start = () => el.shadowRoot.querySelector(".mic").dispatchEvent(new PointerEvent("pointerdown", { isPrimary: true }));
      const grant = async () => {
        const track = { stopped: false, stop() { this.stopped = true; } }; tracks.push(track);
        waits.shift()({ getTracks: () => [track] });
        await Promise.resolve(); await Promise.resolve();
      };
      document.body.append(el); el.setConfig(c); start();
      el.remove(); await grant();
      const detached = tracks[0].stopped && !el._rec && contexts[0].state === "closed";
      document.body.append(el); start(); el.setConfig({ ...c, intercom: false }); await grant();
      return { detached, reconfigured: tracks[1].stopped && !el._rec && contexts[1].state === "closed" };
    });
  });
  t.ok(mic.detached && mic.reconfigured, "late microphone permission cannot start a detached or reconfigured intercom");

  const draft = await fixture(browser, [card("tts_pill", "tts-pill")], async page => {
    return page.evaluate(async () => {
      let reject;
      const el = document.body.appendChild(document.createElement("tts-pill"));
      el.setConfig({ players: ["media_player.fixture"], intercom: false });
      el.hass = { callWS: () => new Promise((_, no) => { reject = no; }) };
      const input = el.shadowRoot.querySelector("input");
      const type = value => { input.value = value; input.dispatchEvent(new Event("input")); };
      type("First message");
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      type("New draft");
      reject(new Error("Service failed"));
      await Promise.resolve();
      return input.value;
    });
  });
  t.ok(draft === "New draft", "a rejected announcement preserves a new draft", draft);

  const remote = await fixture(browser, [card("tv_remote", "tv-remote-card")], async page => {
    await page.evaluate(() => {
      window.remote = document.body.appendChild(document.createElement("tv-remote-card"));
      window.calls = [];
      const setup = name => window.remote.setConfig({ entity: "media_player.tv", name });
      setup("TV");
      window.remote.hass = {
        states: { "media_player.tv": { state: "on", attributes: { supported_features: 4, volume_level: .2 } } },
        callService: (_, service, data) => window.calls.push([service, data.volume_level]),
      };
      const input = window.remote.shadowRoot.querySelector("input");
      input.value = "30"; input.dispatchEvent(new Event("input")); input.dispatchEvent(new Event("change"));
      input.value = "40"; input.dispatchEvent(new Event("input"));
      window.rebuild = () => setup("Rebuilt TV");
      window.hold = () => window.remote.shadowRoot.querySelector('[data-k="vol_up"]').dispatchEvent(new PointerEvent("pointerdown", { isPrimary: true }));
    });
    await page.clock.runFor(300);
    const live = await page.evaluate(() => window.calls.some(([s, value]) => s === "volume_set" && value === .4));
    await page.evaluate(() => { window.hold(); window.rebuild(); });
    await page.clock.runFor(700);
    const afterRebuild = await page.evaluate(() => window.calls.filter(([s]) => s === "volume_up").length);
    await page.evaluate(() => { window.hold(); window.remote.remove(); });
    await page.clock.runFor(700);
    const afterRemove = await page.evaluate(() => window.calls.filter(([s]) => s === "volume_up").length);
    return { live, repeatStopped: afterRebuild === 1 && afterRemove === 2 };
  });
  t.ok(remote.live, "generic TV volume keeps updating after a quick release");
  t.ok(remote.repeatStopped, "generic TV button repeat stops on rebuild and disconnect");

  const blind = await fixture(browser, [card("blind_dual_card", "blind-dual-card")], async page => {
    return page.evaluate(() => {
      const calls = [], el = document.body.appendChild(document.createElement("blind-dual-card"));
      const c = { entity_top: "cover.top", entity_bottom: "cover.bottom" };
      el.setConfig(c); el.hass = { states: { "cover.top": { state: "closed", attributes: {} }, "cover.bottom": { state: "closed", attributes: {} } }, callService: (...a) => calls.push(a) };
      const handle = el.shadowRoot.getElementById("ht"); handle.setPointerCapture = () => {};
      const event = type => handle.dispatchEvent(new PointerEvent(type, { pointerId: 1, isPrimary: true, clientY: 40 }));
      event("pointerdown"); event("pointermove"); event("pointercancel");
      event("pointerdown"); event("pointerup");
      return calls.length;
    });
  });
  t.ok(blind === 0, "a tap cannot commit a previously cancelled blind drag", blind);

  const mjpeg = await fixture(browser, [card("camera_tools", "camera-mjpeg-watchdog")], async page => {
    await page.route("https://camera.invalid/**", route => route.fulfill({ status: 200, body: "" }));
    await page.evaluate(async () => {
      customElements.define("ha-camera-stream", class extends HTMLElement {
        constructor() { super(); this.attachShadow({ mode: "open" }).appendChild(document.createElement("img")); }
      });
      await Promise.resolve();
      const stream = document.body.appendChild(document.createElement("ha-camera-stream"));
      const img = stream.shadowRoot.querySelector("img");
      Object.defineProperty(img, "src", { writable: true, value: "https://camera.invalid/api/camera_proxy_stream/camera.fixture" });
      stream.updated();
      img.dispatchEvent(new Event("error"));
      img.src = "https://camera.invalid/still.jpg";
    });
    await page.clock.runFor(2100);
    return page.evaluate(() => document.querySelector("ha-camera-stream").shadowRoot.querySelector("img").src.endsWith("still.jpg"));
  });
  t.ok(mjpeg, "an MJPEG retry leaves a replacement still image alone");

  const overlay = await fixture(browser, [], async page => {
    const source = fs.readFileSync(path.join(root, "frontend/yadash-b-resume-blur.js"), "utf8");
    await page.clock.runFor(16000);
    await page.evaluate(async source => {
      const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
      try { window.resume = await import(url); } finally { URL.revokeObjectURL(url); }
      const ha = document.body.appendChild(document.createElement("home-assistant"));
      window.reconnects = 0;
      ha.hass = { connection: Object.assign(new EventTarget(), {
        sendMessagePromise: () => new Promise(() => {}), reconnect: () => window.reconnects++,
      }) };
      window.RESUME_BLUR = { minHidden: .01 };
      Object.defineProperty(document, "hidden", { get: () => window.hiddenFixture });
      window.resume.start({});
      window.hiddenFixture = true; document.dispatchEvent(new Event("visibilitychange"));
    }, source);
    await page.clock.runFor(20);
    await page.evaluate(() => {
      window.hiddenFixture = false; document.dispatchEvent(new Event("visibilitychange"));
      window.resume.stop();
    });
    await page.clock.runFor(1700);
    return page.evaluate(() => !document.querySelector("body > div") && window.reconnects === 0);
  });
  t.ok(overlay, "stopping the resume cover cancels the queued overlay and reconnect");
} };
