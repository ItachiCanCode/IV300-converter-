# IV300 Converter v2.5.0 (Native Rust Desktop + Android v2.5.0)

Converts H.265/HEVC videos to **HT-IV300** USB-compatible H.264/MKV. 100% local, zero tracking, zero HTML/WebView on desktop.

## Quick Start

### Desktop (Native Rust — v2.5.0)
Ready-to-run Windows builds are published on GitHub Releases (**v2.5.0**):
- **Setup Wizard Installer:** `IV300-Converter-v2.5.0-win-x64-Setup.exe` (Terms acceptance, install folder picker, optional components including FFmpeg via `winget`, and built-in uninstaller)
- **MSI Installer:** `IV300-Converter-v2.5.0-win-x64.msi` (selectable-feature MSI installer)
- **Standalone App:** `IV300-Converter-v2.5.0-win-x64-Standalone.exe` (single-file portable executable — no installer or `.bat` builder needed)

To build from source on Windows, macOS, or Linux, install [Rust](https://rustup.rs/) and FFmpeg:
- **Windows:** `winget install Gyan.FFmpeg`
- **macOS:** `brew install ffmpeg`
- **Linux:** `sudo apt install ffmpeg libgtk-3-dev libxkbcommon-dev libwayland-dev libgl1-mesa-dev libayatana-appindicator3-dev pkg-config`

Then run directly with Cargo:
```bash
cargo run --release
```
- **Shortcuts:** `1–6` switch tabs (`PC Perf` on `3`), `Ctrl/Cmd+O` add files, `Esc` close modals.
- **Tests:** `cargo test`

### Android (Native Kotlin)
Open `android/` (`IV300-Android-v2.5.0.zip`) in Android Studio with JDK 17, or install a compiled APK from GitHub Releases. Launches straight into the converter, requests media & notification permissions once on startup, and keeps Google sign-in optional inside **Settings**.

## Highlights

- **Separate PC & Mobile tuning:** Desktop configures GPU backend, CPU thread limit, `-hwaccel auto` decode, and background priority. Mobile configures SoC hardware (`MediaCodec`), Thermal Guard, Battery Policy, BIG.LITTLE core cap, and bitrate tier.
- **Video:** H.264 High@L4.1 (`yuv420p`) MKV, Lanczos 1080p max, target FPS cap (`Source`/`30`/`60`), optional deinterlace, sharpen, and HDR → SDR tone-map (`zscale` + `hable`).
- **Audio DSP:** Keep original, convert, or keep both — AC-3, E-AC-3, or DTS 5.1, surround upmix, stereo 2.0 downmix, dialogue boost (`+3`/`+6 dB`), Night Mode DRC, bass boost, lip-sync offset, and peak limiter.
- **Subtitles:** Soft-mux embedded + sidecar `.srt`/`.ass`/`.vtt` files (`.vtt` muxed as SRT), or burn a text subtitle into the video.
- **In-App Updates & What's New:** Both Windows and Android include an HTTPS GitHub Releases update checker inside **Settings** (with optional startup check) and a **What's New in v2.5.0** dialog.
- **Queue & Reliability:** Drag-and-drop, live search, filter chips, sorting (`Added`/`Name`/`Size`/`Status`), undo delete, right-click context menu, **Command Palette (`Ctrl/Cmd+K`)**, live size estimates, **Retry Failed**, **Clear Done**, JSON **Export / Import**, concurrent FFmpeg stderr draining, safe `.mkv.part` atomic writes, and local-only **Copy Diagnostics**.
- **Optional System Tray & Motion:** Close-to-tray background conversion, accent color presets, unified `180ms` transitions, reduced-motion accessibility, plus Android share-sheet import and launcher app shortcuts.
- **UI & Audio:** Blue camcorder app icon across Web, PC, and Android with **Liquid Glass** default (`#2997FF`) + Cinema Slate, Dark, and Light themes, and 100% original synthesized UI chimes.
- **Latest Only:** Older v2.0–v2.2 binaries have been removed for security. Only the latest clean source packages are kept here.

Verify downloads with `SHA256SUMS.txt`. See `LICENSE`, `TERMS.md`, and `PRIVACY.md` for legal info.
