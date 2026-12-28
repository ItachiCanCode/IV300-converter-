# IV300 Converter — Privacy Policy

Last updated: December 18, 2026

1. **100% Local Video Processing:** All video probing, encoding, audio conversion, and media library folder organization happen locally on your phone or PC. Your video files, filenames, and media libraries are never uploaded to any server.
2. **Zero Tracking or Ads:** IV300 Converter contains no advertising SDKs, analytics, crash-telemetry uploads, or third-party tracking scripts.
3. **Minimal Permissions (Android):** The Android app requests no `INTERNET` permission. On first launch it asks for optional media & notification access (`READ_MEDIA_VIDEO` on Android 13+, `READ_EXTERNAL_STORAGE` on Android 12 and below, and `POST_NOTIFICATIONS` for conversion progress) while using Android's system file picker (SAF) for chosen files and folders.
4. **Optional Backups & Google Sign-In:**
   - Preferences are stored locally (`DataStore` on Android, browser `localStorage` on Web, local app config on Windows).
   - Android Auto Backup is explicitly restricted to your preference file (`iv300_datastore.preferences_pb`).
   - Live Google Sign-In on Android is optional and activates only if the app builder configures a Google Cloud OAuth Web Client ID (`IV300_GOOGLE_WEB_CLIENT_ID`).
   - Portable JSON backup export/import stays entirely on your device until you choose to move or share the file.
5. **Windows FFmpeg Download:** Only when you click **Install FFmpeg** (if FFmpeg is missing) does the Windows app connect over HTTPS to Gyan.dev or BtbN to download FFmpeg. No user data is sent.
6. **Data Removal:** Uninstall the app or clear its storage/config folder at any time to delete all saved preferences and logs.
