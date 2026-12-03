import test from "node:test";
import assert from "node:assert/strict";
import { judgeTiming, normalizeStartingScore } from "../rhythm-core.js";
import { stageData, validateChartSet } from "../charts.js";

test("timing windows are symmetric before and after the beat", () => {
  assert.equal(judgeTiming(0), "COOL");
  assert.equal(judgeTiming(0.08), "COOL");
  assert.equal(judgeTiming(-0.08), "COOL");
  assert.equal(judgeTiming(0.15), "GOOD");
  assert.equal(judgeTiming(-0.15), "GOOD");
  assert.equal(judgeTiming(0.25), "BAD");
  assert.equal(judgeTiming(-0.25), "BAD");
});

test("inputs outside the timing window are misses", () => {
  assert.equal(judgeTiming(0.31), "MISS");
  assert.equal(judgeTiming(-0.31), "MISS");
  assert.equal(judgeTiming(Number.NaN), "MISS");
});

test("always COOL overrides timing distance", () => {
  assert.equal(judgeTiming(2.5, true), "COOL");
  assert.equal(judgeTiming(-2.5, true), "COOL");
});

test("starting score is rounded and clamped", () => {
  assert.equal(normalizeStartingScore("1250.6"), 1251);
  assert.equal(normalizeStartingScore("-20"), 0);
  assert.equal(normalizeStartingScore("1000000"), 999999);
  assert.equal(normalizeStartingScore("not a number"), 0);
});

test("prototype charts have valid unique identifiers and increasing event beats", () => {
  assert.equal(validateChartSet(stageData), true);
});

test("chart validation rejects duplicate IDs and invalid event keys", () => {
  const valid = { id: "one", name: "One", bpm: 100, events: [{ beat: 0, key: "A" }] };
  assert.equal(validateChartSet([valid, { ...valid }]), false);
  assert.equal(validateChartSet([{ ...valid, events: [{ beat: 0, key: "X" }] }]), false);
  assert.equal(validateChartSet([{ ...valid, events: [{ beat: 1, key: "A" }, { beat: 1, key: "S" }] }]), false);
});
