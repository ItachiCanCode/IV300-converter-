# Changelog

All notable changes to **IV300 Converter** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [2.3.0] — 2026-12-18

### Added
- **Universal Device Support**: Removed single-device references across Web, Android, and desktop apps; now covers every Android 7.0–17 phone, tablet, foldable, and Chromebook (Snapdragon, Tensor, Exynos, MediaTek, Kirin, x86) and every laptop/PC (Windows x64/ARM64/x86, macOS, Linux).
- **Apple VideoToolbox & Linux VAAPI Support**: Added `h264_videotoolbox` detection/fallback for macOS (Apple Silicon & Intel) and `h264_vaapi` detection alongside NVENC, Intel QSV, AMD AMF, Windows MF, and CPU `libx264`.
- **Windows MSI Installer Builder (WiX v4)**: Added `IV300Converter.wxs`, `build_msi.bat`, and `LICENSE.rtf` inside all Windows v2.3 packages with proper WiX v4 `<Icon>` / `ARPPRODUCTICON` and `dist\IV300 Converter.exe` path alignment.
- **GitHub Actions CI/CD**:
  - `.github/workflows/build-release.yml` builds Android v2.3 `.apk`/`.aab` + Windows v2.3 x64 `.exe`/`.msi`, bundles portable ZIP packages + combined `SHA256SUMS.txt`, checks the v2.2 signing certificate SHA-256 fingerprint, and publishes GitHub Releases on `v*` tags or manual dispatch.
  - `.github/workflows/deploy-pages.yml` deploys the web download portal to GitHub Pages automatically on push to `main`.
- **Legal & Integrity**: Added MIT `LICENSE`, `TERMS.md`, `PRIVACY.md` (with in-app viewers on Web, Windows, and Android), `SHA256SUMS.txt`, `checksums.json`, and Web Crypto SHA-256 verification on downloads.
- **Repository Polish**: Added `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, issue/PR templates, Dependabot config, and `docs/assets/` preview images.

### Changed
- Android version bumped to `versionCode = 5` / `versionName = "2.3.0"` while keeping package ID `com.iv300.converter` and identical DataStore keys for direct in-place updates over v2.2 (when signed with the v2.2 release keystore).
- Restored `ARCHITECTURE_GUIDE.txt` (updated to v2.3) in all Windows architecture ZIPs (`x64`, `arm64`, `x86`).
- Improved POSIX RAM detection and added clear non-Windows FFmpeg install hints (`brew install ffmpeg` / `sudo apt install ffmpeg`).

### Security
- Enforced HTTPS-only FFmpeg downloads with atomic `.part` extraction and PE executable header/size validation on Windows.
- Removed hardcoded keystore password fallbacks from `android/app/build.gradle.kts` (`keystore.properties` / `IV300_*` env vars only).
- Hardened Android manifest (removed unused legacy storage/media permissions, added `network_security_config.xml` with cleartext disabled, `backup_rules.xml`, and `data_extraction_rules.xml`).

## [2.2.0] — Previous Release
- Universal Android APK/AAB (API 24–36, R8 shrunk, APK Signature Scheme v2).
- Windows x64, ARM64, and x86 portable packages.
- Sony, Apple Liquid Glass, Dark, and Light themes with adaptive performance presets.

## [2.1.0] / [2.0.0] / [1.0.0]
- Legacy Android releases archived under `public/downloads/`.
