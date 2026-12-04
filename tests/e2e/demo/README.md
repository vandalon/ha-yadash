# YADASH demo

The demo is a Home Assistant container at http://localhost:8124 (user `demo`). `up.sh` builds or starts it. `update.sh` installs YADASH from a branch or a checkout. `reset.sh` returns it to the clean test state.

## Extra situations

The demo-only integration `yadash_demo_extras` (in `template/custom_components`) adds situations that the core demo does not have:

- Two cars, `Car 1` and `Car 2`. Car 2 has a climate entity, `Car 2 Climatisation`. On Home, you see one car tile, and its pop-up has a car switcher.
- An air conditioner with a long name, `Airco Slaapkamer Achterkant`, next to the other climate tiles on Home.
- `Airco Zolder`, which is unavailable while `input_boolean.demo_airco_zolder_online` is off.
- Rooms with Dutch names and no area icon: Tuin, Hal, Hobbykamer, Kinderkamer, Speelkamer, Slaapkamer Achter, Zolder and Kelder. Each room has one light.
- Energy data in the Energy dashboard settings: grid power, grid import and export totals, solar power and energy, and an hourly energy price. The integration also adds a fridge plug, a dishwasher plug and a TV plug, each with a power sensor. Living Room, Bedroom, Kelder, Hobbykamer and Garage each get a temperature and a humidity sensor with a daily curve.

`up.sh` adds the extras to the main demo after it saves the test snapshot. The e2e tests and `reset.sh` use the state without the extras. `update.sh` keeps them.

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
