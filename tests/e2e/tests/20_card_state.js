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

    const net = await p.evaluate(async () => {
      const card = document.createElement("yadash-graph-card");
      const imp = "sensor.grid_import", exp = "sensor.grid_export";
      const state = value => ({ state: value, attributes: { unit_of_measurement: "W" } });
      let offline = true;
      card.setConfig({ source: "history", series: [{ entity: imp, minus: exp }] });
      card.hass = { states: { [imp]: state("100"), [exp]: state("25") }, async callWS(req) {
        const id = req.entity_ids[0];
        if (id === exp && offline) throw new Error("Export history unavailable");
        return { [id]: [{ lu: Date.parse(req.start_time) / 1000, s: id === exp ? "25" : "100" }] };
      } };
      await card._load();
      const gap = card._data.vals[0].every(v => v == null);
      offline = false;
      await card._load();
      return { gap, recovered: card._data.vals[0].some(v => v === 75) };
    });
    t.ok(net.gap && net.recovered, "net history shows a gap until export history recovers", JSON.stringify(net));

    const disjoint = await p.evaluate(async () => {
      const c = document.createElement("yadash-graph-card");
      const imp = "sensor.disjoint_import", exp = "sensor.disjoint_export";
      const attr = { unit_of_measurement: "W" };
      c.setConfig({ source: "history", hours: 2, step: 60, series: [{ entity: imp, minus: exp }] });
      c.hass = { states: { [imp]: { attributes: attr, state: "unavailable" }, [exp]: { attributes: attr, state: "unavailable" } },
        async callWS(req) {
          const id = req.entity_ids[0], hour = Math.ceil(Date.parse(req.start_time) / 3600000) * 3600;
          return { [id]: id === imp ? [{ lu: hour, s: "500" }, { lu: hour + 1800, s: "unavailable" }]
            : [{ lu: hour + 1800, s: "100" }] };
        },
      };
      await c._load();
      return c._data.vals[0].every(v => v == null);
    });
    t.ok(disjoint, "net power does not combine readings from disjoint intervals");

    const master = await p.evaluate(async () => {
      const c = document.createElement("yadash-master-card"), calls = [];
      let reads = 0;
      const h = { states: { "switch.a": { state: "unavailable" }, "switch.b": { state: "unknown" }, "sensor.w": { state: "80", attributes: { unit_of_measurement: "W" } } },
        callService: (_, service, data) => calls.push([service, ...data.entity_id]),
        callWS: async req => {
          reads++;
          return { "sensor.w": [{ s: "80", lu: Date.parse(req.start_time) / 1000 }] };
        } };
      c.setConfig({ entities: ["switch.a"], power: ["sensor.w"] }); c.hass = h; document.body.append(c);
      const q = sel => c.shadowRoot.querySelector(sel), path = () => q("path").getAttribute("d");
      const end = performance.now() + 3000;
      while (!path() && performance.now() < end) await new Promise(requestAnimationFrame);
      const drawn = !!path();
      const now = Date.now, later = now() + 300001;
      try {
        Date.now = () => later;
        c.hass = h;
        const until = performance.now() + 3000;
        while (reads < 2 && performance.now() < until) await new Promise(requestAnimationFrame);
      } finally { Date.now = now; }
      const refreshed = reads === 2;
      c.setConfig({ entities: ["switch.a"] });
      const cleared = drawn && !path(), label = q(".s").textContent;
      c.setConfig({ entities: ["switch.a", "switch.b"] });
      const sw = q("ha-switch"), disabled = sw.disabled;
      sw.click();
      h.states["switch.b"] = { state: "off" }; c.hass = h;
      sw.click();
      c.remove();
      return { label, disabled, calls, cleared, refreshed };
    });
    t.ok(master.cleared, "removing the power source clears a drawn master graph");
    t.ok(master.refreshed, "master reloads history with the same power reading");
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

    const meter = await p.evaluate(() => {
      const card = document.createElement("yadash-ev-card"), charger_meter = "sensor.yadash_ev_meter_car";
      const battery = "sensor.ev_battery", charging = "binary_sensor.ev_charging", plug = "binary_sensor.ev_plug";
      const s = (state, attributes = {}) => ({ state, attributes });
      const states = { [battery]: s("55"), [plug]: s("on") };
      card.setConfig({ battery, charging, charger_meter, plug });
      document.body.append(card);
      const read = (status, watts, car) => {
        states[charging] = s(car);
        if (status) states[charger_meter] = s(status, watts == null ? {} : { watts });
        else delete states[charger_meter];
        card.hass = { states };
        const root = card.shadowRoot;
        return { status: root.querySelector(".info .s").textContent, text: root.querySelector("ha-card").innerText };
      };
      const result = {
        standby: read("off", 2.8, "off"), switchOffHigh: read("off", 2200, "on"),
        switchOnNoMeterCarOff: read("unknown", null, "off"), switchOnNoMeterCarOn: read("unknown", null, "on"),
        switchOnlyOff: read("off", null, "on"),
        meterHigh: read("charging", 100, "off"), meterLow: read("off", 8, "on"),
        missing: read(null, null, "on"), unknown: read("unknown", null, "on"), unavailable: read("unavailable", null, "off"),
      };
      card.remove();
      return result;
    });
    t.ok(meter.standby.status === "Not charging" && meter.standby.text.includes("Charger input · 2.8 W"),
      "EV shows measured standby draw without charging when the linked switch is on");
    t.ok(meter.switchOffHigh.status === "Not charging" && meter.switchOffHigh.text.includes("Charger input · 2.2 kW"),
      "EV shows stopped and the measured high draw when the linked switch is off");
    t.ok(meter.switchOnNoMeterCarOff.status === "Plugged in" && meter.switchOnNoMeterCarOn.status === "Charging"
      && meter.switchOnlyOff.status === "Not charging" && !meter.switchOnlyOff.text.includes("Charger input"),
      "EV falls back to the car with the switch on and no meter, and respects switch-off without a meter");
    t.ok(meter.meterHigh.status === "Charging" && meter.meterHigh.text.includes("Charger input · 100 W")
      && meter.meterLow.status === "Not charging" && meter.meterLow.text.includes("Charger input · 8 W"),
      "EV uses high and low meter decisions without a valid switch");
    t.ok(meter.missing.status === "Charging" && meter.unknown.status === "Charging" && meter.unavailable.status === "Plugged in"
      && !meter.missing.text.includes("Charger input"), "EV falls back to the car when charger evidence is missing or unavailable");

    const lateRange = await p.evaluate(() => {
      const c = document.createElement("yadash-ev-card"), battery = "sensor.ev_battery", range = "sensor.ev_range";
      const entities = { [battery]: { device_id: "car" }, [range]: { device_id: "car" } };
      const states = { [battery]: { state: "55", attributes: { unit_of_measurement: "%" } } };
      c.setConfig({ battery });
      c.hass = { entities, states };
      c.hass = { entities, states: { ...states, [range]: { state: "100", attributes: { device_class: "distance", unit_of_measurement: "km" } } } };
      return c.shadowRoot.textContent.includes("100 km");
    });
    t.ok(lateRange, "EV detects a range sensor that comes online after the registry loads");

    const media = await p.evaluate(async () => {
      let favorite = false;
      const uri = "apple_music://track/12345", entity = "media_player.display", ctl = "media_player.control";
      const connection = { async sendMessagePromise({ type, command, args }) {
        if (type === "yadash/ma_stream") return { port: 8097 };
        if (type !== "yadash/ma_api") throw new Error("Unexpected Music Assistant request: " + type);
        if (command === "music/favorites/add_item" && args.item === uri) favorite = true;
        if (command === "music/favorites/remove_item" && args.media_type === "track" && args.library_item_id === 12345) favorite = false;
        return { content: { uri: command === "music/item_by_uri" ? args.uri : uri, item_id: 12345, provider: "library", favorite } };
      } };
      window.yadashArt.init = () => null;
      const player = (id, state, duration, pos = 0, age = 0) => ({ entity_id: id, state, attributes: {
        media_title: "Song", media_content_id: uri, media_content_type: "music", media_duration: duration,
        media_position: pos, media_position_updated_at: new Date(Date.now() - age * 1000).toISOString(), supported_features: 2 } });
      const hass = (duration = 120) => ({ connection, states: { [entity]: player(entity, "paused", duration) }, entities: {}, config: {}, locale: { language: "en" } });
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
      const pos = split._rg.getAttribute("aria-valuenow");
      const time = h.states[ctl].attributes.media_position_updated_at;
      split._hold = { f: .8, t: Date.now(), u: time, item: split._seekItem() };
      const next = { ...h.states[ctl], attributes: { ...h.states[ctl].attributes, media_title: "Another song", media_position: 5 } };
      split.hass = { ...h, states: { ...h.states, [ctl]: next } };
      const ma = "media_player.ma_speaker", sonos = "media_player.speaker";
      const stream = (track, maPos, sonosPos) => {
        const maState = player(ma, "playing", 180, maPos), sonosState = player(sonos, "playing", 180, sonosPos);
        Object.assign(maState.attributes, { media_content_id: track, active_queue: "queue" });
        sonosState.attributes.media_content_id = "http://127.0.0.1:8097/test-stream";
        return { ...hass(), states: { [ma]: maState, [sonos]: sonosState },
          entities: { [ma]: { platform: "music_assistant" }, [sonos]: { platform: "sonos" } } };
      };
      const firstUri = "library://track/10", nextUri = "library://track/11";
      const compact = make({ entity: ma, skip: sonos, ps: sonos, nobg: true }, stream(firstUri, 37, 37));
      await new Promise(requestAnimationFrame);
      const firstFavorite = compact._fav?.item;
      compact.hass = stream(firstUri, 37, 1);   // Sonos has moved on, with the same title, while MA still has the old URI.
      const hiddenDuringSkip = !compact._fs.classList.contains("on");
      compact.hass = stream(nextUri, 1, 1);
      await new Promise(requestAnimationFrame);
      const compactFavorites = firstFavorite === firstUri && hiddenDuringSkip && compact._fav?.item === nextUri;
      return { added, removed, max, text, pos, next: split._rg.getAttribute("aria-valuenow"), compactFavorites };
    });
    t.ok(media.added && media.removed, "both media cards follow successful favorite changes");
    t.ok(media.compactFavorites, "compact media card follows the paired MA stream and hides the old favorite during a same-title skip");
    t.ok(media.max === "245" && media.text === "0:00 of 4:05", "seek duration updates while position stays at zero");
    t.ok(media.pos === "30", "paused seek target does not gain elapsed time", media.pos);
    t.ok(media.next === "5", "seek hold clears when a new track has the same position timestamp", media.next);
  } finally { await p.close(); }
} };
