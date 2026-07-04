'use strict';
/* =========================================================================
   PfotenLogik – App-Logik
   Spielregeln: genau 1 Katze pro Zeile / Spalte / Revier, keine zwei Katzen
   diagonal benachbart. Eingabe per Tippen, 3 Zustände pro Feld:
   leer (0) -> Ausschluss-Markierung (1) -> Katze (2) -> leer (0)
   ========================================================================= */

const SAVE_KEY = 'pfotenlogik_save_v1';
const LEVELS = (window.LEVELS_DATA && window.LEVELS_DATA.levels) || [];
const REGION_NAMES = ['Terrakotta', 'Moos', 'Taubenblau', 'Pflaume', 'Gold', 'Salbei', 'Rost', 'Schiefer', 'Sand', 'Beere'];

const PAW_SVG = '<svg viewBox="0 0 100 100" class="mark-cat" aria-hidden="true"><g fill="currentColor">' +
  '<ellipse cx="50" cy="62" rx="26" ry="22"/>' +
  '<ellipse cx="20" cy="38" rx="13" ry="16" transform="rotate(-18 20 38)"/>' +
  '<ellipse cx="44" cy="22" rx="12.5" ry="16"/>' +
  '<ellipse cx="68" cy="22" rx="12.5" ry="16"/>' +
  '<ellipse cx="80" cy="40" rx="12.5" ry="15.5" transform="rotate(18 80 40)"/>' +
  '</g></svg>';

// ---------------------------------------------------------------------------
// Persistenz
// ---------------------------------------------------------------------------
function defaultSave() {
  return {
    version: 1,
    lastPlayedLevel: 1,
    progress: {}, // { [levelId]: { solved, bestTimeSec, bestMoves, mistakes } }
    stats: { totalSolved: 0, totalTimeSec: 0, totalMistakes: 0, totalHintsUsed: 0 },
    tutorialDone: false,
  };
}
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw);
    return Object.assign(defaultSave(), parsed);
  } catch (e) {
    console.warn('Speicherstand konnte nicht gelesen werden, starte neu.', e);
    return defaultSave();
  }
}
let storageWarned = false;
function persist() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch (e) {
    if (!storageWarned) {
      storageWarned = true;
      console.warn('Speicherstand konnte nicht geschrieben werden (lokaler Speicher blockiert).', e);
      toast('Fortschritt kann auf diesem Gerät nicht gespeichert werden.', 2600);
    }
  }
}

var save = loadSave();

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
function navigate(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(screenId).classList.add('active');
  if (screenId === 'screen-levels') renderLevelSelect();
  if (screenId === 'screen-stats') renderStats();
  if (screenId === 'screen-start') renderStart();
  if (screenId !== 'screen-game') stopTimer();
}
document.querySelectorAll('[data-nav]').forEach(el => {
  el.addEventListener('click', () => navigate(el.getAttribute('data-nav')));
});

function toast(msg, ms) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), ms || 1700);
}

// ---------------------------------------------------------------------------
// Board-Rendering (gemeinsam für Hauptspiel + Tutorial)
// ---------------------------------------------------------------------------
function buildBoardSkeleton(container, n) {
  container.innerHTML = '';
  container.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
  container.style.gridTemplateRows = `repeat(${n}, 1fr)`;
  const boardPx = Math.min(420, n <= 6 ? 340 : 420);
  container.style.width = boardPx + 'px';
  container.style.height = boardPx + 'px';
  const cells = [];
  for (let r = 0; r < n; r++) {
    cells.push([]);
    for (let c = 0; c < n; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.r = r; cell.dataset.c = c;
      container.appendChild(cell);
      cells[r].push(cell);
    }
  }
  return cells;
}

function regionColor(id) { return `var(--region-${id % 10})`; }

function paintBoard(cellEls, n, regions, state, conflictSet) {
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const el = cellEls[r][c];
      const id = regions[r][c];
      el.style.background = regionColor(id);
      el.classList.toggle('region-border-top', r > 0 && regions[r - 1][c] !== id);
      el.classList.toggle('region-border-bottom', r < n - 1 && regions[r + 1][c] !== id);
      el.classList.toggle('region-border-left', c > 0 && regions[r][c - 1] !== id);
      el.classList.toggle('region-border-right', c < n - 1 && regions[r][c + 1] !== id);
      const key = r + ',' + c;
      const wasConflict = el.classList.contains('conflict');
      const isConflict = conflictSet.has(key);
      el.classList.toggle('conflict', isConflict);
      if (isConflict && !wasConflict) {
        el.classList.remove('conflict'); void el.offsetWidth; el.classList.add('conflict');
      }
      const st = state[r][c];
      if (st === 1) el.innerHTML = '<span class="mark-x">✕</span>';
      else if (st === 2) el.innerHTML = PAW_SVG;
      else el.innerHTML = '';
      el.style.color = '#fff8efdd';
    }
  }
}

function findConflicts(n, regions, state) {
  const cats = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (state[r][c] === 2) cats.push([r, c]);
  const conflictSet = new Set();
  for (let i = 0; i < cats.length; i++) {
    for (let j = i + 1; j < cats.length; j++) {
      const [r1, c1] = cats[i], [r2, c2] = cats[j];
      const sameRow = r1 === r2, sameCol = c1 === c2, sameRegion = regions[r1][c1] === regions[r2][c2];
      const diag = Math.abs(r1 - r2) === 1 && Math.abs(c1 - c2) === 1;
      if (sameRow || sameCol || sameRegion || diag) {
        conflictSet.add(r1 + ',' + c1); conflictSet.add(r2 + ',' + c2);
      }
    }
  }
  return { conflictSet, catCount: cats.length };
}

// ---------------------------------------------------------------------------
// Hauptspiel-Status
// ---------------------------------------------------------------------------
var G = null; // aktueller Spielzustand

function startLevel(levelId) {
  const level = LEVELS.find(l => l.id === levelId);
  if (!level) { toast('Level nicht gefunden.'); return; }
  const n = level.size;
  G = {
    level, n,
    state: Array.from({ length: n }, () => new Array(n).fill(0)),
    history: [],
    moves: 0, mistakes: 0, hintsUsed: 0,
    startTime: Date.now(),
    won: false,
    cellEls: null,
    pendingHint: null,
  };
  save.lastPlayedLevel = levelId; persist();

  document.getElementById('game-title').childNodes[0].textContent = `Level ${level.id} `;
  document.getElementById('game-tier-label').textContent = `${level.tier} · ${n}×${n}`;
  G.cellEls = buildBoardSkeleton(document.getElementById('board'), n);
  document.getElementById('board').addEventListener('click', onBoardClick);
  renderGameState();
  startTimer();
  navigate('screen-game');
}

function onBoardClick(e) {
  const cellEl = e.target.closest('.cell');
  if (!cellEl || !G || G.won) return;
  const r = +cellEl.dataset.r, c = +cellEl.dataset.c;
  applyMove(r, c, (G.state[r][c] + 1) % 3, true);
}

function applyMove(r, c, newState, countMove) {
  const prev = G.state[r][c];
  if (prev === newState) return;
  G.history.push({ r, c, prev });
  G.state[r][c] = newState;
  if (countMove) G.moves++;
  renderGameState();
  checkMistakeAndWin(r, c, newState);
}

function checkMistakeAndWin(r, c, newState) {
  const { conflictSet } = findConflicts(G.n, G.level.regions, G.state);
  if (newState === 2 && conflictSet.has(r + ',' + c)) {
    G.mistakes++;
    document.getElementById('game-mistakes').textContent = G.mistakes;
  }
  const { catCount } = findConflicts(G.n, G.level.regions, G.state);
  if (catCount === G.n && conflictSet.size === 0) {
    onLevelWon();
  }
}

function renderGameState() {
  const { conflictSet } = findConflicts(G.n, G.level.regions, G.state);
  paintBoard(G.cellEls, G.n, G.level.regions, G.state, conflictSet);
  document.getElementById('game-moves').textContent = G.moves;
  document.getElementById('game-mistakes').textContent = G.mistakes;
  document.getElementById('btn-undo').disabled = G.history.length === 0;
}

var timerInterval = null;
function startTimer() {
  stopTimer();
  timerInterval = setInterval(() => {
    if (!G) return;
    const sec = Math.floor((Date.now() - G.startTime) / 1000);
    document.getElementById('game-timer').textContent = formatTime(sec);
  }, 500);
}
function stopTimer() { if (timerInterval) { clearInterval(timerInterval); timerInterval = null; } }
function formatTime(sec) { const m = Math.floor(sec / 60), s = sec % 60; return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`; }

function onLevelWon() {
  G.won = true;
  stopTimer();
  const elapsed = Math.floor((Date.now() - G.startTime) / 1000);
  const prevProgress = save.progress[G.level.id];
  const isFirstSolve = !prevProgress || !prevProgress.solved;

  save.progress[G.level.id] = {
    solved: true,
    bestTimeSec: prevProgress && prevProgress.bestTimeSec != null ? Math.min(prevProgress.bestTimeSec, elapsed) : elapsed,
    bestMoves: prevProgress && prevProgress.bestMoves != null ? Math.min(prevProgress.bestMoves, G.moves) : G.moves,
  };
  if (isFirstSolve) save.stats.totalSolved++;
  save.stats.totalTimeSec += elapsed;
  save.stats.totalMistakes += G.mistakes;
  save.stats.totalHintsUsed += G.hintsUsed;
  persist();

  document.getElementById('win-time').textContent = formatTime(elapsed);
  document.getElementById('win-moves').textContent = G.moves;
  document.getElementById('win-mistakes').textContent = G.mistakes;
  document.getElementById('win-modal').classList.add('show');
}

// ---------------------------------------------------------------------------
// Steuerung: Rückgängig / Leeren / Neu starten
// ---------------------------------------------------------------------------
document.getElementById('btn-undo').addEventListener('click', () => {
  if (!G || G.history.length === 0) return;
  const last = G.history.pop();
  G.state[last.r][last.c] = last.prev;
  G.moves = Math.max(0, G.moves - 1);
  renderGameState();
});
document.getElementById('btn-clear').addEventListener('click', () => {
  if (!G) return;
  for (let r = 0; r < G.n; r++) G.state[r].fill(0);
  G.history = [];
  renderGameState();
  toast('Spielfeld geleert.');
});
document.getElementById('btn-restart-level').addEventListener('click', () => {
  if (!G) return;
  startLevel(G.level.id);
});

// ---------------------------------------------------------------------------
// Hinweis-Engine: nutzt den im Level gespeicherten Logik-Lösungsweg
// ---------------------------------------------------------------------------
function techniqueText(step, level) {
  const colorName = REGION_NAMES[step.region % 10];
  switch (step.technique) {
    case 'region-single':
      return `Im ${colorName}-Revier bleibt nur noch ein mögliches Feld übrig – dort muss die Katze stehen.`;
    case 'row-single':
      return `In Zeile ${step.row + 1} bleibt nur noch ein mögliches Feld übrig – dort muss die Katze stehen.`;
    case 'col-single':
      return `In Spalte ${step.col + 1} bleibt nur noch ein mögliches Feld übrig – dort muss die Katze stehen.`;
    default:
      return `Per Ausschlussverfahren: Stünde hier keine Katze, wäre für ein anderes Feld keine gültige Lösung mehr möglich. Also muss hier eine Katze hin (${colorName}-Revier).`;
  }
}

document.getElementById('btn-hint').addEventListener('click', () => {
  if (!G || G.won) return;
  const next = G.level.hints.find(h => G.state[h.row][h.col] !== 2);
  if (!next) { toast('Alle Hinweise wurden bereits genutzt.'); return; }
  G.pendingHint = next;
  document.getElementById('hint-text').textContent = techniqueText(next, G.level);
  document.getElementById('hint-banner').classList.add('show');
});
document.getElementById('hint-dismiss').addEventListener('click', () => {
  document.getElementById('hint-banner').classList.remove('show');
});
document.getElementById('hint-apply').addEventListener('click', () => {
  if (!G || !G.pendingHint) return;
  const { row, col } = G.pendingHint;
  applyMove(row, col, 2, true);
  G.hintsUsed++;
  document.getElementById('hint-banner').classList.remove('show');
  G.pendingHint = null;
});

// ---------------------------------------------------------------------------
// Gewonnen-Modal Aktionen
// ---------------------------------------------------------------------------
document.getElementById('win-next').addEventListener('click', () => {
  document.getElementById('win-modal').classList.remove('show');
  const nextId = G.level.id + 1;
  if (LEVELS.find(l => l.id === nextId)) startLevel(nextId);
  else { toast('Du hast alle 200 Level gelöst! 🐾'); navigate('screen-levels'); }
});
document.getElementById('win-levels').addEventListener('click', () => {
  document.getElementById('win-modal').classList.remove('show');
  navigate('screen-levels');
});

// ---------------------------------------------------------------------------
// Level-Auswahl
// ---------------------------------------------------------------------------
function isUnlocked(levelId) {
  if (levelId === 1) return true;
  const prev = save.progress[levelId - 1];
  return !!(prev && prev.solved);
}

function renderLevelSelect() {
  const root = document.getElementById('tier-list');
  root.innerHTML = '';
  let i = 0;
  while (i < LEVELS.length) {
    const tier = LEVELS[i].tier, size = LEVELS[i].size;
    const group = [];
    while (i < LEVELS.length && LEVELS[i].tier === tier) { group.push(LEVELS[i]); i++; }

    const section = document.createElement('div');
    section.className = 'tier-section';
    const solvedInGroup = group.filter(l => save.progress[l.id] && save.progress[l.id].solved).length;
    section.innerHTML = `<div class="tier-header"><h2>${tier}</h2><span class="tier-size">${size}×${size} · ${solvedInGroup}/${group.length}</span></div>`;
    const boardWrap = document.createElement('div');
    boardWrap.className = 'tier-board';
    const grid = document.createElement('div');
    grid.className = 'level-grid';
    for (const lvl of group) {
      const unlocked = isUnlocked(lvl.id);
      const solved = save.progress[lvl.id] && save.progress[lvl.id].solved;
      const chip = document.createElement('button');
      chip.className = 'level-chip' + (!unlocked ? ' locked' : '') + (solved ? ' solved' : '') + (lvl.id === save.lastPlayedLevel ? ' current' : '');
      chip.textContent = unlocked ? lvl.id : '🔒';
      if (unlocked) chip.addEventListener('click', () => startLevel(lvl.id));
      grid.appendChild(chip);
    }
    boardWrap.appendChild(grid);
    section.appendChild(boardWrap);
    root.appendChild(section);
  }
}

// ---------------------------------------------------------------------------
// Start-Bildschirm
// ---------------------------------------------------------------------------
function renderStart() {
  const solvedCount = Object.values(save.progress).filter(p => p.solved).length;
  document.getElementById('start-solved-count').textContent = solvedCount;
  let bestTier = '–';
  for (let i = LEVELS.length - 1; i >= 0; i--) {
    if (save.progress[LEVELS[i].id] && save.progress[LEVELS[i].id].solved) { bestTier = LEVELS[i].tier; break; }
  }
  document.getElementById('start-best-tier').textContent = bestTier;
}
document.getElementById('btn-continue').addEventListener('click', () => {
  const target = save.lastPlayedLevel && LEVELS.find(l => l.id === save.lastPlayedLevel) ? save.lastPlayedLevel : 1;
  startLevel(target);
});
document.getElementById('btn-levels').addEventListener('click', () => navigate('screen-levels'));
document.getElementById('btn-tutorial').addEventListener('click', () => navigate('screen-tutorial'));
document.getElementById('btn-stats').addEventListener('click', () => navigate('screen-stats'));

// ---------------------------------------------------------------------------
// Statistik
// ---------------------------------------------------------------------------
function renderStats() {
  document.getElementById('stat-solved').textContent = save.stats.totalSolved + ' / 200';
  document.getElementById('stat-time').textContent = Math.round(save.stats.totalTimeSec / 60) + ' Min.';
  document.getElementById('stat-mistakes').textContent = save.stats.totalMistakes;
  document.getElementById('stat-hints').textContent = save.stats.totalHintsUsed;

  const root = document.getElementById('tier-progress-list');
  root.innerHTML = '';
  let i = 0;
  while (i < LEVELS.length) {
    const tier = LEVELS[i].tier;
    const group = [];
    while (i < LEVELS.length && LEVELS[i].tier === tier) { group.push(LEVELS[i]); i++; }
    const solved = group.filter(l => save.progress[l.id] && save.progress[l.id].solved).length;
    const pct = Math.round((solved / group.length) * 100);
    const row = document.createElement('div');
    row.className = 'tier-progress-row';
    row.innerHTML = `<span style="width:120px;">${tier}</span><div class="bar"><span style="width:${pct}%"></span></div><span class="count">${solved}/${group.length}</span>`;
    root.appendChild(row);
  }
}
document.getElementById('btn-reset-progress').addEventListener('click', () => {
  if (!confirm('Wirklich den gesamten Fortschritt löschen? Das kann nicht rückgängig gemacht werden.')) return;
  save = defaultSave();
  persist();
  renderStats();
  toast('Fortschritt zurückgesetzt.');
});

// ---------------------------------------------------------------------------
// Tutorial (nutzt Level 1 als sicher verifiziertes Mini-Beispiel)
// ---------------------------------------------------------------------------
var T = null;
function initTutorial() {
  const lvl = LEVELS.find(l => l.id === 1);
  if (!lvl) return;
  T = { level: lvl, n: lvl.size, state: Array.from({ length: lvl.size }, () => new Array(lvl.size).fill(0)), cellEls: null };
  T.cellEls = buildBoardSkeleton(document.getElementById('tutorial-board'), T.n);
  document.getElementById('tutorial-board').addEventListener('click', onTutorialClick);
  renderTutorial();
}
function onTutorialClick(e) {
  const cellEl = e.target.closest('.cell');
  if (!cellEl || !T) return;
  const r = +cellEl.dataset.r, c = +cellEl.dataset.c;
  T.state[r][c] = (T.state[r][c] + 1) % 3;
  renderTutorial();
}
function renderTutorial() {
  const { conflictSet, catCount } = findConflicts(T.n, T.level.regions, T.state);
  paintBoard(T.cellEls, T.n, T.level.regions, T.state, conflictSet);
  const statusEl = document.getElementById('tutorial-status');
  const doneBtn = document.getElementById('btn-tutorial-done');
  if (catCount === T.n && conflictSet.size === 0) {
    statusEl.textContent = 'Genau richtig – so funktioniert PfotenLogik! 🐾';
    doneBtn.disabled = false;
  } else if (conflictSet.size > 0) {
    statusEl.textContent = 'Da stehen sich zwei Katzen im Weg – schau dir die rote Markierung an.';
    doneBtn.disabled = true;
  } else {
    statusEl.textContent = `Noch ${T.n - catCount} von ${T.n} Katzen zu setzen.`;
    doneBtn.disabled = true;
  }
}
document.getElementById('btn-tutorial-done').addEventListener('click', () => {
  save.tutorialDone = true; persist();
  navigate('screen-start');
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function boot() {
  if (!LEVELS.length) {
    toast('Level-Daten konnten nicht geladen werden.');
    return;
  }
  initTutorial();
  renderStart();
  navigate(save.tutorialDone ? 'screen-start' : 'screen-tutorial');

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('service-worker.js').catch(() => {});
  }
}
document.addEventListener('DOMContentLoaded', boot);
