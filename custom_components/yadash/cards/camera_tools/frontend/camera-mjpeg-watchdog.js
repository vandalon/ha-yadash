// Keeps MJPEG camera streams running in Home Assistant's own camera view (ha-camera-stream: picture-entity / picture-glance
// with camera_view: live, the camera more-info dialog) for cameras that stream MJPEG (no HLS / WebRTC, e.g. the MJPEG integration).
// Such a stream is one endless <img> download: once it breaks (the browser or app was in the background, screen lock, Wi-Fi drop,
// Home Assistant restart or reconnect, the camera paused) it stays frozen or blank until the page is refreshed.
// This restarts it (fresh URL with the camera's current access token) when:
//   - the picture has not changed for stall_s seconds while on screen (checked every check_s on a 16x16 sample; a camera that always
//     sends the same picture is left alone after 3 restarts that brought no change),
//   - the stream failed to load (retried with a growing pause, up to 30 s),
//   - the page comes back to the front (visibilitychange / pageshow), the network comes back (online), or Home Assistant reconnects.
// Options (optional): window.CAMERA_MJPEG_WATCHDOG = { enabled: true, stall_s: 20, check_s: 5, restart_on_resume: true }
(() => {
  if (window.__camMjpegWatchdog) return; window.__camMjpegWatchdog = true;
  const O = Object.assign({ enabled: true, stall_s: 20, check_s: 5, restart_on_resume: true }, window.CAMERA_MJPEG_WATCHDOG || {});
  if (O.enabled === false) return;
  const STALL = Math.max(5, +O.stall_s || 20) * 1000, EVERY = Math.max(1, +O.check_s || 5) * 1000;
  const RE = /\/api\/camera_proxy_stream\/([a-z_]+\.[a-z0-9_]+)/;
  const imgs = new Map();   // img -> { entity, sig, since, fails, noChange, started }
  const hass = () => { const ha = document.querySelector("home-assistant"); return ha && ha.hass; };
  const cv = document.createElement("canvas"); cv.width = cv.height = 16;
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  const onScreen = el => { const r = el.getBoundingClientRect(); return r.width > 20 && r.height > 20 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };

  const url = (img, s) => {   // the stream URL with the token Home Assistant has now (it rotates every few minutes)
    const st = (hass() || {}).states, o = st && st[s.entity], tok = o && o.attributes && o.attributes.access_token;
    const base = tok ? `/api/camera_proxy_stream/${s.entity}?token=${tok}` : img.src.replace(/[?&]_r=\d+/, "");
    return base + (base.includes("?") ? "&" : "?") + "_r=" + Date.now();
  };
  const restart = (img, why) => {
    const s = imgs.get(img); if (!s || !img.isConnected || RE.exec(img.src)?.[1] !== s.entity) return;
    s.sig = null; s.since = Date.now(); s.started = Date.now();
    img.src = url(img, s);
    if (window.CAMERA_MJPEG_WATCHDOG_DEBUG) console.info("camera-mjpeg-watchdog: restart", s.entity, why);
  };
  const track = img => {
    const m = img && img.src && RE.exec(img.src); if (!m) return;
    const s = imgs.get(img);
    if (s) {
      if (s.entity !== m[1]) Object.assign(s, { entity: m[1], sig: null, since: Date.now(), fails: 0, noChange: 0, started: Date.now() });
      return;
    }
    const n = { entity: m[1], sig: null, since: Date.now(), fails: 0, noChange: 0, started: Date.now() }; imgs.set(img, n);
    img.addEventListener("error", () => {   // failed to load: try again, waiting longer each time (2, 4, 8 ... 30 s)
      if (!RE.test(img.src)) return;
      n.started = Date.now() + 30000;   // the retry below owns it (no "no picture" restart meanwhile)
      const source = img.src, t = Math.min(30000, 2000 * 2 ** Math.min(n.fails++, 4));
      setTimeout(() => { if (imgs.get(img) === n && img.src === source) restart(img, "error"); }, t);
    });
    img.addEventListener("load", () => { n.fails = 0; });
  };
  const sample = img => {   // tiny picture of the current frame; null if it cannot be read
    if (!img.naturalWidth) return null;
    try { ctx.drawImage(img, 0, 0, 16, 16); return ctx.getImageData(0, 0, 16, 16).data.join(","); } catch (e) { return null; }
  };
  setInterval(() => {
    if (document.hidden) return;
    const now = Date.now();
    imgs.forEach((s, img) => {
      if (!img.isConnected) { imgs.delete(img); return; }
      if (!RE.test(img.src) || !onScreen(img)) { s.since = now; s.sig = null; return; }
      if (!img.naturalWidth) { if (now - s.started > STALL) restart(img, "no picture"); return; }   // never got a first frame
      const sig = sample(img); if (sig === null) return;
      if (sig !== s.sig) { if (s.sig !== null) s.noChange = 0; s.sig = sig; s.since = now; return; }
      if (now - s.since < STALL || s.noChange >= 3) return;   // the same picture for a while (3 restarts without change: a still camera, leave it)
      s.noChange++; restart(img, "stalled");
    });
  }, EVERY);

  const all = why => setTimeout(() => imgs.forEach((s, img) => { if (img.isConnected && RE.test(img.src)) restart(img, why); }), 500);
  if (O.restart_on_resume !== false) {
    let hiddenAt = 0;
    document.addEventListener("visibilitychange", () => { if (document.hidden) hiddenAt = Date.now(); else if (hiddenAt) all("resume"); });
    addEventListener("pageshow", e => { if (e.persisted) all("pageshow"); });
    addEventListener("online", () => all("online"));
    let conn = null; const hook = () => {   // Home Assistant reconnected (restart, network): the old stream request is dead
      const c = (hass() || {}).connection; if (!c || c === conn) return; conn = c;
      c.addEventListener("ready", () => all("reconnect"));
    };
    setInterval(hook, 2000); hook();
  }

  customElements.whenDefined("ha-camera-stream").then(() => {   // HA's camera view: pick up its <img> after each render
    const P = customElements.get("ha-camera-stream").prototype; if (P.__mjpegWd) return; P.__mjpegWd = true;
    const up = P.updated;
    P.updated = function (ch) { if (up) up.call(this, ch); const img = this.shadowRoot && this.shadowRoot.querySelector("img"); if (img) track(img); };
  });
  window.cameraMjpegWatchdog = { restartAll: () => all("manual"), streams: () => [...imgs.values()].map(s => s.entity) };
})();
