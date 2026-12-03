import test from "node:test";
import assert from "node:assert/strict";
import { parsePsxExeHeader, PSX_EXE_HEADER_SIZE } from "../psx-exe.js";

function makeHeader() {
  const buffer = new ArrayBuffer(PSX_EXE_HEADER_SIZE);
  const bytes = new Uint8Array(buffer);
  bytes.set(new TextEncoder().encode("PS-X EXE"), 0);
  const view = new DataView(buffer);
  view.setUint32(0x10, 0x80010000, true);
  view.setUint32(0x14, 0x80090000, true);
  view.setUint32(0x18, 0x80010000, true);
  view.setUint32(0x1C, 0x00004000, true);
  view.setUint32(0x28, 0x80100000, true);
  view.setUint32(0x2C, 0x00002000, true);
  view.setUint32(0x30, 0x801FFFF0, true);
  view.setUint32(0x34, 0x00000010, true);
  bytes.set(new TextEncoder().encode("TEST REGION MARKER"), 0x4C);
  return buffer;
}

test("reads PS-X EXE start and memory metadata without exposing payload bytes", () => {
  const metadata = parsePsxExeHeader(makeHeader(), 0x4800);
  assert.equal(metadata.format, "PS-X EXE");
  assert.equal(metadata.headerSize, 2048);
  assert.equal(metadata.pc0, 0x80010000);
  assert.equal(metadata.gp0, 0x80090000);
  assert.equal(metadata.loadAddress, 0x80010000);
  assert.equal(metadata.imageSize, 0x4000);
  assert.equal(metadata.bssAddress, 0x80100000);
  assert.equal(metadata.bssSize, 0x2000);
  assert.equal(metadata.stackPointer, 0x80200000);
  assert.equal(metadata.payloadAvailable, 0x4000);
  assert.equal(metadata.payloadSizeMatches, true);
  assert.equal(metadata.regionMarkerPresent, true);
  assert.equal("payload" in metadata, false);
});

test("flags a payload length mismatch without reading the payload", () => {
  const metadata = parsePsxExeHeader(makeHeader(), 0x2800);
  assert.equal(metadata.payloadSizeMatches, false);
  assert.equal(metadata.payloadAvailable, 0x2000);
});

test("rejects incomplete headers and files without the PS-X EXE key", () => {
  assert.throws(() => parsePsxExeHeader(new Uint8Array(20)), /incomplete/i);
  assert.throws(() => parsePsxExeHeader(new Uint8Array(PSX_EXE_HEADER_SIZE)), /signature/i);
});
