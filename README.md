<p align="center">
  <img src="docs/assets/banner.jpg" alt="IV300 Converter" width="100%" />
</p>

<h1 align="center">IV300 Converter</h1>

<p align="center">
  Convert H.265/HEVC videos so they play cleanly over USB on the <strong>HT-IV300</strong>.<br/>
  <strong>Python / Qt 6</strong> desktop app (Windows, macOS, Linux) + native <strong>Kotlin</strong> Android app (7–17).
</p>

<p align="center">
  <img src="https://img.shields.io/badge/desktop-v2.5.0%20Python%20Qt6-3776ab?style=flat-square&logo=python&logoColor=white" alt="Desktop v2.5.0 Python Qt 6" />
  <img src="https://img.shields.io/badge/android-v2.5.0%20Kotlin-3ddc84?style=flat-square&logo=android&logoColor=white" alt="Android 7-17" />
  <img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT" />
</p>

---

## Download

| Platform | File | What you get |
| --- | --- | --- |
| Windows Setup Wizard | [`IV300-Converter-v2.5.0-win-x64-Setup.exe`](https://github.com/ItachiCanCode/IV300-converter-/releases/tag/v2.5.0) | Installer with Terms, folder picker, optional FFmpeg & uninstaller |
| Windows MSI Installer | [`IV300-Converter-v2.5.0-win-x64.msi`](https://github.com/ItachiCanCode/IV300-converter-/releases/tag/v2.5.0) | Selectable-feature MSI installer |
| Windows Standalone | [`IV300-Converter-v2.5.0-win-x64-Standalone.exe`](https://github.com/ItachiCanCode/IV300-converter-/releases/tag/v2.5.0) | Single-file portable app — no installer or `.bat` script |
| macOS / Linux (source) | [`IV300-Converter.zip`](public/downloads/IV300-Converter.zip) | Python / Qt 6 desktop source (`PySide6`) |
| Android (source) | [`IV300-Android-v2.5.0.zip`](public/downloads/IV300-Android-v2.5.0.zip) | Android Studio Kotlin source (v2.5.0, clean camcorder icon + original chimes) |

> **Building the v2.5.0 release:** Run **Actions → Build IV300 Converter v2.5 Releases** to compile the Windows Setup Wizard `.exe`, `.msi` installer, standalone `.exe`, macOS/Linux binaries, and Android APK/AAB directly in the cloud (no `.bat` builder scripts). Older v2.0–v2.2 binaries were purged for security. Checksums live in [`SHA256SUMS.txt`](public/downloads/SHA256SUMS.txt).

---

## Run It

### Desktop (Python / PySide6 Qt 6 · No `.bat` Builders)
For Windows, just download the **Setup Wizard `.exe`**, **`.msi` installer**, or **Standalone `.exe`** from GitHub Releases `v2.5.0`.

To run from source instead, install [Python 3.10+](https://www.python.org/downloads/) and FFmpeg, then run:
```bash
# Windows
winget install Gyan.FFmpeg

# macOS
brew install ffmpeg

# Ubuntu / Debian
sudo apt install ffmpeg

cd desktop
pip install -r requirements.txt
python3 IV300Converter.pyw
```
- **Shortcuts:** `1–5` switch tabs (`Pipeline` on `5`), `Ctrl/Cmd+K` opens the Command Palette, `Ctrl/Cmd+O` adds files, `Esc` closes drawers.
- **Tests:** `cd desktop && python3 -m unittest discover -s tests -v`

### Android (Native Kotlin)
- **Quick install:** Download the latest compiled APK from **Actions** / GitHub Releases.
- **In-app updates:** Existing Windows & Android users can check GitHub Releases anytime from **Settings → Updates & Version** (or opt into startup update checks).
- **Build yourself:** Open `android/` (or `IV300-Android-v2.5.0.zip`) in Android Studio with JDK 17.
- **Launch flow:** Opens straight into the converter (no forced welcome screen), supports share-sheet video import and launcher app shortcuts, asks for media & notification permissions once on first launch, and keeps Google account sign-in optional inside **Settings**.

---

## Separate Performance Tuning (PC vs Mobile)

- **PC / Desktop (Python / Qt 6):** GPU backend selector (`Auto GPU`, `NVENC`, `QuickSync`, `AMF`, `VideoToolbox`, `VAAPI`, `CPU x264`), CPU thread cap (`All` / `75%` / `50%` / `4`), 5-step speed presets (`UltraFast` → `Archive`), GPU decode assist (`-hwaccel auto`), and below-normal background priority.
- **Mobile / Android (Kotlin):** SoC hardware (`MediaCodec`) vs compatibility mode, **Thermal Guard** (`Strict` / `Balanced` / `Off`), **Battery Policy** (`Charging Only` / `Pause ≤ 30%` / `Allow`), **BIG.LITTLE Core Cap**, and mobile bitrate tiers (`~4 / ~6 / ~8.5 Mbps`).

---

## Features

- **In-App Updates & What's New:** HTTPS GitHub Releases update checker (allowlisted URLs, optional startup check) and **What's New in v2.5.0** dialog on both Windows and Android.
- **Native UI & Motion:** Built with Python + PySide6 (Qt 6) with crisp anti-aliased vector rendering, gliding XMB category ring, phosphor VFD panel, blue camcorder app icon, **Liquid Glass** default, accent color presets, Cinema Slate, Dark, Light themes, smooth 60fps transitions, and reduced-motion accessibility.
- **Optional System Tray:** Enable in **Pipeline** or **Settings** to hide the window to the tray on close so FFmpeg keeps converting in the background (with live progress tooltip + Show / Stop / Quit menu).
- **Video:** H.264 High@L4.1 (`yuv420p`) in MKV, Lanczos-scaled to 1080p max, target FPS cap (`Source`/`30`/`60`), optional deinterlace, sharpen, and 4K HDR → SDR tone-mapping (`zscale` + `hable`).
- **Audio DSP:** Keeps original, converts, or keeps both — AC-3, E-AC-3, or DTS 5.1 with surround upmix, stereo 2.0 downmix, dialogue boost (`+3`/`+6 dB`), Night Mode DRC, bass boost, lip-sync offset, and peak safety limiter.
- **Subtitles:** Keeps embedded tracks and auto-adds sidecar `.srt`/`.ass`/`.vtt` files (`.vtt` muxed as SRT), or burns a text subtitle into the video.
- **Queue & Diagnostics:** Drag-and-drop, live search, status filter chips, sorting (`Added`/`Name`/`Size`/`Status`), undo delete, right-click context menu, **Command Palette (`Ctrl/Cmd+K`)**, live output size estimates, **Retry Failed**, **Clear Done**, JSON **Export / Import**, local-only **Copy Diagnostics**, and safe `.mkv.part` atomic writes.

---

## License

MIT — see [`LICENSE`](LICENSE), [`TERMS.md`](TERMS.md), [`PRIVACY.md`](PRIVACY.md), and [`.github/SECURITY.md`](.github/SECURITY.md).
*FFmpeg is licensed separately under LGPL/GPL. Independent open-source project; not affiliated with any hardware or media-server vendor.*
