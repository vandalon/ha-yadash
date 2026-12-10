/* camera-snapshot-card: a camera picture tile that never shows a half or black frame.
   Fresh pictures come from the HA server (custom_components/camera_tools: /api/camera_tools/snapshot/<entity>), which keeps the
   last good one on the server and serves that when the camera is slow, fails or returns a broken picture. In the browser a new
   picture is downloaded and decoded completely first, then faded in over the one on screen.
   config: { type: custom:camera-snapshot-card, entity: camera.x,
             name?: a label on the picture, interval?: seconds between refreshes while visible (default 30, min 5), fit?: cover | contain (default cover),
             tap_action?, hold_action? (standard actions, e.g. { action: navigate, navigation_path: "#room" }),
             grid_options?: { columns, rows } }
   Auto-loaded by custom_components/camera_tools (no dashboard resource). */
// Browser-side memory of the last picture per camera (small JPEG in localStorage, at most once a minute), so a tile that is
// (re)built, e.g. on app start or a dashboard switch, paints the last picture instantly instead of an empty placeholder.
const MEM = new Map(), KEY = "cameraSnapshotCard:";
const remembered = (entity) => {
  if (MEM.has(entity)) return MEM.get(entity).url;
  try { const u = localStorage.getItem(KEY + entity); if (u) { MEM.set(entity, { url: u, at: 0 }); return u; } } catch (e) {}
  return null;
};
const remember = (entity, img) => {
  const m = MEM.get(entity);
  if (m && Date.now() - m.at < 60000) return;
  try {
    const w = Math.min(480, img.naturalWidth), h = Math.round(img.naturalHeight * w / img.naturalWidth);
    if (!w || !h) return;
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    cv.getContext("2d").drawImage(img, 0, 0, w, h);
    const url = cv.toDataURL("image/jpeg", 0.7);
    MEM.set(entity, { url, at: Date.now() });
    localStorage.setItem(KEY + entity, url);
  } catch (e) {}   // storage full or blocked: memory only
};
class CameraSnapshotCard extends HTMLElement {
  setConfig(c) {
    if (!c || !c.entity || !String(c.entity).startsWith("camera.")) throw new Error("camera-snapshot-card: entity (a camera) is required");
    this._c = c; this.toggleAttribute("fixed", typeof (c.grid_options || {}).rows === "number");
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `<style>
      :host{display:block;height:100%}
      ha-card{position:relative;width:100%;height:100%;min-height:56px;aspect-ratio:16/9;overflow:hidden;cursor:pointer;background:var(--ha-card-background,var(--card-background-color,#222))}
      img{position:absolute;inset:0;width:100%;height:100%;object-fit:${c.fit === "contain" ? "contain" : "cover"};display:block}
      :host([fixed]) ha-card{aspect-ratio:auto;min-height:0}   /* a set height (rows): the card fills its cell, never taller (it overlapped the next row) */
      :host([fixed]) img{object-fit:contain}   /* the whole picture fits, with margins where the cell has another shape (owner 2026-12-10) */
      #b{opacity:0;transition:opacity .35s ease}
      #b.on{opacity:1}
      ha-icon{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);--mdc-icon-size:28px;color:var(--secondary-text-color);opacity:.5}
      ha-icon.hide{display:none}
      #n{position:absolute;left:0;right:0;bottom:0;padding:16px 12px 8px;font-size:14px;font-weight:500;color:#fff;background:linear-gradient(transparent,rgba(0,0,0,.55));pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    </style><ha-card><ha-icon icon="mdi:cctv"></ha-icon><img id="a" alt="" hidden><img id="b" alt="" hidden><div id="n" hidden></div></ha-card>`;
    const nm = this.shadowRoot.getElementById("n"); if (c.name) { nm.textContent = c.name; nm.hidden = false; }
    this._a = this.shadowRoot.getElementById("a"); this._b = this.shadowRoot.getElementById("b");
    this._ph = this.shadowRoot.querySelector("ha-icon");
    this._seen = null; this._first = true;
    const last = remembered(c.entity);   // last picture this browser saw: on screen at once, no empty tile while the first fetch runs
    if (last) { this._a.src = last; this._a.hidden = false; this._ph.classList.add("hide"); }
    const card = this.shadowRoot.querySelector("ha-card");
    let st = null, timer = null;
    const act = (action) => this.dispatchEvent(new CustomEvent("hass-action", { bubbles: true, composed: true, detail: { config: { entity: c.entity, tap_action: c.tap_action || { action: "more-info" }, hold_action: c.hold_action || { action: "more-info" } }, action } }));
    card.addEventListener("pointerdown", (e) => { st = { x: e.clientX, y: e.clientY, moved: false, held: false }; timer = setTimeout(() => { if (st && !st.moved) { st.held = true; act("hold"); } }, 500); });
    card.addEventListener("pointermove", (e) => { if (st && Math.hypot(e.clientX - st.x, e.clientY - st.y) > 10) { st.moved = true; clearTimeout(timer); } });
    card.addEventListener("pointerup", () => { clearTimeout(timer); if (st && !st.moved && !st.held) act("tap"); st = null; });
    card.addEventListener("pointercancel", () => { clearTimeout(timer); st = null; });
    this._start();
  }
  set hass(h) { this._hass = h; if (!this._started) this._start(); }
  connectedCallback() { this._start(); }
  disconnectedCallback() { this._stop(); }
  _start() {
    if (!this._c || !this._hass || !this.isConnected || this._started) return;
    this._started = true;
    this._vis = () => { if (document.visibilityState === "visible") this._tick(true); };
    document.addEventListener("visibilitychange", this._vis);
    this._io = new IntersectionObserver((es) => { this._inView = es.some((e) => e.isIntersecting); if (this._inView) this._tick(true); });
    this._io.observe(this);
    this._timer = setInterval(() => this._tick(false), 1000);
  }
  _stop() {
    this._started = false;
    clearInterval(this._timer); if (this._io) this._io.disconnect();
    if (this._vis) document.removeEventListener("visibilitychange", this._vis);
  }
  _tick(force) {   // refresh when due, only while the tile is on screen and the page is visible
    if (this._busy || !this._inView || document.visibilityState !== "visible") return;
    const every = Math.max(5, +this._c.interval || 30) * 1000, now = Date.now();
    if (!force && this._at && now - this._at < every) return;
    if (force && this._at && now - this._at < 2000) return;
    this._load();
  }
  async _load() {
    this._busy = true;
    try {
      // first load of this card: the stored picture at once (instant paint), then the fresh one over it
      const url = "/api/camera_tools/snapshot/" + encodeURIComponent(this._c.entity) + (this._first ? "?cached=1" : "");
      const wasFirst = this._first; this._first = false;
      const r = await this._hass.fetchWithAuth(url);
      if (!r.ok) throw new Error(String(r.status));
      const blob = await r.blob(), stamp = r.headers.get("X-Snapshot-Time") || "";
      this._at = Date.now();
      if (blob.size > 0 && stamp !== this._seen) {
        const obj = URL.createObjectURL(blob);
        const probe = new Image(); probe.src = obj;
        try { await probe.decode(); } catch (e) { URL.revokeObjectURL(obj); throw e; }   // fully decoded before it is shown
        this._show(obj); this._seen = stamp;
        remember(this._c.entity, probe);
      }
      if (wasFirst && r.headers.get("X-Snapshot-Source") === "cached") this._at = 0;   // fetch the fresh one right away
    } catch (e) {
      this._at = Date.now() - Math.max(0, (Math.max(5, +this._c.interval || 30) - 10) * 1000);   // keep what is on screen, retry in ~10 s
    } finally { this._busy = false; }
  }
  _show(obj) {   // new picture on the top layer, fade it in, then it becomes the base layer
    const a = this._a, b = this._b;
    this._ph.classList.add("hide");
    if (a.hidden) { a.src = obj; a.hidden = false; this._old = obj; return; }
    b.hidden = false; b.onload = null; b.src = obj;
    const done = () => { a.src = obj; b.classList.remove("on"); b.hidden = true; if (this._old) URL.revokeObjectURL(this._old); this._old = obj; };
    b.decode().catch(() => {}).then(() => { b.classList.add("on"); setTimeout(done, 400); });
  }
  static getConfigElement() { return document.createElement("camera-snapshot-card-editor"); }
  static getStubConfig(hass) { return { entity: Object.keys(hass.states).find(e => e.startsWith("camera.")) || "" }; }
  getCardSize() { return 5; }
  getGridOptions() { return { columns: 12, rows: "auto", min_columns: 2, min_rows: 1 }; }   // auto: the 16:9 picture sets the height; a number of rows (resize) fills it
}
// visual editor: every option of the card; unknown keys (card_mod, grid_options ...) are kept, a value that equals the default is not written
const SNAP_DEFAULTS = { interval: 30, fit: "cover" };
class CameraSnapshotCardEditor extends HTMLElement {
  setConfig(c) { this._c = { ...c }; this._draw(); }
  set hass(h) { this._hass = h; if (this._f) this._f.hass = h; }
  _draw() {
    if (!this._f) {
      const f = this._f = document.createElement("ha-form");
      const L = { entity: ["Camera", ""], name: ["Name", "A label on the picture. Empty: no label."], interval: ["Refresh every (seconds)", "How often the picture is refreshed while it is visible. Minimum 5. Default 30."], fit: ["Picture fit", "Cover fills the tile and crops the edges. Contain shows the whole picture."], tap_action: ["Tap action", ""], hold_action: ["Hold action", ""] };
      f.computeLabel = s => (L[s.name] || [s.name])[0]; f.computeHelper = s => (L[s.name] || [])[1] || "";
      f.schema = [
        { name: "entity", required: true, selector: { entity: { domain: "camera" } } }, { name: "name", selector: { text: {} } },
        { name: "interval", selector: { number: { min: 5, max: 600, step: 1, mode: "box", unit_of_measurement: "s" } } },
        { name: "fit", selector: { select: { mode: "dropdown", options: [{ value: "cover", label: "Cover (fill the tile)" }, { value: "contain", label: "Contain (whole picture)" }] } } },
        { name: "tap_action", selector: { ui_action: {} } }, { name: "hold_action", selector: { ui_action: {} } }];
      f.addEventListener("value-changed", e => {
        e.stopPropagation(); const v = e.detail.value || {}, n = { ...this._c };
        for (const x of f.schema) { const k = x.name; if (v[k] === undefined || v[k] === "" || (k in SNAP_DEFAULTS && v[k] === SNAP_DEFAULTS[k])) delete n[k]; else n[k] = v[k]; }
        this._c = n; this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: n }, bubbles: true, composed: true }));
      });
      this.appendChild(f);
    }
    this._f.hass = this._hass; this._f.data = { ...SNAP_DEFAULTS, ...this._c };
  }
}
if (!customElements.get("camera-snapshot-card-editor")) customElements.define("camera-snapshot-card-editor", CameraSnapshotCardEditor);
if (!customElements.get("camera-snapshot-card")) customElements.define("camera-snapshot-card", CameraSnapshotCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "camera-snapshot-card", name: "Camera snapshot", description: "Camera picture tile with a server-side cache: no half or black frames" });
