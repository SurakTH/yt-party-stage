# AGENTS.md — Repository Rules for AI Coding Agents

Follow these rules strictly whenever working in this repository:

1. **Branch Discipline:** Never commit work-in-progress directly to `main`. Create or use a `feat/*` or `fix/*` branch, and only merge/tag after verification passes.
2. **Core vs. `macos/`, `windows/` & `linux/` Boundary:**
   - `server/`, `client/`, `tests/`, `start-karaoke.*`, and `Start Karaoke.command` MUST remain 100% cross-platform (macOS, Windows, Linux).
   - NEVER add OS-specific npm dependencies (macOS-only, Windows-only, or Linux-only) to root `package.json` or `client/package.json`.
   - Keep all macOS native SwiftUI app source, `Info.plist`, and macOS packaging scripts strictly inside `macos/`.
   - Keep all Windows native WPF/C# app source, `.sln`/`.csproj`, and Windows packaging scripts strictly inside `windows/`.
   - Keep all Linux native Avalonia/C# app source, `.sln`/`.csproj`, packaging, and bundled fonts strictly inside `linux/`.
3. **Controller Contract Protection:**
   - `GET /api/controller/status` (`schemaVersion: 1`) is the stable contract between the Core Engine and desktop controllers.
   - NEVER remove or rename existing keys in `GET /api/controller/status` without bumping `schemaVersion`. Additive fields are safe.
4. **Version Sync & Release Hygiene:**
   - `package.json` and `client/package.json` MUST always share the exact same `"version"` string.
   - Use `npm run version:bump -- X.Y.Z` to update versions, update `CHANGELOG.md` with `## [X.Y.Z]`, and run `npm run release:check` before tagging `vX.Y.Z`.
5. **Verification Requirements:**
   - Always run `npm test` after modifying `server/` or `tests/`.
   - On macOS, run `npm run build:mac:app` (or `npm run build:mac`) after modifying `macos/`.
   - On Windows, run `dotnet test windows/PartyKaraokeController.sln -c Release` and `npm run build:win:app` (or `npm run build:win`) after modifying `windows/`.
   - On Linux, run `dotnet test linux/PartyKaraokeController.sln -c Release` and `npm run build:linux:app` (or `npm run build:linux`) after modifying `linux/`.
   - Never commit `dist-macos/`, `macos/build/`, `dist-windows/`, `windows/build/`, `dist-linux/`, `linux/build/`, `client/dist/`, or `data/`.
6. **License Hygiene:**
   - Whenever adding, removing, or changing a bundled runtime, native library, font, or major production dependency, update `THIRD_PARTY_NOTICES.md`.
