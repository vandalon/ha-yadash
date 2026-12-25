#!/usr/bin/env bash
# run-e2e.sh [--only a,b] [--vp phone|desktop]   starts HA if needed; full suite requires a separate worker
set -euo pipefail
if [[ ! ${YADASH_INSTANCE:-} =~ ^[1-9][0-9]*$ || ${YADASH_RELEASE:-0} == 1 || ${YADASH_ONLINE:-0} == 1 ]]; then
  selected=0
  for arg in "$@"; do
    [[ $arg == --only ]] && selected=1
  done
  if [[ $selected == 0 ]]; then
    echo "Use --only name[,name] on a shared demo, or YADASH_INSTANCE=N on a separate worker." >&2
    exit 2
  fi
fi
source "$(dirname "$0")/env.sh"
"$SRC_DIR/up.sh" >/dev/null
exec node "$SRC_DIR/../run.js" "$@"
