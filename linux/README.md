# Party Karaoke — Linux Controller App (`linux/`)

แอป Linux แบบ **Avalonia UI (.NET 8 Self-Contained, `linux-x64`)** ที่ทำหน้าที่เป็นตัวควบคุม (Controller + System Tray) และพก **Node.js 24 LTS runtime** + Engine ของ `yt-party-stage` + **ฟอนต์ไทย `Noto Sans Thai` (SIL OFL)** มาครบจบในตัวเดียว (เครื่องปลายทางไม่ต้องลง Node.js, .NET หรือฟอนต์ไทยเพิ่ม)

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

### Ubuntu / Debian / Linux Mint / Pop!_OS (`.deb`)
```bash
sudo apt install ./party-karaoke_<version>_amd64.deb
```
หลังติดตั้งสามารถเปิด **Party Karaoke** จากเมนูแอปหรือพิมพ์ `party-karaoke` ใน Terminal

### Distro อื่นๆ (Fedora, Arch, ฯลฯ — Portable `.tar.gz`)
```bash
tar -xzf Party-Karaoke-<version>-linux-x64.tar.gz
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

# สร้างครบชุด: client/dist + party-karaoke + Node.js 24 LTS + .deb + .tar.gz + SHA256SUMS-linux.txt
npm run build:linux

# สร้างเฉพาะโฟลเดอร์แอป (ข้ามการแพ็ก .deb/.tar.gz เพื่อเทสไว)
npm run build:linux:app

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
