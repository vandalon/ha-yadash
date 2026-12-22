// Device recovery and dashboard navigation, without a running device or external network.
const path = require("node:path");
const root = path.resolve(__dirname, "../../../custom_components/yadash");

module.exports = { name: "recovery", viewports: ["desktop"], async run(t, browser) {
  const page = await browser.newPage({ timezoneId: "Europe/Amsterdam" });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  try {
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (route.request().isNavigationRequest()) return route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" });
      if (/^\/yadash-b-[a-z-]+\.js$/.test(url.pathname))
        return route.fulfill({ path: path.join(root, "frontend", url.pathname), contentType: "text/javascript" });
      if (url.pathname === "/weather_cards/weather-chart-card.js")
        return route.fulfill({ body: 'customElements.define("weather-chart-card", class extends HTMLElement {})', contentType: "text/javascript" });
      return route.abort();
    });
    await page.goto("http://yadash.test/demo/home");
    await page.clock.install();
    const card = (folder, name) => page.addScriptTag({ path: path.join(root, "cards", folder, "frontend", name + ".js") });
    const frontend = name => page.addScriptTag({ path: path.join(root, "frontend", name + ".js") });
    await card("price_bars", "price-bars");
    const bars = await page.evaluate(() => {
      const el = document.createElement("price-bars");
      el.setConfig({ entity: "sensor.rate", title: "Price", labels: true });
      document.body.append(el);
      const show = prices => el.hass = { states: { "sensor.rate": { state: "1", last_updated: prices.length,
        attributes: { prices_today: prices } } } };
      show([{ time: new Date().setMinutes(0, 0, 0), price: 1 }]);
      const shown = !!el._d?.length;
      show([]);
      const empty = !el._d.length && !el.shadowRoot.querySelector(".w").textContent;
      show([{ time: new Date().setMinutes(0, 0, 0), price: 2 }]);
      el.hass = { states: {} };
      const missing = !el._d.length && !el.shadowRoot.querySelector(".p").textContent;
      el.remove();
      const dst = pbTomorrow([{ time: "2026-03-29T06:00", price: 1 }, { time: "2026-03-30T06:00", price: 2 }],
        3, +new Date("2026-03-29T14:00"));
      return { clear: shown && empty && missing, dst };
    });
    t.ok(bars.clear, "empty and missing tariffs clear the graph and price");
    t.ok(bars.dst === 4, "gas tomorrow starts at local 06:00 after a short day");

    await card("media_carousel", "media-carousel");
    const carousel = await page.evaluate(async () => {
      const el = window.carousel = document.createElement("media-carousel");
      el._build = () => {};
      el.setConfig({ entity: "select.player", slides: [{ option: "A" }, { option: "B" }] });
      let syncs = 0;
      el._sync = () => syncs++;
      el._hass = { async callService() { throw new Error("offline"); } };
      el._waitFor(1);
      el._select("B");
      await Promise.resolve();
      const failed = !el._pend && syncs === 1;
      el._waitFor(1);
      el.setConfig({ entity: "select.other", slides: [{ option: "C" }] });
      const reset = !el._pend;
      el._waitFor(0);
      return failed && reset;
    });
    await page.clock.runFor(4100);
    t.ok(carousel && await page.evaluate(() => !window.carousel._pend), "carousel releases pending selection on failure, reconfiguration and timeout");

    await card("tts_pill", "tts-pill");
    t.ok(await page.evaluate(async () => {
      const el = document.createElement("tts-pill");
      el.setConfig({ players: ["media_player.test"] });
      el.hass = { states: {} };
      window.ttsPillSpeak = async () => { throw { code: "timeout" }; };
      el._inp.value = "Dinner";
      el._inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      await Promise.resolve();
      return el._inp.value === "Dinner" && el._inp.placeholder === "Delivery unconfirmed";
    }), "announcement timeout retains text and reports uncertain delivery");

    await card("blind_dual_card", "blind-panels-card");
    t.ok(await page.evaluate(async () => {
      const el = document.createElement("blind-panels-card");
      el.setConfig({ windows: [{ entity_top: "cover.a", entity_bottom: "cover.b" }] });
      let calls = 0;
      el.hass = { states: {}, async callService() { calls++; throw new Error("offline"); } };
      document.body.append(el);
      const handle = el.shadowRoot.querySelector(".d");
      const fire = (type, id, y = 10, pointerType = "mouse") => handle.dispatchEvent(new PointerEvent("pointer" + type,
        { pointerId: id, isPrimary: true, clientY: y, pointerType }));
      fire("down", 1); fire("move", 1, 50); fire("up", 2);
      if (!el._drag || calls) return false;
      fire("up", 1); await Promise.resolve();
      if (el._over[0] || calls !== 1) return false;
      fire("down", 3); fire("move", 3, 80); fire("cancel", 3);
      fire("down", 4); fire("up", 4);
      fire("down", 5, 10, "touch");
      const held = !!el._g;
      el.remove();
      return held && !el._g && !el._drag && calls === 1;
    }), "blind panels isolate pointers and discard failed, cancelled and detached gestures");

    await frontend("yadash-vacuum-feature");
    t.ok(await page.evaluate(() => {
      const el = document.createElement("yadash-vacuum-feature"), btn = document.createElement("button");
      document.body.append(el, btn);
      el._mode = () => ({ attributes: { options: ["Vacuum", "Mop"] } });
      el._menu(btn);
      btn.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      el._menu(btn);
      if (el._pop) return false;
      el._menu(btn);
      const pop = el._pop;
      el.context = { entity_id: "vacuum.other" };
      return !pop.isConnected && !el._pop;
    }), "vacuum menu toggles from its trigger and closes when its entity changes");

    await card("weather_cards", "weather-panel");
    t.ok(await page.evaluate(async () => {
      const el = document.createElement("weather-panel"), subs = [];
      el.setConfig({ entity: "weather.home" });
      document.body.append(el);
      const connect = () => el.hass = { states: {}, connection: { async subscribeMessage(fn) {
        const sub = { fn }; subs.push(sub); return () => { sub.off = true; };
      } } };
      connect(); await Promise.resolve();
      el._anch = 99;
      connect(); await Promise.resolve(); await Promise.resolve();
      const ok = subs.length === 2 && subs[0].off && !subs[1].off && !el._anch;
      el.remove();
      return ok;
    }), "forecast reconnect replaces the subscription and resets scrolling");

    await card("apple_tv_remote", "atv-touchpad");
    await page.evaluate(async () => {
      const el = window.atv = document.createElement("atv-touchpad");
      const requests = window.requests = [];
      el._refresh = el._poll = el._gearWatch = () => {};
      el.setConfig({ entity: "media_player.old" });
      el._hass = { states: {}, connection: { sendMessagePromise(msg) {
        return new Promise(resolve => requests.push({ ...msg, resolve }));
      } } };
      document.body.append(el);
      el.setConfig({ entity: "media_player.new" });
      for (const r of requests) r.resolve(r.entity_id.endsWith("old") ?
        { remote: "remote.old", icons: { Demo: "stale" } } : { remote: "remote.new", retry: true });
    });
    await page.clock.runFor(15100);
    t.ok(await page.evaluate(() => {
      const icons = requests.filter(r => r.entity_id.endsWith("new") && r.type.endsWith("app_icons"));
      const ok = icons.length === 2 && atv._remoteId === "remote.new" && !atv._icons?.demo;
      atv.remove();
      return ok;
    }), "Apple TV retries missing icons and ignores the former remote and its icons");

    await card("sonos_cards", "sonos-favorites");
    t.ok(await page.evaluate(async () => {
      const el = document.createElement("sonos-favorites"), calls = [];
      const speaker = "media_player.sonos";
      el._c = { entity: speaker };
      el._sonos = () => speaker;
      el._me = () => "media_player.mass";
      el._sonosOnly = () => true;
      el._amLink = async () => "https://music.apple.com/song/x/123";
      el._playScope = () => ({ current: () => true, active: () => true, song() {} });
      el._h = { states: {}, async callService(domain, service, data) { calls.push(data); },
        connection: { async sendMessagePromise() { return { response: { added: 0 } }; } } };
      for (const enabled of [false, true]) {
        el._topUp = () => enabled;
        await el._play({ kind: "track", ma: true, media_content_id: "apple_music://track/123" });
      }
      return calls.length === 2 && calls.every(c => c.entity_id === speaker && c.media_content_id.endsWith("/123"));
    }), "a native Apple Music song plays once even when queue top-up adds nothing");

    await page.evaluate(async () => {
      const modules = await Promise.all(["lite", "sem-links", "esc-close", "warmup"].map(name => import("/yadash-b-" + name + ".js")));
      const [lite, sem, esc, warm] = modules;
      localStorage.yadash_lite = "1";
      lite.start();
      window.wasLite = document.documentElement.classList.contains("yadash-lite");
      lite.stop();
      const host = (root, tag) => {
        const el = document.createElement(tag); root.append(el);
        return el.attachShadow({ mode: "open" });
      };
      const ha = host(document.body, "home-assistant");
      const panel = host(host(ha, "home-assistant-main"), "ha-panel-lovelace");
      panel.host.panel = { url_path: "demo" };
      panel.host.lovelace = { config: { views: [{ path: "sem" }], yadash: true, yadash_behaviour: { lazy_load: false } } };
      window.scrolls = window.closes = 0;
      const item = document.createElement("sem-next-plan-card");
      item.style.cssText = "display:block;height:80px";
      item.scrollIntoView = () => scrolls++;
      panel.append(item);
      history.replaceState({}, "", "/demo/plan"); sem.start();
      window.redirected = location.pathname === "/demo/sem";
      history.replaceState({}, "", "/demo/home"); dispatchEvent(new Event("location-changed"));
      const dialog = document.createElement("ha-dialog");
      dialog.setAttribute("open", ""); dialog.closeDialog = () => closes++; ha.append(dialog);
      const keys = [];
      esc.start({ listen(type, fn) { keys.push(fn); return () => {}; } });
      keys[0]({ key: "Escape", isTrusted: true });
      esc.stop();
      const entity = "weather.home";
      window.unsubscribed = 0;
      const connection = new EventTarget();
      connection.subscribeMessage = async (fn, msg) => {
        window.forecast = fn; window.forecastType = msg.forecast_type;
        return () => unsubscribed++;
      };
      const h = { connection, states: { [entity]: { attributes: { supported_features: 4 } } },
        async callWS() { return { views: [{ cards: [{ type: "custom:weather-panel", entity }] }] }; } };
      warm.start({ hass: () => h });
      window.stopModules = () => { sem.stop(); warm.stop(); };
    });
    await page.clock.runFor(5100);
    const navigation = await page.evaluate(async () => {
      stopModules();
      window.forecast?.({ forecast: [{ temperature: 1 }] });
      await Promise.resolve(); await Promise.resolve();
      return {
        lite: wasLite && !document.documentElement.classList.contains("yadash-lite") &&
          !document.getElementById("yadash-lite-style") && !document.documentElement.style.getPropertyValue("--yadash-lite-base"),
        sem: redirected && !scrolls, esc: !closes,
        warm: window.forecastType === "twice_daily" && unsubscribed === 1 && !localStorage["wp_cache:weather.home:twice_daily"],
      };
    });
    t.ok(navigation.lite, "leaving lite mode removes its page styling");
    t.ok(navigation.sem, "leaving SEM cancels pending automatic scrolling");
    t.ok(navigation.esc, "disabling Escape cancels delayed close");
    t.ok(navigation.warm, "warmup selects twice-daily forecasts and rejects replies after stop");
    const chart = page.waitForRequest("**/weather_cards/weather-chart-card.js*", { timeout: 5000 });
    await page.addScriptTag({ type: "module", path: path.join(root, "frontend", "yadash-behaviour.js") });
    await chart;
    t.ok(await page.evaluate(() => customElements.whenDefined("weather-chart-card").then(() => true)),
      "weather chart loads eagerly when lazy loading is disabled");
    t.ok(!errors.length, "recovery checks finish without browser errors", errors.join(", "));
  } finally { await page.close(); }
} };
