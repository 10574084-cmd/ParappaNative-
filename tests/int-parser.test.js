import test from "node:test";
import assert from "node:assert/strict";
import { parseIntContainer } from "../int-parser.js";

function makeTim15(red = true) {
  const buffer = new ArrayBuffer(22);
  const view = new DataView(buffer);
  view.setUint8(0, 0x10);
  view.setUint32(4, 2, true);
  view.setUint32(8, 14, true);
  view.setUint16(16, 1, true);
  view.setUint16(18, 1, true);
  view.setUint16(20, red ? 0x001F : 0x03E0, true);
  return new Uint8Array(buffer);
}

function makeBlock(type, chunks = [], payloadSectors = 1) {
  const payloadBytes = payloadSectors * 2048;
  const header = new Uint8Array(8192);
  const view = new DataView(header.buffer);
  view.setUint32(0, type, true);
  view.setUint32(4, chunks.length, true);
  view.setUint32(8, payloadSectors, true);

  let offset = 0;
  chunks.forEach((chunk, index) => {
    view.setUint32(16 + index * 20, chunk.length, true);
    if (offset + chunk.length > payloadBytes) throw new Error("Test fixture too large");
    offset += chunk.length;
  });

  const payload = new Uint8Array(payloadBytes);
  offset = 0;
  for (const chunk of chunks) {
    payload.set(chunk, offset);
    offset += chunk.length;
  }
  const combined = new Uint8Array(header.length + payload.length);
  combined.set(header, 0);
  combined.set(payload, header.length);
  return combined;
}

function makeTerminator() {
  const buffer = new Uint8Array(8192);
  new DataView(buffer.buffer).setUint32(0, 0xFFFFFFFF, true);
  return buffer;
}

function concat(...parts) {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

test("extracts one TIM record from a type-1 resource block", () => {
  const tim = makeTim15();
  const file = concat(makeBlock(1, [tim]), makeTerminator());
  const result = parseIntContainer(file);
  assert.equal(result.terminated, true);
  assert.equal(result.blocks.length, 1);
  assert.equal(result.timImages.length, 1);
  assert.equal(result.timImages[0].byteLength, tim.length);
  assert.deepEqual(Array.from(result.timImages[0].bytes), Array.from(tim));
});

test("extracts several sequential TIM records from one payload", () => {
  const first = makeTim15(true);
  const second = makeTim15(false);
  const result = parseIntContainer(concat(makeBlock(1, [first, second]), makeTerminator()));
  assert.equal(result.timImages.length, 2);
  assert.deepEqual(Array.from(result.timImages[1].bytes), Array.from(second));
  assert.equal(result.timImages[1].itemIndex, 1);
});

test("skips VAB and memory resource payloads while locating TIM blocks", () => {
  const soundBlock = makeBlock(2, []);
  const memoryBlock = makeBlock(3, []);
  const imageBlock = makeBlock(1, [makeTim15()]);
  const result = parseIntContainer(concat(soundBlock, memoryBlock, imageBlock, makeTerminator()));
  assert.deepEqual(result.blocks.map(block => block.type), [2, 3, 1]);
  assert.equal(result.timImages.length, 1);
});

test("rejects truncated headers, payloads, invalid TIM lengths and missing terminators", () => {
  assert.throws(() => parseIntContainer(new Uint8Array(100)), /terminator|header/i);
  const headerOnly = new Uint8Array(8192);
  const headerView = new DataView(headerOnly.buffer);
  headerView.setUint32(0, 1, true);
  headerView.setUint32(4, 1, true);
  headerView.setUint32(8, 1, true);
  headerView.setUint32(16, 9999, true);
  assert.throws(() => parseIntContainer(concat(headerOnly, new Uint8Array(2048), makeTerminator())), /invalid length/i);
  assert.throws(() => parseIntContainer(concat(makeBlock(1, [makeTim15()]))), /terminator/i);
  const truncated = makeBlock(1, [makeTim15()]).slice(0, 8300);
  assert.throws(() => parseIntContainer(concat(truncated, makeTerminator())), /truncated/i);
});
