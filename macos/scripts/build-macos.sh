#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
MACOS_DIR="$ROOT_DIR/macos"
DIST_DIR="$ROOT_DIR/dist-macos"
BUILD_TMP="$MACOS_DIR/build"

APP_NAME="Party Karaoke"
APP_DIR="$DIST_DIR/${APP_NAME}.app"
CONTENTS_DIR="$APP_DIR/Contents"
MACOS_BIN_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"
ENGINE_DIR="$RESOURCES_DIR/engine"

SKIP_DMG="${SKIP_DMG:-0}"
ENGINE_ONLY="${ENGINE_ONLY:-0}"
CODESIGN_IDENTITY="${CODESIGN_IDENTITY:--}"
APPLE_NOTARY_PROFILE="${APPLE_NOTARY_PROFILE:-}"
BUNDLED_NODE_VERSION="${BUNDLED_NODE_VERSION:-24.24.0}"
NODE_CACHE_DIR="${NODE_CACHE_DIR:-$HOME/.cache/yt-party-stage/node}"

cd "$ROOT_DIR"

APP_VERSION="$(node -p "require('./package.json').version")"
BUILD_NUMBER="$(git rev-list --count HEAD 2>/dev/null || echo 1)"

echo "===================================================="
echo "  Building ${APP_NAME}.app v${APP_VERSION} (build ${BUILD_NUMBER})"
echo "  Mode: $([ "$ENGINE_ONLY" = "1" ] && echo "ENGINE_ONLY" || echo "FULL")"
echo "===================================================="

if [ "$ENGINE_ONLY" = "1" ] && [ ! -d "$APP_DIR" ]; then
  echo "[!] ${APP_DIR} does not exist yet. Run 'npm run build:mac:app' first."
  exit 1
fi

is_standalone_node() {
  local bin="$1"
  [ -x "$bin" ] || return 1
  local deps
  deps="$(otool -arch arm64 -L "$bin" 2>/dev/null | grep -E '^[[:space:]]+' | awk '{print $1}')"
  [ -n "$deps" ] || return 1
  while IFS= read -r dep; do
    [ -z "$dep" ] && continue
    case "$dep" in
      /System/Library/*|/usr/lib/*) ;;
      *) return 1 ;;
    esac
  done <<< "$deps"
  return 0
}

resolve_standalone_node() {
  if [ -n "${NODE_BIN:-}" ]; then
    if [ ! -x "$NODE_BIN" ]; then
      echo "[!] NODE_BIN is not executable: $NODE_BIN" >&2
      exit 1
    fi
    if ! is_standalone_node "$NODE_BIN"; then
      echo "[!] NODE_BIN ($NODE_BIN) is dynamically linked to non-system libraries:" >&2
      otool -arch arm64 -L "$NODE_BIN" >&2 || true
      exit 1
    fi
    echo "$NODE_BIN"
    return 0
  fi

  local system_node
  system_node="$(command -v node || true)"
  if [ -n "$system_node" ] && is_standalone_node "$system_node"; then
    echo "    Using standalone system Node.js: $system_node" >&2
    echo "$system_node"
    return 0
  fi

  local cached_dir="$NODE_CACHE_DIR/v${BUNDLED_NODE_VERSION}-darwin-arm64"
  local cached_node="$cached_dir/node"
  if is_standalone_node "$cached_node" && [ -f "$cached_dir/LICENSE" ]; then
    echo "    Using cached standalone Node.js v${BUNDLED_NODE_VERSION}: $cached_node" >&2
    echo "$cached_node"
    return 0
  fi

  echo "    System node (${system_node:-none}) is dynamically linked (e.g. Homebrew). Downloading official standalone Node.js v${BUNDLED_NODE_VERSION} (darwin-arm64)..." >&2
  local dl_dir="$BUILD_TMP/node-download"
  local tarball_name="node-v${BUNDLED_NODE_VERSION}-darwin-arm64.tar.gz"
  local base_url="https://nodejs.org/dist/v${BUNDLED_NODE_VERSION}"
  mkdir -p "$dl_dir" "$cached_dir"

  curl -fsSL "$base_url/SHASUMS256.txt" -o "$dl_dir/SHASUMS256.txt"
  curl -fsSL "$base_url/$tarball_name" -o "$dl_dir/$tarball_name"

  local expected_sha actual_sha
  expected_sha="$(grep "  $tarball_name\$" "$dl_dir/SHASUMS256.txt" | awk '{print $1}')"
  actual_sha="$(shasum -a 256 "$dl_dir/$tarball_name" | awk '{print $1}')"
  if [ -z "$expected_sha" ] || [ "$expected_sha" != "$actual_sha" ]; then
    echo "[!] SHA-256 verification failed for $tarball_name (expected: ${expected_sha:-none}, actual: $actual_sha)" >&2
    exit 1
  fi

  tar -xzf "$dl_dir/$tarball_name" -C "$dl_dir" \
    "node-v${BUNDLED_NODE_VERSION}-darwin-arm64/bin/node" \
    "node-v${BUNDLED_NODE_VERSION}-darwin-arm64/LICENSE"
  local extracted_node="$dl_dir/node-v${BUNDLED_NODE_VERSION}-darwin-arm64/bin/node"
  local extracted_license="$dl_dir/node-v${BUNDLED_NODE_VERSION}-darwin-arm64/LICENSE"
  if ! is_standalone_node "$extracted_node"; then
    echo "[!] Downloaded Node.js binary is not standalone:" >&2
    otool -arch arm64 -L "$extracted_node" >&2 || true
    exit 1
  fi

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
  echo "[2/6] Compiling SwiftUI controller binary (arm64 via SwiftPM)..."
  rm -rf "$APP_DIR" "$BUILD_TMP"
  mkdir -p "$MACOS_BIN_DIR" "$RESOURCES_DIR" "$ENGINE_DIR/bin" "$BUILD_TMP"

  swift build \
    --package-path "$MACOS_DIR" \
    --scratch-path "$BUILD_TMP/swift-build" \
    -c release \
    --arch arm64
  SWIFT_BIN_DIR="$(swift build \
    --package-path "$MACOS_DIR" \
    --scratch-path "$BUILD_TMP/swift-build" \
    -c release \
    --arch arm64 \
    --show-bin-path)"
  cp "$SWIFT_BIN_DIR/PartyKaraoke" "$MACOS_BIN_DIR/PartyKaraoke"
  chmod +x "$MACOS_BIN_DIR/PartyKaraoke"

  echo "[3/6] Generating AppIcon.icns..."
  ICON_PNG="$BUILD_TMP/icon-1024.png"
  ICONSET_DIR="$BUILD_TMP/AppIcon.iconset"
  mkdir -p "$ICONSET_DIR"
  swift "$MACOS_DIR/scripts/generate-icon.swift" "$ICON_PNG"

  for px in 16 32 128 256 512; do
    sips -z "$px" "$px" "$ICON_PNG" --out "$ICONSET_DIR/icon_${px}x${px}.png" >/dev/null
    px2=$((px * 2))
    sips -z "$px2" "$px2" "$ICON_PNG" --out "$ICONSET_DIR/icon_${px}x${px}@2x.png" >/dev/null
  done
  iconutil -c icns "$ICONSET_DIR" -o "$RESOURCES_DIR/AppIcon.icns"

  echo "[4/6] Bundling arm64 Node.js runtime..."
  RESOLVED_NODE_BIN="$(resolve_standalone_node)"
  if [ ! -x "$RESOLVED_NODE_BIN" ]; then
    echo "[!] Standalone Node.js binary not found."
    exit 1
  fi
  LIPO_INFO="$(lipo -info "$RESOLVED_NODE_BIN" 2>&1 || true)"
  if echo "$LIPO_INFO" | grep -q "Architectures in the fat file"; then
    lipo -thin arm64 "$RESOLVED_NODE_BIN" -output "$ENGINE_DIR/bin/node"
  elif echo "$LIPO_INFO" | grep -q "arm64"; then
    cp "$RESOLVED_NODE_BIN" "$ENGINE_DIR/bin/node"
  else
    echo "[!] Node binary at $RESOLVED_NODE_BIN does not contain arm64 architecture: $LIPO_INFO"
    exit 1
  fi
  chmod +x "$ENGINE_DIR/bin/node"
  RESOLVED_NODE_DIR="$(dirname "$RESOLVED_NODE_BIN")"
  if [ -f "$RESOLVED_NODE_DIR/LICENSE" ]; then
    cp "$RESOLVED_NODE_DIR/LICENSE" "$ENGINE_DIR/bin/NODE-LICENSE"
  elif [ -f "$RESOLVED_NODE_DIR/../LICENSE" ]; then
    cp "$RESOLVED_NODE_DIR/../LICENSE" "$ENGINE_DIR/bin/NODE-LICENSE"
  elif [ -f "$RESOLVED_NODE_DIR/../share/doc/node/LICENSE" ]; then
    cp "$RESOLVED_NODE_DIR/../share/doc/node/LICENSE" "$ENGINE_DIR/bin/NODE-LICENSE"
  else
    echo "    [!] Warning: Node.js LICENSE file not found next to $RESOLVED_NODE_BIN — skipping NODE-LICENSE."
  fi
else
  echo "[2/6] Skipping SwiftUI compile (ENGINE_ONLY=1)"
  echo "[3/6] Skipping AppIcon generation (ENGINE_ONLY=1)"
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

cp "$ROOT_DIR/LICENSE" "$RESOURCES_DIR/LICENSE"
cp "$ROOT_DIR/THIRD_PARTY_NOTICES.md" "$RESOURCES_DIR/THIRD_PARTY_NOTICES.md"

sed \
  -e "s/__APP_VERSION__/${APP_VERSION}/g" \
  -e "s/__BUILD_NUMBER__/${BUILD_NUMBER}/g" \
  "$MACOS_DIR/Resources/Info.plist" > "$CONTENTS_DIR/Info.plist"

echo "[6/6] Code signing bundle (identity: ${CODESIGN_IDENTITY})..."
SIGN_FLAGS=(--force --sign "$CODESIGN_IDENTITY")
if [ "$CODESIGN_IDENTITY" != "-" ]; then
  SIGN_FLAGS+=(--options runtime --timestamp)
fi

codesign "${SIGN_FLAGS[@]}" "$ENGINE_DIR/bin/node"
codesign "${SIGN_FLAGS[@]}" "$MACOS_BIN_DIR/PartyKaraoke"
codesign "${SIGN_FLAGS[@]}" "$APP_DIR"
codesign --verify --deep --strict "$APP_DIR"

if ! is_standalone_node "$ENGINE_DIR/bin/node"; then
  echo "[!] Bundled node binary is not standalone (unexpected non-system dylibs):"
  otool -arch arm64 -L "$ENGINE_DIR/bin/node"
  exit 1
fi
BUNDLED_NODE_VER="$("$ENGINE_DIR/bin/node" -v)"
echo "Verified standalone bundled Node.js: ${BUNDLED_NODE_VER}"

if [ "$ENGINE_ONLY" != "1" ] && [ "$SKIP_DMG" != "1" ]; then
  DMG_NAME="Party-Karaoke-${APP_VERSION}-macos-arm64.dmg"
  DMG_PATH="$DIST_DIR/$DMG_NAME"
  DMG_STAGE="$BUILD_TMP/dmg-stage"
  rm -rf "$DMG_STAGE" "$DMG_PATH"
  mkdir -p "$DMG_STAGE"
  cp -R "$APP_DIR" "$DMG_STAGE/${APP_NAME}.app"
  ln -s /Applications "$DMG_STAGE/Applications"

  echo "Creating DMG: $DMG_PATH ..."
  hdiutil create \
    -volname "$APP_NAME" \
    -srcfolder "$DMG_STAGE" \
    -ov \
    -format UDZO \
    "$DMG_PATH" >/dev/null

  if [ "$CODESIGN_IDENTITY" != "-" ]; then
    codesign --force --sign "$CODESIGN_IDENTITY" --timestamp "$DMG_PATH"
    if [ -n "$APPLE_NOTARY_PROFILE" ]; then
      echo "Submitting DMG for notarization (profile: ${APPLE_NOTARY_PROFILE})..."
      xcrun notarytool submit "$DMG_PATH" --keychain-profile "$APPLE_NOTARY_PROFILE" --wait
      xcrun stapler staple "$DMG_PATH"
    fi
  fi

  (cd "$DIST_DIR" && shasum -a 256 "$DMG_NAME" > SHA256SUMS.txt)
  echo "DMG ready: $DMG_PATH"
fi

rm -rf "$BUILD_TMP"
echo "Done! App bundle: $APP_DIR"
