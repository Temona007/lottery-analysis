/**
 * Lottery Draw Analyzer — client-only MVP
 * Uses frequency-based weights + hot/cold mix; entertainment only.
 */

const GAMES = {
  megamillions: {
    id: "megamillions",
    label: "Mega Millions",
    whiteMax: 70,
    whiteCount: 5,
    bonusMax: 25,
    bonusLabel: "Mega Ball",
  },
  powerball: {
    id: "powerball",
    label: "Powerball",
    whiteMax: 69,
    whiteCount: 5,
    bonusMax: 26,
    bonusLabel: "Powerball",
  },
};

/** Fictional demo lines — replace with real data for your own use */
const DEMO_DRAWS = {
  megamillions: [
    "7,14,22,41,52|9",
    "3,18,29,35,61|4",
    "11,19,28,46,67|14",
    "2,16,23,44,70|5",
    "9,21,30,52,63|11",
    "4,12,25,39,58|22",
    "15,27,33,49,66|3",
    "6,20,31,45,68|17",
    "1,17,26,54,69|8",
    "13,24,36,51,64|19",
    "8,22,34,47,65|6",
    "5,11,40,55,70|12",
  ],
  powerball: [
    "12,23,35,47,58|14",
    "3,19,28,41,52|9",
    "7,16,29,44,63|25",
    "2,21,33,50,67|11",
    "9,18,31,46,69|7",
    "4,25,37,54,68|3",
    "14,22,36,48,65|19",
    "6,17,30,42,59|13",
    "1,20,34,51,66|22",
    "11,26,39,55,70|5",
    "8,24,32,49,62|17",
    "5,15,40,53,64|8",
  ],
};

let currentGameId = "megamillions";

function $(id) {
  return document.getElementById(id);
}

function parseLine(line, game) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;
  const pipe = trimmed.indexOf("|");
  if (pipe === -1) {
    throw new Error(`Missing "|" bonus separator: ${trimmed}`);
  }
  const left = trimmed.slice(0, pipe);
  const right = trimmed.slice(pipe + 1);
  const whites = left
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => parseInt(s, 10));
  const bonus = parseInt(right.trim(), 10);
  if (whites.some((n) => Number.isNaN(n)) || Number.isNaN(bonus)) {
    throw new Error(`Invalid number in line: ${trimmed}`);
  }
  if (whites.length !== game.whiteCount) {
    throw new Error(`Expected ${game.whiteCount} white balls, got ${whites.length}: ${trimmed}`);
  }
  const uniq = new Set(whites);
  if (uniq.size !== whites.length) {
    throw new Error(`Duplicate white ball in line: ${trimmed}`);
  }
  for (const n of whites) {
    if (n < 1 || n > game.whiteMax) {
      throw new Error(`White ball out of range 1–${game.whiteMax}: ${trimmed}`);
    }
  }
  if (bonus < 1 || bonus > game.bonusMax) {
    throw new Error(`Bonus ball out of range 1–${game.bonusMax}: ${trimmed}`);
  }
  return { whites, bonus };
}

function parseDraws(text, game) {
  const lines = text.split(/\r?\n/);
  const draws = [];
  for (const line of lines) {
    const d = parseLine(line, game);
    if (d) draws.push(d);
  }
  return draws;
}

function accumulateFreq(draws, maxWhite, maxBonus) {
  const whiteFreq = Object.create(null);
  const bonusFreq = Object.create(null);
  for (let n = 1; n <= maxWhite; n++) whiteFreq[n] = 0;
  for (let n = 1; n <= maxBonus; n++) bonusFreq[n] = 0;
  for (const { whites, bonus } of draws) {
    for (const w of whites) whiteFreq[w]++;
    bonusFreq[bonus]++;
  }
  return { whiteFreq, bonusFreq };
}

function maxFreq(freqObj) {
  let m = 0;
  for (const k of Object.keys(freqObj)) {
    const v = freqObj[k];
    if (v > m) m = v;
  }
  return m || 1;
}

/** Weighted random index from weights array (same length as pool) */
function weightedPickIndex(weights) {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) sum += weights[i];
  let r = Math.random() * sum;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return weights.length - 1;
}

function pickWeightedUnique(rangeStart, rangeEnd, freqMap, mix, count) {
  const pool = [];
  for (let n = rangeStart; n <= rangeEnd; n++) pool.push(n);
  const maxF = maxFreq(freqMap);
  const weightsBase = pool.map((n) => {
    const f = freqMap[n] || 0;
    const hot = f / maxF;
    const cold = (maxF - f) / maxF;
    const jitter = 0.85 + Math.random() * 0.3;
    return (1 + mix * hot * 2.2 + (1 - mix) * cold * 1.6) * jitter;
  });

  const picked = [];
  const available = pool.slice();
  const w = weightsBase.slice();

  for (let c = 0; c < count; c++) {
    const idx = weightedPickIndex(w);
    picked.push(available[idx]);
    available.splice(idx, 1);
    w.splice(idx, 1);
  }
  return picked.sort((a, b) => a - b);
}

function pickBonus(rangeEnd, freqMap, mix) {
  const pool = [];
  const w = [];
  const maxF = maxFreq(freqMap);
  for (let n = 1; n <= rangeEnd; n++) {
    pool.push(n);
    const f = freqMap[n] || 0;
    const hot = f / maxF;
    const cold = (maxF - f) / maxF;
    w.push(1 + mix * hot * 2 + (1 - mix) * cold * 1.5);
  }
  const idx = weightedPickIndex(w);
  return pool[idx];
}

function generateSets(draws, game, numSets = 10) {
  const { whiteFreq, bonusFreq } = accumulateFreq(draws, game.whiteMax, game.bonusMax);
  const sets = [];
  const seen = new Set();

  for (let i = 0; i < numSets; i++) {
    const mix = i / Math.max(numSets - 1, 1);
    let whites;
    let bonus;
    let attempts = 0;
    do {
      whites = pickWeightedUnique(1, game.whiteMax, whiteFreq, mix, game.whiteCount);
      bonus = pickBonus(game.bonusMax, bonusFreq, mix);
      attempts++;
    } while (attempts < 80 && seen.has(`${whites.join(",")}|${bonus}`));
    const key = `${whites.join(",")}|${bonus}`;
    seen.add(key);
    sets.push({ whites, bonus, mix });
  }
  return sets;
}

function renderPicks(sets, game) {
  const list = $("picks-list");
  list.innerHTML = "";
  sets.forEach((s, i) => {
    const li = document.createElement("li");
    li.className = "pick-card";
    li.style.animationDelay = `${i * 0.04}s`;

    const idx = document.createElement("span");
    idx.className = "pick-index";
    idx.textContent = `#${i + 1}`;

    const balls = document.createElement("div");
    balls.className = "balls";

    s.whites.forEach((n, j) => {
      const b = document.createElement("span");
      b.className = "ball";
      b.textContent = String(n);
      b.style.animationDelay = `${i * 0.04 + j * 0.03}s`;
      balls.appendChild(b);
    });

    const sep = document.createElement("span");
    sep.className = "ball-sep";
    sep.textContent = "+";

    const bb = document.createElement("span");
    bb.className = "ball ball--bonus";
    bb.textContent = String(s.bonus);
    bb.title = game.bonusLabel;

    balls.appendChild(sep);
    balls.appendChild(bb);

    li.appendChild(idx);
    li.appendChild(balls);
    list.appendChild(li);
  });
}

function setError(msg) {
  const el = $("input-error");
  if (msg) {
    el.textContent = msg;
    el.hidden = false;
  } else {
    el.textContent = "";
    el.hidden = true;
  }
}

function updateGameUI() {
  const game = GAMES[currentGameId];
  $("game-hint").textContent = `White balls 1–${game.whiteMax} · ${game.bonusLabel} 1–${game.bonusMax}`;
}

function initGameToggle() {
  document.querySelectorAll(".game-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.game;
      if (!GAMES[id]) return;
      currentGameId = id;
      document.querySelectorAll(".game-btn").forEach((b) => {
        const on = b.dataset.game === id;
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      updateGameUI();
      $("results-section").hidden = true;
      setError("");
    });
  });
}

function runAnalyze() {
  const game = GAMES[currentGameId];
  const text = $("draws-input").value;
  setError("");

  let draws;
  try {
    draws = parseDraws(text, game);
  } catch (e) {
    setError(e.message || String(e));
    return;
  }

  if (draws.length < 3) {
    setError("Enter at least three past draws so the stats have something to work with.");
    return;
  }

  const sets = generateSets(draws, game, 10);
  const { whiteFreq, bonusFreq } = accumulateFreq(draws, game.whiteMax, game.bonusMax);

  $("stats-summary").innerHTML = `
    <span><strong>${draws.length}</strong> draws analyzed</span>
    <span>Most common white: <strong>${topKeys(whiteFreq, 3).join(", ")}</strong></span>
    <span>Most common ${game.bonusLabel}: <strong>${topKeys(bonusFreq, 3).join(", ")}</strong></span>
  `;

  renderPicks(sets, game);
  $("results-section").hidden = false;
  $("results-section").style.animation = "none";
  $("results-section").offsetHeight;
  $("results-section").style.animation = "";

  requestAnimationFrame(() => {
    $("results-section").scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
}

function topKeys(freqMap, n) {
  return Object.entries(freqMap)
    .map(([k, v]) => ({ k: Number(k), v }))
    .sort((a, b) => b.v - a.v)
    .slice(0, n)
    .map((x) => x.k);
}

function loadDemo() {
  const lines = DEMO_DRAWS[currentGameId];
  $("draws-input").value = lines.join("\n");
  setError("");
}

$("btn-demo").addEventListener("click", loadDemo);
$("btn-analyze").addEventListener("click", runAnalyze);

initGameToggle();
updateGameUI();

function initDemoIfEmpty() {
  if (!$("draws-input").value.trim()) loadDemo();
}
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initDemoIfEmpty);
} else {
  initDemoIfEmpty();
}
