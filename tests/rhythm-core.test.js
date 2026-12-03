import test from "node:test";
import assert from "node:assert/strict";
import { judgeTiming, normalizeStartingScore } from "../rhythm-core.js";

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
