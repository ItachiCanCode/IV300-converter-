# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `v2.3.x` | Yes (active source & Windows packages) |
| `v2.2.x` | Security fixes only (prebuilt Android binary) |
| `<= v2.1` | No (legacy) |

## Reporting a Vulnerability

Please **do not** open a public issue with sensitive vulnerability details, credentials, or exploit payloads.

Instead, use **GitHub Security Advisories** (**Security → Report a vulnerability**) on this repository with:
- Affected platform (Web, Windows, macOS, Linux, or Android) and version
- Steps to reproduce and expected vs. actual behavior
- Any relevant sanitized logs (remove personal paths, tokens, or filenames)

## Security & Integrity Practices

- **No Secrets in Source**: Release signing keystores (`keystore.properties` / `IV300_*` env vars) and Google OAuth client IDs (`local.properties` / `IV300_GOOGLE_WEB_CLIENT_ID`) are never hardcoded or committed.
- **Verified Downloads**: Every file in `public/downloads/` has a SHA-256 entry in `SHA256SUMS.txt` and `checksums.json`. The web portal checks downloaded bytes using the Web Crypto API before offering the save link.
- **Windows FFmpeg Download Safety**: Downloads use HTTPS only, write to atomic `.part` files, and verify PE (`MZ`) executable headers and minimum file size before installing.
- **Android Hardening**: Cleartext HTTP traffic is disabled (`network_security_config.xml`), unused legacy storage permissions are removed, and backup/data-extraction rules explicitly restrict exported data.
- **Privacy**: Video conversion runs 100% locally on your device. See [`PRIVACY.md`](PRIVACY.md) for details.
