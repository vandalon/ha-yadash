// node extended/merge.js <out-dir> <worker-dir>...   merge the findings.json of parallel workers into one report.md
const fs = require("fs"), path = require("path"); const { Findings } = require("./findings");
const [out, ...dirs] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const F = new Findings(out, path.join(__dirname, "known-issues.txt"));
for (const d of dirs) { const f = path.join(d, "findings.json"); if (!fs.existsSync(f)) continue;
  for (const x of JSON.parse(fs.readFileSync(f, "utf8"))) { const key = x.type + "|" + x.title.replace(/\d+/g, "#").slice(0, 120), old = F.map.get(key);
    if (old) { old.count += x.count; for (const w of x.where) if (old.where.length < 6 && !old.where.includes(w)) old.where.push(w); } else F.map.set(key, { ...x }); } }
const r = F.write(`Merged from ${dirs.length} parallel workers on ${new Date().toISOString()}`);
console.log(`NEW ${r.nw} (high ${r.newHigh}), known ${r.kn}. Report: ${path.join(out, "report.md")}`);
process.exit(r.newHigh ? 1 : 0);
