# IV300 Converter v2.3

A free Android (`android/`) and Windows desktop (`IV300Converter.pyw`) app that converts H.265/HEVC movies and TV episodes to Sony HT-IV300 USB-compatible H.264/MKV.

## Features

- **Redesigned Windows Studio Desktop UI (`v2.3`)**: Clean sidebar workspace (`Queue`, `Video`, `Audio`, `Subtitles`, `Output`) with a recessed OLED progress monitor strip, open-canvas hairline controls, copyable console log drawer, keyboard shortcuts (`1–5`, `Ctrl+O`, `Esc`), and all 4 synced themes (**Sony**, **Apple**, **Dark**, **Light**) with zero distracting animations. Launches via Chromium `--app` shell with automatic Tkinter fallback (`--legacy-tk`).
- **Stream-Safe Remuxing & Re-Encoding**: Re-encodes only the video stream to 8-bit `yuv420p` H.264 High Profile (Level 4.1, or 4.2 above 30 fps). Audio, subtitles, chapters, attachments, and metadata are copied untouched (`-map 0 -c copy`) unless modified in options.
- **1080p Fitting & HDR Tone-Mapping**: Fits video into `1920x1080` without padding using Lanczos scaling (`Max 1080p` avoids upscaling; `Always 1080p` scales all sources). Tone-maps 4K HDR (`PQ`/`HLG`/`BT.2020`) to SDR (`BT.709`) via `zscale` + `tonemap=hable`.
- **NVIDIA NVENC & Resilient Fallback Chain**:
  - **NVENC**: `GPU FAST PATH` (`scale_cuda` full-GPU pipeline, when no burn-in or HDR tone-map) -> `GPU` (CUDA decode, CPU filters, NVENC) -> `GPU - SW DECODE` -> `CPU` (`libx264` at `crf = quality + 2`).
  - **x264**: `GPU` (CUDA decode -> `libx264`) -> `CPU` (`libx264`).
  - Presets: `Fast`/`Balanced`/`Best` map to NVENC `p2`/`p4`/`p6` and x264 `veryfast`/`medium`/`slow`.
- **Universal Laptop & PC Hardware Tuning (Windows x64/ARM64/x86, macOS, Linux)**:
  - **Adaptive RAM Protection**: Downscales 4K to 1080p *before* 32-bit float `zscale`/`gbrpf32le` HDR tone-mapping and caps `-filter_threads 2` (on <= 10 GB RAM systems) so laptops stay out of swap.
  - **Universal GPU Auto-Detection**: Supports NVIDIA NVENC (`-extra_hw_frames` scaled to VRAM), Intel QuickSync (`h264_qsv`), AMD AMF (`h264_amf`), Windows Media Foundation (`h264_mf` for Snapdragon X ARM64 & integrated GPUs), Apple VideoToolbox (`h264_videotoolbox` for Apple Silicon & Intel Macs), and CPU `libx264` fallback.
  - **Responsive UI**: Leaves 2 CPU threads free on 6+ thread systems and runs FFmpeg at `BELOW_NORMAL_PRIORITY_CLASS` on Windows so desktop/USB audio never stutters during batch runs.
- **Sony HT-IV300 Audio Compatibility**:
  - Global or per-track modes: `Keep original`, `Convert`, `Convert and keep the original` (converted track placed first and marked `default`, original's `default` flag cleared).
  - Target formats with Standard/Maximum bitrate presets:
    - **Dolby Digital (`ac3`)**: 5.1 `448k` / `640k`; Stereo `192k` / `384k`
    - **Dolby Digital Plus (`eac3`)**: 5.1 `640k` / `1024k`; Stereo `256k` / `384k`
    - **DTS (`dca`, `-strict -2`)**: 5.1 `768k` / `1536k`; Stereo `256k` / `768k` (`5.1(side)` layout)
  - Extracts DTS core from `DTS-HD MA`/`HRA` via `-bsf:a dca_core` without re-encoding; copies already-compatible `AC3`, `DTS`, and `AAC` tracks; optional stereo-to-5.1 upmix (`aresample,aformat=channel_layouts=stereo,surround`).
- **Subtitles**: Preserves embedded subtitles (converts `mov_text` to `srt`), auto-discovers matching `.srt`/`.ass`/`.vtt` files next to the video, detects language tags (`.en` -> `eng`, `.hi` -> `hin`, `.forced`, `.sdh`) and charsets (`UTF-16`, `CP1252`, `UTF-8`), or burns a selected subtitle into video via `burn.ass`.
- **Plex-Style Naming & Safe Atomic Writes**:
  - Movies: `IV300 Library/Title (Year)/Title (Year).mkv`
  - TV Shows: `IV300 Library/Show/Season 02/Show - S02E10.mkv`
  - Writes to `.mkv.part`, renames on completion, and automatically removes `.part` files and empty created folders on error or stop.
  - Prevents Windows sleep during batch conversion (`SetThreadExecutionState`).
- **Security, Integrity & Legal**:
  - HTTPS-only FFmpeg download with atomic `.part` extraction and PE executable header/size validation.
  - SHA-256 verification manifests (`SHA256SUMS.txt` / `checksums.json`) for every downloadable artifact.
  - MIT License (`LICENSE`), Terms of Service (`TERMS.md`), and Privacy Policy (`PRIVACY.md`) bundled in-app on Web, Windows, and Android.

## Quick Start

### Option 1: Windows — Run Without Building
1. Ensure Python 3.10+ (with `tkinter`) is installed.
2. Double-click `run_without_building.bat` (or `IV300Converter.pyw`) to open the redesigned **IV300 Studio** interface.
3. On first launch, if `ffmpeg.exe` / `ffprobe.exe` are missing from AppData, script folder, `PATH`, or WinGet, IV300 Converter offers a one-click HTTPS download into `%LOCALAPPDATA%\IV300 Converter\ffmpeg`.

### Option 1b: macOS & Linux Laptops / PCs
1. Install Python 3.10+ (with `tkinter`) and FFmpeg (`brew install ffmpeg` on macOS, `sudo apt install ffmpeg python3-tk` on Ubuntu/Debian, or your distro's package manager).
2. Run `python3 IV300Converter.pyw` (automatically uses Apple VideoToolbox on Mac, or Intel QSV / NVENC / AMD AMF / CPU x264 on Linux).

### Option 2: Windows — Build Standalone `.exe` & `.msi`
1. Run `build_exe.bat` (installs PyInstaller automatically if needed and builds `dist\IV300 Converter.exe`).
2. Run `build_msi.bat` (uses WiX Toolset v4 + `IV300Converter.wxs` + `LICENSE.rtf`) to generate `dist\IV300-Converter-v2.3-win-<arch>.msi`.

### Option 3: Android v2.3 (Direct Update Over v2.2)
- Open `android/` (or extract `IV300-Android-v2.3.zip`) in Android Studio with JDK 17.
- Keeps package ID `com.iv300.converter`, `minSdk 24`, `targetSdk 36`, identical DataStore keys, and bumps `versionCode` from `4` to `5` (`versionName = "2.3.0"`).
- Sign with the same v2.2 release keystore (`keystore.properties` or `IV300_*` env vars) so one APK both updates existing v2.2 installs in-place and fresh-installs for new users.

### Option 4: Automated Cloud Builds (GitHub Actions)
- Push to `main`, push a `v*` tag, or trigger `.github/workflows/build-release.yml` manually to build real Android v2.3 `.apk`/`.aab` and Windows v2.3 x64 `.exe`/`.msi` artifacts with combined SHA-256 checksums.
- Configure optional GitHub Secrets (`IV300_KEYSTORE_BASE64`, `IV300_STORE_PASS`, `IV300_KEY_ALIAS`, `IV300_KEY_PASS`, `IV300_GOOGLE_WEB_CLIENT_ID`) for signed release APKs; the workflow automatically verifies the signing certificate SHA-256 matches v2.2 (`c5704781c941ccead68f35dba2191dd69e0b4fe8fb392a3ecea8ed21d10eeadb`).

## Files Included (Windows Package)

- `IV300Converter.pyw` — Complete desktop application (redesigned IV300 Studio UI + `--legacy-tk` fallback + FFmpeg engine)
- `iv300.ico` — Multi-resolution Windows icon
- `build_exe.bat` — PyInstaller `--onefile --windowed` build script
- `build_msi.bat` / `IV300Converter.wxs` / `LICENSE.rtf` — WiX v4 MSI installer builder
- `run_without_building.bat` — Direct Python launcher
- `LICENSE`, `TERMS.md`, `PRIVACY.md`, `README.md`, `ARCHITECTURE_GUIDE.txt` — Legal & documentation

## Troubleshooting

- If double-clicking `IV300Converter.pyw` or `run_without_building.bat` does not open a window, run `run_without_building.bat` from Command Prompt or run `python IV300Converter.pyw` to see any console output.
- Make sure Python 3.10+ from [python.org](https://www.python.org/downloads/) was installed with **"tcl/tk and IDLE"** enabled (`run_without_building.bat` automatically skips Microsoft Store `WindowsApps` stubs).
- Any startup error is also logged to `%LOCALAPPDATA%\IV300 Converter\startup_error.log` and displayed in an error dialog.
