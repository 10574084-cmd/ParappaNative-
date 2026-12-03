# Native TIM image preview

The Asset Lab accepts one standard, uncompressed PlayStation `.TIM` file or an extracted PaRappaSource-style `.INT` resource file. For INT files, it scans the four-sector block headers and extracts TIM entries from type-1 blocks. The browser reads the selected file with the File API and decodes it in the current tab. It does not send the file to a server, store it in the repository or publish it in the Pages artifact.

## Supported modes

- 4-bit indexed color with a CLUT palette.
- 8-bit indexed color with a CLUT palette.
- 15-bit direct color stored in 16-bit words.
- 24-bit direct RGB color.

For indexed images, the palette index field selects a CLUT palette when the TIM contains several palette rows. The default is palette 0.

## Parser behavior and limits

The decoder validates the TIM identifier, header, section lengths and image dimensions. It rejects mixed mode, compressed/non-standard headers, absent palettes and malformed/truncated image data. For INT files, it uses the type, item count and payload-sector fields from the 4-sector block header, then reads each type-1 TIM entry length from the 5-word metadata table. Type-2 VAB and type-3 memory payloads are skipped. The current tool does not extract files from a BIN/ISO filesystem, nor does it decode VAB audio, animation or STR video.

The STP bit in 15-bit colors is approximated as half alpha in the browser preview. Actual PlayStation semi-transparency depends on GPU drawing mode, so this preview is useful for inspecting texture pixels but is not a pixel-perfect recreation of PS1 blending.

## Format references

- [psx.wiki — TIM (Screen Image Data)](https://psx.wiki/formats/tim/) documents the little-endian header, CLUT, 4/8/15/24-bit modes and packed pixel data.
- [psx-spx — Textures, 2D and 3D Graphics](https://psx-spx.consoledev.net/dev/ps1/cdr/cdromfileformats/graphics/) describes TIM section layout, word-based image widths, and known non-standard/compressed variants.
- [Open-Ribbon — TIM format](https://open-ribbon.github.io/documentation/file-types/tim/) gives a concise overview of CLUT entries and STP transparency semantics.

This implementation follows the standard 3-bit PMODE plus bit-3 CLUT flag packing used by the references above. It intentionally does not guess at game-specific container or mixed-image layouts.
