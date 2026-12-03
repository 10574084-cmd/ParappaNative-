# PaRappaSource findings for a native browser rebuild

This note summarizes the public source tree at [cuckydev/PaRappaSource](https://github.com/cuckydev/PaRappaSource). It describes the available source, not data extracted from a game disc.

## 1. Startup and the original runtime

The checked-in `src/boot/prmain.c` entry point calls `App_Init()` and `App_Loop()`.

The `App_Init()` sequence in `src/boot/prapp.c` initializes PlayStation memory and callbacks, the graphics/composition system, CD access, sound, and text before starting the game loop. These services are native PS1 SDK interfaces, so a browser implementation needs equivalent browser-side systems rather than linking the original libraries.

The current browser prototype has early equivalents for only a subset:
- Canvas 2D drawing in place of the PS1 GPU/composition API.
- Web Audio timing clicks in place of the sound subsystem.
- Keyboard and on-screen controls in place of the PlayStation controller reader.
- Browser time and scheduled audio events in place of the original frame/synchronization loop.

## 2. Menu and scene loading

The boot menu code loads common data and composition data for scene 0, then displays the Sony and Masaya startup cards. The composition code reads TIM image data, transfers pixel and palette data to PS1 video memory, and uses sprite commands and ordering tables to draw the cards with fades.

The scene table in `prapp.c` has nine entries. Only the scene 0 functions are defined in the source tree as ordinary C functions. The remaining scene function pointers are hard-coded PS1 memory addresses and rely on overlay code being loaded into the original memory layout.

The currently checked-in `src/scn0/prscn0.c` functions only print diagnostic messages. This is evidence that the checked-in source tree does not include the full gameplay scene implementations.

## 3. Disc and asset data

The CD subsystem in `src/boot/prcd.c` searches named files on the disc and reads sector-based data. Its custom record parser distinguishes several data kinds:
- `1`: TIM image data, passed to the composition/texture loader.
- `2`: VAB sound-bank data, passed to the sound-bank functions.
- `3`: memory payloads copied into allocated runtime memory.
- `0xFFFFFFFF`: a terminator.

The declarations in `prvdatal.c` identify files such as the common scene data, menu composition data and scene overlay files. The browser port will need a documented parser and loader for the relevant data formats before any extracted scene content can be rendered or played.

## 4. Why the original build is not a web build

The source Makefile and `mips/common.mk` target a 32-bit little-endian MIPS PlayStation executable. They select a MIPS GCC toolchain, use PSY-Q SDK include and library directories, and emit a PlayStation executable plus overlay binaries.

That output is not HTML, JavaScript or WebAssembly. A native browser port must reimplement the necessary runtime behavior using browser APIs; simply running the old Makefile in GitHub Actions would not create the requested web game.

## 5. Recommended order of implementation

1. Formalize the extracted-data formats and create safe, testable parsers.
2. Rebuild texture, palette, sprite and animation handling with Canvas/WebGL.
3. Rebuild controller commands and timing judgement with a deterministic audio clock.
4. Rebuild the scene state machine and level-specific scripts.
5. Add locally supplied, authorized data for testing; do not place a commercial disc image or protected assets in the public Pages repository.
6. Compare each subsystem against reference behavior before marking a stage complete.

## Current boundary

The deployed page is an original browser rhythm-engine prototype. It is not yet a faithful port of the original campaign, animations, characters, video or soundtrack. No emulator is used and no commercial disc image is embedded in the Pages site.


## Mapping a local disc image

The browser-side Disc Browser reads ISO 9660 metadata and directory sectors from a local BIN/ISO file. It can list names and extents for paths already described by the project's build metadata, but it does not publish disc contents or decompile the retail executable. The directory inventory is a map for later format analysis and original web-runtime implementation.

The checked-in PaRappaSource boot code's CD reader identifies block types for TIM image data, VAB sound-bank data, memory payloads and a terminator. This helps explain the resource-loading architecture, but it is not the missing scene logic itself. The native port must rebuild the needed behavior with original browser code and use assets only where their use and distribution are authorized.
