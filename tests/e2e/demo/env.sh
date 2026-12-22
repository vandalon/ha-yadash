# shared settings, sourced by the other scripts
export SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"            # the scripts and the template (in the repo)
export YADASH_BASE="${YADASH_DEMO_HOME:-$HOME/yadash-demo}"                   # state: config, ma-data, snapshot, results (outside the repo)
# YADASH_INSTANCE=N: an extra worker demo (own folder, container, port 8124+N, own IP, no Music Assistant) for parallel runs
export DEMO_DIR="$YADASH_BASE"; HA_IP=172.30.0.2
if [ -n "${YADASH_INSTANCE:-}" ]; then DEMO_DIR="$YADASH_BASE/inst-$YADASH_INSTANCE"; HA_IP=172.30.0.$((20 + YADASH_INSTANCE)); export NO_MA=1; export HA_URL="http://localhost:$((8124 + YADASH_INSTANCE))"; fi
# YADASH_RELEASE=1: the release demo (container yadash-demo-release, port 8140, folder $YADASH_BASE/release): a copy of the main demo that runs a release tag (release.sh)
if [ "${YADASH_RELEASE:-0}" = 1 ]; then DEMO_DIR="$YADASH_BASE/release"; HA_IP=172.30.0.5; export NO_MA=1; export HA_URL="http://localhost:8140"; fi
mkdir -p "$DEMO_DIR"
export HA_IMAGE="ghcr.io/home-assistant/home-assistant:2026.12.0"   # pinned; also in IMAGE.txt
export NAME=yadash-demo PORT=8124
[ -n "${YADASH_INSTANCE:-}" ] && { export NAME=yadash-demo-$YADASH_INSTANCE PORT=$((8124 + YADASH_INSTANCE)); }
[ "${YADASH_RELEASE:-0}" = 1 ] && { export NAME=yadash-demo-release PORT=8140; }
export REPO="${YADASH_REPO:-$(cd "$SRC_DIR/../../.." && pwd)}"
export COMPONENTS="yadash popup_card media_carousel card_styles glass_theme sonos_cards tts_pill tv_remote apple_tv_remote vacuum_tools weather_cards alert_glance chat_assistant"
export NODE_PATH="${NODE_PATH:-${YADASH_NODE_MODULES:-$HOME/yadash-pw/node_modules}}"
cfg_sh() { docker run --rm --entrypoint sh -v "$DEMO_DIR/config:/config" -v "$DEMO_DIR:/demo" "$HA_IMAGE" -c "$1"; }
wait_ready() {
  local mode=${1:-dashboard} ready=0
  for ((i=0; i<${YADASH_READY_ATTEMPTS:-90}; i++)); do
    if curl -sf -m3 -o /dev/null "http://localhost:$PORT/manifest.json"; then
      ready=1
      break
    fi
    sleep "${YADASH_READY_DELAY:-3}"
  done
  if [ "$ready" != 1 ]; then
    echo "Home Assistant did not respond on port $PORT" >&2
    return 1
  fi
  if [ "$mode" != ha-only ]; then
    docker exec -i "$NAME" python3 - < "$SRC_DIR/scripts/dashboard_ready.py" || return 1
  fi
  if [ "$NO_MA" != 1 ]; then
    docker exec -i "$NAME" python3 - < "$SRC_DIR/scripts/wait_ma.py" 2>/dev/null || true
  fi
}
seed() { docker exec -i -e YADASH_BETA_FIXTURES="${YADASH_BETA_FIXTURES:-0}" $NAME python3 - < "$SRC_DIR/scripts/seed.py"; }

# Music Assistant (second container, same docker network; static IPs because HA does not resolve the container name for MA)
export MA_IMAGE="ghcr.io/music-assistant/server:2.10.13"   # pinned; also in IMAGE.txt
export MA_NAME=yadash-ma NET=yadash-net
export NO_MA="${NO_MA:-1}"   # off by default: the owner does not use the MA container (NO_MA=0 starts it)
ensure_net() { docker network inspect $NET >/dev/null 2>&1 || docker network create --subnet 172.30.0.0/24 $NET >/dev/null; }
run_ha() { ensure_net; docker run -d --name $NAME --restart no --network $NET --ip $HA_IP -p $PORT:8123 -v "$DEMO_DIR/config:/config" -e TZ=Europe/Amsterdam "$HA_IMAGE" >/dev/null; }
start_ha() { ensure_net; docker start $NAME >/dev/null 2>&1 || run_ha; }
start_ma() {
  [ "$NO_MA" = 1 ] && return 0
  mkdir -p "$DEMO_DIR/ma-data" "$DEMO_DIR/ma-music"
  ensure_net
  docker start $MA_NAME >/dev/null 2>&1 || docker run -d --name $MA_NAME --restart no --network $NET --ip 172.30.0.10 -p 8095:8095 -p 8097:8097 -v "$DEMO_DIR/ma-data:/data" -v "$DEMO_DIR/ma-music:/media:ro" "$MA_IMAGE" >/dev/null
  for i in $(seq 1 60); do curl -sf -m3 -o /dev/null http://localhost:8095/info && break; sleep 2; done
}
ma_seed() { [ "$NO_MA" = 1 ] || docker exec -i $NAME python3 - < "$SRC_DIR/scripts/ma_seed.py"; }
