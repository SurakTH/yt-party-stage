# 🌐 คู่มือเครือข่าย ความปลอดภัย และการป้องกัน YouTube บล็อก

โปรแกรมนี้ถูกออกแบบให้ทำงานแบบ **Local-First 100%** โดย **ไม่เปิดพอร์ตออกอินเทอร์เน็ตสาธารณะ** และ **ไม่ใช้ Public Tunnel** (เช่น Cloudflare Tunnel / ngrok) เพื่อป้องกันคนแปลกหน้าจากภายนอกเข้ามาป่วนคิวเพลงหรือควบคุมหน้าจอทีวีในงานปาร์ตี้

---

## 1. โหมดการเชื่อมต่อที่มีให้เลือก

ระบบตรวจจับ IP จาก Network Interfaces ของเครื่องให้อัตโนมัติผ่าน [server/network.js](../server/network.js):

1. **Wi-Fi ในบ้าน / วง LAN เดียวกัน (ค่าเริ่มต้น):**
   - ตรวจจับ Private IPv4 (RFC 1918: `192.168.x.x`, `10.x.x.x`, `172.16–31.x.x`) โดยจัดลำดับให้พอร์ต Wi-Fi/Ethernet หลัก (`en0`, `wlan`, `Wi-Fi`) มาก่อน
   - เพื่อนในบ้านที่ต่อ Wi-Fi เดียวกัน (ทั้ง **iPhone Safari** และ **Android Chrome**) สามารถสแกน QR Code แล้วเข้า `http://<LAN-IP>:3456` ได้ทันที
2. **Tailscale (เข้าผ่าน 4G/5G แบบส่วนตัว):**
   - ตรวจจับ Tailscale CGNAT IPv4 (`100.64.0.0/10`) อัตโนมัติเมื่อเปิดแอป Tailscale บนเครื่อง Host
   - เข้าเมนู **`ตั้งค่า & สิริ`** บนจอ TV หรือแท็บ `คุมงาน Host` → `ตั้งค่า` → `เครือข่าย LAN / Tailscale & รหัส PIN` บนมือถือ แล้วเลือกโหมดลิงก์เป็น **Tailscale** เพื่อเปลี่ยน QR Code บนจอทีวีให้ชี้ไปที่ `http://100.x.y.z:3456`
   - ใช้ได้เฉพาะเครื่อง/มือถือที่อยู่ใน Tailnet เดียวกัน (หรือแชร์ Node ให้เพื่อนใน Tailscale)
3. **Custom Host / MagicDNS:**
   - สามารถกรอกชื่อเครื่อง MagicDNS (เช่น `http://macbook.tail1234.ts.net:3456` หรือ `macbook.tail1234.ts.net`) ในช่อง **Custom Host** เพื่อสร้าง QR Code ด้วยชื่อที่จำง่าย

---

## 2. การตั้งค่า Tailscale สำหรับปาร์ตี้ (แนะนำเมื่อ Wi-Fi ไม่พอหรือเพื่อนใช้ 4G/5G)

1. ติดตั้งและเปิดแอป **Tailscale** บนเครื่องที่ต่อทีวี (Mac / Windows / Linux)
2. ให้เพื่อนที่ต้องการเข้าคิวผ่าน 4G/5G ติดตั้ง **Tailscale** บนมือถือ (iOS / Android) แล้ว Join เข้า Tailnet หรือรับ Share Node จาก Host
3. ในเว็บแอป กดเปิด **ตั้งค่า** → สลับโหมดลิงก์เป็น **Tailscale (4G/5G ส่วนตัว)**
4. กดแสดง QR Code บนจอทีวี เพื่อนสแกนเข้าได้ทันทีโดยไม่ต้องเปิด Router Port Forwarding

---

## 3. สคริปต์เปิดใช้งานอัจฉริยะ (`Start Karaoke.command` / `start-karaoke.sh`)

- ทั้ง `Start Karaoke.command` (macOS) และ `start-karaoke.sh` (Linux/macOS) จะ:
  1. ตรวจสอบและติดตั้ง dependencies ให้อัตโนมัติในครั้งแรก
  2. **Smart Auto-Rebuild:** เปรียบเทียบเวลาแก้ไขของ `client/src/` และ `client/package.json` กับ `client/dist/index.html` — หากคุณอัปเดตโค้ดใหม่ (เช่น หลัง `git pull`) สคริปต์จะ Build หน้าเว็บใหม่ให้อัตโนมัติก่อนเปิดเซิร์ฟเวอร์ทันที
  3. เปิดเซิร์ฟเวอร์พอร์ต `3456` และเปิดหน้าจอ `/tv`

---

## 4. มาตรการป้องกัน YouTube บล็อกสำหรับปาร์ตี้ยาวหลายชั่วโมง (Anti-Ban)

การเปิดปาร์ตี้หลายชั่วโมงมีโอกาสเจอ YouTube จำกัดการค้นหาชั่วคราวหากยิง Request ถี่เกินไป ระบบจึงมีกลไกป้องกันหลายชั้นใน [server/youtube.js](../server/youtube.js) และ [server/index.js](../server/index.js):

| กลไก | รายละเอียดการทำงาน |
| :--- | :--- |
| **Official IFrame Player API + `oEmbed`-first** | การเล่นวิดีโอและควบคุมซับไตเติ้ล (`captions` module) ใช้ Official YouTube IFrame API ทั้งหมด ส่วนการดึงชื่อคลิปจากลิงก์จะเรียก `youtube.com/oembed` ก่อนเสมอเพื่อลดการ Scrape |
| **Global Serialized Scrape Guard** | บังคับคิว Scrape แบบเรียงคิวทีละงาน เว้นระยะขั้นต่ำ **`1.2 วินาที`**, จำกัดไม่เกิน **`18 scrapes/นาที`**, คิวรอสูงสุด **`maxPending = 4`**, และ Timeout `8 วินาที` |
| **Circuit Breaker (`60–180 วินาที`)** | หากตรวจพบสัญญาณถูกจำกัด (`429`, captcha, consent) ระบบจะพักการ Scrape ชั่วคราว `60 → 120 → 180 วินาที` พร้อมแจ้งเตือนเป็นมิตร (โดยแยกแยะ Playlist ส่วนตัว/ไม่พบ `404` ไม่ให้ไปทริก Circuit Breaker ผิดพลาด) |
| **In-Memory TTL Cache (สูงสุด 500 รายการ)** | แคชผลค้นหา **`30 นาที`** และแคชผลแปลง URL / Playlist **`60 นาที`** เพื่อไม่ยิงซ้ำเมื่อมีคนค้นหาเพลงเดิม |
| **ป้องกันดูด Playlist โดยไม่ตั้งใจ** | หากวางลิงก์ที่มีทั้ง `?v=...&list=...` ระบบจะดึงเฉพาะเพลงเดียวตามค่าเริ่มต้น และปฏิเสธ Playlist ส่วนตัวอย่าง `WL` (Watch Later) / `LL` (Liked Videos) |
| **Emergency Direct-Link Fallback** | หากระบบค้นหาติด Circuit Breaker เพื่อนยังสามารถวางลิงก์ YouTube ตรงเพื่อเพิ่มเข้าคิวได้ทันที |
| **3-Error Auto-Skip Guard** | หากคลิปเล่นไม่ได้ติดกัน 3 เพลง (เช่น Error 101/150) ระบบจะหยุด Auto-Skip ชั่วคราวเพื่อป้องกัน Error Loop บนหน้าจอ TV |
| **ตัวเลือกเสริม `YOUTUBE_API_KEY`** | หากตั้งค่า environment variable `YOUTUBE_API_KEY` (YouTube Data API v3) ระบบจะใช้ Official API สำหรับค้นหาและดึง Playlist แทนการ Scrape 100% |

---

## 5. ระบบสิทธิ์และความปลอดภัย (Security Model)

- **Localhost Auto-Unlock:** เครื่องที่เปิดหน้าจอจาก `127.0.0.1` / `::1` จะได้รับสิทธิ์ Host อัตโนมัติ (ไม่ต้องกรอก PIN บน Mac ที่ต่อทีวี)
- **Host PIN (ค่าเริ่มต้น `1234`):**
  - แขกที่สแกนจากมือถือสามารถ **ค้นหาเพลง, เพิ่มเพลงลงคิว, ลบเพลงของตัวเอง, จัดคิว 4 ทิศ (`ลัดคิว`, `ขึ้น`, `ลง`, `ท้ายคิว`), ส่งรีแอคชั่น และส่งรูปโพลารอยด์** ได้โดยไม่ต้องใส่ PIN
  - เฉพาะผู้ที่ปลดล็อก PIN เท่านั้นจึงจะเข้าแท็บ **`คุมงาน Host`** (คุม Player, ปรับซับไตเติ้ล, กรอคลิป, ประกาศด่วน, วงล้อสุ่ม, แก้ตารางเวลา, ตั้งค่า, ลบเพลงคนอื่น) ได้
  - เปลี่ยนรหัส PIN หรือเปิด/ปิดระบบ PIN ได้ในเมนู **ตั้งค่า**
- **Rate Limiting & Anti-Spam:**
  - **PIN Brute-Force:** เดารหัส PIN ผิดติดต่อกัน 10 ครั้งต่อ IP จะถูกบล็อกชั่วคราว (`HTTP 429`) เป็นเวลา 5 นาที
  - **Per-IP YouTube Search/Resolve Limit:** จำกัดอัตราการยิง `/api/search`, `/api/resolve-url`, `/api/resolve-playlist` ต่อ IP (`HTTP 429`)
  - **Reaction Cooldown:** จำกัดจังหวะ `party:react` คูลดาวน์ `3 วินาที` ต่อเครื่องเมื่อเปิดใช้งาน
- **Data & Input Validation:**
  - `hostPin` ไม่เคยถูกส่งออกใน `/api/state` หรือ `state:update`
  - **`party:photo` RAM-Only:** รูปโพลารอยด์ที่เพื่อนส่งมาจำกัดขนาดไม่เกิน **`480 KB`** (JPEG/WebP/PNG Data URL), ส่งต่อผ่าน Socket.IO เท่านั้น และ**ไม่เคยบันทึกลงดิสก์** (`data/state.json`)
  - **`/api/upload-bg`:** ตรวจสอบไฟล์ภาพ PNG/JPG/WebP ขนาดไม่เกิน `4 MB` ก่อนบันทึก
  - **Captions Validation:** ตรวจสอบรหัสภาษา BCP-47 ก่อนส่งคำสั่งเปลี่ยนซับไตเติ้ล
  - **YouTube Embed Headers:** ส่ง `Referrer-Policy: strict-origin-when-cross-origin` (จำเป็นต่อ YouTube IFrame Player เพื่อไม่ให้เกิด Error 153), `X-Content-Type-Options: nosniff`, และ `X-Frame-Options: SAMEORIGIN`
