# IV300 Converter — Phase 0 Audit & Desktop Migration Plan

## 1. Repository Audit Summary

- **Frontend runtime**: React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + `motion` 12 + `lucide-react`.
- **Core conversion logic (`src/utils/iv300Logic.ts`)**:
  - `parsePlexMediaName`: strips release metadata, handles movies, TV (`S01E02`, `1x02`, `Season X Episode Y`), hyphenated titles, and multi-episode ranges.
  - `computeTargetDimensions`: aspect-ratio preserving 1080p downscale/upscale with even (`mod-2`) rounding.
  - `buildPipelinePreview`: generates 4-tier FFmpeg command chains (`GPU FAST PATH`, `GPU`, `GPU - SW DECODE`, `CPU`) with HDR10-to-SDR Hable tone mapping, Lanczos scaling, audio DSP (`pan`/`surround`/`equalizer`/`bass`/`dynaudnorm`/`adelay`/`atrim`/`alimiter`), and subtitle policies.
- **Verified assets preserved**: `public/downloads/` (Android & Python v2.5.0 source ZIPs, SHA-256 manifests, legal docs), `android/`, and `desktop/` (Python/Qt 6 engine).
- **Audio & perf utilities**: `src/utils/ps5Audio.ts` (synthesized Web Audio API chimes, zero external files) and `src/utils/hardwarePerf.ts` (deterministic preset scoring & watchdog).

## 2. Key Risks & Mitigations

| Risk | Mitigation |
| --- | --- |
| Monolithic UI (`src/App.tsx`, 2578 lines) hides workbench in a modal | Rebuild into modular multi-pane desktop-grade workspace with direct live canvas, resizable inspector, and tabbed power-user views while keeping Downloads & Android Preview accessible. |
| Theme lock (`ThemePerfContext.tsx` forces `data-theme="apple"`) | Unlock semantic CSS custom-property theme system (`oled`, `light`, `contrast`) with `@custom-variant dark` and zero `!important` inversion hacks. |
| Numeric edge cases (mod-8/16 alignment, H.264 L4.1 macroblock limits, Windows reserved filenames, path traversal) | Add `src/utils/iv300Engine.ts` with configurable rounding modes, formula models, bitrate/size/compression estimators, HT-IV300 ceiling validation, and sanitized filename rules. |
| Electron IPC / XSS / filesystem exposure | Enforce `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict CSP, runtime IPC validation (`electron/ipc.ts`), file extension/size limits, and `https:` external URL allowlist. |
| Binary bloat vs. real packaging | Zero dummy padding. Desktop footprint (~165–200 MB unpacked) comes strictly from real Chromium/Electron runtime, bundled Node dependencies, renderer `dist`, icons, and optional verified FFmpeg binaries. |
| Sandbox build constraints | Electron manifests live in `electron/` + `electron-builder.yml` so the Vite web app builds and previews cleanly on port 3000 inside AI Studio while GitHub Actions produces native Windows/macOS/Linux installers. |

## 3. State Schema (v3, auto-migrates from `iv300_desktop_cfg_v2`)

- `WorkbenchConfig`: encoder, preset, quality (CQ/CRF 14–30), scaleMode, video filters, audio codec/DSP/delay, subtitles, plexLayout, source media specs (`srcWidth`, `srcHeight`, `srcFps`, `srcHdr`, `srcDurationMin`, `srcBitrateMbps`, `srcChannels`), and formula overrides (`dimensionRounding`, `precision`, `targetLevelOverride`, `formulaModel`, `audioGainRounding`).
- `PresetProfile[]`: saved/pinned/tagged presets with import/export and JSON schema validation.
- `ConversionLogEntry[]`: searchable history with timestamps, pipeline, status, summary snapshot, user notes, and tags.
- `HistoryStack`: undo/redo snapshots (capped at 50 entries).
- `UiPrefs`: `theme` (`oled` | `light` | `contrast`), `density` (`comfortable` | `compact`), `inspectorWidth`, `locked` (read-only safety mode), `sfxEnabled`, `motionMode` (`system` | `full` | `reduced`).

## 4. IPC Boundaries (`electron/ipc.ts`)

All IPC calls pass through `contextBridge` (`window.iv300Desktop`) with runtime validation on both ends:

- `app:get-info` — app version, platform, arch, packaged flag, offline capability.
- `dialog:open-files` — native open dialog filtered to allowlisted media/batch extensions.
- `fs:read-batch-file` — UTF-8 text intake for `.csv`, `.json`, `.txt` (max 10 MB, no traversal).
- `fs:export-file` — native save dialog restricted to `.csv`, `.json`, `.md`, `.txt` (max 20 MB).
- `clipboard:write-text` — OS clipboard copy with length cap.
- `shell:open-external` — strictly validated `https:` links only.
- `logger:write` — structured JSONL logging to app `userData/logs/`.
- `updater:check` / `updater:get-status` — offline-safe auto-update hook (`electron-updater`).
- `tray:set-state` — updates native system tray tooltip/status.
- `window:control` — minimize, toggle maximize, close.
- Push events (`menu:action`, `updater:status`, `app:files-dropped`) with unsubscribe cleanup.

## 5. Packaging Targets (`electron-builder.yml`)

- **Windows (x64 / arm64)**: NSIS (`Setup.exe`) + MSI (`.msi`), code-signing placeholders.
- **macOS (universal: x64 + arm64)**: DMG + PKG, hardened runtime entitlements & notarization env placeholders.
- **Linux (x64 / arm64)**: AppImage + DEB.
- **CI telemetry (`.github/workflows/build-electron.yml`)**: prints byte-exact size breakdown across Electron/Chromium runtime, `node_modules`, renderer `dist`, assets, and packaged installers.
