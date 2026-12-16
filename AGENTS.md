# AGENTS.md — Repository Rules for AI Coding Agents

Follow these rules strictly whenever working in this repository:

1. **Branch Discipline:** Never commit work-in-progress directly to `main`. Create or use a `feat/*` or `fix/*` branch, and only merge/tag after verification passes.
2. **Core vs. `macos/` Boundary:**
   - `server/`, `client/`, `tests/`, `start-karaoke.*`, and `Start Karaoke.command` MUST remain 100% cross-platform (macOS, Windows, Linux).
   - NEVER add macOS-only npm dependencies to root `package.json` or `client/package.json`.
   - Keep all macOS native SwiftUI app source, `Info.plist`, and macOS packaging scripts strictly inside `macos/`.
3. **Controller Contract Protection:**
   - `GET /api/controller/status` (`schemaVersion: 1`) is the stable contract between the Core Engine and desktop controllers.
   - NEVER remove or rename existing keys in `GET /api/controller/status` without bumping `schemaVersion`. Additive fields are safe.
4. **Version Sync & Release Hygiene:**
   - `package.json` and `client/package.json` MUST always share the exact same `"version"` string.
   - Use `npm run version:bump -- X.Y.Z` to update versions, update `CHANGELOG.md` with `## [X.Y.Z]`, and run `npm run release:check` before tagging `vX.Y.Z`.
5. **Verification Requirements:**
   - Always run `npm test` after modifying `server/` or `tests/`.
   - On macOS, run `npm run build:mac:app` (or `npm run build:mac`) after modifying `macos/`.
   - Never commit `dist-macos/`, `macos/build/`, `client/dist/`, or `data/`.
