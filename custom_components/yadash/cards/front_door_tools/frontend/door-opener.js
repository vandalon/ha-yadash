/* door-opener: while the more-info dialog of a camera is open (it has the "Start talking" button), a separate floating "Open door" button
   shows above it. HA's more-info view itself is not touched. The button calls lock.unlock on the door opener lock.
   Auto-loaded by custom_components/front_door_tools, no card config. Options via window.DOOR_OPENER = { camera: "camera.x", lock: "lock.y", label: "Open door", doneLabel: "Opened" }
   (several doors: window.DOOR_OPENER = [ {...}, {...} ]). Reaches into the more-info dialog element (_entityId), re-check after big frontend updates. */
(() => {
  if (window.__doorOpener) return; window.__doorOpener = true;
  const CFG = [].concat(window.DOOR_OPENER || []);
  let el = null, cur = null, busy = 0;
  const ha = () => document.querySelector("home-assistant");
  const openId = () => { const d = ha() && ha().shadowRoot && ha().shadowRoot.querySelector("ha-more-info-dialog"); return d && d._entityId; };
  const hide = () => { if (el) { el.remove(); el = null; cur = null; } };
  const show = c => {
    if (el && cur === c) return; hide(); cur = c;
    el = document.createElement("button");
    el.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:max(28px,env(safe-area-inset-bottom,0px));z-index:2147482500;display:flex;align-items:center;gap:8px;height:52px;padding:0 26px;border:0;border-radius:26px;background:#22c55e;color:#fff;font:600 16px/1 var(--paper-font-body1_-_font-family,Roboto,sans-serif);box-shadow:0 4px 18px rgba(0,0,0,.45);cursor:pointer;-webkit-tap-highlight-color:transparent";
    const lab = t => `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M19 19V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v14H3v2h18v-2h-2m-6-6a1 1 0 1 1 0-2 1 1 0 0 1 0 2m4-8v14h-4l-2 .5V5h6Z"/></svg>${t}`;
    el.innerHTML = lab(c.label || "Open door");
    const button = el;
    el.onclick = async () => {
      if (busy) return; busy = 1; window.dispatchEvent(new CustomEvent("haptic", { detail: "medium" })); try { navigator.vibrate && navigator.vibrate(15); } catch (e) {}
      button.innerHTML = lab("Opening…"); button.disabled = true;
      try {
        const h = ha()?.hass;
        if (!h) throw new Error("Home Assistant is unavailable");
        await h.callService("lock", "unlock", { entity_id: c.lock });
        const state = ha()?.hass?.states?.[c.lock]?.state;
        button.innerHTML = lab(["unlocked", "open"].includes(state) ? (c.doneLabel || "Opened") : "Command sent");
      } catch (e) {
        button.innerHTML = lab("Could not open");
      }
      setTimeout(() => { busy = 0; if (el === button) { button.disabled = false; button.innerHTML = lab(c.label || "Open door"); } }, 3000);
    };
    document.body.appendChild(el);
  };
  setInterval(() => { const id = openId(), c = id && CFG.find(x => x.camera === id); if (c) show(c); else hide(); }, 400);
})();
