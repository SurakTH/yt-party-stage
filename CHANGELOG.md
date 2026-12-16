# Changelog

All notable changes to `yt-party-stage` (`Party Karaoke & Auto-Schedule TV`) will be documented in this file.

## [2.1.0] - 2026-12-16

### Added
- **Controller Status Contract (`GET /api/controller/status`):** Stable `schemaVersion: 1` JSON endpoint exposing `appVersion`, `port`, join URLs, and live party summary for desktop controllers.
- **External Data Directory Support:** Added `KARAOKE_DATA_DIR` and `DATA_FILE_PATH` environment variable support in `server/index.js` so packaged desktop apps can store `state.json` and `uploads/` outside the app bundle.
- **Clean Port Conflict Handling:** `createKaraokeServer().start()` now rejects cleanly with `EADDRINUSE` and exits with code 1 when executed directly on an occupied port.
- **Native macOS Controller App (`macos/`):** Self-contained SwiftUI `Party Karaoke.app` (Apple Silicon `arm64`) with bundled Node.js runtime, Menu Bar controller, CoreImage QR Code, Prevent Sleep (`IOPMAssertion`), browser launch for `/tv`, General & Advanced settings, smart Menu Bar hide & quit confirmation, safe Trash-based **Reset Party Data** & **Factory Reset**, and `.dmg` packaging pipeline (`npm run build:mac`).
- **Governance & Resilient Release Automation:** Added `CONTRIBUTING.md`, `AGENTS.md`, `scripts/version-bump.mjs`, `scripts/release-check.mjs`, and 2-job `.github/workflows/release.yml` (core release + non-blocking macOS DMG attachment).

## [2.0.0] - 2026-12-15

### Added
- Floating iOS-style CC subtitle & language popover menu (`YouTubeStage` + `CaptionMenuButton`).
- Shared unlocked WebAudio SFX engine with `DynamicsCompressorNode`, macOS-hardened chunked Thai Siri TTS, and 2-stage `youtube_live` autoplay recovery.
- Party Spin Wheel with auto-close timer (`0/5/10/20s`) and remote close, Polaroid photo overlay, emoji reactions, Auto-DJ, and Party Wrapped.
- Multi-hour YouTube anti-ban pacer, circuit breaker, TTL cache, and optional `YOUTUBE_API_KEY` support.
- Overnight party-day scheduler (`06:00 -> 05:59`), `finish_song` transitions, and 4-subtab Host mobile UX.
