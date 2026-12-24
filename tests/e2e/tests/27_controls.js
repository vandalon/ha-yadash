// Device updates, gestures and recorder data. No live HA or hardware needed.
const path = require("node:path");
const root = path.resolve(__dirname, "../../../custom_components/yadash");

module.exports = { name: "controls", viewports: ["desktop"], async run(t, browser) {
  const page = await browser.newPage({ timezoneId: "Europe/Amsterdam" });
  try {
    await page.clock.install({ time: new Date("2026-03-29T11:30:00Z") });
    for (const script of ["frontend/yadash-ev-card", "frontend/yadash-light-slider", "cards/price_bars/frontend/price-bars"])
      await page.addScriptTag({ path: path.join(root, script + ".js") });
    await page.addScriptTag({ path: path.join(root, "frontend/yadash-room-tile.js") });
    const room = await page.evaluate(async () => {
      const el = document.createElement("yadash-room-tile");
      el.setConfig({ room: "room", name: "Room", subtitle: "Neutral",
        hold_action: { action: "perform-action", perform_action: "light.toggle", target: { entity_id: "light.room" } } });
      document.body.append(el);
      let receive;
      window.roomCalls = [];
      el.hass = { states: {}, callService(...args) { roomCalls.push(args); },
        connection: { async subscribeMessage(callback) { receive = callback; return () => {}; } } };
      await Promise.resolve();
      receive({ rooms: { room: { state: "Live", app_icon: "block", bg: "red" } } });
      el._apply();
      const live = el.shadowRoot.querySelector(".s").textContent;
      receive({ ended: true });
      el._apply();
      window.roomTile = el;
      el.shadowRoot.querySelector("ha-card").dispatchEvent(new PointerEvent("pointerdown", { isPrimary: true, button: 2 }));
      return [live, el.shadowRoot.querySelector(".s").textContent,
        el.style.getPropertyValue("--app-icon"), el.style.getPropertyValue("--room-bg")];
    });
    t.ok(room.join() === "Live,Neutral,,", "room text and styling are cleared when the integration reloads", room.join());
    await page.clock.runFor(550);
    t.ok(await page.evaluate(() => !roomCalls.length), "a right mouse button cannot trigger a room hold");
    await page.evaluate(() => {
      roomCalls.length = 0;
      roomTile.shadowRoot.querySelector("ha-card").dispatchEvent(new PointerEvent("pointerdown", { isPrimary: true }));
      roomTile.remove();
    });
    await page.clock.runFor(550);
    t.ok(await page.evaluate(() => !roomCalls.length), "a detached room tile cannot finish a pending hold");

    const target = await page.evaluate(() => {
      const el = document.createElement("yadash-inline-control");
      const entity = "number.target", capacity = "number.capacity";
      const goal = { state: "20", attributes: { unit_of_measurement: "kWh" } };
      const update = size => el.hass = { states: { [entity]: goal, [capacity]: { state: String(size) } } };
      el.setConfig({ entity, list: { from: 50, to: 100, capacity } });
      const max = () => el.shadowRoot.querySelector("ha-dropdown-item:last-child")?.value;
      update(40);
      const before = max();
      update(60);
      const after = max();
      el.hass = { states: {} };
      const cleared = !max();
      el.setConfig({ entity });
      update(60);
      el.hass = { states: {} };
      try { update(60); } catch (e) { return { before, after, cleared, error: e.message }; }
      return { before, after, cleared, restored: el.shadowRoot.querySelector(".v")?.textContent };
    });
    t.ok(target.before === "40" && target.after === "60", "charge targets follow a capacity-only change", JSON.stringify(target));
    t.ok(target.restored === "20" && target.cleared, "removed targets clear choices and recover their buttons", JSON.stringify(target));

    const selection = await page.evaluate(async () => {
      const el = document.createElement("yadash-ev-control-card");
      const config = selected => ({ battery: "sensor.car", selected, sets: ["A", "B"].map(id => ({ id, name: id, cards: [] })) });
      customElements.define("hui-card", class extends HTMLElement { load() {} });
      el.setConfig(config("A"));
      const pending = [];
      el.hass = { callWS: () => new Promise((resolve, reject) => pending.push({ resolve, reject })) };
      const a = el._pick("B"), b = el._pick("A"), c = el._pick("B");
      pending[2].resolve(); await c;
      pending[1].resolve(); await b;
      pending[0].reject(new Error("offline")); await a;
      return el._sel;
    });
    t.ok(selection === "B", "a late failed charger selection leaves the latest choice intact", selection);

    const plans = await page.evaluate(() => {
      const counts = [];
      for (const demand of [null, "ev:car"]) {
        const el = document.createElement("yadash-ev-plan-card");
        el.setConfig({ entity: "sensor.plan", demand, tariff: "sensor.tariff" });
        const start = "2026-03-29T11:00:00Z", end = "2026-03-29T12:00:00Z";
        for (const value of [null, 0]) {
          el.hass = { states: {
            "sensor.plan": { last_updated: String(value), attributes: { raw_two_days: [{ start, end, value }] } },
            "sensor.tariff": { attributes: { upcoming: [{ t: start, price: value }] } }
          } };
          counts.push(el.shadowRoot.querySelectorAll("rect").length);
        }
      }
      return counts;
    });
    t.ok(plans.join() === "0,1,0,1", "SEM and EV Smart Charging distinguish absent tariffs from free charging", plans.join());

    const graph = await page.evaluate(async () => {
      const el = document.createElement("price-bars"), entity = "sensor.power";
      const hour = Math.floor(Date.now() / 3600000) * 3600000 - 3600000;
      el.setConfig({ entity, power_hours: 2 });
      el.hass = { states: { [entity]: { state: "0", attributes: {} } }, async callWS(msg) {
        if (msg.type.startsWith("recorder/")) return { [entity]: [{ start: hour, mean: null }] };
        return { [entity]: [{ lu: hour / 1000, s: "600" }, { lu: hour / 1000 + 60, s: "0" }] };
      } };
      await new Promise(resolve => queueMicrotask(() => queueMicrotask(resolve)));
      const avg = el._d[0]?.[1];
      const yesterday = +new Date("2026-03-28T00:00:00"), today = +new Date("2026-03-29T00:00:00");
      el.setConfig({ entity: "sensor.gas", history_days: 2, title: "Gas", usage: ["sensor.used"] });
      el.hass = { states: { "sensor.gas": { state: "1.25", attributes: {} } },
        async callWS(msg) { return { "sensor.gas": [{ start: yesterday, mean: 1.15 }, { start: today, mean: null }],
          "sensor.used": [{ start: yesterday, change: 8 }, { start: today, change: null }] }; } };
      await new Promise(resolve => queueMicrotask(() => queueMicrotask(resolve)));
      const forecast = pbTomorrow([{ time: "2026-03-29T06:00:00", price: 1 }, { time: "2026-03-30T06:00:00", price: null }], 1.25, Date.now());
      return { avg, forecast, bars: el._d.length, header: el.shadowRoot.querySelector(".p").textContent, hasHistory: el._U?.get(yesterday) === 8 };
    });
    t.ok(graph.avg === 10, "one minute at 600 W and 59 at zero average 10 W", String(graph.avg));
    t.ok(graph.bars === 1 && graph.forecast === null, "missing gas statistics and forecasts produce no bars", JSON.stringify(graph));
    t.ok(graph.hasHistory && !graph.header.includes("("), "gas header never pairs yesterday’s usage with today’s price", JSON.stringify(graph));

    const levels = await page.evaluate(() => {
      const el = document.createElement("yadash-light-slider"), sent = [];
      el.setConfig({ entity: "light.test" });
      el.hass = { states: { "light.test": { state: "on", attributes: {} } },
        callService(domain, service, data) { sent.push(data.brightness_pct); } };
      document.body.append(el);
      const card = el.shadowRoot.querySelector("ha-card"), box = card.getBoundingClientRect();
      const send = (type, id, x) => card.dispatchEvent(new PointerEvent("pointer" + type, {
        pointerId: id, isPrimary: id === 1, pointerType: "touch", clientX: box.left + box.width * x }));
      send("down", 1, .2); send("move", 1, .4);
      send("down", 2, .9); send("up", 2, .9); send("cancel", 2, .9); send("up", 1, .6);
      el.remove();
      return sent;
    });
    t.ok(levels.at(-1) === 60 && !levels.includes(90), "a second finger cannot take over or cancel brightness", JSON.stringify(levels));

    await page.addScriptTag({ path: path.join(root, "frontend/yadash-chips.js") });
    await page.evaluate(() => {
      window.actions = [];
      const el = window.chips = document.createElement("yadash-chips-card");
      document.body.append(el);
      el.addEventListener("hass-action", e => actions.push(e.detail.config.entity));
      window.configure = entity => el.setConfig({ chips: [{ type: "template", entity, content: "Demo",
        double_tap_action: { action: "toggle" }, hold_action: { action: "toggle" } }] });
      configure("light.old");
      const chip = el._els[0]._chip;
      chip.click();
      chip.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, isPrimary: true }));
      configure("light.new");
    });
    await page.clock.runFor(600);
    t.ok(await page.evaluate(() => !actions.length), "pending chip gestures cannot operate a replacement entity");

    await page.addScriptTag({ path: path.join(root, "cards/blind_dual_card/frontend/blind-dual-card.js") });
    const blind = await page.evaluate(async () => {
      const el = document.createElement("blind-dual-card"), calls = [];
      el.setConfig({ entity_top: "cover.a", entity_bottom: "cover.b" });
      el.hass = { states: { "cover.a": { state: "closed", attributes: {} }, "cover.b": { state: "closed", attributes: {} } },
        callService(...args) { calls.push(args[2]); } };
      document.body.append(el);
      const handle = el.shadowRoot.getElementById("ht");
      el.shadowRoot.getElementById("w").getBoundingClientRect = () => ({ top: 0, height: 200 });
      handle.setPointerCapture = () => {};
      const event = (type, id) => handle.dispatchEvent(new PointerEvent("pointer" + type, { pointerId: id, isPrimary: id === 1, clientY: 100 }));
      event("down", 1); event("move", 1); event("up", 2);
      const sentEarly = calls.length;
      event("up", 1);
      const count = calls.length, moved = calls[0]?.position;
      el._hass.callService = () => Promise.reject(new Error("offline"));
      event("down", 1); event("move", 1); event("up", 1);
      await Promise.resolve();
      const restored = handle.style.top === "0%";
      event("down", 1); el.remove();
      return { sentEarly, count, moved, restored, dragging: !!el._drag };
    });
    t.ok(blind.restored, "rejected cover move restores the real rail position");
    t.ok(!blind.sentEarly && blind.count === 1 && blind.moved === 50 && !blind.dragging, "dual blind ignores a foreign release and drops detached drags", JSON.stringify(blind));

    await page.addScriptTag({ path: path.join(root, "cards/popup_card/frontend/popup-card.js") });
    const popup = await page.evaluate(() => {
      const el = document.createElement("popup-card");
      el.setConfig({ hash: "#demo", movable: true, remember_position: false, cards: [] });
      el._panel.classList.add("win"); el._open = true;
      const event = (type, id, clientX) => el._header.dispatchEvent(new PointerEvent("pointer" + type,
        { pointerId: id, isPrimary: id === 1, clientX, pointerType: "touch" }));
      el._setPos = (x, y) => { el._pos = [x, y]; };
      event("down", 1, 10); event("move", 1, 50); event("move", 2, 200);
      const moved = el._pos[0];
      event("cancel", 1, 50);
      return { moved, after: el._pos[0] };
    });
    t.ok(popup.moved === 40 && popup.after === 0, "title drag ignores another finger and rolls back on cancellation", JSON.stringify(popup));
  } finally { await page.close(); }
} };
