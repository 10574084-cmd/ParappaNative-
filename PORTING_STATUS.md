# Native browser port — technical status

## Current browser prototype

The public Pages deployment now contains:
- A responsive title menu and level-selection screen.
- A native Canvas 2D playfield (no emulator).
- Web Audio-generated metronome/cue tones, scheduled against the AudioContext clock.
- Keyboard controls (A/S/D/F and arrow-key alternatives), standard Gamepad API face buttons / D-pad, and touch buttons.
- Timing judgement with COOL / GOOD / BAD / MISS ranges.
- Cheats for Always COOL, unlocking test charts, practice mode, score multiplier and starting-score override.
- Event-based test charts in `charts.js`, including support for non-uniform beat spacing.
- A local Asset Lab that previews standard uncompressed TIM images and reads TIM records from PaRappaSource-style INT resource blocks without uploading them.
- A Disc Browser that indexes local 2352-byte raw BIN, 2336-byte Mode 2, or 2048-byte ISO images using small Blob slices, and can load selected .INT/.TIM entries directly into Asset Lab in bounded local-memory batches; the full disc image is never loaded into RAM or uploaded.
- A TIM decoder for 4-bit/8-bit CLUT, 15-bit direct and 24-bit direct images, with tests.
- Unit tests for timing judgement, score clamping and chart validation.
- GitHub Actions deployment to GitHub Pages, with JavaScript syntax checks and `node --test`.

These charts, graphics and generated tones are original prototype placeholders. The page is not yet a faithful reproduction of the original game.

## Findings from PaRappaSource

The public PaRappaSource repository is a PlayStation-oriented decompilation, not a browser-ready source project.

The startup path calls `App_Init()` and `App_Loop()`. Initialization uses PlayStation memory, graphics, CD, sound and text services. The menu reads TIM graphics and runs Sony/Masaya splash screens. The CD data reader recognizes TIM image, VAB sound-bank, memory-payload and terminator records.

The scene dispatch table has nine scene slots, but only scene 0 has ordinary source functions in the checked-in tree; the remaining slots are hard-coded overlay addresses. The checked-in scene 0 functions are diagnostic stubs. The original Makefile targets a little-endian MIPS PlayStation executable and overlay binaries using PS1 SDK libraries.

See [docs/REVERSE_ENGINEERING.md](./docs/REVERSE_ENGINEERING.md) for source-tree notes and [docs/TIM_DECODER.md](./docs/TIM_DECODER.md) for the current image decoder.

## Browser reconstruction milestones

1. **Native web foundation — in place:** page layout, Canvas renderer, Web Audio timing, input, scoring, progression and cheats.
2. **Chart model — in place for prototype charts:** event-based chart schema with validation and non-uniform beat positions. This does not claim to reproduce the original game's internal chart format.
3. **Asset/data parsing — partial:** individual uncompressed TIM images can be decoded locally; type-1 INT blocks can be indexed for TIM records; and supported INT/TIM files can be read directly from a local BIN/ISO into Asset Lab with a 128 MiB per-file cap. Export, compressed/mixed TIMs, VAB audio, STR video, and other asset formats remain unimplemented.
4. **Rendering and animation — not yet implemented:** rebuild TIM/palette/sprite handling for Canvas or WebGL, then add original animation state.
5. **Scene/level scripting — not yet implemented:** reconstruct the per-stage logic and response state machine.
6. **Audio — placeholder only:** replace generated test clicks with a browser audio pipeline once relevant formats and authorized reference data have been understood.
7. **HD/widescreen validation — partial:** the web layout uses a responsive 16:9 canvas, but no original level scenes are rendered yet.

## Decompilation boundary

The Disc Browser is a filesystem indexer, not a decompiler. It identifies file paths, extents and sizes but does not disassemble the commercial executable or publish its code/assets. The public PaRappaSource project supplies partial reverse-engineered C source and format clues; the native browser project must implement compatible behavior as original web code. The currently checked-in PaRappaSource tree still lacks most scene overlays.

## Distribution boundary

Do not commit a commercial disc image, disc dump, soundtrack, videos, character art or extracted game assets to this public Pages repository. The site should contain only original code and assets that may be redistributed. Any private reference data should remain outside the public deployment.
