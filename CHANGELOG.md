# Changelog

## 2.4.0 (Native Rust Desktop) — 2026-12-21
- **Native Rust desktop app:** Replaced the legacy Python/Tkinter desktop app with a true native Rust `eframe`/`egui` app (`desktop/` v2.4.0) — zero HTML, zero WebView, zero Python runtime needed.
- **Full feature parity:** Hardware GPU auto-detection (NVENC, QSV, AMF, MF, VideoToolbox, VAAPI) with CPU `libx264` fallback, Lanczos 1080p scaling, HDR → SDR tone-mapping, Dolby Digital/DD+/DTS 5.1 audio with stereo upmix, embedded & sidecar subtitles, Plex naming, live size estimates (`u64`, zero overflow), Retry Failed, Clear Done, JSON Export/Import, drag-and-drop, and Apple Liquid Glass default theme.
- **Removed legacy code:** Deleted `IV300Converter.pyw`, `build_exe.bat`, `run_without_building.bat`, and `tests/test_iv300.py` to keep the repo uncluttered; unit tests now live inside `desktop/src/plex.rs` (`cargo test`).
- **Cross-platform CI:** Updated GitHub Actions to compile and test native Rust binaries for Windows (`.exe` + WiX v4 `.msi`), macOS, and Linux alongside Android.

## 2.3.1 (Liquid Glass & Queue Upgrade) — 2026-12-21
- **Unified Apple Liquid Glass UI:** Android (`versionCode 6`) and the website default to frosted Liquid Glass (`#2997FF` accent, SF Pro font stack, crisp rim highlights).
- **Smoother animations:** Tuned Apple deceleration easing (`cubic-bezier(0.22, 1, 0.36, 1)`), click-to-open Live Preview modal on the website.
- **Queue upgrades:** Live output size estimation (`Est. ~MB/GB`), **Retry Failed** / auto-retry on Start, and **Clear Done**.
- **Clean downloads:** Removed duplicate files; verified 13 unique files in `public/downloads/` with fresh SHA-256 checksums.

## 2.3.0 (Studio Refresh) — 2026-12-20
- Universal Android 7–17 (`versionCode 5`), VideoToolbox/VAAPI hardware support, WiX v4 `.msi` builder, and MIT/Terms/Privacy docs.

## 2.2.0 / 2.1.0 / 2.0.0 / 1.0.0
- Earlier releases archived in `public/downloads/` and `archive/v1.0/`.
