/* YADASH behaviour "player menus" (always on with a YADASH dashboard; loaded by yadash-behaviour.js).
   - Volume chip (fire-dom-event {vol_slider: <player>}): a big vertical volume slider; drag to set, hides 5 s after the last touch.
   - Group chip (fire-dom-event {sonos_group: <player>}): a menu with the players this one can group with (same integration,
     players that report group_members); tap one to add it to or take it out of the group (media_player.join / unjoin).
   Your own dashboard resource can replace either menu: listen for "ll-custom" on window in the capture phase and call
   stopImmediatePropagation() for the events you handle. */
let offs = [], vs = null, menu = null;
export function start(api) {
  const GLASS_RIM = '<div style="position:absolute;inset:0;border-radius:inherit;padding:1px;pointer-events:none;z-index:2;background:linear-gradient(90deg,rgba(255,255,255,.03) 0%,rgba(255,255,255,.08) 7%,rgba(255,255,255,.22) 20%,rgba(255,255,255,.22) 80%,rgba(255,255,255,.08) 93%,rgba(255,255,255,.03) 100%);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude"></div>';   // glass look (same as the dashboard cards): milky fill + a light rim along top and bottom that fades into the corners
  // Volume chip tap (fire-dom-event {vol_slider: <player>}): big vertical volume slider like the two-finger light slider. Drag to set; hides 5 s after the last touch.
  let vsT, vsLast = 0, vsPend = null, vsWant = null;
  // plain throttle while moving; on release the final level is sent again shortly after (a call that lands mid-change on the speaker can be dropped)
  const vsGo = (ids, again) => {
    vsPend = null; if (vsWant === null) return;
    const v = vsWant; vsLast = Date.now();
    ids.forEach(i => { const st = (api.hass().states[i] || {}).attributes || {}; if (st.is_volume_muted === true && !(vs && vs._unm && vs._unm.has(i))) { api.hass().callService("media_player", "volume_mute", { entity_id: i, is_volume_muted: false }); if (vs && vs._unm) vs._unm.add(i); if (vs && vs._unmuted) vs._unmuted(); } });   // once per opening: the state follows a moment later   // moving the volume unmutes (a muted speaker stays silent otherwise); the mute button follows
    ids.forEach(i => api.hass().callService("media_player", "volume_set", { entity_id: i, volume_level: typeof v === "number" ? v : v[i] }));
    if (again) setTimeout(() => ids.forEach(i => api.hass().callService("media_player", "volume_set", { entity_id: i, volume_level: typeof v === "number" ? v : v[i] })), 600);
    else vsWant = null;
  };
  const vsHide = () => { clearTimeout(vsT); if (!vs) return; vs.style.opacity = "0"; vs.style.pointerEvents = "none"; setTimeout(() => { try { if (vs?.style.opacity === "0" && vs.matches(":popover-open")) vs.hidePopover(); } catch (e) {} }, 500); };
  const vsArm = () => { clearTimeout(vsT); vsT = setTimeout(vsHide, 5000); };
  const onVol = e => {
    const own = e.detail && e.detail.vol_slider; if (!own) return;
    const h = api.hass(), st = h && h.states; if (!st) return;
    const id = ((a) => { const h = ((a && a.rx) || []).filter(r => { const s = st[r]; return s && !["off", "unavailable", "unknown", "standby"].includes(s.state) && a.src.includes(String(s.attributes.source || "").toLowerCase().replace(/[^0-9a-z]/g, "")); }); return h.length === 1 ? h[0] : own; })(e.detail.vol_auto);   // a TV on automatic: its receiver while that plays the TV's sound
    if (!st[id]) return;
    const btn = e.detail.vol_btn;   // a player without a volume level: the - / mute / + chips
    if (btn) { h.callService("media_player", btn === "mute" ? "volume_mute" : btn === "up" ? "volume_up" : "volume_down", { entity_id: id, ...(btn === "mute" ? { is_volume_muted: !st[id].attributes.is_volume_muted } : {}) }); return; }
    let ids = [id], grpOn = false, base = {}, p0g = 0;   // group: the speakers keep their distance (base levels when the group mode starts; a speaker at 0 or 100 waits there and comes back)
    const grpAll = ((st[id].attributes.group_members) || []).filter(x => st[x] && st[x].attributes.volume_level != null), canGrp = grpAll.length > 1 && grpAll.includes(id);
    if (!vs) {
      vs = document.createElement("div"); vs.setAttribute("popover", "manual");
      vs.style.cssText = "position:fixed;inset:0;width:100%;height:100%;margin:0;border:0;padding:0;background:rgba(0,0,0,.18);backdrop-filter:var(--yadash-lite-blur,blur(6px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(6px));color:#fff;font:600 14px system-ui;text-align:center;overflow:hidden;transition:opacity .25s;opacity:0;touch-action:none";
      // the bar keeps a phone's proportions at every screen size (60% of the width on a phone, never wider than .47 x its height)
      vs.innerHTML = '<div id="b" style="position:absolute;left:50%;transform:translateX(-50%);width:min(60vw,calc(76vh * .47));top:12%;height:76%;border-radius:32px;background:linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,.03)),rgba(46,51,60,.45);backdrop-filter:var(--yadash-lite-blur,blur(20px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(20px));box-shadow:inset 0 0 0 1px rgba(255,255,255,.16),inset 0 1px 0 rgba(255,255,255,.25),0 10px 30px rgba(0,0,0,.35);overflow:hidden;touch-action:none">' + GLASS_RIM +
        '<div id="f" style="position:absolute;left:0;right:0;bottom:0;height:0;background:linear-gradient(180deg,rgba(120,170,255,.55),rgba(70,120,220,.35));box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 -6px 20px rgba(110,160,255,.35)"><div style="position:absolute;left:50%;top:7px;width:36px;height:4px;margin-left:-18px;border-radius:2px;background:rgba(255,255,255,.7)"></div></div>' +
        '<div id="n" style="position:absolute;left:0;right:0;top:14px;text-shadow:0 1px 4px #000;padding:0 12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div>' +
        '<div id="v" style="position:absolute;left:0;right:0;bottom:16px;text-shadow:0 1px 5px #000;font-size:44px"></div></div>' +
        '<button id="m" aria-label="Mute" style="position:absolute;left:50%;transform:translateX(-50%);bottom:2.5%;width:56px;height:56px;border-radius:50%;border:0;padding:0;background:linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,.03)),rgba(46,51,60,.45);backdrop-filter:var(--yadash-lite-blur,blur(20px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(20px));box-shadow:inset 0 0 0 1px rgba(255,255,255,.16),inset 0 1px 0 rgba(255,255,255,.25),0 10px 30px rgba(0,0,0,.35);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer"><svg viewBox="0 0 24 24" width="28" height="28"><path id="mp" fill="currentColor" d=""/></svg></button>';
      document.body.appendChild(vs);
      vs.addEventListener("wheel", ev => { if (vs._wheel) vs._wheel(ev); }, { passive: false });   // desktop: mouse wheel / trackpad scroll sets the volume (only while the pop-up is open: a hidden popover gets no events)
    }
    const mbtn = vs.querySelector("#m"), ICON_ON = "M14,3.23V5.29C16.89,6.15 19,8.83 19,12C19,15.17 16.89,17.84 14,18.7V20.77C18,19.86 21,16.28 21,12C21,7.72 18,4.14 14,3.23M16.5,12C16.5,10.23 15.5,8.71 14,7.97V16C15.5,15.29 16.5,13.76 16.5,12M3,9V15H7L12,20V4L7,9H3Z", ICON_OFF = "M12,4L9.91,6.09L12,8.18M4.27,3L3,4.27L7.73,9H3V15H7L12,20V13.27L16.25,17.53C15.58,18.04 14.83,18.46 14,18.7V20.77C15.38,20.45 16.63,19.82 17.68,18.96L19.73,21L21,19.73L12,10.73M19,12C19,12.94 18.8,13.82 18.46,14.64L19.97,16.15C20.62,14.91 21,13.5 21,12C21,7.72 18,4.14 14,3.23V5.29C16.89,6.15 19,8.83 19,12M16.5,12C16.5,10.23 15.5,8.71 14,7.97V10.18L16.45,12.63C16.5,12.43 16.5,12.21 16.5,12Z";
    let muted = st[id].attributes.is_volume_muted === true; const drawM = () => { vs.querySelector("#mp").setAttribute("d", muted ? ICON_OFF : ICON_ON); mbtn.style.background = muted ? "linear-gradient(180deg,rgba(255,140,140,.55),rgba(214,70,70,.45))" : "linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,.03)),rgba(46,51,60,.45)";   /* glass; red glass while muted */ mbtn.setAttribute("aria-pressed", muted); }; drawM(); vs._unm = new Set(); vs._unmuted = () => { if (muted) { muted = false; drawM(); } };
    mbtn.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); muted = !muted; drawM(); if (!muted) vs._unm.clear(); ids.forEach(i => api.hass().callService("media_player", "volume_mute", { entity_id: i, is_volume_muted: muted })); vsArm(); };   // the mute button under the bar
    const bar = vs.querySelector("#b"), draw = p => { vs.querySelector("#f").style.height = p * 100 + "%"; vs.querySelector("#v").textContent = Math.round(p * 100) + "%"; bar.setAttribute("aria-valuenow", Math.round(p * 100)); };
    bar.setAttribute("role", "slider"); bar.setAttribute("aria-label", "Volume " + (st[id].attributes.friendly_name || id)); bar.setAttribute("aria-valuemin", "0"); bar.setAttribute("aria-valuemax", "100"); bar.tabIndex = 0; bar.style.outline = "none";
    const set = (p, final) => {
      p = Math.min(1, Math.max(0, p)); draw(p);
      vsWant = grpOn ? Object.fromEntries(ids.map(i => [i, p <= 0 ? 0 : Math.round(Math.min(1, Math.max(0, base[i] + p - p0g)) * 100) / 100])) : Math.round(p * 1000) / 1000;
      if (final) clearTimeout(vsPend), vsPend = null; if (final) { vsGo(ids, true); vsWant = null; } else if (Date.now() - vsLast > 260) vsGo(ids); else if (!vsPend) vsPend = setTimeout(() => vsGo(ids), Math.max(20, 260 - (Date.now() - vsLast)));
    };
    vs.querySelector("#n").textContent = st[id].attributes.friendly_name || id;
    draw(Number(st[id].attributes.volume_level) || 0);
    let drag = false, y0 = 0, p0 = 0, cur = Number(st[id].attributes.volume_level) || 0;   // relative drag: starts from the current level, the touch point does not matter
    const setc = (p, f) => { cur = Math.min(1, Math.max(0, p)); set(cur, f); };
    // This speaker / Whole group (only for a speaker in a group; the last choice is remembered on this device)
    let gsel = vs.querySelector("#g");
    if (!gsel) { gsel = document.createElement("div"); gsel.id = "g"; gsel.setAttribute("role", "group"); gsel.style.cssText = "position:absolute;left:0;right:0;top:40px;display:flex;justify-content:center;gap:6px;z-index:3"; bar.appendChild(gsel); }
    const mode = g => {
      const S = api.hass().states; grpOn = g; ids = g ? grpAll.slice() : [id]; base = {}; ids.forEach(i => { base[i] = Number(S[i].attributes.volume_level) || 0; });
      p0g = ids.reduce((a, i) => a + base[i], 0) / ids.length; cur = p0g; draw(cur);   // the bar shows the average of the group
      const nm = (S[id].attributes.friendly_name || id) + (g ? " + " + (ids.length - 1) : ""); vs.querySelector("#n").textContent = nm; bar.setAttribute("aria-label", "Volume " + nm);
      muted = ids.every(i => S[i].attributes.is_volume_muted === true); drawM();
      gsel.querySelectorAll("button").forEach(b => { const on = (b.dataset.g === "1") === g; b.setAttribute("aria-pressed", String(on)); b.style.background = on ? "rgba(255,255,255,.38)" : "rgba(255,255,255,.12)"; });
      if (canGrp) try { localStorage.setItem("yadash_vol_group", g ? "1" : "0"); } catch (x) {}
    };
    gsel.replaceChildren(...(canGrp ? [["0", "This speaker"], ["1", "Whole group"]] : []).map(([v, l]) => { const b = document.createElement("button"); b.type = "button"; b.dataset.g = v; b.textContent = l;
      b.style.cssText = "border:0;border-radius:12px;padding:5px 10px;font:600 12px system-ui;color:#fff;cursor:pointer;touch-action:manipulation";
      b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); clearTimeout(vsPend); vsPend = null; vsWant = null; mode(v === "1"); vsArm(); }; return b; }));
    mode(canGrp && (() => { try { return localStorage.getItem("yadash_vol_group") !== "0"; } catch (x) { return true; } })());
    vs.onpointerdown = ev => {
      clearTimeout(vsT);
      if (ev.composedPath().includes(mbtn) || ev.composedPath().includes(gsel)) { vs.dataset.out = ""; return; }   // the mute button: no drag, no close
      ev.preventDefault();
      if (!ev.composedPath().includes(bar)) { vs.dataset.out = "1"; return; }   // tap beside the bar: closes on release
      vs.dataset.out = ""; drag = true; y0 = ev.clientY; p0 = cur; try { bar.setPointerCapture(ev.pointerId); } catch (x) {}
    };
    vs.onpointermove = ev => { if (drag) { ev.preventDefault(); setc(p0 + (y0 - ev.clientY) / bar.getBoundingClientRect().height); } };
    vs.onpointerup = vs.onpointercancel = ev => { if (ev.type === "pointercancel") vs.dataset.out = ""; if (ev.composedPath().includes(mbtn) || ev.composedPath().includes(gsel)) { vsArm(); return; } ev.preventDefault(); if (drag) { drag = false; set(cur, true); } vsArm(); };
    vs.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); if (vs.dataset.out && ev.target === vs) vsHide(); vs.dataset.out = ""; };
    vs.ontouchend = ev => { if (!vs.dataset.out && !ev.composedPath().includes(mbtn) && !ev.composedPath().includes(gsel)) ev.preventDefault(); };   // keep the click for the buttons and the backdrop
    let wT;   // wheel up = louder: about 2% per mouse-wheel notch (100 px), trackpad deltas add up smoothly; the level is sent throttled like a drag, the final one 400 ms after the last scroll
    vs._wheel = ev => {
      ev.preventDefault(); if (drag) return;
      const dy = ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaMode === 2 ? ev.deltaY * 400 : ev.deltaY;
      clearTimeout(vsT); setc(cur - (ev.webkitDirectionInvertedFromDevice ? -dy : dy) * 0.0002);   // natural scrolling (Safari tells): fingers up = louder, like a mouse wheel up
      clearTimeout(wT); wT = setTimeout(() => { set(cur, true); vsArm(); }, 400);
    };
    vs.onkeydown = ev => {   // keyboard: arrows / Page Up / Page Down set the volume, Esc closes
      if (ev.key === "Escape") { ev.preventDefault(); vsHide(); return; }
      const d = { ArrowUp: .02, ArrowRight: .02, ArrowDown: -.02, ArrowLeft: -.02, PageUp: .1, PageDown: -.1 }[ev.key]; if (d === undefined) return;
      ev.preventDefault(); clearTimeout(vsT); setc(cur + d); clearTimeout(wT); wT = setTimeout(() => { set(cur, true); vsArm(); }, 400);
    };
    try { if (!vs.matches(":popover-open")) vs.showPopover(); } catch (x) {}
    vs.style.opacity = "1"; vs.style.pointerEvents = ""; vs.dataset.out = ""; vsArm(); try { bar.focus({ preventScroll: true }); } catch (x) {}
  };

  // ---- group menu ----
  const onGroup = e => {
    const id = e.detail && e.detail.sonos_group; if (!id) return;
    const h0 = api.hass(); if (!h0 || !h0.states[id]) return;
    if (menu) menu.remove();
    const wrap = menu = document.createElement("div"); wrap.setAttribute("popover", "manual");   // top layer: stays above pop-ups and dialogs
    wrap.style.cssText = "position:fixed;inset:0;width:100%;height:100%;margin:0;border:0;padding:0;z-index:99999;background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center";
    const card = document.createElement("div");
    card.style.cssText = "background:var(--card-background-color,#1c1c1c);color:var(--primary-text-color,#fff);border-radius:24px;padding:10px 8px;min-width:240px;max-height:80vh;overflow:auto;box-shadow:0 8px 30px rgba(0,0,0,.5);font:500 16px var(--paragraph-font-family,sans-serif)";
    wrap.appendChild(card);
    let status = "", busy = 0, lastAct = 0, live = 0;
    const esc = ev => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopImmediatePropagation(); shut(); } };   // Esc closes the menu only (not the pop-up under it)
    const gone = () => shut();   // the pop-up under it closed (back button, hash change): the menu goes too
    const shut = () => wrap.remove();
    const grp = () => { const s = api.hass().states[id]; const g = (s && s.attributes.group_members) || []; return g.length ? g : [id]; };
    const peers = () => {   // players of the same integration that can be grouped (they report group_members)
      const h = api.hass(), pf = h.entities && h.entities[id] && h.entities[id].platform;
      return Object.keys(h.states).filter(k => k !== id && k.startsWith("media_player.") && Array.isArray(h.states[k].attributes.group_members)
          && (!pf || (h.entities && h.entities[k] && h.entities[k].platform) === pf) && h.states[k].state !== "unavailable")
        .map(k => [k, h.states[k].attributes.friendly_name || k]).sort((a, b) => a[1].localeCompare(b[1]));
    };
    let shown = "";
    const render = () => {
      const st = api.hass().states, g = grp(), list = g.length > 1 ? [[id, ((st[id] || {}).attributes || {}).friendly_name || id], ...peers()] : peers();   // grouped: the speaker itself can leave
      shown = JSON.stringify([g, list, status]); const fe = document.activeElement && document.activeElement.closest && wrap.contains(document.activeElement) ? document.activeElement.dataset.ent : null;
      card.innerHTML = '<div style="padding:8px 16px 6px;font-size:15px;font-weight:600"></div>'; card.firstChild.textContent = (st[id] && st[id].attributes.friendly_name) || id;
      if (!list.length) { const m = document.createElement("div"); m.style.cssText = "padding:8px 16px;font-size:14px;opacity:.75;max-width:260px"; m.textContent = "No other players of this kind to group with."; card.appendChild(m); }
      list.forEach(([ent, name]) => {
        const on = g.includes(ent), pending = status === "Applying\u2026";
        const row = document.createElement("div");
        row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:24px;padding:12px 16px;border-radius:16px;cursor:pointer;touch-action:manipulation" + (pending ? ";opacity:.3;cursor:default" : "");
        row.innerHTML = '<span></span><span style="width:40px;height:22px;border-radius:11px;position:relative;flex:none;background:' + (on ? "var(--primary-color,#03a9f4)" : "rgba(127,127,127,.4)") + '"><span style="position:absolute;top:3px;left:' + (on ? 21 : 3) + 'px;width:16px;height:16px;border-radius:50%;background:#fff"></span></span>';
        row.firstChild.textContent = ent === id ? name + " (me)" : name; if (ent === id) row.firstChild.style.fontWeight = "700"; row.dataset.ent = ent;   // the speaker itself: its own name, bold, "(me)" row.tabIndex = 0; row.setAttribute("role", "switch"); row.setAttribute("aria-checked", String(on)); row.setAttribute("aria-label", name);
        row.addEventListener("keydown", ev => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); row._act(ev); } });   // keyboard: Enter / Space switch it
        row._act = ev => {
          ev.stopPropagation(); if (status === "Applying\u2026" || Date.now() - lastAct < 600) return; lastAct = Date.now();
          const h = api.hass(), g0 = grp(), before = JSON.stringify(g0), my = ++busy;
          status = "Applying\u2026"; render();
          (g0.includes(ent) ? h.callService("media_player", "unjoin", { entity_id: ent }) : h.callService("media_player", "join", { entity_id: g0[0], group_members: [...g0.slice(1), ent] }))   // on the group leader: a member made leader would take over the group with its own (empty) queue
            .catch(() => { if (my === busy) { status = "The player refused the change."; render(); } });
          const t0 = Date.now(), poll = () => {   // wait for the group to actually change
            if (!wrap.isConnected || my !== busy) return;
            const changed = JSON.stringify(grp()) !== before;
            if (changed || Date.now() - t0 > 10000) { status = changed ? "" : "Nothing changed: the player refused the change."; render(); } else setTimeout(poll, 400);
          };
          setTimeout(poll, 400);
        };
        row.addEventListener("click", row._act);
        card.appendChild(row);
      });
      if (status) { const m = document.createElement("div"); m.style.cssText = "padding:8px 16px 4px;font-size:13px;max-width:260px;opacity:.85"; m.setAttribute("role", "status"); m.textContent = status; card.appendChild(m); }
      if (fe) { const r = card.querySelector(`[data-ent="${CSS.escape(fe)}"]`); if (r) r.focus({ preventScroll: true }); }   // keyboard focus stays on the same speaker after a redraw
    };
    render(); document.body.appendChild(wrap); try { wrap.showPopover(); } catch (x) { /* no popover support: stays a fixed layer */ }
    wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true");   /* a modal: the pop-up under it leaves Esc to this menu */ wrap.setAttribute("aria-label", "Group " + ((h0.states[id].attributes || {}).friendly_name || id)); window.addEventListener("keydown", esc, true); window.addEventListener("hashchange", gone); window.addEventListener("popstate", gone);
    { const r0 = card.querySelector("[data-ent]"); if (r0) try { r0.focus({ preventScroll: true }); } catch (x) {} }
    live = setInterval(() => { if (!wrap.isConnected) clearInterval(live); else if (status !== "Applying\u2026") { const g = grp(), list = g.length > 1 ? [[id, ((api.hass().states[id] || {}).attributes || {}).friendly_name || id], ...peers()] : peers(); if (JSON.stringify([g, list, status]) !== shown) render(); } }, 1500);   // redraw only when the group or the list changed   // only while the menu is open: keeps the switches in step with the real group
    // pop-ups can keep pointer capture or swallow taps, so rows would never see their own: hit-test at window level while the menu is open
    let pressed = false;
    const down = ev => { pressed = ev.composedPath().includes(wrap); };
    const hit = ev => {
      if (ev.detail === 0) return;   // keyboard and accessibility activation use the row's own handler
      const startedHere = pressed; pressed = false;
      const els = document.elementsFromPoint(ev.clientX, ev.clientY); if (!els[0] || !(els[0] === wrap || wrap.contains(els[0]))) return;
      ev.stopImmediatePropagation(); ev.preventDefault();
      if (!startedHere) return;   // click from the pointerup that opened the menu
      const row = els.find(x => x._act); if (row) row._act(ev); else if (els[0] === wrap) shut();
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("click", hit, true);
    wrap.addEventListener("click", ev => ev.stopPropagation());   // WebKit synthesises a tap click on a clickable backdrop
    const remove = wrap.remove.bind(wrap);
    wrap.remove = () => {
      clearInterval(live);
      window.removeEventListener("keydown", esc, true);
      window.removeEventListener("hashchange", gone);
      window.removeEventListener("popstate", gone);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("click", hit, true);
      remove(); if (menu === wrap) menu = null;
    };
  };
  const onCustom = e => { onVol(e); onGroup(e); };
  window.addEventListener("ll-custom", onCustom);   // bubble phase: a capture-phase listener of your own can take these over
  offs.push(() => window.removeEventListener("ll-custom", onCustom));
}
export function stop() { offs.forEach(f => f()); offs = []; for (const el of [vs, menu]) if (el) el.remove(); vs = menu = null; }
