# แนวทางการพัฒนาและการออกเวอร์ชัน (Contributing & Release Guide)

เอกสารนี้กำหนดขอบเขตโครงสร้างโปรเจกต์ `yt-party-stage` และขั้นตอนการออกเวอร์ชัน (Release Checklist) เพื่อไม่ให้โค้ดฝั่ง Core และฝั่ง macOS Controller ปะปนกัน

---

## 1. ขอบเขตโฟลเดอร์ (Folder Ownership & Boundaries)

- **Core Cross-Platform Engine (ต้องรันได้ทั้ง macOS, Windows, Linux):**
  - `server/`, `client/`, `tests/`, `start-karaoke.bat`, `start-karaoke.sh`, `Start Karaoke.command`
  - **ห้าม** เพิ่ม npm dependency ที่ผูกกับ macOS หรือ native C++ เฉพาะ OS ลงใน `package.json` หลักโดยเด็ดขาด
- **macOS, Windows & Linux Controller Add-ons (ตัวครอบเสริมสำหรับ Desktop):**
  - โค้ดทั้งหมดของแอป Mac (SwiftUI, `Info.plist`, build scripts, icon generator) ต้องอยู่ภายในโฟลเดอร์ `macos/` เท่านั้น
  - โค้ดทั้งหมดของแอป Windows (C# / WPF, `.sln`, build scripts, icon generator) ต้องอยู่ภายในโฟลเดอร์ `windows/` เท่านั้น
  - โค้ดทั้งหมดของแอป Linux (C# / Avalonia UI, `.sln`, build scripts, icon generator, ฟอนต์ไทย) ต้องอยู่ภายในโฟลเดอร์ `linux/` เท่านั้น
- **Build Outputs (ห้าม commit เข้า Git):**
  - `dist-macos/`, `macos/build/`, `dist-windows/`, `windows/build/`, `dist-linux/`, `linux/build/`, `client/dist/`, `data/` ถูกตั้งค่าไว้ใน `.gitignore` แล้ว
- **License & Notices:**
  - หากมีการเพิ่มหรือเปลี่ยน runtime, library, ฟอนต์ หรือ production dependency ที่ถูกแพ็กไปกับแอป ต้องอัปเดต `THIRD_PARTY_NOTICES.md` ให้ตรงกันเสมอ

---

## 2. การปกป้องสัญญาเชื่อมต่อ (Controller API Contract)

- Endpoint `GET /api/controller/status` (`schemaVersion: 1`) คือสัญญาหลักระหว่าง Core Engine กับตัวควบคุม (เช่น `Party Karaoke.app`)
- **ห้ามลบหรือเปลี่ยนชื่อฟีลด์เดิม** (`ok`, `schemaVersion`, `appVersion`, `port`, `urls.*`, `summary.*`) โดยไม่เพิ่มเลข `schemaVersion` และยังคงความเข้ากันได้ย้อนหลัง (สามารถเพิ่มฟีลด์ใหม่ได้เสมอ)
- ตัวแปรสภาพแวดล้อมสำหรับ Data Directory: `KARAOKE_DATA_DIR` และ `DATA_FILE_PATH`

---

## 3. กติกา Branch & Release Checklist

1. **ห้ามพัฒนาหรือ commit งานค้างตรงเข้า `main`** — ให้แตก branch ใหม่ (`feat/...` หรือ `fix/...`) เสมอ
2. **Semantic Versioning (`MAJOR.MINOR.PATCH`):**
   - `PATCH` (`2.1.1`): แก้บั๊ก / ปรับปรุงย่อย
   - `MINOR` (`2.2.0`): เพิ่มฟีเจอร์ใหม่ที่เข้ากันได้กับเดิม
   - `MAJOR` (`3.0.0`): เปลี่ยนโครงสร้างใหญ่หรือ Breaking Change
3. **Single Source of Truth:** เลขเวอร์ชันใน `package.json` และ `client/package.json` ต้องตรงกันเสมอ

### ขั้นตอนก่อน Merge & Tag บน `main`

```bash
# 1. อัปเดตเลขเวอร์ชันให้ตรงกันทั้งโปรเจกต์
npm run version:bump -- X.Y.Z

# 2. อัปเดต CHANGELOG.md เพิ่มหัวข้อ ## [X.Y.Z] - YYYY-MM-DD

# 3. ตรวจสอบเลขเวอร์ชัน, CHANGELOG, และรัน Automated Tests ทั้งหมด
npm run release:check

# 4. (ถ้าอยู่บน Mac) ทดสอบ Build หน้าเว็บและ Mac App
npm run build
npm run build:mac:app

# 5. Merge เข้า main แล้วติด Tag + Push (GitHub Actions จะออก Release และแนบ DMG ให้อัตโนมัติ)
git checkout main
git merge --no-ff feat/your-branch
git tag -a vX.Y.Z -m "Release vX.Y.Z"
git push origin main --follow-tags
```
