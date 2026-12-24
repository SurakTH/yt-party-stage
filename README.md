<div align="center">

# 🎉 Party Karaoke & Auto-Schedule TV (`yt-party-stage`)

**ระบบคิวเพลง YouTube (MV / เพลง / คาราโอเกะ / ไลฟ์สด) สำหรับเปิดบนจอใหญ่ แล้วให้เพื่อนสแกน QR Code จากมือถือ (iOS / Android) เลือกเพลงลงคิว พร้อมตั้งเวลาเปลี่ยนช่วงกิจกรรมอัตโนมัติข้ามคืน**

![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Express](https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-Realtime-010101?style=for-the-badge&logo=socketdotio&logoColor=white)
![Local-First](https://img.shields.io/badge/Network-LAN%20%2B%20Tailscale-F6D27E?style=for-the-badge)
![Tests](https://img.shields.io/badge/Tests-36%20Passed-34D399?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)

<br/>

<img src="docs/screenshots/tv-lobby.png" alt="หน้าจอทีวีหลัก (TV Poster Lobby)" width="100%" />

</div>

---

## ✨ ภาพรวมหน้าจอมือถือ (ภาพจริงจากเครื่องใช้งาน)

### 📱 ฝั่งเพื่อนร่วมงาน (Guest — ไม่ต้องใส่ PIN)

<table>
  <tr>
    <td width="50%" align="center">
      <b>🔍 แท็บเลือกเพลง</b><br/>
      <sub>ค้นหา MV/คาราโอเกะ • วางลิงก์ YouTube/Playlist • ฝากสิริพูด</sub><br/><br/>
      <img src="docs/screenshots/mobile-search.png" alt="Mobile Guest Song Search" width="280" />
    </td>
    <td width="50%" align="center">
      <b>☰ แท็บคิว &amp; กิจกรรม</b><br/>
      <sub>จองเพลงล่วงหน้าแยกตามช่วง • จัดคิว 4 ทิศ • ประวัติ &amp; ตารางคืนนี้</sub><br/><br/>
      <img src="docs/screenshots/mobile-queue.png" alt="Mobile Guest Queue and Schedule" width="280" />
    </td>
  </tr>
</table>

### 🎛️ ฝั่งผู้จัดงาน (Host — ปลดล็อกด้วย PIN บนมือถือ / ปลดล็อกอัตโนมัติบนจอ TV)

<table>
  <tr>
    <td width="25%" align="center">
      <b>🎮 รีโมต</b><br/>
      <sub>เล่น/หยุด/ข้าม/กรอ • ซับไตเติ้ล CC ▾ • ซ่อน QR</sub><br/><br/>
      <img src="docs/screenshots/mobile-host-remote.png" alt="Mobile Host Remote and Subtitles" width="200" />
    </td>
    <td width="25%" align="center">
      <b>🎪 ปาร์ตี้</b><br/>
      <sub>ประกาศด่วนสิริ • วงล้อสุ่มตั้งเวลาค้างผล • Party Wrapped</sub><br/><br/>
      <img src="docs/screenshots/mobile-host-party.png" alt="Mobile Host Party Tools" width="200" />
    </td>
    <td width="25%" align="center">
      <b>📅 ตาราง</b><br/>
      <sub>ตารางข้ามคืนอัตโนมัติ • ต่อเวลา +5 นาที • Preset ปีใหม่</sub><br/><br/>
      <img src="docs/screenshots/mobile-host-schedule.png" alt="Mobile Host Schedule" width="200" />
    </td>
    <td width="25%" align="center">
      <b>⚙️ ตั้งค่า</b><br/>
      <sub>3 ธีมสีปาร์ตี้ • พื้นหลัง • สิริ &amp; SFX • LAN/Tailscale &amp; PIN</sub><br/><br/>
      <img src="docs/screenshots/mobile-host-settings.png" alt="Mobile Host Settings" width="200" />
    </td>
  </tr>
</table>

---

## 🚀 ฟีเจอร์เด่นทั้งหมด

- **🎵 เล่นได้ทุกอย่างบน YouTube (ไม่ล็อกแค่คาราโอเกะ):** ค้นหาเพลงปกติ, MV, คลิปยาว, ไลฟ์สด หรือสลับปุ่ม `+ คาราโอเกะ` รวมถึงวางลิงก์ `youtube.com` / `youtu.be` หรือข้อความที่แชร์จากแอป YouTube/LINE บนมือถือ (**รองรับทั้ง iPhone Safari และ Android Chrome**)
- **📱 สแกน QR Code จากมือถือ ไม่ต้องพิมพ์บน Mac:** หน้าจอ TV (`/tv`) มีการ์ด QR Code ใหญ่พร้อมลิงก์เชื่อมต่อทั้ง Wi-Fi ในบ้าน (LAN) และ Tailscale (4G/5G ส่วนตัว) และมีแถบเมนูบนขวา (`คิว & เลือกเพลง` • `ตารางกิจกรรม` • `ตั้งค่า & สิริ` • `QR` • `เต็มจอ`)
- **💬 ปุ่มซับไตเติ้ล (`CC`) แบบ Floating Popover:** เลือกเปิด/ปิดหรือสลับภาษาซับไตเติ้ลจากแทร็กจริงของคลิป (เช่น `ปิด / TH / EN / JA / KO`) ได้จากทั้งรีโมตมือถือ Host และบนจอ TV ผ่าน Official YouTube IFrame API โดย**ไม่รีโหลดคลิปและไม่เพิ่มความเสี่ยงถูกบล็อก**
- **🗣️ ป๊อปอัปใหญ่กลางจอ + เสียงสิริไทย + Siri Voice Studio (หรี่เสียงเพลงอัตโนมัติ 0%–50%):**
  - แสดงปกเพลง ชื่อเพลง ชื่อคนขอ (ถ้าไม่ใส่จะขึ้น `ไม่ระบุตัวตน`) และข้อความฝากสิริพูด พร้อมดรอปแสงวิดีโอด้านหลัง (`Dark Overlay / Dimmer`)
  - Host สามารถเลือกเสียงจริงของจอ TV (เช่น `Kanya`, `Premwadee`, `Niwat`), ปรับความเร็ว, โทนเสียง, ความดัง, ระดับหรี่เพลง, กระดิ่งนำ, และกด **`ลองฟังบนจอ TV`** จากมือถือได้ทันที (มีป้าย **"เพลงถัดไป"** แจ้งเตือนก่อนจบเพลง 20 วิ เปิด/ปิดได้)
  - ป๊อปอัปค้างรอจนสิริพูดจบแล้วค่อยคืนเสียง 100% รองรับทั้งช่วง **คาราโอเกะ** และ **ไลฟ์สด/คลิปพิเศษ** (โหมดไลฟ์สดจะไม่โชว์บรรทัด "ขอโดยใคร")
  - **ระบบเสียงสิริเสถียรบน macOS/Chrome:** คัดเลือกเสียงในเครื่อง (`localService`) เป็นอันดับแรก, มี 4s Chrome keep-alive `resume()`, Watchdog กัน TTS ค้าง `1.8 วินาที`, แบ่งอ่านข้อความยาวไม่ตัดข้าม, และป้องกันเสียงชนกันระหว่างนับถอยหลังกับป๊อปอัป
- **🔊 Smart Audio & SFX Engine + ป้ายปลดล็อกเสียงบน TV:**
  - บนจอ TV มีแถบ **แตะ 1 ครั้งเพื่อเปิดเสียงเต็มรูปแบบ** สำหรับปลดล็อก WebAudio + SpeechSynthesis ของ Safari/Chrome บน Mac
  - รวมเสียงเอฟเฟกต์ (`👏 ปรบมือ`, `🎺 แตรปาร์ตี้`, `🎆 พลุ`, `🎉 เฮ!`) ผ่าน Shared `AudioContext` พร้อม `DynamicsCompressorNode` ให้เสียงดังชัดสม่ำเสมอ พร้อมป้ายลอยบอกสถานะมุมล่างขวาและปุ่มทดสอบเสียงในตั้งค่า
  - มี **2-Stage Auto-Play Recovery** ช่วยกู้คืนการเล่นอัตโนมัติเมื่อสลับเข้าช่วงไลฟ์สดหรือเพลงใหม่แล้วเบราว์เซอร์บล็อก autoplay
- **📅 ตารางกิจกรรมอัตโนมัติข้ามเที่ยงคืน (`06:00 → 23:59 → 00:00 → 05:59`):**
  - ตั้งเวลาเปลี่ยนช่วงอัตโนมัติ เช่น `23:50` สลับไปดูพลุไลฟ์สด, `00:15` เข้าสู่ช่วง Afterparty
  - **เรียงเวลาปาร์ตี้ข้ามคืนอัตโนมัติ** พร้อมโหมด `"รอจบเพลงนี้ก่อน"` (`finish_song`), ปุ่มต่อเวลา `+5 นาที`, เตือนล่วงหน้า `5 นาที / 1 นาที`, และนับถอยหลัง 10 วินาทีใหญ่กลางจอ
- **🗂️ คิวเพลงแยกตามกิจกรรม & จองเพลงล่วงหน้า:**
  - เพื่อนสามารถจองเพลงเข้ากิจกรรมถัดไปล่วงหน้าได้โดยไม่ขัดจังหวะเพลงที่กำลังร้อง
  - แถบเลือกกิจกรรมเอาช่วง **"ตอนนี้"** ไว้ซ้ายสุดเสมอ และซ่อนช่วงที่ผ่านเวลาจบไปแล้วอัตโนมัติ
  - **ทุกคนจัดคิวได้ 4 ทิศโดยไม่ต้องใส่ PIN** (`ลัดคิว`, `ขึ้น`, `ลง`, `ท้ายคิว`) แต่ห้ามลบเพลงของคนอื่นหรือยุ่งกับส่วนควบคุม Host
- **📢 ประกาศด่วนด้วยเสียงสิริ (Host Megaphone):** Host กดพิมพ์ประกาศจากมือถือหรือจอ TV → จอ TV หรี่เพลงเหลือ 25% + ขึ้นป๊อปอัปกลางจอ + สิริอ่านข้อความให้จนจบ
- **🔥 รีแอคชั่นเชียร์สด & 📸 รูปโพลารอยด์:** เพื่อนส่งอีโมจิ (`🔥 👏 ❤️ 🎉 🎤`) + กดเสียงเอฟเฟกต์ (คูลดาวน์ 3 วิ) หรือส่งรูปถ่ายพร้อมแคปชันขึ้นมุมล่างซ้ายจอ TV นาน 6 วินาที (แยกฝั่งกับป้าย SFX มุมล่างขวา, Host เปิด/ปิดได้)
- **🎰 วงล้อสุ่มปาร์ตี้ขึ้นจอทีวี (Party Spin Wheel):** Host กดสุ่มจากแท็บ `ปาร์ตี้` หรือจอ TV พร้อมเลือกเวลาแสดงผลผู้โชคดี (**`5 วิ` / `10 วิ` / `20 วิ` / `ค้างไว้`**) และกดปิดหน้าต่างผลบน TV จากมือถือได้ทันที
- **🎧 Auto-DJ ไม่มีห้องเงียบ & 🏆 สรุปปาร์ตี้คืนนี้ (Party Wrapped):** เมื่อเปิด Auto-DJ แล้วคิวว่าง ระบบจะสุ่มเพลงจากประวัติคืนนี้มาเปิดคลอให้เอง และตัดเข้าเพลงใหม่ทันทีเมื่อมีเพื่อนขอเพลง พร้อมหน้าสรุปสถิติปาร์ตี้ขึ้นจอ TV
- **🎨 3 ธีมสีปาร์ตี้ซิงก์ทุกเครื่องพร้อมกัน:** เลือกสลับ **`🎆 ปีใหม่ทอง`** / **`⚡ Neon Club`** / **`🎂 วันเกิดอบอุ่น`** ในตั้งค่า Host แล้วเปลี่ยนสีทั้งจอ TV และมือถือทุกเครื่องทันที (รวมถึงอัปโหลดภาพพื้นหลังหน้าพักเองได้)
- **📋 นำเข้า YouTube Playlist อย่างปลอดภัย:** วางลิงก์เพลย์ลิสต์ (`?list=...`) เลือก **`เพิ่มทั้งหมด`** หรือ **`สุ่มแล้วเพิ่ม`** (สูงสุด 25 เพลง/ครั้ง) — ถ้าวางลิงก์คลิปที่มี `&list=` ติดมาด้วย ระบบจะเพิ่มแค่เพลงนั้นเพลงเดียวโดยไม่เผลอดูดทั้งเพลย์ลิสต์
- **🛡️ กัน YouTube บล็อกสำหรับเปิดยาวทั้งคืน (Multi-Hour Anti-Ban):**
  - Global Serialized Scrape Guard (เว้นระยะ `1.2 วินาที`, สูงสุด `18 ครั้ง/นาที`, คิวรอ `maxPending = 4`) + Circuit Breaker พักอัตโนมัติ `60–180 วินาที` เมื่อโดนจำกัด + TTL Cache `30–60 นาที`
  - เรียก `oEmbed` เป็นอันดับแรก, มี Emergency Direct-Link Fallback ถ้าค้นหาถูกจำกัดชั่วคราว, **3-Error Auto-Skip Guard** ป้องกัน Error Loop, และรองรับตัวแปร **`YOUTUBE_API_KEY`** (Official YouTube Data API v3)
- **🔒 Local-First 100% + Tailscale Ready:** บนเครื่อง Host (`localhost`) ปลดล็อกอัตโนมัติ ส่วนมือถือต้องกรอก Host PIN (ค่าเริ่มต้น **`1234`**, มี Rate Limiting ป้องกันเดารหัส)

---

## ⚡ วิธีเปิดใช้งาน (Quick Start)

### สำหรับผู้ใช้งานทั่วไป (ดับเบิลคลิกเปิดได้เลย)

#### 🍎 macOS App (`Party Karaoke.app` — แนะนำ, ไม่ต้องลง Node.js)
1. ดาวน์โหลดไฟล์ `Party-Karaoke-*-macos-arm64.dmg` จากหน้า **GitHub Releases** (หรือสร้างเองด้วย `npm run build:mac`) แล้วลาก **Party Karaoke.app** ลงใน `Applications`
   - *หรือติดตั้ง/อัปเกรดผ่าน Homebrew (Apple Silicon):*
     ```bash
     brew tap SurakTH/yt-party-stage https://github.com/SurakTH/yt-party-stage
     brew trust surakth/yt-party-stage   # สำหรับ Homebrew 7+
     brew install --cask party-karaoke
     ```
2. ดับเบิลคลิกเปิดแอปแล้วกดปุ่ม **เริ่มเซิร์ฟเวอร์** (หากเปิดครั้งแรกบนเครื่องอื่นแล้ว macOS แจ้งเตือนความปลอดภัย ให้กด *System Settings → Privacy & Security → Open Anyway* แค่ครั้งเดียว)
3. หน้าจอทีวี `/tv` จะเปิดใน Browser หลักให้อัตโนมัติ พร้อมแสดง QR Code, ปุ่มเปิด/ปิดใน Menu Bar, และระบบกัน Mac หลับระหว่างปาร์ตี้ *(ดูรายละเอียดเพิ่มเติมใน [macos/README.md](macos/README.md))*

#### 🪟 Windows App (`Party Karaoke.exe` — แนะนำ, ไม่ต้องลง Node.js)
1. ดาวน์โหลดไฟล์จากหน้า **GitHub Releases** ตามสถาปัตยกรรมเครื่องแล้วแตกไฟล์ไปยังโฟลเดอร์ที่ต้องการ:
   - **Windows 10/11 (x64):** `Party-Karaoke-*-windows-x64.zip`
   - **Windows 11 (ARM64 — Preview / CI-verified, เช่น Snapdragon X):** `Party-Karaoke-*-windows-arm64.zip` *(หรือสร้างเองด้วย `npm run build:win` / `npm run build:win:arm64`)*
2. ดับเบิลคลิกเปิด **`Party Karaoke.exe`** แล้วกดปุ่ม **เริ่มเซิร์ฟเวอร์** (หาก Windows SmartScreen แจ้งเตือนครั้งแรก กด *More info → Run anyway*)
3. หน้าจอทีวี `/tv` จะเปิดอัตโนมัติ (รองรับทั้งโหมดปกติและเต็มจอ Kiosk) พร้อม System Tray, กัน Windows หลับ, และตัวช่วยเปิด Windows Firewall *(ดูรายละเอียดเพิ่มเติมใน [windows/README.md](windows/README.md))*

#### 🐧 Linux App (`party-karaoke` — x64 & ARM64, ไม่ต้องลง Node.js)
1. **Ubuntu / Debian / Mint / Pop!_OS / Raspberry Pi OS (`.deb`):** ดาวน์โหลด `Party-Karaoke-*-linux-x64.deb` (หรือ `-linux-arm64.deb` สำหรับ Raspberry Pi / ARM64) จากหน้า **GitHub Releases** แล้วติดตั้งด้วย `sudo apt install ./Party-Karaoke-*-linux-<arch>.deb`
2. **Distro อื่นๆ (Fedora, Asahi Linux, Arch, ฯลฯ — Portable `.tar.gz`):** ดาวน์โหลด `Party-Karaoke-*-linux-x64.tar.gz` หรือ `Party-Karaoke-*-linux-arm64.tar.gz` แล้วแตกไฟล์รัน `./party-karaoke` (ฝัง Node.js 24 LTS และฟอนต์ไทย `Noto Sans Thai` มาในตัวแอป)
3. หน้าจอทีวี `/tv` จะเปิดอัตโนมัติ (รองรับ Kiosk), กันเครื่องหลับด้วย `systemd-inhibit`, และ System Tray *(ดูรายละเอียดเพิ่มเติมใน [linux/README.md](linux/README.md))*

> [!NOTE]
> **สำหรับ Linux Server / Headless (ไม่มีหน้าจอ):** แอป `party-karaoke` (`.deb`/`.tar.gz`) เป็น **Desktop GUI** (ต้องมี X11/Wayland) หากต้องการรันบน Headless Linux Server หรือ Docker ให้รัน Core Engine ตรงๆ ด้วย `npm start`, `./start-karaoke.sh`, หรือ Docker Compose ด้านล่าง แล้วเปิด `http://<server-ip>:3456/tv` จากเครื่องอื่นที่มี Browser แทน

#### 🐳 Docker (Linux Server / Homelab / NAS)
1. สั่ง build และรันเซิร์ฟเวอร์ด้วย Docker Compose:
   ```bash
   docker compose up -d --build
   ```
2. เปิดหน้าจอทีวี **`http://<server-ip>:3456/tv`** บนเครื่องที่ต่อทีวี (YouTube Premium และเสียงสิริ TTS ทำงานใน Browser ของเครื่องนั้น ไม่ได้รันในคอนเทนเนอร์)
   - *เคล็ดลับสำหรับ Linux Server:* ใน `docker-compose.yml` สามารถสลับไปใช้ `network_mode: host` (และปิดบรรทัด `ports:`) เพื่อให้ QR Code ตรวจจับ LAN IP / Tailscale IP ของเครื่องแม่ให้อัตโนมัติ (หรือตั้งค่า **Custom Host** ในหน้าเว็บแอปหากใช้ Docker Desktop บน macOS/Windows)
   - *คำแนะนำเรื่องความเสถียรของหน้า `/tv` (สำคัญ):* **แนะนำที่สุด (เสถียร 100%)** คือเปิดหน้า `/tv` ผ่าน **`http://localhost:3456/tv`** บนเครื่องที่ต่อทีวีโดยตรง — หากแยก Server / Docker ไว้อีกเครื่อง มือถือแขก (`/`) เข้าผ่าน LAN IP ได้ตามปกติ แต่หน้า `/tv` ควรเข้าผ่าน **HTTPS** (เช่น `tailscale serve --bg 3456` / Reverse Proxy) หรือ **SSH Port Forward** (`ssh -L 3456:127.0.0.1:3456 user@server` แล้วเปิด `http://localhost:3456/tv`) เพราะการเปิด `/tv` ผ่าน **HTTP IP ดิบ (`192.168.x.x`)** มักเจอ YouTube Error 150 ส่วน **HTTP โดเมนอย่าง `.local` หรือ `nip.io`** อาจพอเล่นได้บางคลิปแต่ไม่เสถียร (มักเจอ YouTube Error 5 ตอนโหลดโฆษณา)

> [!CAUTION]
> **คำแนะนำด้านเครือข่ายที่เชื่อถือได้:** เซิร์ฟเวอร์ทำงานแบบ Local-First บน HTTP (`0.0.0.0:3456`, ไม่มี HTTPS) และค่าเริ่มต้น Host PIN คือ `1234` — ควรใช้งานเฉพาะบน **Wi-Fi บ้าน / LAN ที่เชื่อถือได้ หรือ Tailscale ส่วนตัว** เท่านั้น ห้ามเปิด Port Forward ออกอินเทอร์เน็ตสาธารณะ และควรเปลี่ยนรหัส PIN ก่อนใช้งานกับคนหมู่มาก

#### 💻 รันจากสคริปต์ (macOS / Windows / Linux)
1. ติดตั้ง **Node.js รุ่น LTS (22+, แนะนำ 24 LTS)** (ครั้งแรกครั้งเดียว) จาก [nodejs.org](https://nodejs.org)
2. ดับเบิลคลิกไฟล์ตามระบบปฏิบัติการของคุณ:
   - **macOS:** `Start Karaoke.command` *(ครั้งแรกอาจต้องคลิกขวา → Open)*
   - **Windows:** `start-karaoke.bat`
   - **Linux / macOS Terminal:** `./start-karaoke.sh`
3. ระบบจะติดตั้งแพ็กเกจ (ครั้งแรก), **ตรวจและ Build หน้าเว็บใหม่อัตโนมัติเมื่อโค้ดอัปเดต (เช่น หลัง `git pull`)**, เปิดเซิร์ฟเวอร์พอร์ต `3456` และเปิดหน้าจอเวที **`http://localhost:3456/tv`** ให้อัตโนมัติ

> [!TIP]
> **ตัวเลือกเสริม (แนะนำสำหรับเปิดปาร์ตี้ยาวหลายชั่วโมง):** หากมี YouTube Data API v3 Key สามารถรันด้วย `YOUTUBE_API_KEY="YOUR_KEY" ./start-karaoke.sh` เพื่อให้การค้นหาและดึง Playlist ใช้ Official API แทนการ Scrape 100%

### สำหรับนักพัฒนา (CLI)
```bash
npm run setup          # ติดตั้ง dependencies ทั้ง server + client และ build หน้าเว็บ
npm start              # เริ่มเซิร์ฟเวอร์บน http://localhost:3456
npm test               # รัน Automated Tests ทั้งหมด (36 tests)
npm run test:mac       # รัน Swift Unit Tests ฝั่ง macOS (12 tests)
npm run build          # Build หน้าเว็บ Production (client/dist)
npm run build:mac      # สร้าง Party Karaoke.app + DMG (เฉพาะ macOS Apple Silicon)
npm run build:mac:engine # อัปเดตเฉพาะ Engine ข้างใน .app เดิมอย่างรวดเร็ว
npm run build:win      # สร้าง Party Karaoke.exe + Portable ZIP (ตรวจจับ x64/arm64 ตามเครื่องอัตโนมัติ)
npm run build:win:arm64 # สร้าง Windows ARM64 (Preview) รองรับทั้ง native และ cross-build จากเครื่อง x64
npm run build:win:engine # อัปเดตเฉพาะ Engine ข้างในโฟลเดอร์แอป Windows เดิมอย่างรวดเร็ว
npm run test:linux     # รัน C# Avalonia Unit & Headless Visual Tests ฝั่ง Linux
npm run build:linux    # สร้าง party-karaoke + .deb + .tar.gz (ตรวจจับ x64/arm64 ตามเครื่องอัตโนมัติ)
npm run build:linux:arm64 # สร้าง Linux ARM64 (.deb + .tar.gz) รองรับทั้ง native และ cross-build จากเครื่อง x64
npm run build:linux:engine # อัปเดตเฉพาะ Engine ข้างในโฟลเดอร์แอป Linux เดิมอย่างรวดเร็ว
```

---

## 📱 การรองรับอุปกรณ์ & หมายเหตุเรื่องความละเอียดวิดีโอ

- **มือถือที่ใช้ได้:** รองรับทั้ง **iPhone (iOS Safari)** และ **Android (Chrome)** เต็มรูปแบบ สามารถคัดลอกลิงก์หรือกดแชร์ข้อความจากแอป YouTube / LINE มาวางในช่องค้นหาได้ทันที
- **YouTube Premium & Browser Session:** หน้าจอทีวี `/tv` เล่นวิดีโอผ่าน Official YouTube IFrame Player ในเบราว์เซอร์หลักของคุณโดยตรง (Chrome / Safari / Edge) หากล็อกอิน **YouTube Premium** ไว้ในเบราว์เซอร์นั้นอยู่แล้วจะร้องยาวไม่มีโฆษณาคั่นทันที — **ตัวแอปไม่ขอรหัสผ่าน ไม่เก็บ และไม่อ่าน Cookie YouTube** (หากไม่มี Premium ก็ใช้งานได้ปกติตามเงื่อนไขของ YouTube)
- **ความละเอียดวิดีโอ (Video Quality):** YouTube ยกเลิกคำสั่ง `setPlaybackQuality` ใน IFrame Player API แล้ว เพื่อให้สอดคล้องกับนโยบาย YouTube และไม่เสี่ยงถูกบล็อก ระบบจึงปล่อยให้ YouTube Player เลือกความละเอียด **Auto** ตามความเร็วอินเทอร์เน็ตและขนาดหน้าจอโดยอัตโนมัติ

---

## ⌨️ คีย์ลัดบนหน้าจอทีวี (`/tv`)

| ปุ่ม | หน้าที่ |
| :--- | :--- |
| `Space` | เล่น / หยุดชั่วคราว (ใช้ได้ทั้งคาราโอเกะและโหมดคลิปจากลิงก์) |
| `←` / `→` | กรอคลิปถอยหลัง `-10 วิ` / เดินหน้า `+10 วิ` (เมื่อไม่ได้เป็นไลฟ์สด LIVE) |
| `N` | ข้ามไปเพลงถัดไป (ในโหมดคาราโอเกะ) |
| `Q` | แสดง / ซ่อน QR Code มุมขวาบนระหว่างเล่นเพลง |
| `F` | เข้า / ออกจากโหมดเต็มจอ (Fullscreen) |
| `Esc` | ปิดแถบเมนูด้านข้าง / หน้าต่างป๊อปอัป / วงล้อสุ่ม / สรุปสถิติ |

---

## 📚 เอกสารคู่มือ (Documentation)

| เอกสาร | เนื้อหา |
| :--- | :--- |
| 📖 **[คู่มือการใช้งานฉบับสมบูรณ์](docs/user-guide.md)** | วิธีใช้งานสำหรับ Host & แขก, ปุ่มซับไตเติ้ล `CC`, วงล้อสุ่ม, ตารางเคาน์ดาวน์ 23:50, การกรอคลิป, เสียงสิริ/SFX, และวิธีแก้ปัญหาที่พบบ่อย |
| 🌐 **[คู่มือเครือข่าย & Tailscale](docs/networking-tailscale.md)** | การต่อผ่าน Wi-Fi ในบ้าน (LAN), Tailscale สำหรับ 4G/5G ส่วนตัว, มาตรการกัน YouTube บล็อก, และระบบความปลอดภัย |
| 🏗️ **[สถาปัตยกรรมระบบ & นักพัฒนา](docs/architecture.md)** | แผนภาพระบบ, โครงสร้างไฟล์, REST API, Socket.IO Events ทั้งหมด, และกลไกภายใน |
| 🍎 **[คู่มือ macOS Controller App](macos/README.md)** | โครงสร้าง `Party Karaoke.app`, คำสั่ง `build:mac*`, Dev Loop, และการ Sign |
| 🪟 **[คู่มือ Windows Controller App](windows/README.md)** | โครงสร้าง `Party Karaoke.exe`, คำสั่ง `build:win*`, System Tray, และ Firewall |
| 🐧 **[คู่มือ Linux Controller App](linux/README.md)** | โครงสร้าง `party-karaoke` (Avalonia UI), ติดตั้ง `.deb`/`.tar.gz`, และคำสั่ง `build:linux*` |
| 📋 **[กติกาโปรเจกต์ & Release Checklist](CONTRIBUTING.md)** | ขอบเขตโฟลเดอร์, สัญญา API, การปรับเลขเวอร์ชัน, และขั้นตอนออกเวอร์ชัน |

---

## ⚠️ ข้อจำกัดความรับผิดชอบ (Disclaimer)

- **ไม่มีส่วนเกี่ยวข้องกับ YouTube / Google:** โปรเจกต์นี้เป็นซอฟต์แวร์โอเพนซอร์สอิสระ ไม่ได้มีส่วนเกี่ยวข้อง สนับสนุน หรือได้รับการรับรองจาก YouTube หรือ Google
- **ใช้ Official Player & ไม่เก็บข้อมูลบัญชี:** การเล่นวิดีโอทำงานผ่าน **Official YouTube IFrame Player API** ในเบราว์เซอร์ของผู้ใช้โดยตรง ตัวแอป**ไม่ดาวน์โหลดหรือจัดเก็บไฟล์วิดีโอ/เสียง, ไม่บล็อกโฆษณา, และไม่ขอ/เก็บ/อ่านรหัสผ่านหรือ Cookie YouTube**
- **สำหรับใช้งานส่วนตัวเท่านั้น (Personal / Non-Commercial):** ออกแบบมาเพื่อความบันเทิงภายในบ้านหรือกลุ่มเพื่อน ผู้ใช้งานมีหน้าที่ปฏิบัติตามเงื่อนไขการให้บริการของ YouTube และกฎหมายลิขสิทธิ์ในประเทศของตนเอง (หากนำไปใช้งานเชิงพาณิชย์ถือเป็นความรับผิดชอบของผู้ใช้งานโดยตรง)
- **แนะนำรันบนเครื่องตัวเอง (`localhost`) & ใช้ Official API:** แนะนำให้รันบนเครื่องที่ต่อทีวีโดยตรง (`http://localhost:3456/tv`) เพื่อความเสถียรสูงสุด — การรันแยกเป็น Server / Docker เป็นตัวเลือกเสริมที่ไม่รับประกันความเสถียรของ YouTube Embed หากไม่ได้เข้าหน้า `/tv` ผ่าน HTTPS หรือ SSH Tunnel และแนะนำให้ตั้งค่า **`YOUTUBE_API_KEY`** เพื่อใช้งานค้นหาผ่าน Official YouTube Data API v3 100%
- **เผยแพร่ตามสภาพ (AS-IS):** ซอฟต์แวร์นี้เผยแพร่ภายใต้ [MIT License](LICENSE) โดยไม่มีการรับประกัน ผู้พัฒนาไม่รับผิดชอบต่อข้อขัดข้อง ข้อจำกัด หรือการเปลี่ยนแปลงนโยบายของบริการบุคคลที่สาม

---

## 📄 License

โปรเจกต์นี้เผยแพร่ภายใต้สัญญาอนุญาต **[MIT License](LICENSE)** — Copyright (c) 2026 SurakTH

รายละเอียดไลบรารีและฟอนต์บุคคลที่สามที่แจกจ่ายพร้อมแอปพลิเคชันดูได้ที่ [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
