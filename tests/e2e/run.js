// node tests/e2e/run.js [--only name,name] [--vp phone|desktop]
const fs = require("fs"), path = require("path");
const OUT = process.env.RESULTS_DIR || path.join(process.env.YADASH_DEMO_HOME || path.join(require("os").homedir(), "yadash-demo"), "results", new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19));
const known = fs.existsSync(path.join(__dirname, "known-issues.txt")) ? fs.readFileSync(path.join(__dirname, "known-issues.txt"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")) : [];
const isKnown = (name, c) => known.find((k) => (name + " " + c.msg + " " + c.info).includes(k));
const status = (c) => c.skip ? "SKIP" : c.ok ? "PASS" : c.known ? "KNOWN" : "FAIL";
(async () => {
  const args = process.argv.slice(2), options = new Map();
  for (let i = 0; i < args.length; i += 2) {
    const option = args[i], value = args[i + 1];
    if (!["--only", "--vp"].includes(option)) throw new Error("Unknown option: " + option);
    if (options.has(option)) throw new Error("Duplicate option: " + option);
    if (!value || value.startsWith("--")) throw new Error(option + " requires a value");
    options.set(option, value);
  }
  const only = options.has("--only") ? options.get("--only").split(",") : [];
  const onlyVp = options.get("--vp");
  if (onlyVp && !["phone", "desktop"].includes(onlyVp)) throw new Error("Unknown viewport: " + onlyVp);
  const haUrl = process.env.HA_URL;
  if (!only.length && (!haUrl || new URL(haUrl).port === "8124")) {
    throw new Error("Use --only name[,name] on the shared demo, or set HA_URL to a separate worker.");
  }
  const L = require("./lib"), PG = require("./progress");
  const available = fs.readdirSync(path.join(__dirname, "tests")).filter((f) => f.endsWith(".js")).sort().map((f) => require("./tests/" + f));
  const unknown = only.filter((name) => !available.some((tc) => tc.name === name));
  if (unknown.length) throw new Error("Unknown browser tests: " + unknown.join(", "));
  const tests = available.filter((x) => !only.length || only.includes(x.name));
  const plan = tests.flatMap((tc) => tc.viewports.filter((v) => !onlyVp || v === onlyVp).map((v) => tc.name + "/" + v));
  if (!plan.length) throw new Error("No browser tests match the selected filters");
  fs.mkdirSync(OUT, { recursive: true });
  const live = PG.start(OUT, plan);   // the live progress page (progress.js)
  const b = await L.pw.chromium.launch(); const all = [];
  for (const tc of tests) for (const vp of tc.viewports.filter((v) => !onlyVp || v === onlyVp)) {
    const dir = path.join(OUT, tc.name + "-" + vp); fs.mkdirSync(dir, { recursive: true });
    const t = L.makeT(tc.name + "/" + vp, dir); const t0 = Date.now(); live.test(t.name);
    const ok0 = t.ok; t.ok = (c, msg, info) => {
      const r = ok0(c, msg, info), x = t.checks[t.checks.length - 1];
      x.known = !x.ok && isKnown(t.name, x) || null;
      live.check(t.name, x, status(x));
      return r;
    };
    const skip0 = t.skip; t.skip = (msg) => {
      skip0(msg);
      live.check(t.name, t.checks[t.checks.length - 1], "SKIP");
    };
    try { await tc.run(t, b, vp); } catch (e) { t.ok(false, "test ran to the end", String(e).slice(0, 300)); }
    if (!t.checks.length) t.ok(false, "test reported checks or an explicit skip");
    for (const c of t.checks) console.log(status(c).padEnd(6) + t.name + ": " + c.msg + (c.ok || !c.info ? "" : "  -> " + c.info));
    fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify({ name: t.name, secs: (Date.now() - t0) / 1000, checks: t.checks }, null, 1));
    all.push(t);
    if (t.checks.every((c) => !c.skip && (c.ok || c.known))) live.tested(t.name, t.checks.length);
  }
  await b.close();
  const counts = { PASS: 0, SKIP: 0, KNOWN: 0, FAIL: 0 };
  for (const t of all) for (const c of t.checks) counts[status(c)]++;
  const { PASS: pass, SKIP: skip, KNOWN: known_, FAIL: fail } = counts;
  console.log(`\n${pass} passed, ${skip} skipped, ${known_} known failures, ${fail} NEW failures  (results: ${OUT})`);
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify({ pass, skip, known: known_, fail }, null, 1));
  live.end();
  process.exit(fail ? 1 : 0);
})().catch((err) => { console.error(err.message); process.exit(1); });
