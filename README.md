<p align="center">
  <img src="docs/assets/banner.jpg" alt="IV300 Converter" width="100%" />
</p>

<h1 align="center">IV300 Converter</h1>

<p align="center">
  Convert H.265/HEVC videos so they play cleanly over USB on the <strong>Sony HT-IV300</strong>.<br/>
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
| Windows ARM64 | [`IV300-Converter-v2.3-win-arm64.zip`](public/downloads/IV300-Converter-v2.3-win-arm64.zip) | Same, for Snapdragon X laptops |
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
sudo apt install ffmpeg libgtk-3-dev libxkbcommon-dev libwayland-dev libgl1-mesa-dev pkg-config

cd desktop
cargo run --release
```
- **Shortcuts:** `1–5` switch tabs, `Ctrl/Cmd+O` adds files, `Esc` closes popups.
- **Windows MSI:** Run `desktop\build_msi.bat` (requires .NET 8 + WiX v4).
- **Tests:** `cd desktop && cargo test`

### Android (Native Kotlin)
- **Quick install:** Download the compiled APK from **Actions** or [`IV300-Converter-v2.2-universal.apk`](public/downloads/IV300-Converter-v2.2-universal.apk).
- **Build yourself:** Open `android/` (or `IV300-Android-v2.3.zip`) in Android Studio with JDK 17.

---

## What It Does

- **Native UI:** Built with Rust `eframe`/`egui` (zero HTML/WebView) with **Apple Liquid Glass** default (`#2997FF`) and smooth transitions, plus Sony, Dark, and Light themes.
- **Video:** H.264 High@L4.1 (`yuv420p`) in MKV, Lanczos-scaled to 1080p max, optional 4K HDR → SDR tone-mapping (`zscale` + `hable`).
- **Hardware:** Auto-picks NVENC, QuickSync, AMF, Windows MF, VideoToolbox, or VAAPI with automatic CPU `libx264` fallback.
- **Audio:** Keeps original, converts, or keeps both — AC-3, E-AC-3, or DTS 5.1 with optional stereo-to-5.1 upmix.
- **Subtitles:** Keeps embedded tracks and auto-adds sidecar `.srt`/`.ass`/`.vtt` files, or strips them for smaller output.
- **Queue:** Drag-and-drop, live output size estimates, **Retry Failed**, **Clear Done**, JSON **Export / Import**, and collapsible console log.
- **Safety:** Writes to `.mkv.part`, atomically renames on completion, cleans up on cancel/error, zero telemetry.

---

## Repo Map

```text
desktop/            Native Rust desktop app (eframe / egui, v2.4.0)
android/            Native Kotlin Android app (API 24–36, v2.3.1)
src/                Web download portal (React + Vite)
public/downloads/   Portable ZIPs, prebuilt v2.2 APK/AAB, SHA-256 sums
.github/workflows/  Cross-platform Rust + Android CI & GitHub Pages deploy
```

### GitHub Secrets (for signed Android updates over v2.2)
Add under **Settings → Secrets and variables → Actions**:
`IV300_KEYSTORE_BASE64`, `IV300_STORE_PASS`, `IV300_KEY_ALIAS`, `IV300_KEY_PASS` *(plus optional `IV300_GOOGLE_WEB_CLIENT_ID`)*.

---

## License

MIT — see [`LICENSE`](LICENSE), [`TERMS.md`](TERMS.md), [`PRIVACY.md`](PRIVACY.md), and [`.github/SECURITY.md`](.github/SECURITY.md).
*FFmpeg is licensed separately under LGPL/GPL. Not affiliated with Sony or Plex.*
