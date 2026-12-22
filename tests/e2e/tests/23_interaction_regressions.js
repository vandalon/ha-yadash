const fs = require("node:fs");
const path = require("node:path");

module.exports = { name: "interaction-regressions", viewports: ["desktop"], async run(t, browser) {
  const page = await browser.newPage();
  const root = path.resolve(__dirname, "../../../custom_components/yadash");
  try {
    for (const script of ["frontend/yadash-light-slider", "frontend/yadash-chips", "frontend/yadash-vacuum-card",
      "cards/price_bars/frontend/price-bars"]) {
      await page.addScriptTag({ path: path.join(root, script + ".js") });
    }
    const slider = await page.evaluate(async () => {
      const c = document.createElement("yadash-light-slider");
      document.body.append(c);
      c.setConfig({ entity: "light.fixture" });
      let failure = true;
      c.hass = { states: { "light.fixture": { state: "on", attributes: { brightness: 51 } } },
        async callService() { if (failure) throw new Error("offline"); } };
      c._show(90); c._send(90);
      await new Promise(requestAnimationFrame);
      const restoredAfterError = c._p === 20;
      failure = false;
      c._show(75); c._send(75);
      await new Promise(resolve => setTimeout(resolve, 1600));
      const restoredWithoutStateEvent = c._p === 20;
      c.remove();
      return restoredAfterError && restoredWithoutStateEvent;
    });
    t.ok(slider, "brightness preview settles on real state after failure or timeout without a hass update");

    const chip = await page.evaluate(async () => {
      const c = document.createElement("yadash-template-chip"), subs = [], unsubscribed = [];
      document.body.append(c);
      c.hass = { user: { id: "fixture" }, connection: {
        subscribeMessage(fn, args) {
          subs.push({ fn, args });
          return Promise.resolve(() => unsubscribed.push(args.template));
        },
      } };
      c.setConfig({ content: "{{ 'old' }}" });
      c.setConfig({ content: "{{ 'new' }}" });
      if (subs.length !== 2) { c.remove(); return false; }
      subs[1].fn({ result: "new" });
      subs[0].fn({ result: "old" });
      await Promise.resolve();
      const ok = c.val("content") === "new" && unsubscribed.includes("{{ 'old' }}");
      c.remove();
      return ok;
    });
    t.ok(chip, "template chip resubscribes and ignores its old callback");

    const power = await page.evaluate(async () => {
      const c = document.createElement("price-bars"), pending = [];
      const now = Math.floor(Date.now() / 3600000) * 3600000;
      const entity = id => ({ state: "10", last_updated: "fixed", attributes: { unit_of_measurement: "W" } });
      c.setConfig({ entity: "sensor.a", power_hours: 3 });
      c.hass = { states: { "sensor.a": entity(), "sensor.b": entity() },
        callWS: args => new Promise(resolve => pending.push({ resolve, args })) };
      c.setConfig({ entity: "sensor.b", power_hours: 3 });
      if (pending.length !== 2) return false;
      pending[1].resolve({ "sensor.b": [{ start: now - 3600000, mean: 45 }] });
      await Promise.resolve();
      pending[0].resolve({ "sensor.a": [{ start: now - 3600000, mean: 99 }] });
      await Promise.resolve();
      return c._hist[0][1] === 45 && c._d.some(([, v]) => v === 45) && !c._d.some(([, v]) => v === 99);
    });
    t.ok(power, "price bars ignore an old sensor's power history after changing sensors");

    const tariff = await page.evaluate(() => {
      const original = Date.now, hour = 3600000, q = hour / 4;
      const day = new Date();
      day.setHours(12, 0, 0, 0);
      Date.now = () => +day + q * 1.5;
      try {
        const c = document.createElement("price-bars");
        c.setConfig({ entity: "sensor.tariff", title: "Power", before: 1, after: 1 });
        c.hass = { states: { "sensor.tariff": { attributes: { unit_of_measurement: "EUR/kWh",
          prices_today: [-0.40, -0.39, -0.38, -0.37].map((price, i) => ({ time: new Date(+day + i * q).toISOString(), price })),
        } } } };
        return {
          active: c._lb.items.filter(p => p.cur).map(p => p.i),
          title: c.shadowRoot.querySelector(".p").textContent,
          heights: [...c.shadowRoot.querySelectorAll(".b")].map(b => parseInt(b.style.height)),
        };
      } finally { Date.now = original; }
    });
    t.ok(tariff.active.join() === "1" && /[.,]39/.test(tariff.title), "quarter-hour tariff is the only one marked current", tariff.title);
    t.ok(tariff.heights.length === 4 && tariff.heights.every((v, i, a) => i === 0 || v > a[i - 1]),
      "negative tariff bars remain distinguishable", JSON.stringify(tariff.heights));

    const vacuum = await page.evaluate(() => {
      const c = document.createElement("yadash-vacuum-card"), entity = "vacuum.fixture";
      const present = { states: { [entity]: { state: "docked", attributes: { friendly_name: "Robot" } } } };
      c.setConfig({ entity }); c.hass = present; c.hass = { states: {} };
      const missing = c.shadowRoot.textContent.includes("Not found");
      c.hass = present;
      return missing && c.shadowRoot.querySelector(".n")?.textContent === "Robot";
    });
    t.ok(vacuum, "vacuum card restores its display when the same state comes back");

    const source = fs.readFileSync(path.join(root, "frontend/yadash-b-two-finger.js"), "utf8");
    const dial = await page.evaluate(async text => {
      const url = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
      const behavior = await import(url);
      URL.revokeObjectURL(url);
      const callbacks = {}, sends = [], original = Date.now;
      const entity = "media_player.fixture";
      behavior.start({
        listen(type, fn) { (callbacks[type] ||= []).push(fn); return () => {}; },
        hass: () => ({ states: { [entity]: { attributes: { volume_level: 0.4, supported_features: 4 } } },
          callService: (...args) => sends.push(args) }),
        flags: () => ({ dial: { home: entity } }),
        stopAll() {}, haptic() {},
      });
      const fire = (type, angle) => {
        const a = angle * Math.PI / 180;
        const touches = angle == null ? [] : [-1, 1].map(s => ({ clientX: 240 + s * 120 * Math.cos(a), clientY: 240 + s * 120 * Math.sin(a) }));
        callbacks[type][0]({ type, touches, cancelable: true, composedPath: () => [], preventDefault() {} });
      };
      try {
        const now = Date.now();
        Date.now = () => now;
        fire("touchstart", 0); fire("touchmove", 20); fire("touchmove", 40);
        const live = sends.length;
        fire("touchmove", 85);
        fire("touchcancel", null);
        await new Promise(resolve => setTimeout(resolve, 320));
        return live === 1 && sends.length === 1 && document.documentElement.style.overflow !== "hidden";
      } finally { Date.now = original; behavior.stop(); }
    }, source);
    t.ok(dial, "touchcancel discards a pending volume update and unlocks scrolling");
  } finally { await page.close(); }
} };
