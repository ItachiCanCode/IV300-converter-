<p align="center">
  <img src="docs/assets/banner.jpg" alt="IV300 Converter" width="100%" />
</p>

<h1 align="center">IV300 Converter</h1>

<p align="center">
  Convert 4K HDR H.265/HEVC videos into HT-IV300 USB-compatible 1080p H.264/MKV with 5.1 surround.<br/>
  <strong>Electron v2.6.0</strong> desktop (Windows &amp; Linux; macOS CI) · <strong>Android v2.6.0</strong> (full-GPL FFmpeg 16KB) · <strong>Python / Qt 6 v2.6.0</strong> source.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/desktop-v2.6.0%20Electron-111827?style=flat-square&logo=electron&logoColor=white" alt="Desktop v2.6.0 Electron" />
  <img src="https://img.shields.io/badge/android-v2.6.0%20FFmpeg%2016KB-3ddc84?style=flat-square&logo=android&logoColor=white" alt="Android v2.6.0 Full FFmpeg" />
  <img src="https://img.shields.io/badge/python--qt6-v2.6.0-3776ab?style=flat-square&logo=python&logoColor=white" alt="Python Qt 6 v2.6.0" />
  <img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT" />
</p>

---

## Downloads

### Desktop v2.6.0 (Live on GitHub Releases)
| Platform | Asset | Size |
| --- | --- | --- |
| Windows Setup (`.exe`) | [`IV300.Converter-2.6.0-win-x64-Setup.exe`](https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.6.0/IV300.Converter-2.6.0-win-x64-Setup.exe) | 99.92 MB |
| Windows Installer (`.msi`) | [`IV300.Converter-2.6.0-win-x64.msi`](https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.6.0/IV300.Converter-2.6.0-win-x64.msi) | 110.29 MB |
| Linux AppImage (`.AppImage`) | [`IV300.Converter-2.6.0-linux-x86_64.AppImage`](https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.6.0/IV300.Converter-2.6.0-linux-x86_64.AppImage) | 133.72 MB |
| Linux Debian/Ubuntu (`.deb`) | [`IV300.Converter-2.6.0-linux-amd64.deb`](https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.6.0/IV300.Converter-2.6.0-linux-amd64.deb) | 89.88 MB |
| Checksums | [`SHA256SUMS-electron.txt`](https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.6.0/SHA256SUMS-electron.txt) | SHA-256 |

### Android v2.6.0 (Live on GitHub Releases · Full FFmpeg 16KB)
| Variant | Asset | Notes |
| --- | --- | --- |
| Android APK (Universal) | [`IV300-Converter-v2.6.0-universal-debug.apk`](https://github.com/ItachiCanCode/IV300-converter-/releases/download/v2.6.0/IV300-Converter-v2.6.0-universal-debug.apk) | 230.43 MB · `ffmpeg-kit-main-full-gpl-16kb:6.1.4` + `NotoSansCJK` fonts |

### Source Archive & Prior Releases
- [`IV300-Converter.zip`](public/downloads/IV300-Converter.zip) (`382 KB`, SHA-256 in [`SHA256SUMS.txt`](public/downloads/SHA256SUMS.txt))
- Older v2.5.0 installers remain on the [v2.5.0 release](https://github.com/ItachiCanCode/IV300-converter-/releases/tag/v2.5.0).

---

## Key Features (v2.6.0)

- **Cross-App Parity:** Electron Desktop (`src/` + `electron/`), Python / Qt 6 Desktop (`desktop/iv300/`), and Android (`android/`) share matching v2.6.0 presets, Plex rules, FAT32 safety checks, and subtitle tooling.
- **Video & Hardware Diagnostics:** H.264 High@L4.1 / L4.2 (`yuv420p`) MKV/MP4 with HDR → SDR tone mapping, deinterlace, sharpen, NVENC / QuickSync / AMF / VideoToolbox / VAAPI / CPU x264 pipelines, plus hardware capability & 16KB page-size verification.
- **Audio DSP, Real-Audio VFD & Live A/B Audition:** Surround 5.1 upmix, stereo 2.0 downmix, Dialogue Boost (`+3/+6 dB`), Night Mode DRC, and Bass Boost; VFD panel with real Web Audio API input (`Synth` / `Mic` / `File`), `Sub`/`Mid`/`High` band sliders, and `Decay`/`Latch`/`Off` peak hold; 6-channel discrete meter with stereo-panned sweep test tones and live Web Audio `A·Raw` vs `B·DSP` auditioning.
- **Batch Queue & USB Preflight:** Drag-and-drop video metadata probing, live search, status filter chips (`All` / `Queued` / `Done` / `Issues`), sorting, undoable delete, per-file FFmpeg command inspector, total projected output size with **FAT32 4 GB** (`exFAT / NTFS`) recommendation, full-queue `Batch .sh` export, and `.queue.json` backup/restore.
- **Subtitles (SRT / VTT) Validator & Auto-Fix:** Drag-and-drop validator checking UTF-8 BOM, timing overlaps, inverted cues, and line length (>46 chars), with 1080p burn-in preview and **non-destructive** `±5s` time-shift & Auto-Fix `.fixed.srt` export (leaving source files untouched).
- **Profiles, Presets & Command Palette:** One-click Cinema Presets (`Fast USB`, `HDR Archival`, `Late Night`, `DTS Cinema`, `CPU Safe`), cross-app `iv300-ffmpeg-profile/v1` `.iv300.json` **import & export**, `Ctrl/Cmd+K` Command Palette, automatic `localStorage` persistence, and **v2.6.0 What's New** dialog with in-app update checking.
- **Multi-Line Batch Library Parser:** Parse up to 60 release filenames at once into Plex & HT-IV300 USB folder structures with path-safety checks, Copy Paths, CSV export, and safe `.sh` rename script export.

---

## Website & Local Development

The live site (`https://iv300-converter.ai.studio`) uses the **Obsidian Crystal-Black** design with live **Android APK** and **Desktop Studio** previews, interactive batch Plex/library naming parser, platform install guides, and SHA-256-verified downloads.

```bash
npm install
npm run dev        # Vite dev server on :3000
npm run lint       # TypeScript type-check (tsc --noEmit)
npm run build      # Production build (dist/)
npx tsx --test src/utils/iv300Logic.test.ts src/utils/iv300Engine.test.ts src/utils/subtitleValidator.test.ts
```

### Electron Desktop Shell
- `electron/main.ts` enables hardened `contextIsolation`, `media-src blob: data:` CSP (for local video/audio inspection), native Save dialogs for `.json`, `.csv`, `.sh`, `.md`, and `.txt`, native menu action routing (`Cmd/Ctrl+K`, exports, downloads), system tray state sync, and `electron/tsconfig.json` targeting `Node16` (TypeScript 7 compatible).

### Python / Qt 6 Desktop (v2.6.0 · Optional Source Run)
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
- **`.github/workflows/build-release.yml`** — Legacy Windows PyInstaller/WiX/Inno Setup release pipeline (fixed action versions).
- **`.github/workflows/deploy-pages.yml`** — Builds and deploys the web app to GitHub Pages (fixed action versions).

---

## License

MIT — see [`LICENSE`](LICENSE), [`TERMS.md`](TERMS.md), [`PRIVACY.md`](PRIVACY.md), [`CHANGELOG.md`](CHANGELOG.md), and [`.github/SECURITY.md`](.github/SECURITY.md).
*FFmpeg and FFmpegKit are licensed separately under LGPL/GPL v3; Noto Sans CJK is licensed under SIL OFL 1.1. Independent open-source project; not affiliated with any hardware or media-server vendor.*
