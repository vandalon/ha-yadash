# YADASH browser tests

Run the tests on a [demo Home Assistant](../../tests/e2e/demo/README.md). Use the [test checklist](../../tests/e2e/CHECKLIST.md) for a release round.

## Setup

Start Docker and use Node 22, as in CI. Install Playwright with its Chromium browser.

```bash
npm install --prefix "$HOME/yadash-pw" playwright
"$HOME/yadash-pw/node_modules/.bin/playwright" install chromium
```

Run the commands below from the repository root. The runner starts the demo if needed and signs in with the demo account.

## Shared demo

Use an agreed list of test groups with `--only`. Save and restore the demo settings as described in the checklist. For example, run the dashboard and settings dialog checks together.

```bash
tests/e2e/demo/run-e2e.sh --only dashboard,settings-dialog
```

Add `--vp phone` or `--vp desktop` to check one screen size. Use the exported `name` and `viewports` values in [tests/e2e/tests](../../tests/e2e/tests/). For release groups, see the checklist. The runner accepts `--only` and `--vp`. Passing `--only-gates` is an error.

## Separate demo

Use a fresh worker with an unused number for the full suite. Worker 1 uses port 8125.

```bash
YADASH_INSTANCE=1 YADASH_BETA_FIXTURES=1 YADASH_REF="$PWD" tests/e2e/demo/run-e2e.sh
```

`YADASH_REF` selects the checkout to install when the worker is first built. To install new code on an existing worker, use `update.sh` with the same worker number and the checkout path.

If you call `node tests/e2e/run.js` directly, set `HA_URL` to the running worker's address. With no `HA_URL`, the runner uses port 8124 and requires `--only`.

The runner launches Chromium for both viewport sizes. Some touch groups send Chromium-specific touch events. Use the checklist's separate Safari and physical iPhone checks for WebKit and device coverage. Worker demos run without Music Assistant. Use an isolated MA setup for MA behavior that the release changes.

## Results

The runner prints the result folder at the end. It contains `summary.json`, details for each test group and any screenshots captured by the checks. A new failure exits nonzero. Skips and matches in [known-issues.txt](../../tests/e2e/known-issues.txt) are counted separately and can return exit zero. The release checklist explains when they still block.
