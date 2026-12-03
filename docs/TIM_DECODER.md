# Native TIM image preview

The Asset Lab accepts one standard, uncompressed PlayStation `.TIM` file at a time. The browser reads the selected file with the File API and decodes it in the current tab. It does not send the file to a server, store it in the repository or publish it in the Pages artifact.

## Supported modes

- 4-bit indexed color with a CLUT palette.
- 8-bit indexed color with a CLUT palette.
- 15-bit direct color stored in 16-bit words.
- 24-bit direct RGB color.

For indexed images, the palette index field selects a CLUT palette when the TIM contains several palette rows. The default is palette 0.

## Parser behavior and limits

The decoder validates the TIM identifier, header, section lengths and image dimensions. It rejects mixed mode, compressed/non-standard headers, absent palettes and malformed/truncated image data. It previews a single TIM image only; it does not extract TIM files from the game's BIN/ISO/INT containers, and it does not decode animation, XA audio or STR video.

The STP bit in 15-bit colors is approximated as half alpha in the browser preview. Actual PlayStation semi-transparency depends on GPU drawing mode, so this preview is useful for inspecting texture pixels but is not a pixel-perfect recreation of PS1 blending.

## Format references

- [psx.wiki — TIM (Screen Image Data)](https://psx.wiki/formats/tim/) documents the little-endian header, CLUT, 4/8/15/24-bit modes and packed pixel data.
- [psx-spx — Textures, 2D and 3D Graphics](https://psx-spx.consoledev.net/dev/ps1/cdr/cdromfileformats/graphics/) describes TIM section layout, word-based image widths, and known non-standard/compressed variants.
- [Open-Ribbon — TIM format](https://open-ribbon.github.io/documentation/file-types/tim/) gives a concise overview of CLUT entries and STP transparency semantics.

This implementation follows the standard 3-bit PMODE plus bit-3 CLUT flag packing used by the references above. It intentionally does not guess at game-specific container or mixed-image layouts.
