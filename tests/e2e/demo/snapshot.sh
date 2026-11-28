#!/usr/bin/env bash
# snapshot.sh  save the seeded state of /config (without custom_components, logs) and ma-data to snapshot/
set -euo pipefail; source "$(dirname "$0")/env.sh"
docker stop $NAME >/dev/null; [ "$NO_MA" = 1 ] || docker stop $MA_NAME >/dev/null 2>&1 || true; mkdir -p "$DEMO_DIR/snapshot"
cfg_sh 'cd /config && tar -cf /demo/snapshot/state.tar --exclude=./custom_components --exclude=./themes --exclude="./home-assistant.log*" --exclude=./www --exclude=./tts .'
[ "$NO_MA" != 1 ] && [ -d "$DEMO_DIR/ma-data" ] && cfg_sh 'cd /demo/ma-data && tar -cf /demo/snapshot/ma.tar --exclude=./logs --exclude="*.log" .' || true
start_ma; start_ha; wait_ready; echo "snapshot saved"
