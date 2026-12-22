# IV300 Converter v2.4.0 (Native Rust Desktop + Android v2.3.1)

Converts H.265/HEVC videos to **Sony HT-IV300** USB-compatible H.264/MKV. 100% local, zero tracking, zero HTML/WebView on desktop.

## Quick Start

### Desktop (Native Rust)
Install [Rust](https://rustup.rs/) and FFmpeg:
- **Windows:** `winget install Gyan.FFmpeg`
- **macOS:** `brew install ffmpeg`
- **Linux:** `sudo apt install ffmpeg libgtk-3-dev libxkbcommon-dev libwayland-dev libgl1-mesa-dev pkg-config`

Then build & launch from the extracted folder:
```bash
cargo run --release
```
- **Shortcuts:** `1–5` switch tabs, `Ctrl/Cmd+O` add files, `Esc` close modals.
- **Windows MSI:** Run `build_msi.bat` (needs .NET 8 + WiX v4).
- **Tests:** `cargo test`

### Android (Native Kotlin)
Open `android/` (`IV300-Android-v2.3.zip`) in Android Studio with JDK 17, or install a compiled APK from GitHub Releases.

## Highlights

- **Video:** H.264 High@L4.1 (`yuv420p`) MKV, Lanczos 1080p max, optional HDR → SDR tone-map (`zscale` + `hable`).
- **Hardware:** Auto-detects NVENC, QuickSync, AMF, Windows MF, VideoToolbox, VAAPI — falls back to CPU `libx264`.
- **Audio:** Keep original, convert, or keep both — AC-3, E-AC-3, or DTS 5.1, optional stereo → 5.1 upmix.
- **Subtitles:** Soft-mux embedded + sidecar `.srt`/`.ass`/`.vtt` files, or strip tracks.
- **Queue:** Drag-and-drop, live size estimates, **Retry Failed**, **Clear Done**, JSON **Export / Import**, safe `.mkv.part` atomic writes.
- **UI:** **Apple Liquid Glass** default (`#2997FF`) + Sony, Dark, and Light themes.

Verify downloads with `SHA256SUMS.txt`. See `LICENSE`, `TERMS.md`, and `PRIVACY.md` for legal info.
