# Contributing to IV300 Converter

Thank you for helping improve **IV300 Converter**!

## Development Setup

### Web Portal & Interactive Preview
```bash
npm install
npm run dev       # Local dev server (port 3000)
npm run lint      # TypeScript check (tsc --noEmit)
npm run build     # Production build -> dist/
```

### Desktop App (Windows / macOS / Linux)
Requires Python 3.10+ (`PySide6`) and FFmpeg:
```bash
pip install -r desktop/requirements.txt
python3 desktop/IV300Converter.pyw
python3 -m py_compile desktop/IV300Converter.pyw desktop/iv300/*.py
python3 -m unittest discover -s desktop/tests -v
```

### Android App (`android/`)
Requires JDK 17 and Android Studio (SDK 36, `minSdk 24`):
- Copy `android/local.properties.example` to `android/local.properties` (never commit `local.properties`).
- Copy `android/keystore.properties.example` to `android/keystore.properties` for release signing (never commit keystores or passwords).
- Run unit tests: `gradle testDebugUnitTest` (or via Android Studio).

## Guidelines
1. Keep the app **universal** — avoid hardcoding features or copy to a single phone model, CPU, or GPU.
2. Never commit secrets, API keys, OAuth tokens, `.jks`/`.keystore` files, or `local.properties`.
3. Update `public/downloads/SHA256SUMS.txt` and `public/downloads/checksums.json` whenever any downloadable artifact changes.
4. Keep `LICENSE`, `TERMS.md`, and `PRIVACY.md` in sync across root, `public/downloads/`, and `android/`.
5. Run `npm run lint`, `npm run build`, and `python3 -m unittest discover -s tests -v` before opening a pull request.
