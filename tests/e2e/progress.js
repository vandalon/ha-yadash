// Live progress of an e2e run: an HTML page (results/progress.html) written after every check; it reloads itself every 5 seconds, a finished one every 10 (so an open page shows the next round when it starts).
// The expected total comes from the last completed checks for each group in check-counts.json.
const fs = require("fs"), path = require("path");

function start(outDir, planned) {
  const file = path.join(path.dirname(outDir), "progress.html");   // always the same place: open it once, it reloads itself every 5 seconds
  const countsFile = path.join(__dirname, "check-counts.json");
  let counts = {}; try { counts = JSON.parse(fs.readFileSync(countsFile, "utf8")); } catch (e) { /* first run */ }
  const st = { checks: [], now: "", done: false, total: planned.reduce((a, k) => a + (counts[k] || 0), 0) };
  const esc = (x) => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const write = () => {
    const p = st.checks.filter((c) => c.k === "PASS").length, f = st.checks.filter((c) => c.k === "FAIL").length, kn = st.checks.filter((c) => c.k === "KNOWN").length, sk = st.checks.filter((c) => c.k === "SKIP").length, n = st.checks.length, tot = st.done ? n : Math.max(st.total, n);
    const pct = st.done ? 100 : tot ? Math.min(99, Math.round(n * 100 / tot)) : 0;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="${st.done ? 10 : 5}"><title>YADASH test progress ${pct}%</title><style>
body{font-family:system-ui;margin:20px;color:#222}#bar{background:#eee;border-radius:6px;height:22px;max-width:640px}#bar i{display:block;background:${f ? "#c62828" : "#1a7f37"};height:22px;border-radius:6px;width:${pct}%}
td{padding:2px 8px;border-bottom:1px solid #eee;font-size:13px}.FAIL td{background:#fde4e4}.KNOWN td{background:#fff4d6}.SKIP td{background:#edf1f5;color:#48576a}.PASS td:last-child{color:#1a7f37}</style></head><body>
<h1>YADASH test progress</h1><div id="bar"><i></i></div><p>${st.done ? "Finished. " : ""}${n}${tot ? " of " + (st.total && !st.done ? "about " : "") + tot : ""} checks (${pct}%) · ${p} passed, ${f} failed${kn ? ", " + kn + " known" : ""}${sk ? ", " + sk + " skipped" : ""}</p>
<p style="color:#555">${st.done ? "Results: " + esc(outDir) : "Running: " + esc(st.now || "starting") + " · this page reloads every 5 seconds"}</p>
<table>${st.checks.slice().reverse().map((c) => `<tr class="${c.k}"><td>${esc(c.t)}</td><td>${esc(c.m)}</td><td>${c.k}</td></tr>`).join("")}</table></body></html>`;
    try { fs.writeFileSync(file + ".tmp", html); fs.renameSync(file + ".tmp", file); fs.copyFileSync(file, path.join(outDir, "progress.html")); } catch (e) { /* the page only */ }
  };
  console.log("Live progress: file://" + file); write();
  return {
    test: (name) => { st.now = name; write(); },
    check: (name, c, kind) => { st.checks.push({ t: name, m: c.msg, k: kind }); write(); },
    tested: (name, n) => { counts[name] = n; },
    end: () => { st.done = true; st.now = ""; write(); try { fs.writeFileSync(countsFile, JSON.stringify(Object.fromEntries(Object.entries(counts).sort()), null, 1) + "\n"); } catch (e) { /* no counts */ } },
  };
}
module.exports = { start };
