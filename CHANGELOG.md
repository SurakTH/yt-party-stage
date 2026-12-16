# Changelog

All notable changes to `yt-party-stage` (`Party Karaoke & Auto-Schedule TV`) will be documented in this file.

## [2.3.0] - 2026-12-16

### Added
- **Siri Voice Studio (Cross-OS TV-Synced TTS):** Host can now customize Thai Siri voice (`tv:voices` / `tv:voices-list` synced from `/tv` with automatic cross-OS fallback), speech rate (`0.60x–1.50x`), pitch (`0.60–1.40`), TTS volume (`10%–100%`), music ducking level (`0%–50%`), and intro chime toggle from both `/tv` and Mobile Host Settings, plus a **`ลองฟังบนจอ TV`** (`tv:test-voice`) button.
- **Toggleable Up Next Banner (`TvUpNextBanner`):** Displays a compact corner card (`top-left` below the TV HUD) during the final `1–20s` of karaoke songs (`>= 40s`) to alert the next singer without obscuring lyrics, and can be toggled on/off in Host Settings.
- **macOS Controller Parity (`macos/`):** Migrated macOS controller to Swift Package Manager (`PartyKaraokeCore` + `PartyKaraoke` + `PartyKaraokeTests` with 12 XCTest unit tests), added manual GitHub Releases **Update Checker** (Settings & App Menu), real-time YouTube API mode badge (`Official API` / `Scrape Guard`), and `macos-controller-tests` CI job.

### Fixed
- **TTS Ducking & Interruption Lifecycle (`siriVoice.js`, `TvPage.jsx`, `SettingsPanel.jsx`):** Fixed `testVoiceEvent` cleanup leaving `siriDucking` stuck on, added monotonic session tokens + `onCancel` handling + 1.5s countdown watchdog so cancelling/interrupting TTS always restores music volume cleanly, and flushed pending slider edits before `tv:test-voice`.
- **Standalone Node.js Bundling on macOS (`build-macos.sh`):** Detects dynamically linked Homebrew Node binaries via `otool -L` and downloads/caches the SHA-256 verified official standalone `arm64` Node.js runtime (`v22.24.0`), plus post-sign execution verification.

## [2.2.1] - 2026-12-16

### Fixed
- **Windows CI Packaging (`build-windows.ps1`):** Replaced `Get-FileHash` with direct .NET `System.Security.Cryptography.SHA256` hashing to avoid PowerShell module autoload failures (`Get-FileHash not recognized`) on GitHub Actions `windows-latest` runners.
- **Strict Build-Then-Publish Release Pipeline (`.github/workflows/release.yml`):** Changed the release workflow to verify Core, build macOS `.dmg`, and build Windows `.zip` in parallel first, and only create/publish the GitHub Release once all platform builds succeed with every asset attached.

## [2.2.0] - 2026-12-16

### Added
- **Native Windows 11 Controller App (`windows/`):** Self-contained C# / WPF (.NET 8) `Party Karaoke.exe` with bundled `node.exe` runtime, Fluent Dark 3-tab Sidebar UI, custom `app.ico`, System Tray (`NotifyIcon`) with single-click restore & smart Close-to-Tray, Win32 Job Object process guard, Prevent Sleep (`SetThreadExecutionState`), QR Code (LAN + Tailscale), Safe Recycle Bin **Reset Party Data** & **Factory Reset**, and custom Fluent Dark confirmation dialogs & scrollbars.
- **HDMI Multi-Monitor Kiosk Launch:** Target monitor selector (`TvMonitorDevice`, auto-detecting secondary HDMI display) with Win32 window placement fallback when launching `/tv` in fullscreen Kiosk mode (`F11` exits fullscreen, `Esc` closes TV drawers).
- **Windows Firewall & Update Helpers:** Idempotent Windows Firewall rule checker/creator for Wi-Fi LAN access, plus a manual GitHub Releases update checker in Advanced Settings.
- **Windows Build & Release Pipeline:** Added `npm run build:win`, `build:win:app`, `build:win:engine`, `windows/scripts/installer.iss`, `windows/tests/PartyKaraokeController.Tests` (xUnit), and `attach-windows-zip` job in `.github/workflows/release.yml`.
- **Automated CI (`.github/workflows/ci.yml`):** Runs `npm test` + `npm run build` on Ubuntu and `dotnet test windows/PartyKaraokeController.sln -c Release` on Windows on pushes and pull requests.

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
