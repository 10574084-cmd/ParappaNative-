const LOGICAL_BLOCK_SIZE = 2048;
const RAW_SECTOR_SIZE = 2352;
const MODE2_SECTOR_SIZE = 2336;
const MAX_SCAN_SECTORS = 512;
const MAX_DIRECTORY_BYTES = 8 * 1024 * 1024;
const MAX_ENTRIES = 12000;
const MAX_DEPTH = 16;

const ASCII = new TextDecoder("ascii");

function hasAscii(bytes, offset, text) {
  if (offset < 0 || offset + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

function readBothEndian32(view, offset, label) {
  const little = view.getUint32(offset, true);
  const big = view.getUint32(offset + 4, false);
  if (little !== big) throw new Error("Invalid both-endian " + label + " field.");
  return little;
}

function readBothEndian16(view, offset, label) {
  const little = view.getUint16(offset, true);
  const big = view.getUint16(offset + 2, false);
  if (little !== big) throw new Error("Invalid both-endian " + label + " field.");
  return little;
}

function raw2352Payload(sector) {
  if (sector.length !== RAW_SECTOR_SIZE || sector[0] !== 0 || sector[11] !== 0) {
    throw new Error("Invalid raw CD sector sync pattern.");
  }
  for (let i = 1; i <= 10; i++) {
    if (sector[i] !== 0xFF) throw new Error("Invalid raw CD sector sync pattern.");
  }

  const mode = sector[15];
  if (mode === 1) return { payload: sector.subarray(16, 16 + LOGICAL_BLOCK_SIZE), mode: "Mode 1" };
  if (mode === 2) {
    const submode = sector[18];
    if ((submode & 0x20) !== 0) throw new Error("Encountered a Mode 2 Form 2 sector where ISO file data was expected.");
    return { payload: sector.subarray(24, 24 + LOGICAL_BLOCK_SIZE), mode: "Mode 2 Form 1" };
  }
  throw new Error("Unsupported raw CD sector mode " + mode + ".");
}

function getSectorPayload(sector, sectorSize) {
  if (sectorSize === RAW_SECTOR_SIZE) return raw2352Payload(sector);
  if (sectorSize === MODE2_SECTOR_SIZE) {
    if (sector.length !== MODE2_SECTOR_SIZE) throw new Error("Truncated 2336-byte sector.");
    if ((sector[2] & 0x20) !== 0) throw new Error("Encountered a Mode 2 Form 2 sector.");
    return { payload: sector.subarray(8, 8 + LOGICAL_BLOCK_SIZE), mode: "Mode 2 Form 1 (2336-byte sector)" };
  }
  if (sectorSize === LOGICAL_BLOCK_SIZE) {
    if (sector.length !== LOGICAL_BLOCK_SIZE) throw new Error("Truncated 2048-byte sector.");
    return { payload: sector, mode: "2048-byte ISO image" };
  }
  throw new Error("Unsupported sector size.");
}

async function findPrimaryVolumeDescriptor(blob, sectorSize) {
  const physicalSectorCount = Math.floor(blob.size / sectorSize);
  const lastScanSector = Math.min(MAX_SCAN_SECTORS, physicalSectorCount - 1);
  if (lastScanSector < 16) throw new Error("Disc image is too small to contain an ISO 9660 volume descriptor.");

  const scanBytes = (lastScanSector + 1) * sectorSize;
  const scan = new Uint8Array(await blob.slice(0, scanBytes).arrayBuffer());

  for (let physicalSector = 16; physicalSector <= lastScanSector; physicalSector++) {
    const start = physicalSector * sectorSize;
    const rawSector = scan.subarray(start, start + sectorSize);

    try {
      const { payload, mode } = getSectorPayload(rawSector, sectorSize);
      if (payload[0] === 1 && hasAscii(payload, 1, "CD001") && payload[6] === 1) {
        return {
          physicalSector,
          basePhysicalSector: physicalSector - 16,
          pvd: payload.slice(),
          sectorMode: mode
        };
      }
    } catch {
      // Audio and non-data sectors can occur before or between data structures.
    }
  }

  throw new Error("No ISO 9660 Primary Volume Descriptor was found near the start of this image.");
}

function parseDirectoryRecord(view, offset, recordLimit) {
  const recordLength = view.getUint8(offset);
  if (recordLength < 34 || offset + recordLength > recordLimit) {
    throw new Error("Invalid ISO 9660 directory record length.");
  }

  const identifierLength = view.getUint8(offset + 32);
  if (identifierLength === 0 || 33 + identifierLength > recordLength) {
    throw new Error("Invalid ISO 9660 file identifier.");
  }

  const extent = readBothEndian32(view, offset + 2, "extent location");
  const size = readBothEndian32(view, offset + 10, "file data length");
  const flags = view.getUint8(offset + 25);
  const volumeSequence = readBothEndian16(view, offset + 28, "volume sequence");
  const identifier = new Uint8Array(view.buffer, view.byteOffset + offset + 33, identifierLength);

  let name;
  if (identifierLength === 1 && identifier[0] === 0) name = ".";
  else if (identifierLength === 1 && identifier[0] === 1) name = "..";
  else name = ASCII.decode(identifier).replace(/;\d+$/, "").replace(/\.$/, "");

  return {
    name,
    extent,
    size,
    flags,
    isDirectory: (flags & 0x02) !== 0,
    multiExtent: (flags & 0x80) !== 0,
    extendedAttributeBlocks: view.getUint8(offset + 1),
    fileUnitSize: view.getUint8(offset + 26),
    interleaveGapSize: view.getUint8(offset + 27),
    volumeSequence
  };
}

function validateExtent(extent, size, volumeBlocks, extendedAttributeBlocks = 0) {
  const first = extent + extendedAttributeBlocks;
  const blockCount = Math.ceil(size / LOGICAL_BLOCK_SIZE);
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(blockCount) || first < 0 || first + blockCount > volumeBlocks) {
    throw new Error("An ISO 9660 directory record points outside the declared volume.");
  }
  return first;
}

/**
 * Read the ISO 9660 directory index from a local BIN/ISO Blob.
 * The reader uses Blob.slice(), so it reads only volume descriptors and directory data;
 * it never loads the complete disc image into memory or uploads it anywhere.
 *
 * Supports 2352-byte raw CD sectors (Mode 1 / Mode 2 Form 1), 2336-byte
 * Mode 2 sectors, and cooked 2048-byte ISO sectors.
 *
 * @param {Blob} blob - A locally selected File or Blob.
 * @returns {Promise<object>} Disc metadata and a flat file/directory inventory.
 */
export async function inspectDiscImage(blob) {
  if (!blob || typeof blob.slice !== "function" || !Number.isSafeInteger(blob.size) || blob.size < LOGICAL_BLOCK_SIZE * 17) {
    throw new TypeError("Select a local BIN or ISO disc image.");
  }

  const candidateSizes = [RAW_SECTOR_SIZE, MODE2_SECTOR_SIZE, LOGICAL_BLOCK_SIZE]
    .filter(size => blob.size % size === 0);

  if (candidateSizes.length === 0) {
    throw new Error("The image size does not match 2352-, 2336- or 2048-byte sectors.");
  }

  let descriptor;
  let sectorSize;
  let errors = [];

  for (const candidate of candidateSizes) {
    try {
      descriptor = await findPrimaryVolumeDescriptor(blob, candidate);
      sectorSize = candidate;
      break;
    } catch (error) {
      errors.push(error.message);
    }
  }

  if (!descriptor) {
    throw new Error(errors[0] || "Could not identify the disc image sector format.");
  }

  const pvdView = new DataView(descriptor.pvd.buffer, descriptor.pvd.byteOffset, descriptor.pvd.byteLength);
  const volumeBlocks = readBothEndian32(pvdView, 80, "volume space size");
  const logicalBlockSize = readBothEndian16(pvdView, 128, "logical block size");
  if (logicalBlockSize !== LOGICAL_BLOCK_SIZE) {
    throw new Error("This disc uses " + logicalBlockSize + "-byte logical blocks; only 2048-byte blocks are supported.");
  }
  if (volumeBlocks < 17 || volumeBlocks > Math.floor(blob.size / sectorSize)) {
    throw new Error("The declared ISO volume size is outside the selected disc image.");
  }

  const volumeLabel = ASCII.decode(descriptor.pvd.subarray(40, 72)).replace(/[\0 ]+$/g, "").trim() || "Unnamed volume";
  const rootRecord = parseDirectoryRecord(pvdView, 156, descriptor.pvd.length);
  if (!rootRecord.isDirectory || rootRecord.size === 0) {
    throw new Error("The Primary Volume Descriptor has no valid root directory.");
  }

  const files = [];
  const visitedDirectories = new Set();
  const physicalSectorCount = Math.floor(blob.size / sectorSize);

  async function readLogicalBlocks(startLba, blockCount) {
    if (!Number.isInteger(startLba) || !Number.isInteger(blockCount) || blockCount < 1) {
      throw new Error("Invalid logical sector range.");
    }
    if (blockCount > Math.ceil(MAX_DIRECTORY_BYTES / LOGICAL_BLOCK_SIZE)) {
      throw new Error("A directory is larger than the local inspector safety limit.");
    }

    const physicalStart = descriptor.basePhysicalSector + startLba;
    const physicalEnd = physicalStart + blockCount;
    if (physicalStart < 0 || physicalEnd > physicalSectorCount) {
      throw new Error("A directory extends beyond the selected disc image.");
    }

    const rawStart = physicalStart * sectorSize;
    const rawEnd = physicalEnd * sectorSize;
    const raw = new Uint8Array(await blob.slice(rawStart, rawEnd).arrayBuffer());
    const logical = new Uint8Array(blockCount * LOGICAL_BLOCK_SIZE);

    for (let index = 0; index < blockCount; index++) {
      const rawSector = raw.subarray(index * sectorSize, (index + 1) * sectorSize);
      const { payload } = getSectorPayload(rawSector, sectorSize);
      logical.set(payload, index * LOGICAL_BLOCK_SIZE);
    }
    return logical;
  }

  async function walkDirectory(record, parentPath, depth) {
    if (depth > MAX_DEPTH) throw new Error("Directory nesting exceeds the inspector safety limit.");
    if (record.multiExtent) throw new Error("A multi-extent directory is not supported.");
    if (record.fileUnitSize !== 0 || record.interleaveGapSize !== 0) {
      throw new Error("Interleaved directories are not supported by the local indexer.");
    }

    const startLba = validateExtent(record.extent, record.size, volumeBlocks, record.extendedAttributeBlocks);
    const key = startLba + ":" + record.size;
    if (visitedDirectories.has(key)) return;
    visitedDirectories.add(key);

    if (record.size > MAX_DIRECTORY_BYTES) {
      throw new Error("A directory exceeds the 8 MiB inspector limit.");
    }
    const blockCount = Math.ceil(record.size / LOGICAL_BLOCK_SIZE);
    const bytes = await readLogicalBlocks(startLba, Math.max(1, blockCount));
    const view = new DataView(bytes.buffer, bytes.byteOffset, record.size);

    let cursor = 0;
    while (cursor < record.size) {
      const sectorOffset = cursor % LOGICAL_BLOCK_SIZE;
      const recordLength = bytes[cursor];

      if (recordLength === 0) {
        cursor += LOGICAL_BLOCK_SIZE - sectorOffset;
        continue;
      }

      if (sectorOffset + recordLength > LOGICAL_BLOCK_SIZE) {
        throw new Error("An ISO directory record crosses a logical-sector boundary.");
      }
      if (cursor + recordLength > record.size) {
        throw new Error("An ISO directory record extends beyond its directory data.");
      }

      const entry = parseDirectoryRecord(view, cursor, cursor + recordLength);
      cursor += recordLength;
      if (entry.name === "." || entry.name === "..") continue;
      if (entry.volumeSequence !== 1) continue;

      const path = parentPath ? parentPath + "/" + entry.name : entry.name;
      const actualLba = entry.extent + entry.extendedAttributeBlocks;
      validateExtent(entry.extent, entry.size, volumeBlocks, entry.extendedAttributeBlocks);

      files.push({
        path,
        name: entry.name,
        isDirectory: entry.isDirectory,
        size: entry.size,
        extentLba: actualLba,
        extension: entry.isDirectory ? "" : (entry.name.includes(".") ? entry.name.split(".").pop().toUpperCase() : ""),
        multiExtent: entry.multiExtent,
        interleaved: entry.fileUnitSize !== 0 || entry.interleaveGapSize !== 0
      });

      if (files.length > MAX_ENTRIES) {
        throw new Error("The disc contains more than " + MAX_ENTRIES + " indexed entries.");
      }

      if (entry.isDirectory && !entry.multiExtent && !files[files.length - 1].interleaved) {
        await walkDirectory(entry, path, depth + 1);
      }
    }
  }

  await walkDirectory(rootRecord, "", 0);

  const countsByExtension = {};
  let directoryCount = 0;
  for (const entry of files) {
    if (entry.isDirectory) directoryCount++;
    else countsByExtension[entry.extension || "(no extension)"] = (countsByExtension[entry.extension || "(no extension)"] || 0) + 1;
  }

  async function readFilePrefix(entry, maxBytes = 2048) {
    if (!entry || entry.isDirectory) throw new TypeError("Select a file entry, not a directory.");
    if (entry.multiExtent || entry.interleaved) throw new Error("This file uses an unsupported extent layout.");
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 1024 * 1024) {
      throw new RangeError("Requested file prefix must be between 1 byte and 1 MiB.");
    }
    const wanted = Math.min(entry.size, maxBytes);
    if (wanted === 0) return new Uint8Array();
    const blockCount = Math.ceil(wanted / LOGICAL_BLOCK_SIZE);
    const blocks = await readLogicalBlocks(entry.extentLba, blockCount);
    return blocks.subarray(0, wanted).slice();
  }

  /**
   * Read one selected disc file into local memory in bounded sector batches.
   * The source image remains a File/Blob and is never uploaded or copied.
   */
  async function readFile(entry, maxBytes = 128 * 1024 * 1024) {
    if (!entry || entry.isDirectory) throw new TypeError("Select a file entry, not a directory.");
    if (entry.multiExtent || entry.interleaved) throw new Error("This file uses an unsupported extent layout.");
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 128 * 1024 * 1024) {
      throw new RangeError("The local extraction limit must be between 1 byte and 128 MiB.");
    }
    if (entry.size > maxBytes) {
      throw new RangeError("This file is larger than the local 128 MiB preview limit.");
    }
    if (entry.size === 0) return new Uint8Array();

    const output = new Uint8Array(entry.size);
    const totalBlocks = Math.ceil(entry.size / LOGICAL_BLOCK_SIZE);
    const blocksPerChunk = Math.ceil(MAX_DIRECTORY_BYTES / LOGICAL_BLOCK_SIZE);
    let copied = 0;

    for (let blockOffset = 0; blockOffset < totalBlocks; blockOffset += blocksPerChunk) {
      const count = Math.min(blocksPerChunk, totalBlocks - blockOffset);
      const chunk = await readLogicalBlocks(entry.extentLba + blockOffset, count);
      const copyLength = Math.min(chunk.byteLength, entry.size - copied);
      output.set(chunk.subarray(0, copyLength), copied);
      copied += copyLength;
    }

    if (copied !== entry.size) throw new Error("The selected disc file could not be read completely.");
    return output;
  }

  return {
    volumeLabel,
    sectorSize,
    sectorMode: descriptor.sectorMode,
    basePhysicalSector: descriptor.basePhysicalSector,
    volumeBlocks,
    totalBytes: blob.size,
    totalEntries: files.length,
    directoryCount,
    fileCount: files.length - directoryCount,
    countsByExtension,
    files,
    readFilePrefix,
    readFile
  };
}
