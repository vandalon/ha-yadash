#!/usr/bin/env bash
# update.sh [git-ref | worktree-path | ha-yadash-checkout]  copy custom_components from that ref (default origin/main) into config, restart HA, regenerate
set -euo pipefail; source "$(dirname "$0")/env.sh"
SRC="${1:-origin/main}"; T=""
if [ ! -d "$SRC/custom_components" ]; then   # a git ref or tag: unpack it into a temp folder, then install it like a checkout
  [ "${NO_FETCH:-0}" = 1 ] || git -C "$REPO" fetch -q --tags origin || true
  T="$(mktemp -d)"; git -C "$REPO" archive "$SRC" custom_components $(git -C "$REPO" ls-tree --name-only "$SRC" themes) | tar -x -C "$T"
fi
FROM="${T:-$SRC}"   # a worktree or checkout is copied as is (includes uncommitted work)
"$SRC_DIR/cards.sh" "$FROM/custom_components/yadash/cards_install.py"
mkdir -p "$DEMO_DIR/config/custom_components"
# Existing workers also need the demo remote routes used by the current browser tests.
cp -R "$SRC_DIR/template/custom_components/yadash_demo_extras" "$DEMO_DIR/config/custom_components/"
# a ha-yadash checkout has the cards bundled inside custom_components/yadash/cards: then only yadash is installed (no standalone card integrations)
if [ -d "$FROM/custom_components/yadash/cards" ]; then
  for c in $COMPONENTS; do rm -rf "$DEMO_DIR/config/custom_components/$c"; done
  cp -R "$FROM/custom_components/yadash" "$DEMO_DIR/config/custom_components/"
else
  for c in $COMPONENTS; do rm -rf "$DEMO_DIR/config/custom_components/$c"; cp -R "$FROM/custom_components/$c" "$DEMO_DIR/config/custom_components/"; done
fi
rm -rf "$DEMO_DIR/config/themes"; [ -d "$FROM/themes" ] && cp -R "$FROM/themes" "$DEMO_DIR/config/themes" || mkdir -p "$DEMO_DIR/config/themes"
if [ -n "$T" ]; then rm -rf "$T"; fi
find "$DEMO_DIR/config/custom_components" -name __pycache__ -prune -exec rm -rf {} + 2>/dev/null || true
if docker ps -q -f name=^$NAME$ | grep -q .; then
  docker restart "$NAME" >/dev/null
  wait_ready ha-only
  docker exec -i "$NAME" python3 - --regenerate < "$SRC_DIR/scripts/dashboard_ready.py"
fi
echo "updated from $SRC"
