#!/bin/sh
# 위닛 독립 모니터 실행 래퍼 (cron·scheduled action·수동 실행 모두 이 파일로)
#
#   OFFICE_EMAIL='...' OFFICE_PASSWORD='...' ./check.sh
#   ./check.sh --target wineed-cafe --json
#
# Node.js 18 이상만 있으면 되고, npm install 은 필요 없습니다.
set -eu
cd "$(dirname "$0")"

NODE_BIN="${NODE_BIN:-node}"
if ! command -v "$NODE_BIN" >/dev/null 2>&1; then
  for c in /workspace/tools/node/bin/node /usr/local/bin/node /usr/bin/node; do
    [ -x "$c" ] && NODE_BIN="$c" && break
  done
fi
if ! command -v "$NODE_BIN" >/dev/null 2>&1; then
  echo "node 를 찾지 못했어요. Node.js 18+ 를 설치하거나 NODE_BIN 으로 경로를 지정해 주세요." >&2
  exit 127
fi

# 사용자가 --config 를 직접 주면 그대로 넘기고, 없을 때만 기본 설정을 붙인다
case " $* " in
  *" --config "*) exec "$NODE_BIN" weneed-monitor.mjs "$@" ;;
  *) exec "$NODE_BIN" weneed-monitor.mjs --config "${MONITOR_CONFIG:-monitor.config.json}" "$@" ;;
esac
