#!/usr/bin/env bash
# run-e2e.sh [--only a,b] [--vp phone|desktop]   starts HA if needed, runs the suite against http://localhost:8124
set -euo pipefail; source "$(dirname "$0")/env.sh"
"$SRC_DIR/up.sh" >/dev/null
exec node "$SRC_DIR/../run.js" "$@"
