import test from "node:test";
import assert from "node:assert/strict";
import { parseTim } from "../tim-decoder.js";

function makeSection(widthUnits, height, payload, x = 0, y = 0) {
  const buffer = new ArrayBuffer(12 + payload.length);
  const view = new DataView(buffer);
  view.setUint32(0, buffer.byteLength, true);
  view.setUint16(4, x, true);
  view.setUint16(6, y, true);
  view.setUint16(8, widthUnits, true);
  view.setUint16(10, height, true);
  new Uint8Array(buffer, 12).set(payload);
  return new Uint8Array(buffer);
}

function makeTim(mode, imageSection, clutSection = null) {
  const totalLength = 8 + (clutSection ? clutSection.length : 0) + imageSection.length;
  const buffer = new ArrayBuffer(totalLength);
  const view = new DataView(buffer);
  view.setUint8(0, 0x10);
  view.setUint8(1, 0);
  view.setUint16(2, 0, true);
  view.setUint32(4, mode | (clutSection ? 0x08 : 0), true);
  let offset = 8;
  if (clutSection) {
    new Uint8Array(buffer, offset, clutSection.length).set(clutSection);
    offset += clutSection.length;
  }
  new Uint8Array(buffer, offset, imageSection.length).set(imageSection);
  return buffer;
}

function createPalette() {
  const words = new Uint16Array(256);
  words[0] = 0x0000;
  words[1] = 0x001F; // red
  words[2] = 0x03E0; // green
  words[3] = 0x7C00; // blue
  words[4] = 0x7FFF; // white
  return words;
}

test("decodes 4-bit TIM pixels from low-to-high CLUT indices", () => {
  const palette = createPalette();
  const clut = makeSection(16, 1, new Uint8Array(palette.buffer, 0, 32));
  const image = makeSection(1, 1, Uint8Array.of(0x21, 0x43), 22, 9);
  const decoded = parseTim(makeTim(0, image, clut));
  assert.equal(decoded.width, 4);
  assert.equal(decoded.height, 1);
  assert.deepEqual(Array.from(decoded.rgba.slice(0, 4)), [255, 0, 0, 255]);
  assert.deepEqual(Array.from(decoded.rgba.slice(4, 8)), [0, 255, 0, 255]);
  assert.deepEqual(Array.from(decoded.rgba.slice(8, 12)), [0, 0, 255, 255]);
  assert.deepEqual(Array.from(decoded.rgba.slice(12, 16)), [255, 255, 255, 255]);
  assert.equal(decoded.x, 22);
  assert.equal(decoded.y, 9);
});

test("decodes 8-bit TIM pixels with indexed CLUT colors", () => {
  const palette = createPalette();
  const clut = makeSection(256, 1, new Uint8Array(palette.buffer));
  const image = makeSection(1, 1, Uint8Array.of(1, 2));
  const decoded = parseTim(makeTim(1, image, clut));
  assert.equal(decoded.width, 2);
  assert.deepEqual(Array.from(decoded.rgba.slice(0, 8)), [255, 0, 0, 255, 0, 255, 0, 255]);
});

test("decodes 15-bit direct pixels and transparent zero", () => {
  const words = new Uint16Array([0x001F, 0x0000]);
  const image = makeSection(2, 1, new Uint8Array(words.buffer));
  const decoded = parseTim(makeTim(2, image));
  assert.equal(decoded.width, 2);
  assert.deepEqual(Array.from(decoded.rgba), [255, 0, 0, 255, 0, 0, 0, 0]);
});

test("decodes 24-bit direct RGB rows", () => {
  const image = makeSection(3, 1, Uint8Array.of(255, 0, 0, 0, 255, 0));
  const decoded = parseTim(makeTim(3, image));
  assert.equal(decoded.width, 2);
  assert.deepEqual(Array.from(decoded.rgba), [255, 0, 0, 255, 0, 255, 0, 255]);
});

test("rejects truncated, non-TIM and mixed-mode files", () => {
  assert.throws(() => parseTim(new Uint8Array([0x10, 0, 0])), /too small/i);
  const invalidId = new ArrayBuffer(8);
  assert.throws(() => parseTim(invalidId), /identifier/i);
  const mixed = new ArrayBuffer(8);
  new DataView(mixed).setUint32(0, 0x10, true);
  new DataView(mixed).setUint32(4, 4, true);
  assert.throws(() => parseTim(mixed), /mixed/i);
});
