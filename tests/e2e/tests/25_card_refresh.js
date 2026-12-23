// Card lifecycle regressions with a synthetic HA connection and no device calls.
const path = require("node:path");
const fs = require("node:fs");
const root = path.resolve(__dirname, "../../../custom_components/yadash");

async function fixture(browser, scripts, run) {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  try {
    await page.route("**/*", route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" })
      : route.abort());
    await page.goto("http://yadash.test/");
    for (const [folder, name] of scripts) {
      await page.addScriptTag({ path: path.join(root, ...(folder ? ["cards", folder] : []), "frontend", name + ".js") });
    }
    const result = await run(page);
    if (errors.length) throw new Error(errors.join("; "));
    return result;
  } finally { await page.close(); }
}

module.exports = { name: "card-refresh", viewports: ["desktop"], async run(t, browser) {
  const mhi = await fixture(browser, [["mhi_ac_card", "mhi-ac-card"]], page => page.evaluate(() => {
    const card = document.createElement("mhi-ac-card"), entity = "climate.living";
    card.setConfig({ climate: entity, prefix: "living" });
    document.body.append(card);
    const empty = { states: {} }, ready = { states: {
      [entity]: { state: "cool", attributes: { current_temperature: 22, temperature: 20 } },
      "sensor.living_outdoor_temperature": { state: "25" },
    } };
    card.hass = empty;
    const missing = card.shadowRoot.textContent.includes("Unknown entity");
    card.hass = ready;
    const first = card.shadowRoot.querySelector("#cur").textContent;
    card.hass = empty; card.hass = ready;
    return missing && first === "22.0" && card.shadowRoot.querySelector("#tg").textContent === "20.0" &&
      card.shadowRoot.querySelector("#foot").textContent.includes("25.0");
  }));
  t.ok(mhi, "MHI controls and footer return when a missing climate entity reappears");

  const vacuum = await fixture(browser, [["vacuum_tools", "vacuum-rooms"]], page => page.evaluate(async () => {
    const popup = document.createElement("popup-card"), card = document.createElement("vacuum-rooms");
    popup._c = { hash: "#clean" }; popup._open = true; popup.append(card); document.body.append(popup);
    card.setConfig({ entity: "vacuum.test", map_entity: "select.map", floors: true });
    const data = (id, name) => ({ id, name, group: "Down" });
    let segments = [data(1, "Kitchen"), data(2, "Hall"), { id: 3, name: "Bedroom", group: "Up" }];
    let reads = 0, rejectMap;
    card.hass = {
      states: { "select.map": { state: "Down", attributes: { options: ["Down", "Up"] } } },
      async callWS() {
        reads++;
        return { segments, options: { vacuum: { area_mapping: { kitchen: [1], hall: [2], bedroom: [3], office: [4] } } } };
      },
      callService() { return new Promise((_, reject) => { rejectMap = reject; }); },
    };
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    await settle();
    const r = card.shadowRoot;
    r.querySelector('[data-a="hall"]').click();
    let notice;
    card.addEventListener("hass-notification", e => { notice = e.detail.message; });
    r.querySelector('[data-o="Up"]').click();
    const pending = !!card._shield;
    rejectMap(new Error("Switch failed"));
    await settle();
    const rollback = pending && !card._shield && notice?.includes("switch") &&
      r.querySelector('[data-a="kitchen"]').classList.contains("on") && !r.querySelector('[data-a="hall"]').classList.contains("on");
    segments = [data(1, "Kitchen"), data(4, "Office")];
    window.dispatchEvent(new CustomEvent("popup-card-opened", { detail: { hash: "#clean" } }));
    await settle();
    const reopened = reads === 2 && r.querySelector('[data-a="office"]') &&
      !r.querySelector('[data-a="hall"]') && !r.querySelector('[data-a="office"]').classList.contains("on");
    r.querySelector('[data-o="Up"]').click();
    const locking = !!card._shield;
    popup._open = false;
    window.dispatchEvent(new CustomEvent("popup-card-closed", { detail: { hash: "#clean" } }));
    const closed = locking && !card._shield;
    rejectMap(new Error("Switch failed"));
    await settle();
    const staysClosed = closed && !card._shield;
    card.remove();
    popup._open = true; segments = [data(2, "Hall")]; popup.append(card);
    await settle();
    return { rollback, staysClosed, reopened: reopened && reads === 3 && !!r.querySelector('[data-a="hall"]') };
  }));
  t.ok(vacuum.rollback, "a rejected vacuum map switch promptly unlocks the popup and restores selection");
  t.ok(vacuum.staysClosed, "closing a vacuum popup removes its map-switch shield");
  t.ok(vacuum.reopened, "vacuum room mappings refresh on popup reopen and reconnect");

  const styles = await fixture(browser, [["card_styles", "card-styles"]], page => page.evaluate(async () => {
    customElements.define("test-styled-card", class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: "open" }).innerHTML = "<section>Label</section>";
        const original = new CSSStyleSheet(); original.replaceSync("section { display: block }");
        this.shadowRoot.adoptedStyleSheets = [original];
      }
      setConfig(c) { this.config = c; }
    });
    const el = document.createElement("test-styled-card"); document.body.append(el);
    const node = el.shadowRoot.querySelector("section"), [original] = el.shadowRoot.adoptedStyleSheets;
    el.setConfig({ styles: "section{color:rgb(255,0,0)}", style_vars: { old: { entity: "sensor.one" } } });
    el.hass = { states: { "sensor.one": { state: "one" } } };
    const initial = getComputedStyle(node).color === "rgb(255, 0, 0)" && el.style.getPropertyValue("--old") === "one";
    el.setConfig({ styles: "section{background-color:rgb(0,0,255)}", style_vars: { new: { entity: "sensor.one" } } });
    const replaced = getComputedStyle(node).color !== "rgb(255, 0, 0)" &&
      getComputedStyle(node).backgroundColor === "rgb(0, 0, 255)" && !el.style.getPropertyValue("--old") &&
      el.style.getPropertyValue("--new") === "one";
    el.setConfig({});
    return initial && replaced && !el.style.getPropertyValue("--new") &&
      el.shadowRoot.adoptedStyleSheets.length === 1 && el.shadowRoot.adoptedStyleSheets[0] === original;
  }));
  t.ok(styles, "editing and removing card styles clears old sheets and variables and keeps built-in styles");

  const narrow = await fixture(browser, [], async page => {
    const src = fs.readFileSync(path.join(root, "frontend/yadash-b-narrow.js"), "utf8");
    return page.evaluate(async src => {
      const watches = [];
      window.ResizeObserver = class {
        constructor() { this.targets = new Set(); watches.push(this); }
        observe(target) { this.targets.add(target); }
        unobserve(target) { this.targets.delete(target); }
        disconnect() { this.targets.clear(); }
      };
      customElements.define("bubble-card", class extends HTMLElement { setConfig(c) { this.config = c; } });
      const { start, stop } = await import(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
      const api = { listen: () => () => {} }, make = () => {
        const card = document.createElement("bubble-card");
        card.style.cssText = "width:180px;display:block";
        document.body.append(card); card.setConfig({ card_type: "climate" });
        return card;
      };
      const tick = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      start(api);
      const old = make(); await tick();
      const tracked = watches[0].targets.has(old);
      stop(); old.remove(); start(api);
      const current = make(); await tick();
      const restarted = watches[1].targets.has(current) && !watches[0].targets.size && current.hasAttribute("yadash-narrow");
      stop();
      return tracked && restarted && !current.hasAttribute("yadash-narrow");
    }, src);
  });
  t.ok(narrow, "Bubble narrow-card hooks attach to the current observer after a stop and restart");

  const alerts = await fixture(browser, [["alert_glance", "alert-glance"]], page => page.evaluate(async () => {
    const settle = () => new Promise(resolve => setTimeout(resolve, 0)), results = {};
    for (const tag of ["alert-glance", "alert-list"]) {
      const card = document.createElement(tag), subscriptions = [];
      const connect = () => ({
        subscribeMessage(callback, options) {
          const sub = { callback, options, closed: false };
          subscriptions.push(sub);
          return new Promise(resolve => { sub.finish = () => resolve(() => { sub.closed = true; }); });
        },
      });
      const list = tag === "alert-list";
      const result = n => ({ result: list ? [{ k: "offline", n }] : { offline: Number(n) } });
      const read = () => list ? card.shadowRoot.querySelector("#l").textContent : card.shadowRoot.querySelector(".i").textContent;
      const hass = { states: { "sensor.alerts": { attributes: { items: [{ k: "offline", n: "Entity mode" }] } } }, connection: connect() };
      card.setConfig({ template: "old" }); document.body.append(card); card.hass = hass;
      card.setConfig({ template: "new" });
      subscriptions[1].callback(result(254)); subscriptions[0].callback(result(253)); subscriptions[0].finish();
      await settle();
      const config = subscriptions[0].closed && read().includes("254") && !read().includes("253");
      card.hass = { ...hass, connection: connect() };
      subscriptions[2].callback(result(252)); subscriptions[1].callback(result(251)); subscriptions[1].finish();
      await settle();
      const connection = subscriptions[1].closed && read().includes("252") && !read().includes("251");
      card.setConfig(list ? { entities: ["sensor.alerts"] } : { errors: "sensor.alerts" });
      const entityMode = !read().includes("252") && (!list || read().includes("Entity mode"));
      subscriptions[2].callback(result(250)); subscriptions[2].finish();
      await settle();
      results[tag] = config && connection && entityMode && subscriptions[2].closed && !read().includes("250");
      card.remove();
    }
    return results;
  }));
  t.ok(alerts["alert-glance"], "alert counters unsubscribe and ignore old template results after reconfiguration");
  t.ok(alerts["alert-list"], "alert lists unsubscribe and ignore old template results after reconfiguration");

  const display = await fixture(browser, [[null, "yadash-ev-card"], [null, "yadash-vacuum-card"]], page => page.evaluate(() => {
    const name = "Car <East> & West";
    const vacuum = document.createElement("yadash-vacuum-card");
    vacuum.setConfig({entity:"vacuum.test"});
    vacuum.hass = {states:{"vacuum.test":{state:"idle", attributes:{friendly_name:name, supported_features:32, fan_speed_list:['Quiet "A" & B']}}}};
    const ev = document.createElement("yadash-ev-card");
    ev.setConfig({battery:"sensor.car_battery", range:"sensor.range"});
    ev.hass = {states:{"sensor.car_battery":{state:"58", attributes:{friendly_name:name}}, "sensor.range":{state:"260",attributes:{unit_of_measurement:"km & mi"}}}};
    return vacuum.shadowRoot.querySelector(".n").textContent === name &&
      vacuum.shadowRoot.querySelector("[data-fan]").dataset.fan === 'Quiet "A" & B' &&
      ev.shadowRoot.querySelector(".n").textContent === name &&
      ev.shadowRoot.querySelector(".r").textContent.includes("km & mi");
  }));
  t.ok(display, "EV and vacuum labels preserve punctuation as text and fan speed values");

  const alertStates = await fixture(browser, [["alert_glance", "alert-glance"]], page => page.evaluate(() => {
    const list = document.createElement("alert-list"), glance = document.createElement("alert-glance");
    list.setConfig({entities:["sensor.errors", "sensor.warnings"]});
    glance.setConfig({errors:"sensor.errors",warnings:"sensor.warnings"});
    const errors = {state:"0",attributes:{items:[]}};
    list.hass = glance.hass = {states:{"sensor.errors":errors}};
    const unavailable = list.shadowRoot.textContent.includes("Some alert data is unavailable") &&
      glance.shadowRoot.querySelector(".i").textContent.endsWith("–");
    list.hass = glance.hass = {states:{"sensor.errors":errors, "sensor.warnings":{...errors}}};
    return unavailable && list.shadowRoot.textContent.includes("All OK") && glance.shadowRoot.querySelector(".i").textContent === "0000";
  }));
  t.ok(alertStates, "alert cards distinguish missing sensor data from zero alerts");

  const weather = await fixture(browser, [["weather_cards", "weather-panel"], ["weather_cards", "weather-chart-card"]], page => page.evaluate(async () => {
    const handlers = [], connection = {
      subscribeMessage(fn, msg) {
        const sub = { fn, msg, removed: false }; handlers.push(sub);
        return Promise.resolve(() => { sub.removed = true; });
      },
    };
    const a = "weather.home", b = "weather.office";
    const state = (visibility, clouds, features) => ({ state: "sunny", attributes: {
      supported_features: features, visibility, cloud_coverage: clouds, temperature: 21,
    } });
    const h = { states: { [a]: state(4, 25, 1), [b]: state(2, 10, 2) },
      config: { unit_system: { temperature: "°C", length: "km" } }, connection, language: "en" };
    const panel = document.createElement("weather-panel"), chart = document.createElement("weather-chart-card");
    panel.setConfig({ entity: a }); chart.setConfig({ entity: a });
    document.body.append(panel, chart); panel.hass = h; chart.hass = h;
    const attrs = () => panel.shadowRoot.querySelector(".at").textContent;
    const initial = attrs().includes("4 km") && attrs().includes("25%");
    panel.hass = { ...h, states: { ...h.states, [a]: state(8, 75, 1) } };
    const updated = initial && attrs().includes("8 km") && attrs().includes("75%");
    const forecast = temperature => ({ forecast: [{ datetime: "2026-12-22T13:00:00Z", temperature, condition: "sunny", precipitation: 0 }] });
    handlers[1].fn(forecast(15));
    await chart.updateComplete;
    const firstValue = chart.forecastChart?.data.datasets[0].data[0], drawn = firstValue === 15;
    chart.setConfig({ entity: b });
    handlers[1].fn(forecast(99)); handlers[2].fn(forecast(12));
    await chart.updateComplete;
    const nextValue = chart.forecastChart?.data.datasets[0].data[0], removed = handlers[1].removed;
    const current = removed && handlers[2].msg.entity_id === b && handlers[2].msg.forecast_type === "hourly" &&
      chart.forecastChart?.data.datasets[0].data[0] === 12;
    chart.remove(); await Promise.resolve();
    return { updated, chart: drawn && current && handlers[2].removed && !chart.forecastChart,
      firstValue, nextValue, removed, disconnected: handlers[2].removed, nextSubscription: handlers[2].msg };
  }));
  t.ok(weather.updated, "weather panel refreshes visibility and cloud cover when other values are unchanged");
  t.ok(weather.chart, "weather chart uses modern forecasts and replaces the subscription and chart when the entity changes", JSON.stringify(weather));
  const sonos = await fixture(browser, [["sonos_cards", "advanced-media-card"], ["sonos_cards", "sonos-favorites"]], page => page.evaluate(async () => {
    const defer = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
    const flush = () => new Promise(resolve => setTimeout(resolve, 0));
    const browses = [], requests = [], services = [];
    let accepted = {}, conflicts = 0, pendingWrite;
    const delayedBrowse = defer(), delayedSearch = defer();
    const old = "media_player.old", current = "media_player.current", entity = "media_player.fixture";
    const favorite = name => ({ can_play: true, title: name, media_content_id: name, media_content_type: "music" });
    const connection = { async sendMessagePromise(msg) {
      requests.push(msg);
      if (msg.type === "frontend/get_user_data") return { value: structuredClone(accepted) };
      if (msg.type === "sonos_cards/save_preferences") {
        if (pendingWrite) { const wait = pendingWrite; pendingWrite = null; await wait.promise; }
        if (JSON.stringify(msg.before) !== JSON.stringify(accepted)) {
          conflicts++;
          return { saved: false, value: structuredClone(accepted) };
        }
        accepted = structuredClone(msg.value);
        return { saved: true };
      }
      if (msg.type === "media_player/browse_media") {
        browses.push(msg.entity_id);
        if (!msg.media_content_type) {
          if (msg.entity_id === old) return delayedBrowse.promise;
          return { children: [{ media_content_id: "p", media_content_type: "playlists", title: "Playlists" }] };
        }
        return { children: [favorite(msg.entity_id === current ? "Current list" : "Obsolete list")] };
      }
      if (msg.command === "music/search") return delayedSearch.promise;
      return { content: [] };
    } };
    let radioFetches = 0;
    window.fetch = async () => {
      if (++radioFetches === 1) throw new Error("Offline");
      return { ok: true, json: async () => ({ stations: [{ name: "Fixture Radio", streamUrl: "https://radio.test/station" }] }) };
    };
    const radio = window.__radioDB;
    const empty = await radio.load(), stations = await radio.load();
    const retry = !empty.length && stations[0]?.name === "Fixture Radio" && radioFetches === 2;
    await radio.load();
    const radioCached = retry && radioFetches === 2;

    const card = document.createElement("sonos-favorites");
    card.setConfig({ entity: old, mass: false }); document.body.append(card);
    const playing = id => ({ state: "playing", attributes: {
      group_members: [entity], media_content_id: "x-sonos:song%253A" + id, media_title: "Song " + id, queue_size: 1,
    } });
    const h = {
      user: { id: "fixture-user" }, states: { [entity]: playing("101") }, connection,
      async callService(domain, service, data) { services.push(data); },
    };
    card.hass = h;
    card.setConfig({ entity: current, mass: false });
    await flush();
    delayedBrowse.resolve({ children: [{ media_content_id: "p", media_content_type: "playlists", title: "Playlists" }] });
    await flush();
    const grid = card.shadowRoot.querySelector(".g")?.textContent || "";
    const reconfigured = grid.includes("Current list") && !grid.includes("Obsolete list") &&
      browses.filter(e => e === old).length === 1;

    card.setConfig({ entity: current, mass: false, mass_entry: "music-secondary", sonos_entity: entity });
    await card._ma("providers");
    const server = requests.find(r => r.command === "providers")?.entry_id === "music-secondary";

    card._sv = "all"; card._st = "track"; card._q = "old";
    const searching = card._doSearch();
    await flush();
    const loading = card._sl;
    card._q = ""; await card._doSearch();
    delayedSearch.resolve({ content: { tracks: [{ name: "Old" }] } });
    await searching;
    const cleared = loading && !card._sl && !card._sr && card._se === "";

    // Simulate another tab saving while this tab's request is in flight.
    const prefs = window.__sfStore, gate = pendingWrite = defer();
    prefs.set("hist", history => [...(history || []), "local"]);
    const pushing = prefs._push();
    await flush();
    accepted = { list: "Radio", hist: ["remote"] };
    prefs.set("prefs", { st: "track" });
    gate.resolve(); await pushing;
    await prefs._push();
    const preferences = conflicts === 1 && accepted.list === "Radio" &&
      accepted.hist.join() === "remote,local" && accepted.prefs.st === "track";

    // The first station song starts. Another player takes over while the next batch is pending.
    let lookups = 0;
    const lateTracks = defer(), row = id => ({ item_id: id });
    card._foreign = async () => new Set();
    card._ma = async (command) => {
      if (command === "music/playlists/playlist_tracks") return ++lookups === 1 ? [row("111"), row("112")] : lateTracks.promise;
      return [];
    };
    await card._station(entity, { media_content_id: "apple_music://playlist/ra.fixture" });
    await flush();
    const stationStarted = services.length === 2 && services[0].media_content_id.endsWith("/111") && services[1].enqueue === "add";
    card.hass = { ...h, states: { [entity]: playing("999") } };
    lateTracks.resolve([row("113")]); await flush();
    const station = stationStarted && lookups === 2 && services.length === 2;

    // Artist playback also stops appending after a new track takes over.
    const firstAdd = defer(), artistCalls = [];
    card.hass = { ...h, states: { [entity]: playing("444") },
      callService(domain, service, data) {
        artistCalls.push(data);
        return artistCalls.length === 2 ? firstAdd.promise : Promise.resolve();
      },
    };
    card._ma = async command => command === "music/artists/artist_tracks"
      ? ["201", "202", "203"].map(id => ({ provider_mappings: [{ provider_domain: "apple_music", item_id: id }] }))
      : { provider_mappings: [] };
    await card._native(entity, { media_content_id: "apple_music://artist/123" });
    await flush();
    card.hass = { ...h, states: { [entity]: playing("999") } };
    firstAdd.resolve(); await flush();
    const artist = artistCalls.length === 2 && artistCalls[0].media_content_id.endsWith("/201") &&
      artistCalls[1].media_content_id.endsWith("/202") && artistCalls[1].enqueue === "add";
    return { reconfigured, server, cleared, preferences, station, artist, radioCached };
  }));
  t.ok(sonos.reconfigured, "Sonos Favorites loads the newly configured player and ignores the old browse result");
  t.ok(sonos.server, "Sonos Favorites sends its selected Music Assistant server even when the media card loads first");
  t.ok(sonos.cleared, "clearing Sonos search during a request removes the spinner and keeps old results hidden");
  t.ok(sonos.preferences, "Sonos preferences retry a write conflict and merge pending local edits with remote edits");
  t.ok(sonos.station, "Apple Music station stops appending when Sonos starts different playback");
  t.ok(sonos.artist, "Apple Music artist stops appending when Sonos starts different playback");
  t.ok(sonos.radioCached, "the radio directory retries a failed request and caches a successful response");
} };
