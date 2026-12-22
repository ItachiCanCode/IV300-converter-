<p align="center">
  <img src="docs/assets/banner.jpg" alt="IV300 Converter" width="100%" />
</p>

<h1 align="center">IV300 Converter</h1>

<p align="center">
  Convert H.265/HEVC videos so they play cleanly over USB on the <strong>Sony HT-IV300</strong>.<br/>
  Works on <strong>Windows, macOS, Linux, and Android (7–17)</strong>.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-v2.3.0-00d4ff?style=flat-square" alt="v2.3.0" />
  <img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT" />
  <img src="https://img.shields.io/badge/Android-7--17-3ddc84?style=flat-square&logo=android&logoColor=white" alt="Android 7-17" />
  <img src="https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-desktop-555555?style=flat-square" alt="Desktop" />
</p>

---

## Download

| Platform | File | Size | What you get |
| --- | --- | --- | --- |
| Windows x64 | [`IV300-Converter-v2.3-win-x64.zip`](public/downloads/IV300-Converter-v2.3-win-x64.zip) | 294 KB | Liquid Glass Studio UI + `.exe` / `.msi` builders |
| Windows ARM64 | [`IV300-Converter-v2.3-win-arm64.zip`](public/downloads/IV300-Converter-v2.3-win-arm64.zip) | 294 KB | Same, for Snapdragon X laptops |
| Windows x86 | [`IV300-Converter-v2.3-win-x86.zip`](public/downloads/IV300-Converter-v2.3-win-x86.zip) | 294 KB | Same, for 32-bit Windows |
| macOS / Linux | [`IV300-Converter.zip`](public/downloads/IV300-Converter.zip) | 294 KB | Universal Python app |
| Android (source) | [`IV300-Android-v2.3.zip`](public/downloads/IV300-Android-v2.3.zip) | 330 KB | Android Studio source (v2.3.1) |
| Android APK (v2.2) | [`IV300-Converter-v2.2-universal.apk`](public/downloads/IV300-Converter-v2.2-universal.apk) | 2.8 MB | Ready-to-install signed APK |
| Android AAB (v2.2) | [`IV300-Converter-v2.2-playstore.aab`](public/downloads/IV300-Converter-v2.2-playstore.aab) | 4.0 MB | Signed Play Store bundle |

> **Want the compiled v2.3 APK, EXE, or MSI?** Go to **Actions → Build IV300 Converter v2.3 Releases** to grab the built artifacts or trigger a release. Checksums live in [`SHA256SUMS.txt`](public/downloads/SHA256SUMS.txt).

---

## Run It

### Windows
1. Unzip your package (`x64`, `ARM64`, or `x86`).
2. Install Python 3.10+ from [python.org](https://www.python.org/downloads/) (check **tcl/tk and IDLE**).
3. Double-click `run_without_building.bat`.
   - First launch downloads FFmpeg automatically over HTTPS.
   - Shortcuts: `1–5` switch tabs, `Ctrl+O` adds files, `Esc` closes popups.
   - Want the old UI? Run `python IV300Converter.pyw --legacy-tk`.
4. *(Optional)* Run `build_exe.bat` for an `.exe`, or `build_msi.bat` for an `.msi`.

### macOS & Linux
```bash
# macOS
brew install ffmpeg python-tk

# Ubuntu / Debian
sudo apt install ffmpeg python3-tk

python3 desktop/IV300Converter.pyw
```

### Android
- **Quick install:** Download the APK from **Actions** (v2.3) or [`IV300-Converter-v2.2-universal.apk`](public/downloads/IV300-Converter-v2.2-universal.apk).
- **Build yourself:** Open `android/` (or `IV300-Android-v2.3.zip`) in Android Studio with JDK 17. Copy `local.properties.example` → `local.properties`.

---

## What It Does

- **Video:** H.264 High@L4.1 (8-bit `yuv420p`) in MKV, Lanczos-scaled to 1080p max, optional 4K HDR → SDR tone-mapping.
- **Speed:** Auto-picks NVENC, QuickSync, AMF, Windows MF, VideoToolbox, or VAAPI — falls back to CPU `libx264` automatically.
- **Audio:** Keeps original, converts, or keeps both — AC-3, E-AC-3, or DTS 5.1 (with stereo-to-5.1 upmix and DTS core extraction).
- **Subtitles:** Keeps embedded tracks, adds sidecar `.srt`/`.ass`/`.vtt` files (UTF-8 normalized), or burns one in.
- **Naming:** Optional Plex folders (`Movie (Year)/` and `Show/Season XX/`).
- **Queue:** Live output size estimates, **Retry Failed** (auto-retries on Start on Android), **Clear Done**, and **JSON Export / Import** (Desktop).
- **Safety:** Writes to `.mkv.part`, cleans up on cancel/error, zero telemetry, 100% local.
- **Look:** **Apple Liquid Glass** default (`#2997FF`) with smoother deceleration animations + 4 themes (**Sony**, **Apple**, **Dark**, **Light**).

---

## Previews

<table>
  <tr>
    <td align="center" width="32%"><img src="docs/assets/android-preview.jpg" alt="Android Preview" width="220" /></td>
    <td align="center" width="68%"><img src="docs/assets/desktop-preview.jpg" alt="Desktop Preview" width="100%" /></td>
  </tr>
</table>

---

## Repo Map

```text
android/            Android app (Kotlin, API 24–36)
desktop/            Windows Studio app + EXE/MSI scripts
src/                Web download portal (React + Vite)
public/downloads/   ZIPs, prebuilt v2.2 APK/AAB, SHA-256 sums
tests/              Python + FFmpeg test suite (12 tests)
.github/workflows/  Release builder & GitHub Pages deploy
```

### GitHub Secrets (for signed Android v2.3 updates over v2.2)
Add under **Settings → Secrets and variables → Actions**:
`IV300_KEYSTORE_BASE64`, `IV300_STORE_PASS`, `IV300_KEY_ALIAS`, `IV300_KEY_PASS` *(plus optional `IV300_GOOGLE_WEB_CLIENT_ID`)*.

---

## License

MIT — see [`LICENSE`](LICENSE), [`TERMS.md`](TERMS.md), [`PRIVACY.md`](PRIVACY.md), and [`.github/SECURITY.md`](.github/SECURITY.md).
*FFmpeg is licensed separately under LGPL/GPL. Not affiliated with Sony or Plex.*
