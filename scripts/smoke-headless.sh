#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/env.sh
if command -v Xvfb >/dev/null; then TODO_XVFB="$(command -v Xvfb)"; else
 TODO_XVFB="$PWD/.tools/xvfb/usr/bin/Xvfb"
 export LD_LIBRARY_PATH="$PWD/.tools/xvfb/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
fi
TODO_DISPLAY_FILE="$(mktemp)"
"$TODO_XVFB" -xkbdir "$PWD/.tools/xvfb/usr/share/X11/xkb" -displayfd 3 -screen 0 1440x960x24 -nolisten tcp 3>"$TODO_DISPLAY_FILE" >.tools/xvfb.log 2>&1 &
TODO_XVFB_PID=$!
trap 'kill "$TODO_XVFB_PID" 2>/dev/null || true; rm -f "$TODO_DISPLAY_FILE"' EXIT
for i in {1..50}; do test -s "$TODO_DISPLAY_FILE" && break; sleep 0.1; done
test -s "$TODO_DISPLAY_FILE" || { cat .tools/xvfb.log; exit 1; }
export DISPLAY=":$(cat "$TODO_DISPLAY_FILE")"
if (( $# )); then "$@"; else npm run test:smoke; fi
