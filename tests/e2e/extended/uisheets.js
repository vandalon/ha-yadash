// Contact sheets for a UI sweep folder: several screenshots side by side in one picture, each with its name, so a person or a model sees many screens fast.
// node extended/uisheets.js <folder with .jpg files> [per sheet] -> <folder>/../sheets/sheet-NN.jpg and sheets.txt (which screens are on which sheet)
const fs = require("fs"), path = require("path"); const pw = require("playwright");
(async () => {
  const src = process.argv[2], per = parseInt(process.argv[3] || "3"); const out = path.join(src, "..", "sheets"); fs.mkdirSync(out, { recursive: true });
  const files = fs.readdirSync(src).filter((f) => /\.jpe?g$/.test(f)).map((f) => ({ f, t: fs.statSync(path.join(src, f)).mtimeMs })).sort((a, b) => a.t - b.t).map((x) => x.f);
  const b = await pw.chromium.launch(); const p = await b.newPage(); const list = [];
  for (let i = 0; i * per < files.length; i++) {
    const part = files.slice(i * per, i * per + per); const name = "sheet-" + String(i + 1).padStart(2, "0") + ".jpg";
    const tmp = path.join(out, "sheet.html"); fs.writeFileSync(tmp, `<body style="margin:0;background:#444;display:inline-flex;gap:10px;padding:6px;font:600 30px sans-serif;color:#fff">${part.map((f) => `<div><div style="padding:4px 2px;max-width:${per === 1 ? 1280 : 760}px;overflow:hidden;white-space:nowrap">${f.replace(/\.jpg$/, "")}</div><img src="file://${path.join(src, f)}" style="display:block"></div>`).join("")}</body>`); await p.goto("file://" + tmp);
    await p.waitForFunction(() => [...document.images].every((i) => i.complete)); const box = await p.evaluate(() => { const r = document.body.getBoundingClientRect(); return { w: Math.ceil(r.width), h: Math.ceil(r.height) }; });
    await p.setViewportSize({ width: box.w, height: box.h }); await p.screenshot({ path: path.join(out, name), type: "jpeg", quality: 72 }); list.push(name + ": " + part.map((f) => f.replace(/\.jpg$/, "")).join(" | "));
  }
  await b.close(); fs.rmSync(path.join(out, "sheet.html"), { force: true }); fs.writeFileSync(path.join(out, "sheets.txt"), list.join("\n") + "\n"); console.log(src + ": " + list.length + " sheets");
})();
