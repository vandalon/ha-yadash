# YADASH demo

The demo is a Home Assistant container at http://localhost:8124 (user `demo`). `up.sh` builds or starts it. `update.sh` installs YADASH from a branch or a checkout. `reset.sh` returns it to the clean test state.

For release checks on a fresh worker, set `YADASH_INSTANCE` to an unused worker number and `YADASH_BETA_FIXTURES=1` before the first `up.sh`. This adds the Office light group, domain tabs, a main music player, cars and energy prices. Keep both variables set for the browser checks. Follow the [release checklist](../CHECKLIST.md#shared-demo) for shared demo backup and restore.

The demo loads the Apple TV and LG webOS touchpads with simulated sources. It does not pair with a TV. A reading lamp gives Slaapkamer Achter a room pop-up. Beta checks fail if either remote lacks a source tile or the room pop-up is missing. Use a fresh worker for older demos because `update.sh` preserves their configuration and demo devices.

## Release demo

The release demo is a second Home Assistant container, `yadash-demo-release`, at http://localhost:8140 (user `demo`, password `demo-demo-1234`). It runs a YADASH release tag, and the main demo runs the working tree. Use it to see a bug that users see on the release. Its configuration is in `~/yadash-demo/release/config`. It uses port 8140 because the parallel test workers use 8125 and up.

The main demo has three test users who are not administrators, for the "Belongs to" setting: `eliot` and `maria` (each with a person) and `kiosk` (no person). Their password is `user-demo-1234`.

To make a new copy of the main demo and install a tag, run this from this folder:

```bash
./release.sh --copy v0.3.18
```

The copy has the same rooms, TVs, players, sensors and demo user as the main demo. The main demo keeps running and does not change.

To install another tag on the release demo, run this from this folder:

```bash
./release.sh v0.3.19
```

If you give no tag, `release.sh` installs the newest `v*` tag. The script unpacks the tag with `git archive` into a temporary folder, installs it, restarts the container and regenerates the dashboard.

If you set `YADASH_RELEASE=1`, the other scripts also work on the release demo. For example, `YADASH_RELEASE=1 ./down.sh` stops it.

Warning: the release demo also connects to the real TVs and speakers. Do not press play, change the volume or use the dial.

## Extra situations

The demo-only integration `yadash_demo_extras` (in `template/custom_components`) adds situations that the core demo does not have:

- Two cars, `Car 1` and `Car 2`. Car 2 has a climate entity, `Car 2 Climatisation`. On Home, you see one car tile, and its pop-up has a car switcher.
- An air conditioner with a long name, `Airco Slaapkamer Achterkant`, next to the other climate tiles on Home.
- `Airco Zolder`, which is unavailable while `input_boolean.demo_airco_zolder_online` is off.
- Two fake speakers, `Test speaker` (Office) and `Test speaker 2` (Hobbykamer). They have no real device, so you can press play, change the volume and group them. Their pop-ups are `#player-office-test-speaker` and `#player-hobbykamer-test-speaker-2`.
- Rooms with Dutch names and no area icon: Tuin, Hal, Hobbykamer, Kinderkamer, Speelkamer, Slaapkamer Achter, Zolder and Kelder. Each room has one light.
- Energy data in the Energy dashboard settings: grid power, grid import and export totals, solar power and energy, and an hourly energy price. The integration also adds a fridge plug, a dishwasher plug and a TV plug, each with a power sensor. Living Room, Bedroom, Kelder, Hobbykamer and Garage each get a temperature and a humidity sensor with a daily curve.

- Doors and windows for the doors tile. Ground floor: Front door (Entrance), Back door (Kitchen), Sliding door (Living Room) and Kitchen window, which has a Tilt sensor. First floor: Bedroom window and Office window. Inside doors: Hal door and Bedroom door. A 3D printer (Hobbykamer) has a door and a camera image, so its door starts hidden. Each one follows `input_boolean.demo_open_<key>` (the tilt sensor `input_boolean.demo_tilt_kitchen_window`): turn it on to open it. At the start the back door, the kitchen window (tilted), the office window, the Hal door and the printer door are open. Two group helpers, `Outside` and `Critical`, hold the outside ones and the three doors. YADASH does not use them until you pick them in the doors tile settings.

`up.sh` adds the extras to the main demo and beta fixture workers before saving the seed snapshot. On those instances, `reset.sh` reapplies the extras after restoring an older snapshot that lacks them. `update.sh` keeps existing demo settings.

To add the extras again, for example after `reset.sh`, run this from this folder while the demo runs:

```bash
docker exec -i yadash-demo python3 - < scripts/demo_extras.py
```

## Energy data

The file `model.py` of the integration makes the numbers. House power is low at night, with peaks in the morning and in the evening. Solar power follows the season and a cloud factor for each day. The price is low at night and at midday, and high in the morning and in the evening. The price sensor has the attributes `prices_today` and `prices_tomorrow`.

The live sensors change every 30 seconds. Each start of Home Assistant also fills the past 7 days. The integration adds a state every 5 minutes where the history has none, and it writes the hourly and 5-minute statistics again. Because `model.py` uses no random numbers, the past is the same after each start.

## Energy without a price

To show the energy tile without a price sensor, remove the price from the Energy dashboard settings:

```bash
docker exec -i yadash-demo python3 - price off < scripts/demo_extras.py
```

To put the price back:

```bash
docker exec -i yadash-demo python3 - price on < scripts/demo_extras.py
```

The script changes only the grid source and then regenerates the YADASH dashboard.

## Not covered: rooms without floors

The demo uses floors, and the e2e tests need them. A demo without floors is not available. To test rooms without floors, use a separate Home Assistant without floors.
