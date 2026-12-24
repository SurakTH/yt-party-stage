# Party Karaoke — Windows 11 Controller App (`windows/`)

แอป Windows แบบ Native WPF (.NET 8 Self-Contained, `win-x64` และ `win-arm64` Preview) ที่ทำหน้าที่เป็น **ตัวควบคุม (Controller + System Tray)** และพก Node.js 24 LTS runtime + Engine ของ `yt-party-stage` มาครบจบในโฟลเดอร์เดียว (เครื่องปลายทางไม่ต้องลง Node.js หรือ .NET เพิ่ม)

> [!NOTE]
> **Windows ARM64 (`Party-Karaoke-<version>-windows-arm64.zip` — Preview / CI-verified):** ผ่านการ build, unit test และ engine smoke test บน `windows-11-arm` ของ GitHub Actions โดยตรง หากใช้งานบนเครื่อง ARM64 แล้วพบปัญหาเฉพาะทางสามารถสลับไปใช้รุ่น `windows-x64` ผ่าน Prism emulation ได้เช่นกัน

---

## 1. ขอบเขตโค้ด & สถาปัตยกรรม

- โค้ด Windows ทั้งหมดอยู่ใน `windows/` เพื่อไม่กระทบ Core Engine (`server/`, `client/`, `tests/`) และฝั่ง `macos/`
- **ตำแหน่งข้อมูลผู้ใช้ (Persistence):** เก็บไว้ที่ `%LOCALAPPDATA%\Party Karaoke\` (`data\state.json`, `data\uploads\`, และ `controller-config.json`) จึงสามารถอัปเดตเวอร์ชันใหม่ทับโฟลเดอร์เดิมได้โดยข้อมูลคิวและตารางกิจกรรมไม่หาย
- **สัญญาเชื่อมต่อ (Contract):** คุยกับ Engine ผ่าน `GET /api/controller/status` (`schemaVersion: 1`) พร้อม fallback ไป `/api/state` และอ่านข้อมูลพื้นฐานจาก `engine.json`
- **ความปลอดภัยของโปรเซส:** ใช้ Win32 Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`) ผูกกับ `node.exe` เพื่อกันโปรเซสค้างถือพอร์ตเมื่อปิดแอป

---

## 2. คำสั่ง Build & Test

```powershell
# รัน Unit Tests ฝั่ง C# (.NET 8)
dotnet test windows\PartyKaraokeController.sln -c Release

# สร้างครบชุดตามสถาปัตยกรรมเครื่องปัจจุบันอัตโนมัติ (x64 หรือ arm64) + .zip + SHA256SUMS
npm run build:win

# ระบุสถาปัตยกรรมเอง / Cross-build จากเครื่อง x64 ไปเป็น arm64 (ดาวน์โหลด Node.js win-arm64 พร้อมตรวจ SHA-256 อัตโนมัติ)
npm run build:win:x64
npm run build:win:arm64

# สร้างเฉพาะโฟลเดอร์แอป (ข้ามการบีบอัด .zip เพื่อเทสไว)
npm run build:win:app
npm run build:win:arm64:app

# อัปเดตเฉพาะ Engine ข้างในโฟลเดอร์แอปเดิม (แก้เว็บ/Server แล้วเทสในไม่กี่วินาที)
npm run build:win:engine
```

ผลลัพธ์จะถูกสร้างไว้ใน `dist-windows/` (`Party-Karaoke-<version>-windows-<arch>.zip`, ถูก ignore ใน `.gitignore` แล้ว) หากต้องการสร้างตัวติดตั้ง `.exe` ด้วย Inno Setup 6 สามารถรัน `powershell -NoProfile -ExecutionPolicy Bypass -File windows/scripts/build-windows.ps1 -Arch x64 -BuildInstaller` (หรือ `-Arch arm64`)

---

## 3. เทสโค้ดระหว่างพัฒนา (Dev Loop)

นอกจาก `npm run build:win:engine` แล้ว สามารถเปิดแอป `Party Karaoke.exe` → แท็บ **ตั้งค่า & ข้อมูล** → แท็บย่อย **ขั้นสูง** → เปลี่ยน **แหล่ง Engine** เป็น **"โฟลเดอร์ภายนอก (Custom)"** แล้วชี้มาที่โฟลเดอร์ repo นี้ได้โดยตรง (อย่าลืม `npm run build` เมื่อแก้ฝั่ง `client/`)

---

## 4. จอทีวี HDMI, Windows Firewall & SmartScreen

- **เลือกจอทีวี (HDMI Multi-Monitor Kiosk):** ในแท็บ **ตั้งค่า & ข้อมูล → ทั่วไป** สามารถเลือกจอเป้าหมายสำหรับปุ่ม **เต็มจอ (Kiosk)** (ค่าเริ่มต้นจะเลือกจอที่ 2 อัตโนมัติเมื่อต่อทีวี/โปรเจกเตอร์) โดยกด **`F11`** เพื่อเข้า/ออกจากโหมดเต็มจอ และกด **`Esc`** เพื่อปิดแผงควบคุมบนหน้า `/tv`
- **Windows Firewall (Wi-Fi LAN):** ในแท็บ **ตั้งค่า & ข้อมูล → ทั่วไป** มีตัวตรวจสถานะและปุ่ม **อนุญาตพอร์ตผ่าน Firewall** (ขอสิทธิ์ UAC เฉพาะตอนกด, ลบกฎซ้ำให้อัตโนมัติ) เพื่อเปิด Inbound TCP บนโปรไฟล์ Private ให้มือถือเพื่อนใน Wi-Fi สแกนเข้าได้
- **ตรวจสอบอัปเดต:** ในแท็บ **ตั้งค่า & ข้อมูล → ขั้นสูง** มีปุ่ม **ตรวจสอบเวอร์ชันใหม่** เพื่อเช็ก Release ล่าสุดจาก GitHub
- **Windows SmartScreen:** หากดาวน์โหลดไฟล์ `.zip` จาก GitHub Releases ไปเปิดครั้งแรกแล้ว Windows SmartScreen แจ้งเตือน ให้กด **More info → Run anyway** เพียงครั้งเดียว
