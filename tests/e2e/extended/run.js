// node e2e/extended/run.js [--phase A,B] [--seed N] [--steps N] [--minutes N]
const fs = require("fs"), path = require("path"); const L = require("../lib"); const { Findings } = require("./findings");
const arg = (n, d) => {
  const i = process.argv.indexOf(n);
  if (i < 0) return d;
  const value = process.argv[i + 1];
  if (!value || value.startsWith("--")) throw new Error(n + " requires a value");
  return value;
};
const phases = arg("--phase", "A,B").split(","), seed = parseInt(arg("--seed", String(Date.now() % 100000))), steps = parseInt(arg("--steps", "40")), minutes = parseFloat(arg("--minutes", "30"));
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 16), root = path.join(process.env.YADASH_DEMO_HOME || path.join(require("os").homedir(), "yadash-demo"), "results");
const dir = process.env.EXT_DIR || path.join(root, "ext-" + stamp);
const t0 = Date.now(), left = () => minutes * 60000 - (Date.now() - t0);
(async () => {
  const impl = { A: ["crawl", "A crawl"], B: ["monkey", "B edit-mode monkey"], C: ["permutations", "C option permutations"], D: ["scenarios", "D scenarios"] };
  const unknown = phases.filter((ph) => !Object.hasOwn(impl, ph));
  if (unknown.length) throw new Error("Unknown extended phases: " + unknown.map((ph) => JSON.stringify(ph)).join(", "));
  const only = arg("--only", "");
  fs.mkdirSync(dir, { recursive: true });
  const F = new Findings(dir, path.join(__dirname, "known-issues.txt")); const b = await L.pw.chromium.launch(); const C = { b, F, dir, seed, steps, left, only };
  let crashed = false;
  for (const ph of phases) {
    const [f, name] = impl[ph];
    console.log("phase " + name + " ...");
    try { await require("./" + f)(C); }
    catch (e) {
      crashed = true;
      F.add({ sev: "high", type: "runner", title: "Phase " + ph + " crashed: " + String(e).split("\n")[0].slice(0, 90), where: "runner", steps: "rerun with --phase " + ph, evidence: String(e).slice(0, 400) });
    }
  }
  await b.close();
  const r = F.write(`Date: ${new Date().toISOString()}\nPhases: ${phases.join(",")}  Seed: ${seed}  Steps: ${steps}  Viewports: phone 390x844, desktop 1280x900  Minutes used: ${((Date.now() - t0) / 60000).toFixed(1)}\nReplay the monkey: run-extended.sh --phase B --seed ${seed}`);
  console.log(`NEW ${r.nw} (high ${r.newHigh}), known ${r.kn}. Report: ${path.join(dir, "report.md")}`);
  const keep = parseInt(process.env.KEEP || "10"); const old = fs.readdirSync(root).filter((d) => d.startsWith("ext-")).sort(); for (const d of old.slice(0, Math.max(0, old.length - keep))) fs.rmSync(path.join(root, d), { recursive: true, force: true });
  process.exit(crashed || r.newHigh ? 1 : 0);
})().catch((err) => { console.error(err.message); process.exit(1); });
