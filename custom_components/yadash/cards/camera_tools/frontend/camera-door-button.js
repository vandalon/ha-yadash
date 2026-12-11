// Door opener button on scrypted-camera-card: a round icon button (same look as the PTZ buttons) at the bottom of the video that triggers a door (electric strike, gate, garage door).
// Opt in per card with the `door` option holding the entity that opens the door:
//   door: lock.front_door_opener                     # shorthand
//   door: { entity: lock.x,        # lock (unlock), button (press), switch/input_boolean (turn_on), script (turn_on), cover (open)
//           label: "Open door",    # accessible name / tooltip (icon only)
//           done_label: "Opened",  # tooltip + check icon for 3 s after a press
//           hold: false }          # true = needs a long press (500 ms) to avoid accidental opening
// Taps on the button are ignored by the card's other gestures (PTZ, fullscreen).
(() => {
  if (window.__camDoor) return; window.__camDoor = true;
  const TAG = "scrypted-camera-card";
  const ICON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M19 19V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v14H3v2h18v-2h-2m-6-6a1 1 0 1 1 0-2 1 1 0 0 1 0 2m4-8v14h-4l-2 .5V5h6Z"/></svg>';
  const DONE = '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M21 7 9 19l-5.5-5.5 1.41-1.41L9 16.17 19.59 5.59 21 7Z"/></svg>';
  const SERVICE = { lock: ["lock", "unlock"], button: ["button", "press"], cover: ["cover", "open_cover"], script: ["script", "turn_on"] };
  const open = (id) => {
    const ha = document.querySelector("home-assistant");
    if (!id || !ha || !ha.hass) return;
    const [d, s] = SERVICE[id.split(".")[0]] || ["homeassistant", "turn_on"];
    ha.hass.callService(d, s, { entity_id: id });
  };
  const attach = (card) => {
    let cfg = card._config && card._config.door;
    if (typeof cfg === "string") cfg = { entity: cfg };
    if (!cfg || !cfg.entity || card.__doorOn) return;
    card.__doorOn = true;
    const label = cfg.label || "Open door", done = cfg.done_label || "Opened";
    const mount = () => {
      const v = card._video, host = v && v.parentElement;
      if (!host || (card.__doorBtn && card.__doorBtn.isConnected)) return !!host;
      if (getComputedStyle(host).position === "static") host.style.position = "relative";
      const b = document.createElement("button");
      b.setAttribute("aria-label", label);
      b.style.cssText = "position:absolute;left:50%;transform:translateX(-50%);bottom:12px;z-index:4;width:40px;height:40px;padding:0;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;"
        + "background:rgba(0,0,0,.38);color:#fff;opacity:.8;border:1px solid rgba(255,255,255,.28);box-shadow:0 1px 4px rgba(0,0,0,.35);-webkit-backdrop-filter:var(--yadash-lite-blur,blur(3px));backdrop-filter:var(--yadash-lite-blur,blur(3px));-webkit-tap-highlight-color:transparent;touch-action:manipulation";
      const set = (t, done) => { b.innerHTML = done ? DONE : ICON; b.title = t; b.setAttribute("aria-label", t); b.style.color = done ? "#4ade80" : "#fff"; };
      set(label);
      let busy = false, timer = null;
      const fire = () => {
        if (busy) return; busy = true;
        window.dispatchEvent(new CustomEvent("haptic", { detail: "medium" }));
        try { navigator.vibrate && navigator.vibrate(15); } catch (_) {}
        open(cfg.entity); set(done, true);
        setTimeout(() => { busy = false; set(label); }, 3000);
      };
      if (cfg.hold) {
        b.addEventListener("pointerdown", () => { clearTimeout(timer); timer = setTimeout(fire, 500); });
        ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => b.addEventListener(ev, () => clearTimeout(timer)));
      } else b.addEventListener("click", (e) => { e.stopPropagation(); fire(); });
      host.appendChild(b);
      card.__doorBtn = b;
      return true;
    };
    // the video element appears once the stream connects, and the card may rebuild its DOM: (re)mount while it is on screen
    let n = 0; const poll = setInterval(() => { if (!card.isConnected || ++n > 120 || mount()) clearInterval(poll); }, 500);
    if ("IntersectionObserver" in window) new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) mount(); }, { threshold: [0, 0.5] }).observe(card);
  };
  customElements.whenDefined(TAG).then(() => {
    const P = customElements.get(TAG).prototype;
    const sc = P.setConfig, cc = P.connectedCallback;
    P.setConfig = function (...a) { const r = sc && sc.apply(this, a); attach(this); return r; };
    P.connectedCallback = function (...a) { const r = cc && cc.apply(this, a); attach(this); return r; };
    document.querySelectorAll(TAG).forEach(attach);
  });
})();
