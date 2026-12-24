# Party Karaoke — macOS Controller App (`macos/`)

แอป macOS แบบ Native SwiftUI (`Party Karaoke.app`) ที่ทำหน้าที่เป็น **ตัวควบคุม (Controller + Menu Bar)** และพก Node.js runtime (`arm64`) + Engine ของ `yt-party-stage` มาครบจบใน `.app` เดียว

- **ติดตั้งผ่าน Homebrew (ตัวเลือกเสริม):**
  ```bash
  brew tap SurakTH/yt-party-stage https://github.com/SurakTH/yt-party-stage
  brew trust surakth/yt-party-stage   # สำหรับ Homebrew 7+
  brew install --cask party-karaoke
  # อัปเดตเวอร์ชันใหม่: brew upgrade --cask party-karaoke
  ```

---

## 1. ขอบเขตโค้ด & สถาปัตยกรรม

- โค้ด Mac ทั้งหมดอยู่ใน `macos/` เพื่อไม่กระทบการรันบน Windows/Linux
- **ตำแหน่งข้อมูลผู้ใช้ (Persistence):** เก็บไว้ที่ `~/Library/Application Support/Party Karaoke/` (`data/state.json`, `data/uploads/`, และ `controller-config.json`) จึงสามารถอัปเดต `.app` เวอร์ชันใหม่ลากทับใน `/Applications` ได้โดยข้อมูลคิวและตารางกิจกรรมไม่หาย
- **สัญญาเชื่อมต่อ (Contract):** คุยกับ Engine ผ่าน `GET /api/controller/status` (`schemaVersion: 1`) พร้อม fallback ไป `/api/state` และอ่านข้อมูลพื้นฐานจาก `engine.json`

---

## 2. คำสั่ง Build & Test

```bash
# รัน Unit Tests ฝั่ง Swift (XCTest)
npm run test:mac
# หรือ: swift test --package-path macos

# สร้างครบชุด: client/dist + Party Karaoke.app + Party-Karaoke-<version>-macos-arm64.dmg + SHA256SUMS.txt
npm run build:mac

# สร้างเฉพาะ .app (ข้ามการแพ็ก .dmg เพื่อเทสไว)
npm run build:mac:app

# อัปเดตเฉพาะ Engine ข้างใน .app เดิม (แก้เว็บ/Server แล้วเทสในไม่กี่วินาที)
npm run build:mac:engine
```

นอกจากนี้แอปยังรองรับป้ายแสดงสถานะโหมด YouTube API (`โหมด Official API` / `โหมด Scrape Guard`) ในหน้าตั้งค่า และปุ่ม **ตรวจสอบเวอร์ชันใหม่** จาก GitHub Releases ในแท็บ **ขั้นสูง** และเมนู **Party Karaoke → ตรวจสอบเวอร์ชันใหม่...**

> **หมายเหตุสำหรับเครื่องที่ใช้ Homebrew Node:** สคริปต์ `build-macos.sh` จะตรวจ `otool -L` ให้อัตโนมัติ หาก `node` ในเครื่องเป็นแบบ Dynamic Linking (เช่น Homebrew) ระบบจะดาวน์โหลด Official Standalone Node.js `arm64` (`BUNDLED_NODE_VERSION`, ค่าเริ่มต้น `24.24.0`) พร้อมตรวจ SHA-256 และแคชไว้ที่ `~/.cache/yt-party-stage/node` ให้เอง เพื่อให้ `.app` ที่ได้เปิดใช้งานได้บน Mac ทุกเครื่องโดยไม่ต้องลง Node.js หรือ Homebrew

ไฟล์ผลลัพธ์จะถูกสร้างไว้ใน `dist-macos/` (ถูก ignore ใน `.gitignore` แล้ว)

---

## 3. เทสโค้ดระหว่างพัฒนา (Dev Loop)

นอกจาก `npm run build:mac:engine` แล้ว สามารถเปิดแอป `Party Karaoke.app` → **ตั้งค่า → แท็บ "ขั้นสูง"** → เปลี่ยน **แหล่ง Engine** เป็น **"โฟลเดอร์ภายนอก (Custom)"** แล้วชี้มาที่โฟลเดอร์ repo นี้ได้โดยตรง (อย่าลืม `npm run build` เมื่อแก้ฝั่ง `client/`)

---

## 4. Gatekeeper & การ Sign แจกจ่าย

- ค่าเริ่มต้นสคริปต์จะ Sign แบบ Ad-hoc (`CODESIGN_IDENTITY="-"`)
- สำหรับผู้รับที่โหลด `.dmg` ไปเปิดครั้งแรกบนเครื่องอื่น หาก macOS แจ้งเตือนความปลอดภัย ให้กด **System Settings → Privacy & Security → Open Anyway** แค่ครั้งแรกครั้งเดียว
- หากมี Apple Developer ID และ Notary Profile สามารถสั่ง Sign + Notarize อัตโนมัติได้ด้วย:
  ```bash
  CODESIGN_IDENTITY="Developer ID Application: Your Name (TEAMID)" \
  APPLE_NOTARY_PROFILE="your-notary-profile" \
  npm run build:mac
  ```
