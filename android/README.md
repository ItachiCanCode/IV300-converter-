# IV300 Converter v2.6.0 (Universal Android Release — Full FFmpeg 16KB)

Convert HEVC / H.265, 10-bit HDR, and high-resolution MKV/MP4 movies directly on **any Android phone, tablet, foldable, or Chromebook (Android 7.0 through Android 17)** into **8-bit H.264 High@L4.1 / L4.2 (up to 1080p)** MP4 files compatible with **HT-IV300 USB playback**, organized automatically into **structured `IV300 Library/` folders**.

## Universal Device Compatibility
- **OS Coverage:** `minSdk = 24` (Android 7.0) through `targetSdk = 36` — covers >99% of active Android devices.
- **All Architectures & Form Factors:** Pure Kotlin/Java + standard Android `MediaCodec` / OpenGL ES 2.0 (works natively across `arm64-v8a`, `armeabi-v7a`, `x86`, and `x86_64`), with multi-window resizing, tablets, foldables, desktop windowing/Chromebook support, and `largeHeap` stability on low-RAM devices.
- **Hardware SoC Encoders:** Auto-detects hardware AVC encoders & HEVC decoders across mobile SoCs — with automatic API 24+ format fallback and system AVC encoder retry if a chip rejects explicit High@L4.2 profile constraints.
- **R8 Shrunk & Optimized:** Release builds enable R8 code shrinking and resource shrinking for fast installs and minimal footprint.

## Features
- **Direct Launch & Runtime Permissions:** Opens straight into the converter (no forced welcome screen), requests media & notification permissions once on first launch, and keeps Google account sign-in optional inside **Settings**.
- **In-App Updates & Android Polish (V2.5):** Check GitHub Releases directly from **Settings → Updates & Version** (optional startup check, HTTPS allowlisted), view **What's New**, share videos into IV300 from any app (`video/*`), and jump straight in via launcher app shortcuts.
- **Home-Theater Audio DSP (V2.5):** Surround Upmix (5.1) / Stereo Downmix (2.0), Dialogue Boost (`+3 dB` / `+6 dB`), Night Mode DRC, Bass Boost, and soft-knee peak limiter.
- **Unified Motion & Accessibility (V2.5):** 180ms hardware-accelerated tab transitions matching Desktop, automatic reduced-motion support (respects Android Animator Duration Scale to freeze backdrop & skip animations), plus one-tap **Copy Local Diagnostics** inside Settings (zero network telemetry).
- **Liquid Glass UI & Camcorder Icon:** Blue camcorder launcher/adaptive icon, safe-area 48×48dp Settings gear, animated **HT-IV300 VFD telemetry cavity**, **Liquid Glass** default (`#2997FF`, opacity & specular controls) plus Cinema Slate, Dark, and Light themes, output size estimates, long-press **Clear Done**, and auto-retry for failed/stopped items on Start.
- **Mobile Performance Tuning:** Hardware-aware presets (`Low`, `Medium`, `High`, `Extreme`) with Thermal Guard, Battery Policy, BIG.LITTLE Core Cap, mobile bitrate tiers, live FPS watchdog step-down, and one-tap **Optimize App** hardware detection.
- **Original Synthesized Audio:** Clean synthesized UI feedback chimes (`ui_*.wav` in `res/raw/`).
- **WorkManager + Atomic Cleanup:** Runs inside an expedited `CoroutineWorker` foreground service with WakeLock & live notification progress; writes to a `.part` staging file and deletes incomplete files automatically on Stop or Error.
- **SAF USB / SD Destination & Optional Backup:** Save directly to Android `Movies/IV300 Library` (MediaStore on Android 10+, Movies with automatic app-external fallback on Android 7–9) or pick any external USB OTG / SD folder via Storage Access Framework.

## Build & Distribution (Universal APK + Play Store AAB)
- Package ID: `com.iv300.converter` (`versionCode = 9`, `versionName = "2.6.0"`, `minSdk = 24`, `targetSdk = 36`).
- Bundled native runtime: `io.github.jamaismagic.ffmpeg:ffmpeg-kit-main-full-gpl-16kb:6.1.4` (16KB page-aligned full-GPL FFmpeg + FFprobe across `arm64-v8a`, `armeabi-v7a`, `x86`, and `x86_64`) plus `NotoSansCJK` subtitle burn-in fonts (`~225–230 MB` universal APK, zero fake bloat).
- Copy `keystore.properties.example` to `keystore.properties` (or set `IV300_KEYSTORE_PATH`, `IV300_STORE_PASS`, `IV300_KEY_ALIAS`, `IV300_KEY_PASS`) to sign release builds with your private keystore.
- Copy `local.properties.example` to `local.properties` and set `IV300_GOOGLE_WEB_CLIENT_ID` (or export it as an env var) to enable optional Credential Manager Google Sign-In in Settings.

```bash
export ANDROID_HOME=/path/to/android-sdk
./gradlew testDebugUnitTest assembleRelease bundleRelease
```
