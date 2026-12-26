## Summary
<!-- Briefly describe what this PR changes and why. -->

## Affected Platforms
- [ ] Android (`android/`)
- [ ] Desktop (`desktop/` / Windows / macOS / Linux)
- [ ] Web Portal (`src/`)
- [ ] Packaging / Installer / CI (`.github/`, `public/downloads/`)
- [ ] Docs / Legal

## Verification Checklist
- [ ] `npm run lint` (`tsc --noEmit`) passed
- [ ] `npm run build` passed
- [ ] `cd desktop && cargo test --locked --all-targets` passed (if Rust desktop code changed)
- [ ] `cd android && ./gradlew testDebugUnitTest` passed (if Android Kotlin code changed)
- [ ] `SHA256SUMS.txt` and `checksums.json` updated (if downloadable artifacts changed)
- [ ] Reduced-motion preferences respected and transitions remain smooth
- [ ] No hardcoded secrets, API keys, tokens, or keystores included
- [ ] Universal compatibility preserved (no single-phone/single-PC assumptions)
