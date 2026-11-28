// Collects findings, dedupes them, separates KNOWN from NEW, writes report.md (ranked high > med > low).
const fs = require("fs"), path = require("path");
const RANK = { high: 0, med: 1, low: 2 };
class Findings {
  constructor(dir, knownFile) { this.dir = dir; this.map = new Map(); this.phases = []; this.known = fs.existsSync(knownFile) ? fs.readFileSync(knownFile, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")) : []; }
  add(f) {   // {sev, type, title, where, steps, evidence, shot}
    const key = f.type + "|" + f.title.replace(/\d+/g, "#").slice(0, 120); if (this.suppress && this.suppress.has(f.type + "|" + f.title)) return;
    const old = this.map.get(key);
    if (old) { old.count++; if (old.where.length < 6 && !old.where.includes(f.where)) old.where.push(f.where); return; }
    const blob = [f.type, f.title, f.evidence || ""].join(" ");
    this.map.set(key, { ...f, where: [f.where], count: 1, known: this.known.find((k) => blob.includes(k)) || null });
  }
  all() { return [...this.map.values()].sort((a, b) => RANK[a.sev] - RANK[b.sev] || b.count - a.count); }
  newHigh() { return this.all().filter((f) => !f.known && f.sev === "high").length; }
  write(meta) {
    const all = this.all(), nw = all.filter((f) => !f.known), kn = all.filter((f) => f.known);
    const sec = (title, list) => !list.length ? "" : `\n## ${title}\n` + list.map((f, i) => `\n### ${i + 1}. [${f.sev.toUpperCase()}] ${f.title}${f.known ? "  (known: " + f.known + ")" : ""}\n- type: ${f.type}, seen ${f.count}x\n- where: ${f.where.join("; ")}\n- repro: ${f.steps || "open the page, look at the where"}\n- evidence: ${String(f.evidence || "").replace(/\n/g, " ").slice(0, 500)}${f.shot ? "\n- screenshot: " + path.relative(this.dir, f.shot) : ""}\n`).join("");
    const md = `# YADASH extended run\n\n${meta}\n\nNEW findings: ${nw.length} (high ${nw.filter((f) => f.sev === "high").length}, med ${nw.filter((f) => f.sev === "med").length}, low ${nw.filter((f) => f.sev === "low").length}). Known: ${kn.length}.\n${sec("NEW findings", nw)}${sec("Known findings", kn)}`;
    fs.writeFileSync(path.join(this.dir, "report.md"), md); fs.writeFileSync(path.join(this.dir, "findings.json"), JSON.stringify(all, null, 1));
    return { nw: nw.length, kn: kn.length, newHigh: this.newHigh() };
  }
}
module.exports = { Findings };
