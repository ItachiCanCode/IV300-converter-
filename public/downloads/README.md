# IV300 Converter v2.5.0 (Python / Qt 6 Desktop + Android v2.5.0)

Converts H.265/HEVC videos to **HT-IV300** USB-compatible H.264/MKV. 100% local, zero tracking, zero HTML/WebView on desktop.

## Quick Start

### Desktop (Python / PySide6 Qt 6 — v2.5.0)
Ready-to-run Windows builds are published on GitHub Releases (**v2.5.0**):
- **Setup Wizard Installer:** `IV300-Converter-v2.5.0-win-x64-Setup.exe` (Terms acceptance, install folder picker, optional components including FFmpeg via `winget`, and built-in uninstaller)
- **MSI Installer:** `IV300-Converter-v2.5.0-win-x64.msi` (selectable-feature MSI installer)
- **Standalone App:** `IV300-Converter-v2.5.0-win-x64-Standalone.exe` (single-file portable executable — no installer or `.bat` builder needed)

To run from source on Windows, macOS, or Linux, install [Python 3.10+](https://www.python.org/downloads/) and FFmpeg:
- **Windows:** `winget install Gyan.FFmpeg`
- **macOS:** `brew install ffmpeg`
- **Linux:** `sudo apt install ffmpeg python3-pip`

Then install dependencies and launch:
```bash
pip install -r requirements.txt
python3 IV300Converter.pyw
```
- **Shortcuts:** `1–5` switch tabs (`Pipeline` on `5`), `Ctrl/Cmd+K` opens Command Palette, `Ctrl/Cmd+O` adds files, `Esc` closes drawers.
- **Tests:** `python3 -m unittest discover -s tests -v`

### Android (v2.6.0 · Full FFmpeg 16KB)
Install the universal APK (`IV300-Converter-v2.6.0-universal-debug.apk`, 230.43 MB) from GitHub Releases `v2.6.0`, or open `android/` from the repository in Android Studio with JDK 17. Launches straight into the converter with bundled `ffmpeg-kit-main-full-gpl-16kb:6.1.4` and Noto Sans CJK subtitle fonts.

## Highlights

- **Separate PC & Mobile tuning:** Desktop configures GPU backend, CPU thread limit, `-hwaccel auto` decode, and background priority. Mobile configures SoC hardware (`MediaCodec`), Thermal Guard, Battery Policy, BIG.LITTLE core cap, and bitrate tier.
- **Video:** H.264 High@L4.1 (`yuv420p`) MKV, Lanczos 1080p max, target FPS cap (`Source`/`30`/`60`), optional deinterlace, sharpen, and HDR → SDR tone-map (`zscale` + `hable`).
- **Audio DSP:** Keep original, convert, or keep both — AC-3, E-AC-3, or DTS 5.1, surround upmix, stereo 2.0 downmix, dialogue boost (`+3`/`+6 dB`), Night Mode DRC, bass boost, lip-sync offset, and peak limiter.
- **Subtitles:** Soft-mux embedded + sidecar `.srt`/`.ass`/`.vtt` files (`.vtt` muxed as SRT), or burn a text subtitle into the video.
- **In-App Updates & What's New:** Both Windows and Android include an HTTPS GitHub Releases update checker inside **Settings** (with optional startup check) and a **What's New in v2.5.0** dialog.
- **Queue & Reliability:** Drag-and-drop, live search, filter chips, sorting (`Added`/`Name`/`Size`/`Status`), undo delete, right-click context menu, **Command Palette (`Ctrl/Cmd+K`)**, live size estimates, **Retry Failed**, **Clear Done**, JSON **Export / Import**, concurrent FFmpeg stderr draining, safe `.mkv.part` atomic writes, and local-only **Copy Diagnostics**.
- **Optional System Tray & Motion:** Close-to-tray background conversion (with tray-only-while-converting toggle), accent color presets, gliding XMB indicator, smooth 60fps transitions, reduced-motion accessibility, plus Android share-sheet import and launcher app shortcuts.
- **Latest Only:** Older v2.0–v2.2 binaries have been removed for security. Only the latest clean source packages are kept here.

Verify downloads with `SHA256SUMS.txt`. See `LICENSE`, `TERMS.md`, and `PRIVACY.md` for legal info.
