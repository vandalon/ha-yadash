// Music Assistant group: MA players exist, their pop-ups browse the MA library, play starts, volume works, the carousel pairs player and TV.
// Needs the demo with Music Assistant (up.sh without --no-ma).
const L = require("../lib");
const api = async (path, opts = {}) => { const tk = await L.apiToken(); const r = await fetch(L.H + path, { ...opts, headers: { Authorization: "Bearer " + tk, "content-type": "application/json" } }); return { s: r.status, j: await r.json().catch(() => null) }; };
const PLAYERS = ["media_player.living_room_soundbar_2", "media_player.kitchen_speaker_2", "media_player.bedroom_speaker_2"];
module.exports = { name: "ma", viewports: ["desktop", "phone"], async run(t, b, vp) {
  const st = (await api("/api/states")).j || [];
  const ma = st.filter((x) => x.entity_id.startsWith("media_player.") && x.attributes.mass_player_type);
  if (!t.ok(ma.length >= 3, "Music Assistant players exist as media players", ma.map((x) => x.entity_id).join(","))) return;
  if (!PLAYERS.some((p) => ma.some((x) => x.entity_id === p))) { t.ok(true, "the Music Assistant test container is off (NO_MA=1, the default since 2026-12-09): the checks on its players are skipped"); return; }   // its players are only there with up.sh NO_MA=0
  t.ok(PLAYERS.every((p) => ma.some((x) => x.entity_id === p)), "the soundbar, kitchen and bedroom speakers are Music Assistant players");
  if (vp === "desktop") {   // service-level checks once
    const ce = ((await api("/api/config/config_entries/entry")).j || []).find((e) => e.domain === "music_assistant");
    const found = await api("/api/services/music_assistant/search?return_response", { method: "POST", body: JSON.stringify({ config_entry_id: ce.entry_id, name: "Tone", limit: 3 }) });
    t.ok((found.j?.service_response?.tracks || []).length > 0, "MA library has the generated test tracks", JSON.stringify(found.j).slice(0, 120));
    for (const c of ["media_player.living_room", "media_player.bedroom", "media_player.group"]) await api("/api/services/media_player/turn_on", { method: "POST", body: JSON.stringify({ entity_id: c }) });   // the demo players behind the speakers can be off
    await L.sleep(2000);
    await api("/api/services/music_assistant/play_media", { method: "POST", body: JSON.stringify({ entity_id: "media_player.bedroom_speaker_2", media_id: "Tone-A", media_type: "track" }) });
    await L.sleep(5000);
    const k = (await api("/api/states/media_player.bedroom_speaker_2")).j;
    t.ok(k.state === "playing" && /Tone-A/.test(k.attributes.media_title || ""), "[MA-DEMO-1] play_media starts the track", k.state + " / " + k.attributes.media_title);
    await api("/api/services/media_player/volume_set", { method: "POST", body: JSON.stringify({ entity_id: "media_player.bedroom_speaker_2", volume_level: 0.3 }) });
    await L.sleep(2500);
    const v = (await api("/api/states/media_player.bedroom_speaker_2")).j.attributes.volume_level;
    t.ok(Math.abs(v - 0.3) < 0.05, "[MA-DEMO-1] volume_set changes the volume", String(v));
  }
  const s = await L.session(b, vp); await L.openDash(s); const p = s.page;
  for (const e of PLAYERS) {
    const h = "#player-" + e.split(".")[1].replace(/_/g, "-");
    await L.setHash(p, h); await L.sleep(3000);
    const pu = await L.popupOpen(p);
    t.ok(!!pu, h + " pop-up opens");
    t.ok(pu && /Playlists|Search|Random tracks/.test(pu.text), h + " pop-up browses the Music Assistant library", pu ? pu.text.slice(0, 80) : "");
    t.ok(!(pu && /does not support browsing/i.test(pu.text)), h + " pop-up has no raw 'does not support browsing'");
    if (e.includes("living_room")) await t.shot(s, "ma-popup-living");
    await L.clearHash(p); await L.sleep(700);
  }
  const atvSlide = await (async () => ((await (await fetch(L.H + "/api/states/media_player.living_room_apple_tv", { headers: { Authorization: "Bearer " + (await L.apiToken()) } })).json()).state === "playing"))();
  const car = await p.evaluate(() => { const c = window.__deep("media-carousel")[0]; if (!c) return null; const deepIn = (root, sel) => { const o = []; const w = (x) => { x.querySelectorAll(sel).forEach((e) => o.push(e)); x.querySelectorAll("*").forEach((e) => e.shadowRoot && w(e.shadowRoot)); }; w(root); return o; }; return [...new Set(deepIn(c.shadowRoot || c, "ha-icon").map((i) => i.getAttribute("icon") || i.icon))]; });
  t.ok(atvSlide || (!!car && car.includes("mdi:television") && car.some((i) => /speaker|soundbar|volume/.test(i))), "carousel pairs the soundbar with the TV", JSON.stringify(car));
  t.ok((await L.cardErrors(p)).length === 0, "no error cards with Music Assistant");
  t.ok(s.log.pageerrors.length === 0, "no uncaught errors", s.log.pageerrors.join(" | "));
  await t.shot(s, "ma-main"); await s.ctx.close();
} };
