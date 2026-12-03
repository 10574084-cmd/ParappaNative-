const HEADER_SIZE = 0x800;
const KEY = "PS-X EXE";
const ASCII = new TextDecoder("ascii");

function asView(source) {
  if (source instanceof ArrayBuffer) return new DataView(source);
  if (ArrayBuffer.isView(source)) return new DataView(source.buffer, source.byteOffset, source.byteLength);
  throw new TypeError("Expected an ArrayBuffer or typed-array view.");
}

function readCString(bytes) {
  let end = bytes.indexOf(0);
  if (end < 0) end = bytes.length;
  return ASCII.decode(bytes.subarray(0, end)).trim();
}

/**
 * Read only the 0x800-byte PS-X EXE header. This function never reads or returns
 * the executable payload, machine instructions or other program contents.
 */
export function parsePsxExeHeader(source, actualFileSize = null) {
  const view = asView(source);
  if (view.byteLength < HEADER_SIZE) {
    throw new Error("PS-X EXE header is incomplete (expected 2048 bytes).");
  }

  const bytes = new Uint8Array(view.buffer, view.byteOffset, HEADER_SIZE);
  if (readCString(bytes.subarray(0, 8)) !== KEY) {
    throw new Error("Missing PS-X EXE signature.");
  }

  const values = {
    pc0: view.getUint32(0x10, true),
    gp0: view.getUint32(0x14, true),
    loadAddress: view.getUint32(0x18, true),
    imageSize: view.getUint32(0x1C, true),
    dataAddress: view.getUint32(0x20, true),
    dataSize: view.getUint32(0x24, true),
    bssAddress: view.getUint32(0x28, true),
    bssSize: view.getUint32(0x2C, true),
    stackBase: view.getUint32(0x30, true),
    stackOffset: view.getUint32(0x34, true),
    regionMarkerPresent: bytes.subarray(0x4C, 0x88).some(value => value !== 0)
  };

  const stackPointer = (values.stackBase + values.stackOffset) >>> 0;
  const payloadAvailable = Number.isSafeInteger(actualFileSize) && actualFileSize >= HEADER_SIZE
    ? actualFileSize - HEADER_SIZE
    : null;

  return {
    format: "PS-X EXE",
    headerSize: HEADER_SIZE,
    ...values,
    stackPointer,
    payloadAvailable,
    payloadSizeMatches: payloadAvailable === null ? null : payloadAvailable === values.imageSize,
    imageEndAddress: (values.loadAddress + values.imageSize) >>> 0,
    imageSizeAlignedToSector: values.imageSize % HEADER_SIZE === 0
  };
}

export { HEADER_SIZE as PSX_EXE_HEADER_SIZE };
