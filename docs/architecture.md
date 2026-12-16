# 🏗️ สถาปัตยกรรมระบบ & คู่มือนักพัฒนา (Architecture)

เอกสารนี้อธิบายโครงสร้างโค้ด, REST API, Socket.IO Events และกลไกการทำงานหลักของ **Party Karaoke & Auto-Schedule TV**

---

## 1. ภาพรวมสถาปัตยกรรม (System Architecture)

```mermaid
flowchart LR
  TV["📺 หน้าจอ TV (/tv)<br/>YouTubeStage + Siri TTS + Fireworks + TvDock"] <-->|"Socket.IO + REST (:3456)"| SRV["⚙️ Express 5 + Socket.IO Server<br/>(server/index.js)"]
  MOB["📱 มือถือแขก & Host (/)<br/>ค้นหา + คิว 4 ทิศ + รีโมต Host"] <-->|"Socket.IO + REST (:3456)"| SRV
  SRV -->|"1s Authoritative Tick"| SCH["🕒 Scheduler<br/>(server/scheduler.js)"]
  SRV -->|"Atomic Write"| STORE["💾 StateStore<br/>(data/state.json)"]
  SRV -->|"Search & oEmbed"| YT["▶️ YouTube (yt-search / oEmbed)"]
  SRV -->|"LAN + Tailscale IPv4"| NET["🌐 Network Detector<br/>(server/network.js)"]
```

---

## 2. โครงสร้างไฟล์ในโปรเจกต์

```text
karaoke/
├── server/
│   ├── index.js          # Express 5 + Socket.IO server, REST routes, auth, 1s scheduler loop
│   ├── scheduler.js      # Pure time-range math, overnight party-day sorting (06:00..05:59), +5m extension
│   ├── store.js          # StateStore (atomic temp-file + rename JSON persistence) & presets
│   ├── youtube.js        # yt-search wrapper, URL parser, oEmbed metadata fallback
│   └── network.js        # Private LAN & Tailscale (100.64.0.0/10) IPv4 detection & URL builder
├── client/
│   ├── public/assets/    # Bespoke 16:9 New Year 2027 backdrop artwork
│   └── src/
│       ├── pages/        # TvPage.jsx (/tv), RemotePage.jsx (/)
│       ├── components/   # YouTubeStage, PlaybackSeekControls, SongSearchBox, SchedulePanel,
│       │                 # SettingsPanel, ActivitySelector, FireworksCanvas, QrCodeBox
│       ├── hooks/        # useKaraokeSocket.js (Socket.IO state, progress/seek, PIN auth)
│       ├── utils/        # siriVoice.js (chunked Thai TTS + WebAudio chimes), partyTime.js
│       └── styles/       # theme.css (Midnight Champagne & Fireworks design tokens)
├── tests/                # Node native test runner (api, scheduler, youtube, network, voice)
└── docs/                 # User guide, networking guide, architecture & SVG UI previews
```

---

## 3. REST API Endpoints (`server/index.js`)

| Method | Path | คำอธิบาย |
| :--- | :--- | :--- |
| `GET` | `/api/state` | คืนค่า Public State ปัจจุบัน (คัด `hostPin` ออกเสมอ) |
| `GET` | `/api/search?q=...&karaoke=0\|1` | ค้นหาวิดีโอ YouTube ผ่าน `yt-search` (ค่าเริ่มต้นค้นหาทั้งหมด) |
| `POST` | `/api/resolve-url` | แปลงลิงก์/ID YouTube เป็น metadata วิดีโอ (รองรับ oEmbed fallback) |
| `POST` | `/api/resolve-playlist` | ดึงรายการวิดีโอจากลิงก์ YouTube Playlist (สูงสุด 25 เพลง, ไม่รวม RD mix) |
| `GET` | `/api/auth/status` | ตรวจว่าเครื่องที่เรียกเป็น `localhost` ที่ปลดล็อกอัตโนมัติหรือไม่ |
| `POST` | `/api/auth/verify-pin` | ตรวจสอบ Host PIN (มี Rate Limit 10 ครั้งผิด → HTTP `429`) |
| `POST` | `/api/upload-bg` | อัปโหลดรูปพื้นหลัง PNG/JPG/WebP (Base64 data URL ≤ 5 MB) สำหรับหน้าพักหรือ Custom Screen |
| `GET` | `/api/qr` | สร้าง QR Code PNG สำหรับ URL ปัจจุบัน |

---

## 4. Socket.IO Events

### Client → Server
| Event | สิทธิ์ | หน้าที่ |
| :--- | :--- | :--- |
| `tv:register` | TV | ลงทะเบียนหน้าจอ TV เพื่อรับผิดชอบ `tv:song-ended` และ `tv:progress` |
| `tv:toggle-qr` | TV | สลับเปิด/ปิด QR Code ลอยบนจอ TV |
| `tv:progress` | TV | รายงาน `{ videoId, currentTime, duration, isLiveStream }` เมื่อวินาทีเปลี่ยน |
| `tv:song-ended` | TV | แจ้งเมื่อเพลงจบ (ปลดล็อก `waitingForSongEnd` หรือดันเพลงถัดไปในคิว) |
| `tv:song-error` | TV | บันทึก Error Code จาก YouTube IFrame (เช่น Error 101/150) |
| `tv:test-countdown` | Host | สั่งทดสอบนับถอยหลัง 10 วินาทีกลางจอ TV |
| `tv:announce` | Host | ส่งข้อความประกาศด่วน (`message`) ขึ้นจอ TV พร้อมหรี่เสียงเพลง + สิริอ่าน |
| `tv:spin-wheel` | Host | สุ่มผู้โชคดีจาก `items[]` ฝั่ง Server แล้วส่ง `event:spin-wheel` ไปจอ TV |
| `tv:show-wrapped` | Host | สั่งจอ TV แสดงหน้าสรุปสถิติปาร์ตี้คืนนี้ (`Party Wrapped`) |
| `party:react` | ทุกคน | ส่งอีโมจิเชียร์ (`🔥 👏 ❤️ 🎉 🎤`) และ/หรือเสียงเอฟเฟกต์ (`applause`, `airhorn`, `firework`, `cheer`) |
| `party:photo` | ทุกคน | ส่งรูปโพลารอยด์ย่อขนาดแล้ว (base64 ≤ 480KB) ขึ้นมุมล่างขวาจอ TV |
| `history:clear` | Host | ล้างประวัติเพลงที่เล่นไปแล้วในคืนนี้ |
| `queue:add` | ทุกคน | เพิ่มเพลงเข้าคิว (`queueKey` ปัจจุบันหรือจองล่วงหน้าในกิจกรรมอื่น) |
| `queue:add-batch` | ทุกคน | เพิ่มเพลย์ลิสต์เข้าคิวทีเดียวสูงสุด 25 เพลง (`shuffle`, ไม่ขัดจังหวะเพลงจริง) |
| `queue:remove` | เจ้าของ / Host | ลบเพลง (แขกลบได้เฉพาะ `clientId` ตัวเอง) |
| `queue:reorder` | ทุกคน | ย้ายลำดับเพลงในคิว (`fromIndex`, `toIndex`, `queueKey`) |
| `queue:play-next` | ทุกคน | ดันเพลงขึ้นหัวคิว (`ลัดคิว`) |
| `queue:move-bottom` | ทุกคน | ย้ายเพลงไปท้ายคิว (`ท้ายคิว`) |
| `queue:clear` | Host | ล้างคิวใน `queueKey` ที่ระบุ |
| `player:command` | Host | `play`, `pause`, `skip`, `replay`, `volume`, `toggle-qr`, `seek-relative`, `seek-to`, `seek-live` |
| `schedule:save` | Host | บันทึกและจัดเรียงตารางกิจกรรมตามเวลาปาร์ตี้ข้ามคืน |
| `schedule:toggle-enabled` | Host | เปิด/ปิดตารางกิจกรรมอัตโนมัติ |
| `schedule:extend` | Host | ต่อเวลาช่วงที่กำลังทำงานอยู่ (เช่น `+5 นาที`) |
| `schedule:override` | Host | `manual_slot` (ลองแสดง), `hold`, หรือ `next_slot` |
| `schedule:clear-override` | Host | กลับสู่เวลาปกติของตารางกิจกรรม |
| `schedule:load-preset` | Host | โหลด Preset (`newyear` หรือ `casual`) |
| `settings:update` | Host | อัปเดตชื่อห้อง, โหมดเครือข่าย, PIN, พื้นหลัง, และตั้งค่าเสียงสิริ |

### Server → Client
| Event | คำอธิบาย |
| :--- | :--- |
| `session:info` | แจ้งสถานะ `isLocal` เมื่อเชื่อมต่อ |
| `state:update` | ส่ง Public State ทั้งชุดเมื่อมีการเปลี่ยนแปลงคิว, ตาราง, หรือการตั้งค่า |
| `schedule:tick` | ส่งผลการประเมินเวลาทุก 1 วินาที (`remainingSeconds`, `warningLevel`, `nextTransitionTitle`, `waitingForSongEnd`) |
| `schedule:transition` | แจ้งเมื่อเปลี่ยนช่วงกิจกรรมจริง เพื่อแสดงหน้าต้อนรับ/ป๊อปอัป + เสียงสิริ |
| `player:progress` | ส่ง `{ videoId, currentTime, duration, isLiveStream }` ไปยังหน้าควบคุม (ไม่แตะ `state:update`) |
| `player:seek` | ส่งคำสั่ง `{ nonce, type: 'relative' \| 'absolute' \| 'live', value, videoId }` ไปยัง `YouTubeStage` โดยไม่รีโหลดคลิป |
| `event:test-countdown` | สั่งจอ TV เริ่มการทดสอบนับถอยหลัง 10 วินาที |
| `event:announce` | ส่งข้อความประกาศด่วนจาก Host (`{ id, message, at }`) ไปยังจอ TV |
| `event:reaction` | ส่งอีโมจิเชียร์และ/หรือเสียงเอฟเฟกต์ไปยังจอ TV |
| `event:spin-wheel` | ส่งผลสุ่มวงล้อ (`title`, `items`, `winnerIndex`, `winner`) ไปหมุนบนจอ TV |
| `event:show-wrapped` | สั่งจอ TV เปิดหน้าสรุปสถิติปาร์ตี้คืนนี้ |
| `event:photo` | ส่งรูปโพลารอยด์ (`dataUrl`, `caption`, `senderName`) ไปแสดงมุมล่างขวาจอ TV |

---

## 5. กลไกสำคัญในระบบ

- **Overnight Party-Day Ordering (`06:00–05:59`):** `getPartyOrderSeconds()` แปลงเวลา `06:00–23:59` เป็นวินาทีช่วงแรก และ `00:00–05:59` ต่อเนื่องไปหลัง `23:59` ทำให้การเรียงกิจกรรม, การซ่อนกิจกรรมที่ผ่านแล้วใน `ActivitySelector`, และการนับถอยหลังเป้าหมาย `00:00` ทำงานต่อเนื่องไม่มีอาการตีกลับตอน `23:59:59 → 00:00:00 → 00:00:01`
- **Safe `+5 นาที` Extension:** `computeScheduleState()` ตรวจว่าเวลาจบใหม่หลังต่อเวลา (`effectiveEndSec`) ไปตกอยู่ในช่วงกิจกรรมถัดไปหรือไม่ เพื่อให้ `nextSlot` และ `nextTransitionTitle` ชี้ไปยังกิจกรรมถัดไปที่แท้จริงเสมอ
- **Chunked Thai Speech (`siriVoice.js`):** `sanitizeSpeechText()` ล้างอีโมจิ/URL/อักขระพิเศษ แล้ว `splitSpeechChunks()` หั่นข้อความยาวเป็นท่อนไม่เกิน 85 ตัวอักษรโดยไม่ตัดหน้าสระ/วรรณยุกต์ไทย พร้อม retry ด้วยเสียงระบบอัตโนมัติ

---

## 6. การพัฒนาและทดสอบ (Development & Testing)

```bash
npm run dev:server   # รันฝั่ง Backend พร้อม watch mode
npm run dev:client   # รัน Vite dev server
npm test             # รันชุดทดสอบ Node test runner (tests/*.test.js)
npm run build        # Build หน้าเว็บ Production ไปที่ client/dist/
```
