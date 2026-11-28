// First setup makes YADASH the default dashboard once: fresh -> home-dashboard; an existing other choice stays; a later change is never re-applied.
// Runs reset.sh first (fresh state), then leaves the default-dashboard setting as it found it.
const L = require("../lib"); const path = require("path"); const { execSync } = require("child_process");
const get = async (h) => ((await h.call("frontend/get_system_data", { key: "core" })).value) || {};
module.exports = { name: "default-panel", viewports: ["desktop"], async run(t, b) {
  execSync(path.join(__dirname, "..", "demo", "reset.sh") + " >/dev/null", { stdio: "ignore", timeout: 300000 });   // a fresh install: nobody has opened the dashboard yet
  let h; for (let i = 0; i < 12 && !h; i++) { try { h = await L.ha(); } catch (e) { await L.sleep(8000); } }
  const was = await get(h);
  const open = async () => { const s = await L.session(b, "desktop"); await L.openDash(s); await L.sleep(6000); await s.ctx.close(); };
  try {
    await open(); const a = await get(h);
    t.ok(a.defaultPanel === "home-dashboard", "a fresh setup makes YADASH the default dashboard", JSON.stringify(a));
    await h.call("frontend/set_system_data", { key: "core", value: { defaultPanel: "energy" } }); await open();
    t.ok((await get(h)).defaultPanel === "energy", "a later choice of another default is not re-applied", JSON.stringify(await get(h)));
    await h.api("/api/services/yadash/regenerate", { method: "POST", body: "{}" }); await L.sleep(4000); await open();
    t.ok((await get(h)).defaultPanel === "energy", "regenerate does not re-apply it", JSON.stringify(await get(h)));
  } finally { await h.call("frontend/set_system_data", { key: "core", value: was }).catch(() => {}); h.close(); }
} };
