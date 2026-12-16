# 🏗️ สถาปัตยกรรมระบบ & คู่มือนักพัฒนา (Architecture)

เอกสารนี้อธิบายโครงสร้างโค้ด, REST API, Socket.IO Events และกลไกการทำงานหลักของ **Party Karaoke & Auto-Schedule TV** (สาขาปัจจุบัน `feat/party-v2-ux`)

---

## 1. ภาพรวมสถาปัตยกรรม (System Architecture)

```mermaid
flowchart LR
  TV["📺 หน้าจอ TV (/tv)<br/>YouTubeStage + AudioEngine + Siri TTS + Fireworks + TvDock"] <-->|"Socket.IO + REST (:3456)"| SRV["⚙️ Express 5 + Socket.IO Server<br/>(server/index.js)"]
  MOB["📱 มือถือแขก & Host (/)<br/>ค้นหา + คิว 4 ทิศ + รีโมต CC + ปาร์ตี้"] <-->|"Socket.IO + REST (:3456)"| SRV
  SRV -->|"1s Authoritative Tick"| SCH["🕒 Scheduler<br/>(server/scheduler.js)"]
  SRV -->|"Atomic Write"| STORE["💾 StateStore<br/>(data/state.json)"]
  SRV -->|"Paced Scrape / oEmbed / API v3"| YT["▶️ YouTube Guard<br/>(server/youtube.js)"]
  SRV -->|"LAN + Tailscale IPv4"| NET["🌐 Network Detector<br/>(server/network.js)"]
```

---

## 2. โครงสร้างไฟล์ในโปรเจกต์

```text
karaoke/
├── Start Karaoke.command        # macOS double-click launcher + smart auto-rebuild
├── start-karaoke.bat            # Windows launcher
├── start-karaoke.sh             # Linux/macOS launcher + smart auto-rebuild
├── server/
│   ├── index.js                 # Express 5 + Socket.IO server, REST routes, auth, 1s scheduler loop, 3-error guard
│   ├── scheduler.js             # Pure time-range math, overnight party-day sorting (06:00..05:59), +5m extension
│   ├── store.js                 # StateStore (atomic temp-file + rename JSON persistence) & presets
│   ├── youtube.js               # Global Scrape Guard, Circuit Breaker, TTL cache, oEmbed-first & YOUTUBE_API_KEY
│   └── network.js               # Private LAN & Tailscale (100.64.0.0/10) IPv4 detection & URL builder
├── client/
│   ├── public/assets/           # Bespoke 16:9 New Year 2027 backdrop artwork
│   └── src/
│       ├── pages/
│       │   ├── TvPage.jsx       # /tv stage, audio unlock banner, popups, overlays, TvDock
│       │   └── RemotePage.jsx   # / mobile client & 4-tab Host control center
│       ├── components/
│       │   ├── ActivitySelector.jsx
│       │   ├── AnnounceModal.jsx
│       │   ├── CaptionMenuButton.jsx      # Floating CC track popover (TV + Mobile Host)
│       │   ├── CheerSheet.jsx             # Emoji reactions, SFX buttons & Polaroid photo sender
│       │   ├── FireworksCanvas.jsx        # Particle-capped (220) canvas fireworks
│       │   ├── PartyPhotoOverlay.jsx      # Bottom-left Polaroid overlay (6s)
│       │   ├── PartyReactionsOverlay.jsx  # Floating emoji & bottom-right SFX badge overlay
│       │   ├── PlaybackSeekControls.jsx   # Scrub bar, -10s/+10s, jump-to-minute, LIVE button
│       │   ├── QrCodeBox.jsx
│       │   ├── SchedulePanel.jsx
│       │   ├── SettingsPanel.jsx
│       │   ├── SongSearchBox.jsx          # Search, ?v=&list= safe URL parse, playlist import, Siri note
│       │   ├── SpinWheelPanel.jsx         # Host wheel builder, timer (0/5/10/20s) & remote close
│       │   ├── TvSpinWheelOverlay.jsx
│       │   ├── TvUpNextBanner.jsx         # Toggleable corner Up Next banner (20s before song end)
│       │   ├── TvWrappedOverlay.jsx
│       │   └── YouTubeStage.jsx           # Official IFrame API + 2-stage autoplay recovery + captions module
│       ├── hooks/
│       │   └── useKaraokeSocket.js        # Socket.IO state, progress, captionTracks, PIN auth
│       ├── utils/
│       │   ├── audioEngine.js             # Unified WebAudio context + DynamicsCompressorNode + unlock
│       │   ├── partySfx.js                # Synthesized SFX (applause, airhorn, firework, cheer, wheel tick)
│       │   ├── partyStats.js              # Party Wrapped statistics builder
│       │   ├── partyTime.js               # Overnight time helpers (shared with server logic)
│       │   └── siriVoice.js               # macOS-hardened chunked Thai TTS + watchdog + chime
│       └── styles/
│           └── theme.css                  # 3-theme design tokens (newyear / neon / birthday)
├── tests/
│   └── api.test.js              # Node native test runner (32 automated tests)
├── scripts/
│   ├── version-bump.mjs         # ซิงก์เลขเวอร์ชัน package.json + client/package.json
│   └── release-check.mjs        # ตรวจสอบเวอร์ชัน, CHANGELOG และรัน npm test ก่อน tag
├── macos/                       # Native SwiftUI macOS Controller App (ไม่ปนกับ Core)
│   ├── Package.swift            # SwiftPM package (PartyKaraokeCore / PartyKaraoke / PartyKaraokeTests)
│   ├── Sources/
│   │   ├── PartyKaraokeCore/    # Models, UpdateChecker
│   │   └── PartyKaraokeApp/     # ContentView, SettingsView, ServerManager, AppDelegate
│   ├── Tests/PartyKaraokeTests/ # XCTest suite (12 tests)
│   ├── Resources/Info.plist
│   └── scripts/                 # build-macos.sh + generate-icon.swift
├── windows/                     # Native WPF (.NET 8) Windows 11 Controller App (ไม่ปนกับ Core)
│   ├── src/PartyKaraokeController/
│   ├── tests/PartyKaraokeController.Tests/
│   └── scripts/                 # build-windows.ps1, generate-icon.ps1, installer.iss
└── docs/
    ├── screenshots/             # 7 sanitized real PNG screenshots
    ├── user-guide.md
    ├── networking-tailscale.md
    └── architecture.md
```

---

## 3. REST API Endpoints (`server/index.js`)

| Method | Path | คำอธิบาย |
| :--- | :--- | :--- |
| `GET` | `/api/state` | คืนค่า Public State ปัจจุบัน (คัด `hostPin` ออกเสมอ) |
| `GET` | `/api/controller/status` | สัญญามาตรฐานสำหรับ Desktop Controller (`schemaVersion: 1`, `appVersion`, `urls`, `summary`) + รองรับ `KARAOKE_DATA_DIR` / `DATA_FILE_PATH` |
| `GET` | `/api/search?q=...&karaoke=0\|1` | ค้นหาวิดีโอ YouTube ผ่าน Global Scrape Guard หรือ `YOUTUBE_API_KEY` (มี Per-IP Rate Limit `429`) |
| `POST` | `/api/resolve-url` | แปลงลิงก์/ID YouTube เป็น metadata วิดีโอ (เรียก `oEmbed` ก่อนเสมอ) |
| `POST` | `/api/resolve-playlist` | ดึงรายการวิดีโอจากลิงก์ YouTube Playlist (สูงสุด 25 เพลง, ปฏิเสธ `RD`/`WL`/`LL`) |
| `GET` | `/api/auth/status` | ตรวจว่าเครื่องที่เรียกเป็น `localhost` ที่ปลดล็อกอัตโนมัติหรือไม่ |
| `POST` | `/api/auth/verify-pin` | ตรวจสอบ Host PIN (มี Rate Limit 10 ครั้งผิด → HTTP `429`) |
| `POST` | `/api/upload-bg` | อัปโหลดรูปพื้นหลัง PNG/JPG/WebP (Base64 data URL ≤ 4 MB) สำหรับหน้าพักหรือ Custom Screen |
| `GET` | `/api/qr` | สร้าง QR Code PNG สำหรับ URL ปัจจุบัน |

---

## 4. Socket.IO Events

### Client → Server
| Event | สิทธิ์ | หน้าที่ |
| :--- | :--- | :--- |
| `tv:register` | TV | ลงทะเบียนหน้าจอ TV เพื่อรับผิดชอบ `tv:song-ended` และ `tv:progress` |
| `tv:toggle-qr` | TV | สลับเปิด/ปิด QR Code ลอยบนจอ TV |
| `tv:progress` | TV | รายงาน `{ videoId, currentTime, duration, isLiveStream }` เมื่อวินาทีเปลี่ยน |
| `tv:caption-tracks` | TV | รายงานแทร็กซับไตเติ้ลจริงของคลิป (`{ videoId, tracks, activeLang }`) ไปให้รีโมต Host |
| `tv:voices` | TV | รายงานรายชื่อเสียง TTS ภาษาไทยที่มีจริงบนเครื่องจอ TV (`{ voices }`) ไปยังรีโมต Host |
| `tv:song-ended` | TV | แจ้งเมื่อเพลงจบ (ตรวจ `songId` dedupe + `playbackNonce` กัน replay ซ้ำ) |
| `tv:song-error` | TV | บันทึก Error Code จาก YouTube IFrame (เช่น 101/150) และนับ 3-Error Auto-Skip Guard |
| `tv:test-countdown` | Host | สั่งทดสอบนับถอยหลัง 10 วินาทีกลางจอ TV |
| `tv:test-voice` | Host | สั่งจอ TV ทดสอบพูดเสียงสิริด้วยค่าปรับแต่งปัจจุบัน |
| `tv:announce` | Host | ส่งข้อความประกาศด่วน (`message`) ขึ้นจอ TV พร้อมหรี่เสียงเพลง + สิริอ่าน |
| `tv:spin-wheel` | Host | สุ่มผู้โชคดีจาก `items[]` ฝั่ง Server พร้อม `autoCloseSeconds` (`0\|5\|10\|20`) |
| `tv:close-spin-wheel` | Host | สั่งปิดหน้าต่างผลวงล้อสุ่มบนจอ TV จากมือถือทันที |
| `tv:show-wrapped` | Host | สั่งจอ TV แสดงหน้าสรุปสถิติปาร์ตี้คืนนี้ (`Party Wrapped`) |
| `party:react` | ทุกคน | ส่งอีโมจิเชียร์ (`🔥 👏 ❤️ 🎉 🎤`) และ/หรือเสียงเอฟเฟกต์ (`applause`, `airhorn`, `firework`, `cheer`) |
| `party:photo` | ทุกคน | ส่งรูปโพลารอยด์ย่อขนาดแล้ว (RAM-only, base64 ≤ 480 KB) ขึ้นมุมล่างซ้ายจอ TV |
| `history:clear` | Host | ล้างประวัติเพลงที่เล่นไปแล้วในคืนนี้ |
| `queue:add` | ทุกคน | เพิ่มเพลงเข้าคิว (`queueKey` ปัจจุบันหรือจองล่วงหน้าในกิจกรรมอื่น) |
| `queue:add-batch` | ทุกคน | เพิ่มเพลย์ลิสต์เข้าคิวทีเดียวสูงสุด 25 เพลง (`shuffle`, ไม่ขัดจังหวะเพลงจริง) |
| `queue:remove` | เจ้าของ / Host | ลบเพลง (แขกลบได้เฉพาะ `clientId` ตัวเอง) |
| `queue:reorder` | ทุกคน | ย้ายลำดับเพลงในคิว (`fromIndex`, `toIndex`, `queueKey`) |
| `queue:play-next` | ทุกคน | ดันเพลงขึ้นหัวคิว (`ลัดคิว`) |
| `queue:move-bottom` | ทุกคน | ย้ายเพลงไปท้ายคิว (`ท้ายคิว`) |
| `queue:clear` | Host | ล้างคิวใน `queueKey` ที่ระบุ |
| `player:command` | Host | `play`, `pause`, `skip`, `replay`, `volume`, `toggle-qr`, `seek-relative`, `seek-to`, `seek-live`, `captions` |
| `schedule:save` | Host | บันทึกและจัดเรียงตารางกิจกรรมตามเวลาปาร์ตี้ข้ามคืน (พร้อม bump `playbackNonce` เมื่อเปลี่ยนคลิปไลฟ์) |
| `schedule:toggle-enabled` | Host | เปิด/ปิดตารางกิจกรรมอัตโนมัติ |
| `schedule:extend` | Host | ต่อเวลาช่วงที่กำลังทำงานอยู่ (เช่น `+5 นาที`) |
| `schedule:override` | Host | `manual_slot` (ลองแสดง), `hold`, หรือ `next_slot` |
| `schedule:clear-override` | Host | กลับสู่เวลาปกติของตารางกิจกรรม |
| `schedule:load-preset` | Host | โหลด Preset (`newyear` หรือ `casual`) |
| `settings:update` | Host | อัปเดตชื่อห้อง, ธีมสี, โหมดเครือข่าย, PIN, พื้นหลัง, Auto-DJ, รีแอคชั่น และตั้งค่าเสียงสิริ |

### Server → Client
| Event | คำอธิบาย |
| :--- | :--- |
| `session:info` | แจ้งสถานะ `isLocal` เมื่อเชื่อมต่อ |
| `state:update` | ส่ง Public State ทั้งชุดเมื่อมีการเปลี่ยนแปลงคิว, ตาราง, หรือการตั้งค่า |
| `schedule:tick` | ส่งผลการประเมินเวลาทุก 1 วินาที (`remainingSeconds`, `warningLevel`, `nextTransitionTitle`, `waitingForSongEnd`) |
| `schedule:transition` | แจ้งเมื่อเปลี่ยนช่วงกิจกรรมจริง เพื่อแสดงหน้าต้อนรับ/ป๊อปอัป + เสียงสิริ |
| `player:progress` | ส่ง `{ videoId, currentTime, duration, isLiveStream }` ไปยังหน้าควบคุม (ไม่แตะ `state:update`) |
| `player:caption-tracks` | ส่ง `{ videoId, tracks, activeLang }` ไปอัปเดตปุ่ม Floating `CC` บนรีโมต Host |
| `tv:voices-list` | ส่งรายชื่อเสียง TTS ภาษาไทยของจอ TV ไปยังหน้าตั้งค่า Host |
| `player:seek` | ส่งคำสั่ง `{ nonce, type: 'relative' \| 'absolute' \| 'live', value, videoId }` ไปยัง `YouTubeStage` โดยไม่รีโหลดคลิป |
| `tv:error-notice` | แจ้งเตือนเมื่อเกิด Error จาก YouTube IFrame (รวมถึงสถานะ 3-Error Auto-Skip Guard) |
| `event:test-countdown` | สั่งจอ TV เริ่มการทดสอบนับถอยหลัง 10 วินาที |
| `event:test-voice` | สั่งจอ TV ทดสอบอ่านข้อความด้วยค่าเสียงสิริปัจจุบัน |
| `event:announce` | ส่งข้อความประกาศด่วนจาก Host (`{ id, message, at }`) ไปยังจอ TV |
| `event:reaction` | ส่งอีโมจิเชียร์และ/หรือเสียงเอฟเฟกต์ไปยังจอ TV |
| `event:spin-wheel` | ส่งผลสุ่มวงล้อ (`title`, `items`, `winnerIndex`, `winner`, `autoCloseSeconds`) ไปหมุนบนจอ TV |
| `event:close-spin-wheel` | สั่งปิดหน้าต่างผลวงล้อสุ่มบนจอ TV ทันที |
| `event:show-wrapped` | สั่งจอ TV เปิดหน้าสรุปสถิติปาร์ตี้คืนนี้ |
| `event:photo` | ส่งรูปโพลารอยด์ (`dataUrl`, `caption`, `senderName`) ไปแสดงมุมล่างซ้ายจอ TV (RAM-only) |

---

## 5. กลไกสำคัญในระบบ

- **Overnight Party-Day Ordering (`06:00–05:59`):** `getPartyOrderSeconds()` แปลงเวลา `06:00–23:59` เป็นวินาทีช่วงแรก และ `00:00–05:59` ต่อเนื่องไปหลัง `23:59` ทำให้การเรียงกิจกรรม, การซ่อนกิจกรรมที่ผ่านแล้วใน `ActivitySelector`, และการนับถอยหลังเป้าหมาย `00:00` ทำงานต่อเนื่องไม่มีอาการตีกลับตอน `23:59:59 → 00:00:00 → 00:00:01`
- **Safe `+5 นาที` Extension:** `computeScheduleState()` ตรวจว่าเวลาจบใหม่หลังต่อเวลา (`effectiveEndSec`) ไปตกอยู่ในช่วงกิจกรรมถัดไปหรือไม่ เพื่อให้ `nextSlot` และ `nextTransitionTitle` ชี้ไปยังกิจกรรมถัดไปที่แท้จริงเสมอ
- **Global Scrape Guard & Circuit Breaker (`youtube.js`):** บังคับ Serialized Pacing `1.2s`, สูงสุด `18 scrapes/min`, `maxPending = 4`, Timeout `8s`, TTL Cache `30–60m` (500 รายการ), `oEmbed`-first, และ Circuit Breaker `60–180s` พร้อมรองรับ `YOUTUBE_API_KEY`
- **Unified WebAudio & Hardened Thai Siri (`audioEngine.js`, `partySfx.js`, `siriVoice.js`):** รวม WebAudio ไว้ที่ Shared `AudioContext` + `DynamicsCompressorNode` ให้เสียง SFX ชัดและดังเท่ากัน, ให้ `siriVoice.js` เลือกเสียง `localService` เป็นหลักพร้อม `120ms` cancel gap + 4s keep-alive `resume()` + `1.8s` watchdog + anti-collision ระหว่าง countdown กับ popup
- **2-Stage YouTube Auto-Play Recovery & 3-Error Guard (`YouTubeStage.jsx`, `server/index.js`):** กู้คืนการเล่นอัตโนมัติที่ `1.5s` (unmuted) และ `3.5s` (muted fallback เมื่อถูกเบราว์เซอร์บล็อก) และหยุด Auto-Skip หลังคลิปพังติดกัน 3 เพลง
- **Official IFrame `captions` Module (`CaptionMenuButton.jsx`, `YouTubeStage.jsx`):** เรียก `loadModule('captions')`, `getOption('captions', 'tracklist')`, และ `setOption('captions', 'track', ...)` เพื่อสลับซับไตเติ้ลสด ๆ โดยไม่รีโหลดคลิปและไม่ Scrape เพิ่ม
- **Overlay Spatial Separation & Theme Tokens (`theme.css`):** แยกรูปโพลารอยด์ไว้มุมล่างซ้าย (`PartyPhotoOverlay`), แยกป้าย SFX และอีโมจิไว้มุมล่างขวา (`PartyReactionsOverlay`), จำกัดอนุภาคพลุ `220` ชิ้น (`FireworksCanvas`), และซิงก์ 3 ธีม (`newyear`, `neon`, `birthday`) ผ่าน CSS Variables ทั้ง TV และมือถือ

---

## 6. การพัฒนาและทดสอบ (Development & Testing)

```bash
npm run dev:server   # รันฝั่ง Backend พร้อม watch mode
npm run dev:client   # รัน Vite dev server
npm test             # รันชุดทดสอบ Node test runner (25 tests ใน tests/party.test.js)
npm run build        # Build หน้าเว็บ Production ไปที่ client/dist/
```
