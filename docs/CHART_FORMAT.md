# Test chart format

The current test charts are intentionally original placeholders. They are not extracted from PaRappa the Rapper.

The browser engine reads chart entries from `charts.js`. Each entry has:
- `id`: unique stable identifier
- `name` and `detail`: menu labels
- `bpm`: quarter-note tempo
- `events`: ordered input events

Each event contains:
- `beat`: beat position relative to the start of the chart (may be fractional)
- `key`: one of the prototype input commands `A`, `S`, `D`, or `F`

For example, an event at beat 2.5 occurs two and a half beats after the chart start. The spacing between events does not need to be uniform, so rests and syncopated phrases can be represented without changing the runtime.

The chart validator rejects missing identifiers, duplicate IDs, invalid tempos, empty event lists, unsorted/repeated beat positions and unknown keys.

## Future conversion work

The original game's call-and-response commands may need richer event types than a single key. The chart model can be expanded with command IDs, simultaneous input groups, character response cues and animation references after those formats are understood from permitted reference data. Do not treat this prototype schema as a claim about the original game's internal chart format.
