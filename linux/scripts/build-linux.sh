#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
LINUX_DIR="$ROOT_DIR/linux"
DIST_DIR="$ROOT_DIR/dist-linux"
BUILD_TMP="$LINUX_DIR/build"

APP_NAME="party-karaoke"
APP_DIR="$DIST_DIR/$APP_NAME"
ENGINE_DIR="$APP_DIR/engine"
CSPROJ_PATH="$LINUX_DIR/src/PartyKaraokeController/PartyKaraokeController.csproj"
ICON_PATH="$LINUX_DIR/src/PartyKaraokeController/Resources/app-icon.png"
DESKTOP_TEMPLATE="$LINUX_DIR/packaging/party-karaoke.desktop"
INSTALL_DESKTOP_SRC="$LINUX_DIR/scripts/install-desktop.sh"

SKIP_PACKAGES="${SKIP_PACKAGES:-0}"
ENGINE_ONLY="${ENGINE_ONLY:-0}"
BUNDLED_NODE_VERSION="${BUNDLED_NODE_VERSION:-24.24.0}"
NODE_CACHE_DIR="${NODE_CACHE_DIR:-$HOME/.cache/yt-party-stage/node}"

# Pick up user-space .NET SDK installed via dotnet-install.sh
if ! command -v dotnet >/dev/null 2>&1 && [ -x "$HOME/.dotnet/dotnet" ]; then
  export PATH="$HOME/.dotnet:$PATH"
fi

cd "$ROOT_DIR"

APP_VERSION="$(node -p "require('./package.json').version")"
BUILD_NUMBER="$(git rev-list --count HEAD 2>/dev/null || echo 1)"
FILE_VERSION="${APP_VERSION}.${BUILD_NUMBER}"

echo "===================================================="
echo "  Building Party Karaoke (Linux x64) v${APP_VERSION} (build ${BUILD_NUMBER})"
echo "  Mode: $([ "$ENGINE_ONLY" = "1" ] && echo "ENGINE_ONLY" || echo "FULL")"
echo "===================================================="

if [ "$ENGINE_ONLY" = "1" ] && [ ! -d "$APP_DIR" ]; then
  echo "[!] ${APP_DIR} does not exist yet. Run 'npm run build:linux:app' first."
  exit 1
fi

resolve_standalone_node() {
  if [ -n "${NODE_BIN:-}" ]; then
    if [ ! -x "$NODE_BIN" ]; then
      echo "[!] NODE_BIN is not executable: $NODE_BIN" >&2
      exit 1
    fi
    echo "$NODE_BIN"
    return 0
  fi

  local cached_dir="$NODE_CACHE_DIR/v${BUNDLED_NODE_VERSION}-linux-x64"
  local cached_node="$cached_dir/node"
  if [ -x "$cached_node" ] && [ -f "$cached_dir/LICENSE" ]; then
    echo "    Using cached standalone Node.js v${BUNDLED_NODE_VERSION}: $cached_node" >&2
    echo "$cached_node"
    return 0
  fi

  echo "    Downloading official standalone Node.js v${BUNDLED_NODE_VERSION} (linux-x64)..." >&2
  local dl_dir="$BUILD_TMP/node-download"
  local tarball_name="node-v${BUNDLED_NODE_VERSION}-linux-x64.tar.xz"
  local base_url="https://nodejs.org/dist/v${BUNDLED_NODE_VERSION}"
  mkdir -p "$dl_dir" "$cached_dir"

  curl -fsSL "$base_url/SHASUMS256.txt" -o "$dl_dir/SHASUMS256.txt"
  curl -fsSL "$base_url/$tarball_name" -o "$dl_dir/$tarball_name"

  local expected_sha actual_sha
  expected_sha="$(grep "  ${tarball_name}\$" "$dl_dir/SHASUMS256.txt" | awk '{print $1}')"
  actual_sha="$(sha256sum "$dl_dir/$tarball_name" | awk '{print $1}')"
  if [ -z "$expected_sha" ] || [ "$expected_sha" != "$actual_sha" ]; then
    echo "[!] SHA-256 verification failed for $tarball_name (expected: ${expected_sha:-none}, actual: $actual_sha)" >&2
    exit 1
  fi

  tar -xJf "$dl_dir/$tarball_name" -C "$dl_dir" \
    "node-v${BUNDLED_NODE_VERSION}-linux-x64/bin/node" \
    "node-v${BUNDLED_NODE_VERSION}-linux-x64/LICENSE"
  local extracted_node="$dl_dir/node-v${BUNDLED_NODE_VERSION}-linux-x64/bin/node"
  local extracted_license="$dl_dir/node-v${BUNDLED_NODE_VERSION}-linux-x64/LICENSE"
  cp "$extracted_node" "$cached_node.tmp"
  chmod +x "$cached_node.tmp"
  mv -f "$cached_node.tmp" "$cached_node"
  cp "$extracted_license" "$cached_dir/LICENSE.tmp"
  mv -f "$cached_dir/LICENSE.tmp" "$cached_dir/LICENSE"
  echo "    Verified SHA-256 and cached standalone Node.js v${BUNDLED_NODE_VERSION}." >&2
  echo "$cached_node"
}

echo "[1/6] Building web client (client/dist)..."
npm run build

if [ "$ENGINE_ONLY" != "1" ]; then
  if [ ! -f "$ICON_PATH" ]; then
    echo "[2/6] Generating app-icon.png..."
    python3 "$LINUX_DIR/scripts/generate-icon.py" "$ICON_PATH"
  else
    echo "[2/6] Using existing app-icon.png..."
  fi

  echo "[3/6] Publishing self-contained Avalonia controller (linux-x64)..."
  rm -rf "$APP_DIR" "$BUILD_TMP"
  mkdir -p "$APP_DIR" "$ENGINE_DIR/bin" "$BUILD_TMP"

  dotnet publish "$CSPROJ_PATH" \
    -c Release \
    -r linux-x64 \
    --self-contained true \
    -p:PublishSingleFile=false \
    -p:Version="$APP_VERSION" \
    -p:FileVersion="$FILE_VERSION" \
    -o "$APP_DIR"

  chmod +x "$APP_DIR/party-karaoke"

  echo "[4/6] Bundling standalone Linux x64 Node.js runtime..."
  RESOLVED_NODE_BIN="$(resolve_standalone_node)"
  cp "$RESOLVED_NODE_BIN" "$ENGINE_DIR/bin/node"
  chmod +x "$ENGINE_DIR/bin/node"
  RESOLVED_NODE_DIR="$(dirname "$RESOLVED_NODE_BIN")"
  if [ -f "$RESOLVED_NODE_DIR/LICENSE" ]; then
    cp "$RESOLVED_NODE_DIR/LICENSE" "$ENGINE_DIR/bin/NODE-LICENSE"
  elif [ -f "$RESOLVED_NODE_DIR/../LICENSE" ]; then
    cp "$RESOLVED_NODE_DIR/../LICENSE" "$ENGINE_DIR/bin/NODE-LICENSE"
  else
    echo "    [!] Warning: Node.js LICENSE file not found next to $RESOLVED_NODE_BIN — skipping NODE-LICENSE."
  fi
  echo "    Bundled Linux Node.js: $("$ENGINE_DIR/bin/node" -v)"
else
  echo "[2/6] Skipping icon check (ENGINE_ONLY=1)"
  echo "[3/6] Skipping Avalonia publish (ENGINE_ONLY=1)"
  echo "[4/6] Keeping bundled Node.js runtime (ENGINE_ONLY=1)"
fi

echo "[5/6] Staging engine payload (server + client/dist + prod node_modules)..."
rm -rf "$ENGINE_DIR/server" "$ENGINE_DIR/client" "$ENGINE_DIR/node_modules"
mkdir -p "$ENGINE_DIR/client"
cp -R "$ROOT_DIR/server" "$ENGINE_DIR/server"
cp -R "$ROOT_DIR/client/dist" "$ENGINE_DIR/client/dist"
cp "$ROOT_DIR/package.json" "$ENGINE_DIR/package.json"
cp "$ROOT_DIR/package-lock.json" "$ENGINE_DIR/package-lock.json"

npm --prefix "$ENGINE_DIR" ci --omit=dev --no-audit --no-fund --ignore-scripts

cat > "$ENGINE_DIR/engine.json" <<EOF
{
  "schemaVersion": 1,
  "appVersion": "${APP_VERSION}",
  "entry": "server/index.js",
  "statusPath": "/api/controller/status",
  "fallbackStatusPath": "/api/state",
  "tvPath": "/tv",
  "remotePath": "/"
}
EOF

cp "$ICON_PATH" "$APP_DIR/app-icon.png"
cp "$INSTALL_DESKTOP_SRC" "$APP_DIR/install-desktop.sh"
chmod +x "$APP_DIR/install-desktop.sh"
cp "$ROOT_DIR/LICENSE" "$APP_DIR/LICENSE"
cp "$ROOT_DIR/THIRD_PARTY_NOTICES.md" "$APP_DIR/THIRD_PARTY_NOTICES.md"
mkdir -p "$APP_DIR/licenses"
cp "$LINUX_DIR/src/PartyKaraokeController/Assets/Fonts/OFL.txt" "$APP_DIR/licenses/OFL-NotoSansThai.txt"

if [ "$ENGINE_ONLY" != "1" ] && [ "$SKIP_PACKAGES" != "1" ]; then
  echo "[6/6] Packaging .tar.gz, .deb & SHA256SUMS-linux.txt..."
  TAR_NAME="Party-Karaoke-${APP_VERSION}-linux-x64.tar.gz"
  DEB_NAME="party-karaoke_${APP_VERSION}_amd64.deb"

  tar -C "$DIST_DIR" -czf "$DIST_DIR/$TAR_NAME" "$APP_NAME"

  DEB_STAGE="$BUILD_TMP/deb-staging"
  rm -rf "$DEB_STAGE"
  mkdir -p \
    "$DEB_STAGE/DEBIAN" \
    "$DEB_STAGE/opt/party-karaoke" \
    "$DEB_STAGE/usr/bin" \
    "$DEB_STAGE/usr/share/applications" \
    "$DEB_STAGE/usr/share/doc/party-karaoke" \
    "$DEB_STAGE/usr/share/icons/hicolor/512x512/apps"

  cp -a "$APP_DIR/." "$DEB_STAGE/opt/party-karaoke/"
  ln -s /opt/party-karaoke/party-karaoke "$DEB_STAGE/usr/bin/party-karaoke"
  cp "$DESKTOP_TEMPLATE" "$DEB_STAGE/usr/share/applications/party-karaoke.desktop"
  cp "$ICON_PATH" "$DEB_STAGE/usr/share/icons/hicolor/512x512/apps/party-karaoke.png"
  cp "$ROOT_DIR/LICENSE" "$DEB_STAGE/usr/share/doc/party-karaoke/copyright"
  cp "$ROOT_DIR/THIRD_PARTY_NOTICES.md" "$DEB_STAGE/usr/share/doc/party-karaoke/THIRD_PARTY_NOTICES.md"
  cp "$LINUX_DIR/src/PartyKaraokeController/Assets/Fonts/OFL.txt" "$DEB_STAGE/usr/share/doc/party-karaoke/OFL-NotoSansThai.txt"

  INSTALLED_SIZE_KB="$(du -sk "$DEB_STAGE/opt" | awk '{print $1}')"
  cat > "$DEB_STAGE/DEBIAN/control" <<EOF
Package: party-karaoke
Version: ${APP_VERSION}
Section: sound
Priority: optional
Architecture: amd64
Installed-Size: ${INSTALLED_SIZE_KB}
Depends: libc6, libstdc++6, libfontconfig1, xdg-utils
Maintainer: yt-party-stage <noreply@github.com>
Homepage: https://github.com/SurakTH/yt-party-stage
Description: Local-first Party Karaoke, MV Queue & Auto-Schedule TV Controller
 Desktop controller for yt-party-stage with bundled Node.js 24 LTS runtime,
 embedded Thai fonts, QR code sharing, kiosk launcher, and systemd sleep inhibitor.
EOF

  dpkg-deb --build --root-owner-group "$DEB_STAGE" "$DIST_DIR/$DEB_NAME"

  (
    cd "$DIST_DIR"
    sha256sum "$DEB_NAME" "$TAR_NAME" > SHA256SUMS-linux.txt
  )

  echo "Packages ready:"
  echo "  - $DIST_DIR/$DEB_NAME"
  echo "  - $DIST_DIR/$TAR_NAME"
  echo "  - $DIST_DIR/SHA256SUMS-linux.txt"
else
  echo "[6/6] Skipping package creation"
fi

echo "Build completed successfully: $APP_DIR"
