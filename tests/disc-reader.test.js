import test from "node:test";
import assert from "node:assert/strict";
import { inspectDiscImage } from "../disc-reader.js";

function writeBoth32(view, offset, value) {
  view.setUint32(offset, value, true);
  view.setUint32(offset + 4, value, false);
}

function writeBoth16(view, offset, value) {
  view.setUint16(offset, value, true);
  view.setUint16(offset + 2, value, false);
}

function makeRecord({ nameBytes, extent, size, directory = false }) {
  const id = Uint8Array.from(nameBytes);
  const recordLength = 33 + id.length + ((id.length % 2 === 0) ? 1 : 0);
  const buffer = new Uint8Array(recordLength);
  const view = new DataView(buffer.buffer);
  view.setUint8(0, recordLength);
  view.setUint8(1, 0);
  writeBoth32(view, 2, extent);
  writeBoth32(view, 10, size);
  view.setUint8(25, directory ? 2 : 0);
  writeBoth16(view, 28, 1);
  view.setUint8(32, id.length);
  buffer.set(id, 33);
  return buffer;
}

function writeRecords(sector, records) {
  let offset = 0;
  for (const record of records) {
    sector.set(record, offset);
    offset += record.length;
  }
}

function makeLogicalDisc() {
  const blockCount = 40;
  const sectors = Array.from({ length: blockCount }, () => new Uint8Array(2048));

  // Primary Volume Descriptor at logical sector 16.
  const pvd = sectors[16];
  const pvdView = new DataView(pvd.buffer);
  pvd[0] = 1;
  pvd.set(new TextEncoder().encode("CD001"), 1);
  pvd[6] = 1;
  pvd.set(new TextEncoder().encode("PARAPPA TEST DISC"), 40);
  writeBoth32(pvdView, 80, blockCount);
  writeBoth16(pvdView, 128, 2048);
  pvd.set(makeRecord({ nameBytes: [0], extent: 20, size: 2048, directory: true }), 156);

  // Volume descriptor set terminator.
  sectors[17][0] = 255;
  sectors[17].set(new TextEncoder().encode("CD001"), 1);
  sectors[17][6] = 1;

  // Root directory with S0 and SYSTEM.CNF.
  const rootFiles = sectors[20];
  writeRecords(rootFiles, [
    makeRecord({ nameBytes: [0], extent: 20, size: 2048, directory: true }),
    makeRecord({ nameBytes: [1], extent: 20, size: 2048, directory: true }),
    makeRecord({ nameBytes: [...new TextEncoder().encode("S0")], extent: 21, size: 2048, directory: true }),
    makeRecord({ nameBytes: [...new TextEncoder().encode("SYSTEM.CNF;1")], extent: 23, size: 512 })
  ]);

  // S0 directory with COMMON.INT.
  writeRecords(sectors[21], [
    makeRecord({ nameBytes: [0], extent: 21, size: 2048, directory: true }),
    makeRecord({ nameBytes: [1], extent: 20, size: 2048, directory: true }),
    makeRecord({ nameBytes: [...new TextEncoder().encode("COMMON.INT;1")], extent: 22, size: 4096 })
  ]);

  // Deterministic two-sector file payload, used to verify local reads and padding.
  const payload = Uint8Array.from({ length: 4096 }, (_, index) => index % 251);
  sectors[22].set(payload.subarray(0, 2048));
  sectors[23].set(payload.subarray(2048));

  return sectors;
}

function makeMode2RawImage({ pregap = 0 } = {}) {
  const logical = makeLogicalDisc();
  const sectorSize = 2352;
  const raw = new Uint8Array((pregap + logical.length) * sectorSize);

  for (let lba = 0; lba < logical.length; lba++) {
    const start = (pregap + lba) * sectorSize;
    raw[start] = 0;
    raw.fill(0xFF, start + 1, start + 11);
    raw[start + 11] = 0;
    raw[start + 15] = 2; // Mode 2
    raw[start + 16] = 0;
    raw[start + 17] = 0;
    raw[start + 18] = 0;
    raw[start + 19] = 0;
    raw.set(raw.subarray(start + 16, start + 20), start + 20);
    raw.set(logical[lba], start + 24);
  }
  return raw;
}

function makeMode1RawImage() {
  const logical = makeLogicalDisc();
  const sectorSize = 2352;
  const raw = new Uint8Array(logical.length * sectorSize);
  for (let lba = 0; lba < logical.length; lba++) {
    const start = lba * sectorSize;
    raw[start] = 0;
    raw.fill(0xFF, start + 1, start + 11);
    raw[start + 11] = 0;
    raw[start + 15] = 1;
    raw.set(logical[lba], start + 16);
  }
  return raw;
}

function make2336Image() {
  const logical = makeLogicalDisc();
  const sectorSize = 2336;
  const raw = new Uint8Array(logical.length * sectorSize);
  for (let lba = 0; lba < logical.length; lba++) {
    const start = lba * sectorSize;
    raw[start + 2] = 0; // Form 1
    raw.set(logical[lba], start + 8);
  }
  return raw;
}

test("indexes PS1-style raw Mode 2 sectors and accounts for a pregap", async () => {
  const raw = makeMode2RawImage({ pregap: 150 });
  const result = await inspectDiscImage(new Blob([raw]));
  assert.equal(result.sectorSize, 2352);
  assert.equal(result.sectorMode, "Mode 2 Form 1");
  assert.equal(result.basePhysicalSector, 150);
  assert.equal(result.volumeLabel, "PARAPPA TEST DISC");
  assert.equal(result.fileCount, 2);
  assert.equal(result.directoryCount, 1);
  assert.ok(result.files.some(file => file.path === "S0/COMMON.INT" && file.size === 4096));
  assert.ok(result.files.some(file => file.path === "SYSTEM.CNF" && file.extentLba === 23));
});

test("reads a complete selected file across logical sectors", async () => {
  const result = await inspectDiscImage(new Blob(makeLogicalDisc()));
  const entry = result.files.find(file => file.path === "S0/COMMON.INT");
  assert.ok(entry);
  const extracted = await result.readFile(entry);
  assert.equal(extracted.length, 4096);
  assert.deepEqual(Array.from(extracted), Array.from({ length: 4096 }, (_, index) => index % 251));
  await assert.rejects(() => result.readFile(entry, 1024), /128 MiB|larger/i);
});

test("indexes raw Mode 1 sectors", async () => {
  const result = await inspectDiscImage(new Blob([makeMode1RawImage()]));
  assert.equal(result.sectorSize, 2352);
  assert.equal(result.sectorMode, "Mode 1");
  assert.ok(result.files.some(file => file.path === "S0"));
});

test("indexes 2336-byte Mode 2 sectors", async () => {
  const result = await inspectDiscImage(new Blob([make2336Image()]));
  assert.equal(result.sectorSize, 2336);
  assert.ok(result.files.some(file => file.path === "S0/COMMON.INT"));
});

test("indexes a cooked 2048-byte ISO image", async () => {
  const logical = makeLogicalDisc();
  const result = await inspectDiscImage(new Blob(logical));
  assert.equal(result.sectorSize, 2048);
  assert.ok(result.files.some(file => file.path === "S0/COMMON.INT"));
});

test("rejects unknown, short and malformed ISO images", async () => {
  await assert.rejects(() => inspectDiscImage(new Blob([new Uint8Array(100)])), /image/i);
  const bad = new Uint8Array(40 * 2048);
  await assert.rejects(() => inspectDiscImage(new Blob([bad])), /No ISO 9660/i);
});
