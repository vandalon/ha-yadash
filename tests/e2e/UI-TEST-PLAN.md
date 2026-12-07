# Plan for a full UI test of YADASH

Written: 2026-12-05. The first round ran on the same day.

The tools of the first round are in `tests/e2e/extended/`:

- `uisweep.js`: the look-only sweep of part A, for one size, one theme and normal or edit mode.
- `uiedit.js`: the edit mode test of part B. It saves one time and then puts the old options back.
- `uiwizard.js`: the walk through the set-up wizard or the Configure dialogs of part C. Use it only on a worker copy.
- `uisheets.js`: contact sheets from a folder of screenshots.

Warning: do not run `run-e2e.sh` on the main demo with no `--only`. The test `11_default_panel.js` runs `reset.sh`, and the reset deletes all demo settings made after the snapshot.

The goal is to find UI bugs before the next releases. The test looks at every screen, at three sizes, in the dark and the light theme.

## 1. Rules for every part

1. Use only the demo at http://localhost:8124 or a worker copy of it. Never use the real Home Assistant.
2. Do not press play, change the volume or use the dial on the main demo. The demo is linked to real speakers.
3. Do not save a setting on the main demo. Tests that save run on a worker copy (see part 6).
4. Do not run `update.sh`. The master session installs code.
5. A test session only reports bugs. It does not repair them.

## 2. Screens and states to test

The lists below come from the demo as it is on 2026-12-05. The demo has 13 views and 49 pop-ups.

### 2.1 Views

1. Home (`home`): chips, alert line, energy tile, climate tiles, car tile, media carousel, room groups, room tiles, cameras, cards that the user added.
2. The 12 domain tabs: Climate, Lights, Switches, Cameras, Sensors, Binary sensors, Locks, Media, Covers, Fans, Vacuums and Toggles.
3. The top bar: shown, hidden, and the pull-down on a phone.
4. The sidebar: closed and open on a phone, see-through on a desktop.
5. The first load: the warm-up screen and the placeholder before the cards show.

### 2.2 Pop-ups

| Kind | Pop-ups in the demo | Count |
| --- | --- | --- |
| Room | `#room-*`, with English and Dutch names | 16 |
| In a room | `#office-lights`, `#office-color`, the two air conditioner pop-ups | 4 |
| Player | `#player-*` | 6 |
| Player remote | `#player-*-remote` | 6 |
| TV and Apple TV remote | `#remote-atv`, `#remote-tv`, `#remote-player-bedroom-tv`, each also as `-home` | 6 |
| Energy | `#power` | 1 |
| Alerts | `#alerts` | 1 |
| Cars | `#ev-cars`, with the car switcher | 1 |
| Climate | `#heatpump`, `#ecobee`, `#hvac` | 3 |
| Other | `#locks`, `#alarm`, `#people`, `#person-demo`, `#weather`, `#assistant` | 6 |

For each pop-up, test these states:

1. Open from its tile or chip, and open from its link (the hash in the address).
2. Close with the X, with Back, with Esc, and with a tap outside.
3. Content shorter than the screen, and content longer than the screen (scroll to the end).
4. A pop-up that opens from another pop-up, for example a room and then a player.

### 2.3 Overlays

1. Alerts: the alert line on Home, the list, and the Ignore button with its "Click again" state.
2. Energy: the price bars, the power flow card and the graphs.
3. Remotes: the touchpad, the buttons, and the swipe between remotes.
4. Media volume: the volume chip and the volume buttons. Use the fake speakers `Test speaker` and `Test speaker 2`. Look only at the real speakers.
5. Dial: the two-finger dial on the Office pop-up, with `Test speaker`. Look only at the real speakers.
6. Player menus: source, group and favorites.
7. Long press on a room tile.

### 2.4 Edit mode

The edit bar has the buttons Help, Add card, Groups, Settings and Done.

1. Enter with the gear. The gear and the bar must stay in view on every view and in every pop-up.
2. Select a card: the frame, the handles and the small menu.
3. Move: drag in one group, drag to another group, drag in a pop-up, and scroll while you drag.
4. Resize: wider, narrower, and the limits.
5. Remove and hide. Then show again from the Hidden items list.
6. Groups: the group frames, Add section, Room groups, rename, an empty group, and collapse open and closed.
7. Add card: the picker has a search field and more than 100 card buttons. Test the search, the scroll, an unknown card type, and the cancel.
8. The card dialogs: Tile card, conditional cards and stacks.
9. Help.
10. Done with no change, Done with changes ("Done (n)", then "Saved, updating…"), and "Cancel editing?".
11. Edit mode in a room pop-up, in a player pop-up and in a remote pop-up.

### 2.5 Settings

The Settings dialog has these parts: General, Style, Dashboard behaviour, Domain tabs, Main screen sections, Room groups and rooms, and Hidden items.

1. Each part: open, scroll to the end, and close with Cancel.
2. The 14 dialogs behind the "settings" buttons: Voice assistant, Announce field, People, Locks, Alarm, Weather, Electric cars, Energy, Alerts, Climate, Cameras, Robot vacuum, Outside, and Doors and windows tile.
3. The room settings and the tile settings in a room pop-up.
4. "Settings of this appliance", "Every player the dashboard knows", "Show again" and "Reset everything". For "Reset everything", look at the dialog and cancel.
5. The pickers with "Nothing found" (the empty state of a picker).

### 2.6 Wizard

The wizard is the set-up flow in Home Assistant under Settings, Devices and services.

1. The first set-up: the start step, the quick path with its cards step, and the wizard path with the steps basics, media, weather, summary and finish.
2. The steps for community cards, the cards choice, behaviour and the default dashboard.
3. The Configure flow of an installed YADASH.

The wizard changes settings. Test it only on a worker copy.

### 2.7 Demo situations to use

1. Long names: `Airco Slaapkamer Achterkant`, and the "long-names" scenario.
2. An unavailable device: `Airco Zolder`.
3. Rooms with no icon and one light: the eight Dutch rooms.
4. Two cars, and one car.
5. Energy with a price, and energy without a price.
6. Empty states: no media players, no areas, one floor, "everything off", no alerts.
7. Other languages: Dutch and German. The words are longer.

## 3. Sizes and input

| Name | Size | Input | Note |
| --- | --- | --- | --- |
| Phone | 375 x 812 | touch | The suite of today uses 390 x 844. |
| Tablet | 768 x 1024 | touch | No test uses a tablet size today. |
| Desktop | 1280 x 900 | mouse and trackpad | The suite of today uses this size. |

Each size runs in the dark theme and in the light theme. The theme is a setting of the browser profile, so a test can change it without a change to the demo.

## 4. Bug classes

Each screen in part 2 gets each test in this table, at each size.

| Class | What to look for | How |
| --- | --- | --- |
| Layout and overflow | A sideways scroll bar, an element outside the screen, a pop-up larger than the screen | Automatic |
| Spacing | Uneven gaps between tiles, groups and headings | Automatic for equal gaps in one row, human for the look |
| Clipped or overlapping | The edit gear, the edit bar or a close button under or over another control. Text that its box cuts off | Automatic |
| Scroll behind pop-ups | At the end of a pop-up or a dialog, a scroll moves the page | Automatic on a desktop (wheel) and on a phone (touch events). A human on a real iPhone |
| Focus and keyboard | Tab stays in the open dialog, Esc closes it, focus returns, each control shows a focus ring | Automatic |
| Animations and drag feedback | The bar hides during a drag and comes back. A drop does not flicker. The frame follows the finger | Automatic for the rules, video for the look |
| Late-loading cards | Cards that jump after the first paint, a card that stays empty, a placeholder that stays | Automatic: compare the layout after 1 second and after 6 seconds |
| Dark and light theme | Text with low contrast, a white box in the dark theme, an invisible icon | Automatic for contrast, human for the look |
| Long names | Names that push a button out of its tile or that break a row | Automatic |
| Empty states | An empty group heading, an empty pop-up, a raw value such as `undefined` | Automatic |
| Console errors | Errors, warnings and failed requests for each screen | Automatic |
| Pop-up and main screen parity | The same card looks different on Home and in a room pop-up: size, font, padding, corners | Automatic list, the owner decides which differences are bugs |
| Tap targets | Controls smaller than 44 px on a phone | Automatic |

## 5. Tools that exist

### 5.1 What they cover

| Tool | What it covers today |
| --- | --- |
| `CHECKLIST.md` | The steps before a beta, and four points to look at by hand |
| `run-e2e.sh` | 15 test files on phone (390 x 844) and desktop (1280 x 900) |
| `01_dashboard`, `02_popups` | A clean load, and each room pop-up opens and closes with Back |
| `03_editmode`, `14_beta_flows` | Move, resize, Cancel and Done, and the nine beta flows |
| `04_settings_dialogs`, `09_settings_gears` | Settings opens from the main screen and from each pop-up, with no error text |
| `09_remote_gear` | The gear steps aside while a remote is on screen |
| `12_two_finger`, `13_autohide_touch` | Real touch events on a phone: the dial, and no page scroll behind a pop-up during a swipe |
| `05_options_flow`, `11_default_panel` | The Configure flow saves, and the default dashboard rule |
| `run-extended.sh` phase A (`crawl.js`) | Each view and pop-up in normal and edit mode: console errors, error cards, banned words, small tap targets, clipped text, elements outside the screen. It opens Add card, Groups and Settings and closes them with Esc |
| `run-extended.sh` phase B (`monkey.js`) | Random edit actions with a seed, and rules that must hold |
| `run-parallel.sh` phases C and D | One option changed at a time, and scenarios such as long names, no players and other languages, on worker copies |
| `findings.js` | One ranked report, with known findings apart from new ones |
| `demo_extras.py`, `release.sh` | The extra demo situations, and a second demo with a release tag |

### 5.2 What is missing

1. No tablet size, and no 375 phone size.
2. No light theme run.
3. No overlap test. Only `09_remote_gear` tests the gear, and only against remotes.
4. The crawl skips camera pop-ups, and camera card size is a recent bug area.
5. All layout findings of the crawl are "low", and the list stops at 12 for each screen.
6. No test for a sideways scroll bar on the page.
7. Scroll behind pop-ups has a test only for touch on a phone. Wheel and trackpad have no test.
8. Focus and keyboard: only Esc on three dialogs.
9. No test for cards that jump after the load.
10. No test for drag feedback, and no video.
11. No comparison of the same card on Home and in a pop-up.
12. Long names, empty states and languages get only a smoke test, with no layout scan at each size.
13. The wizard has no browser test. The tests use the REST API.
14. The 14 settings dialogs and the Add card picker get only an open and a close.
15. Worker copies have no extras: no two cars, no long air conditioner name, no Dutch rooms, no energy data.
16. Real Safari on an iPhone or an iPad has no test. Playwright touch is not the same as a finger.

## 6. How to run it

### 6.1 Part A: automatic sweep, look only

This part is one new script, for example `tests/e2e/extended/uisweep.js`. It reuses `lib.js`, `scan.js` and `findings.js`, and it adds new files only.

1. It opens each view and each pop-up at 3 sizes and 2 themes. It opens edit mode, the three bar dialogs, each Settings part and the 14 settings dialogs at 3 sizes in one theme.
2. For each screen it saves a screenshot and the console errors, and it runs the old scanners and the new ones.
3. It adds new scanners for overlap, scroll, focus, load and look:
   - Overlap of the gear, the bar and the close buttons with other controls.
   - Sideways page scroll, and page scroll behind a pop-up.
   - Focus that leaves an open dialog.
   - Layout jump after the load.
   - Contrast, and the parity list.
4. It never saves. It leaves edit mode with a page reload.
5. It blocks every service call in the browser (Playwright `routeWebSocket`, version 1.65 has it). Then no tap reaches a device or a speaker.
6. It writes contact sheets: one image with 12 small screenshots. A person or a model sees many screens fast.

The sweep makes about 630 screenshots: 62 screens x 3 sizes x 2 themes, plus about 260 for edit mode and dialogs.

Because the sweep changes nothing, it can run on the main demo next to other sessions. If the master installs code during the run, Home Assistant restarts. The script must see the restart and do that screen again.

### 6.2 Part B: edit mode with changes

This part needs a worker copy, because it saves.

1. Add, move, resize, remove, hide, group, collapse, Save and Done, at 3 sizes, with a mouse and with touch events.
2. Rules after each action: the same number of cards, no overlap, the bar is back, no error card, and the gear is in view.
3. Playwright records a video of each drag. A human looks at the videos for flicker and for the frame.
4. The old monkey (phase B) runs with the new scanners after each step.

### 6.3 Part C: wizard, settings and scenarios

This part also needs worker copies.

1. Walk each wizard step at 3 sizes: screenshot and layout scan.
2. Change each setting in the 14 dialogs once, save, and scan Home and one pop-up.
3. Run the scenarios of phase D and the languages with the new scanners at 3 sizes.
4. Add the extras to one worker copy with `demo_extras.py`, for the cars, the long name and the Dutch rooms.

### 6.4 Part D: a human with real devices

A script cannot judge these points. The list is short on purpose: three blocks of about 15 minutes.

1. Block 1, iPhone, normal use. Scroll at the end of a pop-up, and pull the top bar down. Look at the blur, the colors, small tap targets, and the keyboard over a dialog.
2. Block 2, iPhone or iPad, edit mode. Drag a card, drop it, and resize it. Look at the bar during the drag, and at the Add card picker with the keyboard open.
3. Block 3, desktop. Scroll in pop-ups with the trackpad, and swipe on a remote with two fingers. Use Settings with the keyboard only, and look at the sidebar.

### 6.5 What a machine can do and what a human must do

1. A machine: screenshots, console errors, overlap, overflow, scroll lock, focus, layout jump, contrast, tap size, raw values, and the parity list.
2. A human: whether spacing and colors look right, whether an animation feels smooth, whether a parity difference is a bug, and real Safari.

### 6.6 Cost

These numbers are rough guesses.

| Part | Work | Time | Tokens |
| --- | --- | --- | --- |
| A, build the script | 1 session, Sonnet fits | 2 to 3 hours | 200k to 300k |
| A, one run | no model | 20 minutes with 3 browsers | near 0 |
| A, read the results | findings and contact sheets | 30 minutes | 100k to 200k |
| B | 1 session | 2 to 3 hours | 200k to 300k |
| C | 1 session, 3 worker copies | 2 hours, of which 1 hour is the run | 150k to 250k |
| D | the owner | 3 x 15 minutes | 0 |

The total is about 0.7 to 1 million tokens and one day. If a model reads all 630 screenshots one by one, add about 1 million tokens. Contact sheets and flagged screens avoid this.

After the first round, a run of part A costs 20 minutes and almost no tokens. It can then run before each release.

### 6.7 How to split the work between sessions

1. Session 1 does part A. It reads the main demo and saves nothing. It adds new files only.
2. Session 2 does part B on worker copy 1 (`yadash-demo-1`, port 8125).
3. Session 3 does part C on worker copies 2 and 3 (ports 8126 and 8127).
4. The master session installs the working tree on the worker copies before sessions 2 and 3 start. It reads all reports and makes one bug list.

Rules against two sessions that change one demo:

1. One demo copy has one writer. Sessions 2 and 3 never write to port 8124.
2. Before a session writes to a copy, it makes a lock file in the shared notes folder: `demo-lock-<port>.txt`, with its name and the time. At the end of its work, it removes the file.
3. The master tells the sessions before an install. Session 1 then does the open screen again.
4. Sessions 2 and 3 put the old options back at the end (`yadash/edit/restore`), as the old tests do.
5. Session 1 builds its scanners first. Sessions 2 and 3 start after that, because they reuse the scanners.

## 7. How to report bugs

1. One file for all bugs: `ui-bugs.md` in the shared notes folder. Screenshots go in `ui-shots/` next to it.
2. One line for each bug, sorted by severity:

   ```
   S2 | Home, phone, dark | The edit gear is under the camera card | ui-shots/home-phone-dark-edit.png
   ```

3. The line has four fields: severity, where (screen, size, theme), what is wrong in one short sentence, and the screenshot path.
4. One line for one cause. If a bug shows at more sizes, name the sizes in the "where" field.
5. Severity:
   - S1: the user cannot do a task. Examples: a control that you cannot tap, an error card, lost changes.
   - S2: a clear fault that most users see. Examples: overlap, clipped text, page scroll behind a pop-up.
   - S3: a small fault in the look. Examples: uneven spacing, a jump of a few pixels.
   - S4: a doubt or an idea. The owner decides.
6. Parity differences and look questions go in a separate list at the end, as questions for the owner.
7. A bug that is already known goes in `known-issues.txt` of the extended suite, so the next run does not report it as new.

## 8. Order

1. Part A first. It is cheap, it is safe, and it finds the most.
2. Read the results and repair the S1 and S2 bugs.
3. Parts B and C at the same time.
4. Part D last, on the build that goes to release.

## 9. Choices for the owner

1. Scope of the first round:
   1. Part A only, then decide (the default of this plan).
   2. All parts at once.
2. Tablet:
   1. Upright only, 768 x 1024 (the default).
   2. Upright and on its side, 1024 x 768. This adds about 30 percent to each run.
3. Edit mode tests that save:
   1. On a worker copy (the default). The main demo stays untouched.
   2. On the main demo, with the old options put back, as the tests of today do.
4. Who looks at the screenshots:
   1. A model reads the findings and the contact sheets (the default).
   2. The owner looks at the contact sheets.
   3. A model reads every screenshot. This adds about 1 million tokens.
5. Volume and dial overlays: no choice needed. The tests use the fake speakers of the demo extras.
6. Part D with real devices:
   1. The owner does the three blocks of 15 minutes.
   2. No real device test in this round.
7. Light theme:
   1. Every normal screen in both themes, edit mode in the dark theme only (the default).
   2. Everything in both themes. This adds about 40 percent to each run.
   3. Dark theme only.
