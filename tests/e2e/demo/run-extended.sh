#!/usr/bin/env bash
# run-extended.sh [--phase A,B] [--seed N] [--steps N] [--minutes N] [--reset]   automatic bug hunt: crawl (A) + edit-mode monkey (B).
# Non-interactive; --minutes is the global time budget (default 30); exit 1 when there is a NEW high finding. Report: results/ext-<stamp>/report.md
# --reset first returns the demo to its clean seeded state. Nightly: launchd/cron can call this script; the last KEEP (10) result folders stay.
set -uo pipefail; source "$(dirname "$0")/env.sh"
args=(); for a in "$@"; do if [ "$a" = --reset ]; then "$SRC_DIR/reset.sh" >/dev/null; else args+=("$a"); fi; done
"$SRC_DIR/up.sh" >/dev/null
exec node "$SRC_DIR/../extended/run.js" ${args[@]+"${args[@]}"}
