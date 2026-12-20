#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
APP_BIN="$SCRIPT_DIR/party-karaoke"
ICON_SRC="$SCRIPT_DIR/app-icon.png"
DESKTOP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICON_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/512x512/apps"
DESKTOP_FILE="$DESKTOP_DIR/party-karaoke.desktop"
ICON_DEST="$ICON_DIR/party-karaoke.png"

ACTION="${1:-install}"

if [ "$ACTION" = "uninstall" ] || [ "$ACTION" = "--uninstall" ]; then
  rm -f "$DESKTOP_FILE" "$ICON_DEST"
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true
  echo "Removed Party Karaoke desktop entry from $DESKTOP_DIR"
  exit 0
fi

if [ ! -x "$APP_BIN" ]; then
  echo "[!] Executable not found: $APP_BIN" >&2
  exit 1
fi

mkdir -p "$DESKTOP_DIR" "$ICON_DIR"
if [ -f "$ICON_SRC" ]; then
  cp "$ICON_SRC" "$ICON_DEST"
fi

cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Party Karaoke
Comment=Local-first Party Karaoke, MV Queue & Auto-Schedule TV Controller
Exec="$APP_BIN"
Icon=$ICON_DEST
Terminal=false
Categories=AudioVideo;Audio;Music;
StartupWMClass=party-karaoke
EOF

chmod 644 "$DESKTOP_FILE"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$DESKTOP_DIR" >/dev/null 2>&1 || true
echo "Installed Party Karaoke menu shortcut: $DESKTOP_FILE"
echo "To remove later: \"$0\" uninstall"
