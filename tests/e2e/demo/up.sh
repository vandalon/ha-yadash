#!/usr/bin/env bash
# up.sh [--no-ma]  build (first time) or start the demo HA (+ Music Assistant); idempotent. Saves a clean snapshot after the first seed.
set -euo pipefail; for a in "$@"; do [ "$a" = --no-ma ] && export NO_MA=1; done; source "$(dirname "$0")/env.sh"
docker info >/dev/null 2>&1 || { echo "docker is not running"; exit 1; }
if docker ps -q -f name=^$NAME$ | grep -q .; then start_ma; echo "already running"; wait_ready; exit 0; fi
if [ -f "$DEMO_DIR/config/.storage/core.config_entries" ]; then
  start_ma; start_ha; wait_ready; echo "started"; exit 0
fi
echo "building from scratch"
docker rm -f $NAME >/dev/null 2>&1 || true; [ "$NO_MA" = 1 ] || docker rm -f $MA_NAME >/dev/null 2>&1 || true
cp "$SRC_DIR"/template/*.yaml "$DEMO_DIR/config/" 2>/dev/null || { mkdir -p "$DEMO_DIR/config"; cp "$SRC_DIR"/template/*.yaml "$DEMO_DIR/config/"; }
mkdir -p "$DEMO_DIR/config/www"; cp -R "$SRC_DIR"/template/www/. "$DEMO_DIR/config/www/"
mkdir -p "$DEMO_DIR/config/custom_components"; cp -R "$SRC_DIR"/template/custom_components/. "$DEMO_DIR/config/custom_components/"   # demo-only integration (yadash_demo_extras)
# ApexCharts card (MIT, 1.6 MB: downloaded once, not kept in the repo); the dashboard uses it for the room graphs
APEX="$DEMO_DIR/config/www/community/apexcharts-card/apexcharts-card.js"
[ -f "$APEX" ] || { [ -f "$YADASH_BASE/config/www/community/apexcharts-card/apexcharts-card.js" ] && mkdir -p "$(dirname "$APEX")" && cp "$YADASH_BASE/config/www/community/apexcharts-card/apexcharts-card.js" "$APEX"; } || { mkdir -p "$(dirname "$APEX")"; curl -fsSL -o "$APEX" https://github.com/RomRider/apexcharts-card/releases/latest/download/apexcharts-card.js || { rm -f "$APEX"; echo "warning: could not download apexcharts-card"; }; }
"$SRC_DIR/cards.sh"   # the other cards of the YADASH install list (Mushroom, Power Flow Card Plus, Hue icons ...)
NO_FETCH="${NO_FETCH:-0}" "$SRC_DIR/update.sh" "${YADASH_REF:-origin/main}"
run_ha; start_ma
for i in $(seq 1 90); do curl -sf -m3 -o /dev/null "http://localhost:$PORT/api/onboarding" && break; sleep 3; done
seed
docker restart $NAME >/dev/null; wait_ready; seed
ma_seed
docker restart $NAME >/dev/null; wait_ready
"$SRC_DIR/snapshot.sh"
# the main demo only, after the snapshot (the e2e tests and reset.sh keep the state without them): two cars, more climates, Dutch rooms, energy with a price (README.md)
[ -n "${YADASH_INSTANCE:-}" ] || { docker exec -i $NAME python3 - < "$SRC_DIR/scripts/demo_extras.py"; }
echo "ready: http://localhost:$PORT  (demo / demo-demo-1234)"
