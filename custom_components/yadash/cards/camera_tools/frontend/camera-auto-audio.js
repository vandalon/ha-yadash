// Auto-unmute scrypted-camera-card streams as soon as they are visible and playing (e.g. when a pop-up holding the card opens).
// Hooks the card's own _syncSpeaker (called on every stream connect) and clicks "Sound" once the card is on screen.
// If the browser refuses unmuted playback (no user gesture), it re-mutes and retries on the next tap.
// Opt out per card: add `auto_audio: false` to the card config.
(() => {
  if (window.__camAutoAudio) return; window.__camAutoAudio = true;
  const TAG = "scrypted-camera-card";
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 20 && r.height > 20 && getComputedStyle(el).visibility !== "hidden"; };
  const tryUnmute = (card) => {
    const v = card._video, sp = card._speaker;
    if (!v || !sp || sp.hidden || !v.muted) return true;
    if (card._config && card._config.auto_audio === false) return true;
    if (!visible(card)) return false;
    card._onSpeaker();
    setTimeout(() => {   // refused by the browser? go back to muted and wait for a tap
      if (v.paused || v.muted) {
        if (!v.muted) { v.muted = true; card._syncSpeaker(); }
        v.play().catch(() => {});
        document.addEventListener("pointerdown", () => { if (v.muted && visible(card)) card._onSpeaker(); }, { once: true, capture: true });
      }
    }, 800);
    return true;
  };
  customElements.whenDefined(TAG).then(() => {
    const P = customElements.get(TAG).prototype, orig = P._syncSpeaker;
    if (typeof orig !== "function") return;
    P._syncSpeaker = function (...a) {
      const r = orig.apply(this, a);
      if (this._video && this._video.muted && !this.__aaPoll) {
        let n = 0; this.__aaPoll = setInterval(() => {
          if (!this.isConnected || ++n > 60 || tryUnmute(this)) { clearInterval(this.__aaPoll); this.__aaPoll = null; }
        }, 500);
      }
      return r;
    };
  });
})();
