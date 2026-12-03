# Native browser port — technical status

## What exists in this repository

This branch now contains a browser-native prototype:
- Canvas 2D rendering for the playfield.
- Web Audio-generated timing clicks (no sampled game audio).
- Browser keyboard and touch/click input.
- A small rhythm test chart and scoring loop.
- Prototype settings for Always COOL, level unlocks, practice mode and score multipliers.
- A GitHub Actions workflow that publishes the repository root to GitHub Pages.

This is an engine experiment, not a complete PaRappa the Rapper port. The current visuals, charts and generated tones are placeholders created for this project.

## Findings from PaRappaSource

The public PaRappaSource repository describes itself as a PlayStation decompilation. Its README says that producing a playable rebuilt ISO requires the contents of a user's own disc extracted into an `iso/` directory, including XA and STR files prepared as 2336-byte sectors.

The Makefile links PlayStation-specific libraries such as libapi, libetc, libgpu, libpad, libsnd and libspu. The checked-in boot code initializes the PS1 runtime, memory, CD access, sound and menu flow. Its scene dispatch table references nine scenes, but only scene 0 has a checked-in implementation in the source tree; the other scene entry points are hard-coded overlay addresses. The checked-in scene 0 functions are diagnostic stubs.

That source is useful reverse-engineering evidence, but it is not a browser-ready engine and does not contain the full level implementations or disc media needed to recreate the original game.

## Next reverse-engineering milestones

1. Document the scene, timing, controller, animation and audio data formats from the decompilation and authorized local game data.
2. Build browser-side scene, animation, input, timing and audio subsystems with JavaScript/Web APIs.
3. Validate each subsystem against independently captured reference behavior.
4. Replace the placeholder chart and graphics only with assets the project owner has permission to use.
5. Add widescreen layout and high-resolution rendering after gameplay timing is stable.

## Distribution boundary

Do not commit a commercial game image, disc dump, soundtrack, video, character art or extracted game assets to this public Pages repository. The site should contain only original code and assets that can be distributed here.
