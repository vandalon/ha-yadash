# Release test checklist

Use this for every stable release, beta and release candidate. Test the candidate commit and cover changes since the last release in that channel. Batch changes into one round and repeat the failed checks and affected flows on the fixed candidate until clean. Keep one round report with the commit, candidate and upgrade versions, HA and browser versions, results folder, and the pass, fail or skip for each required check.

## Automatic tests

1. Require a green **Validate** run for the candidate. It runs Hassfest, Marketplace metadata validation, Python tests and JavaScript syntax checks, plus a canary against the HA image in [demo/IMAGE.txt](demo/IMAGE.txt). Most Python tests use stubs. The canary checks HA internals against one installed version. Browser and device checks run outside CI. See [Contributing](../../CONTRIBUTING.md) for the tag and zip checks.
2. Use a worker with beta fixtures for the release round. Confirm it runs the candidate and the dashboard is ready. For a beta or RC, run the core groups below on both declared viewports and add the groups for changed code and fixed bugs. For a stable release, run the full suite on a separate worker and complete the manual checks below.

   ```bash
   YADASH_INSTANCE=1 YADASH_BETA_FIXTURES=1 YADASH_REF="$PWD" tests/e2e/demo/run-e2e.sh --only dashboard,room-popups,edit-mode,media-carousel,generated,beta-flows,regressions,popup-drag-resize
   ```

   Use an unused worker number for a fresh checkout. For an existing worker, install the candidate first as described in the [browser test guide](../../docs/e2e/README.md).
3. Use the group that covers the changed behavior. For example, `options-flow`, `default-panel` and `edit-conflict` cover options, the system's default dashboard and concurrent editing. `popup-map-swipe` and `autohide-touch` send Chromium touch events. `card-state`, `card-lifecycle`, `card-refresh`, `device-lifecycle`, `recovery` and `controls` exercise simulated state or devices. The `ma` group skips on workers. For an MA change, run the affected path with a working MA server and safe test speakers.
4. A new failure, missing result, failed restore, or unverified required path blocks release. Exit zero can include `SKIP` and `KNOWN`. Match any known failure to the documented issue and record the reason. If a necessary check was skipped or masked, get equivalent evidence on the right fixture, browser or device before publishing. Keep the detailed results and screenshots with the round report.

### Offline pop-up regression gate

Run both fixtures for every stable release and for any release that changes pop-ups or overlay behavior. Run from the repository root with the Python test dependencies and Playwright's Chromium and WebKit browsers installed. If you used the [browser test guide](../../docs/e2e/README.md) and still need WebKit, run `"$HOME/yadash-pw/node_modules/.bin/playwright" install webkit`. Set `NODE_PATH` to your Playwright module directory if it differs from the default below.

```bash
export NODE_PATH="${NODE_PATH:-$HOME/yadash-pw/node_modules}"
node tests/e2e/overlay-taps.js
node tests/e2e/overlay-families.js
```

Each script runs iPhone WebKit touch and desktop Chromium mouse checks. The family fixture also checks the chat assistant in iPhone landscape. Record a pass for both scripts across their browser profiles before release. These fixtures exercise YADASH cards and pop-ups, including the user-defined nested and conditional cases, without starting Home Assistant. For an affected external card with its own overlay, test that card separately. Keep the physical iPhone smoke below.

Run `node tests/e2e/player-hint.js` for changes to media player help or pop-up positioning. For changes to Home custom pop-ups, run `HA_URL=http://localhost:<worker-port> node tests/e2e/custom-popups.js` on a disposable worker. Record the Chromium and iPhone WebKit results for each affected check.

## Shared demo

Only the master session installs on the shared demo at port 8124. Agree on the target commit, test groups and test window with the master. Run one test or restore operation at a time. Use explicit `--only` groups and keep full runs, wizard writes such as `default-panel` and reset scripts on separate workers.

Before any shared install or write test, save the current YADASH options and keep a recoverable copy of the demo's `config/.storage` outside its snapshot and config folders. If a check can touch other HA or MA data, use a worker or ask the master to back up the affected data with the services stopped. The seed snapshot used by `reset.sh` can replace current settings, including links added after seeding.

Before a settings write, save the options and revision from `yadash/edit/options/get`. In `finally`, restore the original values only if the intervening writes were part of the test. Send the revision from the last confirmed test write as `base_revision`. For a test that writes on one connection, also send the original revision as `since_revision` on that connection.

On a revision conflict, stop. Keep the saved snapshot and ask the master to compare it with the current settings and revert only the test changes. A full backup restore requires the master to account for edits made since the backup. Read back the restored settings and affected links, and confirm the dashboard loads before closing the round.

## What `beta-flows` covers

The test is `tests/e2e/tests/14_beta_flows.js`. It runs on a desktop size and on a phone size.

1. Room tiles: the tiles show with a name, and a tap on Living Room opens its pop-up with no error card.
2. Light sliders: the Office pop-up uses `yadash-light-slider`, with no Bubble Card and no "Configuration error". The light group pop-up `#office-lights` lists its lights.
3. Domain tabs: the `d-<domain>` views come after Home, and the Lights tab shows cards with no error card.
4. Car tile: one car tile on Home opens `#ev-cars`. The switcher has one button per car, and a tap on the second car shows that car.
5. Energy: the energy tile shows price bars. The `#power` pop-up draws its graphs with `yadash-graph-card`, and no ApexCharts card is used.
6. Chips: the Location chip is gone, and no chip sticks out of the screen.
7. Glass theme: the view has the glass background. On a desktop, the sidebar is see-through.
8. Media card: each card on screen has its art area and its play button. The test only looks. It never presses play, volume or the dial.
9. Edit mode: the test moves a tile and presses Done. Edit mode must end with no error card and all room tiles back. The test then puts the old configuration back.
10. Desktop card sweep: check edit outlines and remove buttons for cards on Home and in a room pop-up. Check the YAML editor for a missing custom element and rendering when a custom element registers late.

`edit-mode` covers move, resize and Cancel. Verify persisted changes after reload and regeneration using the steps below.

## Install and upgrade the candidate zip

Use disposable HA setups. The seeded demo and [release demo](demo/README.md#release-demo) load a checkout or tag. Test the actual `yadash.zip` separately. Use the [release procedure](../../CONTRIBUTING.md#releases) to build the candidate archive.

1. **Clean install.** Unpack it so `custom_components/yadash/manifest.json` is directly inside the integration folder, restart HA and add YADASH. Check the version, dashboard load and startup logs. For stable releases, try both Quick setup and the wizard from clean state. Check that the dashboard is created and becomes default only if requested. Open a room and check a bundled card renders with no extra install.
2. **Community cards.** On clean setup, check that **Install custom cards** offers Bubble Card when missing. On a test HA with the Marketplace available, install the supported version, reload and verify that Bubble cards render. If setup or card installation changed, also verify the failure message and manual install link. Confirm an existing Bubble Card install is preserved. Use [Requirements](../../docs/REFERENCE.md#requirements) for the supported version.
3. **Upgrade.** Start from the last published version users in the target channel will upgrade from. Save a layout with rooms, hidden items, a custom card and a custom pop-up. Back it up, replace the integration files with the candidate zip and restart. Check the version, startup logs, any relevant Repairs notice, the dashboard URL and default choice, and that saved settings, card resources and pop-up links survive. For a stable release with a beta migration, also check upgrade from the latest beta when it stores different data.
4. **Compatibility.** Record the HA version used. When the release changes HA internals, frontend compatibility or the minimum version, repeat the affected install or upgrade and dashboard smoke on the oldest supported HA and the current target version. Check a setup without floors when discovery or layout generation changes. See the [HA update checklist](../../docs/HA-UPDATE-CHECKLIST.md) for HA prerelease checks and [README](../../README.md#before-you-start) for the minimum versions for YADASH and Marketplace.

## Browser and edit smoke

Use desktop Chromium, desktop Safari and Safari on a physical iPhone for the release smoke. Record browser and iOS versions. Playwright WebKit can give earlier feedback on a compatible group. The Chromium phone viewport and Playwright WebKit runs leave the physical iPhone gate open.

1. Open Home and a room. Check layout, sliders, chips and the edit bar. For visual changes, compare desktop and phone with the approved mockup when there is one. Check full and half-width cards. On iPhone, use touch to check scroll, swipe, long press and edit drag where they apply. For carousel changes, swipe once while the shared selection updates and confirm one transition with no bounce or blank frame.
2. Open a built-in pop-up and a user-added nested pop-up using the [custom pop-up setup](../../docs/REFERENCE.md#add-a-custom-pop-up). Save the nested definition from YADASH edit mode with a unique hash. Check that the definition takes no space in the parent and is still editable there. Open it by its button and by hash. Also check a nested pop-up inside a conditional stack with the condition both on and off. For a pop-up linked from Home, verify the definition is in **Settings → Custom pop-ups** and does not appear as a tile in Home edit mode. Close using X, Back, Esc where available and outside tap as configured. In a stack of open pop-ups, verify only the top closes and the tap never triggers the parent or the dashboard underneath. Repeat after reload and regeneration.
3. Sign in as a linked owner and as a non-owner using **Belongs to** on the parent or card. Check the owner gets the intended launcher and content, and the non-owner gets neither, including by direct hash. Repeat as administrator to confirm edit access. This gate checks visibility in the dashboard.
4. On both Home and a room pop-up, add or edit a custom card, check its editor and outline, then drag or resize it and select **Done**. Reload and verify the actual order, size and settings. Trigger `yadash.regenerate` on the test HA and verify again, including the nested pop-up and its launcher. Make a second change and cancel it. Verify the last saved layout after reload.

## Manual smoke on real HA and devices

Keep the automated suite on demo workers. With the owner's approval, check the candidate on the real HA dashboard or a representative real-device setup. At minimum confirm Home and an affected room load, a pop-up opens and closes, and the log has no new YADASH errors. For device changes, try the actual affected action on a safe test target and confirm feedback and recovery. Examples include an Apple TV remote after a profile switch, MA search and playback on a test speaker, or a live camera on iPhone. Use the simulator results alongside this check. If access or permission is pending, record the affected gate as open.

## Wait before you decide

The edit layer and the pop-ups draw a short time after they open. If a check looks only once, it can report a late part as missing. This rule applies to the e2e tests and to checks by hand.

1. If a check is about to decide that something is missing or wrong, look again for up to 0.5 seconds first. In a test, use `L.waitFor(p, fn)`: it runs `fn` in the page until it returns a truthy value or 0.5 seconds pass.
2. A part that shows after more than 0.5 seconds is a bug. Report it as "slow", with the time. A part that does not show in 5 seconds is "missing". In a test, `L.soon(t, p, fn, msg)` records this check.
3. After you enter edit mode, wait until the edit outlines show before you tap or check. In a test, use `L.editReady(p, t)`. It also checks that the outlines show within 0.5 seconds.
4. `L.popupOpen(p)` looks for up to 0.5 seconds.

## Do not

1. Do not press play, change the volume or use the dial in the demo. The demo is linked to real speakers.
2. Do not run the tests against the real Home Assistant.
