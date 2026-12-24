# Changelog

All notable changes to `yt-party-stage` (`Party Karaoke & Auto-Schedule TV`) will be documented in this file.

## [2.5.0] - 2026-12-24

### Added
- **Native Linux ARM64 Controller Packages (`linux/scripts/build-linux.sh`, `.github/workflows/`):** Added full `linux-arm64` support producing both `Party-Karaoke-<ver>-linux-arm64.deb` (`Architecture: arm64`) and portable `Party-Karaoke-<ver>-linux-arm64.tar.gz` with bundled standalone Node.js 24 LTS (`linux-arm64`), embedded `Noto Sans Thai` fonts, 64KB-aligned Skia/HarfBuzz natives (verified on Apple Silicon M1 Asahi Linux 16KB page kernels & compatible with Raspberry Pi 4/5), host architecture auto-detection, and cross-build support (`npm run build:linux:arm64`).
- **Native Windows ARM64 Controller Package — Preview (`windows/scripts/build-windows.ps1`, `windows/scripts/installer.iss`):** Added `win-arm64` support (`Party-Karaoke-<ver>-windows-arm64.zip` and optional ARM64 Inno Setup script) with host architecture auto-detection, SHA-256 verified standalone Node.js `win-arm64` fallback for cross-builds (`npm run build:win:arm64`), and native CI verification on `windows-11-arm`.
- **Native ARM64 GitHub Actions Runners & Engine Smoke Tests (`.github/workflows/ci.yml`, `build-check.yml`, `release.yml`):** Expanded Windows and Linux CI/build/release matrices to native `ubuntu-24.04-arm` and `windows-11-arm` runners, adding bundled Node.js architecture assertions and live `/api/controller/status` engine healthcheck smoke tests before publishing releases.

### Changed
- **Unified OS-Explicit Release Artifact Naming (`macos/`, `windows/`, `linux/`, `.github/workflows/release.yml`):** Standardized all desktop release packages to `Party-Karaoke-<ver>-<os>-<arch>.<ext>` (`-macos-arm64.dmg`, `-windows-x64.zip`, `-windows-arm64.zip`, `-linux-x64.deb`, `-linux-arm64.deb`, `-linux-x64.tar.gz`, `-linux-arm64.tar.gz`) so GitHub Releases groups assets cleanly by OS (`linux`, `macos`, `windows`), with merged per-OS checksums (`SHA256SUMS-linux.txt`, `SHA256SUMS-macos.txt`, `SHA256SUMS-windows.txt`).
- **Zero-Breakage Homebrew Cask URL Auto-Migration (`scripts/update-homebrew-cask.mjs`):** Enhanced the release cask updater to parse the `.dmg` filename from `SHA256SUMS-macos.txt` and update `url` alongside `version` and `sha256` atomically on release.

## [2.4.3] - 2026-12-23

### Added
- **Sticky Mobile Search Dock & Clear Control (`SongSearchBox.jsx`, `theme.css`):** Upgraded the mobile search field to `type="search"` with `enterKeyHint="search"`, a frosted-glass sticky search dock while scrolling song results (disabled in `/tv` compact drawer), an integrated thumb-friendly clear (`×`) button, and automatic virtual keyboard dismissal on submit.
- **Guarded VisualViewport Keyboard-Fit & Modal Scroll Lock (`bodyScrollLock.js`, `RemotePage.jsx`, `SchedulePanel.jsx`, `theme.css`):** Added reference-counted body scroll locking (`body.modal-open`) and guarded `window.visualViewport` tracking (active only when a mobile virtual keyboard is open and not pinch-zoomed) so mobile modal sheets stay cleanly above the keyboard without affecting desktop or `/tv`.

### Fixed
- **Mobile Input Focus Auto-Zoom & Double-Tap Zoom (`theme.css`, `SongSearchBox.jsx`, `CheerSheet.jsx`, `PlaybackSeekControls.jsx`, `SpinWheelPanel.jsx`):** Enforced `--text-input: 1rem` (`16px`) across all text-entry and select controls (removing sub-16px inline overrides), applied `touch-action: manipulation` while preserving intentional 2-finger pinch-zoom, removed default mobile tap-highlight flashes, added `:active` tactile press feedback, and scoped `:hover` styles to `@media (hover: hover) and (pointer: fine)`.
- **Activity Editor Horizontal Drift & Announce Modal Keyboard Overlap (`SchedulePanel.jsx`, `AnnounceModal.jsx`, `theme.css`):** Fixed iOS `<input type="time">` and modal grid horizontal overflow (`minmax(0, 1fr)`, `min-width: 0`, `overflow-x: hidden`), compacted `AnnounceModal` with top-placed textarea (`Enter` sends, `Shift+Enter` newline) and single-row swipeable quick chips on mobile (wrapping cleanly on desktop), and added `env(safe-area-inset-bottom)` padding on bottom sheets.

## [2.4.2] - 2026-12-20

### Added
- **macOS Native Voice Bridge (`server/tts.js`, `server/index.js`, `siriVoice.js`):** Added a zero-dependency, cross-platform-safe macOS `/usr/bin/say` bridge (`GET /api/tts/voices`, `GET /api/tts?voice=macos:...`, and `server:voices-list`) so downloaded macOS Enhanced/Premium Thai voices (e.g. `Kanya (Enhanced)`, `Narisa (Enhanced)`) work reliably across all browsers including Safari/WebKit, with strict allowlist validation, stdin text passing, AAC `.m4a` RAM caching, and zero-subprocess no-op on Windows/Linux.
- **Auto-Enhanced Priority, Grouped Voice Selector & Refresh Button (`SettingsPanel.jsx`, `useKaraokeSocket.js`, `TvPage.jsx`, `RemotePage.jsx`):** Auto mode automatically prefers installed macOS Enhanced/Premium Thai voices (with instant cross-OS fallback to native Web Speech API), groups voice options cleanly into macOS/Browser/Online sections while hiding duplicate Compact entries, and adds a Host-authorized **"รีเฟรชเสียง"** (`tts:refresh-voices` / `tv:refresh-voices`) refresh control.

### Fixed
- **Browser Voice Label Disambiguation & Linux eSpeak Flag Relay (`server/index.js`, `siriVoice.js`):** Preserved `isRobotic` when relaying `tv:voices` → `tv:voices-list` (fixing Linux Firefox eSpeak labels/warnings on Mobile Host) and disambiguated browser `.enhanced.`/`.premium.` voice labels when voice names collide.

## [2.4.1] - 2026-12-20

### Added
- **Non-Localhost `/tv` Host PIN Unlock (`useKaraokeSocket.js`, `TvPage.jsx`):** Added a `ปลดล็อก Host` button on `TvDock` (shown only after `sessionInfoLoaded` confirms `!isLocalHost && pinEnabled`, ensuring zero lock-button flash on macOS/Windows `localhost`), a centered Host PIN modal (with `Esc` support), an inline unlock banner in the Queue drawer, and locked-state guards on Host controls and keyboard shortcuts (`Space`, `N`, `←`, `→`).
- **Server-Side Thai TTS Fallback (`server/tts.js`, `server/index.js`, `tests/tts.test.js`):** Added `GET /api/tts?lang=th&text=...` using Node 24 native `fetch` (zero new npm dependencies), 30-minute LRU/TTL RAM cache (max 200 entries), 512 KB cap, and 60 req/min/IP rate limiting.
- **Personal-Use Disclaimer (`README.md`):** Added a clear Disclaimer covering no YouTube/Google affiliation, Official IFrame Player usage (no video downloads, no ad-blocking, no cookie/password access), personal/non-commercial use, `localhost` & `YOUTUBE_API_KEY` recommendations, and AS-IS MIT terms.

### Fixed
- **Linux Firefox eSpeak-NG Voice Spam & Unintelligible Thai TTS (`siriVoice.js`, `SettingsPanel.jsx`, `tests/voice.test.js`):** Filtered out `Thai+*` eSpeak-NG variants, labeled remaining robotic eSpeak voices accurately instead of `(ออนไลน์)`, added an explicit `เสียงไทยออนไลน์ผ่านเซิร์ฟเวอร์` option, and auto-switched to `/api/tts` only when loaded browser voices contain zero natural Thai voices (keeping macOS/Windows native Web Speech API 100% untouched).
- **YouTube Embed Error Diagnostics & Secure Context Docs (`client/index.html`, `TvPage.jsx`, `README.md`, `linux/README.md`):** Added explicit `<meta name="referrer" content="strict-origin-when-cross-origin" />`, displayed actual YouTube error codes (`Error 150` / `Error 5` / `Error 100`), added a `ลองเล่นใหม่` retry button for `Error 5`, and documented Secure Context (`localhost` / HTTPS `tailscale serve` / SSH Tunnel) guidance vs raw-IP/HTTP instability.

## [2.4.0] - 2026-12-20

### Added
- **Standalone Linux Desktop Controller App (`linux/`):** Self-contained C# / Avalonia UI (`11.2.5`, `.NET 8`, `linux-x64`) `party-karaoke` controller with embedded `Noto Sans Thai` (SIL OFL) + `Inter` fonts, bundled standalone Node.js `v24.24.0` (SHA-256 verified), `systemd-inhibit` sleep inhibitor, Chromium Kiosk + `xdg-open` launcher, Avalonia `TrayIcon`, XDG config (`0600`) & data persistence, `.deb` + portable `.tar.gz` + `SHA256SUMS-linux.txt` packaging, 20 xUnit + Headless Skia visual tests, and `build-linux` CI/Release integration.
- **Docker Support (`Dockerfile`, `.dockerignore`, `docker-compose.yml`):** Multi-stage `node:24-alpine` container image running as non-root `node` user with `/data` volume persistence and `/api/controller/status` `HEALTHCHECK`.
- **MIT License & Third-Party Notices (`LICENSE`, `THIRD_PARTY_NOTICES.md`):** Licensed under MIT (`Copyright (c) 2026 SurakTH`) with `"license": "MIT"` declared in `package.json` and `client/package.json`. Bundled `LICENSE`, `THIRD_PARTY_NOTICES.md`, `OFL-NotoSansThai.txt` (Linux), and `NODE-LICENSE` into macOS, Windows, and Linux release packages.
- **Manual 3-OS & Docker Dry-Run Build Workflow (`.github/workflows/build-check.yml`):** Added `workflow_dispatch` workflow to verify macOS `.app`, Windows `.exe`, Linux `.deb`/`.tar.gz`, and Docker image builds (including bundled license checks) without slowing normal CI or publishing a release.

### Changed
- **GitHub Actions Modernization (`.github/workflows/ci.yml`, `.github/workflows/release.yml`, `.github/workflows/build-check.yml`):** Upgraded macOS runners from `macos-15` to `macos-26` and migrated core actions (`checkout@v6`, `setup-node@v6`, `setup-dotnet@v6`, `upload-artifact@v6`, `download-artifact@v7`) to native Node 24.
- **Documentation (`README.md`, `linux/README.md`, `docs/user-guide.md`, `AGENTS.md`, `CONTRIBUTING.md`):** Documented Trusted Network usage, Desktop GUI vs Headless Linux Server / Docker, Browser Session / YouTube Premium behavior, `linux/` boundaries, and license hygiene rules.

## [2.3.2] - 2026-12-17

### Changed
- **Node.js 24 LTS Standardization (`.github/workflows/ci.yml`, `.github/workflows/release.yml`, `macos/scripts/build-macos.sh`, `windows/scripts/build-windows.ps1`):** Upgraded GitHub Actions CI/Release pipelines and bundled desktop Node.js runtimes (macOS `.dmg` default standalone `v24.24.0` and Windows `.zip` `node.exe`) from Node 22 to Node 24 LTS, and logged the bundled Windows `node.exe` version during builds.
- **Minimum Node.js `>=22.0.0` & Launcher Warnings (`package.json`, `client/package.json`, `start-karaoke.*`, `Start Karaoke.command`, `README.md`, `macos/README.md`):** Declared `"engines": { "node": ">=22.0.0" }` in both package manifests, added non-blocking warnings to cross-platform launcher scripts when running on Node `< 22`, and updated documentation that previously referenced EOL Node 20+.

## [2.3.1] - 2026-12-16

### Fixed
- **TV Popup & Siri TTS Interruption Lifecycle (`TvPage.jsx`, `TvSpinWheelOverlay.jsx`, `siriVoice.js`):** Fixed song pop-ups (Karaoke & Live), Host Megaphone announcements, Welcome Splash (`activityPausedForSiri`), and Spin Wheel auto-close getting stuck permanently with ducked/paused audio when interrupted by 5min/1min warnings, 10s countdowns, or other TTS announcements. Added `onCancel` dismissal handling, 25s hard safety fallback timers, Welcome Splash close (`X`/`Esc`) escape hatch, `TvSpinWheelOverlay` Siri Voice Studio sync, and fixed `chunkWatchdog` default-voice retry self-cancellation.
- **Activity Schedule Reliability (`server/scheduler.js`, `server/index.js`, `SchedulePanel.jsx`, `TvPage.jsx`, `RemotePage.jsx`):**
  - Enabled `ลองแสดง` (`manual_slot`) preview even when auto-schedule is disabled (and auto-cleared preview when enabling auto-schedule), with always-visible `"กลับสู่เวลาปกติ"` controls.
  - Suppressed intrusive fullscreen 10s countdown fireworks/voice over active lyrics in `finish_song` mode, zeroed `remainingSeconds`/`warningLevel` during `waitingForSongEnd`, fixed Host `skip` during `waitingForSongEnd` to transition immediately, and prevented paused songs from blocking `finish_song` overnight.
  - Preserved active `+5 นาที` extension when saving edits to other slots, handled overshoot on extend during `waitingForSongEnd` (capped at 240m), cleaned up dangling overrides on slot deletion, and blocked `hold` when schedule is disabled.
  - Added slot time-overlap detection warnings (`findOverlappingSlots`), YouTube URL validation on `youtube_live` save, confirmation before deleting slots with queued songs, and hid stale karaoke controls/Up Next banner during `custom_screen` / `waitingForSongEnd`.
- **Media, Socket & Mobile UI Resilience (`server/index.js`, `server/youtube.js`, `YouTubeStage.jsx`, `useKaraokeSocket.js`, `SettingsPanel.jsx`, `RemotePage.jsx`, `SongSearchBox.jsx`):** Reset caption tracks on immediate `queue:add`/`queue:add-batch` and video switches, fixed `tv:song-error` title in `youtube_live`, guarded stale `tv:song-ended` on empty stage, bounds-checked `decodeHtmlEntities` code points, added 8s timeout & connection check to `emitAck`, validated trimmed PIN before updating, and aligned Mobile History `"ร้องอีก"` duplicate check + Siri note reset.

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
