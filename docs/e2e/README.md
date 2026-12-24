# YADASH browser tests

Run the tests on a [demo Home Assistant](../../tests/e2e/demo/README.md). Use the [test checklist](../../tests/e2e/CHECKLIST.md) for a release round.

## Setup

Start Docker and install Playwright with its Chromium browser:

```bash
npm install --prefix "$HOME/yadash-pw" playwright
"$HOME/yadash-pw/node_modules/.bin/playwright" install chromium
```

Run the commands below from the repository root. The runner starts the demo if needed and signs in with the demo account.

## Shared demo

Use an agreed list of test groups with `--only`. Save and restore the demo settings as described in the checklist. For example, to check the editor:

```bash
tests/e2e/demo/run-e2e.sh --only edit-mode,editor-controls
```

Add `--vp phone` or `--vp desktop` to check one screen size. The test names and screen sizes are defined in [tests/e2e/tests](../../tests/e2e/tests/).

## Separate demo

Use a fresh worker with an unused number for the full suite. For example, worker 1 uses port 8125:

```bash
YADASH_INSTANCE=1 YADASH_BETA_FIXTURES=1 YADASH_REF="$PWD" tests/e2e/demo/run-e2e.sh
```

`YADASH_REF` selects the checkout to install when the worker is first built. To install new code on an existing worker, use `update.sh` with the same worker number and the checkout path.

## Results

The runner prints the result folder at the end. It contains `summary.json`, details for each test group and any screenshots captured by the checks. The summary counts skipped checks and known failures separately. Review both before calling a release round complete.
