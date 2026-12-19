## Summary
<!-- Briefly describe what this PR changes and why. -->

## Affected Platforms
- [ ] Android (`android/`)
- [ ] Desktop (`IV300Converter.pyw` / Windows / macOS / Linux)
- [ ] Web Portal (`src/`)
- [ ] Packaging / Installer / CI (`.github/`, `public/downloads/`)
- [ ] Docs / Legal

## Verification Checklist
- [ ] `npm run lint` (`tsc --noEmit`) passed
- [ ] `npm run build` passed
- [ ] `python3 -m unittest discover -s tests -v` passed (if Python/FFmpeg logic changed)
- [ ] `SHA256SUMS.txt` and `checksums.json` updated (if downloadable artifacts changed)
- [ ] No hardcoded secrets, API keys, tokens, or keystores included
- [ ] Universal compatibility preserved (no single-phone/single-PC assumptions)
