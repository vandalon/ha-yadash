/* YADASH room tile: type custom:yadash-room-tile. The page renders it at once as a static tile (name, icon, neutral subtitle); the
 * values (subtitle, light colour, background, motion/pet badge, playing marker, alert dot, appliance icons) arrive afterwards over ONE
 * websocket subscription (yadash/rooms) shared by all tiles and are applied in small batches per animation frame. No entities.
 * If the subscription fails the tile simply stays static. Look = the mushroom / Home Assistant tile (no blur, no shadows).
 * config: room, name, icon, subtitle (neutral text), pet, badge_first, tap_action / icon_tap_action {navigate}, hold_action {perform-action},
 * empty (text: the pop-up has nothing to show; a tap shows this notice instead, except in edit mode). */
(() => {
  if (customElements.get("yadash-room-tile")) return;
  const S = window.__yadashRooms = window.__yadashRooms || { vals: {}, cards: new Map(), queue: new Set(), raf: 0, sub: null, tried: false };
  const PER_FRAME = 3;
  const flush = () => {
    S.raf = 0; let n = 0;
    for (const r of S.queue) {
      S.queue.delete(r);
      (S.cards.get(r) || []).forEach((c) => c._apply());
      if (++n >= PER_FRAME) break;
    }
    if (S.queue.size) S.raf = requestAnimationFrame(flush);
  };
  const queue = (r) => { S.queue.add(r); if (!S.raf) S.raf = requestAnimationFrame(flush); };
  const TILES = new Set();
  const toast = (text) => {   // one short notice at the bottom of the screen
    document.querySelectorAll(".yadash-room-toast").forEach((x) => x.remove());
    const t = document.createElement("div"); t.className = "yadash-room-toast"; t.textContent = text; t.setAttribute("role", "status");
    t.style.cssText = "position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 24px);transform:translateX(-50%);z-index:2147483000;max-width:calc(100vw - 32px);padding:10px 16px;border-radius:12px;background:rgba(30,32,38,.95);color:#fff;font:500 14px/1.3 var(--ha-font-family-body,sans-serif);box-shadow:0 4px 16px rgba(0,0,0,.4);pointer-events:none;transition:opacity .3s ease";
    document.body.append(t); setTimeout(() => { t.style.opacity = "0"; }, 2500); setTimeout(() => t.remove(), 2900);
  };
  async function subscribe(hass) {
    if (S.sub || S.tried || !hass || !hass.connection) return;
    S.tried = true; S.hass = hass;
    try {
      S.sub = await hass.connection.subscribeMessage((ev) => {
        if (ev && ev.ended) {   // the integration reloaded: this subscription is gone, subscribe again (to the new one) in a moment
          const u = S.sub; S.sub = null; S.tried = false;
          const rooms = Object.keys(S.vals);
          S.vals = {};
          rooms.forEach(queue);
          if (u) Promise.resolve().then(u).catch(() => {});
          setTimeout(() => subscribe(S.hass), 3000); return;
        }
        const rooms = (ev && ev.rooms) || {};
        for (const r of Object.keys(rooms)) { S.vals[r] = rooms[r]; queue(r); }
      }, { type: "yadash/rooms" });
    } catch (e) { setTimeout(() => { S.tried = false; }, 60000); }   // the tiles stay static; try again after a minute
  }
  /* ha-icon looks up a custom icon set ("hue:", window.customIcons) only once, when its icon is set. If the set is not there yet it marks
   * itself legacy for good and stays empty. This tile loads as an early frontend module, so it often renders before a Lovelace resource
   * (hass-hue-icons and the like) registers its set: random empty circles after a refresh. So a custom-set icon is set only once its set exists. */
  const MDI = ["mdi", "hass", "hassio", "hademo"], waiting = new Set(); let waitT = 0, waitN = 0;
  const ready = (icon) => { const p = icon.split(":")[0]; return MDI.includes(p) || !!(window.customIcons && window.customIcons[p]) || !!(window.customIconsets && window.customIconsets[p]); };
  const setIcon = (el, icon) => {
    el._ydIcon = icon; waiting.delete(el);
    if (ready(icon)) { el.setAttribute("icon", icon); return; }
    el.removeAttribute("icon"); waiting.add(el);
    if (waitT) return; waitN = 0;
    waitT = setInterval(() => {   // 0.1 s, at most 30 s; after that the icon is set anyway (the set is not installed)
      const late = ++waitN >= 300;
      for (const x of waiting) if (late || ready(x._ydIcon)) { waiting.delete(x); x.setAttribute("icon", x._ydIcon); }
      if (!waiting.size) { clearInterval(waitT); waitT = 0; }
    }, 100);
  };
  const CSS = `
    :host { display: block; --ha-tile-info-gap: 2px; }
    ha-card { position: relative; height: 100%; min-height: 56px; box-sizing: border-box; display: flex; align-items: center; gap: 10px; padding: 0 10px 0 10px;
      cursor: pointer; overflow: visible; background: var(--room-bg, var(--ha-card-background, var(--card-background-color))); -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; }
    .ic { position: relative; flex: none; width: 36px; height: 36px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--ic, var(--state-icon-color)); --mdc-icon-size: 20px; }
    .ic::before { content: ''; position: absolute; inset: 0; border-radius: 50%; background: currentColor; opacity: .2; }
    ha-icon { position: relative; }
    .badge { position: absolute; right: -3px; top: -3px; width: 16px; height: 16px; border-radius: 50%; display: none; align-items: center; justify-content: center; color: #fff; --mdc-icon-size: 12px; background: var(--bd, #2196f3); }
    .al { position: absolute; left: 2.5px; top: 3px; width: 16px; height: 16px; border-radius: 50%; font-size: 11px; font-weight: 700; line-height: 16px; text-align: center; color: #fff; z-index: 2; display: var(--room-alert, none); background: #e03a3a; }
    .al ha-icon { display: none; --mdc-icon-size: 12px; }
    .al.bat { background: var(--orange-color, #ff9800); } .al.bat b { display: none; } .al.bat ha-icon { display: flex; align-items: center; justify-content: center; height: 16px; }   /* a low battery, no red alert: orange dot with a battery icon */
    .l { display: flex; align-items: center; gap: 3px; min-width: 0; }
    .l > div { min-width: 0; }
    .pw { display: none; flex: none; margin-left: auto; align-items: center; font-size: 12px; line-height: 16px; white-space: nowrap; color: var(--secondary-text-color); }
    .pw ha-icon { display: flex; align-items: center; --mdc-icon-size: 12px; width: 12px; height: 12px; color: var(--orange-color, #ff9800); }
    .tx { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--ha-tile-info-gap, 2px); }
    .p { font-size: 14px; font-weight: 500; line-height: 20px; color: var(--primary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .s { font-size: 12px; font-weight: 400; line-height: 16px; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .s ha-icon { --mdc-icon-size: 12px; width: 12px; height: 12px; vertical-align: -2px; color: var(--secondary-text-color); opacity: .8; }`;
  let pop = null, popT = 0;
  const popup = (name, on, h) => {   // short confirmation of a hold: what happens to the room's lights
    clearTimeout(popT); if (pop) pop.remove();
    pop = document.createElement("div"); pop.className = "yadash-room-popup"; pop.setAttribute("role", "status");
    pop.style.cssText = "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483000;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3vmin;width:75vmin;height:75vmin;box-sizing:border-box;padding:6vmin;border-radius:50%;background:color-mix(in srgb,var(--card-background-color,#222) 65%,transparent);color:var(--primary-text-color,#fff);box-shadow:0 6px 28px rgba(0,0,0,.45);font:500 6vmin/1.3 var(--ha-font-family-body,sans-serif);text-align:center";
    const ic = document.createElement("ha-icon"); ic.setAttribute("icon", on ? "mdi:lightbulb-on" : "mdi:lightbulb-off");
    ic.style.cssText = "opacity:.7;--mdc-icon-size:40vmin;width:40vmin;height:40vmin;color:" + (on ? "var(--amber-color,#ffc107)" : "var(--secondary-text-color,#999)");
    const word = (h.localize && h.localize("component.light.entity_component._.state." + (on ? "on" : "off"))) || (on ? "On" : "Off");
    const t = document.createElement("div"); t.textContent = name + ": " + word;
    pop.append(ic, t); document.body.appendChild(pop);
    const fade = !matchMedia("(prefers-reduced-motion: reduce)").matches, p0 = pop;   // a quick fade in and out, not a hard on / off
    if (fade) p0.animate([{ opacity: 0, transform: "translate(-50%,-50%) scale(.96)" }, { opacity: 1, transform: "translate(-50%,-50%) scale(1)" }], { duration: 150, easing: "ease-out" });
    popT = setTimeout(() => { if (pop === p0) pop = null; if (!fade) return p0.remove(); p0.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease-in", fill: "forwards" }).onfinish = () => p0.remove(); }, 1000);
  };
  const colour = (c) => !c ? "" : c === "disabled" ? "var(--state-inactive-color, var(--disabled-text-color))" : c;
  const truthy = (v) => v === true || v === "True" || v === "true";
  class YadashRoomTile extends HTMLElement {
    setConfig(c) {
      TILES.add(this);   // every room tile: a link to an empty room finds its notice here
      if (!c || !c.room) throw new Error("room is required");
      this._cancelHold?.();
      if (this._c && this._c.room !== c.room) { const o = S.cards.get(this._c.room); if (o) { const i = o.indexOf(this); if (i >= 0) o.splice(i, 1); } }   // moved to another room: out of the old room's list
      this._c = c; this._key = null;   // drawn again: a new name, subtitle, pet or badge_first shows even when the values did not change
      if (!this._root) {
        this._root = this.attachShadow({ mode: "open" });
        this._root.innerHTML = `<style>${CSS}</style><ha-card><div class="ic"><ha-icon></ha-icon><span class="badge"><ha-icon></ha-icon></span><span class="al"><b>!</b><ha-icon icon="mdi:battery-alert-variant-outline"></ha-icon></span></div><div class="tx"><div class="l l1"><div class="p"></div><span class="pw"><ha-icon icon="mdi:flash"></ha-icon><span></span></span></div><div class="l l2"><div class="s"></div><span class="pw"><ha-icon icon="mdi:flash"></ha-icon><span></span></span></div></div></ha-card>`;
        const q = (s) => this._root.querySelector(s);
        this._e = { card: q("ha-card"), ic: q(".ic"), icon: q(".ic > ha-icon"), badge: q(".badge"), bicon: q(".badge ha-icon"), al: q(".al"), p: q(".p"), s: q(".s"), l1: q(".l1"), w1: q(".l1 .pw"), w2: q(".l2 .pw") };
        if (window.ResizeObserver) new ResizeObserver(() => this._place()).observe(this._e.card);
        this._wire();
      }
      (S.cards.get(c.room) || S.cards.set(c.room, []).get(c.room));
      const l = S.cards.get(c.room); if (!l.includes(this)) l.push(this);
      this._e.card.setAttribute("aria-label", c.name || c.room);
      setIcon(this._e.icon, c.icon || "mdi:door"); this._base = null;
      this._apply();
    }
    set hass(h) { this._hass = h; S.hass = h; if (!S.sub && !S.tried) subscribe(h); }
    connectedCallback() { if (this._c) { const l = S.cards.get(this._c.room) || S.cards.set(this._c.room, []).get(this._c.room); if (!l.includes(this)) l.push(this); queue(this._c.room); } }
    disconnectedCallback() { this._cancelHold?.(); if (!this._c) return; const l = S.cards.get(this._c.room); if (l) { const i = l.indexOf(this); if (i >= 0) l.splice(i, 1); } }
    getCardSize() { return 1; }
    getGridOptions() { return { columns: (this._c && this._c.columns) || 6, rows: 1 }; }
    _place() {   // the room's power, only where nothing else has to give way: the second line, else the name line (left of the appliance / door icons)
      const e = this._e; if (!e) return;
      const w = String((S.vals[this._c.room] || {}).power || "");
      e.w1.style.display = e.w2.style.display = "none"; e.l1.style.paddingRight = "";
      if (!w || !e.card.clientWidth) return;
      const fits = (el, pw) => { pw.lastChild.textContent = w; pw.style.display = "flex"; if (el.scrollWidth <= el.clientWidth) return true; pw.style.display = "none"; return false; };
      if (fits(e.s, e.w2)) return;
      const a = getComputedStyle(e.card, "::after"), aw = a.content !== "none" && a.display !== "none" ? (parseFloat(a.width) || 0) : 0;
      e.l1.style.paddingRight = aw ? aw + 6 + "px" : "";
      if (!fits(e.p, e.w1)) e.l1.style.paddingRight = "";
    }
    _apply() {
      const c = this._c, e = this._e; if (!c || !e) return;
      const v = S.vals[c.room] || {};
      const mark = v.playing === "music" ? " ♫" : v.playing === "video" ? " 🎬" : "";
      const key = JSON.stringify(v); if (key === this._key) return; this._key = key;
      e.p.textContent = (c.name || c.room) + mark;
      { const cx = (YadashRoomTile.cv = YadashRoomTile.cv || document.createElement("canvas")).getContext("2d"); cx.font = "500 14px " + (getComputedStyle(e.p).fontFamily || "sans-serif");
        this.style.setProperty("--app-name", Math.ceil(cx.measureText(e.p.textContent).width) + "px"); }   // the name's full width: the appliance icons may use the rest of the line (assets.py APPLIANCE_CSS)
      const txt = typeof v.state === "string" && v.state ? v.state : (c.subtitle || "");
      e.s.replaceChildren(...txt.split(/(mdi:[a-z0-9-]+)/).map((t, i) => { if (i % 2 === 0) return document.createTextNode(t); const ic = document.createElement("ha-icon"); ic.setAttribute("icon", t); return ic; }));   // an "mdi:name" token in the status text becomes a small grey icon
      e.ic.style.setProperty("--ic", colour(v.color));
      const bg = typeof v.bg === "string" ? v.bg : ""; this.style.setProperty("--glass-rim-tint", /^rgba?\(/.test(bg) ? bg : "");   // the glass rim reflects the light colour (glass.js RIM_CSS)
      if (bg) this.style.setProperty("--room-bg", /^rgba?\(/.test(bg) ? "color-mix(in oklab, " + bg + " var(--yadash-soft-mix, 100%), white)" : bg);
      else this.style.removeProperty("--room-bg");
      const al = String(v.alert == null ? "0" : v.alert), red = !(al === "0" || al === ""), low = !red && (parseInt(v.battery, 10) || 0) > 0;   // red wins over a low battery
      this.style.setProperty("--room-alert", red || low ? "block" : "none"); e.al.classList.toggle("bat", low);
      const motion = truthy(v.motion), pet = truthy(v.pet);
      let bi = "", bc = "var(--info-color, #2196f3)";
      if (c.pet && c.badge_first === "pet") { bi = pet ? "mdi:paw" : motion ? "mdi:motion-sensor" : ""; bc = pet ? "var(--orange-color, #ff9800)" : bc; }
      else { bi = motion ? "mdi:motion-sensor" : c.pet && pet ? "mdi:paw" : ""; if (c.pet && pet && !motion) bc = "var(--orange-color, #ff9800)"; }
      e.badge.style.display = bi ? "flex" : "none"; if (bi) { e.bicon.setAttribute("icon", bi); e.badge.style.setProperty("--bd", bc); }
      const applianceVars = Object.keys(v).filter(k => k.startsWith("app_"));
      for (const k of this._applianceVars || []) if (!applianceVars.includes(k)) this.style.removeProperty("--" + k.replace(/_/g, "-"));
      for (const k of applianceVars) this.style.setProperty("--" + k.replace(/_/g, "-"), String(v[k]));
      this._applianceVars = applianceVars;
      requestAnimationFrame(() => this._place());
    }
    _wire() {
      const card = this._e.card; let t = 0, held = false, pointer = null;
      card.setAttribute("role", "button"); card.tabIndex = 0;
      card.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        ev.preventDefault();
        if (!ev.repeat) this._tap();
      });
      const down = ev => {
        if (ev.button !== 0 || !ev.isPrimary || pointer != null) return;
        pointer = ev.pointerId;
        held = false;
        t = setTimeout(() => { held = true; this._hold(); }, 500);
      };
      const up = ev => {
        if (ev && ev.pointerId !== pointer) return;
        clearTimeout(t);
        pointer = null;
      };
      this._cancelHold = up;
      card.addEventListener("pointerdown", down); card.addEventListener("pointerup", up); card.addEventListener("pointerleave", up); card.addEventListener("pointercancel", up);
      card.addEventListener("click", () => { if (held) { held = false; return; } this._tap(); });
      card.addEventListener("contextmenu", (ev) => ev.preventDefault());
    }
    _tap() {
      const a = (this._c.tap_action || {}), p = a.navigation_path;
      const ed = window.__yadashEditApi && window.__yadashEditApi.state && window.__yadashEditApi.state.edit;
      if (this._c.empty && !ed) { toast(this._c.empty); return; }   // the room's pop-up has nothing to show (the generator says so): a short notice, no empty pop-up; edit mode opens it (the room's settings)
      if (a.action === "navigate" && typeof p === "string") { history.pushState(null, "", p); window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } })); }
    }
    _hold() {
      const a = this._c.hold_action, h = this._hass; if (!a || !h || a.action !== "perform-action" || !a.perform_action) return;
      let [d, s] = a.perform_action.split(".");
      const ids = [].concat((a.data && a.data.lights) || (a.target && a.target.entity_id) || []);
      const on = !ids.some((e) => h.states[e] && h.states[e].state === "on");   // any light on: the hold turns the room off, else on
      if (d === "light" && s === "toggle") s = on ? "turn_on" : "turn_off";   // a plain toggle would flip each light on its own
      h.callService(d, s, a.data || {}, a.target || undefined);
      if (ids.length) popup(this._c.name || this._c.room, on, h);
    }
  }
  customElements.define("yadash-room-tile", YadashRoomTile);
  const emptyLink = () => {   // a link straight to an empty room (#room-..., typed or saved): the same notice as a tap, no empty pop-up (edit mode still opens it)
    const h = location.hash; if (!/^#room-/.test(h) || (window.__yadashEditApi && window.__yadashEditApi.state && window.__yadashEditApi.state.edit)) return false;
    const c = [...TILES].filter((t) => t.isConnected).map((t) => t._c || {}).find((c) => c.empty && (c.tap_action || {}).navigation_path === h); if (!c) return false;
    toast(c.empty); history.replaceState(history.state, "", location.pathname + location.search); window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: true } })); return true;
  };
  window.addEventListener("hashchange", emptyLink); window.addEventListener("location-changed", () => setTimeout(emptyLink, 0));
  for (const ms of [0, 600, 1500, 3000]) setTimeout(emptyLink, ms);   // a page opened with the link: once the tiles are there
  window.customCards = window.customCards || []; window.customCards.push({ type: "yadash-room-tile", name: "YADASH room tile", preview: false });
})();
