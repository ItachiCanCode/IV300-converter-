# Changelog

## 2.3.0 (Studio Refresh) — 2026-12-20
- **Redesigned Windows app:** Rebuilt `IV300Converter.pyw` into a calm sidebar studio (`Queue`, `Video`, `Audio`, `Subtitles`, `Output`), recessed progress strip, copyable console log, keyboard shortcuts (`1–5`, `Ctrl+O`, `Esc`), and 4 themes (`--legacy-tk` fallback included).
- **Calm website:** Removed dizzying animations and updated the Desktop preview to match **Windows Studio v2.3**.
- **CI fixes:** Fixed the headless Windows test hang (`MessageBoxW` / `winsound` guards + 3-min timeout) and enabled automatic GitHub Pages setup.
- **SHA-256 fix:** Fixed download integrity verification to match `checksums.json`.
- **Core v2.3 features:** Universal Android 7–17 (`versionCode 5`), VideoToolbox/VAAPI hardware support, WiX v4 `.msi` builder, HTTPS-only FFmpeg downloads, and MIT/Terms/Privacy docs.

## 2.2.0
- Universal Android APK/AAB (API 24–36), Windows x64/ARM64/x86 zips, and 4 synced themes.

## 2.1.0 / 2.0.0 / 1.0.0
- Earlier releases archived in `public/downloads/` and `archive/v1.0/`.
