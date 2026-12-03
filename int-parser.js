const SECTOR_BYTES = 2048;
const HEADER_SECTORS = 4;
const HEADER_BYTES = SECTOR_BYTES * HEADER_SECTORS;
const METADATA_OFFSET = 16;
const METADATA_ENTRY_BYTES = 20;
const MAX_BLOCKS = 512;
const MAX_ITEMS_PER_BLOCK = Math.floor((HEADER_BYTES - METADATA_OFFSET) / METADATA_ENTRY_BYTES);

function createView(source) {
  if (source instanceof ArrayBuffer) return new DataView(source);
  if (ArrayBuffer.isView(source)) {
    return new DataView(source.buffer, source.byteOffset, source.byteLength);
  }
  throw new TypeError("Expected an ArrayBuffer or typed-array view.");
}

/**
 * Parse the four-sector resource blocks used by PaRappaSource's CD reader.
 * Only type-1 TIM records are extracted; VAB and memory blocks are skipped.
 *
 * @param {ArrayBuffer|ArrayBufferView} source - Local bytes of an extracted INT file.
 * @returns {{blocks: Array, timImages: Array, terminated: boolean, bytesRead: number}}
 */
export function parseIntContainer(source) {
  const view = createView(source);
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  const blocks = [];
  const timImages = [];
  let cursor = 0;
  let terminated = false;

  while (cursor + HEADER_BYTES <= view.byteLength) {
    if (blocks.length >= MAX_BLOCKS) {
      throw new Error("INT file contains too many resource blocks.");
    }

    const type = view.getUint32(cursor, true);
    if (type === 0xFFFFFFFF) {
      terminated = true;
      cursor += HEADER_BYTES;
      break;
    }

    if (![1, 2, 3].includes(type)) {
      throw new Error("Unknown INT resource block type: 0x" + type.toString(16) + ".");
    }

    const itemCount = view.getUint32(cursor + 4, true);
    const payloadSectors = view.getUint32(cursor + 8, true);
    if (itemCount > MAX_ITEMS_PER_BLOCK) {
      throw new Error("INT resource block has too many metadata entries.");
    }
    if (payloadSectors === 0) {
      throw new Error("INT resource block has an empty payload.");
    }

    const payloadBytes = payloadSectors * SECTOR_BYTES;
    const payloadOffset = cursor + HEADER_BYTES;
    if (!Number.isSafeInteger(payloadBytes) || payloadOffset + payloadBytes > view.byteLength) {
      throw new Error("INT resource payload is truncated.");
    }

    const block = {
      type,
      itemCount,
      payloadSectors,
      payloadOffset,
      payloadBytes,
      extractedTimCount: 0
    };

    if (type === 1) {
      let itemOffset = 0;
      for (let itemIndex = 0; itemIndex < itemCount; itemIndex++) {
        const metadataOffset = cursor + METADATA_OFFSET + itemIndex * METADATA_ENTRY_BYTES;
        const itemLength = view.getUint32(metadataOffset, true);

        if (itemLength < 8 || itemOffset + itemLength > payloadBytes) {
          throw new Error("INT TIM record " + itemIndex + " has an invalid length.");
        }

        const imageBytes = bytes.subarray(
          payloadOffset + itemOffset,
          payloadOffset + itemOffset + itemLength
        );

        timImages.push({
          blockIndex: blocks.length,
          itemIndex,
          byteOffset: payloadOffset + itemOffset,
          byteLength: itemLength,
          bytes: imageBytes
        });
        itemOffset += itemLength;
      }

      block.extractedTimCount = itemCount;
    }

    blocks.push(block);
    cursor = payloadOffset + payloadBytes;
  }

  if (!terminated) {
    throw new Error("INT terminator block was not found; the file may be incomplete or unsupported.");
  }

  return { blocks, timImages, terminated, bytesRead: cursor };
}
