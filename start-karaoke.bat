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

start "" http://localhost:3456/host
start "" http://localhost:3456/tv
echo.
echo Keep this window open while the party is running. Press Ctrl+C to stop.
node server/index.js
pause
