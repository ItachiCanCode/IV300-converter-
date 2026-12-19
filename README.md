<p align="center">
  <img src="docs/assets/banner.jpg" alt="IV300 Converter — Sony HT-IV300 Universal Media Converter" width="100%" />
</p>

<h1 align="center">IV300 Converter</h1>

<p align="center">
  <strong>Universal H.265/HEVC → Sony HT-IV300 USB-Compatible H.264/MKV Converter</strong><br/>
  Built for every Android phone, tablet, foldable &amp; Chromebook (7.0–17) and every laptop or PC (Windows, macOS &amp; Linux).
</p>

<p align="center">
  <img src="https://img.shields.io/badge/release-v2.3.0-00d4ff?style=flat-square" alt="Release v2.3.0" />
  <img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT License" />
  <img src="https://img.shields.io/badge/Android-7.0--17%20(API%2024--36)-3ddc84?style=flat-square&logo=android&logoColor=white" alt="Android 7.0-17" />
  <img src="https://img.shields.io/badge/Desktop-Windows%20%7C%20macOS%20%7C%20Linux-555555?style=flat-square" alt="Windows, macOS, Linux" />
  <img src="https://img.shields.io/badge/integrity-SHA--256%20verified-0ea5e9?style=flat-square" alt="SHA-256 Verified" />
</p>

---

## Previews

<table>
  <tr>
    <th align="center">Android App (Phones · Tablets · Foldables)</th>
    <th align="center">Desktop App (Windows · macOS · Linux)</th>
  </tr>
  <tr>
    <td align="center" width="32%">
      <img src="docs/assets/android-preview.jpg" alt="IV300 Converter Android Preview" width="240" />
    </td>
    <td align="center" width="68%">
      <img src="docs/assets/desktop-preview.jpg" alt="IV300 Converter Desktop Preview" width="100%" />
    </td>
  </tr>
</table>

---

## Downloads & Packages (`v2.3.0`)

All packages are stored in [`public/downloads/`](public/downloads/) with SHA-256 verification in [`SHA256SUMS.txt`](public/downloads/SHA256SUMS.txt) and [`checksums.json`](public/downloads/checksums.json).

| Package | Platform | Size | Notes |
| --- | --- | --- | --- |
| [`IV300-Converter-v2.3-win-x64.zip`](public/downloads/IV300-Converter-v2.3-win-x64.zip) | Windows x64 (Intel / AMD) | 296 KB | Portable Python app + `.exe` & WiX v4 `.msi` builder + legal docs |
| [`IV300-Converter-v2.3-win-arm64.zip`](public/downloads/IV300-Converter-v2.3-win-arm64.zip) | Windows ARM64 (Snapdragon X) | 296 KB | Portable Python app + `.exe` & WiX v4 `.msi` builder + legal docs |
| [`IV300-Converter-v2.3-win-x86.zip`](public/downloads/IV300-Converter-v2.3-win-x86.zip) | Windows x86 (32-bit) | 296 KB | Portable Python app + `.exe` & WiX v4 `.msi` builder + legal docs |
| [`IV300-Converter.zip`](public/downloads/IV300-Converter.zip) | Universal (Windows / macOS / Linux) | 295 KB | Auto-detects OS & CPU architecture |
| [`IV300-Android-v2.3.zip`](public/downloads/IV300-Android-v2.3.zip) | Android 7.0–17 Source (API 24–36) | 330 KB | Play Protect hardened source for APK / AAB builds |
| [`IV300-Converter-v2.2-universal.apk`](public/downloads/IV300-Converter-v2.2-universal.apk) | Android 7.0–17 (Prebuilt v2.2) | 2.8 MB | Signed v2.2 sideload APK (APK Signature Scheme v2) |
| [`IV300-Converter-v2.2-playstore.aab`](public/downloads/IV300-Converter-v2.2-playstore.aab) | Android Play Store (Prebuilt v2.2) | 4.0 MB | Signed v2.2 App Bundle |

> **Compiled v2.3 Binaries (`.apk`, `.aab`, `.exe`, `.msi`):** Trigger **Actions → Build IV300 Converter v2.3 Releases → Run workflow** (with `publish_release: true`) to automatically build and publish a complete **v2.3.0 GitHub Release** containing all compiled binaries, portable ZIPs, legal documents, and a combined `SHA256SUMS.txt`.

---

## Features

- **Sony HT-IV300 Native Output**: Re-encodes video to 8-bit `yuv420p` H.264 High Profile (Level 4.1, or 4.2 above 30 fps) in MKV, copying audio, subtitles, chapters, attachments, and metadata untouched unless modified.
- **1080p Fitting & HDR Tone-Mapping**: Fits video into `1920x1080` without padding via Lanczos scaling (`Max 1080p` / `Always 1080p`) and tone-maps 4K HDR (`PQ`/`HLG`/`BT.2020`) to SDR (`BT.709`) using `zscale` + `tonemap=hable`.
- **Universal Laptop & PC Hardware Acceleration**:
  - Auto-detects **NVIDIA NVENC**, **Intel QuickSync (`h264_qsv`)**, **AMD AMF (`h264_amf`)**, **Windows Media Foundation (`h264_mf` for ARM64 & integrated GPUs)**, **Apple VideoToolbox (`h264_videotoolbox` for Apple Silicon & Intel Macs)**, and **Linux VAAPI**, with automatic fallback to CPU `libx264`.
  - Adaptive RAM protection (`-filter_threads 2` on `<= 10 GB` RAM systems) and CPU thread headroom so your UI and audio stay responsive during batch runs.
- **Universal Android Support (7.0–17)**:
  - Runs on every Android phone, tablet, foldable, and Chromebook (Snapdragon, Tensor, Exynos, MediaTek, Kirin, and x86).
  - Four themes: **Sony** (default), **Apple Liquid Glass**, **Dark / Pure OLED**, and **Light** mode with adaptive performance presets and `<20 FPS` watchdog.
  - Direct in-place upgrade from v2.2 (`com.iv300.converter`, `versionCode 4 → 5`, identical DataStore schema) when signed with the v2.2 release keystore (`SHA-256: c5704781c941ccead68f35dba2191dd69e0b4fe8fb392a3ecea8ed21d10eeadb`).
- **Dolby & DTS Surround Audio**: Supports `Keep original`, `Convert`, and `Convert and keep the original` targeting Dolby Digital (`ac3`), Dolby Digital Plus (`eac3`), and DTS (`dca`), plus DTS core extraction (`-bsf:a dca_core`) and stereo-to-5.1 upmix.
- **Subtitles & Plex-Style Naming**: Converts `mov_text` to `srt`, auto-discovers external `.srt`/`.ass`/`.vtt` tracks (`.en`, `.hi`, `.forced`, `.sdh`, UTF-16/CP1252/UTF-8), supports burn-in via `burn.ass`, and organizes output into `IV300 Library/Title (Year)/` or `Show/Season XX/`.
- **Safe Atomic Writes & Integrity**: Writes to `.mkv.part`, cleans up on error/cancel, prevents sleep during batches on Windows, uses HTTPS-only FFmpeg downloads with PE header checks, and verifies every download with SHA-256.

---

## Quick Start

### Windows (No Build Needed)
1. Download and extract your Windows v2.3 zip (`x64`, `ARM64`, or `x86`).
2. Ensure Python 3.10+ (from [python.org](https://www.python.org/downloads/) with **"tcl/tk and IDLE"** checked) is installed.
3. Double-click `desktop/run_without_building.bat` (or `desktop/IV300Converter.pyw`). First launch offers a one-click HTTPS FFmpeg download on x64 & ARM64.

### Windows (Build Standalone `.exe` & `.msi`)
1. Run `desktop/build_exe.bat` → creates `desktop/dist/IV300 Converter.exe`.
2. Run `desktop/build_msi.bat` (requires .NET 8 SDK + WiX v4) → creates `desktop/dist/IV300-Converter-v2.3-win-<arch>.msi`.

### macOS & Linux Laptops / PCs
1. Install Python 3.10+ (`tkinter`) and FFmpeg:
   - **macOS**: `brew install ffmpeg python-tk`
   - **Ubuntu / Debian**: `sudo apt install ffmpeg python3-tk`
2. Run `python3 desktop/IV300Converter.pyw`.

### Android (`v2.3.0`)
1. Extract `IV300-Android-v2.3.zip` (or open `android/`) in Android Studio with JDK 17.
2. Copy `local.properties.example` → `local.properties` and (for signed releases) `keystore.properties.example` → `keystore.properties`.
3. Build via **Build → Generate Signed App Bundle / APK**, or let GitHub Actions build it automatically.

---

## Automated GitHub Releases & Pages

This repository includes two ready-to-run GitHub Actions workflows:

| Workflow | Purpose |
| --- | --- |
| [`.github/workflows/build-release.yml`](.github/workflows/build-release.yml) | Compiles Android v2.3 `.apk`/`.aab` + Windows v2.3 x64 `.exe`/`.msi`, runs Python & Android unit tests, verifies the v2.2 signing certificate SHA-256, bundles all portable ZIPs & legal docs with `SHA256SUMS.txt`, and publishes a GitHub Release on `v*` tags or manual dispatch. |
| [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) | Builds the React/Vite download portal and publishes it to **GitHub Pages** automatically on every push to `main`. |

To enable signed release APKs that update **v2.2** in-place, add these secrets under **Settings → Secrets and variables → Actions**:
- `IV300_KEYSTORE_BASE64` — Base64-encoded v2.2 `.jks` keystore
- `IV300_STORE_PASS` — Keystore password
- `IV300_KEY_ALIAS` — Key alias
- `IV300_KEY_PASS` — Key password
- `IV300_GOOGLE_WEB_CLIENT_ID` *(optional)* — Google OAuth Web Client ID for backup/restore

---

## Repository Structure

```text
.
├── .github/
│   ├── ISSUE_TEMPLATE/         # Bug report, feature request & config
│   ├── workflows/              # Release builder & GitHub Pages deployment
│   ├── CODE_OF_CONDUCT.md      # Community standards
│   ├── CONTRIBUTING.md         # Contribution & dev setup guide
│   ├── SECURITY.md             # Vulnerability disclosure & hardening policy
│   ├── dependabot.yml          # Automated npm, Gradle & Actions updates
│   └── pull_request_template.md
├── android/                    # Universal Android app (API 24–36, Kotlin)
├── desktop/                    # Python/Tkinter app and Windows packaging files
├── archive/v1.0/               # Legacy v1.0 release archive
├── docs/assets/                # README hero banner & platform preview images
├── public/downloads/           # Versioned ZIPs, prebuilt v2.2 APK/AAB, MSI WiX files & SHA-256 manifests
├── web/src/                    # Interactive React + Vite web download portal
├── tests/                      # Python & real FFmpeg automated test suite (12 tests)
├── CHANGELOG.md                # Release history
├── LICENSE                     # MIT License + third-party notices
├── TERMS.md                    # Terms of Service
└── PRIVACY.md                  # Privacy Policy
```

---

## Security, Legal & License

- **License**: Released under the [MIT License](LICENSE).
- **Terms & Privacy**: See [`TERMS.md`](TERMS.md) and [`PRIVACY.md`](PRIVACY.md) (also viewable in-app on Web, Windows, and Android).
- **Security**: See [`.github/SECURITY.md`](.github/SECURITY.md) and verify downloads against [`SHA256SUMS.txt`](public/downloads/SHA256SUMS.txt).
- **Third-Party Trademarks**: FFmpeg is licensed separately under LGPL/GPL. *Sony* and *HT-IV300* are trademarks of Sony Corporation; *Plex* is a trademark of Plex, Inc. This project is independent and unaffiliated with either company.
