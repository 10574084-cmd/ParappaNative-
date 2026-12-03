export function judgeTiming(deltaSeconds, alwaysCool = false) {
  if (alwaysCool) return "COOL";
  if (!Number.isFinite(deltaSeconds)) return "MISS";

  const absolute = Math.abs(deltaSeconds);
  if (absolute <= 0.105) return "COOL";
  if (absolute <= 0.19) return "GOOD";
  if (absolute <= 0.29) return "BAD";
  return "MISS";
}

export function normalizeStartingScore(value) {
  const score = Number(value);
  if (!Number.isFinite(score)) return 0;
  return Math.max(0, Math.min(999999, Math.round(score)));
}
