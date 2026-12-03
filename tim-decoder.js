function asDataView(source) {
  if (source instanceof ArrayBuffer) return new DataView(source);
  if (ArrayBuffer.isView(source)) {
    return new DataView(source.buffer, source.byteOffset, source.byteLength);
  }
  throw new TypeError("Expected an ArrayBuffer or typed-array view.");
}

function readSection(view, offset, label) {
  if (offset + 12 > view.byteLength) {
    throw new Error("Truncated TIM " + label + " header.");
  }

  const byteLength = view.getUint32(offset, true);
  if (byteLength < 12 || offset + byteLength > view.byteLength) {
    throw new Error("Invalid TIM " + label + " section length.");
  }

  const widthUnits = view.getUint16(offset + 8, true);
  const height = view.getUint16(offset + 10, true);
  const requiredBytes = widthUnits * 2 * height;
  if (requiredBytes > byteLength - 12) {
    throw new Error("TIM " + label + " pixel data is truncated.");
  }

  return {
    x: view.getUint16(offset + 4, true),
    y: view.getUint16(offset + 6, true),
    widthUnits,
    height,
    byteLength,
    dataOffset: offset + 12
  };
}

function expand5(value) {
  return (value << 3) | (value >> 2);
}

function writeColor15(view, offset, target, targetOffset) {
  const word = view.getUint16(offset, true);
  target[targetOffset] = expand5(word & 0x1F);
  target[targetOffset + 1] = expand5((word >>> 5) & 0x1F);
  target[targetOffset + 2] = expand5((word >>> 10) & 0x1F);
  target[targetOffset + 3] = word === 0 ? 0 : (word & 0x8000) !== 0 ? 128 : 255;
}

/**
 * Decode a standard, uncompressed PlayStation TIM file into RGBA pixels.
 * PMODE 0-3 are supported; mixed/compressed TIM variants are rejected.
 *
 * @param {ArrayBuffer|ArrayBufferView} source - Local TIM bytes.
 * @param {{paletteIndex?: number}} [options] - Palette row to use for indexed modes.
 * @returns {{width:number,height:number,mode:number,modeName:string,x:number,y:number,rgba:Uint8ClampedArray,clut:object|null}}
 */
export function parseTim(source, options = {}) {
  const view = asDataView(source);
  if (view.byteLength < 8) throw new Error("File is too small to be a TIM image.");
  if (view.getUint8(0) !== 0x10) throw new Error("Invalid TIM identifier (expected 0x10).");
  if (view.getUint8(1) !== 0 || view.getUint16(2, true) !== 0) {
    throw new Error("Compressed or non-standard TIM headers are not supported yet.");
  }

  const flags = view.getUint32(4, true);
  const mode = flags & 0x07;
  const hasClut = (flags & 0x08) !== 0;
  const modeNames = ["4-bit CLUT", "8-bit CLUT", "15-bit direct", "24-bit direct"];
  if (mode > 3) throw new Error("Mixed or unknown TIM pixel mode is not supported yet.");

  let cursor = 8;
  let clut = null;
  if (hasClut) {
    clut = readSection(view, cursor, "CLUT");
    cursor += clut.byteLength;
  }

  if (cursor >= view.byteLength) throw new Error("TIM image data section is missing.");
  const image = readSection(view, cursor, "image");
  if (image.widthUnits === 0 || image.height === 0) {
    throw new Error("TIM image dimensions must be greater than zero.");
  }

  const rowBytes = image.widthUnits * 2;
  let width;
  if (mode === 0) width = rowBytes * 2;
  else if (mode === 1) width = rowBytes;
  else if (mode === 2) width = image.widthUnits;
  else {
    if (rowBytes % 3 !== 0) {
      throw new Error("24-bit TIM row size is not a whole number of RGB pixel pairs.");
    }
    width = (rowBytes / 3) * 2;
  }

  const height = image.height;
  if (!Number.isSafeInteger(width * height) || width * height > 16_000_000) {
    throw new Error("TIM image dimensions are too large to decode safely.");
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  const data = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  let paletteBase = 0;
  let paletteSize = mode === 0 ? 16 : mode === 1 ? 256 : 0;

  if (paletteSize > 0) {
    if (!clut) throw new Error("Indexed TIM image is missing its CLUT palette.");
    const totalEntries = clut.widthUnits * clut.height;
    const paletteIndex = options.paletteIndex ?? 0;
    if (!Number.isInteger(paletteIndex) || paletteIndex < 0) {
      throw new RangeError("paletteIndex must be a non-negative integer.");
    }
    paletteBase = paletteIndex * paletteSize;
    if (paletteBase + paletteSize > totalEntries) {
      throw new RangeError("Requested TIM palette does not exist in the CLUT.");
    }
  }

  for (let y = 0; y < height; y++) {
    const rowOffset = image.dataOffset + y * rowBytes;
    for (let x = 0; x < width; x++) {
      const targetOffset = (y * width + x) * 4;

      if (mode === 0) {
        const wordOffset = rowOffset + Math.floor(x / 4) * 2;
        const word = view.getUint16(wordOffset, true);
        const paletteEntry = (word >>> ((x & 3) * 4)) & 0x0F;
        writeColor15(view, clut.dataOffset + (paletteBase + paletteEntry) * 2, rgba, targetOffset);
      } else if (mode === 1) {
        const paletteEntry = data[rowOffset + x];
        writeColor15(view, clut.dataOffset + (paletteBase + paletteEntry) * 2, rgba, targetOffset);
      } else if (mode === 2) {
        writeColor15(view, rowOffset + x * 2, rgba, targetOffset);
      } else {
        const sourceOffset = rowOffset + x * 3;
        rgba[targetOffset] = data[sourceOffset];
        rgba[targetOffset + 1] = data[sourceOffset + 1];
        rgba[targetOffset + 2] = data[sourceOffset + 2];
        rgba[targetOffset + 3] = 255;
      }
    }
  }

  return {
    width,
    height,
    mode,
    modeName: modeNames[mode],
    x: image.x,
    y: image.y,
    rgba,
    clut: clut ? {
      x: clut.x,
      y: clut.y,
      width: clut.widthUnits,
      height: clut.height,
      paletteIndex: paletteBase / (paletteSize || 1)
    } : null
  };
}
