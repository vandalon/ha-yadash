# YADASH e2e checks (live, against the real HA)

All scripts here run on demand only (never CI, never a hook). They need Playwright in `~/yadash-pw/node_modules` and a saved login
(`HA_URL=https://<ha> node docs/yadash/e2e/run.js --login`, state in `~/yadash-pw/auth.json`). The HA url is read from
`docs/yadash/e2e/local.url` (gitignored). Output goes to `docs/yadash/e2e/out/` (gitignored).

## Regression check for edit mode

Run it after every change to `custom_components/yadash/frontend/yadash-edit.js` once the build is deployed to HA:

```bash
node docs/yadash/e2e/regress-editmode.mjs
```

It runs chromium and webkit, each at 1600x1000 and 390x844, one browser at a time (about 8 min), and prints a PASS/FAIL table plus the details
of every FAIL. Exit code 1 means at least one FAIL. Read-only: the only write-like step is an add-card draft that is cancelled
(Done is never pressed). Useful options: `--offline` (fast, no browser, about 1 s), `--browser chromium`, `--viewport phone`, `--no-offline`.
The list of checks is at the top of the script. Checks that cannot be automated are printed as MANUAL.

When you add an owner decision to `DESIGN-DECISIONS.md`, add a check for it in this script (a DOM check in `viewChecks`, or an offline CSS/source check in `offline()`).
The `build` rows compare the build served by HA with `BUILD` in the file: if HA still serves an older build they FAIL until the deploy has finished.

Other scripts: `run.js` (read-only sweep of pages and pop-ups), `check_addcard.js`, `check_xchips.js` (single-topic checks), `live-edit.js` (local only, mutates and restores).
