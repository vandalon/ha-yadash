/* media-carousel: custom:media-carousel, a swipeable set of slides in one spot (e.g. the Sonos / Apple TV / TV player of a room),
   tied to an input_select. Every slide renders its cards as if the select were already on that slide's option, so the next
   slide is really there while you drag: it follows the finger and snaps in (or springs back). A swipe selects the option;
   when the select (or anything in `when`) changes on its own, the carousel slides to the slide that now applies.
   Auto-loaded by custom_components/media_carousel (no dashboard resource).

   type: custom:media-carousel
   entity: input_select.living_room_media   the select a swipe changes (input_select.select_option / select.select_option);
                                            optional: without it the carousel keeps its own slide (per screen, starts at the first)
   slides:
     - option: Music                        the select option of this slide
       when: [conditions]                   when this slide is the one shown, in dashboard condition syntax (state, numeric_state,
                                            user, screen, and / or / not); default: the select is on `option`. First match wins.
       cards: [...]                         the slide's cards; conditional cards inside see the select on `option`
   loop: true                               swiping past the last slide gives the first
   gap: 8px                                 between visible cards of one slide
   on_load: [{option, when}]                when the dashboard loads (or the app comes back after a minute): the first rule whose `when` applies picks
                                            that slide (sets the select), e.g. the player that is active; a rule without `when` always applies; none = no change
   static: auto                             true = no swiping: only the slide that applies is shown, and slides are only built when shown (lighter);
                                            false (default) = swipeable carousel
   debug: false                             log every gesture step to the Home Assistant log
   Conditions also take `attribute` on a state condition (that attribute instead of the state).
   Switch chips: a card in a slide with tap_action {action: fire-dom-event, media_carousel: <option>} jumps to that slide (no select needed).
   Tip: give the card itself `visibility` = any slide's `when`, so it takes no room when no slide applies. */
(() => {
  if (customElements.get("media-carousel")) return;
  const EASE = "cubic-bezier(.22,.7,.2,1)", MS = 300;
  const list = v => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
  // dashboard conditions (the subset the visibility editor writes); an unknown type counts as met
  function met(c, hass) {
    if (!c) return true;
    const t = c.condition || (c.entity || c.entity_id ? "state" : "");
    const sub = list(c.conditions);
    if (t === "and") return sub.every(x => met(x, hass));
    if (t === "or") return sub.some(x => met(x, hass));
    if (t === "not") return !sub.some(x => met(x, hass));
    if (t === "user") return list(c.users).includes(hass.user && hass.user.id);
    if (t === "screen") { try { return matchMedia(c.media_query).matches; } catch (e) { return true; } }
    const st = hass.states[c.entity || c.entity_id], av = c.attribute && st ? st.attributes[c.attribute] : undefined, v = !st ? "unavailable" : c.attribute ? (av === undefined || av === null ? "" : String(av)) : st.state;   // attribute: compare that attribute ("" when it is missing)
    if (t === "state") {
      if (c.state !== undefined) return list(c.state).map(String).includes(v);
      if (c.state_not !== undefined) return !list(c.state_not).map(String).includes(v);
      return true;
    }
    if (t === "numeric_state") {
      const n = parseFloat(v); if (isNaN(n)) return false;
      if (c.above !== undefined && !(n > parseFloat(c.above))) return false;
      if (c.below !== undefined && !(n < parseFloat(c.below))) return false;
      return true;
    }
    return true;
  }
  const allMet = (conds, hass) => list(conds).every(c => met(c, hass));
  // hass as a slide sees it: the select already on the slide's option (a Proxy over states, no copy of every entity)
  function patched(hass, ent, opt) {
    if (!hass || !ent || opt === undefined) return hass;
    const st = hass.states[ent] || { entity_id: ent, attributes: {} }, ps = { ...st, state: String(opt) };
    let states;
    try { states = new Proxy(hass.states, { get: (t, k) => (k === ent ? ps : t[k]) }); }
    catch (e) { states = { ...hass.states, [ent]: ps }; }
    return { ...hass, states };
  }
  const skipEl = n => n && n.nodeType === 1 && (n.__ptzOn || /^(input|textarea|select|button)$/.test(n.localName) || /slider/.test(n.localName) || (n.dataset && n.dataset.noSwipe !== undefined)
    || (typeof n.className === "string" && /(^|\s|-)(range|slider)(\s|-|$)/.test(n.className)));

  const CSS = `
:host{display:block}
.vp{position:relative;touch-action:pan-y}
.vp.anim{overflow:hidden;transition:height ${MS}ms ${EASE}}
.sl{display:flex;flex-direction:column;gap:var(--media-carousel-gap,8px);width:100%;box-sizing:border-box}
.sl.on{position:relative}   /* switch chips (fire-dom-event media_carousel) sit absolute in the shown slide */
.sl:not(.on){position:absolute;top:0;left:0;visibility:hidden;opacity:0;pointer-events:none}
.sl:not(.on):not(.peek){translate:-300vw 0}   /* parked off screen too: overlay chips inside a hidden slide (z-index, absolute) were still painted on iOS */
.sl.peek{visibility:visible;opacity:1}
.sl>[hidden],.it[hidden]{display:none !important}
.it>*{display:block}`;

  class MediaCarousel extends HTMLElement {
    constructor() {
      super();
      this._cur = -1; this._slides = [];
      const r = this.attachShadow({ mode: "open" });
      r.innerHTML = `<style>${CSS}</style><div class="vp"></div>`;
      this._vp = r.querySelector(".vp");
      this._wire();
    }
    static getStubConfig() { return { entity: "", slides: [] }; }
    static getConfigElement() { return document.createElement("media-carousel-editor"); }
    getCardSize() { return 3; }
    getGridOptions() { return { columns: 12, rows: "auto" }; }
    // Home Assistant can briefly hide a conditional card before its select state arrives.
    get connectedWhileHidden() { return !!this._pend; }
    setConfig(c) {
      if (!c || !Array.isArray(c.slides) || !c.slides.length) throw new Error("media-carousel: `slides` is required");
      if (this._c && JSON.stringify(this._c) === JSON.stringify(c)) return;
      const same = this._c && this._c.entity === c.entity && this._c.static === c.static &&
        JSON.stringify(this._c.slides) === JSON.stringify(c.slides);
      // Keep the swipe and pending selection while the same slides are still mounted.
      if (!same) this._resetInteraction();
      this._c = c;
      if (c.gap !== undefined) this.style.setProperty("--media-carousel-gap", typeof c.gap === "number" ? c.gap + "px" : c.gap); else this.style.removeProperty("--media-carousel-gap");
      if (!same) this._build(); else this._sync();
      this._watchScreens();
    }
    set hass(h) {
      this._hass = h; if (!this._c) return;
      this._slides.forEach((s, i) => { if (this._cur < 0 || i === this._cur || s.el.classList.contains("peek")) this._feed(s); else s.stale = true; });   // hidden slides catch up when they are shown (less work per state change on slow devices)
      if (this._loadPending && h.states) { this._loadPending = false; this._onLoad(); }
      else this._live();
      this._sync();
    }
    _busy() { return (this._touch && Date.now() - this._touch < 10000) || this._drag || this._anim; }   // a finger / mouse on the strip (10 s safety), a drag or a slide animation
    _live() {   // on_load also live: when the rule that applies changes (a TV turns on, a player starts), pick again; a pick by hand stays until then
      const rules = list(this._c.on_load); if (!rules.length || !this._hass || !this.isConnected) return;
      const r = rules.find(x => x && x.option !== undefined && allMet(x.when, this._hass)), key = r ? String(r.option) : "";
      if (this._lk === undefined) { this._lk = key; return; }
      if (key === this._lk) return;
      clearTimeout(this._liveT);
      if (this._busy() || Date.now() - (this._touchEnd || 0) < 1500 || this._pend) { this._liveT = setTimeout(() => this._live(), 1600); return; }   // not while the user touches or swipes the carousel: after the touch ends plus a short pause
      this._lk = key; if (r) this._onLoad();
    }
    connectedCallback() {   // on_load: once per page load (or card mount) and when the app comes back after a while
      this._watchScreens();
      for (const type of ["pointerup", "pointercancel", "touchend", "touchcancel"]) addEventListener(type, this._lift, true);
      if (!this._llc) { this._llc = e => { const o = e.detail && e.detail.media_carousel; if (o === undefined) return; e.stopPropagation(); const i = this._slides ? this._slides.findIndex(x => String(x.option) === String(o)) : -1; if (i >= 0) { this._waitFor(i); this._slideTo(i, i > this._cur ? 1 : -1, 0, () => this._select(o)); } }; this.addEventListener("ll-custom", this._llc); }   // a chip in a slide (tap_action fire-dom-event, media_carousel: option) jumps to that slide
      if (!this._loaded) { this._loaded = true; this._loadPending = true; }
      if (this._hass && this._c) this.hass = this._hass;
      if (!this._vis) { this._vis = () => { if (document.hidden) this._hiddenAt = Date.now(); else if (this._hiddenAt && Date.now() - this._hiddenAt > 60000) { this._hiddenAt = 0; this._loadPending = true; if (this._hass) { this._loadPending = false; this._onLoad(); } } }; document.addEventListener("visibilitychange", this._vis); }
    }
    disconnectedCallback() {
      this._resetInteraction();
      this._clearScreens();
      for (const type of ["pointerup", "pointercancel", "touchend", "touchcancel"]) removeEventListener(type, this._lift, true);
      if (this._vis) { document.removeEventListener("visibilitychange", this._vis); this._vis = null; }
    }
    _waitFor(i) {
      clearTimeout(this._selectionTimer);
      const pending = this._pend = { i };
      this._selectionTimer = setTimeout(() => {
        if (this._pend !== pending) return;
        this._pend = null;
        this._sync();
      }, 4000);
    }
    _resetInteraction() {
      this._endGesture?.();
      for (const timer of [this._selectionTimer, this._syncT, this._liveT]) clearTimeout(timer);
      this._pend = this._touch = null;
      this._anim = this._drag = false;
      this._cancelMotion();
      this._slides.forEach(s => { s.el.classList.remove("peek"); s.el.style.transform = ""; });
      this._vp.style.overflow = "";
    }
    _cancelMotion() {
      const motion = this._motion;
      this._motion = null;
      motion?.slides?.forEach(el => { el.style.transition = ""; });
      motion?.animations.forEach(animation => animation.cancel());
      this._vp.classList.remove("anim");
      this._vp.style.height = "";
    }
    _clearScreens() {
      for (const query of this._screens || []) query.removeEventListener("change", this._screenChanged);
      this._screens = [];
    }
    _watchScreens() {
      this._clearScreens();
      if (!this.isConnected || !this._c) return;
      const queries = new Set();
      const visit = value => {
        if (!value || typeof value !== "object") return;
        if (value.condition === "screen" && value.media_query) queries.add(value.media_query);
        for (const child of Object.values(value)) visit(child);
      };
      visit(this._c);
      this._screenChanged = () => { if (this._hass) this.hass = this._hass; };
      for (const query of queries) {
        const media = matchMedia(query);
        media.addEventListener("change", this._screenChanged);
        this._screens.push(media);
      }
    }
    _onLoad() {   // the first on_load rule that applies picks the slide (sets the select), e.g. the player that is active
      const rules = list(this._c.on_load); if (!rules.length || !this.isConnected) return;
      const r = rules.find(x => x && x.option !== undefined && allMet(x.when, this._hass)); this._lk = r ? String(r.option) : ""; if (!r) return;
      const sel = this._c.entity && this._hass.states[this._c.entity];
      this._dbg(`on_load -> ${r.option} (select ${sel ? sel.state : "?"})`);
      if (sel ? String(sel.state) === String(r.option) : !this._c.entity && String(this._opt) === String(r.option)) return;
      const i = this._slides.findIndex(x => String(x.option) === String(r.option));
      if (i >= 0) { this._waitFor(i); this._show(i); }   // show it now, the select follows
      this._select(r.option);
    }
    get hass() { return this._hass; }
    _static() { const c = this._c; return !!c && c.static === true; }
    _fresh(i) {
      const s = this._slides[i]; if (!s) return;
      if (s.mk) { s.items = s.mk(); s.mk = null; s.stale = true; }
      if (s.stale && this._hass) this._feed(s);
    }
    _feed(s) {   // hass for one slide: the select on the slide's option; unwrapped conditional cards shown / hidden here
      s.stale = false;
      const ph = patched(this._hass, this._c.entity, s.option);
      s.items.forEach(it => { if (it.cond) it.w.hidden = !allMet(it.cond, ph); it.k.hass = ph; });
    }

    _build() {
      this._vp.textContent = ""; this._cur = -1;
      const hc = !!customElements.get("hui-card");
      this._slides = this._c.slides.map((s, i) => {
        const el = document.createElement("div"); el.className = "sl"; el.dataset.i = i;
        // a top-level conditional card is unwrapped: the carousel checks its conditions itself, with the select on this slide's option
        // (Home Assistant evaluates conditional cards from its own state and would ignore the slide's view of the select)
        const mk = () => list(s.cards || s.card).map(conf => {
          const cond = conf && conf.type === "conditional" && conf.card ? list(conf.conditions) : null, inner = cond ? conf.card : conf;
          let k;
          if (hc) { k = document.createElement("hui-card"); k.layout = "grid"; k.config = inner; if (typeof k.load === "function") k.load(); }
          else { k = document.createElement("div"); this._helper(k, inner, s.option); }
          const w = document.createElement("div"); w.className = "it"; w.appendChild(k); el.appendChild(w);
          return { w, k, cond };
        });
        const st = this._static();   // static: a slide's cards are only made when it is first shown
        this._vp.appendChild(el);
        const slide = { el, items: st ? [] : mk(), mk: st ? mk : null, get kids() { return this.items.map(x => x.k); }, option: s.option, when: s.when };
        if (this._hass) this._feed(slide);
        return slide;
      });
      this._sync();
    }
    async _helper(holder, conf, opt) {   // no hui-card (old Home Assistant): plain card elements
      const h = window.loadCardHelpers ? await window.loadCardHelpers() : null; if (!h) return;
      const el = h.createCardElement(conf); el.hass = patched(this._hass, this._c.entity, opt); holder.replaceWith(el);
      this._slides.forEach(x => x.items.forEach(it => { if (it.k === holder) it.k = el; }));
    }
    _active() {   // the slide that applies now (real state)
      const h = this._hass; if (!h) return -1;
      const sel = this._c.entity && h.states[this._c.entity];
      const cur = this._c.entity ? (sel ? String(sel.state) : null) : String(this._opt !== undefined ? this._opt : this._c.slides[0].option);   // no select: own state
      for (let i = 0; i < this._slides.length; i++) {
        const s = this._slides[i];
        if (s.when !== undefined ? allMet(s.when, h) : cur !== null && cur === String(s.option)) return i;
      }
      return -1;
    }
    _empty(i) { const s = this._slides[i]; return !s || s.el.offsetHeight < 4; }
    _neighbour(dir) {   // next / previous slide that has something to show (skips slides empty for this user)
      const n = this._slides.length, loop = this._c.loop !== false;
      for (let k = 1; k < n; k++) {
        let j = this._cur + dir * k;
        if (loop) j = (j % n + n) % n; else if (j < 0 || j >= n) return -1;
        if (j !== this._cur) { this._fresh(j); if (!this._empty(j)) return j; }
      }
      return -1;
    }
    _sync() {
      if (!this._c || this._drag || this._anim) return;
      if (this._touch && Date.now() - this._touch < 10000 && !this._pend) { clearTimeout(this._syncT); this._syncT = setTimeout(() => this._sync(), 400); return; }   // a finger on the carousel: no switch under it (Auto rules), again once it lifts
      const a = this._active();
      if (this._pend) {   // after a swipe: stay on the chosen slide until the select caught up (or 4 s)
        if (a !== this._pend.i) return;
        clearTimeout(this._selectionTimer); this._pend = null;
      }
      if (a === this._cur) return;
      if (this._cur < 0 || a < 0 || !this.isConnected || this._static()) { this._show(a); return; }   // static: no slide animation
      const n = this._slides.length, fwd = ((a - this._cur) % n + n) % n;
      this._slideTo(a, fwd <= n / 2 ? 1 : -1, 0);
    }
    _show(i) {   // no animation
      this._fresh(i);
      if (i !== this._cur && this._c && this._c.debug) this._dbg(`show ${i} heights=${this._slides.map(s => s.el.offsetHeight)}`);
      this._cur = i;
      this._slides.forEach((s, j) => { s.el.classList.toggle("on", j === i); s.el.classList.remove("peek"); s.el.style.transform = ""; });
      this.style.display = i < 0 ? "none" : "";
    }
    // animate from the current slide to slide i; dir 1 = it comes in from the right; dx = where the finger left the current one
    _slideTo(i, dir, dx, after) {
      if (this._motion) { this._cancelMotion(); this._show(this._cur); this._drag = false; }
      const cur = this._slides[this._cur], nxt = this._slides[i], W = this._vp.offsetWidth || innerWidth;
      if (!cur || !nxt || cur === nxt || this._static()) { this._anim = false; this._show(i); if (after) after(); return; }
      this._fresh(i);
      this._anim = true; this.style.display = "";
      const h0 = cur.el.offsetHeight;
      nxt.el.classList.add("peek"); const h1 = nxt.el.offsetHeight;
      const slides = [cur.el, nxt.el];
      cur.el.style.transform = `translateX(${dx}px)`;
      nxt.el.style.transform = `translateX(${dir * W + dx}px)`;
      this._vp.style.height = h0 + "px"; this._vp.classList.add("anim");
      // Continue the drag on the same transform property through to its final position.
      this._vp.offsetHeight;
      slides.forEach(el => { el.style.transition = `transform ${MS}ms ${EASE}`; });
      this._vp.style.height = h1 + "px";
      cur.el.style.transform = `translateX(${-dir * W}px)`;
      nxt.el.style.transform = "translateX(0)";
      const animations = slides.flatMap(el => el.getAnimations().filter(a => a.transitionProperty === "transform"));
      const motion = this._motion = { slides, animations };
      Promise.allSettled(motion.animations.map(a => a.finished)).then(() => {
        if (this._motion !== motion || !this.isConnected) return;
        // The inline transforms already hold the end positions when the transitions end.
        this._cancelMotion();
        this._show(i);
        this._anim = false;
        if (after) after();
        this._sync();
      });
    }
    _dbg(msg) {   // option debug: true -> each step in the Home Assistant log (Settings > System > Logs), at most 40 per minute
      if (!this._c || !this._c.debug || !this._hass) return;
      const now = Date.now(); this._dq = (this._dq || []).filter(t => now - t < 60000); if (this._dq.length >= 40) return; this._dq.push(now);
      // callWS, not callService: a write lost while the app reconnects must not pop up a "connection lost" toast
      if (this._hass.connected === false) return;
      this._hass.callWS({ type: "call_service", domain: "system_log", service: "write",
        service_data: { message: "media_carousel: " + msg, level: "warning", logger: "media_carousel" } }).catch(() => {});
    }
    _select(opt) {
      const h = this._hass, e = this._c.entity; if (opt === undefined) return;
      if (!e) { this._opt = String(opt); this._sync(); return; }   // no select: the carousel's own state
      if (!h) return;
      const pending = this._pend;
      const failed = () => {
        if (!pending || this._pend !== pending) return;
        clearTimeout(this._selectionTimer); this._pend = null; this._sync();
      };
      try {
        Promise.resolve(h.callService(e.split(".")[0] === "select" ? "select" : "input_select",
          "select_option", { entity_id: e, option: String(opt) })).catch(failed);
      } catch (e) { failed(); }
    }
    _wire() {   // pointer drag on the strip: the current slide and its neighbour follow the finger
      const vp = this._vp; let g = null;
      const move = e => {
        if (!g || e.pointerId !== g.id) return;
        const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
        if (!g.on) {
          if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { end(); return; }   // vertical: the page scrolls
          if (Math.abs(dx) < 12 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
          g.on = true; this._drag = true; g.next = this._neighbour(1); g.prev = this._neighbour(-1); this._fresh(g.next); this._fresh(g.prev);
          g.W = vp.offsetWidth || innerWidth;
          [g.next, g.prev].forEach(j => { if (j >= 0) this._slides[j].el.classList.add("peek"); });
          vp.style.overflow = "hidden";
          if (this._c.debug) this._dbg(`drag start cur=${this._cur} next=${g.next} prev=${g.prev} heights=${this._slides.map(s => s.el.offsetHeight)}`);
          if (this._c.debug) this._slides.forEach((sl, i) => this._dbg(`slide ${i} (${sl.option}): ` + sl.kids.map(k => { const e = k._element || k.firstElementChild, h = k.hass, st = h && h.states && h.states[this._c.entity];
            return `${k.localName} hidden=${k.hidden} disp=${k.style.display || "-"} h=${k.offsetHeight} sel=${st ? st.state : "?"} el=${e ? e.localName + " hidden=" + e.hidden + " disp=" + (e.style.display || "-") + " h=" + e.offsetHeight : "none"}`; }).join(" | ")));
        }
        const side = dx < 0 ? g.next : g.prev, x = side >= 0 ? dx : dx / 4;   // nothing that way: it resists
        g.dx = x;
        this._slides[this._cur].el.style.transform = `translateX(${x}px)`;
        if (g.next >= 0) this._slides[g.next].el.style.transform = `translateX(${g.W + x}px)`;
        if (g.prev >= 0 && g.prev !== g.next) this._slides[g.prev].el.style.transform = `translateX(${-g.W + x}px)`;
        if (g.prev >= 0 && g.prev === g.next) this._slides[g.prev].el.style.transform = `translateX(${(x < 0 ? g.W : -g.W) + x}px)`;   // two slides: the other one on the side the finger moves to
      };
      const end = e => {
        removeEventListener("pointermove", move, true); removeEventListener("pointerup", up, true); removeEventListener("pointercancel", cancel, true);
        removeEventListener("touchmove", tmove, true); removeEventListener("touchend", tend, true); removeEventListener("touchcancel", tcancel, true);
        const was = g; g = null; if (!was || !was.on) return was;
        this._dragged = Date.now();
        return was;
      };
      const reset = was => {
        this._slides.forEach((s, j) => { if (j !== this._cur) { s.el.classList.remove("peek"); s.el.style.transform = ""; } });
        vp.style.overflow = "";
      };
      const up = e => {
        if (!g || e.pointerId !== g.id) return;
        const was = end(); if (!was || !was.on) { this._dbg("released before a sideways drag"); return; }
        const dx = was.dx || 0, fast = Math.abs(dx) / Math.max(1, Date.now() - was.t0) > 0.35, dir = dx < 0 ? 1 : -1, j = dir > 0 ? was.next : was.prev;
        const cur = this._slides[this._cur];
        this._dbg(`release dx=${Math.round(dx)} fast=${fast} target=${j}`);
        if (j >= 0 && (Math.abs(dx) > was.W * 0.25 || (fast && Math.abs(dx) > 30))) {
          [was.next, was.prev].forEach(k => { if (k >= 0 && k !== j) { this._slides[k].el.classList.remove("peek"); this._slides[k].el.style.transform = ""; } });
          // Keep the drag positions until the slide animation takes over.
          vp.style.overflow = "";
          this._drag = false;
          this._waitFor(j);
          const opt = this._slides[j].option;
          this._slideTo(j, dir, dx, () => this._select(opt));
        } else {   // spring back: every moved slide eases back to where it was parked
          const xs = el => { const m = /translateX\((-?[\d.]+)px\)/.exec(el.style.transform || ""); return m ? +m[1] : 0; };
          const moved = [cur.el, ...[was.next, was.prev].filter((k, n, l) => k >= 0 && l.indexOf(k) === n).map(k => this._slides[k].el)];
          const animations = moved.map(el => {
            const x = xs(el), to = el === cur.el ? 0 : (x > 0 ? was.W : -was.W); el.style.transform = `translateX(${to}px)`;
            return el.animate([{ transform: `translateX(${x}px)` }, { transform: `translateX(${to}px)` }], { duration: 180, easing: "ease-out" });
          });
          const motion = this._motion = { animations };
          Promise.allSettled(animations.map(a => a.finished)).then(() => {
            if (this._motion !== motion || !this.isConnected) return;
            this._cancelMotion(); cur.el.style.transform = ""; reset(was); this._drag = false; this._sync();
          });
        }
      };
      const cancel = e => { if (!g || e.pointerId !== g.id) return; const was = end(); if (was && was.on) { this._slides[this._cur].el.style.transform = ""; reset(was); this._drag = false; this._sync(); } };
      const start = (id, x, y, path) => {   // one finger / mouse button down on the strip
        if (this._static()) return false;   // static: no swiping, the slide that applies is shown
        if (g || this._anim || this._cur < 0 || this._slides.length < 2) { this._dbg(`start ignored g=${!!g} anim=${!!this._anim} cur=${this._cur}`); return false; }
        const k = path.indexOf(vp), sk = path.slice(0, k < 0 ? path.length : k).find(skipEl);
        if (sk) { this._dbg("start on " + (sk.localName || "?") + "." + (typeof sk.className === "string" ? sk.className : "")); return false; }
        g = { id, x0: x, y0: y, t0: Date.now(), on: false, dx: 0 };
        return true;
      };
      this._endGesture = end;
      const down = () => { this._touch = Date.now(); };
      this._lift = () => { if (this._touch) { this._touch = 0; this._touchEnd = Date.now(); } };   // any touch on the carousel (also on a slider or a button): no live pick meanwhile
      vp.addEventListener("pointerdown", down, true); vp.addEventListener("touchstart", down, { capture: true, passive: true });
      vp.addEventListener("pointerdown", e => {   // mouse / pen; fingers use touch events (iOS: the same path the pop-up swipe uses)
        if (e.pointerType === "touch" || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
        if (start(e.pointerId, e.clientX, e.clientY, e.composedPath())) { addEventListener("pointermove", move, true); addEventListener("pointerup", up, true); addEventListener("pointercancel", cancel, true); }
      });
      const tp = (e, list) => { if (!g) return null; for (const t of list) if ("t" + t.identifier === g.id) return { pointerId: g.id, clientX: t.clientX, clientY: t.clientY }; return null; };
      const tmove = e => { const p = tp(e, e.changedTouches); if (!p) return; move(p); if (g && g.on && e.cancelable) e.preventDefault(); };   // sideways: the page must not move
      const tend = e => { const p = tp(e, e.changedTouches); if (p) up(p); };
      const tcancel = e => { const p = tp(e, e.changedTouches); if (p) cancel(p); };
      vp.addEventListener("touchstart", e => {
        if (e.touches.length !== 1) { if (g) cancel({ pointerId: g.id }); return; }
        const t = e.touches[0];
        if (start("t" + t.identifier, t.clientX, t.clientY, e.composedPath())) { addEventListener("touchmove", tmove, { capture: true, passive: false }); addEventListener("touchend", tend, true); addEventListener("touchcancel", tcancel, true); }
      }, { passive: true });
      vp.addEventListener("click", e => { if (this._dragged && Date.now() - this._dragged < 400) { e.stopPropagation(); e.preventDefault(); } }, true);   // the click after a swipe is not a tap
    }
  }
  customElements.define("media-carousel", MediaCarousel);
  // visual editor for the simple options; the slides, on_load and debug stay in YAML (they hold other cards). Unknown keys are kept, a default is not written.
  class MediaCarouselEditor extends HTMLElement {
    setConfig(c) { this._c = { ...c }; this._draw(); }
    set hass(h) { this._hass = h; if (this._f) this._f.hass = h; }
    _draw() {
      if (!this._f) {
        const f = this._f = document.createElement("ha-form"), L = { entity: ["Select helper", "The input select or select a swipe changes. Empty: the carousel keeps its own slide."], loop: ["Swipe in a loop", "On: swiping past the last slide gives the first. Off: the swipe stops at the ends."], gap: ["Gap between cards", "A CSS size, for example 8px."], static: ["Static mode", "True: no swiping, only the slide that applies is built (lighter). Empty: automatic."] };
        f.computeLabel = s => (L[s.name] || [s.name])[0]; f.computeHelper = s => (L[s.name] || [])[1] || "";
        f.schema = [{ name: "entity", selector: { entity: { domain: ["input_select", "select"] } } }, { name: "loop", selector: { boolean: {} } }, { name: "gap", selector: { text: {} } }, { name: "static", selector: { select: { mode: "dropdown", options: [{ value: "auto", label: "Automatic" }, { value: "true", label: "On" }, { value: "false", label: "Off" }] } } }];
        f.addEventListener("value-changed", e => {
          e.stopPropagation(); const v = { ...(e.detail.value || {}) }, o = { ...this._c };
          if (v.static !== undefined) v.static = v.static === "true" ? true : v.static === "false" ? false : v.static === "auto" ? "auto" : undefined;
          for (const x of f.schema) { const k = x.name; if (v[k] === undefined || v[k] === "" || (k === "static" && v[k] === "auto") || (k === "loop" && v[k] === true)) delete o[k]; else o[k] = v[k]; }
          this._c = o; this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: o }, bubbles: true, composed: true }));
        });
        this.appendChild(f);
      }
      const c = this._c; this._f.hass = this._hass; this._f.data = { loop: true, ...c, static: c.static === true ? "true" : c.static === false ? "false" : "auto", gap: c.gap === undefined ? "" : String(c.gap) };
    }
  }
  customElements.define("media-carousel-editor", MediaCarouselEditor);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "media-carousel", name: "Media carousel", description: "Swipe between players (or any cards) in one spot, tied to an input_select" });
})();
