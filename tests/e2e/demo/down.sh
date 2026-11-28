#!/usr/bin/env bash
# down.sh [--purge]  stop the containers; --purge also removes them and the seeded data (next up.sh rebuilds)
set -euo pipefail; source "$(dirname "$0")/env.sh"
docker stop $NAME >/dev/null 2>&1 || true; [ "$NO_MA" = 1 ] || docker stop $MA_NAME >/dev/null 2>&1 || true
if [ "${1:-}" = "--purge" ]; then docker rm -f $NAME >/dev/null 2>&1 || true; [ "$NO_MA" = 1 ] || docker rm -f $MA_NAME >/dev/null 2>&1 || true
  cfg_sh 'rm -rf /config/* /config/.[!.]* /demo/ma-data/* /demo/ma-data/.[!.]* 2>/dev/null; true'; rm -rf "$DEMO_DIR/snapshot"; [ -n "${YADASH_INSTANCE:-}" ] || docker network rm $NET >/dev/null 2>&1 || true; fi
echo stopped
