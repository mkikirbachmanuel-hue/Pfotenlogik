'use strict';
const fs = require('fs');
const path = require('path');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'levels.json'), 'utf8'));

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

let errors = 0;
const seenIds = new Set();
let prevAdvByBand = {};

for (const lvl of data.levels) {
  const n = lvl.size;
  const tag = `Level ${lvl.id} (n=${n})`;

  if (seenIds.has(lvl.id)) { console.error(`${tag}: DOPPELTE ID!`); errors++; }
  seenIds.add(lvl.id);

  // Regionen-Struktur prüfen
  if (lvl.regions.length !== n || lvl.regions.some(row => row.length !== n)) {
    console.error(`${tag}: Regionen-Matrix hat falsche Dimension`); errors++; continue;
  }
  const counts = new Array(n).fill(0);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const id = lvl.regions[r][c];
    if (id < 0 || id >= n) { console.error(`${tag}: ungültige Region-ID ${id} bei (${r},${c})`); errors++; }
    else counts[id]++;
  }
  if (counts.some(c => c === 0)) { console.error(`${tag}: leere Region vorhanden`); errors++; }

  // Lösung prüfen: Permutation, region/zeile/spalte/diagonale
  const sol = lvl.solution;
  if (sol.length !== n) { console.error(`${tag}: Lösung falsche Länge`); errors++; continue; }
  const usedCols = new Set(sol);
  if (usedCols.size !== n) { console.error(`${tag}: Lösung ist keine Permutation`); errors++; }
  const usedRegions = new Set();
  for (let r = 0; r < n; r++) usedRegions.add(lvl.regions[r][sol[r]]);
  if (usedRegions.size !== n) { console.error(`${tag}: Lösung verletzt Regionen-Constraint`); errors++; }
  for (let r = 1; r < n; r++) {
    if (Math.abs(sol[r] - sol[r - 1]) === 1) { console.error(`${tag}: Lösung verletzt Diagonal-Regel (Zeile ${r})`); errors++; }
  }

  // Eindeutigkeit unabhängig re-verifizieren
  const { solutions, aborted } = findSolutions(n, lvl.regions, 2, 400000);
  if (aborted) { console.error(`${tag}: Knoten-Budget bei Eindeutigkeitsprüfung überschritten!`); errors++; }
  else if (solutions.length !== 1) { console.error(`${tag}: NICHT EINDEUTIG (${solutions.length} Lösungen gefunden)`); errors++; }
  else if (solutions[0].join(',') !== sol.join(',')) { console.error(`${tag}: gespeicherte Lösung stimmt nicht mit gefundener Lösung überein`); errors++; }

  // Hints: letzter Schritt muss vollständige Lösung ergeben
  if (lvl.hints.length === 0) { console.error(`${tag}: keine Hint-Schritte gespeichert`); errors++; }
  const hintCells = new Set(lvl.hints.map(h => h.row + ',' + h.col));
  for (let r = 0; r < n; r++) if (!hintCells.has(r + ',' + sol[r])) { console.error(`${tag}: Hint-Trace deckt Lösungszelle (${r},${sol[r]}) nicht ab`); errors++; }
}

console.log(`\nGeprüft: ${data.levels.length} Level, ${errors} Fehler gefunden.`);
if (data.levels.length !== 200) console.error(`ACHTUNG: nur ${data.levels.length}/200 Level vorhanden!`);
process.exit(errors > 0 ? 1 : 0);
