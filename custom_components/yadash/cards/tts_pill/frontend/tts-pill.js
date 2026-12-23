/* tts-pill: slim text field that speaks the typed text on media players (type + Enter, or the send button that replaces Presets while there is text).
   config: { type: custom:tts-pill, players: [media_player...], placeholder?, engine?: tts entity (default: the voice assistant's, else the first one),
             language?: e.g. "en-US" (default: Home Assistant's language), voice?: a voice of that service (default: its own), script?: a script to call instead
             (gets players, message, language, voice), background?: css, blur?: true, style?: css for the card element (margins, ...), land_style?: extra css in 2-column landscape,
             narrow_style?: extra css on screens up to 767px wide (e.g. position: fixed), intercom?: false hides the mic,
             intercom_max?: seconds (default 60), intercom_auto_send?: seconds of silence after speech that send the clip (default 1.5, 0 = off),
             intercom_wait?: seconds to wait for speech before giving up (default 5, 0 = wait until intercom_max) }
   Intercom (one way): the mic on the left records your voice and announces it on the players (custom_components/tts_pill/intercom.py).
   A clip in which no speech was heard is never sent. Tap = start, tap again = send; or hold while talking and let go = send; or just stop talking (auto send, trailing silence trimmed). From the tap until the clip is done a Cancel chip replaces Presets / send.
   Auto-loaded by custom_components/tts_pill (no dashboard resource). */
// speak a text on players: the card's script when it names one, else the integration's speak command (tts_pill/speak); shared with sonos-favorites
window.ttsPillSpeak = window.ttsPillSpeak || ((hass, c, players, message) => {
  const o = { language: c.language || undefined, voice: c.voice || undefined };
  if (c.script) return hass.callService("script", String(c.script).replace(/^script\./, ""), { players, message, ...o });
  return hass.callWS({ type: "tts_pill/speak", players, message, engine: c.engine || c.tts || undefined, ...o });
});
window.__sfPop = window.__sfPop || (el => { for (let n = el; n; n = n.parentNode || n.host) if (n.localName === "popup-card") return n; return null; });   // the pop-up an element lives in (shared by sonos-favorites, sonos-loading, tts-pill)
class TtsPill extends HTMLElement {
  _fitS() { const P = window.__sfPop(this); this.style.display = P && window.__sfSearch && window.__sfSearch.has(P) ? "none" : "block"; }   // hidden while the full music search is open in this pop-up
  connectedCallback() {
    this._closeMic = e => {
      const popup = window.__sfPop(this);
      if ((popup?._config || popup?._c)?.hash === e.detail?.hash) {
        this._cancelMicStart?.();
        this._micEnd?.(true);
      }
    };
    window.addEventListener("popup-card-closed", this._closeMic);
    this._es = () => this._fitS(); window.addEventListener("sonos-search", this._es); setTimeout(() => this._fitS(), 0);
  }
  setConfig(c) {
    if (!c || !Array.isArray(c.players) || !c.players.length) throw new Error("tts-pill: players is required");
    this._cancelMicStart?.();
    this._micEnd?.(true);
    this._c = c;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    const hint = c.placeholder || "Say something…";
    // narrow_style applies on phone-width screens only (e.g. position: fixed under the top bar); wider screens keep the card in the normal flow
    const mq = matchMedia("(max-width: 767px)");
    const ml = matchMedia("(orientation: landscape) and (min-width: 700px)");   // land_style: two-column landscape layout only
    const place = () => { this.style.cssText = "display:block;" + (c.style || "") + ";" + (mq.matches ? (c.narrow_style || "") : "") + ";" + (ml.matches ? (c.land_style || "") : ""); };
    if (this._mq) { this._mq.removeEventListener("change", this._place); this._ml.removeEventListener("change", this._place); }
    this._mq = mq; this._ml = ml; this._place = place; mq.addEventListener("change", place); ml.addEventListener("change", place); place();
    this.shadowRoot.innerHTML = `<style>
      .pill{display:flex;align-items:center;gap:8px;height:30px;box-sizing:border-box;padding:0 5px 0 11px;border-radius:15px;
        background:${c.background || "rgba(var(--rgb-primary-text-color, 255, 255, 255), .06)"};${c.blur ? "backdrop-filter:var(--yadash-lite-blur,blur(18px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(18px));" : ""}}
      svg{flex:none;width:14px;height:14px;fill:var(--primary-text-color, #fff);opacity:.35}
      .mic{flex:none;display:flex;align-items:center;justify-content:center;width:30px;height:30px;margin:0 -8px 0 -10px;padding:0;border:none;border-radius:50%;background:transparent;cursor:pointer;position:relative;z-index:1;
        touch-action:none;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
      .mic::before{content:"";position:absolute;left:50%;top:50%;width:42px;height:42px;margin:-21px 0 0 -21px;border-radius:50%}   /* 42 px touch circle, reaches outside the pill */
      .mic svg{width:16px;height:16px;opacity:.5;transition:opacity .15s,transform .08s}
      .mic.rec svg{fill:#ff453a;opacity:1;animation:mp 1s ease-in-out infinite}
      .mic.busy svg{opacity:.2}
      @keyframes mp{50%{opacity:.35}}
      .mic.arm svg{fill:#ff9f0a;opacity:1;animation:mb .5s linear infinite}
      @keyframes mb{50%{opacity:.15}}
      /* 16px font scaled down: iOS zooms the page when a focused input is smaller than 16px */
      .iw{flex:1;min-width:0;position:relative;height:30px;margin-right:6px;overflow:hidden}
      input{position:absolute;left:0;top:0;width:123.077%;height:30px;margin:0;padding:0;border:none;outline:none;background:transparent;-webkit-appearance:none;appearance:none;
        color:rgba(var(--rgb-primary-text-color, 255, 255, 255), .8);font-family:inherit;font-size:16px;transform:scale(.8125);transform-origin:left center}
      input::placeholder{color:rgba(var(--rgb-primary-text-color, 255, 255, 255), .43);opacity:1}
      .pbtn{flex:none;border:none;border-radius:10px;height:20px;padding:0 8px;margin:0;background:rgba(var(--rgb-primary-text-color, 255, 255, 255), .06);color:rgba(var(--rgb-primary-text-color, 255, 255, 255), .55);font:inherit;font-size:11px;cursor:pointer}
      .sbtn{flex:none;display:flex;align-items:center;justify-content:center;width:22px;height:22px;border:none;border-radius:50%;padding:0;margin:0 -1px 0 0;background:var(--primary-color, #0a84ff);cursor:pointer;-webkit-tap-highlight-color:transparent}
      .sbtn[hidden],.cbtn[hidden]{display:none}.sbtn svg{width:15px;height:15px;fill:#fff;opacity:1}
      .menu{position:absolute;top:34px;right:0;z-index:10;display:none;flex-direction:column;min-width:170px;padding:4px;border-radius:var(--glass-menu-radius, 14px);background:var(--glass-menu-bg, var(--card-background-color, rgba(44,44,48,.97)));backdrop-filter:var(--yadash-lite-blur,blur(18px));-webkit-backdrop-filter:var(--yadash-lite-blur,blur(18px));box-shadow:var(--glass-menu-shadow, 0 6px 24px rgba(0,0,0,.3))}
      .menu.open{display:flex}
      .menu button{border:none;background:transparent;text-align:left;color:var(--primary-text-color, rgba(255,255,255,.85));font:inherit;font-size:15px;padding:9px 12px;border-radius:10px;cursor:pointer}
      .menu button:active{background:rgba(var(--rgb-primary-text-color, 255, 255, 255), .12)}
    </style>
    <div class="pill">${c.intercom === false ? '<svg viewBox="0 0 24 24"><path d="M12,3C6.5,3 2,6.58 2,11C2.05,13.15 3.06,15.17 4.75,16.5C4.75,17.1 4.33,18.67 2,21C4.37,20.89 6.64,20 8.47,18.5C9.61,18.83 10.81,19 12,19C17.5,19 22,15.42 22,11C22,6.58 17.5,3 12,3Z"/></svg>'
      : '<button class="mic" aria-label="Intercom"><svg viewBox="0 0 24 24"><path d="M12,2A3,3 0 0,1 15,5V11A3,3 0 0,1 12,14A3,3 0 0,1 9,11V5A3,3 0 0,1 12,2M19,11C19,14.53 16.39,17.44 13,17.93V21H11V17.93C7.61,17.44 5,14.53 5,11H7A5,5 0 0,0 12,16A5,5 0 0,0 17,11H19Z"/></svg></button>'}
    <div class="iw"><input type="text" maxlength="255" enterkeyhint="send" autocomplete="off" autocapitalize="sentences"></div>${(c.presets || []).length ? '<button class="pbtn">Presets</button>' : ""}${c.intercom === false ? "" : '<button class="pbtn cbtn" hidden>Cancel</button>'}<button class="sbtn" aria-label="Send" hidden><svg viewBox="0 0 24 24"><path d="M13,20H11V8L5.5,13.5L4.08,12.08L12,4.16L19.92,12.08L18.5,13.5L13,8V20Z"/></svg></button></div><div class="menu"></div>`;
    const inp = this.shadowRoot.querySelector("input");
    inp.placeholder = hint; this._inp = inp;
    // while there is text: the Presets chip makes room for a send button (same as Enter)
    const sbtn = this.shadowRoot.querySelector(".sbtn"), pb = this.shadowRoot.querySelector(".pbtn:not(.cbtn)");
    const sync = () => { const has = !!inp.value.trim(), rec = this._micOn; sbtn.hidden = !has || rec; if (pb) pb.style.display = has || rec ? "none" : ""; };   // while the mic runs only Cancel shows
    let draftRevision = 0, sendRevision = 0;
    inp.addEventListener("input", () => { draftRevision++; sync(); });
    const send = async (msg, draft) => {
      const request = ++sendRevision;
      // the server speaks (tts_pill/speak = Home Assistant's tts.speak, played as an announcement), so it keeps going when the phone locks
      inp.placeholder = "Sending…";
      window.dispatchEvent(new CustomEvent("sonos-loading", { detail: { entities: c.players, tts: true } }));   // spinner in the player card until it has finished
      try {
        await window.ttsPillSpeak(this._hass, c, c.players, msg);
        if (request === sendRevision) {
          inp.placeholder = "Sent";
          setTimeout(() => { if (request === sendRevision) inp.placeholder = hint; }, 2000);
        }
      } catch (e) {
        console.warn("tts-pill:", e);
        if (request === sendRevision) {
          inp.placeholder = e?.code === "timeout" ? "Delivery unconfirmed" : "Not sent";
          if (draft === draftRevision && !inp.value) { inp.value = msg; sync(); }
        }
      } finally {
        window.dispatchEvent(new CustomEvent("sonos-loading", { detail: { entities: c.players, tts: true, done: true } }));
      }
    };
    const go = () => {
      const msg = inp.value.trim();
      if (!msg || !this._hass) return;
      inp.value = ""; sync(); inp.blur(); send(msg, ++draftRevision);
    };
    inp.addEventListener("keydown", e => {
      e.stopPropagation();   // keep dashboard / pop-up shortcuts away from typing
      if (e.key === "Enter") go();
    });
    sbtn.addEventListener("pointerdown", e => e.preventDefault());   // keep the keyboard up until the tap lands
    sbtn.addEventListener("click", e => { e.stopPropagation(); try { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); } catch (e2) {} go(); });
    // presets: a small "Presets" chip right of the field opens a list; tap an item = speak that text
    const btn = this.shadowRoot.querySelector(".pbtn:not(.cbtn)"), menu = this.shadowRoot.querySelector(".menu");
    if (this._off) this._off();
    this._micSetup(inp, hint, sync);
    if (btn) {
      this.style.position = this.style.position || "relative";
      const close = () => menu.classList.remove("open");
      btn.addEventListener("click", e => { e.stopPropagation(); try { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); } catch (e2) {} menu.classList.toggle("open"); });
      (c.presets || []).forEach(p => {
        const t = typeof p === "string" ? p : p.text, label = typeof p === "string" ? p : p.label;   // string, or {label, text}
        const b = menu.appendChild(document.createElement("button"));
        b.textContent = label; b.addEventListener("click", e => { e.stopPropagation(); close(); try { window.dispatchEvent(new CustomEvent("haptic", { detail: "light" })); } catch (e2) {} if (this._hass) send(t); });
      });
      const away = e => { if (!menu.classList.contains("open")) return; const p = e.composedPath(); if (!p.includes(menu) && !p.includes(btn)) close(); };   // anything but the list and its button closes it (the field too)
      ["click", "touchstart", "pointerdown"].forEach(t => document.addEventListener(t, away, true));
      this._off = () => ["click", "touchstart", "pointerdown"].forEach(t => document.removeEventListener(t, away, true));
    }
  }
  // intercom: record raw samples with Web Audio (Safari's MediaRecorder output is unreliable), make a WAV, POST it;
  // the server announces it on the players and answers when done
  _micSetup(inp, hint, sync) {
    const mic = this.shadowRoot.querySelector(".mic"), c = this._c;
    this._cancelMicStart = this._micEnd = null;
    if (!mic) return;
    const buzz = d => { try { window.dispatchEvent(new CustomEvent("haptic", { detail: d })); } catch (e) {} };
    const say = (t, ms) => { clearTimeout(this._sayT); inp.placeholder = t; if (ms) this._sayT = setTimeout(() => { inp.placeholder = hint; }, ms); };
    const icon = mic.querySelector("svg"), cbtn = this.shadowRoot.querySelector(".cbtn");
    const cancelChip = on => { this._micOn = on; cbtn.hidden = !on; sync(); };   // Cancel replaces Presets / send from the tap until the clip is done
    this._micEnd = cancel => {   // stop recording; cancel = throw the clip away
      const r = this._rec; if (!r) return;
      this._rec = null; clearInterval(r.tick); clearTimeout(r.max);
      try { r.src.disconnect(); r.node.disconnect(); } catch (e) {}
      r.stream.getTracks().forEach(t => t.stop());   // mic indicator off
      r.endState = r.ctx.state; r.ctx.onstatechange = null; r.ctx.close().catch(() => {});
      mic.classList.remove("rec", "arm"); icon.style.transform = ""; inp.disabled = false; cancelChip(false);
      if (cancel) { say(hint); return; }
      let n = r.bufs.reduce((a, x) => a + x.length, 0);
      const total = n;
      if (r.lastVN) n = Math.min(n, r.lastVN + Math.round(r.rate * 0.4));   // drop the silence after the last word (keep 0.4 s)
      // iOS can switch the mic hardware to another rate (e.g. 16 kHz) while the context still reports 48 kHz: the clip then
      // plays far too fast. Measure samples per real second and snap to a standard rate when it is clearly off.
      let rate = r.rate;
      if (r.tN > r.tF + 1000 && r.nF) {
        const meas = (total - r.nF) / ((r.tN - r.tF) / 1000);
        if (Math.abs(meas - rate) / rate > 0.15) rate = [8000, 11025, 16000, 22050, 24000, 32000, 44100, 48000].reduce((a, b) => Math.abs(b - meas) < Math.abs(a - meas) ? b : a);
        console.info("tts-pill intercom: context", r.rate, "Hz, measured", Math.round(meas), "Hz, using", rate);
      }
      if (n < rate * 0.7) { say("Too short", 1500); return; }
      if (r.peak < 0.003) { say("No sound picked up", 3000); buzz("failure"); return; }
      if (!r.spoke) { say("Nothing heard, not sent", 3000); buzz("failure"); return; }
      send(wav(r.bufs, n, rate), { rec_ms: Date.now() - r.t0, audio_ms: Math.round(total / rate * 1000), sent_ms: Math.round(n / rate * 1000), rate, ctx_rate: r.rate, ctx_state: r.endState,
        voice_from_ms: r.firstVN ? Math.round(r.firstVN / r.rate * 1000) : -1, voice_to_ms: r.lastVN ? Math.round(r.lastVN / r.rate * 1000) : -1,
        voiced: r.voiced, max_rms: r.maxRms.toFixed(4), noise: r.noise.toFixed(4), peak: r.peak.toFixed(3) });
    };
    const wav = (bufs, n, rate) => {   // mono 16-bit PCM at 24 kHz (linear resample)
      const all = new Float32Array(n); let o = 0; for (const x of bufs) { if (o >= n) break; all.set(x.length > n - o ? x.subarray(0, n - o) : x, o); o += x.length; }
      const out = 24000, m = Math.floor(n * out / rate), dv = new DataView(new ArrayBuffer(44 + m * 2));
      const str = (p, t) => { for (let i = 0; i < t.length; i++) dv.setUint8(p + i, t.charCodeAt(i)); };
      str(0, "RIFF"); dv.setUint32(4, 36 + m * 2, true); str(8, "WAVEfmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
      dv.setUint32(24, out, true); dv.setUint32(28, out * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); str(36, "data"); dv.setUint32(40, m * 2, true);
      for (let i = 0; i < m; i++) {
        const x = i * rate / out, j = Math.floor(x), f = x - j, v = all[j] * (1 - f) + (all[j + 1] ?? all[j]) * f;
        dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true);
      }
      return new Blob([dv.buffer], { type: "audio/wav" });
    };
    const send = async (blob, diag = {}) => {
      mic.classList.add("busy"); say("Sending…");
      const type = (blob.type || "audio/mp4").split(";")[0];
      try {
        const r = await this._hass.fetchWithAuth(`/api/tts_pill/intercom?${new URLSearchParams({ players: c.players.join(","), ...diag })}`, { method: "POST", headers: { "Content-Type": type }, body: blob });
        if (!r.ok) { const t = await r.text(); let m = ""; try { m = JSON.parse(t).message || ""; } catch (_) {} const e = new Error(t); e.shown = m; throw e; }
        say("Played", 2000); buzz("success");
      } catch (e) { console.warn("tts-pill intercom:", e); say(e.shown ? "Intercom: " + e.shown : "Intercom failed", e.shown ? 6000 : 3000); buzz("failure"); }   // the server's reason (e.g. which player is unknown), else the generic text
      mic.classList.remove("busy");
    };
    let down = 0, pending = null;
    const release = attempt => {
      attempt.stream?.getTracks().forEach(t => t.stop());
      if (attempt.ctx && attempt.ctx.state !== "closed") attempt.ctx.close().catch(() => {});
    };
    const resetStart = () => { mic.classList.remove("arm"); cancelChip(false); };
    this._cancelMicStart = () => {
      if (!pending) return;
      const attempt = pending; pending = null; down = 0;
      release(attempt); resetStart(); say(hint);
    };
    const start = async (attempt) => {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!navigator.mediaDevices?.getUserMedia || !AC) { say("No microphone here", 3000); return; }
      let ctx, stream, src, node;
      try {
        ctx = attempt.ctx = new AC();
        ctx.resume().catch(() => {});   // start audio from the pointer gesture on iOS
        stream = attempt.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (pending !== attempt || !this.isConnected) { release(attempt); return; }
        if (ctx.state !== "running") await ctx.resume().catch(() => {});
        if (pending !== attempt || !this.isConnected) { release(attempt); return; }
        src = ctx.createMediaStreamSource(stream); node = ctx.createScriptProcessor(4096, 1, 1);
        src.connect(node); node.connect(ctx.destination);   // a script processor needs a connection, even with no audio output
      } catch (e) {
        release(attempt);
        if (pending === attempt) say("Microphone blocked", 3000);
        return;
      }
      const r = this._rec = { ctx, stream, src, node, bufs: [], rate: ctx.sampleRate, peak: 0, t0: Date.now(), vRun: 0, noise: 0.003, maxRms: 0, voiced: 0 };
      node.onaudioprocess = e => {
        if (this._rec !== r) return;
        const d = e.inputBuffer.getChannelData(0); let pk = 0;
        for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; }
        const now = performance.now();
        if (!r.live) {   // first audio: really listening now (blinking amber -> red, second buzz; timers start here)
          r.live = true; r.t0 = Date.now(); mic.classList.remove("arm"); mic.classList.add("rec"); buzz("medium");
        }
        if (!r.tF) { r.tF = now; r.nF = r.bufs.reduce((a, x) => a + x.length, 0) + d.length; } r.tN = now;   // timing of the callbacks (rate check)
        r.bufs.push(new Float32Array(d)); if (pk > r.peak) r.peak = pk;
        // voice detection: noise floor follows the quiet parts; speech = clearly above it for 2+ buffers in a row (~0.2 s)
        let sq = 0; for (let i = 0; i < d.length; i++) sq += d[i] * d[i];
        const rms = Math.sqrt(sq / d.length);
        if (rms > r.maxRms) r.maxRms = rms;
        const got = r.bufs.reduce((a, x) => a + x.length, 0);
        if (got < r.rate * 0.4) return;   // ignore the first 0.4 s: the mic opening (click) and the start buzz are not speech
        if (rms > Math.max(0.01, r.noise * 3.5)) {   // (people often start talking at once: the floor starts low and only learns from quiet parts)
          if (++r.vRun >= 2) { if (!r.spoke) r.firstVN = got; r.spoke = true; r.lastV = now; r.lastVN = got; r.voiced++; }
        } else { r.vRun = 0; r.noise = rms < r.noise ? rms : r.noise * 0.98 + rms * 0.02; }
        icon.style.transform = `scale(${1 + Math.min(.6, pk * 2)})`;   // live level: the mic grows while it hears you
      };
      ctx.onstatechange = () => { if (this._rec === r && ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(() => {}); };   // iOS can pause the context when the mic engages
      inp.disabled = true; inp.value = "";
      const lim = (c.intercom_max || 60) * 1000;
      const quiet = (c.intercom_auto_send ?? 1.5) * 1000;   // 0 / false = off
      const wait = (c.intercom_wait ?? 5) * 1000;
      const show = () => {
        if (quiet && r.spoke && performance.now() - r.lastV > quiet) { this._micEnd(false); buzz("light"); return; }   // stopped talking: send
        if (!r.live) { say("Starting mic…"); return; }
        if (wait && !r.spoke && Date.now() - r.t0 > wait) { this._micEnd(false); return; }   // nobody spoke: stop (nothing is sent)
        const s = Math.floor((Date.now() - r.t0) / 1000); say(`● ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}  ${quiet ? "tap or pause to send" : "tap to send"}`);
      };
      show(); r.tick = setInterval(show, 250); r.max = setTimeout(() => this._micEnd(false), lim);
    };
    mic.addEventListener("pointerdown", async e => {
      e.preventDefault(); e.stopPropagation();
      if (mic.classList.contains("busy") || pending) return;
      if (this._rec) { this._micEnd(false); buzz("light"); down = 0; return; }   // second tap = send
      buzz("light"); mic.classList.add("arm"); say("Starting mic…"); cancelChip(true);   // instant feedback: the mic takes up to a second to open
      down = Date.now();
      const attempt = pending = {};
      await start(attempt);
      if (pending !== attempt) return;
      pending = null;
      if (!this._rec) resetStart();
    });
    const up = e => {
      e.stopPropagation();
      if (!down) return;
      const held = Date.now() - down; down = 0;
      if (this._rec && !pending && held > 600) { this._micEnd(false); buzz("light"); }   // held while talking: let go = send
    };
    // iOS cancels a long-held touch (pointercancel) while the finger is still down: that is not a release.
    // The real release then only arrives as touchend.
    mic.addEventListener("pointerup", up); mic.addEventListener("touchend", up);
    mic.addEventListener("click", e => e.stopPropagation());
    mic.addEventListener("touchstart", e => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); }, { passive: false });   // no iOS long-press gesture, no pop-up swipe
    mic.addEventListener("touchmove", e => { e.stopPropagation(); if (e.cancelable) e.preventDefault(); }, { passive: false });
    mic.addEventListener("contextmenu", e => e.preventDefault());
    cbtn.addEventListener("pointerdown", e => e.preventDefault());
    cbtn.addEventListener("click", e => {
      e.stopPropagation(); buzz("light");
      if (pending) { this._cancelMicStart(); return; }
      this._micEnd(true);
    });
  }
  disconnectedCallback() { window.removeEventListener("popup-card-closed", this._closeMic); window.removeEventListener("sonos-search", this._es); this._cancelMicStart?.(); this._micEnd?.(true); }
  set hass(h) { this._hass = h; }
  static getConfigElement() { return document.createElement("tts-pill-editor"); }
  static getStubConfig() { return { players: [] }; }
  getCardSize() { return 1; }
  getGridOptions() { return { columns: 12, rows: "auto" }; }
}
// visual editor: every option; unknown keys are kept, a value equal to the default is not written
const PILL_DEFAULTS = { intercom: true, intercom_max: 60, intercom_auto_send: 1.5, intercom_wait: 5, blur: false };
// stored presets (text, or {label, text}) <-> the list editor's items; the same as presets_in/out in config_flow.py
const presetsIn = v => (v || []).map(p => typeof p === "string" ? { text: p, label: p } : { text: p.text || "", label: p.label || p.text || "" });
const presetsOut = v => (v || []).map(p => { const t = String((typeof p === "string" ? p : p.text) || "").trim(), l = String(p.label || "").trim(); return !t ? null : !l || l === t ? t : { label: l, text: t }; }).filter(Boolean);
class TtsPillEditor extends HTMLElement {
  setConfig(c) { this._c = { ...c }; this._draw(); }
  set hass(h) { this._hass = h; if (this._f) this._f.hass = h; }
  _draw() {
    if (!this._f) {
      const f = this._f = document.createElement("ha-form"), t = (n) => ({ name: n, selector: { text: {} } }), n = (name, min, max, step) => ({ name, selector: { number: { min, max, step, mode: "box", unit_of_measurement: "s" } } });
      const L = { players: ["Players", "The players that speak the text."], placeholder: ["Placeholder", ""], engine: ["Speech service", "Empty: the one of your voice assistant."], language: ["Speech language", "For example en-US. Empty: the language of Home Assistant."], voice: ["Voice", "Empty: the default voice of the speech service."],
        script: ["Speak script", "A script that speaks the text instead of the built-in text-to-speech."], intercom: ["Microphone button", "Off: no recording button."], intercom_max: ["Longest recording (seconds)", "Default 60."], intercom_auto_send: ["Send after silence (seconds)", "0: you send the recording yourself. Default 1.5."], intercom_wait: ["Wait for the first word (seconds)", "0: wait until the longest recording. Default 5."],
        presets: ["Presets", "Texts behind the Presets button. Drag to change the order."], background: ["Background (CSS)", ""], blur: ["Blur the background", ""], style: ["Card style (CSS)", ""], land_style: ["Extra style in 2-column landscape (CSS)", ""], narrow_style: ["Extra style up to 767 px wide (CSS)", ""] };
      f.computeLabel = s => (L[s.name] || [s.name])[0]; f.computeHelper = s => (L[s.name] || [])[1] || "";
      f.schema = [{ name: "players", required: true, selector: { entity: { domain: "media_player", multiple: true } } }, t("placeholder"),
        { name: "presets", selector: { object: { multiple: true, label_field: "label", description_field: "text", fields: { text: { label: "Text to say", required: true, selector: { text: {} } }, label: { label: "Button label (empty: the text)", selector: { text: {} } } } } } }, { name: "engine", selector: { entity: { domain: "tts" } } }, t("language"), t("voice"), { name: "script", selector: { entity: { domain: "script" } } },
        { name: "intercom", selector: { boolean: {} } }, n("intercom_max", 5, 300, 1), n("intercom_auto_send", 0, 10, 0.5), n("intercom_wait", 0, 30, 1),
        { name: "blur", selector: { boolean: {} } }, t("background"), t("style"), t("land_style"), t("narrow_style")];
      f.addEventListener("value-changed", e => {
        e.stopPropagation(); const v = { ...(e.detail.value || {}) }, o = { ...this._c };
        if (v.presets) v.presets = presetsOut(v.presets);
        for (const x of f.schema) { const k = x.name, d = PILL_DEFAULTS[k]; if (v[k] === undefined || v[k] === "" || (Array.isArray(v[k]) && !v[k].length && k !== "players") || (d !== undefined && v[k] === d)) delete o[k]; else o[k] = v[k]; }
        this._c = o; this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: o }, bubbles: true, composed: true }));
      });
      this.appendChild(f);
    }
    this._f.hass = this._hass; this._f.data = { ...PILL_DEFAULTS, ...this._c, presets: presetsIn(this._c.presets) };
  }
}
if (!customElements.get("tts-pill-editor")) customElements.define("tts-pill-editor", TtsPillEditor);
if (!customElements.get("tts-pill")) customElements.define("tts-pill", TtsPill);
