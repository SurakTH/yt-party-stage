#!/bin/bash
set -e
cd "$(dirname "$0")"

echo "===================================================="
echo "  Party Karaoke & Auto-Schedule TV"
echo "===================================================="

if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "[!] ไม่พบ Node.js ในเครื่อง Mac ของคุณ"
  echo "    กรุณาดาวน์โหลดและติดตั้งรุ่น LTS ได้ที่: https://nodejs.org"
  echo ""
  read -p "กด Enter เพื่อปิดหน้าต่างนี้..."
  exit 1
fi

NODE_VER="$(node -v 2>/dev/null || true)"
NODE_MAJOR="${NODE_VER#v}"
NODE_MAJOR="${NODE_MAJOR%%.*}"
case "$NODE_MAJOR" in
  ''|*[!0-9]*) NODE_MAJOR=0 ;;
esac
if [ "$NODE_MAJOR" -gt 0 ] && [ "$NODE_MAJOR" -lt 22 ]; then
  echo "[!] คำเตือน: พบ Node.js ${NODE_VER} ซึ่งเก่ากว่าเกณฑ์แนะนำ (ต้องใช้ 22+ แนะนำ 24 LTS)"
  echo "    หากพบปัญหา กรุณาอัปเดตได้ที่: https://nodejs.org"
fi

if [ ! -d "node_modules" ]; then
  echo "[1/3] กำลังติดตั้งแพ็กเกจหลัก (ครั้งแรกครั้งเดียว)..."
  npm install --no-fund
fi

if [ ! -d "client/node_modules" ]; then
  echo "[2/3] กำลังติดตั้งแพ็กเกจหน้าเว็บ (ครั้งแรกครั้งเดียว)..."
  npm --prefix client install --no-fund
fi

NEEDS_BUILD=0
if [ ! -f "client/dist/index.html" ]; then
  NEEDS_BUILD=1
elif [ -n "$(find client/src client/index.html client/package.json -newer client/dist/index.html 2>/dev/null | head -n 1)" ]; then
  NEEDS_BUILD=1
fi

if [ "$NEEDS_BUILD" -eq 1 ]; then
  echo "[3/3] กำลังสร้างหน้าเว็บพร้อมใช้งาน..."
  npm run build
fi

echo ""
echo "กำลังเปิดเซิร์ฟเวอร์คาราโอเกะ..."
node server/index.js &
SERVER_PID=$!

cleanup() {
  kill "$SERVER_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

for i in $(seq 1 30); do
  if curl -s http://127.0.0.1:3456/api/state >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

open "http://localhost:3456/tv"

echo ""
echo "เปิดหน้าจอหลัก (http://localhost:3456/tv) ในเบราว์เซอร์แล้ว!"
echo "หมายเหตุ: เปิดหน้าต่างนี้ทิ้งไว้ระหว่างใช้งาน (กด Ctrl+C หรือปิดหน้าต่างเพื่อหยุด)"
wait "$SERVER_PID"
