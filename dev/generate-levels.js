'use strict';
/**
 * PfotenLogik – Level-Generator (v2: Voronoi-Wachstum + gezielte Reparatur)
 * ------------------------------------------------------------------------
 * Erzeugt N x N Regionen-Logikrätsel (Genre: "Queens"-Variante):
 *  - genau 1 Katze pro Zeile / Spalte / farbiger Region
 *  - keine zwei Katzen diagonal benachbart (King-Move)
 *
 * Strategie:
 *  1) Regionen wachsen per gewichtetem Multi-Source-Dijkstra von N Saatpunkten
 *     aus (= "verrauschtes Voronoi-Diagramm"). Das ergibt von Natur aus
 *     kompakte, zusammenhängende Territorien, die meist schon eindeutig
 *     lösbar sind.
 *  2) Falls mehrere Lösungen existieren: gezielte Reparatur. Es werden genau
 *     die Grenzzellen verändert, die die Mehrdeutigkeit verursachen
 *     (Differenz zwischen zwei gefundenen Lösungen), bis Eindeutigkeit
 *     erreicht ist oder das Budget ausläuft (-> neuer Versuch mit neuen
 *     Saatpunkten).
 *  3) Nur Level, die zusätzlich ein reiner Logik-Solver (kein Raten, nur
 *     Ausschlussverfahren + Widerspruchsbeweis) vollständig löst, werden
 *     übernommen. Damit ist programmatisch sichergestellt, dass jedes
 *     ausgelieferte Level rein durch Deduktion lösbar ist.
 *
 * Output: ../assets/levels.json
 */

const fs = require('fs');
const path = require('path');

// ---------- Deterministischer PRNG (mulberry32) ----------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function randInt(rng, n) { return Math.floor(rng() * n); }
function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const NEI4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const NEI_DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

// ---------- Regionen via verrauschtes Voronoi (Multi-Source Dijkstra) ----------
function generateRegionsVoronoi(n, seeds, rng, jitter) {
  const dist = Array.from({ length: n }, () => new Array(n).fill(Infinity));
  const owner = Array.from({ length: n }, () => new Array(n).fill(-1));
  const visited = Array.from({ length: n }, () => new Array(n).fill(false));
  seeds.forEach((s, id) => { dist[s.r][s.c] = 0; owner[s.r][s.c] = id; });

  const total = n * n;
  for (let step = 0; step < total; step++) {
    let br = -1, bc = -1, bd = Infinity;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (!visited[r][c] && dist[r][c] < bd) { bd = dist[r][c]; br = r; bc = c; }
    }
    if (br === -1) return null; // unzusammenhängend -> sollte nicht passieren
    visited[br][bc] = true;
    for (const [dr, dc] of NEI4) {
      const nr = br + dr, nc = bc + dc;
      if (nr < 0 || nr >= n || nc < 0 || nc >= n || visited[nr][nc]) continue;
      const nd = dist[br][bc] + 1 + rng() * jitter;
      if (nd < dist[nr][nc]) { dist[nr][nc] = nd; owner[nr][nc] = owner[br][bc]; }
    }
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (owner[r][c] === -1) return null;
  return owner;
}

function regionConnected(n, regionOf, id) {
  let start = null;
  const cells = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (regionOf[r][c] === id) { cells.push([r, c]); if (!start) start = [r, c]; }
  if (cells.length === 0) return false;
  const seen = new Set([start[0] + ',' + start[1]]);
  const stack = [start];
  while (stack.length) {
    const [r, c] = stack.pop();
    for (const [dr, dc] of NEI4) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
      if (regionOf[nr][nc] !== id) continue;
      const key = nr + ',' + nc;
      if (!seen.has(key)) { seen.add(key); stack.push([nr, nc]); }
    }
  }
  return seen.size === cells.length;
}

// ---------- Lösungen zählen/finden (Backtracking mit Knoten-Budget) ----------
function findSolutions(n, regionOf, limit, nodeBudget) {
  const colUsed = new Array(n).fill(false);
  const regionUsed = new Array(n).fill(false);
  const placedCol = new Array(n).fill(-1);
  const solutions = [];
  let nodes = 0, aborted = false;

  function backtrack(row) {
    if (solutions.length >= limit || aborted) return;
    if (++nodes > nodeBudget) { aborted = true; return; }
    if (row === n) { solutions.push(placedCol.slice()); return; }
    for (let c = 0; c < n; c++) {
      if (colUsed[c]) continue;
      const id = regionOf[row][c];
      if (regionUsed[id]) continue;
      if (row > 0 && Math.abs(c - placedCol[row - 1]) === 1) continue;
      colUsed[c] = true; regionUsed[id] = true; placedCol[row] = c;
      backtrack(row + 1);
      colUsed[c] = false; regionUsed[id] = false;
      if (solutions.length >= limit || aborted) return;
    }
  }
  backtrack(0);
  return { solutions, aborted };
}

// ---------- Gezielte Reparatur: Mehrdeutigkeit beseitigen ----------
function repairToUnique(n, regionOf, rng, maxIters, nodeBudget) {
  for (let iter = 0; iter < maxIters; iter++) {
    const { solutions, aborted } = findSolutions(n, regionOf, 2, nodeBudget);
    if (aborted) return { ok: false, reason: 'budget' };
    if (solutions.length === 0) return { ok: false, reason: 'none' };
    if (solutions.length === 1) return { ok: true, solution: solutions[0] };

    const [solA, solB] = solutions;
    // Kandidatenzellen: alle Zellen, an denen sich solA und solB unterscheiden
    const candidates = [];
    for (let r = 0; r < n; r++) {
      if (solA[r] !== solB[r]) {
        candidates.push([r, solA[r]]);
        candidates.push([r, solB[r]]);
      }
    }
    const order = shuffle(candidates, rng);
    let applied = false;
    for (const [r, c] of order) {
      const oldId = regionOf[r][c];
      // Nachbarregionen sammeln
      const neighborIds = new Set();
      for (const [dr, dc] of NEI4) {
        const nr = r + dr, nc = c + dc;
        if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
        if (regionOf[nr][nc] !== oldId) neighborIds.add(regionOf[nr][nc]);
      }
      for (const newId of shuffle([...neighborIds], rng)) {
        regionOf[r][c] = newId;
        const okConn = regionConnected(n, regionOf, oldId) && regionConnected(n, regionOf, newId);
        if (!okConn) { regionOf[r][c] = oldId; continue; }
        const check = findSolutions(n, regionOf, 2, nodeBudget);
        if (check.aborted) { regionOf[r][c] = oldId; continue; }
        if (check.solutions.length < 2 || (check.solutions.length === 2 && (check.solutions[0].join() !== solA.join() || check.solutions[1].join() !== solB.join()))) {
          // Fortschritt: weniger Lösungen ODER zumindest eine andere Lösungsmenge (Suche bewegt sich)
          applied = true;
          break;
        }
        regionOf[r][c] = oldId;
      }
      if (applied) break;
    }
    if (!applied) return { ok: false, reason: 'stuck' };
  }
  return { ok: false, reason: 'maxIters' };
}

// ---------- Reiner Logik-Solver mit Schritt-Protokoll (für Hints + Validierung) ----------
function solveWithLogic(n, regionOf) {
  const cand = Array.from({ length: n }, () => new Array(n).fill(true));
  const rowSolved = new Array(n).fill(false);
  const colSolved = new Array(n).fill(false);
  const regionSolved = new Array(n).fill(false);
  const placedSet = new Set();
  const placed = [];
  let placedCount = 0;

  const regionCells = Array.from({ length: n }, (_, id) => {
    const out = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (regionOf[r][c] === id) out.push([r, c]);
    return out;
  });

  function place(row, col, technique) {
    const id = regionOf[row][col];
    for (let c = 0; c < n; c++) cand[row][c] = false;
    for (let r = 0; r < n; r++) cand[r][col] = false;
    for (const [r, c] of regionCells[id]) cand[r][c] = false;
    for (const [dr, dc] of NEI_DIAG) {
      const nr = row + dr, nc = col + dc;
      if (nr >= 0 && nr < n && nc >= 0 && nc < n) cand[nr][nc] = false;
    }
    cand[row][col] = true;
    rowSolved[row] = true; colSolved[col] = true; regionSolved[id] = true;
    placedSet.add(row + ',' + col);
    placed.push({ row, col, regionId: id, technique });
    placedCount++;
  }
  const isPlacedCell = (r, c) => placedSet.has(r + ',' + c);
  const candCellsRow = r => { const o = []; for (let c = 0; c < n; c++) if (cand[r][c] && !isPlacedCell(r, c)) o.push([r, c]); return o; };
  const candCellsCol = c => { const o = []; for (let r = 0; r < n; r++) if (cand[r][c] && !isPlacedCell(r, c)) o.push([r, c]); return o; };
  const candCellsRegion = id => regionCells[id].filter(([r, c]) => cand[r][c] && !isPlacedCell(r, c));

  function runDeterministicPass() {
    let progress = false;
    for (let id = 0; id < n; id++) {
      if (regionSolved[id]) continue;
      const cells = candCellsRegion(id);
      if (cells.length === 1) { place(cells[0][0], cells[0][1], 'region-single'); progress = true; }
    }
    for (let r = 0; r < n; r++) {
      if (rowSolved[r]) continue;
      const cells = candCellsRow(r);
      if (cells.length === 1) { place(cells[0][0], cells[0][1], 'row-single'); progress = true; }
    }
    for (let c = 0; c < n; c++) {
      if (colSolved[c]) continue;
      const cells = candCellsCol(c);
      if (cells.length === 1) { place(cells[0][0], cells[0][1], 'col-single'); progress = true; }
    }
    if (progress) return true;

    for (let id = 0; id < n; id++) {
      if (regionSolved[id]) continue;
      const cells = candCellsRegion(id);
      if (cells.length === 0) continue;
      const rows = new Set(cells.map(([r]) => r));
      if (rows.size === 1) {
        const r = [...rows][0];
        for (let c = 0; c < n; c++) if (regionOf[r][c] !== id && cand[r][c] && !isPlacedCell(r, c)) { cand[r][c] = false; progress = true; }
      }
      const cols = new Set(cells.map(([, c]) => c));
      if (cols.size === 1) {
        const c = [...cols][0];
        for (let r = 0; r < n; r++) if (regionOf[r][c] !== id && cand[r][c] && !isPlacedCell(r, c)) { cand[r][c] = false; progress = true; }
      }
    }
    if (progress) return true;

    for (let r = 0; r < n; r++) {
      if (rowSolved[r]) continue;
      const cells = candCellsRow(r);
      if (cells.length === 0) continue;
      const ids = new Set(cells.map(([rr, cc]) => regionOf[rr][cc]));
      if (ids.size === 1) {
        const id = [...ids][0];
        for (const [rr, cc] of regionCells[id]) if (rr !== r && cand[rr][cc] && !isPlacedCell(rr, cc)) { cand[rr][cc] = false; progress = true; }
      }
    }
    for (let c = 0; c < n; c++) {
      if (colSolved[c]) continue;
      const cells = candCellsCol(c);
      if (cells.length === 0) continue;
      const ids = new Set(cells.map(([rr, cc]) => regionOf[rr][cc]));
      if (ids.size === 1) {
        const id = [...ids][0];
        for (const [rr, cc] of regionCells[id]) if (cc !== c && cand[rr][cc] && !isPlacedCell(rr, cc)) { cand[rr][cc] = false; progress = true; }
      }
    }
    return progress;
  }

  function snapshot() { return { cand: cand.map(r => r.slice()), rowSolved: rowSolved.slice(), colSolved: colSolved.slice(), regionSolved: regionSolved.slice(), placedCount, placedLen: placed.length, placedSet: new Set(placedSet) }; }
  function restore(s) {
    for (let r = 0; r < n; r++) cand[r] = s.cand[r].slice();
    for (let i = 0; i < n; i++) { rowSolved[i] = s.rowSolved[i]; colSolved[i] = s.colSolved[i]; regionSolved[i] = s.regionSolved[i]; }
    placedCount = s.placedCount; placed.length = s.placedLen; placedSet.clear(); for (const v of s.placedSet) placedSet.add(v);
  }
  function hasContradiction() {
    for (let id = 0; id < n; id++) if (!regionSolved[id] && candCellsRegion(id).length === 0) return true;
    for (let r = 0; r < n; r++) if (!rowSolved[r] && candCellsRow(r).length === 0) return true;
    for (let c = 0; c < n; c++) if (!colSolved[c] && candCellsCol(c).length === 0) return true;
    return false;
  }

  let advancedSteps = 0, safety = 0;
  while (placedCount < n && safety < 400) {
    safety++;
    let det = true;
    while (det) { det = runDeterministicPass(); if (placedCount === n) break; }
    if (placedCount === n) break;

    let madeMove = false;
    outer:
    for (let r = 0; r < n; r++) {
      if (rowSolved[r]) continue;
      for (const [rr, cc] of candCellsRow(r)) {
        const snap = snapshot();
        place(rr, cc, 'hypothesis');
        let p = true; while (p) { p = runDeterministicPass(); if (placedCount === n) break; }
        const contradiction = placedCount < n ? hasContradiction() : false;
        restore(snap);
        if (contradiction) { cand[rr][cc] = false; advancedSteps++; madeMove = true; break outer; }
      }
    }
    if (!madeMove) break;
  }

  const solvedFully = placedCount === n;
  const advancedTechCount = placed.filter(p => p.technique !== 'region-single' && p.technique !== 'row-single' && p.technique !== 'col-single').length + advancedSteps;
  return { solvedFully, steps: placed, advancedTechCount, totalSteps: placed.length };
}

// ---------- Levelplan: Größenbänder über 200 Level ----------
const BANDS = [
  { size: 4, count: 10 }, { size: 5, count: 15 }, { size: 6, count: 20 },
  { size: 7, count: 25 }, { size: 8, count: 30 }, { size: 9, count: 40 }, { size: 10, count: 60 },
];
const TIER_NAMES = { 4: 'Einsteiger', 5: 'Leicht', 6: 'Mittel', 7: 'Fortgeschritten', 8: 'Schwer', 9: 'Experte', 10: 'Meister' };

function buildLevelPlan() {
  const plan = []; let id = 1;
  for (const band of BANDS) for (let i = 0; i < band.count; i++) {
    plan.push({ id: id++, size: band.size, bandProgress: band.count === 1 ? 0 : i / (band.count - 1), tier: TIER_NAMES[band.size] });
  }
  return plan;
}

function generateLevel(spec, baseSeed) {
  const n = spec.size;
  const targetIrregularity = 0.15 + 0.5 * spec.bandProgress;
  const minAdvancedForHard = Math.round(spec.bandProgress * (n >= 8 ? 4 : 2));
  const nodeBudget = 60000 + n * 4000;

  let best = null;
  const OUTER_MAX = 80;
  for (let outer = 0; outer < OUTER_MAX; outer++) {
    const rng = mulberry32(baseSeed + outer * 7919 + n * 104729);
    const seeds = shuffle([...Array(n).keys()], rng).map((c, r) => ({ r, c, id: r }));
    const jitter = 0.6 + targetIrregularity * 3 + rng() * 0.4;
    const regionOf = generateRegionsVoronoi(n, seeds, rng, jitter);
    if (!regionOf) continue;

    const repaired = repairToUnique(n, regionOf, rng, 120, nodeBudget);
    if (!repaired.ok) continue;

    const logic = solveWithLogic(n, regionOf);
    if (!logic.solvedFully) continue;

    const diffGap = Math.abs(logic.advancedTechCount - minAdvancedForHard);
    if (!best || diffGap < best.diffGap) {
      best = { n, regionOf: regionOf.map(row => row.slice()), sol: repaired.solution, logic, diffGap, irregularity: targetIrregularity };
      if (diffGap === 0) break;
    }
  }
  return best;
}

function main() {
  const plan = buildLevelPlan();
  const levels = [];
  const warnings = [];
  const GLOBAL_SEED = 1337;
  const t0 = Date.now();

  for (const spec of plan) {
    const result = generateLevel(spec, GLOBAL_SEED * 1000 + spec.id * 31);
    if (!result) { warnings.push(`Level ${spec.id} (n=${spec.size}): kein gültiges Rätsel gefunden!`); continue; }
    levels.push({
      id: spec.id, tier: spec.tier, size: result.n,
      regions: result.regionOf, solution: result.sol,
      difficulty: { irregularity: Math.round(result.irregularity * 100) / 100, advancedTechCount: result.logic.advancedTechCount, totalSteps: result.logic.totalSteps },
      hints: result.logic.steps.map(s => ({ row: s.row, col: s.col, region: s.regionId, technique: s.technique })),
    });
    if (spec.id % 20 === 0) console.log(`... ${spec.id}/200 verarbeitet (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  }

  if (warnings.length) console.error('WARNUNGEN:\n' + warnings.join('\n'));

  const outPath = path.join(__dirname, '..', 'assets', 'levels.json');
  fs.writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), count: levels.length, levels }, null, 0));
  console.log(`\nOK: ${levels.length}/${plan.length} Level erzeugt -> ${outPath}  (${((Date.now() - t0) / 1000).toFixed(1)}s gesamt)`);

  const bySize = {};
  for (const l of levels) {
    bySize[l.size] = bySize[l.size] || { n: 0, advSum: 0 };
    bySize[l.size].n++; bySize[l.size].advSum += l.difficulty.advancedTechCount;
  }
  for (const size of Object.keys(bySize).sort((a, b) => a - b)) {
    const s = bySize[size];
    console.log(`Größe ${size}: ${s.n} Level | avg advancedSteps=${(s.advSum / s.n).toFixed(2)}`);
  }
}

main();
