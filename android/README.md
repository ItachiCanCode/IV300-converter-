# IV300 Converter v2.3.1 (Universal Android Release)

Convert HEVC / H.265, 10-bit HDR, and high-resolution MKV/MP4 movies directly on **any Android phone, tablet, foldable, or Chromebook (Android 7.0 Nougat through Android 17)** into **8-bit H.264 High@L4.1 / L4.2 (up to 1080p)** MP4 files compatible with **Sony HT-IV300 USB playback**, organized automatically into **Plex-ready `IV300 Library/` folders**.

## Universal Device Compatibility
- **OS Coverage:** `minSdk = 24` (Android 7.0 Nougat) through `targetSdk = 36` — covers >99% of active Android devices.
- **All Architectures & Form Factors:** Pure Kotlin/Java + standard Android `MediaCodec` / OpenGL ES 2.0 (works natively across `arm64-v8a`, `armeabi-v7a`, `x86`, and `x86_64`), with multi-window resizing, tablets, foldables, DeX/Chromebook support, and `largeHeap` stability on low-RAM devices.
- **All SoC Hardware Encoders:** Auto-detects hardware AVC encoders & HEVC decoders across Qualcomm Snapdragon (`QTI`), Google Tensor, Samsung Exynos, MediaTek Dimensity/Helio, Huawei Kirin, and x86 — with automatic API 24+ format fallback and system AVC encoder retry if a chip rejects explicit High@L4.2 profile constraints.
- **R8 Shrunk & Optimized:** Release builds enable R8 code shrinking and resource shrinking for fast installs and minimal footprint.

## Features
- **Material 3 + Apple Liquid Glass UI** with safe-area 48×48dp Settings gear, animated **Sony HT-IV300 VFD telemetry cavity**, Apple Liquid Glass default (`#2997FF`, opacity & specular controls) plus Sony/Dark/Light themes, output size estimates, long-press **Clear Done**, and auto-retry for failed/stopped items on Start.
- **Hardware-Aware CPU/GPU Performance Presets** (`Low`, `Medium`, `High`, `Extreme`) with live FPS watchdog step-down and one-tap **Optimize App** hardware detection.
- **Authentic PS5 SoundPool SFX** (`nav`, `select`, `back`, `start`, `complete`, `error`, `startup`) preloaded as low-latency PCM WAVs in `res/raw/`.
- **WorkManager + Atomic Cleanup**: Runs inside an expedited `CoroutineWorker` foreground service with WakeLock & live notification progress; writes to a `.part` staging file and deletes incomplete files automatically on Stop or Error.
- **SAF USB / SD Destination & Google Account Sync**: Save directly to Android `Movies/IV300 Library` (MediaStore on Android 10+, Movies with automatic app-external fallback on Android 7–9) or pick any external USB OTG / SD folder via Storage Access Framework.

## Build & Distribution (Universal APK + Google Play Store AAB)
- Package ID: `com.iv300.converter` (`versionCode = 6`, `versionName = "2.3.1"`, `minSdk = 24`, `targetSdk = 36`).
- Copy `keystore.properties.example` to `keystore.properties` (or set `IV300_KEYSTORE_PATH`, `IV300_STORE_PASS`, `IV300_KEY_ALIAS`, `IV300_KEY_PASS`) to sign release builds with your private keystore.
- Copy `local.properties.example` to `local.properties` and set `IV300_GOOGLE_WEB_CLIENT_ID` (or export it as an env var) to enable live Credential Manager Google Sign-In.
- **For Google Play Store:** Upload your signed `.aab` (Android App Bundle) in Play Console and enable **Play App Signing**.

```bash
export ANDROID_HOME=/path/to/android-sdk
./gradlew testDebugUnitTest assembleRelease bundleRelease
```
