const path = require("node:path");

module.exports = { name: "card-lifecycle", viewports: ["desktop"], async run(t, browser) {
  const page = await browser.newPage();
  const root = path.resolve(__dirname, "../../../custom_components/yadash");
  try {
    await page.route("http://yadash-fixture.test/", route => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
    await page.goto("http://yadash-fixture.test/");
    for (const file of [
      "cards/camera_tools/frontend/camera-snapshot-card",
      "cards/weather_cards/frontend/weather-panel",
      "cards/vacuum_tools/frontend/vacuum-rooms",
      "cards/chat_assistant/frontend/chat-assistant",
      "cards/media_carousel/frontend/media-carousel",
      "frontend/yadash-ev-card",
    ]) await page.addScriptTag({ path: path.join(root, file + ".js") });
    const cam = await page.evaluate(async () => {
      const c = document.createElement("camera-snapshot-card"), calls = [];
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 4;
      const image = await new Promise(resolve => canvas.toBlob(resolve));
      // Exercise the historical cache path without using a real camera or browser account.
      let flash = false;
      localStorage.setItem("cameraSnapshotCard:camera.a", canvas.toDataURL());
      c.setConfig({ entity: "camera.a" });
      flash = !c.shadowRoot.querySelector("#a").hidden;
      c.hass = { user: { id: "fixture" }, fetchWithAuth: url => new Promise(resolve => calls.push({ url, resolve })) };
      const a = c._load();
      c.setConfig({ entity: "camera.b" });
      const b = c._load();
      const send = call => call.resolve(new Response(image, { headers: { "X-Snapshot-Time": call.url } }));
      send(calls[1]); await b;
      const shown = c._seen;
      send(calls[0]); await a;
      return { flash, correct: shown.includes("camera.b") && shown === c._seen };
    });
    t.ok(!cam.flash, "camera does not paint an unchecked legacy snapshot");
    t.ok(cam.correct, "late snapshot cannot replace a different camera");

    const weather = await page.evaluate(async () => {
      const c = document.createElement("weather-panel"), subs = [], unsubscribed = [];
      c._draw = () => {}; c._head = () => {};
      c.setConfig({ entity: "weather.a" });
      document.body.append(c);
      c.hass = {
        states: { "weather.a": { attributes: { supported_features: 1 } }, "weather.b": { attributes: { supported_features: 1 } } },
        connection: { subscribeMessage(fn, args) {
          subs.push({ fn, args });
          return Promise.resolve(() => unsubscribed.push(args.entity_id));
        } },
      };
      c.setConfig({ entity: "weather.b" });
      subs[1].fn({ forecast: [{ temperature: 23 }] });
      subs[0].fn({ forecast: [{ temperature: 7 }] });
      await Promise.resolve();
      const result = c._f.daily[0].temperature === 23 && unsubscribed.includes("weather.a");
      c.remove();
      return result;
    });
    t.ok(weather, "weather unsubscribes and ignores late replies after changing entities");

    const vacuum = await page.evaluate(async () => {
      const c = document.createElement("vacuum-rooms");
      c.setConfig({ entity: "vacuum.fixture" });
      document.body.append(c);
      let online = false;
      c._hass = { states: {}, callWS: async () => {
        if (!online) throw new Error("offline");
        return { segments: [{ id: "1", name: "Kitchen" }], options: { vacuum: { area_mapping: { kitchen: ["1"] } } } };
      } };
      await c._load();
      const retryScheduled = !!c._retry && c._loadError;
      online = true;
      await c._load();
      const ok = retryScheduled && c._seg[0]?.area === "kitchen";
      c.remove();
      return ok;
    });
    t.ok(vacuum, "vacuum rooms recover from a failed load");

    const chat = await page.evaluate(async () => {
      const c = document.createElement("chat-assistant");
      c.setConfig({ max_messages: 30, queue: true });
      c._renderMessages = c._renderBusy = c._renderDrawer = c._saveSoon = c._flush = c._watch = () => {};
      c._pipelines = [];
      let accept, sends = 0, cancels = 0;
      c._hass = { callWS(req) {
        if (req.type === "chat_assistant/cancel") { cancels++; return Promise.resolve(); }
        sends++; return new Promise(resolve => { accept = resolve; });
      } };
      const ch = { id: "fixture", m: [], updated: 1 };
      c._data = { active: ch.id, chats: [ch], deleted: {} };
      const first = c._send("First", false, ch);
      await c._send("Second", false, ch);
      const queued = sends === 1 && c._queue.get(ch.id)?.[0] === "Second";
      c._stop();
      accept({ job_id: "fixture-job" }); await first;
      const merged = c._mergeChat(
        { updated: 1, m: [{ id: "a", r: "a", t: "One", ts: 1 }] },
        { updated: 2, m: [{ id: "b", r: "a", t: "Two", ts: 2 }] },
      ).m.map(m => m.t);
      return { queued, cancels, merged };
    });
    t.ok(chat.queued && chat.cancels === 1, "chat queues a second turn and handles Stop before the first acknowledgement");
    t.ok(chat.merged.join("|") === "One|Two", "chat merges messages from both copies of a conversation");

    const carousel = await page.evaluate(() => {
      const c = document.createElement("media-carousel");
      let updates = 0, watch, removed = 0;
      const original = window.matchMedia;
      window.matchMedia = () => ({
        matches: true,
        addEventListener: (_, listener) => { watch = listener; },
        removeEventListener: () => { removed++; },
      });
      try {
        c._build = () => {};
        c.setConfig({ slides: [{ when: [{ condition: "screen", media_query: "(min-width: 700px)" }], cards: [] }] });
        Object.defineProperty(c, "hass", { set() { updates++; } });
        c._hass = {};
        document.body.append(c);
        const mounted = updates;
        watch?.();
        c.remove();
        return mounted === 1 && updates === mounted + 1 && removed === 1;
      } finally { window.matchMedia = original; }
    });
    t.ok(carousel, "media carousel reacts to screen conditions and removes its listener");

    const swipe = await page.evaluate(async () => {
      const c = document.createElement("media-carousel");
      c.style.width = "400px";
      const entity = "input_select.player", choices = ["Sonos", "Apple TV", "TV"], requests = [];
      const state = option => ({
        states: { [entity]: { state: option, attributes: {} } },
        callService: async (_domain, _service, data) => { requests.push(data.option); },
      });
      c.setConfig({ entity, slides: choices.map(option => ({
        option, when: [{ condition: "state", entity, state: option }],
      })), on_load: [{ option: "Sonos" }] });
      c.hass = state("Sonos");
      const wrapper = document.createElement("div");
      wrapper.append(c);
      document.body.append(wrapper);
      try {
        c._slides.forEach(s => { s.el.style.height = "80px"; });
        const old = c._slides[0].el, next = c._slides[2].el;
        const pointer = (type, x) => c._vp.dispatchEvent(new PointerEvent(type, {
          bubbles: true, composed: true, pointerId: 1, pointerType: "mouse",
          isPrimary: true, button: 0, clientX: x, clientY: 20,
        }));
        pointer("pointerdown", 100);
        pointer("pointermove", 250);
        const left = el => el.getBoundingClientRect().left;
        let oldX = left(old), nextX = left(next), continuous = true;
        pointer("pointerup", 250);
        c.setConfig({ ...c._c, grid_options: { columns: 10 } });
        if (c._motion?.animations.length !== 2) return false;
        const deadline = performance.now() + 1200;
        while (c._anim && performance.now() < deadline) {
          await new Promise(resolve => requestAnimationFrame(resolve));
          if (!c._anim) break;
          const x = left(old), y = left(next);
          continuous &&= x >= oldX - 2 && y >= nextX - 2;
          oldX = x; nextX = y;
        }
        // A layout update can arrive while the helper still reports the old slide.
        c.setConfig({ ...c._c, grid_options: { columns: 12 } });
        // The Home Assistant card wrapper disconnects a hidden card unless it opts out.
        wrapper.hidden = true;
        if (!c.connectedWhileHidden) c.remove();
        c.hass = state("Sonos");
        wrapper.hidden = false;
        if (!c.isConnected) wrapper.append(c);
        const staysOnTV = c._cur === 2 && !!c._pend && !c._anim;
        c.hass = state("TV");
        return continuous && staysOnTV && !c._anim && !c._pend && !c.connectedWhileHidden &&
          c._cur === 2 && requests.join() === "TV";
      } finally { wrapper.remove(); }
    });
    t.ok(swipe, "carousel keeps a pending swipe through layout and visibility updates");

    const cost = await page.evaluate(() => {
      const c = document.createElement("yadash-ev-card");
      c.setConfig({ battery: "sensor.battery", cost: "sensor.cost", cost_total: true });
      c.hass = { entities: {}, states: {
        "sensor.battery": { state: "70", attributes: {} },
        "sensor.cost": { state: "unknown", attributes: { session_cost: 3, unit_of_measurement: "EUR" } },
      } };
      return c.shadowRoot.querySelector(".cost").textContent;
    });
    t.ok(cost.includes("All chargers") && cost.includes("–") && !cost.includes("This session"), "shared and unknown charge costs are clearly labelled");
  } finally { await page.close(); }
} };
