# Local BIN / ISO disc browser

## Purpose

The Disc Browser reads a locally selected BIN or ISO file in the browser and builds a read-only ISO 9660 directory inventory. It does not upload the image, commit it to GitHub, extract files to disk, or publish game assets.

The implementation uses the browser File/Blob API with slice(). It reads a small window near the start of the image to locate the Primary Volume Descriptor, followed by only the sectors containing directory data. It never loads the complete disc image into memory.

## Sector layouts

- 2352-byte raw CD sectors: Mode 1 data begins after the 16-byte sync/header; Mode 2 Form 1 data begins after the 24-byte sync/header/subheader.
- 2336-byte Mode 2 sectors: Form 1 user data begins after the 8-byte subheader.
- Cooked 2048-byte ISO sectors.

For raw images, the reader searches the first 512 physical sectors for the ISO Primary Volume Descriptor, allowing a data-track pregap before the volume starts. The ISO volume descriptor sequence begins at logical block 16. The reader validates the CD001 identifier and 2048-byte logical block size.

The ISO directory walker reads directory records, extents, flags, names, sizes and logical sector positions. It skips dot entries, ignores members from other volumes, and guards against malformed extents, oversized directories, excessive nesting and directory cycles.

## Current limitations

- The indexer supports a single ISO 9660 volume with 2048-byte logical blocks.
- It does not parse CUE sheets, multi-track offsets, multi-extent files, interleaved directories, Joliet names or PlayStation-specific file containers.
- It does not extract files or export audio, video, executables or images.
- It does not compile or decompile the original game executable.
- A disc image with an unusual sector layout, a data track starting outside the scan window, or a non-ISO filesystem may not be recognized.

## Why this is useful for PaRappa Native

The public PaRappaSource build metadata names files and folders such as S0/COMMON.INT, S0/COMOD0.BIN, S1/COMOD1.BIN, and stage XA/STR files. A disc inventory can confirm which paths exist on the selected local copy and show their sizes and sector extents. These facts help map the disc layout to the public source project without placing the original disc image or extracted commercial assets in the public Pages repository.

## References

- [ISO 9660 directory layout and volume descriptors](https://old-file-viewer.bobpritchett.com/docs/iso-9660/) describes the Primary Volume Descriptor, directory-record offsets and root-directory pointer.
- [ISO 9660 on OSDev](https://wiki.osdev.org/ISO_9660) summarizes directory records, extent locations and the dot / dot-dot entries.
- [ISO/IEC 9660:1988 directory structure](https://citeseerx.ist.psu.edu/document?doi=b02c7574e93a8570d6f0818b2d24db10efc73691&repid=rep1&type=pdf) specifies that directory records do not cross logical-sector boundaries and that a zero length marks the unused remainder of a sector.
