@echo off
cd /d "%~dp0"
echo ====================================================
echo   Party Karaoke ^& Auto-Schedule TV
echo ====================================================

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo.
  echo [!] Node.js not found. Please install LTS from https://nodejs.org
  pause
  exit /b 1
)

set "NODE_MAJOR="
for /f "tokens=1 delims=." %%v in ('node -v 2^>nul') do set "NODE_MAJOR=%%v"
if defined NODE_MAJOR set "NODE_MAJOR=%NODE_MAJOR:v=%"
if defined NODE_MAJOR if %NODE_MAJOR% LSS 22 (
  echo [!] Warning: Node.js v%NODE_MAJOR% detected. Node.js 22+ ^(recommended: 24 LTS^) is required for full support.
  echo     Download from: https://nodejs.org
)

if not exist "node_modules" (
  echo [1/3] Installing server packages...
  call npm install
)

if not exist "client\node_modules" (
  echo [2/3] Installing client packages...
  call npm --prefix client install
)

if not exist "client\dist" (
  echo [3/3] Building web interface...
  call npm run build
)

start "" http://localhost:3456/tv
echo.
echo Keep this window open while the party is running. Press Ctrl+C to stop.
node server/index.js
pause
