#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[!] Node.js not found. Please install Node.js LTS from https://nodejs.org"
  exit 1
fi

NODE_VER="$(node -v 2>/dev/null || true)"
NODE_MAJOR="${NODE_VER#v}"
NODE_MAJOR="${NODE_MAJOR%%.*}"
case "$NODE_MAJOR" in
  ''|*[!0-9]*) NODE_MAJOR=0 ;;
esac
if [ "$NODE_MAJOR" -gt 0 ] && [ "$NODE_MAJOR" -lt 22 ]; then
  echo "[!] Warning: Node.js ${NODE_VER} detected. Node.js 22+ (recommended: 24 LTS) is required for full support."
  echo "    Download from: https://nodejs.org"
fi

if [ ! -d "node_modules" ]; then
  npm install --no-fund
fi

if [ ! -d "client/node_modules" ]; then
  npm --prefix client install --no-fund
fi

NEEDS_BUILD=0
if [ ! -f "client/dist/index.html" ]; then
  NEEDS_BUILD=1
elif [ -n "$(find client/src client/index.html client/package.json -newer client/dist/index.html 2>/dev/null | head -n 1)" ]; then
  NEEDS_BUILD=1
fi

if [ "$NEEDS_BUILD" -eq 1 ]; then
  npm run build
fi

node server/index.js &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT INT TERM

for i in $(seq 1 30); do
  if curl -s http://127.0.0.1:3456/api/state >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

if command -v xdg-open >/dev/null 2>&1; then
  xdg-open "http://localhost:3456/tv" >/dev/null 2>&1 || true
fi

wait "$SERVER_PID"
