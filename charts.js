const rawCharts = [
  { id: "test-01", name: "Session 01", detail: "Basic timing", bpm: 96, keys: ["A", "S", "D", "F", "A", "D", "S", "F"] },
  { id: "test-02", name: "Session 02", detail: "Off-beat practice", bpm: 104, keys: ["A", "A", "S", "D", "S", "F", "D", "F"] },
  { id: "test-03", name: "Session 03", detail: "Short phrases", bpm: 112, keys: ["D", "S", "A", "S", "F", "D", "F", "A"] },
  { id: "test-04", name: "Session 04", detail: "Fast response", bpm: 120, keys: ["F", "D", "S", "A", "D", "F", "A", "S"] },
  { id: "test-05", name: "Session 05", detail: "Mixed rhythm", bpm: 126, keys: ["S", "F", "A", "D", "F", "A", "D", "S"] },
  { id: "test-06", name: "Session 06", detail: "Final timing test", bpm: 132, keys: ["A", "D", "F", "S", "A", "F", "S", "D"] }
];

export const stageData = rawCharts.map(({ id, name, detail, bpm, keys }) => ({
  id,
  name,
  detail,
  bpm,
  events: keys.map((key, beat) => ({ beat, key }))
}));

export function validateChartSet(charts) {
  if (!Array.isArray(charts) || charts.length === 0) return false;
  const ids = new Set();

  for (const chart of charts) {
    if (!chart || typeof chart.id !== "string" || !chart.id.trim() || ids.has(chart.id)) return false;
    if (typeof chart.name !== "string" || !chart.name.trim()) return false;
    if (!Number.isFinite(chart.bpm) || chart.bpm <= 0) return false;
    if (!Array.isArray(chart.events) || chart.events.length === 0) return false;

    let previousBeat = -1;
    for (const event of chart.events) {
      if (!event || !Number.isFinite(event.beat) || event.beat < 0 || event.beat <= previousBeat) return false;
      if (!["A", "S", "D", "F"].includes(event.key)) return false;
      previousBeat = event.beat;
    }
    ids.add(chart.id);
  }

  return true;
}
