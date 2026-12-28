<p align="center">
  <img src="docs/assets/banner.jpg" alt="IV300 Converter" width="100%" />
</p>

<h1 align="center">IV300 Converter</h1>

<p align="center">
  Convert 4K HDR H.265/HEVC videos into HT-IV300 USB-compatible 1080p H.264/MKV with 5.1 surround.<br/>
  <strong>Electron v2.6.0</strong> desktop (Windows &amp; Linux; macOS CI) · <strong>Android v2.6.0</strong> (full-GPL FFmpeg 16KB) · <strong>Python / Qt 6 v2.5.0</strong> source.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/desktop-v2.6.0%20Electron-111827?style=flat-square&logo=electron&logoColor=white" alt="Desktop v2.6.0 Electron" />
  <img src="https://img.shields.io/badge/android-v2.6.0%20FFmpeg%2016KB-3ddc84?style=flat-square&logo=android&logoColor=white" alt="Android v2.6.0 Full FFmpeg" />
  <img src="https://img.shields.io/badge/legacy-v2.5.0%20Python%20Qt6-3776ab?style=flat-square&logo=python&logoColor=white" alt="Python Qt 6 v2.5.0" />
  <img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT" />
</p>

---

## Downloads

### Desktop v2.6.0 (Live on GitHub Releases)
| Platform | Asset | Size |
| --- | --- | --- |
| Windows Setup (`.exe`) | [`IV300.Converter-2.6.0-win-x64-Setup.exe`](https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.6.0/IV300.Converter-2.6.0-win-x64-Setup.exe) | 99.75 MB |
| Windows Installer (`.msi`) | [`IV300.Converter-2.6.0-win-x64.msi`](https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.6.0/IV300.Converter-2.6.0-win-x64.msi) | 110.12 MB |
| Linux AppImage (`.AppImage`) | [`IV300.Converter-2.6.0-linux-x86_64.AppImage`](https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.6.0/IV300.Converter-2.6.0-linux-x86_64.AppImage) | 133.44 MB |
| Linux Debian/Ubuntu (`.deb`) | [`IV300.Converter-2.6.0-linux-amd64.deb`](https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.6.0/IV300.Converter-2.6.0-linux-amd64.deb) | 89.77 MB |
| Checksums | [`SHA256SUMS-electron.txt`](https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.6.0/SHA256SUMS-electron.txt) | SHA-256 |

### Android (Live v2.5.0 · Ready-to-Build v2.6.0 Full FFmpeg Workflow)
| Variant | Asset | Notes |
| --- | --- | --- |
| Android APK (Debug, installable) | [`IV300-Converter-v2.5.0-universal-debug.apk`](https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.5.0/IV300-Converter-v2.5.0-universal-debug.apk) | 8.38 MB · live on v2.5.0 |
| Android APK (Unsigned release) | [`IV300-Converter-v2.5.0-universal-unsigned.apk`](https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.5.0/IV300-Converter-v2.5.0-universal-unsigned.apk) | 3.00 MB · ARM64 / ARMv7 / x86 |
| Android Source ZIP | [`IV300-Android-v2.5.0.zip`](public/downloads/IV300-Android-v2.5.0.zip) | 548 KB · SHA-256 verified |
| Android v2.6.0 (Full FFmpeg 16KB) | Run **Actions → Build & Release IV300 Android (v2.6.0 Full FFmpeg)** | Bundles `ffmpeg-kit-main-full-gpl-16kb:6.1.4` + `NotoSansCJK` subtitle fonts (~225–230 MB universal APK, zero fake padding) |

### Legacy Source (macOS / Python Qt 6 v2.5.0)
- [`IV300-Converter.zip`](public/downloads/IV300-Converter.zip) (`382 KB`, SHA-256 in [`SHA256SUMS.txt`](public/downloads/SHA256SUMS.txt))
- Older v2.5.0 Windows Python/Qt 6 installers remain on the [v2.5.0 release](https://github.com/ItachiCanCode/IV300-converter-/releases/tag/v2.5.0).

---

## Website & Local Development

The live site (`https://iv300-converter.ai.studio`) uses the **Obsidian Crystal-Black** design with live **Android APK** and **Desktop Studio** previews, interactive Plex/library naming parser, platform install guides, and SHA-256-verified downloads.

```bash
npm install
npm run dev        # Vite dev server on :3000
npm run lint       # TypeScript type-check (tsc --noEmit)
npm run build      # Production build (dist/)
npx tsx --test src/utils/iv300Logic.test.ts src/utils/iv300Engine.test.ts
```

### Python / Qt 6 Desktop (Optional Source Run)
```bash
cd desktop
pip install -r requirements.txt
python3 IV300Converter.pyw
python3 -m unittest discover -s tests -v
```

### Android Build (v2.6.0 · Full FFmpeg 16KB)
Open `android/` in Android Studio (JDK 17, `minSdk = 24`, `targetSdk = 36`, `versionCode = 9`, `versionName = "2.6.0"`).
- Native FFmpeg runtime: `io.github.jamaismagic.ffmpeg:ffmpeg-kit-main-full-gpl-16kb:6.1.4` (NDK r27d, 16KB page-aligned across `arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`).
- Subtitle fonts: `build-android.yml` downloads `NotoSansCJK-Regular.ttc` & `NotoSansCJK-Bold.ttc` (OFL-1.1) into `android/app/src/main/assets/fonts/` for `libass` burn-in.
- Third-party notices: [`android/app/src/main/assets/NOTICE-FFMPEG.txt`](android/app/src/main/assets/NOTICE-FFMPEG.txt).

---

## CI/CD Workflows
- **`.github/workflows/build-electron.yml`** — Builds, tests, prints per-layer size telemetry, and publishes Windows, macOS (using `public/icon-512.png`), and Linux installers.
- **`.github/workflows/build-android.yml`** — Builds, tests, bundles Noto Sans CJK subtitle fonts, prints per-ABI FFmpeg size telemetry, and attaches Android v2.6.0 APKs/AAB to the `v2.6.0` release.
- **`.github/workflows/build-release.yml`** — Legacy v2.5.0 release pipeline (fixed action versions).
- **`.github/workflows/deploy-pages.yml`** — Builds and deploys the web app to GitHub Pages (fixed action versions).

---

## License

MIT — see [`LICENSE`](LICENSE), [`TERMS.md`](TERMS.md), [`PRIVACY.md`](PRIVACY.md), and [`.github/SECURITY.md`](.github/SECURITY.md).
*FFmpeg and FFmpegKit are licensed separately under LGPL/GPL v3; Noto Sans CJK is licensed under SIL OFL 1.1. Independent open-source project; not affiliated with any hardware or media-server vendor.*
