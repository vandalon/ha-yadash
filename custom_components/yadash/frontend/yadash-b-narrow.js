/* YADASH behaviour "narrow cards" (always on with a YADASH dashboard; loaded by yadash-behaviour.js).
   A Bubble climate card, light / fan slider or vacuum card that really is narrow on the screen shows no controls: no plus and minus,
   no buttons, no slider. Narrow = at most about half of its row (the nearest grid above it: a section, a grid card, a pop-up grid), or under 240 px.
   The width is measured on the page (a ResizeObserver), so it follows the screen size, rotation and a resize in edit mode.
   The card gets the attribute yadash-narrow; its own styles (engine/bubble.py NARROW_CSS) hide the controls.
   A narrow slider works as an on / off button: a tap toggles the light or fan, the icon and a hold keep their own actions. */
let offs = [], activeWatch = null;
const NARROW_PX = 240, SHARE = 0.6;
const tileInline = c => !!c && c.type === "tile" && c.features_position === "inline" && (c.features || []).length > 0;   // an HA tile with a control in its line (lock, cover, vacuum...)
const ours = c => !!c && (tileInline(c) || !!c.yadash_one_line || !!c.yadash_glide || c.card_type === "climate" || (c.card_type === "button" && (c.button_type === "slider" || String(c.entity || "").startsWith("vacuum."))));
const rowOf = el => { for (let p = el, i = 0; i < 14; i++) { p = p.parentElement || (p.parentNode && p.parentNode.host); if (!p) break;
  const d = getComputedStyle(p).display; if (d === "grid" || d === "inline-grid") return p; } return null; };
const whole = el => {   // a one-line tile (engine/generator.py cost tiles, yadash_one_line): narrow -> its amount as a whole number ("16.8 kWh" -> "17 kWh"), wide -> as sent
  const s = (el.shadowRoot || el).querySelector(".bubble-state"); if (!s) return;
  if (s.textContent !== s.__ydShown) s.__ydRaw = s.textContent;   // Bubble wrote a new text
  const t = el.hasAttribute("yadash-narrow") ? s.__ydRaw.replace(/\d+[.,]\d+/g, m => String(Math.round(parseFloat(m.replace(",", "."))))) : s.__ydRaw;
  s.__ydShown = t; if (s.textContent !== t) s.textContent = t;

};
const glide = el => {   // a one-line name that is cut off: when the card comes into view, scroll it to the end and back, once each time
  const n = (el.shadowRoot || el).querySelector(".bubble-name"); if (!n || n.__ydGlide) return;
  const cs = getComputedStyle(n), cx = (glide.cv = glide.cv || document.createElement("canvas")).getContext("2d"); cx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const max = Math.ceil(cx.measureText(n.textContent.trim()).width + (parseFloat(cs.letterSpacing) || 0) * n.textContent.trim().length - n.clientWidth); if (max <= 0) return;   // the full text width (the box itself reports only what shows)
  n.__ydGlide = true; const ms = Math.max(1200, max * 25), t0 = performance.now(); n.style.setProperty("text-overflow", "clip", "important");
  const step = now => { const t = now - t0, go = ms, hold = 700;   // to the end, a short stop, back
    n.style.textIndent = -(t < go ? max * ease(t / go) : t < go + hold ? max : t < 2 * go + hold ? max * (1 - ease((t - go - hold) / go)) : 0) + "px";
    if (t < 2 * go + hold) requestAnimationFrame(step); else { n.style.textIndent = ""; n.style.removeProperty("text-overflow"); n.__ydGlide = false; } };
  requestAnimationFrame(step);
};
const fit = el => {   // a name that is too long first gets a smaller font, down to 85 %; the scroll is for what still does not fit
  const n = (el.shadowRoot || el).querySelector(".bubble-name"); if (!n || n.__ydGlide || !n.clientWidth) return;
  n.style.removeProperty("font-size"); const fs = parseFloat(getComputedStyle(n).fontSize);
  const rg = document.createRange(); rg.selectNodeContents(n); const w = rg.getBoundingClientRect().width;   // the drawn text, in the fonts it really uses (a canvas guess missed a larger font on an inner part)
  if (w <= n.clientWidth + .5) return;
  n.style.setProperty("font-size", Math.max((el.config && el.config.yadash_fit_min) || .85, (n.clientWidth - 1) / w) * fs + "px", "important");
  n.querySelectorAll("*").forEach(c => c.style.setProperty("font-size", "inherit", "important"));   // an inner part with its own size follows
};
const ease = x => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
const cfg = el => el.config || el._config;
const TILE_CSS = "ha-card{container-type:inline-size}@container (max-width: 239px){hui-card-features{display:none !important}}";   // a narrow tile: no control in its line (it was cut off); CSS, so it follows every width at once
const tileCss = el => { const r = el.shadowRoot; if (!r || r.querySelector("style[data-yd-narrow]")) return; const st = document.createElement("style"); st.dataset.ydNarrow = ""; st.textContent = TILE_CSS; r.append(st); };
const measure = el => {
  const w = el.offsetWidth; if (!w) return;   // hidden (a closed pop-up): measured when it shows
  const row = rowOf(el), rw = row ? row.clientWidth : 0;
  el.toggleAttribute("yadash-narrow", w < NARROW_PX || (rw > 0 && w < rw * SHARE));
  if (el.localName === "hui-tile-card") { tileCss(el); return; }
  if (el.config && el.config.yadash_one_line) whole(el);
  if (el.config && (el.config.yadash_glide || el.config.yadash_fit_min)) fit(el);
};
export function start(api) {
  const cards = new Map(), rows = new Map();
  const safe = el => { try { measure(el); } catch (err) { console.warn("YADASH narrow:", err); } };
  const ro = new ResizeObserver(entries => entries.forEach(({ target }) => {
    if (cards.has(target)) watch(target);
    for (const card of [...(rows.get(target) || [])]) watch(card);
  }));
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) setTimeout(() => {
      if (activeWatch === watch && cards.has(e.target)) { fit(e.target); glide(e.target); }
    }, 300);
  }), { threshold: 0.9 });
  const unrow = (card, row) => {
    if (!row) return;
    const set = rows.get(row);
    set?.delete(card);
    if (!set?.size) { rows.delete(row); ro.unobserve(row); }
  };
  const forget = el => {
    const data = cards.get(el); if (!data) return;
    ro.unobserve(el); io.unobserve(el); data.text.disconnect();
    unrow(el, data.row); cards.delete(el); el.removeAttribute("yadash-narrow");
    el.shadowRoot?.querySelector("style[data-yd-narrow]")?.remove();
  };
  const watch = el => {
    if (activeWatch !== watch) return;
    if (!el.isConnected || !ours(cfg(el))) { forget(el); return; }
    const c = cfg(el), row = rowOf(el);
    let data = cards.get(el);
    if (data?.config !== c) {
      forget(el);
      data = { config: c, row: null, target: null, text: new MutationObserver(() => safe(el)) };
      cards.set(el, data); ro.observe(el);
      if (c.yadash_one_line || c.yadash_glide) io.observe(el);
    }
    if (data.row !== row) {
      unrow(el, data.row); data.row = row;
      if (row) {
        if (!rows.has(row)) { rows.set(row, new Set()); ro.observe(row); }
        rows.get(row).add(el);
      }
    }
    safe(el);
    const target = c.yadash_one_line ? el.shadowRoot?.querySelector(".bubble-state") :
      c.yadash_fit_min ? el.shadowRoot?.querySelector(".bubble-name") : null;
    if (data.target !== target) {
      data.text.disconnect(); data.target = target;
      if (target) data.text.observe(target, { childList: true, characterData: true, subtree: true });
    }
  };
  activeWatch = watch;
  offs.push(() => { ro.disconnect(); io.disconnect(); for (const el of cards.keys()) forget(el); });
  const scan = root => { for (const el of root.querySelectorAll("*")) { if (el.localName === "bubble-card" || el.localName === "hui-tile-card") watch(el); if (el.shadowRoot) scan(el.shadowRoot); } };
  const hook = C => { const p = C && C.prototype; if (!p || p.__ydNarrow) return; p.__ydNarrow = true; const sc = p.setConfig;
    p.setConfig = function () { const r = sc.apply(this, arguments); requestAnimationFrame(() => activeWatch?.(this)); return r; }; };
  for (const tag of ["bubble-card", "hui-tile-card"]) {
    if (customElements.get(tag)) hook(customElements.get(tag));
    else customElements.whenDefined(tag).then(() => hook(customElements.get(tag)));
  }
  const again = () => {
    if (activeWatch !== watch) return;
    for (const el of cards.keys()) if (!el.isConnected) forget(el);
    try { scan(document); } catch (e) { /* page not ready */ }
  };
  again(); const t = setInterval(again, 2000), end = setTimeout(() => clearInterval(t), 20000);
  offs.push(() => { clearInterval(t); clearTimeout(end); });
  const onHash = () => [300, 1200].forEach(ms => setTimeout(again, ms));
  window.addEventListener("hashchange", onHash); offs.push(() => window.removeEventListener("hashchange", onHash));
  // a narrow slider: no slide; a short tap toggles it
  const narrowSlider = path => {
    const card = path.find(n => n && n.localName === "bubble-card");
    if (!card || !card.hasAttribute("yadash-narrow") || !card.config || card.config.button_type !== "slider") return null;
    if (path.some(n => n && n.classList && (n.classList.contains("bubble-main-icon-container") || n.classList.contains("bubble-sub-button")))) return null;   // the icon keeps its action
    return card;
  };
  let down = null;
  offs.push(api.listen("pointerdown", e => {
    const card = narrowSlider(e.composedPath ? e.composedPath() : []); down = null;
    if (!card || !e.isPrimary) return;
    down = { card, x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    e.stopPropagation();   // Bubble's slider never sees the press (other behaviours, e.g. the hold, still do)
  }));
  offs.push(api.listen("pointermove", e => { if (down && e.pointerId === down.id) { if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) down.moved = true; e.stopPropagation(); } }));
  offs.push(api.listen("pointerup", e => {
    const d = down; if (!d || e.pointerId !== d.id) return; down = null; e.stopPropagation();
    if (d.moved || performance.now() - d.t >= 500) return;   // a scroll or a hold: no toggle
    const ent = d.card.config.entity, h = api.hass(); if (!h || !ent) return;
    api.haptic("light"); h.callService(ent.split(".")[0], "toggle", { entity_id: ent });
  }));
  offs.push(api.listen("click", e => { if (narrowSlider(e.composedPath ? e.composedPath() : [])) e.stopPropagation(); }));
}
export function stop() { activeWatch = null; offs.forEach(f => f()); offs = []; }
