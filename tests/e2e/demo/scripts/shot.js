// NODE_PATH=<dir with playwright>/node_modules node scripts/shot.js
const { chromium } = require('playwright');
const H = 'http://localhost:8124', C = H + '/';
async function tokens() {
  const j = (u, b) => fetch(H + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());
  const f = await j('/auth/login_flow', { client_id: C, handler: ['homeassistant', null], redirect_uri: C });
  const r = await j('/auth/login_flow/' + f.flow_id, { username: 'demo', password: 'demo-demo-1234', client_id: C });
  const t = await fetch(H + '/auth/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: r.result, client_id: C }) }).then(r => r.json());
  return { ...t, hassUrl: H, clientId: C, expires: Date.now() + 1.8e6 };
}
(async () => {
  const b = await chromium.launch();
  for (const [name, vp] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    const tok = await tokens();
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1 });
    await ctx.addInitScript(t => localStorage.setItem('hassTokens', JSON.stringify(t)), tok);
    const p = await ctx.newPage(); const errs = [];
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
    p.on('pageerror', e => errs.push('PAGEERR ' + String(e).slice(0, 200)));
    await p.goto(H + '/home-dashboard/0');
    await p.waitForTimeout(30000);
    await p.screenshot({ path: `shots/${name}.png` });
    const bad = await p.evaluate(() => { const out = []; const walk = r => r.querySelectorAll('*').forEach(e => { if (e.localName === 'hui-error-card' || e.localName === 'hui-warning') out.push((e.shadowRoot?.textContent || e.textContent || '').trim().slice(0, 120)); if (e.shadowRoot) walk(e.shadowRoot); }); walk(document); return out; });
    console.log(name, p.url(), '\nerrors:', [...new Set(errs)].slice(0, 15), '\nbad cards:', [...new Set(bad)]);
    await ctx.close();
  }
  await b.close();
})();
