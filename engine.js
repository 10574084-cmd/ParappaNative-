import { judgeTiming, normalizeStartingScore, readGamepadInputs } from "./rhythm-core.js";
import { stageData, validateChartSet } from "./charts.js";
import { parseTim } from "./tim-decoder.js";
import { parseIntContainer } from "./int-parser.js";
import { inspectDiscImage } from "./disc-reader.js";
import { parsePsxExeHeader } from "./psx-exe.js";

if (!validateChartSet(stageData)) throw new Error("Invalid rhythm chart data.");
const screens = ["title-screen", "levels-screen", "cheats-screen", "asset-lab-screen", "disc-inspector-screen", "game-screen", "results-screen"];

const saveKey = "parappa-native-prototype-v1";
const saved = JSON.parse(localStorage.getItem(saveKey) || "{}");
const settings = {
  alwaysCool: false,
  unlockAll: false,
  practice: false,
  multiplier: 1,
  startingScore: 0,
  unlocked: Math.max(1, Number(saved.unlocked) || 1)
};

const $ = (selector) => document.querySelector(selector);
const canvas = $("#game-canvas");
const ctx = canvas.getContext("2d");
let audioContext = null;
let runtime = null;
let previousStage = 0;
let lastFrame = 0;
let pressedGamepadButtons = new Set();
let loadedTimBuffer = null;
let loadedTimName = "";
let loadedTimImages = [];
let discInventory = null;

function showScreen(id) {
  for (const screen of screens) $("#" + screen).hidden = screen !== id;
}

function updateSettingsUI() {
  $("#cheat-cool").checked = settings.alwaysCool;
  $("#cheat-unlock").checked = settings.unlockAll;
  $("#cheat-practice").checked = settings.practice;
  $("#score-multiplier").value = String(settings.multiplier);
  $("#score-start").value = String(settings.startingScore);
}

function buildLevelList() {
  const list = $("#level-list");
  list.replaceChildren();
  stageData.forEach((stage, index) => {
    const unlocked = settings.unlockAll || index < settings.unlocked;
    const button = document.createElement("button");
    button.className = "level-card";
    button.disabled = !unlocked;
    button.innerHTML = "<strong>" + stage.name + "</strong><span>" + stage.detail + " · " + stage.bpm + " BPM" + (unlocked ? "" : " · Locked") + "</span>";
    button.addEventListener("click", () => startGame(index, false));
    list.append(button);
  });
}

function getAudio() {
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) throw new Error("This browser does not support Web Audio.");
  if (!audioContext) audioContext = new AudioCtor();
  return audioContext;
}

function toneAt(time, frequency, duration = 0.055, volume = 0.045) {
  if (!audioContext) return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(frequency, time);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(volume, time + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(time);
  oscillator.stop(time + duration + 0.01);
}

class RhythmRuntime {
  constructor(stageIndex) {
    this.stageIndex = stageIndex;
    this.stage = stageData[stageIndex];
    this.beat = 60 / this.stage.bpm;
    this.startAt = 0;
    this.step = 0;
    this.score = settings.startingScore;
    this.combo = 0;
    this.maxCombo = 0;
    this.hits = 0;
    this.misses = 0;
    this.feedback = "GET READY";
    this.feedbackUntil = 0;
    this.done = false;
    this.handled = new Set();
    this.lastHitKey = "";
  }

  async begin() {
    const audio = getAudio();
    await audio.resume();
    this.startAt = audio.currentTime + 3.0;
    for (const event of this.stage.events) {
      const t = this.startAt + event.beat * this.beat;
      toneAt(t, 580, 0.045, 0.035);
      toneAt(t + this.beat * 0.5, 300, 0.035, 0.012);
    }
    this.feedback = "LISTEN";
    $("#countdown").hidden = false;
    const updateCountdown = () => {
      const left = this.startAt - audio.currentTime;
      $("#countdown").textContent = left > 2 ? "3" : left > 1 ? "2" : left > 0 ? "1" : "";
      if (left > 0) requestAnimationFrame(updateCountdown);
      else $("#countdown").hidden = true;
    };
    requestAnimationFrame(updateCountdown);
  }

  get targetTime() {
    const event = this.stage.events[this.step];
    return event ? this.startAt + event.beat * this.beat : Number.POSITIVE_INFINITY;
  }

  press(key) {
    if (this.done || !audioContext || this.step >= this.stage.events.length) return;
    const expected = this.stage.events[this.step].key;
    if (key !== expected) {
      this.feedback = "WRONG KEY";
      this.feedbackUntil = audioContext.currentTime + 0.42;
      return;
    }
    if (this.handled.has(this.step)) return;
    const delta = audioContext.currentTime - this.targetTime;
    const absolute = Math.abs(delta);
    const rating = judgeTiming(delta, settings.alwaysCool);

    this.handled.add(this.step);
    this.lastHitKey = key;
    this.feedback = rating;
    this.feedbackUntil = audioContext.currentTime + 0.48;
    if (rating === "MISS") {
      this.misses++;
      if (!settings.practice) this.combo = 0;
    } else {
      const base = rating === "COOL" ? 1000 : rating === "GOOD" ? 700 : 300;
      this.score += Math.round(base * settings.multiplier);
      this.hits++;
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
    }
    this.updateStats();
  }

  update() {
    if (this.done || !audioContext || audioContext.currentTime < this.startAt) return;
    const now = audioContext.currentTime;
    while (this.step < this.stage.events.length && now > this.targetTime + 0.30) {
      if (!this.handled.has(this.step)) {
        this.handled.add(this.step);
        this.misses++;
        if (!settings.practice) this.combo = 0;
        this.feedback = "MISS";
        this.feedbackUntil = now + 0.25;
        this.updateStats();
      }
      this.step++;
    }
    const lastEvent = this.stage.events[this.stage.events.length - 1];
    if (this.step >= this.stage.events.length && now > this.startAt + (lastEvent.beat + 1) * this.beat + 0.45) {
      this.finish();
    }
  }

  updateStats() {
    $("#score-value").textContent = String(this.score).padStart(6, "0");
    $("#combo-value").textContent = String(this.combo);
  }

  finish() {
    if (this.done) return;
    this.done = true;
    if (!settings.unlockAll && this.stageIndex + 1 === settings.unlocked && this.stageIndex < stageData.length - 1) {
      settings.unlocked++;
      persist();
    }
    const rating = this.hits >= 7 ? "COOL!" : this.hits >= 5 ? "GOOD JOB!" : this.hits >= 3 ? "KEEP GOING!" : "PRACTICE MAKES PROGRESS";
    $("#result-rating").textContent = rating;
    $("#result-score").textContent = String(this.score).padStart(6, "0");
    $("#result-summary").textContent = this.hits + " successful hits · " + this.misses + " misses · best combo " + this.maxCombo + ".";
    showScreen("results-screen");
  }
}

function persist() {
  localStorage.setItem(saveKey, JSON.stringify({ unlocked: settings.unlocked }));
}

function startGame(stageIndex, practice) {
  previousStage = stageIndex;
  if (practice) settings.practice = true;
  $("#stage-title").textContent = stageData[stageIndex].name;
  $("#score-value").textContent = "000000";
  $("#combo-value").textContent = "0";
  runtime = new RhythmRuntime(stageIndex);
  runtime.updateStats();
  $("#countdown").hidden = true;
  showScreen("game-screen");
  runtime.begin().catch((error) => {
    $("#result-rating").textContent = "AUDIO UNAVAILABLE";
    $("#result-score").textContent = "—";
    $("#result-summary").textContent = error.message + " Try a recent browser and press START again.";
    showScreen("results-screen");
  });
}

function drawFrame(timestamp) {
  requestAnimationFrame(drawFrame);
  const dt = Math.min(0.05, (timestamp - lastFrame) / 1000 || 0);
  lastFrame = timestamp;
  if (!runtime || $("#game-screen").hidden) return;
  pollGamepads();
  runtime.update();
  const width = canvas.width, height = canvas.height;
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#20294a");
  gradient.addColorStop(1, "#101528");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "rgba(104,226,209,.08)";
  for (let i = 0; i < 14; i++) {
    const x = (i * 91 + 20) % width;
    const h = 90 + (i * 37) % 160;
    ctx.fillRect(x, height - h, 48, h);
  }
  ctx.fillStyle = "#ffd86b";
  ctx.font = "900 22px system-ui";
  ctx.fillText("CALL & RESPONSE", 46, 54);
  ctx.fillStyle = "#a5aec9";
  ctx.font = "700 13px system-ui";
  ctx.fillText(runtime.stage.name.toUpperCase() + "  ·  " + runtime.stage.bpm + " BPM", 47, 79);

  const now = audioContext ? audioContext.currentTime : 0;
  const started = audioContext && now >= runtime.startAt;
  const currentEvent = runtime.stage.events[runtime.step];
  const cue = started && currentEvent ? currentEvent.key : "♪";
  const pulse = started ? (Math.sin(now * Math.PI * 2 / runtime.beat) + 1) / 2 : 0;
  const radius = 92 + pulse * 9;
  ctx.beginPath();
  ctx.arc(width / 2, 245, radius + 28, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(104,226,209,.24)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(width / 2, 245, radius, 0, Math.PI * 2);
  ctx.fillStyle = "#ffd86b";
  ctx.fill();
  ctx.fillStyle = "#20233a";
  ctx.font = "1000 100px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(cue, width / 2, 250);
  ctx.textAlign = "start";
  ctx.textBaseline = "alphabetic";

  const feedback = started && now < runtime.feedbackUntil ? runtime.feedback : started ? "YOUR TURN" : "GET READY";
  ctx.textAlign = "center";
  ctx.fillStyle = feedback === "COOL" ? "#68e2d1" : feedback === "MISS" ? "#ff805a" : "#f8f7f2";
  ctx.font = "1000 28px system-ui";
  ctx.fillText(feedback, width / 2, 420);
  ctx.textAlign = "start";

  const progress = Math.min(1, runtime.step / runtime.stage.events.length);
  ctx.fillStyle = "rgba(255,255,255,.12)";
  ctx.fillRect(48, 476, width - 96, 8);
  ctx.fillStyle = "#68e2d1";
  ctx.fillRect(48, 476, (width - 96) * progress, 8);

  const keys = ["A", "S", "D", "F"];
  keys.forEach((key, i) => {
    const x = 320 + i * 88;
    ctx.fillStyle = key === cue ? "#ff805a" : "#303955";
    ctx.beginPath();
    ctx.roundRect(x, 498, 62, 28, 8);
    ctx.fill();
    ctx.fillStyle = "#f8f7f2";
    ctx.textAlign = "center";
    ctx.font = "900 13px system-ui";
    ctx.fillText(key, x + 31, 517);
  });
  ctx.textAlign = "start";
  void dt;
}

function pollGamepads() {
  if (typeof navigator.getGamepads !== "function") return;
  const pressedNow = new Set();

  for (const pad of navigator.getGamepads()) {
    if (!pad) continue;
    for (const input of readGamepadInputs(pad)) {
      const token = pad.index + ":" + input.buttonIndex;
      pressedNow.add(token);
      if (!pressedGamepadButtons.has(token)) handleKey(input.key);
    }
  }

  pressedGamepadButtons = pressedNow;
}

function handleKey(key) {
  const normalized = key.toUpperCase();
  if (["A", "S", "D", "F"].includes(normalized) && runtime && !$("#game-screen").hidden) {
    runtime.press(normalized);
    const button = document.querySelector('[data-key="' + normalized + '"]');
    if (button) {
      button.classList.add("active");
      setTimeout(() => button.classList.remove("active"), 100);
    }
  }
}

document.addEventListener("keydown", (event) => {
  const map = { ArrowLeft: "A", ArrowDown: "S", ArrowUp: "D", ArrowRight: "F" };
  const key = map[event.key] || event.key;
  if (["ArrowLeft", "ArrowDown", "ArrowUp", "ArrowRight"].includes(event.key)) event.preventDefault();
  handleKey(key);
});

document.querySelectorAll("[data-key]").forEach((button) => {
  button.addEventListener("click", () => handleKey(button.dataset.key));
});

document.querySelectorAll("[data-action]").forEach((button) => {
  button.addEventListener("click", () => {
    switch (button.dataset.action) {
      case "start": settings.practice = false; startGame(0, false); break;
      case "practice": settings.practice = true; startGame(0, true); break;
      case "levels": buildLevelList(); showScreen("levels-screen"); break;
      case "cheats": updateSettingsUI(); showScreen("cheats-screen"); break;
      case "asset-lab": showScreen("asset-lab-screen"); break;
      case "disc-inspector": showScreen("disc-inspector-screen"); break;
      case "home": showScreen("title-screen"); break;
      case "quit": showScreen("title-screen"); break;
      case "replay": startGame(previousStage, settings.practice); break;
    }
  });
});

$("#cheat-cool").addEventListener("change", (event) => settings.alwaysCool = event.target.checked);
$("#cheat-unlock").addEventListener("change", (event) => {
  settings.unlockAll = event.target.checked;
  buildLevelList();
});
$("#cheat-practice").addEventListener("change", (event) => settings.practice = event.target.checked);


function formatDiscBytes(value) {
  if (value < 1024) return value + " B";
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + " KiB";
  if (value < 1024 * 1024 * 1024) return (value / (1024 * 1024)).toFixed(1) + " MiB";
  return (value / (1024 * 1024 * 1024)).toFixed(2) + " GiB";
}


function formatHex(value) {
  return "0x" + value.toString(16).toUpperCase().padStart(8, "0");
}

async function inspectBootExecutable() {
  $("#exe-meta-panel").hidden = false;
  $("#exe-meta-status").textContent = "Reading the local SYSTEM.CNF boot path…";
  $("#exe-meta-status").className = "asset-status";

  try {
    const systemConfig = discInventory.files.find(entry =>
      !entry.isDirectory && entry.name.toUpperCase() === "SYSTEM.CNF"
    );
    if (!systemConfig) {
      throw new Error("SYSTEM.CNF was not found in the ISO directory.");
    }

    const configBytes = await discInventory.readFilePrefix(systemConfig, 4096);
    const configText = new TextDecoder("ascii").decode(configBytes);
    const bootMatch = configText.match(/BOOT\s*=\s*cdrom:\s*([^\r\n]+)/i);
    if (!bootMatch) {
      throw new Error("SYSTEM.CNF does not contain a recognizable BOOT=cdrom entry.");
    }

    const bootPath = bootMatch[1]
      .trim()
      .replace(/^["']|["']$/g, "")
      .replace(/;\d+$/i, "")
      .replace(/^[\\/]+/, "")
      .replace(/\\/g, "/")
      .toUpperCase();

    const bootName = bootPath.split("/").pop();
    const executable = discInventory.files.find(entry =>
      !entry.isDirectory &&
      (entry.path.toUpperCase() === bootPath || entry.name.toUpperCase() === bootName)
    );
    if (!executable) {
      throw new Error("The boot file named by SYSTEM.CNF was not found in the directory index.");
    }

    const header = await discInventory.readFilePrefix(executable, 2048);
    const metadata = parsePsxExeHeader(header, executable.size);
    const lines = [
      "File: " + executable.path,
      "Initial PC: " + formatHex(metadata.pc0),
      "Initial GP: " + formatHex(metadata.gp0),
      "RAM load address: " + formatHex(metadata.loadAddress),
      "Image size: " + metadata.imageSize.toLocaleString() + " bytes",
      "Image end address: " + formatHex(metadata.imageEndAddress),
      "BSS start: " + formatHex(metadata.bssAddress),
      "BSS size: " + metadata.bssSize.toLocaleString() + " bytes",
      "Stack pointer: " + formatHex(metadata.stackPointer),
      "File payload length matches header: " + (metadata.payloadSizeMatches === null ? "not checked" : metadata.payloadSizeMatches ? "yes" : "no"),
      "Region marker present: " + (metadata.regionMarkerPresent ? "yes" : "no"),
      "",
      "Only the 2048-byte header was read. No executable instructions or payload bytes were copied or displayed."
    ];
    $("#exe-meta-output").textContent = lines.join("\n");
    $("#exe-meta-status").textContent = "PS-X EXE header recognized. Metadata only.";
    $("#exe-meta-status").className = "asset-status success";
  } catch (error) {
    $("#exe-meta-output").textContent = "";
    $("#exe-meta-status").textContent = error.message;
    $("#exe-meta-status").className = "asset-status";
  }
}

async function openDiscAsset(entry, button) {
  if (!discInventory || !entry || entry.isDirectory) return;

  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = "READING…";

  try {
    const bytes = await discInventory.readFile(entry, 128 * 1024 * 1024);
    const localFile = new File([bytes], entry.name, { type: "application/octet-stream" });
    const loaded = await loadTimFile(localFile);
    if (!loaded) throw new Error($("#tim-status").textContent || "The selected resource could not be decoded.");

    loadedTimName = entry.path;
    renderTimPreview();
    showScreen("asset-lab-screen");
  } catch (error) {
    $("#disc-status").textContent = entry.path + " · " + error.message;
    $("#disc-status").className = "asset-status error";
  } finally {
    button.disabled = false;
    button.textContent = originalLabel;
  }
}

function renderDiscInventory() {
  if (!discInventory) return;

  const query = $("#disc-filter").value.trim().toUpperCase();
  const matches = discInventory.files.filter(entry => entry.path.toUpperCase().includes(query));
  const shown = matches.slice(0, 300);
  const body = $("#disc-file-rows");
  body.replaceChildren();

  if (shown.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.className = "disc-empty";
    cell.textContent = "No paths match this filter.";
    row.append(cell);
    body.append(row);
  } else {
    for (const entry of shown) {
      const row = document.createElement("tr");
      const pathCell = document.createElement("td");
      const typeCell = document.createElement("td");
      const sizeCell = document.createElement("td");
      const sectorCell = document.createElement("td");
      const actionCell = document.createElement("td");

      pathCell.className = "disc-path";
      pathCell.textContent = entry.path;
      typeCell.textContent = entry.isDirectory ? "DIRECTORY" : (entry.extension || "FILE");
      sizeCell.textContent = entry.isDirectory ? "—" : formatDiscBytes(entry.size);
      sectorCell.textContent = String(entry.extentLba);

      if (!entry.isDirectory && ["INT", "TIM"].includes(entry.extension)) {
        const openButton = document.createElement("button");
        openButton.type = "button";
        openButton.className = "disc-open-button";
        openButton.textContent = "OPEN";
        openButton.addEventListener("click", () => openDiscAsset(entry, openButton));
        actionCell.append(openButton);
      } else {
        actionCell.textContent = "—";
      }

      row.append(pathCell, typeCell, sizeCell, sectorCell, actionCell);
      body.append(row);
    }
  }

  $("#disc-results-count").textContent =
    "Showing " + shown.length + " of " + matches.length + " matching entries · " +
    discInventory.totalEntries + " total entries indexed. Search to narrow the list.";

  const counts = discInventory.countsByExtension;
  const summary = [
    "Volume: " + discInventory.volumeLabel,
    "Image: " + formatDiscBytes(discInventory.totalBytes),
    "Sector format: " + discInventory.sectorSize + " bytes · " + discInventory.sectorMode,
    "Data-track start: sector " + discInventory.basePhysicalSector,
    "Files: " + discInventory.fileCount,
    "Directories: " + discInventory.directoryCount,
    "INT: " + (counts.INT || 0),
    "STR: " + (counts.STR || 0),
    "XA: " + (counts.XA || 0)
  ];
  $("#disc-summary").textContent = summary.join("  ·  ");
  $("#disc-summary").hidden = false;
}

$("#disc-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  discInventory = null;
  $("#disc-summary").hidden = true;
  $("#disc-filter").disabled = true;
  $("#disc-filter").value = "";
  $("#disc-file-rows").replaceChildren();
  $("#disc-status").textContent =
    "Scanning " + file.name + " locally… reading only ISO descriptors and directory sectors. The full image is not loaded into memory or uploaded.";
  $("#disc-status").className = "asset-status";

  try {
    discInventory = await inspectDiscImage(file);
    $("#disc-filter").disabled = false;
    $("#disc-status").textContent =
      "Disc index ready · " + file.name + " · LOCAL ONLY · no disc contents were uploaded or copied.";
    $("#disc-status").className = "asset-status success";
    renderDiscInventory();
    await inspectBootExecutable();
  } catch (error) {
    $("#disc-status").textContent = file.name + " · " + error.message;
    $("#disc-status").className = "asset-status error";
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.className = "disc-empty";
    cell.textContent = "Could not index this image. Check that it is a supported BIN/ISO disc image.";
    row.append(cell);
    $("#disc-file-rows").replaceChildren(row);
    $("#disc-results-count").textContent = "";
  }
});

$("#disc-filter").addEventListener("input", renderDiscInventory);

async function loadTimFile(file) {
  if (!file) return;
  if (file.size > 128 * 1024 * 1024) {
    $("#tim-status").textContent = "This asset file is larger than the 128 MiB local preview limit.";
    $("#tim-status").className = "asset-status error";
    return;
  }

  try {
    loadedTimBuffer = await file.arrayBuffer();
    loadedTimName = file.name;
    loadedTimImages = [];
    const extension = file.name.toLowerCase().split(".").pop();

    if (extension === "int") {
      const container = parseIntContainer(loadedTimBuffer);
      for (const image of container.timImages) {
        try {
          const decoded = parseTim(image.bytes);
          loadedTimImages.push({
            bytes: image.bytes,
            label: "Block " + (image.blockIndex + 1) + " · TIM " + (image.itemIndex + 1),
            initial: decoded
          });
        } catch (error) {
          // A malformed image entry is skipped so valid siblings remain inspectable.
        }
      }
      if (loadedTimImages.length === 0) {
        throw new Error("No supported TIM images were found in type-1 INT blocks.");
      }
    } else {
      const bytes = new Uint8Array(loadedTimBuffer);
      loadedTimImages = [{ bytes, label: file.name, initial: parseTim(bytes) }];
    }

    const imageSelect = $("#tim-image-index");
    imageSelect.replaceChildren();
    loadedTimImages.forEach((image, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = image.label + " · " + image.initial.width + "×" + image.initial.height;
      imageSelect.append(option);
    });
    imageSelect.disabled = loadedTimImages.length < 2;
    imageSelect.value = "0";
    renderTimPreview();
    return true;
  } catch (error) {
    loadedTimImages = [];
    $("#tim-image-index").replaceChildren(new Option("No images loaded", "0"));
    $("#tim-image-index").disabled = true;
    $("#tim-status").textContent = loadedTimName + " · " + error.message;
    $("#tim-status").className = "asset-status error";
    return false;
  }
}

function renderTimPreview() {
  if (loadedTimImages.length === 0) return;

  try {
    const selectedIndex = Number($("#tim-image-index").value);
    const selected = loadedTimImages[selectedIndex];
    if (!selected) throw new Error("Selected image does not exist.");

    const paletteValue = Number($("#tim-palette-index").value);
    const paletteIndex = Number.isFinite(paletteValue) ? Math.max(0, Math.floor(paletteValue)) : 0;
    const decoded = parseTim(selected.bytes, { paletteIndex });
    const preview = $("#tim-canvas");
    preview.width = decoded.width;
    preview.height = decoded.height;
    const previewContext = preview.getContext("2d");
    const imageData = previewContext.createImageData(decoded.width, decoded.height);
    imageData.data.set(decoded.rgba);
    previewContext.putImageData(imageData, 0, 0);

    const paletteLabel = decoded.clut ? " · CLUT " + paletteIndex : "";
    const sourceLabel = loadedTimName.toLowerCase().endsWith(".int") ? " · " + selected.label : "";
    $("#tim-status").textContent =
      loadedTimName + sourceLabel + " · " + decoded.width + " × " + decoded.height + " · " + decoded.modeName + paletteLabel + " · LOCAL ONLY";
    $("#tim-status").className = "asset-status success";
  } catch (error) {
    const preview = $("#tim-canvas");
    preview.width = 1;
    preview.height = 1;
    preview.getContext("2d").clearRect(0, 0, 1, 1);
    $("#tim-status").textContent = loadedTimName + " · " + error.message;
    $("#tim-status").className = "asset-status error";
  }
}

$("#tim-file").addEventListener("change", (event) => {
  const file = event.target.files?.[0];
  if (file) void loadTimFile(file);
});
$("#tim-image-index").addEventListener("change", renderTimPreview);
$("#tim-palette-index").addEventListener("change", renderTimPreview);

$("#score-multiplier").addEventListener("change", (event) => settings.multiplier = Number(event.target.value));
$("#score-start").addEventListener("change", (event) => {
  settings.startingScore = normalizeStartingScore(event.target.value);
  event.target.value = String(settings.startingScore);
});

updateSettingsUI();
buildLevelList();
showScreen("title-screen");
requestAnimationFrame(drawFrame);
