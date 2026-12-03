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

const GAMEPAD_BUTTON_MAP = [
  { buttonIndex: 0, key: "A" },
  { buttonIndex: 1, key: "S" },
  { buttonIndex: 2, key: "D" },
  { buttonIndex: 3, key: "F" },
  { buttonIndex: 14, key: "A" },
  { buttonIndex: 13, key: "S" },
  { buttonIndex: 12, key: "D" },
  { buttonIndex: 15, key: "F" }
];

export function readGamepadInputs(gamepad) {
  if (!gamepad?.buttons || typeof gamepad.buttons.length !== "number") return [];
  return GAMEPAD_BUTTON_MAP.filter(({ buttonIndex }) => Boolean(gamepad.buttons[buttonIndex]?.pressed));
}
