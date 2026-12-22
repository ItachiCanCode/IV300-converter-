<p align="center">
  <img src="docs/assets/banner.jpg" alt="IV300 Converter" width="100%" />
</p>

<h1 align="center">IV300 Converter</h1>

<p align="center">
  Convert H.265/HEVC videos so they play cleanly over USB on the <strong>HT-IV300</strong>.<br/>
  Native <strong>Rust</strong> desktop app (Windows, macOS, Linux) + native <strong>Kotlin</strong> Android app (7–17).
</p>

<p align="center">
  <img src="https://img.shields.io/badge/desktop-v2.4.0%20Rust-f97316?style=flat-square" alt="Desktop v2.4.0 Rust" />
  <img src="https://img.shields.io/badge/android-v2.3.1%20Kotlin-3ddc84?style=flat-square&logo=android&logoColor=white" alt="Android 7-17" />
  <img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT" />
</p>

---

## Download

| Platform | File | What you get |
| --- | --- | --- |
| Windows x64 | [`IV300-Converter-v2.3-win-x64.zip`](public/downloads/IV300-Converter-v2.3-win-x64.zip) | Native Rust desktop source (`desktop/`) + `.msi` builder |
| Windows ARM64 | [`IV300-Converter-v2.3-win-arm64.zip`](public/downloads/IV300-Converter-v2.3-win-arm64.zip) | Same, for ARM64 laptops |
| Windows x86 | [`IV300-Converter-v2.3-win-x86.zip`](public/downloads/IV300-Converter-v2.3-win-x86.zip) | Same, for 32-bit Windows |
| macOS / Linux | [`IV300-Converter.zip`](public/downloads/IV300-Converter.zip) | Universal native Rust desktop source |
| Android (source) | [`IV300-Android-v2.3.zip`](public/downloads/IV300-Android-v2.3.zip) | Android Studio Kotlin source (v2.3.1) |
| Android APK (v2.2) | [`IV300-Converter-v2.2-universal.apk`](public/downloads/IV300-Converter-v2.2-universal.apk) | Ready-to-install signed APK |
| Android AAB (v2.2) | [`IV300-Converter-v2.2-playstore.aab`](public/downloads/IV300-Converter-v2.2-playstore.aab) | Signed Play Store bundle |

> **Want prebuilt binaries?** Go to **Actions → Build IV300 Converter v2.4 Releases** for compiled Windows `.exe`/`.msi`, macOS, Linux, and Android artifacts. Checksums live in [`SHA256SUMS.txt`](public/downloads/SHA256SUMS.txt).

---

## Run It

### Desktop (Native Rust · Zero HTML / Zero Python)
Install [Rust](https://rustup.rs/) and FFmpeg, then run:
```bash
# Windows
winget install Gyan.FFmpeg

# macOS
brew install ffmpeg

# Ubuntu / Debian
sudo apt install ffmpeg libgtk-3-dev libxkbcommon-dev libwayland-dev libgl1-mesa-dev libayatana-appindicator3-dev pkg-config

cd desktop
cargo run --release
```
- **Shortcuts:** `1–6` switch tabs (`PC Perf` on `3`), `Ctrl/Cmd+O` adds files, `Esc` closes popups.
- **Windows Setup Wizard (`.exe`):** Run `desktop\build_setup.bat` (Inno Setup 6) for a full wizard with **Terms acceptance**, **custom install folder**, **optional components** (shortcuts, auto-start, optional FFmpeg via `winget`), and a **built-in uninstaller**.
- **Windows MSI:** Run `desktop\build_msi.bat` (requires .NET 8 + WiX v4) for a `WixUI_FeatureTree` installer.
- **Tests:** `cd desktop && cargo test`

### Android (Native Kotlin)
- **Quick install:** Download the compiled APK from **Actions** or [`IV300-Converter-v2.2-universal.apk`](public/downloads/IV300-Converter-v2.2-universal.apk).
- **Build yourself:** Open `android/` (or `IV300-Android-v2.3.zip`) in Android Studio with JDK 17.
- **Launch flow:** Opens straight into the converter (no forced welcome screen), asks for media & notification permissions once on first launch, and keeps Google account sign-in optional inside **Settings**.

---

## Separate Performance Tuning (PC vs Mobile)

- **PC / Desktop (Rust):** GPU backend selector (`Auto GPU`, `NVENC`, `QuickSync`, `AMF`, `VideoToolbox`, `VAAPI`, `CPU x264`), CPU thread cap (`All` / `75%` / `50%` / `4`), 5-step speed presets (`UltraFast` → `Archive`), GPU decode assist (`-hwaccel auto`), and below-normal background priority.
- **Mobile / Android (Kotlin):** SoC hardware (`MediaCodec`) vs compatibility mode, **Thermal Guard** (`Strict` / `Balanced` / `Off`), **Battery Policy** (`Charging Only` / `Pause ≤ 30%` / `Allow`), **BIG.LITTLE Core Cap**, and mobile bitrate tiers (`~4 / ~6 / ~8.5 Mbps`).

---

## Features

- **Native UI:** Built with Rust `eframe`/`egui` (zero HTML/WebView) with the blue camcorder app icon, **Liquid Glass** default (`#2997FF`), Cinema Slate, Dark, and Light themes.
- **Optional System Tray:** Enable in **PC Perf** or **Settings** to hide the window to the tray on close so FFmpeg keeps converting in the background (with live progress tooltip + Show / Stop / Quit menu).
- **Video:** H.264 High@L4.1 (`yuv420p`) in MKV, Lanczos-scaled to 1080p max, optional 4K HDR → SDR tone-mapping (`zscale` + `hable`).
- **Audio:** Keeps original, converts, or keeps both — AC-3, E-AC-3, or DTS 5.1 with optional stereo-to-5.1 upmix.
- **Subtitles:** Keeps embedded tracks and auto-adds sidecar `.srt`/`.ass`/`.vtt` files (`.vtt` muxed as SRT), or burns a text subtitle into the video.
- **Queue:** Drag-and-drop, live output size estimates, **Retry Failed**, **Clear Done**, JSON **Export / Import**, safe `.mkv.part` atomic writes.

---

## License

MIT — see [`LICENSE`](LICENSE), [`TERMS.md`](TERMS.md), [`PRIVACY.md`](PRIVACY.md), and [`.github/SECURITY.md`](.github/SECURITY.md).
*FFmpeg is licensed separately under LGPL/GPL. Independent open-source project; not affiliated with any hardware or media-server vendor.*
