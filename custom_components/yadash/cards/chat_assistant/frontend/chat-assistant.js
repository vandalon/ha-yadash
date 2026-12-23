/* chat-assistant: persistent chat card for Home Assistant conversation agents.
   Chats are stored per user in HA's frontend user data (frontend/set_user_data), so they continue on every device.
   config: { type: custom:chat-assistant,
             pipeline?: Assist pipeline id or name (default: preferred pipeline),
             agent_id?: conversation entity (e.g. conversation.openai_conversation); bypasses pipelines, then language? applies,
             language?, title?, placeholder?, height?: CSS (default 480px, use "100%" to fill a pop-up),
             show_header?: true, show_pipeline_selector?: true, suggestions?: [text...],
             max_chats?: 20, max_messages?: 100, storage_key?: "chat_assistant", strings?: {override texts},
             voice?: true (mic button: speech to text with the pipeline's STT engine), voice_auto_send?: true (send what was heard),
             start_listening?: false (open the mic each time the card comes into view, e.g. when its pop-up opens),
             autofocus?: true (put the cursor in the text field each time the card comes into view, e.g. when its pop-up opens),
             clear_button?: true (trash next to New chat: deletes the open chat and starts a new one),
             queue?: true (while a reply is pending, new messages wait in line and are sent one by one; a stop button cancels the pending reply and clears the line),
             ask_save?: true (New chat on a chat with messages asks: keep it in Chats, or delete it),
             show_close?: false (adds an X to the header, fires chat-assistant-close; used by the built-in dialog),
             background?: true (default: the turn runs as a server job and finishes when the window closes; false = live token streaming in the open card only) }
   Auto-loaded by custom_components/chat_assistant (no dashboard resource). */
(() => {
  if (customElements.get("chat-assistant")) return;
  const VERSION = "1.3.0";
  const STR = {
    title: "Assistant", placeholder: "Ask anything…", new_chat: "New chat", chats: "Chats", no_chats: "No chats yet",
    empty: "How can I help?", error: "Something went wrong", retry: "Retry", remove: "Delete chat", close: "Close", clear: "Delete this chat and start a new one", save_q: "Keep this chat?", save_hint: "Saved chats stay under Chats.", save: "Keep", discard: "Delete", cancel: "Cancel",
    active: "Active", earlier: "History", send: "Send", close_dialog: "Close", mic: "Speak", stop: "Stop", stop_reply: "Stop reply", stopped: "Stopped", queued: "Waiting…", unqueue: "Remove from queue", listening: "Listening…", no_stt: "This pipeline has no speech-to-text engine", mic_denied: "Microphone not available (needs https and permission)", no_speech: "Did not catch that", switched: "Switched to {name}", untitled: "New chat", just_now: "just now", interrupted: "This reply was interrupted (Home Assistant restarted).",
  };
  const ICON = {
    chat: "M12,3C6.5,3 2,6.58 2,11C2.05,13.15 3.06,15.17 4.75,16.5C4.75,17.1 4.33,18.67 2,21C4.37,20.89 6.64,20 8.47,18.5C9.61,18.83 10.81,19 12,19C17.5,19 22,15.42 22,11C22,6.58 17.5,3 12,3Z",
    plus: "M19,13H13V19H11V13H5V11H11V5H13V11H19V13Z",
    chats: "M15,4V11H5.17L4,12.17V4H15M16,2H3A1,1 0 0,0 2,3V17L6,13H16A1,1 0 0,0 17,12V3A1,1 0 0,0 16,2M21,6H19V15H6V17A1,1 0 0,0 7,18H18L22,22V7A1,1 0 0,0 21,6Z",
    mic: "M12,2A3,3 0 0,1 15,5V11A3,3 0 0,1 12,14A3,3 0 0,1 9,11V5A3,3 0 0,1 12,2M19,11C19,14.53 16.39,17.44 13,17.93V21H11V17.93C7.61,17.44 5,14.53 5,11H7A5,5 0 0,0 12,16A5,5 0 0,0 17,11H19Z",
    stop: "M18,18H6V6H18V18Z",
    send: "M2,21L23,12L2,3V10L17,12L2,14V21Z",
    close: "M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z",
    trash: "M19,4H15.5L14.5,3H9.5L8.5,4H5V6H19M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19Z",
  };
  const svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;

  /* ---------- minimal, safe markdown (everything is HTML-escaped first) ---------- */
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  function inline(raw) {
    const keep = [];
    const hold = h => "\u0000" + (keep.push(h) - 1) + "\u0000";
    let s = esc(raw);
    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, t, u) => hold(`<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`));
    s = s.replace(/`([^`\n]+)`/g, (_, c) => hold(`<code>${c}</code>`));
    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^*\w])\*([^*\n]+)\*(?![*\w])/g, "$1<em>$2</em>");
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_, a, u) => `${a}<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
  }
  function blocks(text) {
    let html = "", para = [], list = null;
    const flushP = () => { if (para.length) html += "<p>" + para.map(inline).join("<br>") + "</p>"; para = []; };
    const flushL = () => { if (list) html += `</${list}>`; list = null; };
    for (const line of text.split("\n")) {
      const li = /^\s*(?:([-*+])|(\d+)[.)])\s+(.*)$/.exec(line);
      const h = /^\s*#{1,6}\s+(.*)$/.exec(line);
      if (li) {
        flushP();
        const t = li[1] ? "ul" : "ol";
        if (list !== t) { flushL(); html += `<${t}>`; list = t; }
        html += "<li>" + inline(li[3]) + "</li>";
      } else if (h) { flushP(); flushL(); html += "<p><strong>" + inline(h[1]) + "</strong></p>"; }
      else if (!line.trim()) { flushP(); flushL(); }
      else { flushL(); para.push(line); }
    }
    flushP(); flushL();
    return html;
  }
  function md(src) {
    return String(src || "").split("```").map((p, i) => {
      if (i % 2 === 0) return blocks(p);
      const nl = p.indexOf("\n");
      const code = nl >= 0 && /^[\w+#.-]*$/.test(p.slice(0, nl).trim()) ? p.slice(nl + 1) : p;
      return `<pre><code>${esc(code.replace(/\n$/, ""))}</code></pre>`;
    }).join("");
  }

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  class ChatAssistantCard extends HTMLElement {
    static getStubConfig() { return {}; }
    getCardSize() { return 8; }
    getGridOptions() { return { columns: 12, min_columns: 4, rows: 8, min_rows: 4 }; }

    setConfig(c) {
      c = c || {};
      this._c = { show_header: true, show_pipeline_selector: true, max_chats: 20, max_messages: 100, storage_key: "chat_assistant", height: "480px", ...c };
      this._s = { ...STR, ...(c.strings || {}) };
      this._data = this._data || { chats: [], deleted: {}, active: null };
      this._pipelines = this._pipelines || [];
      this._live = this._live || new Set();
      this._queue = this._queue || new Map();   // chat id -> texts waiting for the pending reply
      this._aborts = this._aborts || new Map();
      this._cancelVoice();
      this._watching = this._watching || new Map();
      this._build();
      this._booted = false;
      if (this._hass) this._boot();
    }
    set hass(h) {
      const first = !this._hass;
      this._hass = h;
      if (this.isConnected) this._bindReady();
      if (first && this._c) this._boot();
    }

    connectedCallback() {
      this._bindReady();
      this._popClosed = e => {
        for (let node = this; node; node = node.parentNode || node.host) {
          if (node.localName !== "popup-card") continue;
          if ((node._config || node._c)?.hash === e.detail?.hash) this._cancelVoice();
          break;
        }
      };
      window.addEventListener("popup-card-closed", this._popClosed);
      this._vis = () => { if (document.visibilityState === "visible" && this._booted) this._sync(); };
      document.addEventListener("visibilitychange", this._vis);
      window.addEventListener("focus", this._vis);
      const listen = this._c && this._c.start_listening, focus = this._c && this._c.autofocus !== false;
      if ((listen || focus) && window.IntersectionObserver && !this._io) {   // listen / focus each time the card is shown (pop-up opened)
        let shown = false;
        this._io = new IntersectionObserver(es => {
          const e = es[es.length - 1], now = e.isIntersecting && e.intersectionRect.height > 50;
          if (now && !shown) { if (listen) this.startListening(); else this.focusInput(); }
          else if (!now && shown) this._cancelVoice();
          shown = now;
        });
        this._io.observe(this);
      }
    }
    startListening() {   // open the mic once the chats are loaded (used for the Assist button with start_listening)
      const t0 = Date.now();
      const token = this._voiceStart = {};
      const go = () => { if (this._voiceStart !== token || !this.isConnected) return; if (this._booted) { if (!this._rec) this._micToggle(); } else if (Date.now() - t0 < 4000) setTimeout(go, 150); };
      go();
    }
    focusInput() { const ta = this._q("textarea"); if (ta) ta.focus({ preventScroll: true }); }
    disconnectedCallback() {
      this._cancelVoice();
      this._bindReady(null);
      window.removeEventListener("popup-card-closed", this._popClosed);
      document.removeEventListener("visibilitychange", this._vis);
      window.removeEventListener("focus", this._vis);
      if (this._io) { this._io.disconnect(); this._io = null; }
    }

    /* ---------- storage: HA user data (+ localStorage cache for an instant first paint) ---------- */
    get _cacheKey() { return `${this._c.storage_key}:${(this._hass && this._hass.user && this._hass.user.id) || ""}`; }
    async _remote() {
      try {
        const r = await this._hass.callWS({ type: "frontend/get_user_data", key: this._c.storage_key });
        return r && r.value && r.value.v === 1 ? r.value : null;
      } catch (e) { return null; }
    }
    _mergeChat(a, b) {
      const newer = a.updated > b.updated ? a : b;
      const removed = new Set([...(a.removed || []), ...(b.removed || [])]);
      const by = new Map();
      for (const msg of [...a.m, ...b.m]) {
        const id = this._messageId(msg);
        const cur = by.get(id);
        if (!removed.has(id) && (!cur || (!cur.t && (msg.t || msg.jid || !cur.jid)))) by.set(id, msg);
      }
      const m = [...by.values()].sort((x, y) => x.ts - y.ts || String(x.turn || "").localeCompare(String(y.turn || "")) || (x.r === y.r ? 0 : x.r === "u" ? -1 : 1));
      return { ...newer, removed: [...removed], m: m.slice(-this._c.max_messages) };
    }
    _messageId(msg) { return msg.id || JSON.stringify([msg.ts, msg.r]); }
    _merge(remote, follow) {   // follow: adopt the chat that is open on the other device (first load only)
      if (!remote) return;
      const del = { ...(remote.deleted || {}) };
      for (const [id, at] of Object.entries(this._data.deleted)) del[id] = Math.max(del[id] || 0, at);
      const by = new Map();
      for (const ch of [...(remote.chats || []), ...this._data.chats]) {
        const cur = by.get(ch.id);
        by.set(ch.id, cur ? Object.assign(ch, this._mergeChat(cur, ch)) : ch);
      }
      this._data.chats = [...by.values()].filter(ch => !(del[ch.id] >= ch.updated))
        .sort((a, b) => b.updated - a.updated).slice(0, this._c.max_chats);
      const cutoff = Date.now() - 30 * 864e5;
      this._data.deleted = Object.fromEntries(Object.entries(del).filter(([, t]) => t > cutoff));
      const cur = this._data.chats.find(ch => ch.id === this._data.active);
      const rem = remote.active && this._data.chats.find(ch => ch.id === remote.active);
      if (!cur || (follow && !cur.m.length && rem)) {   // nothing open yet (or only a blank chat on first load)
        this._data.active = rem ? rem.id : null;
        this._data.chats = this._data.chats.filter(ch => ch.m.length || ch.id === this._data.active);
      }
    }
    _payload() {
      return { v: 1, active: this._data.active, deleted: this._data.deleted, chats: this._data.chats.filter(ch => ch.m.length) };
    }
    _cache() { try { localStorage.setItem(this._cacheKey, JSON.stringify(this._payload())); } catch (e) { /* quota/private mode */ } }
    _saveSoon() {
      this._cache();
      clearTimeout(this._st);
      this._st = setTimeout(() => this._flush(), 600);
    }
    async _flush() {
      if (!this._hass) return;
      if (this._savingChats) { this._saveSoon(); return; }
      this._savingChats = true;
      const key = this._c.storage_key;
      try {
        let before = await this._remote();
        for (let attempt = 0; attempt < 4; attempt++) {
          this._merge(before);
          const r = await this._hass.callWS({ type: "chat_assistant/save", key, before, value: this._payload() });
          if (r.saved) { this._cache(); return; }
          before = r.value;
        }
        this._saveSoon();
      } catch (e) {
        if (e?.code === "unknown_command") {
          await this._hass.callWS({ type: "frontend/set_user_data", key, value: this._payload() }).catch(console.warn);
        } else console.warn("chat-assistant: could not save chats", e);
      } finally { this._savingChats = false; }
    }
    async _sync() {
      if (Date.now() - (this._lastSync || 0) < 4000) return;
      this._lastSync = Date.now();
      const before = this._chat && JSON.stringify([this._chat.id, this._chat.updated]);
      this._merge(await this._remote());
      this._ensureChat();
      this._resume();
      if (this._busy && this._live.has(this._data.active)) return;
      if (JSON.stringify([this._chat.id, this._chat.updated]) !== before) this._renderAll();
      else this._renderDrawer();
    }

    async _boot() {
      if (this._booted || this._booting) return;
      this._booting = true;
      try {
        const cached = localStorage.getItem(this._cacheKey);
        if (cached) { const v = JSON.parse(cached); if (v && v.v === 1) this._merge(v); }
      } catch (e) { /* ignore */ }
      this._ensureChat();
      this._renderAll();
      const [remote] = await Promise.all([this._remote(), this._loadPipelines()]);
      this._merge(remote, true);
      this._ensureChat();
      this._renderAll();
      this._resume();
      this._booted = true; this._booting = false;
    }
    async _loadPipelines() {
      try {
        const r = await this._hass.callWS({ type: "assist_pipeline/pipeline/list" });
        this._pipelines = r.pipelines || [];
        this._preferred = r.preferred_pipeline;
        const want = this._c.pipeline;
        const hit = want && this._pipelines.find(p => p.id === want || (p.name || "").toLowerCase() === String(want).toLowerCase());
        this._defaultPipeline = (hit && hit.id) || this._preferred || (this._pipelines[0] && this._pipelines[0].id);
      } catch (e) { this._pipelines = []; }
    }

    /* ---------- chats ---------- */
    get _chat() { return this._data.chats.find(ch => ch.id === this._data.active); }
    _isBusy(ch) { return !!ch && (this._live.has(ch.id) || ch.m.some(m => m.jid)); }   // a turn is still being answered (here or as a server job)
    get _busy() { return this._isBusy(this._chat); }
    _ensureChat() {
      if (this._chat) return;
      const empty = this._data.chats.find(ch => !ch.m.length);
      if (empty) { this._data.active = empty.id; return; }
      const ch = { id: uid(), title: "", updated: Date.now(), pipeline: null, cid: null, m: [] };   // null = follow the pipeline configured as default in HA (or the pipeline: option)
      this._data.chats.unshift(ch);
      this._data.active = ch.id;
    }
    _newChat(skipAsk) {
      const cur = this._chat;
      if (cur && !cur.m.length) { this._drawer(false); this._q("textarea").focus(); return; }
      if (cur && !skipAsk && this._c.ask_save !== false) { this._ask(true); return; }
      this._data.active = null;
      this._ensureChat();
      this._drawer(false);
      this._renderAll();
      this._saveSoon();
      this._q("textarea").focus();
    }
    _openChat(id) {
      this._data.active = id;
      this._drawer(false);
      this._renderAll();
      this._saveSoon();
    }
    _removeChat(id) {
      this._data.deleted[id] = Date.now() + 1;
      this._data.chats = this._data.chats.filter(ch => ch.id !== id);
      this._queue.delete(id);
      if (this._data.active === id) this._data.active = null;
      this._ensureChat();
      this._renderAll();
      this._saveSoon();
    }

    /* ---------- talking to the agent ---------- */
    _pipelineOf(ch) { return ch.pipeline && this._pipelines.some(p => p.id === ch.pipeline) ? ch.pipeline : this._defaultPipeline; }
    async _send(text, retry, chat) {
      text = (text || "").trim();
      const ch = chat || this._chat;
      if (!text || !ch || !this._hass) return;
      if (this._isBusy(ch)) {   // wait in line behind the pending reply
        if (this._c.queue === false) return;
        const q = this._queue.get(ch.id) || []; q.push(text); this._queue.set(ch.id, q);
        this._renderMessages(true); this._renderBusy();
        return;
      }
      if (retry) {
        const removed = ch.removed ||= [];
        while (ch.m.length && ch.m[ch.m.length - 1].r !== "u") removed.push(this._messageId(ch.m.pop()));
        if (ch.m.length) removed.push(this._messageId(ch.m.pop()));
      }
      const now = Date.now(), turn = uid();
      ch.m.push({ id: uid(), turn, r: "u", t: text, ts: now });
      const msg = { id: uid(), turn, r: "a", t: "", ts: now };
      ch.m.push(msg);
      if (!ch.title) ch.title = text.replace(/\s+/g, " ").slice(0, 48);
      ch.updated = now;
      const server = this._c.background !== false;
      this._live.add(ch.id);
      if (server) this._aborts.set(ch.id, () => { msg.stopped = true; });
      this._renderMessages(true); this._renderBusy(); this._renderDrawer();
      try {
        if (server) { await this._startJob(ch, msg, text); return; }   // the reply arrives through _watch, also after a reload
        const stop = new Promise((_, no) => this._aborts.set(ch.id, () => { msg.stopped = true; no(new Error(this._s.stopped)); }));
        const run = this._c.agent_id ? this._viaAgent(ch, msg, text) : this._viaPipeline(ch, msg, text);
        run.catch(() => {});
        await Promise.race([run, stop]);
        if (!msg.t) msg.t = "…";
      } catch (e) {
        delete msg.jid;
        msg.e = true;
        msg.t = (e && (e.message || e.code)) || this._s.error;
      }
      this._aborts.delete(ch.id);
      this._live.delete(ch.id);
      this._settle(ch);
    }
    // stop button: cancel the pending reply and drop the messages waiting behind it
    _stop() {
      const ch = this._chat;
      if (!ch) return;
      this._queue.delete(ch.id);
      const ab = this._aborts.get(ch.id);
      if (ab) ab();
      const msg = ch.m.find(m => m.jid);
      if (msg) {
        const jid = msg.jid;
        this._hass.callWS({ type: "chat_assistant/cancel", job_id: jid }).catch(() => {   // job already gone (restart / expired)
          if (msg.jid !== jid) return;
          delete msg.jid; msg.e = true; msg.t = this._s.stopped; this._settle(ch);
        });
      }
      this._renderMessages(); this._renderBusy();
    }
    _settle(ch) {
      ch.m = ch.m.slice(-this._c.max_messages);
      ch.updated = Date.now();
      if (ch.id === this._data.active) { this._renderMessages(); this._renderBusy(); }
      this._renderDrawer();
      this._saveSoon();
      const q = this._queue.get(ch.id);
      if (q && q.length && !this._isBusy(ch)) { const next = q.shift(); if (!q.length) this._queue.delete(ch.id); this._send(next, false, ch); }
    }
    // server job: the turn runs inside Home Assistant, so closing the window or the app does not stop it
    async _startJob(ch, msg, text) {
      const pid = this._pipelineOf(ch);
      let r;
      try {
        r = await this._hass.callWS({
          type: "chat_assistant/send", text,
          ...(this._c.agent_id ? { agent_id: this._c.agent_id, language: this._c.language || this._hass.language } : (pid ? { pipeline: pid } : {})),
          ...(ch.cid ? { conversation_id: ch.cid } : {}),
        });
      } catch (e) {
        this._live.delete(ch.id); this._aborts.delete(ch.id);
        msg.e = true; msg.t = msg.stopped ? this._s.stopped : (e && e.message) || this._s.error;
        this._settle(this._data.chats.find(x => x.id === ch.id) || ch);
        return;
      }
      this._live.delete(ch.id); this._aborts.delete(ch.id);
      msg.jid = r.job_id;
      if (msg.stopped) this._hass.callWS({ type: "chat_assistant/cancel", job_id: r.job_id }).catch(() => {});
      this._renderBusy();
      this._saveSoon(); this._flush();   // persist right away: other devices / a reopened window see the pending reply
      this._watch(ch.id, r.job_id);
    }
    _bindReady(connection = this._hass?.connection) {
      if (connection === this._jobConnection) return;
      this._jobConnection?.removeEventListener("ready", this._onReady);
      this._watching?.forEach(end => end());
      this._jobConnection = connection;
      if (!connection) return;
      this._onReady = () => {
        this._watching?.forEach(end => end());
        if (this._data) this._resume();
      };
      connection.addEventListener("ready", this._onReady);
      if (this._data) this._resume();
    }
    _resume() { for (const ch of this._data.chats) for (const m of ch.m) if (m.jid) this._watch(ch.id, m.jid); }
    _watch(chId, jid) {
      if (this._watching.has(jid) || !this._hass) return;
      let unsub = null, ended = false;
      const end = () => {
        if (ended) return;
        ended = true;
        this._watching.delete(jid);
        if (unsub) unsub();
      };
      this._watching.set(jid, end);
      const find = () => { const ch = this._data.chats.find(c => c.id === chId); return ch && { ch, msg: ch.m.find(m => m.jid === jid) }; };
      this._hass.connection.subscribeMessage(ev => {
        if (ended || !ev || ev.status === "running") return;
        end();
        const f = find();
        if (!f || !f.msg) return;
        delete f.msg.jid;
        if (ev.status === "cancelled") { f.msg.e = true; f.msg.t = this._s.stopped; }
        else if (ev.status === "done") {
          f.msg.t = ev.text || "…";
          if (ev.response_type === "error") f.msg.e = true;
          f.ch.cid = ev.conversation_id || f.ch.cid;
        } else { f.msg.e = true; f.msg.t = ev.error || this._s.error; }
        this._settle(f.ch);
      }, { type: "chat_assistant/job", job_id: jid }, { resubscribe: false }).then(u => { unsub = u; if (ended) u(); }, async () => {
        if (ended) return;
        end();
        this._merge(await this._remote());   // another device may already have stored the finished reply
        const f = find();
        if (f && f.msg) { delete f.msg.jid; f.msg.e = true; f.msg.t = this._s.interrupted; this._settle(f.ch); }
        else this._renderAll();
      });
    }
    _viaAgent(ch, msg, text) {
      return this._hass.callWS({
        type: "conversation/process", text, agent_id: this._c.agent_id,
        ...(ch.cid ? { conversation_id: ch.cid } : {}),
        ...((this._c.language || this._hass.language) ? { language: this._c.language || this._hass.language } : {}),
      }).then(r => {
        ch.cid = r.conversation_id || ch.cid;
        msg.t = (r.response && r.response.speech && r.response.speech.plain && r.response.speech.plain.speech) || "";
        if (r.response && r.response.response_type === "error") msg.e = true;
      });
    }
    // full Assist pipeline (text in, text out): sentence triggers / local intents first, then the agent, with streamed tokens
    _viaPipeline(ch, msg, text) {
      return new Promise((resolve, reject) => {
        let unsub = null, done = false;
        const finish = err => {
          if (done) return; done = true; clearTimeout(timer);
          if (unsub) unsub();
          err ? reject(err) : resolve();
        };
        const timer = setTimeout(() => finish(new Error(this._s.error)), 180000);
        const pid = this._pipelineOf(ch);
        this._hass.connection.subscribeMessage(ev => {
          const d = ev.data || {};
          if (msg.stopped) return finish();
          if (ev.type === "intent-progress") {
            const delta = d.chat_log_delta;
            if (delta && delta.content) { msg.t += delta.content; this._updateLast(msg, ch.id); }
          } else if (ev.type === "intent-end") {
            const out = d.intent_output || {};
            ch.cid = out.conversation_id || ch.cid;
            const sp = out.response && out.response.speech && out.response.speech.plain && out.response.speech.plain.speech;
            if (sp) msg.t = sp;
            if (out.response && out.response.response_type === "error") msg.e = true;
          } else if (ev.type === "error") {
            finish(new Error(d.message || d.code || this._s.error));
          } else if (ev.type === "run-end") finish();
        }, {
          type: "assist_pipeline/run", start_stage: "intent", end_stage: "intent", input: { text },
          ...(pid ? { pipeline: pid } : {}), ...(ch.cid ? { conversation_id: ch.cid } : {}),
        }).then(u => { unsub = u; if (done) u(); }, e => finish(e));
      });
    }
    _switchPipeline(id) {
      const ch = this._chat;
      if (!ch || this._busy || id === this._pipelineOf(ch)) return;
      ch.pipeline = id; ch.cid = null;   // another agent has no memory of this conversation
      if (ch.m.length) {
        const p = this._pipelines.find(x => x.id === id);
        ch.m.push({ r: "s", t: this._s.switched.replace("{name}", (p && p.name) || id), ts: Date.now() });
        ch.updated = Date.now();
      }
      this._renderMessages(true); this._renderMic();
      this._saveSoon();
    }

    /* ---------- voice input: mic -> HA pipeline STT stage (16 kHz PCM over the websocket) ---------- */
    _canSpeak() {
      const ch = this._chat, p = ch && this._pipelines.find(x => x.id === this._pipelineOf(ch));
      return this._c.voice !== false && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && !!(p && p.stt_engine);
    }
    _renderMic() {
      const b = this._q(".mic");
      if (!b) return;
      const rec = !!this._rec;
      b.hidden = !rec && !this._canSpeak();
      b.classList.toggle("rec", rec);
      b.innerHTML = svg(rec ? ICON.stop : ICON.mic);
      b.title = rec ? this._s.stop : this._s.mic;
      this._q("textarea").placeholder = rec ? this._s.listening : (this._c.placeholder || this._s.placeholder);
    }
    _flash(msg) {
      const ta = this._q("textarea");
      ta.placeholder = msg;
      clearTimeout(this._ft);
      this._ft = setTimeout(() => this._renderMic(), 3000);
    }
    _cancelVoice() {
      this._voiceStart = this._opening = null;
      if (this._rec) this._recDone(this._rec, null, true);
    }
    async _micToggle() {
      if (this._rec) { this._recEnd(this._rec); return; }
      if (!this._canSpeak() || !this._hass || this._opening) return;
      const pid = this._pipelineOf(this._chat);
      let stream;
      const request = this._opening = {};   // start_listening and the Assist button can both ask at once
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); }
      catch (e) {
        if (this._opening === request) { this._opening = null; this._flash(this._s.mic_denied); }
        return;
      }
      if (this._opening !== request || !this.isConnected) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      this._opening = null;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});   // opened without a tap (start_listening)
      const rec = { stream, ctx, handler: null, queue: [], buf: [], n: 0, ended: false, endPending: false, text: "", nodes: [] };
      this._rec = rec;
      this._renderMic();
      rec.guard = setTimeout(() => this._recEnd(rec), 30000);       // never record longer than 30 s
      rec.kill = setTimeout(() => this._recDone(rec), 60000);       // nor wait longer than a minute for the text
      const ratio = ctx.sampleRate / 16000;
      const onChunk = f32 => {
        const out = new Int16Array(Math.floor(f32.length / ratio));
        for (let i = 0; i < out.length; i++) {   // average each window down to 16 kHz
          let a = Math.floor(i * ratio), b = Math.min(f32.length, Math.floor((i + 1) * ratio)), sum = 0;
          for (let j = a; j < b; j++) sum += f32[j];
          const v = Math.max(-1, Math.min(1, sum / Math.max(1, b - a)));
          out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
        }
        if (rec.ended) return;
        rec.buf.push(out); rec.n += out.length;
        if (rec.n >= 1600) this._recFlush(rec);   // ~100 ms per frame
      };
      try {
        const src = ctx.createMediaStreamSource(stream);
        let node;
        try {
          const code = "class R extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('ca-rec',R)";
          const url = URL.createObjectURL(new Blob([code], { type: "application/javascript" }));
          try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
          if (rec.finished) return;
          node = new AudioWorkletNode(ctx, "ca-rec");
          node.port.onmessage = e => onChunk(e.data);
        } catch (e) {   // older browsers: ScriptProcessor
          if (rec.finished) return;
          node = ctx.createScriptProcessor(4096, 1, 1);
          node.onaudioprocess = e => onChunk(new Float32Array(e.inputBuffer.getChannelData(0)));
        }
        src.connect(node); node.connect(ctx.destination);
        rec.nodes = [src, node];
      } catch (e) { this._recDone(rec, this._s.mic_denied); return; }
      this._hass.connection.subscribeMessage(ev => {
        const d = ev.data || {};
        if (ev.type === "run-start") {
          rec.handler = d.runner_data && d.runner_data.stt_binary_handler_id;
          rec.queue.forEach(f => this._recSend(rec, f)); rec.queue = [];
          if (rec.endPending) this._recSend(rec, new Int16Array(0));
        } else if (ev.type === "stt-vad-end") this._recEnd(rec);   // HA heard the end of the sentence
        else if (ev.type === "stt-end") rec.text = ((d.stt_output && d.stt_output.text) || "").trim();
        else if (ev.type === "error") this._recDone(rec, d.message || d.code);
        else if (ev.type === "run-end") this._recDone(rec);
      }, { type: "assist_pipeline/run", start_stage: "stt", end_stage: "stt", input: { sample_rate: 16000 }, ...(pid ? { pipeline: pid } : {}) })
        .then(u => { rec.unsub = u; if (rec.finished) u(); }, e => this._recDone(rec, (e && e.message) || this._s.error));
    }
    _recFlush(rec) {
      if (!rec.n) return;
      const all = new Int16Array(rec.n); let o = 0;
      for (const c of rec.buf) { all.set(c, o); o += c.length; }
      rec.buf = []; rec.n = 0;
      if (rec.handler == null) rec.queue.push(all); else this._recSend(rec, all);
    }
    _recSend(rec, pcm) {
      const f = new Uint8Array(1 + pcm.byteLength);
      f[0] = rec.handler;
      f.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), 1);
      try { this._hass.connection.socket.send(f); } catch (e) { /* socket closed: run-end/error will follow */ }
    }
    _recEnd(rec) {   // stop recording, tell HA the audio is complete (empty frame), then wait for the text
      if (rec.ended) return;
      this._recFlush(rec);
      rec.ended = true;
      clearTimeout(rec.guard);
      rec.nodes.forEach(n => { try { n.disconnect(); } catch (e) { /* already gone */ } });
      rec.stream.getTracks().forEach(t => t.stop());
      if (rec.ctx.state !== "closed") rec.ctx.close().catch(() => {});
      if (rec.handler == null) rec.endPending = true; else this._recSend(rec, new Int16Array(0));
      this._q(".mic").classList.remove("rec");
      this._q("textarea").placeholder = "…";
    }
    _recDone(rec, err, cancelled = false) {
      if (rec.finished) return;
      rec.finished = true;
      clearTimeout(rec.guard); clearTimeout(rec.kill);
      rec.ended = true;
      rec.stream.getTracks().forEach(t => t.stop());
      if (rec.ctx.state !== "closed") rec.ctx.close().catch(() => {});
      if (rec.unsub) rec.unsub();
      if (this._rec === rec) this._rec = null;
      this._renderMic();
      if (cancelled) return;
      if (err) { this._flash(String(err)); return; }
      if (!rec.text) { this._flash(this._s.no_speech); return; }
      if (this._c.voice_auto_send !== false) this._send(rec.text);
      else { const ta = this._q("textarea"); ta.value = (ta.value ? ta.value + " " : "") + rec.text; ta.dispatchEvent(new Event("input")); ta.focus(); }
    }

    /* ---------- DOM ---------- */
    _q(sel) { return this.shadowRoot.querySelector(sel); }
    _build() {
      const s = this._s, c = this._c;
      const clr = c.clear_button === false ? "" : `<button class="ib clr" title="${esc(s.clear)}" hidden>${svg(ICON.trash)}</button>`;
      if (!this.shadowRoot) this.attachShadow({ mode: "open" });
      this.shadowRoot.innerHTML = `<style>
        :host{display:block}
        [hidden]{display:none !important}
        ha-card{display:flex;flex-direction:column;position:relative;overflow:hidden;height:${esc(c.height)};min-height:240px;box-sizing:border-box}
        svg{width:20px;height:20px;fill:currentColor;flex:none}
        button{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
        .hd{display:flex;align-items:center;gap:4px;padding:8px 8px 8px 16px;border-bottom:1px solid var(--divider-color,rgba(127,127,127,.25));flex:none}
        .ttl{flex:1;min-width:0;font-size:16px;font-weight:500;color:var(--primary-text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        select{max-width:42%;min-width:0;font:inherit;font-size:13px;color:var(--primary-text-color);background:var(--secondary-background-color,rgba(127,127,127,.12));border:none;border-radius:14px;padding:6px 8px;outline:none}
        .ib{display:flex;align-items:center;justify-content:center;width:36px;height:36px;border:none;border-radius:50%;background:transparent;color:var(--secondary-text-color,inherit);padding:0}
        .ib:active{background:var(--secondary-background-color,rgba(127,127,127,.2))}
        .hist{position:relative}
        .badge{position:absolute;top:2px;right:2px;min-width:16px;height:16px;padding:0 4px;box-sizing:border-box;border-radius:8px;background:var(--primary-color);color:var(--text-primary-color,#fff);font-size:11px;line-height:16px;text-align:center}
        .grp{padding:12px 12px 4px;font-size:12px;font-weight:500;letter-spacing:.04em;text-transform:uppercase;color:var(--secondary-text-color)}
        .ib[hidden]{display:none}
        .ask{position:absolute;inset:0;z-index:6;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.45)}
        .ask .box{width:min(320px,100%);box-sizing:border-box;padding:18px 16px 12px;border-radius:16px;background:var(--card-background-color,#fff);color:var(--primary-text-color);box-shadow:0 8px 32px rgba(0,0,0,.4);display:flex;flex-direction:column;gap:4px}
        .ask b{font-size:16px;font-weight:500}.ask small{color:var(--secondary-text-color);font-size:13px}
        .acts{display:flex;justify-content:flex-end;gap:4px;margin-top:12px}
        .ab{border:none;background:none;border-radius:18px;padding:8px 12px;font-size:14px;font-weight:500;color:var(--primary-color)}
        .ab:active{background:var(--secondary-background-color,rgba(127,127,127,.2))}
        .ab.discard{color:var(--error-color,#db4437)}
        .ib[disabled]{opacity:.4;pointer-events:none}
        .msgs{flex:1;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:12px 12px 4px;display:flex;flex-direction:column;gap:8px;scroll-behavior:smooth}
        .b{max-width:85%;padding:8px 12px;border-radius:18px;line-height:1.4;font-size:15px;word-wrap:break-word;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text}
        .b p{margin:0}.b p+p,.b p+ul,.b p+ol,.b ul+p,.b ol+p,.b pre+p,.b p+pre{margin-top:8px}
        .b ul,.b ol{margin:0;padding-left:20px}
        .b a{color:inherit;text-decoration:underline}
        .b code{font-family:var(--code-font-family,monospace);font-size:13px;background:rgba(127,127,127,.2);padding:1px 4px;border-radius:5px}
        .b pre{margin:0;padding:8px 10px;overflow-x:auto;background:rgba(127,127,127,.18);border-radius:10px}
        .b pre code{background:none;padding:0;white-space:pre}
        .u{align-self:flex-end;background:var(--primary-color);color:var(--text-primary-color,#fff);border-bottom-right-radius:6px}
        .a{align-self:flex-start;background:var(--secondary-background-color,rgba(127,127,127,.15));color:var(--primary-text-color);border-bottom-left-radius:6px}
        .a.err{color:var(--error-color,#db4437)}
        .sys{align-self:center;font-size:12px;color:var(--secondary-text-color);padding:2px 8px}
        .retry{align-self:flex-start;margin:-2px 0 0 6px;border:none;background:none;color:var(--primary-color);font-size:13px;padding:2px 6px}
        .dots{display:inline-flex;gap:4px;padding:4px 0}
        .dots i{width:7px;height:7px;border-radius:50%;background:var(--secondary-text-color,#888);opacity:.35;animation:p 1.2s infinite}
        .dots.sm{padding:0;gap:3px;margin-right:4px}.dots.sm i{width:5px;height:5px}
        .dots i:nth-child(2){animation-delay:.2s}.dots i:nth-child(3){animation-delay:.4s}
        @keyframes p{0%,60%,100%{opacity:.3;transform:none}30%{opacity:1;transform:translateY(-3px)}}
        .empty{margin:auto;text-align:center;color:var(--secondary-text-color);padding:16px}
        .empty svg{width:44px;height:44px;opacity:.4;margin-bottom:8px}
        .empty p{margin:0 0 12px;font-size:16px}
        .chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
        .chip{border:1px solid var(--divider-color,rgba(127,127,127,.35));background:transparent;color:var(--primary-text-color);border-radius:16px;padding:6px 12px;font-size:14px}
        .chip:active{background:var(--secondary-background-color,rgba(127,127,127,.2))}
        .in{display:flex;align-items:flex-end;gap:8px;padding:8px 10px 10px;flex:none}
        textarea{flex:1;min-width:0;resize:none;border:1px solid var(--divider-color,rgba(127,127,127,.35));border-radius:20px;padding:9px 14px;font:inherit;font-size:16px;line-height:1.3;max-height:120px;background:var(--card-background-color,transparent);color:var(--primary-text-color);outline:none;box-sizing:border-box}
        textarea:focus{border-color:var(--primary-color)}
        .mic{width:40px;height:40px;flex:none}
        .mic.rec{background:var(--error-color,#db4437);color:#fff;animation:rp 1.4s infinite}
        @keyframes rp{0%,100%{box-shadow:0 0 0 0 rgba(219,68,55,.5)}50%{box-shadow:0 0 0 8px rgba(219,68,55,0)}}
        .snd,.stp{width:40px;height:40px;border:none;border-radius:50%;background:var(--primary-color);color:var(--text-primary-color,#fff);display:flex;align-items:center;justify-content:center;padding:0}
        .stp{background:var(--error-color,#db4437) !important}
        .b.q{opacity:.55;position:relative}
        .qx{align-self:flex-end;margin:-2px 6px 0 0;border:none;background:none;color:var(--secondary-text-color);font-size:12px;padding:2px 6px}
        .snd[disabled]{opacity:.35;pointer-events:none}
        .dr{position:absolute;inset:0;z-index:5;background:var(--card-background-color,#fff);display:none;flex-direction:column}
        .dr.open{display:flex}
        .dl{flex:1;overflow-y:auto;padding:4px 8px 12px}
        .it{display:flex;align-items:center;gap:4px;border-radius:12px}
        .it.on{background:var(--secondary-background-color,rgba(127,127,127,.15))}
        .it .main{flex:1;min-width:0;border:none;background:none;text-align:left;padding:10px 12px;color:var(--primary-text-color)}
        .it .main b{display:block;font-weight:500;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .it .main small{color:var(--secondary-text-color);font-size:12px}
        .none{padding:24px;text-align:center;color:var(--secondary-text-color)}
      </style>
      <ha-card>
        ${c.show_header ? `<div class="hd"><div class="ttl"></div><select class="pl" hidden></select>
          <button class="ib hist" title="${esc(s.chats)}">${svg(ICON.chats)}<span class="badge" hidden></span></button>
          ${clr}<button class="ib new" title="${esc(s.new_chat)}">${svg(ICON.plus)}</button>${c.show_close ? `<button class="ib xclose" title="${esc(s.close_dialog)}">${svg(ICON.close)}</button>` : ""}</div>` : ""}
        <div class="msgs"></div>
        <div class="in">${c.show_header ? "" : `${clr}<button class="ib new" title="${esc(s.new_chat)}">${svg(ICON.plus)}</button>`}<textarea rows="1" enterkeyhint="send" autocomplete="off" placeholder="${esc(c.placeholder || s.placeholder)}"></textarea>
          <button class="ib mic" title="${esc(s.mic)}" hidden>${svg(ICON.mic)}</button><button class="stp" title="${esc(s.stop_reply)}" hidden>${svg(ICON.stop)}</button><button class="snd" title="${esc(s.send)}" disabled>${svg(ICON.send)}</button></div>
        <div class="dr"><div class="hd"><div class="ttl">${esc(s.chats)}</div>
          <button class="ib dnew" title="${esc(s.new_chat)}">${svg(ICON.plus)}</button>
          <button class="ib dclose" title="${esc(s.close)}">${svg(ICON.close)}</button></div><div class="dl"></div></div>
        <div class="ask" hidden><div class="box"><b>${esc(s.save_q)}</b><small>${esc(s.save_hint)}</small>
          <div class="acts"><button class="ab cancel">${esc(s.cancel)}</button><button class="ab discard">${esc(s.discard)}</button><button class="ab save">${esc(s.save)}</button></div></div></div>
      </ha-card>`;
      const ta = this._q("textarea"), snd = this._q(".snd");
      const fit = () => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 120) + "px"; snd.disabled = !ta.value.trim() || (this._busy && c.queue === false); };
      const go = () => { const t = ta.value; ta.value = ""; fit(); this._send(t); };
      ta.addEventListener("input", fit);
      ta.addEventListener("keydown", e => {
        e.stopPropagation();   // keep dashboard shortcuts away from typing
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); }
      });
      ta.addEventListener("keyup", e => e.stopPropagation());
      snd.addEventListener("click", go);
      this._q(".stp").addEventListener("click", () => this._stop());
      this._q(".mic").addEventListener("click", () => this._micToggle());
      this._fit = fit;
      const on = (sel, fn) => { const el = this._q(sel); if (el) el.addEventListener("click", fn); };
      on(".new", () => this._newChat());
      on(".clr", () => this._clearTap());
      on(".dnew", () => this._newChat());
      on(".hist", () => this._drawer(true));
      on(".xclose", () => this.dispatchEvent(new CustomEvent("chat-assistant-close", { bubbles: true, composed: true })));
      on(".dclose", () => this._drawer(false));
      on(".ask .save", () => { this._ask(false); this._newChat(true); });
      on(".ask .discard", () => { const ch = this._chat; this._ask(false); if (ch) this._removeChat(ch.id); this._drawer(false); this._q("textarea").focus(); });
      on(".ask .cancel", () => this._ask(false));
      on(".ask", e => { if (e.target.classList.contains("ask")) this._ask(false); });
      const pl = this._q(".pl");
      if (pl) pl.addEventListener("change", () => this._switchPipeline(pl.value));
      this._q(".msgs").addEventListener("click", e => {
        const chip = e.target.closest(".chip"), rt = e.target.closest(".retry");
        const qx = e.target.closest(".qx");
        if (qx) { const ch = this._chat, q = ch && this._queue.get(ch.id); if (q) { q.splice(+qx.dataset.qi, 1); if (!q.length) this._queue.delete(ch.id); this._renderMessages(); } return; }
        if (chip) this._send(chip.dataset.t);
        else if (rt) { const ch = this._chat; const last = ch && [...ch.m].reverse().find(m => m.r === "u"); if (last) this._send(last.t, true); }
      });
      this._q(".dl").addEventListener("click", e => {
        const del = e.target.closest("[data-del]"), open = e.target.closest("[data-open]");
        if (del) this._removeChat(del.dataset.del);
        else if (open) this._openChat(open.dataset.open);
      });
    }
    _ask(open) { this._q(".ask").hidden = !open; }
    _drawer(open) { this._q(".dr").classList.toggle("open", open); if (open) this._renderDrawer(); }
    _renderAll() {
      const ch = this._chat;
      const t = this._q(".hd .ttl");
      if (t) t.textContent = this._c.title || this._s.title;
      this._renderSelector();
      this._renderMic();
      this._renderMessages(true);
      this._renderBusy();
      this._renderDrawer();
      if (!ch) return;
    }
    _renderSelector() {
      const pl = this._q(".pl");
      if (!pl) return;
      const show = this._c.show_pipeline_selector !== false && !this._c.agent_id && this._pipelines.length > 1;
      pl.hidden = !show;
      if (!show) return;
      pl.innerHTML = this._pipelines.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
      const ch = this._chat;
      pl.value = (ch && this._pipelineOf(ch)) || this._defaultPipeline || "";
    }
    _bubble(m, i, list) {
      if (m.r === "s") return `<div class="sys">${esc(m.t)}</div>`;
      if (m.r === "u") return `<div class="b u">${md(m.t)}</div>`;
      const pending = !m.t && !m.e && i === list.length - 1;   // waiting for the reply (job running, or about to start)
      const body = pending ? '<span class="dots"><i></i><i></i><i></i></span>' : md(m.t);
      const retry = m.e && i === list.length - 1 && !this._busy ? `<button class="retry">${esc(this._s.retry)}</button>` : "";
      return `<div class="b a${m.e ? " err" : ""}">${body}</div>${retry}`;
    }
    _renderMessages(forceScroll) {
      const box = this._q(".msgs"), ch = this._chat;
      if (!box) return;
      const near = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      if (!ch || !ch.m.length) {
        const sug = (this._c.suggestions || []).map(x => `<button class="chip" data-t="${esc(x)}">${esc(x)}</button>`).join("");
        box.innerHTML = `<div class="empty">${svg(ICON.chat)}<p>${esc(this._s.empty)}</p>${sug ? `<div class="chips">${sug}</div>` : ""}</div>`;
        return;
      }
      const q = (this._queue.get(ch.id) || []).map((t, i) => `<div class="b u q" title="${esc(this._s.queued)}">${md(t)}</div><button class="qx" data-qi="${i}">${esc(this._s.unqueue)}</button>`).join("");
      box.innerHTML = ch.m.map((m, i) => this._bubble(m, i, ch.m)).join("") + q;
      if (forceScroll || near) { box.style.scrollBehavior = "auto"; box.scrollTop = box.scrollHeight; box.style.scrollBehavior = ""; }
    }
    _updateLast(msg, chId) {   // streaming: only touch the last bubble
      if (chId !== this._data.active) return;
      const box = this._q(".msgs");
      const el = box && [...box.querySelectorAll(".b.a")].pop();
      if (!el) return this._renderMessages();
      const near = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      el.innerHTML = msg.t ? md(msg.t) : '<span class="dots"><i></i><i></i><i></i></span>';
      if (near) box.scrollTop = box.scrollHeight;
    }
    _clearTap() {
      const b = this._q(".clr"), ch = this._chat;
      if (!b || !ch || !ch.m.length) return;
      this._removeChat(ch.id);
      this._q("textarea").focus();
    }
    _renderBusy() {
      const pl = this._q(".pl"); if (pl) pl.disabled = this._busy;
      const stp = this._q(".stp"); if (stp) stp.hidden = !this._busy;
      const clr = this._q(".clr"); if (clr) { const ch = this._chat; clr.hidden = !ch || !ch.m.length; }
      if (this._fit) this._fit();
    }
    _ago(ts) {
      const m = Math.round((Date.now() - ts) / 6e4);
      if (m < 1) return this._s.just_now;
      try {
        const rtf = new Intl.RelativeTimeFormat((this._hass && this._hass.language) || undefined, { numeric: "auto" });
        if (m < 60) return rtf.format(-m, "minute");
        if (m < 1440) return rtf.format(-Math.round(m / 60), "hour");
        return rtf.format(-Math.round(m / 1440), "day");
      } catch (e) { return new Date(ts).toLocaleDateString(); }
    }
    _renderDrawer() {
      const list = this._data.chats.filter(ch => ch.m.length).sort((a, b) => b.updated - a.updated);
      const live = list.filter(ch => this._isBusy(ch));
      const badge = this._q(".badge");
      if (badge) { badge.hidden = !live.length; badge.textContent = live.length; }
      const dl = this._q(".dl");
      if (!dl) return;
      const item = ch => `<div class="it${ch.id === this._data.active ? " on" : ""}">
        <button class="main" data-open="${esc(ch.id)}"><b>${this._isBusy(ch) ? '<span class="dots sm"><i></i><i></i><i></i></span> ' : ""}${esc(ch.title || this._s.untitled)}</b><small>${esc(this._ago(ch.updated))}</small></button>
        <button class="ib" data-del="${esc(ch.id)}" title="${esc(this._s.remove)}">${svg(ICON.trash)}</button></div>`;
      const rest = list.filter(ch => !this._isBusy(ch));
      dl.innerHTML = list.length
        ? (live.length ? `<div class="grp">${esc(this._s.active)}</div>${live.map(item).join("")}` : "")
          + (rest.length ? (live.length ? `<div class="grp">${esc(this._s.earlier)}</div>` : "") + rest.map(item).join("") : "")
        : `<div class="none">${esc(this._s.no_chats)}</div>`;
    }
  }
  customElements.define("chat-assistant", ChatAssistantCard);

  /* ---------- replace HA's Assist dialog (top-bar button and the `a` shortcut both fire show-dialog) ---------- */
  const cfg = { replace_assist: false, assist_target: "" };
  const haEl = () => document.querySelector("home-assistant");
  const loadCfg = () => {
    const ha = haEl(), h = ha && ha.hass;
    if (!h || !h.connection) return false;
    h.callWS({ type: "chat_assistant/config" }).then(r => Object.assign(cfg, r), () => { /* component older than this script: keep defaults */ });
    return true;
  };
  let tries = 0;
  const wait = setInterval(() => { if (loadCfg() || ++tries > 120) clearInterval(wait); }, 1000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") loadCfg(); });

  const deepFind = (root, tag, out = []) => {   // every <tag> in the page, through shadow roots
    for (const el of root.querySelectorAll("*")) {
      if (el.localName === tag) out.push(el);
      if (el.shadowRoot) deepFind(el.shadowRoot, tag, out);
    }
    return out;
  };
  let dlg = null;
  const closeDialog = () => {
    if (!dlg) return;
    window.removeEventListener("keydown", dlg.esc, true);
    dlg.el.remove(); dlg = null;
  };
  function openDialog(params) {
    closeDialog();
    const el = document.createElement("div");
    const root = el.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      .bd{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.5);-webkit-backdrop-filter:var(--yadash-lite-blur,blur(6px));backdrop-filter:var(--yadash-lite-blur,blur(6px))}
      .pn{width:min(560px,100%);height:min(720px,100%);max-height:100%;border-radius:var(--ha-card-border-radius,16px);overflow:hidden;box-shadow:0 12px 48px rgba(0,0,0,.5);background:var(--card-background-color,#1c1c1c);display:flex}
      .pn>*{flex:1;min-width:0}
      @media (max-width:600px){.pn{width:100%;height:100%;border-radius:0;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);box-sizing:border-box}}
    </style><div class="bd"><div class="pn"></div></div>`;
    const pid = params.pipeline_id && !["last_used", "preferred"].includes(params.pipeline_id) ? params.pipeline_id : undefined;
    const card = document.createElement("chat-assistant");
    card.setConfig({ height: "100%", show_close: true, ...(pid ? { pipeline: pid } : {}) });
    card.hass = haEl().hass;
    root.querySelector(".pn").appendChild(card);
    root.querySelector(".bd").addEventListener("click", e => { if (e.target.classList.contains("bd")) closeDialog(); });
    card.addEventListener("chat-assistant-close", closeDialog);
    const esc = e => { if (e.key === "Escape") { e.stopPropagation(); closeDialog(); } };
    window.addEventListener("keydown", esc, true);
    document.body.appendChild(el);
    dlg = { el, esc };
    if (params.start_listening) card.startListening(); else card.focusInput();
  }
  function openAssist(params) {
    const t = cfg.assist_target;
    if (t && /^#[\w-]+$/.test(t)) {   // prefer the dashboard pop-up; fall back to the built-in dialog when this page has none
      history.pushState(null, "", location.pathname + location.search + t);
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      setTimeout(() => {
        if (deepFind(document, "chat-assistant").some(c => c.getBoundingClientRect().height > 50)) {
          const c = deepFind(document, "chat-assistant").find(x => x.getBoundingClientRect().height > 50);
          if (params.start_listening) c.startListening(); else c.focusInput();
          return;
        }
        history.replaceState(null, "", location.pathname + location.search);
        openDialog(params);
      }, 700);
      return;
    }
    openDialog(params);
  }
  window.addEventListener("show-dialog", e => {
    if (!cfg.replace_assist || !e.detail || e.detail.dialogTag !== "ha-voice-command-dialog") return;
    e.stopImmediatePropagation(); e.preventDefault();
    openAssist(e.detail.dialogParams || {});
  }, true);

  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "chat-assistant", name: "Chat Assistant", preview: false,
    description: "Chat with a Home Assistant conversation agent. Chats are saved per user and continue on every device.",
  });
  console.info(`%c CHAT-ASSISTANT %c ${VERSION} `, "color:#fff;background:#03a9f4;font-weight:700", "color:#03a9f4;background:#fff");
})();
