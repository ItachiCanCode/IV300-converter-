# IV300 Converter v2.6.0 (Electron Desktop · Python/Qt 6 Desktop · Android Full FFmpeg 16KB)

Converts H.265/HEVC videos to **HT-IV300** USB-compatible H.264/MKV. 100% local, zero tracking.

## Quick Start

### Electron Desktop (v2.6.0 — Live on GitHub Releases)
- **Windows Setup (`.exe`):** `IV300.Converter-2.6.0-win-x64-Setup.exe` (`99.92 MB`)
- **Windows MSI (`.msi`):** `IV300.Converter-2.6.0-win-x64.msi` (`110.29 MB`)
- **Linux AppImage:** `IV300.Converter-2.6.0-linux-x86_64.AppImage` (`133.72 MB`)
- **Linux Debian/Ubuntu (`.deb`):** `IV300.Converter-2.6.0-linux-amd64.deb` (`89.88 MB`)
- **Checksums:** `SHA256SUMS-electron.txt` on the `v2.6.0` GitHub Release.

### Android (v2.6.0 · Full FFmpeg 16KB)
Install the universal APK (`IV300-Converter-v2.6.0-universal-debug.apk`, `230.43 MB`) from GitHub Releases `v2.6.0`, or open `android/` from the repository in Android Studio with JDK 17. Launches straight into the converter with bundled `ffmpeg-kit-main-full-gpl-16kb:6.1.4` and `NotoSansCJK` subtitle burn-in fonts.

### Python / Qt 6 Desktop (v2.6.0 — Source Run)
To run from source on Windows, macOS, or Linux, install [Python 3.10+](https://www.python.org/downloads/) and FFmpeg:
- **Windows:** `winget install Gyan.FFmpeg`
- **macOS:** `brew install ffmpeg`
- **Linux:** `sudo apt install ffmpeg python3-pip`

```bash
pip install -r requirements.txt
python3 IV300Converter.pyw
python3 -m unittest discover -s tests -v
```
- **Shortcuts:** `1–5` switch tabs (`Pipeline` on `5`), `Ctrl/Cmd+K` opens Command Palette, `Ctrl/Cmd+O` adds files, `Esc` closes drawers.

## Highlights (v2.6.0)

- **Cinema Presets & Profile Templates:** One-click presets (`Fast USB`, `HDR Archival`, `Late Night`, `DTS Cinema`, `CPU Safe`) and cross-app `iv300-ffmpeg-profile/v1` `.iv300.json` **import & export** across Web, Electron, and Python/Qt 6.
- **Video & Hardware:** H.264 High@L4.1 / L4.2 (`yuv420p`) MKV/MP4, Lanczos 1080p max, target FPS cap (`Source`/`30`/`60`), deinterlace, sharpen, HDR → SDR tone-map (`zscale` + `hable`), and NVENC / 16KB page-size verification.
- **Audio DSP & Live Preview:** Keep original, convert, or keep both — AC-3, E-AC-3, or DTS 5.1, surround upmix, stereo 2.0 downmix, dialogue boost (`+3`/`+6 dB`), Night Mode DRC, bass boost, lip-sync offset, peak limiter, real-audio VFD bands, 6-channel sweep test tones, and live Web Audio `A·Raw`/`B·DSP` auditioning.
- **Subtitles (SRT / VTT) Validator & Auto-Fix:** Soft-mux or burn in sidecars, validate UTF-8 BOM, overlaps, inverted cues, and long lines (>46 chars), and export **non-destructive** `±5s` time-shifted & Auto-Fix `.fixed.srt` copies.
- **Queue, USB Preflight & Reliability:** Drag-and-drop, live search, filter chips, sorting, undo delete, **Command Palette (`Ctrl/Cmd+K`)**, `.queue.json` backup/restore, total output size with **FAT32 4 GB** (`exFAT / NTFS`) recommendation, full-queue `Batch .sh` FFmpeg script export, 60-line Plex batch parser with CSV & `.sh` rename scripts, safe atomic writes, and local-only **Copy Diagnostics**.
- **In-App Updates & What's New:** Electron, Python/Qt 6 Desktop, and Android all ship **What's New in v2.6.0** dialogs and manual HTTPS GitHub Releases update checking.

Verify local archives with `SHA256SUMS.txt`. See `LICENSE`, `TERMS.md`, and `PRIVACY.md` for legal info.
