# Checklist before every beta

Run these steps on the Mac with the demo. The demo is the Home Assistant container `yadash-demo` at http://localhost:8124.

## Automatic tests

1. Install the checkout in the demo:

   ```bash
   tests/e2e/demo/update.sh /Users/vandalon/ha-yadash
   ```

2. Run the whole browser suite:

   ```bash
   tests/e2e/demo/run-e2e.sh
   ```

3. If you only want the beta flows, run this test:

   ```bash
   tests/e2e/demo/run-e2e.sh --only beta-flows
   ```

4. Read the last line. If it shows "NEW failures" above 0, do not release the beta. Each `FAIL` line names the flow that broke. The screenshots are in the results folder that the last line names.

The suite needs Playwright in `~/yadash-pw/node_modules`. `run-e2e.sh` sets `NODE_PATH` for it.

Other sessions share the demo. If one of them runs `update.sh` during your run, Home Assistant restarts and you can get false failures, for example "Custom element doesn't exist". In that case, run the suite again.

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

`03_editmode.js` covers move, resize and Cancel in edit mode.

## Look by hand

The tests cannot judge these points. Look at them on a phone size and on a desktop size.

1. Light sliders: the off look, the button shade, and that a tap on a group icon opens the member lights.
2. Media card: the idle drawing sits next to the name, and the volume buttons or volume chip show.
3. Glass theme: the colors and the blur look right, and the phone sidebar did not change.
4. Edit mode: the bar hides while you drag and comes back, and a drop does not flicker.

## Wait before you decide

The edit layer and the pop-ups draw a short time after they open. If a check looks only once, it can report a late part as missing. This rule applies to the e2e tests and to checks by hand.

1. If a check is about to decide that something is missing or wrong, look again for up to 0.5 seconds first. In a test, use `L.waitFor(p, fn)`: it runs `fn` in the page until it returns a truthy value or 0.5 seconds pass.
2. A part that shows after more than 0.5 seconds is a bug. Report it as "slow", with the time. A part that does not show in 5 seconds is "missing". In a test, `L.soon(t, p, fn, msg)` records this check.
3. After you enter edit mode, wait until the edit outlines show before you tap or check. In a test, use `L.editReady(p, t)`. It also checks that the outlines show within 0.5 seconds.
4. `L.popupOpen(p)` looks for up to 0.5 seconds.

## Do not

1. Do not press play, change the volume or use the dial in the demo. The demo is linked to real speakers.
2. Do not run the tests against the real Home Assistant.
