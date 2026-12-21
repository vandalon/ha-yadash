#!/usr/bin/env bash
# run-parallel.sh [--workers N] [--phase C,D] [--minutes M] [--only names]   the extended phases C and D on N extra demo HAs at once (no Music Assistant).
# Worker k = instance k (container yadash-demo-k, port 8124+k, folder $YADASH_DEMO_HOME/inst-k); each takes every N-th permutation / scenario. One merged report.
set -uo pipefail; source "$(dirname "$0")/env.sh"
N=3; PH=C,D; MIN=60; ONLY=""
while [ $# -gt 0 ]; do case "$1" in --workers) N=$2; shift 2;; --phase) PH=$2; shift 2;; --minutes) MIN=$2; shift 2;; --only) ONLY=$2; shift 2;; *) shift;; esac; done
[[ "$N" =~ ^[1-9][0-9]*$ ]] || { echo "--workers requires a positive integer" >&2; exit 1; }
STAMP=$(date +%Y-%m-%dT%H-%M); ROOT="$YADASH_BASE/results/par-$STAMP"; mkdir -p "$ROOT"; PIDS=()
for k in $(seq 1 "$N"); do
  ( export YADASH_INSTANCE=$k YADASH_SHARD=$((k - 1))/$N EXT_DIR="$ROOT/w$k"
    "$SRC_DIR/up.sh" >/dev/null && "$SRC_DIR/update.sh" "${YADASH_REF:-origin/main}" >/dev/null || exit 1
    "$SRC_DIR/run-extended.sh" --phase "$PH" --minutes "$MIN" ${ONLY:+--only "$ONLY"} ) > "$ROOT/w$k.log" 2>&1 &
  PIDS+=($!)
done
failed=0
for p in "${PIDS[@]}"; do wait "$p" || failed=1; done
node "$SRC_DIR/../extended/merge.js" "$ROOT" "$ROOT"/w* || failed=1
exit "$failed"
