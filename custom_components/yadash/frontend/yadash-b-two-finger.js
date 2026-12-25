/* YADASH behaviour "two-finger volume dial" (loaded by yadash-behaviour.js when the Two-finger volume dial switch is on; on by default).
   Two fingers far apart, turned like a knob = the volume of the player you are looking at: the player card visible on screen
   (inside an open room pop-up first), else the open room's dial player, else the Home dial player (both from the options:
   automatic = the room's / Home's main carousel player; a room can switch the dial off). The turn for 0-100 % is an option.
   Two fingers close together, moved up or down = the brightness of the light card on screen (or the room's biggest light group).
   Side effect while it is on: such two-finger touches no longer pinch-zoom or scroll. With no player or light to control, and on maps,
   the touch is left alone (pinch-zoom keeps working). */
let offs = [];
export function start(api) {
  const GLASS_RIM = '<div style="position:absolute;inset:0;border-radius:inherit;padding:1px;pointer-events:none;z-index:2;background:linear-gradient(90deg,rgba(255,255,255,.03) 0%,rgba(255,255,255,.08) 7%,rgba(255,255,255,.22) 20%,rgba(255,255,255,.22) 80%,rgba(255,255,255,.08) 93%,rgba(255,255,255,.03) 100%);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude"></div>';   // glass look (same as the dashboard cards): milky fill + a light rim along top and bottom that fades into the corners
  const DEADZONE = 8;      // degrees before the gesture counts as a turn
  const DIAL = () => api.flags().dial || {};   // generated from the options: { home, turn, rooms: { "#room-x": player | false } }
  const FULL = () => Math.max(45, Number(DIAL().turn) || 180);   // degrees of turning for 0-100 %
  const hass = api.hass;

  // The player the dial turns: the player card visible on screen (an open room pop-up first), else the open room's dial player, else Home's.
  const CARDS = ["advanced-media-card", "mushroom-media-player-card", "mushroom-template-card", "sonos-radio-banner", "sonos-favorites", "tv-remote-card", "tv-touchpad", "mushroom-light-card", "bubble-card"];   // cards that carry a media player (room pop-ups, Home view, remotes)
  const areaLight = rid => {
    const h = hass(); let best = null, n = -1;
    for (const [id, e] of Object.entries(h.entities || {})) {
      if (!id.startsWith("light.") || !h.states[id]) continue;
      if ((e.area_id || h.devices?.[e.device_id]?.area_id) !== rid) continue;
      const m = (h.states[id].attributes.entity_id || []).length;
      if (m > n) { n = m; best = id; }
    }
    return best;
  };
  const shownEntity = (pre = "media_player.") => {
    const found = [], pops = [];
    const inPop = el => { for (let n = el; n; n = n.parentNode || n.host) if (pops.includes(n)) return true; return false; };
    const walk = root => {
      for (const el of root.querySelectorAll("*")) {
        const t = el.localName;
        if (t === "popup-card" && location.hash && (el._config || el.config || {}).hash === location.hash) pops.push(el);
        if (CARDS.includes(t)) {
          const r = el.getBoundingClientRect();
          if (r.width > 40 && r.height > 40 && r.bottom > 0 && r.top < innerHeight) {
            const c = el._config || el.config || el._c || {};
            const id = t === "tv-touchpad" ? (c.tv || c.atv_player) : c.entity;
            if (typeof id === "string" && id.startsWith(pre)) found.push({ id, top: r.top, el });
          }
        }
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    try { walk(document); } catch (e) { return null; }
    const inside = found.filter(f => inPop(f.el));   // a room pop-up is open: its own player wins over the Home cards behind it
    if (pre === "light.") {   // room pop-up without a light card inside: the room's biggest light group (by area)
      if (!inside.length && /^#room-/.test(location.hash)) {
        const l = areaLight(decodeURIComponent(location.hash.slice(1)).replace(/^room-/, "").replace(/-/g, "_"));
        if (l) return l;
      }
      if (!inside.length && location.hash && !/^#room-/.test(location.hash)) {   // another pop-up (a remote, a player) without a light card: the lights of its player's room, else this device's room (owner 2026-12-11: brightness did nothing with a remote open)
        const h = hass(), p = shownEntity("media_player."), e = p && h.entities?.[p], rid = e && (e.area_id || h.devices?.[e.device_id]?.area_id);
        const L = DIAL().location, nm = L && h.states[L.entity] && h.states[L.entity].state, rid2 = nm && (L.areas || {})[nm];
        const l = (rid && areaLight(rid)) || (rid2 && areaLight(rid2)); if (l) return l;
      }
      if (!found.length && !location.hash) {   // Home without a light card on screen: this device's room (device location), its biggest light group
        const L = DIAL().location, st = hass() && hass().states, nm = L && st && st[L.entity] && st[L.entity].state, rid = nm && (L.areas || {})[nm];
        const l = rid && areaLight(rid); if (l) return l;
      }
    } else if (/^#room-/.test(location.hash) && !inside.length) return null;   // a room pop-up without a player card: the room's dial player (targets)
    const use = inside.length ? inside : found;
    use.sort((x, y) => x.top - y.top);
    return use[0]?.id || null;
  };
  const autoVol = (st, a, own) => { const h = ((a && a.rx) || []).filter(r => { const s = st[r]; return s && !["off", "unavailable", "unknown", "standby"].includes(s.state) && a.src.includes(String(s.attributes.source || "").toLowerCase().replace(/[^0-9a-z]/g, "")); }); return h.length === 1 ? h[0] : own; };   // a TV on automatic: the one receiver of its room that is on with a TV / ARC source, else own
  const targets = () => {
    const st = hass() && hass().states; if (!st) return null;
    const D = DIAL(), rooms = D.rooms || {}, h = location.hash;
    const room = /^#room-/.test(h) ? h : null;
    if (room && rooms[room] === false) return null;   // the dial is off in this room: two fingers do what they normally do
    const vol = e => { const v = (D.volume || {})[e]; return autoVol(st, (D.auto || {})[e], v && st[v] ? v : e); };   // the player's Volume control (a TV on automatic: its receiver while that plays the TV's sound)
    const level = e => { const a = st[e].attributes || {}; return a.volume_level !== undefined && a.volume_level !== null && ((a.supported_features || 0) & 4) ? [e] : null; };   // no volume level (VOLUME_SET 4): no dial at all, no other player
    const shown = shownEntity(), id = shown && vol(shown);
    if (id && st[id]) return level(id);
    const p = (room && rooms[room]) || D.home, v = p && vol(p);
    return v && st[v] ? level(v) : null;
  };

  // HUD: a dial that turns with the hand, volume in the middle. Uses the top layer (popover) so pop-ups can't cover it.
  let hud, hudT;
  const N = 42, R = 60, C = 2 * Math.PI * R, ARC = C * 300 / 360;   // 300 degree track
  const build = () => {
    hud = document.createElement("div");
    hud.setAttribute("popover", "manual");
    hud.style.cssText = "position:fixed;inset:auto;margin:0;border:0;padding:0;pointer-events:none;background:none;color:#fff;overflow:visible;" +
      "font:600 14px system-ui;text-align:center;transition:opacity .25s;opacity:0";
    let st = ""; for (let i = 0; i < N; i++) st += '<line y1="-' + R + '" y2="-' + (R - 8) + '" stroke="#fff" stroke-opacity=".85" stroke-width="2.4" stroke-linecap="round" transform="rotate(' + i * 360 / N + ')"/>';
    hud.innerHTML = '<div id="n" style="position:absolute;left:50%;top:-24px;transform:translateX(-50%);white-space:nowrap;text-shadow:0 1px 4px #000"></div>' +
      '<svg viewBox="-70 -70 140 140" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible;filter:drop-shadow(0 0 3px rgba(0,0,0,.7))"><g id="g">' + st + '</g></svg>' +
      '<div id="v" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-shadow:0 1px 5px #000"></div>';
    document.body.appendChild(hud);
  };
  // the ring passes through both fingers: its diameter = finger distance, centred between them (updates live while pinching)
  const place = t => {
    if (!hud) build();
    const dx = t[1].clientX - t[0].clientX, dy = t[1].clientY - t[0].clientY;
    const size = Math.max(90, Math.hypot(dx, dy)) * 70 / R;
    const cx = (t[0].clientX + t[1].clientX) / 2, cy = (t[0].clientY + t[1].clientY) / 2;
    hud.style.width = hud.style.height = size + "px";
    hud.style.left = (cx - size / 2) + "px"; hud.style.top = (cy - size / 2) + "px";
    hud.querySelector("#v").style.fontSize = Math.round(Math.min(40, size * 0.17)) + "px";
    hud.querySelector("#n").style.display = size >= 150 ? "" : "none";
  };
  // light: a vertical slider (track + warm fill) centred where the fingers landed
  let lh, lhT, bd;   // bd: full-screen blur behind the slider
  const showBlur = (dim, px) => {   // full-screen blur behind a dial / slider
    if (!bd) {
      bd = document.createElement("div");
      bd.setAttribute("popover", "manual");
      bd.style.cssText = "position:fixed;inset:0;width:100%;height:100%;margin:0;border:0;padding:0;pointer-events:none;background:rgba(0,0,0,"+dim+");backdrop-filter:var(--yadash-lite-blur,blur("+px+"px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur("+px+"px));transition:opacity .25s;opacity:0";
      document.body.appendChild(bd);
    }
    bd.style.background = "rgba(0,0,0," + dim + ")"; bd.style.backdropFilter = bd.style.webkitBackdropFilter = "var(--yadash-lite-blur,blur(" + px + "px))";   // lite mode: no blur
    try { if (!bd.matches(":popover-open")) bd.showPopover(); } catch (e) {}
    bd.style.transition = "opacity .25s"; bd.style.opacity = "1";
  };
  const showLight = (name, pct, cx, cy) => {
    if (!lh) {
      lh = document.createElement("div");
      lh.setAttribute("popover", "manual");
      lh.style.cssText = "position:fixed;inset:auto;margin:0;border:0;padding:0;background:none;color:#fff;overflow:visible;pointer-events:none;font:600 14px system-ui;text-align:center;transition:opacity .25s;opacity:0";
      lh.innerHTML = '<div id="n" style="position:absolute;left:50%;top:14px;transform:translateX(-50%);white-space:nowrap;text-shadow:0 1px 4px #000;z-index:1;max-width:90%;overflow:hidden;text-overflow:ellipsis"></div>' +
        '<div style="position:absolute;inset:0;border-radius:32px;background:linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,.03)),rgba(46,51,60,.45);backdrop-filter:var(--yadash-lite-blur,blur(20px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(20px));box-shadow:inset 0 0 0 1px rgba(255,255,255,.16),inset 0 1px 0 rgba(255,255,255,.25),0 10px 30px rgba(0,0,0,.35);overflow:hidden">' + GLASS_RIM + '' + GLASS_RIM +
        '<div id="f" style="position:absolute;left:0;right:0;bottom:0;height:0;background:linear-gradient(180deg,rgba(255,215,122,.6),rgba(255,180,60,.35));box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 -6px 20px rgba(255,190,80,.35)"><div style="position:absolute;left:50%;top:7px;width:36px;height:4px;margin-left:-18px;border-radius:2px;background:rgba(255,255,255,.7)"></div></div></div>' +
        '<div id="v" style="position:absolute;left:0;right:0;bottom:16px;text-shadow:0 1px 5px #000;font-size:44px;z-index:1"></div>';
      document.body.appendChild(lh);
    }
    showBlur(.18, 6);
    try { if (!lh.matches(":popover-open")) lh.showPopover(); } catch (e) {}   // shown after the blur, so it stays on top
    if (cx !== undefined) { lh.style.width = Math.round(innerWidth * 0.8) + "px"; lh.style.left = Math.round(innerWidth * 0.1) + "px"; lh.style.height = Math.round(innerHeight * 0.8) + "px"; lh.style.top = Math.round(innerHeight * 0.1) + "px"; }
    lh.querySelector("#n").textContent = "💡 " + name;
    lh.querySelector("#v").textContent = Math.round(pct) + "%";
    lh.querySelector("#f").style.height = pct + "%";
    lh.style.opacity = "1"; clearTimeout(lhT);
  };
  const showHud = (name, pct, rot, light) => {
    if (!hud) build();
    showBlur(.1, 3);   // volume: a lighter blur than the light slider
    try { if (!hud.matches(":popover-open")) hud.showPopover(); } catch (e) {}
    hud.querySelector("#n").textContent = (light ? "💡 " : "") + name;
    hud.querySelector("#v").textContent = Math.round(pct) + "%";
    // light: warm ticks that fill up with the brightness (ring stays still); volume: plain white ring that turns
    hud.querySelectorAll("line").forEach((l, i) => {
      l.setAttribute("stroke", light ? "#ffc857" : "#fff");
      l.setAttribute("stroke-opacity", light ? (i / N * 100 < pct ? ".95" : ".2") : ".85");
    });
    hud.querySelector("#g").setAttribute("transform", "rotate(" + rot + ")");
    hud.style.opacity = "1"; clearTimeout(hudT);
  };
  const hideLight = () => { clearTimeout(lhT); if (!lh && !bd) return; if (lh) { lh.style.transition = "opacity .1s"; lh.style.opacity = "0"; } if (bd) { bd.style.transition = "opacity .1s"; bd.style.opacity = "0"; } lhT = setTimeout(() => { try { lh && lh.hidePopover(); } catch (e) {} try { bd && bd.hidePopover(); } catch (e) {} if (lh) lh.style.transition = "opacity .25s"; }, 110); };
  const hideHudOld = () => { clearTimeout(hudT); if (!hud) return; hud.style.transition = "opacity .1s"; hud.style.opacity = "0"; hudT = setTimeout(() => { try { if (hud.style.opacity === "0") hud.hidePopover(); } catch (e) {} hud.style.transition = "opacity .25s"; }, 110); };
  const hideHud = () => { hideLight(); hideHudOld(); };

  const ang = t => Math.atan2(t[1].clientY - t[0].clientY, t[1].clientX - t[0].clientX) * 180 / Math.PI;
  const skip = ev => (ev.composedPath?.() || []).some(n => n?.tagName && /^(XIAOMI-VACUUM-MAP-CARD|HA-MAP|HUI-MAP-CARD|HA-CODE-EDITOR|BLE-MAP|HUI-PICTURE-ENTITY-CARD|HUI-PICTURE-GLANCE-CARD|HA-CAMERA-STREAM|HA-HLS-PLAYER|HA-WEB-RTC-PLAYER|CAMERA-SNAPSHOT-CARD|ADVANCED-CAMERA-CARD|FRIGATE-HASS-CARD|APEXCHARTS-CARD|PLOTLY-GRAPH|HA-CHART-BASE)$/.test(n.tagName));   // zoomable cards (maps, camera images, charts) keep their pinch

  let g = null, sent = 0, pend = null;
  const send = (final) => {
    if (!g || g.mode === "light") return;
    const now = Date.now();
    if (!final && now - sent < 260) { if (!pend) pend = setTimeout(() => { pend = null; send(false); }, 270 - (now - sent)); return; }
    if (final) { const gg = g; setTimeout(() => gg.names.forEach(id => { const v = gg.last[id]; if (v !== undefined) hass().callService("media_player", "volume_set", { entity_id: id, volume_level: Math.round(v * 1000) / 1000 }); }), 600); }
    sent = now;
    g.names.forEach(id => {
      const v = Math.min(1, Math.max(0, g.start[id] + g.delta));
      if (!final && Math.abs(v - (g.last[id] ?? -1)) < 0.002) return;
      g.last[id] = v;
      hass().callService("media_player", "volume_set", { entity_id: id, volume_level: Math.round(v * 1000) / 1000 });
    });
  };

  // A slider under the first finger would keep following it: cancel its drag when the second finger lands, and keep pointer events away from it during the turn.
  const downs = new Map();   // every finger currently down -> its target, so none is left "pressed" (stuck ripple) after a gesture swallowed its pointerup
  let cancelling = false;
  offs.push(api.listen("pointerdown", e => { downs.set(e.pointerId, e.composedPath?.()[0] || e.target); }));
  ["pointerup", "pointercancel"].forEach(t => offs.push(api.listen(t, e => { if (!g) downs.delete(e.pointerId); })));
  ["pointermove", "pointerdown", "pointerup", "click"].forEach(t => offs.push(api.listen(t, e => { if (g && !cancelling) { api.stopAll(e); e.preventDefault(); } })));
  const cancelSliderDrag = () => {   // tell every pressed element its pointer is gone (stops slider drags and ripples)
    cancelling = true;
    downs.forEach((target, id) => { try { target.dispatchEvent(new PointerEvent("pointercancel", { pointerId: id, pointerType: "touch", isPrimary: true, bubbles: true, composed: true })); } catch (e) {} });
    downs.clear();
    cancelling = false;
    killRipples(); setTimeout(killRipples, 300); setTimeout(killRipples, 1000);
  };
  // last resort: end the press animation of every ripple on the page directly (pointer ids may not match)
  const killRipples = () => {
    const walk = root => root.querySelectorAll("*").forEach(el => {
      if (el.endPressAnimation && /ripple/i.test(el.localName)) { try { el.endPressAnimation(); } catch (e) {} try { el.hovered = false; el.pressed = false; } catch (e) {} }
      if (el.shadowRoot) walk(el.shadowRoot);
    });
    walk(document);
  };

  // the page must not scroll while the gesture runs (a scroll already under way would take the touches away and strand a pressed ripple)
  let lock = null;
  const keep = () => { if (lock) window.scrollTo(lock.x, lock.y); };
  offs.push(api.listen("scroll", keep));
  const lockScroll = () => {
    if (lock) return;   // never remember an already-locked state as the original
    const d = document.documentElement;
    lock = { x: scrollX, y: scrollY, o: d.style.overflow, t: d.style.touchAction };
    d.style.overflow = "hidden"; d.style.touchAction = "none";
  };
  // A pop-up (more-info, bottom sheet) scrolls in its own element, not in the page: while the dial runs, every scrolling element under the fingers is frozen
  // (overflow hidden, touch-action none, scroll position pinned) and given back on release.
  let frozen = [];
  const freeze = ev => {
    if (frozen.length) return;
    for (const n of (ev.composedPath ? ev.composedPath() : [])) {
      if (!(n instanceof Element) || n === document.documentElement) continue;
      if (n.scrollHeight <= n.clientHeight + 1 && n.scrollWidth <= n.clientWidth + 1) continue;
      const cs = getComputedStyle(n); if (!/(auto|scroll|overlay)/.test(cs.overflowY + " " + cs.overflowX)) continue;
      frozen.push({ el: n, top: n.scrollTop, left: n.scrollLeft, o: n.style.overflow, t: n.style.touchAction });
    }
    for (const f of frozen) { f.el.style.overflow = "hidden"; f.el.style.touchAction = "none"; }
  };
  const pin = () => { for (const f of frozen) { if (f.el.scrollTop !== f.top) f.el.scrollTop = f.top; if (f.el.scrollLeft !== f.left) f.el.scrollLeft = f.left; } };
  const thaw = () => { for (const f of frozen) { f.el.style.overflow = f.o; f.el.style.touchAction = f.t; f.el.scrollTop = f.top; f.el.scrollLeft = f.left; } frozen = []; };
  const unlockScroll = () => { thaw(); if (!lock) return; const d = document.documentElement; d.style.overflow = lock.o; d.style.touchAction = lock.t; lock = null; };
  const CLOSE = 150;   // px between the two fingers: closer = light brightness, wider = volume dial
  const sendLight = final => {
    if (!g || g.mode !== "light") return;
    const now = Date.now();
    if (!final && now - sent < 100) { if (!pend) pend = setTimeout(() => { pend = null; sendLight(false); }, 110); return; }
    sent = now;
    if (g.pct === g.last || !g.active) return;
    g.last = g.pct;
    if (g.pct <= 0) hass().callService("light", "turn_off", { entity_id: g.ids[0], transition: 0.2 });
    else hass().callService("light", "turn_on", { entity_id: g.ids[0], brightness_pct: g.pct, transition: 0.2 });   // short fade: smooth, but close behind the fingers
  };

  const onStart = ev => {
    if (g || busy) { eat(ev); return; }
    if (ev.touches.length !== 2 || skip(ev)) { return; }
    const tt = ev.touches, near = Math.hypot(tt[1].clientX - tt[0].clientX, tt[1].clientY - tt[0].clientY) < CLOSE;
    if (near) {   // fingers close together: drag up / down = brightness of the light(s) the same rules pick
      let lid = shownEntity("light.");
      if (!lid || !hass().states[lid]) return;   // no light: the touch stays a normal pinch / scroll
      const a = hass().states[lid].attributes;
      g = { mode: "light", ids: [lid], y0: (tt[0].clientY + tt[1].clientY) / 2, start: hass().states[lid].state === "on" ? (a.brightness ?? 255) / 2.55 : 0, last: -1, active: false, pct: 0 };
      ev.preventDefault(); api.stopAll(ev); freeze(ev); lockScroll(); cancelSliderDrag();   // stopAll: the pop-up's own swipe / drag handlers never see this touch
      g.cx = (tt[0].clientX + tt[1].clientX) / 2; g.cy = g.y0;
      showLight(a.friendly_name || lid, g.start, g.cx, g.cy);
      return;
    }
    const ids = targets(); if (!ids) return;
    const st = hass().states, start = {};
    for (const id of ids) start[id] = st[id].attributes.volume_level ?? 0;
    g = { ids, names: ids, start, last: {}, a0: ang(ev.touches), prev: 0, total: 0, active: false, delta: 0 };
    ev.preventDefault(); api.stopAll(ev); freeze(ev);
    lockScroll();
    cancelSliderDrag();
    place(ev.touches);
    showHud(st[ids[0]].attributes.friendly_name || ids[0], start[ids[0]] * 100, 0);
  };
  const onMove = ev => {
    if (!g || ev.touches.length !== 2) return;
    ev.preventDefault(); api.stopAll(ev); pin();   // the pop-up neither scrolls nor drags while the dial turns
    if (g.mode !== "light") place(ev.touches);
    if (g.mode === "light") {
      const dy = g.y0 - (ev.touches[0].clientY + ev.touches[1].clientY) / 2;   // up = brighter
      if (!g.active) { if (Math.abs(dy) < 14) return; g.active = true; g.base = dy; }
      const pc = Math.round(Math.min(100, Math.max(0, g.start + (dy - g.base) / (innerHeight * 0.8) * 100)));
      if (pc !== g.pct) { api.haptic("selection"); }
      g.pct = pc;
      showLight(hass().states[g.ids[0]].attributes.friendly_name || g.ids[0], pc);
      sendLight(false);
      return;
    }
    let d = ang(ev.touches) - g.a0; while (d > 180) d -= 360; while (d < -180) d += 360;
    // unwrap across the +-180 boundary
    let step = d - g.prev; if (step > 180) step -= 360; if (step < -180) step += 360;
    g.total += step; g.prev = d;
    if (hud) hud.querySelector("#g").setAttribute("transform", "rotate(" + g.total + ")");   // ring turns 1:1 with the hand
    if (!g.active) { if (Math.abs(g.total) < DEADZONE) return; g.active = true; g.base = g.total; }
    g.delta = (g.total - g.base) / FULL();
    { const m = g.start[g.names[0]], c = Math.min(1 - m, Math.max(-m, g.delta)); if (c !== g.delta) { g.delta = c; g.base = g.total - c * FULL(); } }   // no over-travel: turning back reacts at once
    const main = g.names[0], v = Math.min(1, Math.max(0, g.start[main] + g.delta));
    const pc = Math.round(v * 100);   // one haptic tick per volume percent
    if (g.pc !== undefined && pc !== g.pc) { api.haptic("selection"); }
    g.pc = pc;
    showHud(hass().states[main].attributes.friendly_name || main, v * 100, g.total);
    send(false);
  };
  // Catch compatibility events after the last finger lifts. The next physical press starts a new gesture.
  let busy = false, quietUntil = 0;
  const eat = ev => { if (ev.cancelable) ev.preventDefault(); api.stopAll(ev); };
  const onEnd = ev => {
    const was = !!g || busy;
    if (ev.type === "touchcancel") {
      g = null;
      clearTimeout(pend); pend = null;
      unlockScroll(); hideHud(); cancelSliderDrag();
    } else endGesture(ev);
    if (!was) return;
    busy = ev.touches.length > 0;
    if (!busy) quietUntil = performance.now() + 100;
    afterTouch(ev); eat(ev);   // eat stops the later listeners too: the finger count below runs here first
  };
  const endGesture = ev => {
    if (!ev.touches.length && (g || lock)) { if (g && g.active) { g.mode === "light" ? sendLight(true) : send(true); } const was = g; g = null; unlockScroll(); if (was) { hideHud(); cancelSliderDrag(); } return; }   // all fingers up: always release everything
    if (!g) return;
    if (ev.touches.length < 2) { if (g.active) { g.mode === "light" ? sendLight(true) : send(true); ev.preventDefault(); } hideHud(); g = null; cancelSliderDrag(); unlockScroll(); }
  };

  const opt = { passive: false };   // these may cancel the touch (only while a dial or light slider runs)
  offs.push(api.listen("touchstart", onStart, opt), api.listen("touchmove", onMove, opt), api.listen("touchend", onEnd, opt), api.listen("touchcancel", onEnd, opt));
  ["click", "mousedown", "mouseup", "pointerdown", "pointerup", "contextmenu"].forEach(t => offs.push(api.listen(t, ev => {
    if (t === "pointerdown" && ev.isPrimary && !g && !busy) quietUntil = 0;
    if (g || busy || performance.now() < quietUntil) eat(ev);
  }, opt)));
  // HA's long-press indicator (<action-handler>, one per page) draws an unclipped circle under the finger. With two fingers
  // down it can start two hold timers and lose one, which then fires after release and leaves the circle stuck. Once no
  // finger is on the screen, stop it (again a bit later, for a timer that fires late) unless a new touch has begun.
  let fingers = 0;
  const stopHold = () => { if (fingers) return; document.body.querySelectorAll("action-handler, mushroom-action-handler").forEach(a => { a.style.left = a.style.top = ""; a.style.transform = "translate(-50%, -50%) scale(0)"; }); };   // what its own _stopAnimation does
  offs.push(api.listen("touchstart", ev => { fingers = ev.touches.length; }));
  const afterTouch = ev => { fingers = ev.touches.length; if (!fingers) [0, 600, 1200].forEach(ms => setTimeout(stopHold, ms)); };
  ["touchend", "touchcancel"].forEach(t => offs.push(api.listen(t, afterTouch)));
  ["gesturestart", "gesturechange"].forEach(t => offs.push(api.listen(t, ev => { if (g) ev.preventDefault(); })));   // iOS pinch: only while the dial runs
  offs.push(() => { g = null; unlockScroll(); hideHud(); for (const el of [hud, lh, bd]) if (el) el.remove(); hud = lh = bd = null; });

}
export function stop() { offs.forEach(f => f()); offs = []; }
