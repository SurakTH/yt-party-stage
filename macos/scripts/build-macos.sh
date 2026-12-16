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

echo "[1/6] Building web client (client/dist)..."
npm run build

if [ "$ENGINE_ONLY" != "1" ]; then
  echo "[2/6] Compiling SwiftUI controller binary (arm64)..."
  rm -rf "$APP_DIR" "$BUILD_TMP"
  mkdir -p "$MACOS_BIN_DIR" "$RESOURCES_DIR" "$ENGINE_DIR/bin" "$BUILD_TMP"

  swiftc \
    -O \
    -swift-version 5 \
    -target arm64-apple-macos13.0 \
    -framework AppKit \
    -framework SwiftUI \
    -framework CoreImage \
    -framework IOKit \
    -framework Combine \
    "$MACOS_DIR/Sources/"*.swift \
    -o "$MACOS_BIN_DIR/PartyKaraoke"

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
  NODE_BIN="${NODE_BIN:-$(command -v node)}"
  if [ ! -x "$NODE_BIN" ]; then
    echo "[!] Node.js binary not found."
    exit 1
  fi
  LIPO_INFO="$(lipo -info "$NODE_BIN" 2>&1 || true)"
  if echo "$LIPO_INFO" | grep -q "Architectures in the fat file"; then
    lipo -thin arm64 "$NODE_BIN" -output "$ENGINE_DIR/bin/node"
  elif echo "$LIPO_INFO" | grep -q "arm64"; then
    cp "$NODE_BIN" "$ENGINE_DIR/bin/node"
  else
    echo "[!] Node binary at $NODE_BIN does not contain arm64 architecture: $LIPO_INFO"
    exit 1
  fi
  chmod +x "$ENGINE_DIR/bin/node"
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

if [ "$ENGINE_ONLY" != "1" ] && [ "$SKIP_DMG" != "1" ]; then
  DMG_NAME="Party-Karaoke-${APP_VERSION}-arm64.dmg"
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
