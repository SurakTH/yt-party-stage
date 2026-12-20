# Third-Party Notices

**Party Karaoke (`yt-party-stage`)** is licensed under the [MIT License](LICENSE).
Binary releases and packaged builds include the following third-party software and font components:

| Component | Platforms | License | Notes |
| :--- | :--- | :--- | :--- |
| **Node.js Runtime** (v24 LTS) | macOS, Windows, Linux (`engine/bin/`) | MIT + bundled third-party licenses | See `engine/bin/NODE-LICENSE` (when bundled from official Node.js distribution) |
| **Core Engine npm dependencies** (`express`, `socket.io`, `qrcode`, `nanoid`, `yt-search`, and transitive packages) | macOS, Windows, Linux (`engine/node_modules/`) | MIT / ISC / BSD | Individual license files are preserved inside `engine/node_modules/` |
| **Web Client dependencies** (`react`, `react-dom`, `socket.io-client`, `lucide-react`, bundled in `client/dist/`) | macOS, Windows, Linux | MIT / ISC | Full license notices are available in their respective npm packages |
| **.NET 8 Runtime** (self-contained) | Windows, Linux | MIT | Copyright (c) .NET Foundation and Contributors |
| **Avalonia UI** (`11.2.5`) | Linux | MIT | Copyright (c) Avalonia Team |
| **SkiaSharp** (`2.88.9`) | Linux | MIT | Copyright (c) Microsoft Corporation / Skia contributors |
| **HarfBuzzSharp** (`7.3.0.3`) | Linux | MIT | Copyright (c) Microsoft Corporation / HarfBuzz contributors |
| **Tmds.DBus.Protocol** (`0.20.0`) | Linux | MIT | Copyright (c) Tom Deseyn |
| **QRCoder** (`1.6.0`) | Windows, Linux | MIT | Copyright (c) Raffael Herrmann |
| **Inter Font** (`Avalonia.Fonts.Inter`) | Linux | SIL Open Font License 1.1 | Embedded inside `Avalonia.Fonts.Inter` |
| **Noto Sans Thai Font** (`Regular`, `SemiBold`, `Bold`) | Linux | SIL Open Font License 1.1 | Full license text included as `OFL-NotoSansThai.txt` (and in `linux/src/PartyKaraokeController/Assets/Fonts/OFL.txt`) |

---

## Maintaining This File

Whenever a bundled runtime, native library, font, or major production dependency is added, removed, or changes license, update this file accordingly.
