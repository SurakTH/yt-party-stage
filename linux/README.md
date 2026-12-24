# Party Karaoke — Linux Controller App (`linux/`)

แอป Linux แบบ **Avalonia UI (.NET 8 Self-Contained, `linux-x64` และ `linux-arm64`)** ที่ทำหน้าที่เป็นตัวควบคุม (Controller + System Tray) และพก **Node.js 24 LTS runtime** + Engine ของ `yt-party-stage` + **ฟอนต์ไทย `Noto Sans Thai` (SIL OFL)** มาครบจบในตัวเดียว (เครื่องปลายทางไม่ต้องลง Node.js, .NET หรือฟอนต์ไทยเพิ่ม)

---

## 1. ขอบเขตโค้ด & สถาปัตยกรรม

> [!NOTE]
> **Desktop GUI vs Headless Linux Server:** แอป `party-karaoke` (`.deb`/`.tar.gz`) เป็น **Desktop GUI** ที่ต้องใช้ X11 หรือ Wayland หากใช้งานบน **Headless Linux Server (SSH/VPS/Docker)** ให้รัน Core Engine โดยตรงด้วย `npm start`, `node server/index.js`, หรือ `docker compose up -d --build` แล้วเข้า `/tv` ผ่าน **HTTPS** (`tailscale serve --bg 3456`), **SSH Tunnel** (`ssh -L 3456:127.0.0.1:3456 user@server` → `http://localhost:3456/tv`), หรือเปิดจากเครื่องที่ต่อทีวีโดยตรง — *หลีกเลี่ยงการเปิด `/tv` ผ่าน HTTP IP ดิบ (Error 150) หรือ HTTP `.local`/`nip.io` (ไม่เสถียร มักเจอ Error 5 ตอนโหลดโฆษณา)*

- โค้ด Linux ทั้งหมดอยู่ใน `linux/` แยกขาดจาก Core Engine (`server/`, `client/`, `tests/`), `macos/`, และ `windows/`
- **ตำแหน่งข้อมูลผู้ใช้ (XDG Persistence):**
  - Config: `~/.config/party-karaoke/controller-config.json` (บังคับสิทธิ์ไฟล์ `0600` อัตโนมัติ)
  - Data: `~/.local/share/party-karaoke/data/` (`state.json`, `uploads/`)
  - รองรับตัวแปร `XDG_CONFIG_HOME` และ `XDG_DATA_HOME`
- **สัญญาเชื่อมต่อ (Contract):** คุยกับ Engine ผ่าน `GET /api/controller/status` (`schemaVersion: 1`) พร้อม fallback ไป `/api/state` และอ่านข้อมูลพื้นฐานจาก `engine.json`
- **ฟอนต์ไทยในตัวแอป:** ฝัง `Noto Sans Thai` (`Regular`, `SemiBold`, `Bold`, SIL OFL 1.1) ไว้ใน Resources ทำให้ข้อความไทยคมชัดทุก Distro แม้ไม่ได้ติดตั้งฟอนต์ไทยในระบบ

---

## 2. การติดตั้งสำหรับผู้ใช้ทั่วไป

### Ubuntu / Debian / Linux Mint / Pop!_OS / Raspberry Pi OS (`.deb`)
```bash
# สำหรับ PC/Laptop (x64):
sudo apt install ./Party-Karaoke-<version>-linux-x64.deb

# สำหรับ Raspberry Pi / Ubuntu ARM64 (arm64):
sudo apt install ./Party-Karaoke-<version>-linux-arm64.deb
```
หลังติดตั้งสามารถเปิด **Party Karaoke** จากเมนูแอปหรือพิมพ์ `party-karaoke` ใน Terminal *(ชื่อแพ็กเกจภายในคือ `party-karaoke` เช่นเดิม สามารถอัปเกรดทับเวอร์ชันเก่าได้ทันที)*

### Distro อื่นๆ (Fedora, Asahi Linux, Arch, ฯลฯ — Portable `.tar.gz`)
```bash
# เลือกไฟล์ตามสถาปัตยกรรม (linux-x64 หรือ linux-arm64):
tar -xzf Party-Karaoke-<version>-linux-x64.tar.gz
# หรือบน Apple Silicon (Asahi Linux) / ARM64:
tar -xzf Party-Karaoke-<version>-linux-arm64.tar.gz

cd party-karaoke
./party-karaoke
```
หากต้องการเพิ่มไอคอนลงเมนูแอปของผู้ใช้ (ไม่ต้องใช้ `sudo`):
```bash
./install-desktop.sh
# ลบออกภายหลัง: ./install-desktop.sh uninstall
```

---

## 3. คำสั่ง Build & Test

```bash
# รัน Unit Tests + Headless Skia Visual Tests ฝั่ง C# (.NET 8)
npm run test:linux
# หรือ: dotnet test linux/PartyKaraokeController.sln -c Release

# สร้างครบชุดตามสถาปัตยกรรมของเครื่องปัจจุบันอัตโนมัติ (x64 หรือ arm64)
npm run build:linux

# ระบุสถาปัตยกรรมเอง / Cross-build จากเครื่อง x64 ไปเป็น arm64 (เช่น เตรียมไฟล์ให้ Raspberry Pi หรือ Asahi Linux)
npm run build:linux:x64
npm run build:linux:arm64
# หรือ: TARGET_ARCH=arm64 bash linux/scripts/build-linux.sh

# สร้างเฉพาะโฟลเดอร์แอป (ข้ามการแพ็ก .deb/.tar.gz เพื่อเทสไว)
npm run build:linux:app
npm run build:linux:arm64:app

# อัปเดตเฉพาะ Engine ข้างในโฟลเดอร์แอปเดิม
npm run build:linux:engine
```

หากต้องการบันทึกภาพหน้าต่างที่เรนเดอร์จาก `VisualRenderTests`:
```bash
SAVE_SCREENSHOT_DIR=/tmp/pk-screens npm run test:linux
```

ผลลัพธ์จะถูกสร้างไว้ใน `dist-linux/` (ถูก ignore ใน `.gitignore` แล้ว)

---

## 4. รายละเอียดระบบเฉพาะ Linux

- **กันเครื่องหลับ:** ใช้ `systemd-inhibit --what=idle:sleep` ระหว่างที่เซิร์ฟเวอร์เปิดอยู่ และปล่อยสิทธิ์ทันทีเมื่อหยุด/ปิดแอป (ข้ามอย่างปลอดภัยหากระบบไม่มี `systemd-inhibit`)
- **เปิดเต็มจอ (Kiosk):** ตรวจหา Chrome / Chromium / Edge / Brave อัตโนมัติ (`--app --new-window --start-fullscreen`) และ fallback ไป `xdg-open` หากไม่พบ
- **System Tray:** รองรับผ่าน Avalonia `TrayIcon` — ค่าเริ่มต้น **ปิด** "ซ่อนลง System Tray เมื่อกดปิดหน้าต่าง" เพื่อความปลอดภัยบน GNOME ที่อาจไม่ได้เปิด Tray Extension (เปิดเองได้ในแท็บตั้งค่า)
- **Firewall:** แอปไม่เรียก `sudo`/`pkexec` แก้ Firewall อัตโนมัติ หากมือถือใน Wi-Fi สแกนเข้าไม่ได้บนเครื่องที่เปิด `ufw` ให้รัน `sudo ufw allow 3456/tcp` ด้วยตนเอง
- **License & Notices:** แพ็กเกจ `.tar.gz` แนบ `LICENSE`, `THIRD_PARTY_NOTICES.md`, `licenses/OFL-NotoSansThai.txt`, และ `engine/bin/NODE-LICENSE` มาให้ครบ (สำหรับ `.deb` จะติดตั้งไว้ใน `/usr/share/doc/party-karaoke/` ด้วย)
