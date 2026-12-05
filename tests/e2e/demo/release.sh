#!/usr/bin/env bash
# release.sh [--copy] [tag]   the release demo: a second demo HA (yadash-demo-release, http://localhost:8140) that runs a YADASH release tag.
#   --copy  first copy the main demo's config (rooms, TVs, players, sensors, the demo user) into the release folder; the main demo keeps running and is not changed
#   tag     the release to install (default: the newest v* tag); installs it, starts the container, regenerates the dashboard
set -euo pipefail; export YADASH_RELEASE=1; source "$(dirname "$0")/env.sh"
COPY=0; TAG=""
for a in "$@"; do case "$a" in --copy) COPY=1;; *) TAG="$a";; esac; done
git -C "$REPO" fetch -q --tags origin || true
[ -n "$TAG" ] || TAG="$(git -C "$REPO" tag -l 'v*' --sort=-v:refname | head -1)"
MAIN="$YADASH_BASE/config"
if [ "$COPY" = 1 ] || [ ! -f "$DEMO_DIR/config/.storage/core.config_entries" ]; then
  docker rm -f $NAME >/dev/null 2>&1 || true
  mkdir -p "$DEMO_DIR/config"
  # custom_components/yadash comes from the tag below; the other custom components (demo extras, ev_smart_charging ...) are copied
  rsync -a --delete --exclude=/custom_components/yadash --exclude='/home-assistant.log*' --exclude=/.ha_run.lock "$MAIN/" "$DEMO_DIR/config/"
  echo "copied the main demo config"
fi
NO_FETCH=1 "$SRC_DIR/update.sh" "$TAG"   # installs the tag; restarts and regenerates only when the container runs
if ! docker ps -q -f name=^$NAME$ | grep -q .; then
  start_ha; wait_ready; NO_FETCH=1 "$SRC_DIR/update.sh" "$TAG" >/dev/null   # first start: regenerate the dashboard with this release
fi
echo "release demo on $TAG: http://localhost:$PORT  (demo / demo-demo-1234)"
