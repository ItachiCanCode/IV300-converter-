# IV300 Converter v2.3.1

Converts H.265/HEVC videos to **Sony HT-IV300** USB-compatible H.264/MKV. 100% local, zero tracking.

## Quick Start

- **Windows:** Install Python 3.10+ (with `tcl/tk`), then double-click `run_without_building.bat`. First launch downloads FFmpeg automatically over HTTPS.
  - Shortcuts: `1–5` switch tabs, `Ctrl+O` add files, `Esc` close modals.
  - Classic Tkinter fallback: `python IV300Converter.pyw --legacy-tk`.
  - Build installers: `build_exe.bat` (`.exe`) and `build_msi.bat` (`.msi`, needs .NET 8 + WiX v4).
- **macOS:** `brew install ffmpeg python-tk && python3 IV300Converter.pyw`
- **Linux:** `sudo apt install ffmpeg python3-tk && python3 IV300Converter.pyw`
- **Android:** Open `android/` in Android Studio (JDK 17) or grab the compiled APK from GitHub Releases.

## What It Does

- **Video:** H.264 High@L4.1 (`yuv420p`) MKV, scaled to 1080p max (no padding), optional HDR → SDR tone-map (`zscale` + `hable`).
- **Hardware:** Auto-detects NVENC, QuickSync, AMF, Windows MF, VideoToolbox, VAAPI — falls back to CPU `libx264`.
- **Audio:** Keep original, convert, or keep both — AC-3, E-AC-3, or DTS 5.1, DTS core extraction, optional stereo → 5.1 upmix.
- **Subtitles:** Keeps embedded tracks (`mov_text` → `srt`), auto-adds sidecar `.srt`/`.ass`/`.vtt` files, or burns one in.
- **Queue Tools:** Live output size estimates, **Retry Failed**, **Clear Done**, and **JSON Export / Import**.
- **Plex Naming:** `IV300 Library/Title (Year)/` and `Show/Season XX/`.
- **Safe Writes:** Uses `.mkv.part`, cleans up on cancel/error, keeps Windows awake during batches.
- **UI:** **Apple Liquid Glass** default (`#2997FF`) with smoother deceleration animations and 4 selectable themes.

## Troubleshooting

- Nothing opens? Run `run_without_building.bat` from Command Prompt to see errors.
- Startup logs save to `%LOCALAPPDATA%\IV300 Converter\startup_error.log`.
- Verify downloads with `SHA256SUMS.txt`.

See `LICENSE`, `TERMS.md`, and `PRIVACY.md` for legal info.
