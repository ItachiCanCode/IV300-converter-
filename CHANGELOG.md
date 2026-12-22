# Changelog

## 2.4.0 (Native Rust Desktop & Separate PC/Mobile Perf) — 2026-12-21
- **Native Rust desktop app:** Replaced the legacy Python/Tkinter desktop app with a native Rust `eframe`/`egui` app (`desktop/` v2.4.0) — zero HTML, zero WebView, zero Python runtime needed.
- **Separate PC vs Mobile performance tuning:** Desktop adds a dedicated `PC Perf` tab (GPU backend picker, CPU thread cap, 5-step speed presets, `-hwaccel auto` decode, background priority). Mobile adds **Thermal Guard**, **Battery Policy**, **BIG.LITTLE Core Cap**, and mobile bitrate tiers. Website performance settings now separate **PC / Desktop** and **Mobile / Android** with auto-detection.
- **Neutral branding:** Removed trademarked vendor/theme labels across the website, Rust desktop app, Android app, and documentation (`Liquid Glass`, `Cinema Slate`, `HT-IV300`, `UI Sound Effects`, `SoC Hardware`).
- **Removed legacy code:** Deleted `IV300Converter.pyw`, `build_exe.bat`, `run_without_building.bat`, and `tests/` to keep the repo uncluttered; Rust unit tests live inside `desktop/src/plex.rs` (`cargo test`).
- **Unified camcorder app icon:** Replaced the renamed-JPEG `favicon.ico` and legacy dark `"IV"` icons with the blue camcorder icon across the website (proper multi-size `.ico`, PNGs, touch icon, header/footer, Android preview), Rust desktop window/sidebar/tray (`desktop/iv300.ico` + `icon-256.png`), Android launcher/adaptive icons + onboarding screen, and rebuilt source ZIPs.
- **Optional system tray (Desktop):** Added opt-in close-to-tray background conversion (`desktop/src/tray.rs` + `tray-icon` crate) in **PC Perf** and **Settings** so FFmpeg keeps encoding after closing the window, with live progress tooltips and **Show**, **Stop Conversion**, and **Quit** menu actions.
- **Windows Setup Wizard, MSI & Standalone only:** Removed `desktop/build_setup.bat` and `desktop/build_msi.bat` builder scripts. GitHub Actions compiles `desktop/installer.iss` (Inno Setup 6 wizard with Terms acceptance, folder picker, optional FFmpeg via `winget`, and built-in uninstaller), `desktop/IV300Converter.wxs` (WiX v4 `WixUI_FeatureTree` MSI), and the standalone `iv300-converter.exe` directly — no `.bat` builders shipped.
- **Desktop FFmpeg fixes:** Drained FFmpeg `stderr` concurrently to prevent pipe deadlocks (and surface real error lines), implemented real text subtitle burn-in filtergraph escaping, and muxed external `.vtt` subtitles as `srt` inside MKV.
- **Android launch & permissions:** Launches straight into the converter screen (Google sign-in stays optional inside Settings) and prompts once on first launch for media & notification permissions (`READ_MEDIA_VIDEO` / `READ_EXTERNAL_STORAGE` + `POST_NOTIFICATIONS`).
- **Website optimization & Live Preview fix:** Switched the hero glow to a GPU-composited opacity animation, compressed images by 89%, lazy-loaded heavy panels (41% smaller initial JS), and rendered the Live Preview modal in a top-layer portal so **Exit Preview** is always accessible.
- **Original synthesized audio:** Deleted all third-party console audio files (web MP3 and Android WAVs) and replaced them with 100% original synthesized UI chimes (`Web Audio API` on web, generated `ui_*.wav` on Android).
- **Security purge (latest only):** Removed legacy `v2.0`, `v2.1`, and `v2.2` APK/AAB binaries (19.84 MB) and `archive/v1.0/` (3.3 MB), leaving only the latest clean source packages with the blue camcorder icon and fresh SHA-256 checksums.
- **Repo cleanup:** Removed 23 additional unused files and legacy assets (6.21 MB freed).
- **Cross-platform CI:** GitHub Actions compiles and tests native Rust binaries for Windows (Setup Wizard `.exe`, `.msi` installer, and `Standalone.exe` only — no builder ZIPs), macOS, and Linux (with `libayatana-appindicator3-dev`) alongside Android.

## 2.3.1 (Liquid Glass & Queue Upgrade) — 2026-12-21
- **Unified Liquid Glass UI:** Android (`versionCode 6`) and the website default to frosted Liquid Glass (`#2997FF` accent, crisp rim highlights).
- **Queue upgrades:** Live output size estimation (`Est. ~MB/GB`), **Retry Failed** / auto-retry on Start, and **Clear Done**.
- **Latest-only downloads:** Purged older binaries; `public/downloads/` contains only the latest source packages, docs, and SHA-256 checksums.
