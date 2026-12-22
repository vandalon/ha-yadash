#!/usr/bin/env bash
# up.sh [--no-ma]  build (first time) or start the demo HA (+ Music Assistant); idempotent. Saves a clean snapshot after the first seed.
set -euo pipefail; for a in "$@"; do [ "$a" = --no-ma ] && export NO_MA=1; done; source "$(dirname "$0")/env.sh"
docker info >/dev/null 2>&1 || { echo "docker is not running"; exit 1; }
if [ -f "$DEMO_DIR/config/.storage/core.config_entries" ]; then "$SRC_DIR/cards.sh"; fi
if docker ps -q -f name=^$NAME$ | grep -q .; then start_ma; echo "already running"; wait_ready; exit 0; fi
if [ -f "$DEMO_DIR/config/.storage/core.config_entries" ]; then
  start_ma; start_ha; wait_ready; echo "started"; exit 0
fi
echo "building from scratch"
docker rm -f $NAME >/dev/null 2>&1 || true; [ "$NO_MA" = 1 ] || docker rm -f $MA_NAME >/dev/null 2>&1 || true
cp "$SRC_DIR"/template/*.yaml "$DEMO_DIR/config/" 2>/dev/null || { mkdir -p "$DEMO_DIR/config"; cp "$SRC_DIR"/template/*.yaml "$DEMO_DIR/config/"; }
if [ "${YADASH_BETA_FIXTURES:-0}" = 1 ]; then
  cat >> "$DEMO_DIR/config/configuration.yaml" <<'YAML'

light:
  - platform: group
    name: Office Group
    unique_id: demo_office_group
    entities: [light.office_rgbw_lights, light.ceiling_lights]
YAML
fi
mkdir -p "$DEMO_DIR/config/www"; cp -R "$SRC_DIR"/template/www/. "$DEMO_DIR/config/www/"
mkdir -p "$DEMO_DIR/config/custom_components"; cp -R "$SRC_DIR"/template/custom_components/. "$DEMO_DIR/config/custom_components/"   # demo-only integration (yadash_demo_extras)
# ApexCharts card (MIT, 1.6 MB: downloaded once, not kept in the repo); the dashboard uses it for the room graphs
APEX="$DEMO_DIR/config/www/community/apexcharts-card/apexcharts-card.js"
[ -f "$APEX" ] || { [ -f "$YADASH_BASE/config/www/community/apexcharts-card/apexcharts-card.js" ] && mkdir -p "$(dirname "$APEX")" && cp "$YADASH_BASE/config/www/community/apexcharts-card/apexcharts-card.js" "$APEX"; } || { mkdir -p "$(dirname "$APEX")"; curl -fsSL -o "$APEX" https://github.com/RomRider/apexcharts-card/releases/latest/download/apexcharts-card.js || { rm -f "$APEX"; echo "warning: could not download apexcharts-card"; }; }
NO_FETCH="${NO_FETCH:-0}" "$SRC_DIR/update.sh" "${YADASH_REF:-origin/main}"
run_ha; start_ma
for i in $(seq 1 90); do curl -sf -m3 -o /dev/null "http://localhost:$PORT/api/onboarding" && break; sleep 3; done
seed
docker restart $NAME >/dev/null; wait_ready ha-only; seed
ma_seed
docker restart $NAME >/dev/null; wait_ready
# The main demo and fresh beta workers need the cars, climates and energy prices.
if [ -z "${YADASH_INSTANCE:-}" ] || [ "${YADASH_BETA_FIXTURES:-0}" = 1 ]; then
  docker exec -i $NAME python3 - < "$SRC_DIR/scripts/demo_extras.py"
fi
"$SRC_DIR/snapshot.sh"
if [ -z "${YADASH_INSTANCE:-}" ] || [ "${YADASH_BETA_FIXTURES:-0}" = 1 ]; then
  touch "$DEMO_DIR/snapshot/includes-demo-extras"
fi
echo "ready: http://localhost:$PORT  (demo / demo-demo-1234)"
