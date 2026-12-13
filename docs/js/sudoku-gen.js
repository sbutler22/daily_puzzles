// Sudoku generator: a random full grid, then clues removed while the puzzle keeps one solution.
// Easy and medium puzzles are also checked to be solvable with "singles" logic only.
const SudokuGen = (() => {
  const N = 9;
  const ALL = 0x3fe; // bits 1..9
  const ROW = [], COL = [], BOX = [], PEERS = [];
  for (let i = 0; i < 81; i++) {
    ROW[i] = Math.floor(i / 9); COL[i] = i % 9;
    BOX[i] = Math.floor(ROW[i] / 3) * 3 + Math.floor(COL[i] / 3);
  }
  const UNITS = [];
  for (let k = 0; k < 9; k++) {
    UNITS.push([...Array(81).keys()].filter((i) => ROW[i] === k));
    UNITS.push([...Array(81).keys()].filter((i) => COL[i] === k));
    UNITS.push([...Array(81).keys()].filter((i) => BOX[i] === k));
  }
  for (let i = 0; i < 81; i++) {
    PEERS[i] = [...Array(81).keys()].filter((j) => j !== i && (ROW[i] === ROW[j] || COL[i] === COL[j] || BOX[i] === BOX[j]));
  }
  const bitCount = (x) => { let c = 0; while (x) { x &= x - 1; c++; } return c; };

  function candidates(grid, i) {
    let used = 0;
    for (const j of PEERS[i]) if (grid[j]) used |= 1 << grid[j];
    return ALL & ~used;
  }

  // Count solutions up to `limit` (backtracking, most-constrained cell first).
  function countSolutions(grid, limit = 2, rand = null, out = null) {
    const g = grid.slice();
    let count = 0;
    function solve() {
      let best = -1, bestMask = 0, bestN = 10;
      for (let i = 0; i < 81; i++) {
        if (g[i]) continue;
        const m = candidates(g, i);
        const n = bitCount(m);
        if (n === 0) return false;
        if (n < bestN) { bestN = n; best = i; bestMask = m; if (n === 1) break; }
      }
      if (best < 0) {
        count++;
        if (out && !out.length) out.push(...g);
        return count >= limit;
      }
      const digits = [];
      for (let d = 1; d <= 9; d++) if (bestMask & (1 << d)) digits.push(d);
      if (rand) Daily.shuffle(digits, rand);
      for (const d of digits) {
        g[best] = d;
        if (solve()) return true;
      }
      g[best] = 0;
      return false;
    }
    solve();
    return count;
  }

  // Solve using only naked singles and hidden singles. Returns true if that's enough.
  function solvableBySingles(grid) {
    const g = grid.slice();
    let progress = true;
    while (progress) {
      progress = false;
      for (let i = 0; i < 81; i++) {
        if (g[i]) continue;
        const m = candidates(g, i);
        if (bitCount(m) === 1) { g[i] = Math.log2(m); progress = true; }
      }
      for (const unit of UNITS) {
        for (let d = 1; d <= 9; d++) {
          let spot = -1, n = 0, placed = false;
          for (const i of unit) {
            if (g[i] === d) { placed = true; break; }
            if (!g[i] && candidates(g, i) & (1 << d)) { spot = i; n++; }
          }
          if (!placed && n === 1) { g[spot] = d; progress = true; }
        }
      }
    }
    return g.every((v) => v);
  }

  const LEVELS = {
    easy: { target: 38, singles: true },
    medium: { target: 30, singles: true },
    hard: { target: 24, singles: false },
  };

  function generate(rand, level = "medium") {
    const { target, singles } = LEVELS[level];
    const solution = [];
    countSolutions(new Array(81).fill(0), 1, rand, solution);
    const puzzle = solution.slice();
    const order = Daily.shuffle([...Array(41).keys()], rand); // pairs (i, 80-i) for a symmetric look
    let clues = 81;
    for (const i of order) {
      if (clues <= target) break;
      const j = 80 - i;
      const a = puzzle[i], b = puzzle[j];
      puzzle[i] = 0; puzzle[j] = 0;
      const ok = countSolutions(puzzle, 2) === 1 && (!singles || solvableBySingles(puzzle));
      if (ok) clues -= i === j ? 1 : 2;
      else { puzzle[i] = a; puzzle[j] = b; }
    }
    return { puzzle, solution, clues, level };
  }

  return { generate, countSolutions, solvableBySingles, ROW, COL, BOX };
})();
if (typeof module !== "undefined") module.exports = SudokuGen;
