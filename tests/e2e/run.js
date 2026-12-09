// node e2e/run.js [--only name,name] [--vp phone|desktop]   writes results/<stamp>/ and exits 1 on a NEW failure
const fs = require("fs"), path = require("path"); const L = require("./lib"); const PG = require("./progress");
const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
const only = (arg("--only") || "").split(",").filter(Boolean), onlyVp = arg("--vp");
const OUT = process.env.RESULTS_DIR || path.join(process.env.YADASH_DEMO_HOME || path.join(require("os").homedir(), "yadash-demo"), "results", new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19));
const known = fs.existsSync(path.join(__dirname, "known-issues.txt")) ? fs.readFileSync(path.join(__dirname, "known-issues.txt"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")) : [];
const isKnown = (name, c) => known.find((k) => (name + " " + c.msg + " " + c.info).includes(k));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const tests = fs.readdirSync(path.join(__dirname, "tests")).filter((f) => f.endsWith(".js")).sort().map((f) => require("./tests/" + f)).filter((x) => !only.length || only.includes(x.name));
  const plan = tests.flatMap((tc) => tc.viewports.filter((v) => !onlyVp || v === onlyVp).map((v) => tc.name + "/" + v));
  const live = PG.start(OUT, plan);   // the live progress page (progress.js)
  const b = await L.pw.chromium.launch(); const all = [];
  for (const tc of tests) for (const vp of tc.viewports.filter((v) => !onlyVp || v === onlyVp)) {
    const dir = path.join(OUT, tc.name + "-" + vp); fs.mkdirSync(dir, { recursive: true });
    const t = L.makeT(tc.name + "/" + vp, dir); const t0 = Date.now(); live.test(t.name);
    const ok0 = t.ok; t.ok = (c, msg, info) => { const r = ok0(c, msg, info), x = t.checks[t.checks.length - 1]; live.check(t.name, x, x.ok ? "PASS" : isKnown(t.name, x) ? "KNOWN" : "FAIL"); return r; };   // each check on the page the moment it is done
    try { await tc.run(t, b, vp); } catch (e) { t.ok(false, "test ran to the end", String(e).slice(0, 300)); }
    for (const c of t.checks) { c.known = !c.ok && isKnown(t.name, c) || null; console.log((c.ok ? "PASS  " : c.known ? "KNOWN " : "FAIL  ") + t.name + ": " + c.msg + (c.ok || !c.info ? "" : "  -> " + c.info)); }
    fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify({ name: t.name, secs: (Date.now() - t0) / 1000, checks: t.checks }, null, 1));
    all.push(t); live.tested(t.name, t.checks.length);
  }
  await b.close();
  const cs = all.flatMap((t) => t.checks), pass = cs.filter((c) => c.ok).length, known_ = cs.filter((c) => !c.ok && c.known).length, fail = cs.length - pass - known_;
  console.log(`\n${pass} passed, ${known_} known failures, ${fail} NEW failures  (results: ${OUT})`);
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify({ pass, known: known_, fail }, null, 1));
  live.end();
  process.exit(fail ? 1 : 0);
})();
