// In-page scanners (run through page.evaluate). Return plain data.
const BANNED = require("../banned");
const bannedSrc = BANNED.map((r) => [r.source, r.flags]);
exports.textIssues = (p) => p.evaluate((banned) => {
  const res = banned.map(([s, f]) => new RegExp(s, f)); const out = [];
  const walk = (r) => r.childNodes.forEach((n) => {
    if (n.nodeType === 3) { const t = n.textContent.trim(); if (!t || t.length > 400 || /^[.#@:\w-]*\s*[{]|:host|^\/\*/.test(t)) return; const el = n.parentElement; if (el && el.offsetParent === null && getComputedStyle(el).position !== "fixed") return; for (const re of res) { const m = t.match(re); if (m) out.push({ text: t.slice(0, 80), match: m[0] }); } }
    else if (n.nodeType === 1 && !["STYLE", "SCRIPT"].includes(n.tagName)) { if (n.shadowRoot) walk(n.shadowRoot); walk(n); }
  });
  walk(document.body); return out;
}, bannedSrc);
exports.layoutIssues = (p, vp) => p.evaluate((vp) => {
  const out = { tap: [], clip: [], outside: [], empty: [] }; const W = innerWidth, H = innerHeight;
  const sig = (e) => e.localName + (e.className && typeof e.className === "string" ? "." + e.className.split(" ").filter(Boolean).slice(0, 2).join(".") : "") + (e.getAttribute("aria-label") ? "[" + e.getAttribute("aria-label").slice(0, 30) + "]" : "");
  const vis = (e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== "hidden" && c.display !== "none" && c.opacity !== "0" && r.bottom > 0 && r.right > 0 && r.top < H && r.left < W; };
  const all = window.__deep("*");
  for (const e of all) {
    if (!(e instanceof HTMLElement)) continue;
    const inter = e.matches("button, [role=button], a[href], input, ha-switch, mushroom-chip, ha-icon-button, .hd-btn, [tabindex]:not([tabindex='-1'])");
    if (inter && vis(e)) {
      const r = e.getBoundingClientRect();
      if (vp === "phone" && (r.width < 44 || r.height < 44) && !e.closest(".hd-outline")) out.tap.push(sig(e) + " " + Math.round(r.width) + "x" + Math.round(r.height));
      const label = (e.textContent || "").trim() || e.getAttribute("aria-label") || e.getAttribute("title") || e.querySelector("ha-icon, ha-svg-icon, img, svg");
      if (!label && !e.matches("input, ha-switch")) out.empty.push(sig(e));
    }
    if (vis(e) && e.children.length === 0 && (e.textContent || "").trim()) {
      const c = getComputedStyle(e);
      if (e.scrollWidth > e.clientWidth + 2 && c.overflow !== "visible" && c.textOverflow !== "ellipsis" && e.clientWidth > 0) out.clip.push(sig(e) + " " + (e.textContent || "").trim().slice(0, 40));
      const r = e.getBoundingClientRect(); if (r.right > W + 2 && c.position !== "fixed") out.outside.push(sig(e) + " right=" + Math.round(r.right));
    }
  }
  for (const k in out) out[k] = [...new Set(out[k])].slice(0, 12);
  return out;
}, vp);
exports.rawEntityIds = (p) => p.evaluate(() => { const o = []; const walk = (r) => r.childNodes.forEach((n) => { if (n.nodeType === 3) { const t = n.textContent.trim(); if (/\b[a-z_]+\.[a-z0-9_]{3,}\b/.test(t) && /\b(light|switch|sensor|media_player|climate|cover|lock|camera|fan|vacuum)\.[a-z0-9_]+/.test(t) && t.length < 120) o.push(t.slice(0, 80)); } else if (n.nodeType === 1 && !["STYLE", "SCRIPT"].includes(n.tagName)) { if (n.shadowRoot) walk(n.shadowRoot); walk(n); } }); walk(document.body); return o; });
