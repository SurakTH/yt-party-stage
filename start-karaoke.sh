#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[!] Node.js not found. Please install Node.js LTS from https://nodejs.org"
  exit 1
fi

if [ ! -d "node_modules" ]; then
  npm install
fi

if [ ! -d "client/node_modules" ]; then
  npm --prefix client install
fi

if [ ! -d "client/dist" ]; then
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
  xdg-open "http://localhost:3456/host" >/dev/null 2>&1 || true
  xdg-open "http://localhost:3456/tv" >/dev/null 2>&1 || true
fi

wait "$SERVER_PID"
