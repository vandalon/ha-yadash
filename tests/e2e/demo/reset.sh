#!/usr/bin/env bash
# reset.sh  return to the clean seeded state (HA config + Music Assistant data); keeps the custom_components under test
set -euo pipefail; source "$(dirname "$0")/env.sh"
[ -f "$DEMO_DIR/snapshot/state.tar" ] || { echo "no snapshot: run up.sh first"; exit 1; }
docker stop $NAME >/dev/null 2>&1 || true; [ "$NO_MA" = 1 ] || docker stop $MA_NAME >/dev/null 2>&1 || true
# the shared folder can race with the just-stopped containers: empty it with retries, then unpack
cfg_sh 'cd /config; for i in 1 2 3 4 5; do find . -mindepth 1 -maxdepth 1 ! -name custom_components ! -name themes ! -name www -exec rm -rf {} + 2>/dev/null; [ -z "$(find . -mindepth 1 -maxdepth 1 ! -name custom_components ! -name themes ! -name www)" ] && break; sleep 2; done; [ -z "$(find . -mindepth 1 -maxdepth 1 ! -name custom_components ! -name themes ! -name www)" ] && tar -xf /demo/snapshot/state.tar'
if [ -f "$DEMO_DIR/snapshot/ma.tar" ]; then cfg_sh 'cd /demo/ma-data; for i in 1 2 3 4 5; do find . -mindepth 1 -maxdepth 1 -exec rm -rf {} + 2>/dev/null; [ -z "$(ls -A .)" ] && break; sleep 2; done; [ -z "$(ls -A .)" ] && tar -xf /demo/snapshot/ma.tar'; fi
start_ma; start_ha; wait_ready
if [ ! -f "$DEMO_DIR/snapshot/includes-demo-extras" ] &&
   { [ -z "${YADASH_INSTANCE:-}" ] || [ "${YADASH_BETA_FIXTURES:-0}" = 1 ]; }; then
  docker exec -i "$NAME" python3 - < "$SRC_DIR/scripts/demo_extras.py"
fi
echo "reset done"
