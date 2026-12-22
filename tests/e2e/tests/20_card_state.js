// Real custom elements in a blank page. History, player services and EV readings are synthetic.
const path = require("path");

module.exports = { name: "card-state", viewports: ["desktop"], async run(t, browser) {
  const p = await browser.newPage();
  try {
    const root = path.resolve(__dirname, "../../../custom_components/yadash");
    for (const file of ["frontend/yadash-graph", "frontend/yadash-master", "frontend/yadash-ev-card", "cards/sonos_cards/frontend/advanced-media-card"])
      await p.addScriptTag({ path: path.join(root, file + ".js") });
    const graph = await p.evaluate(async () => {
      const card = document.createElement("yadash-graph-card"), pending = {};
      const h = { states: {}, callWS: req => new Promise(resolve => {
        const id = req.entity_ids[0];
        pending[id] = () => resolve({ [id]: [{ lu: Date.parse(req.start_time) / 1000, s: h.states[id].state }] });
      }) };
      const load = async (id, value) => {
        h.states[id] = { state: value, attributes: { friendly_name: id, unit_of_measurement: "°C" } };
        card.setConfig({ source: "history", series: [id] }); card.hass = h;
        if (!card.isConnected) document.body.append(card);
        const end = performance.now() + 3000;
        while (!pending[id] && performance.now() < end) await new Promise(requestAnimationFrame);
        if (!pending[id]) throw Error("No history request for " + id);
      };
      await load("sensor.old", "12"); await load("sensor.new", "34");
      const plotted = () => [...new Set(card._data.vals[0].filter(v => v != null))].join(",");
      pending["sensor.new"](); await new Promise(requestAnimationFrame);
      const before = plotted();
      pending["sensor.old"](); await new Promise(requestAnimationFrame);
      return { before, after: plotted(), label: card.shadowRoot.textContent.includes("sensor.new") };
    });
    t.ok(graph.before === "34" && graph.after === "34" && graph.label, "late history cannot replace a new sensor's readings", JSON.stringify(graph));

    const master = await p.evaluate(async () => {
      const c = document.createElement("yadash-master-card"), calls = [];
      const h = { states: { "switch.a": { state: "unavailable" }, "switch.b": { state: "unknown" }, "sensor.w": { state: "80", attributes: { unit_of_measurement: "W" } } },
        callService: (_, service, data) => calls.push([service, ...data.entity_id]),
        callWS: async req => ({ "sensor.w": [{ s: "80", lu: Date.parse(req.start_time) / 1000 }] }) };
      c.setConfig({ entities: ["switch.a"], power: ["sensor.w"] }); c.hass = h; document.body.append(c);
      const q = sel => c.shadowRoot.querySelector(sel), path = () => q("path").getAttribute("d");
      const end = performance.now() + 3000;
      while (!path() && performance.now() < end) await new Promise(requestAnimationFrame);
      const drawn = !!path();
      c.setConfig({ entities: ["switch.a"] });
      const cleared = drawn && !path(), label = q(".s").textContent;
      c.setConfig({ entities: ["switch.a", "switch.b"] });
      const sw = q("ha-switch"), disabled = sw.disabled;
      sw.click();
      h.states["switch.b"] = { state: "off" }; c.hass = h;
      sw.click();
      return { label, disabled, calls, cleared };
    });
    t.ok(master.cleared, "removing the power source clears a drawn master graph");
    t.ok(master.label === "Unavailable" && master.disabled && JSON.stringify(master.calls) === '[["turn_on","switch.b"]]',
      "master only toggles available devices, including after recovery", JSON.stringify(master));

    const ev = await p.evaluate(() => {
      const c = document.createElement("yadash-ev-card"); document.body.append(c);
      c.setConfig({ battery: "sensor.b", charging: "binary_sensor.c", plug: "binary_sensor.p", time_to_full: "sensor.t", range: "sensor.r" });
      const s = (state, unit) => ({ state: String(state), attributes: { unit_of_measurement: unit } });
      const read = (duration, unit, range = "km", battery = 55, state = "on") => {
        c.hass = { entities: {}, states: { "sensor.b": s(battery, "%"), "binary_sensor.c": s(state), "binary_sensor.p": s(state),
          "sensor.t": s(duration, unit), "sensor.r": s(100, range) } };
        return c.shadowRoot.querySelector("ha-card").innerText;
      };
      return { km: read(3600, "s"), mi: read(3600, "s", "mi"), hours: read(1.5, "h"), minutes: read(35, "min"),
        missing: read(0, "s", "mi", "unavailable", "unknown"), empty: read(0, "s", "mi", 0, "off") };
    });
    t.ok(ev.km.includes("1 h 0 min") && ev.hours.includes("1 h 30 min") && ev.minutes.includes("35 min"), "EV time to full respects duration units");
    t.ok(ev.km.includes("100 km") && ev.mi.includes("100 mi"), "EV range refreshes on a unit-only change");
    t.ok(/Unavailable/.test(ev.missing) && !/0%|Not plugged in/.test(ev.missing) && /0%/.test(ev.empty) && /Not plugged in/.test(ev.empty),
      "EV distinguishes missing readings from empty and unplugged");

    const media = await p.evaluate(async () => {
      let favorite = false;
      const uri = "apple_music://track/12345", entity = "media_player.display", ctl = "media_player.control";
      window.maApi = async (_, cmd) => {
        if (cmd === "music/favorites/add_item") favorite = true;
        if (cmd === "music/favorites/remove_item") favorite = false;
        return { uri, item_id: 12345, provider: "library", favorite };
      };
      window.maStreamPort = () => {}; window.maStreamUrl = () => false; window.yadashArt.init = () => null;
      const player = (id, state, duration, pos = 0, age = 0) => ({ entity_id: id, state, attributes: {
        media_title: "Song", media_content_id: uri, media_content_type: "music", media_duration: duration,
        media_position: pos, media_position_updated_at: new Date(Date.now() - age * 1000).toISOString(), supported_features: 2 } });
      const hass = (duration = 120) => ({ states: { [entity]: player(entity, "paused", duration) }, entities: {}, config: {}, locale: { language: "en" } });
      const make = (config, h) => {
        const c = document.createElement("advanced-media-card"); c.setConfig(config); document.body.append(c); c.hass = h; return c;
      };
      const a = make({ entity }, hass()), b = make({ entity }, hass());
      await new Promise(requestAnimationFrame);
      const pressed = c => c._fs.getAttribute("aria-pressed") === "true";
      await a._favToggle(); b.hass = hass();
      const added = favorite && pressed(a) && pressed(b);
      await b._favToggle();
      const removed = !favorite && !pressed(a) && !pressed(b);
      a.hass = hass(245);
      const max = a._rg.getAttribute("aria-valuemax"), text = a._rg.getAttribute("aria-valuetext");
      const h = hass(); h.states[entity] = player(entity, "playing", 180, 5); h.states[ctl] = player(ctl, "paused", 180, 30, 30);
      const split = make({ entity, ctl }, h);
      return { added, removed, max, text, pos: split._rg.getAttribute("aria-valuenow") };
    });
    t.ok(media.added && media.removed, "both media cards follow successful favorite changes");
    t.ok(media.max === "245" && media.text === "0:00 of 4:05", "seek duration updates while position stays at zero");
    t.ok(media.pos === "30", "paused seek target does not gain elapsed time", media.pos);
  } finally { await p.close(); }
} };
