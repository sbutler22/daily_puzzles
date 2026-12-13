// KenKen: fill the grid so each row and column has every number once,
// and each outlined cage makes its target with its operation.
(() => {
  // Size by day of the week: gentle on Monday, biggest on the weekend.
  const SIZE_BY_DAY = [7, 4, 5, 5, 6, 6, 7]; // Sun..Sat
  const NAMES = { 4: "Easy", 5: "Medium", 6: "Hard", 7: "Expert" };

  function sizeFor(seed) {
    const key = /^\d{4}-\d{2}-\d{2}$/.test(seed) ? seed : Daily.todayKey();
    const [y, m, d] = key.split("-").map(Number);
    return SIZE_BY_DAY[new Date(y, m - 1, d).getDay()];
  }

  function makePuzzle(seed) {
    const n = sizeFor(seed);
    const p = KenKenGen.generate(n, Daily.rng("kenken", seed));
    const cageLabel = {};
    p.cages.forEach((c) => { cageLabel[c.cells[0]] = `${c.target}${c.op}`; });
    const groups = [];
    for (let k = 0; k < n; k++) {
      groups.push([...Array(n).keys()].map((j) => k * n + j));
      groups.push([...Array(n).keys()].map((j) => j * n + k));
    }
    return {
      n, solution: p.solution, givens: new Array(n * n).fill(0),
      region: p.owner, cageLabel, groups, cages: p.cages,
      label: `${NAMES[n]} · ${n}×${n}`,
    };
  }

  // A finished cage whose numbers don't make its target gets a red label.
  function badCells(puz, vals) {
    const bad = new Set();
    puz.cages.forEach((c) => {
      const v = c.cells.map((i) => vals[i]);
      if (v.every(Boolean) && !KenKenGen.fits(c.op, c.target, v)) bad.add(c.cells[0]);
    });
    return bad;
  }

  const game = GridGame.create({
    id: "kenken",
    name: "KenKen",
    makePuzzle,
    badCells,
    helpHTML: `<h2>How to play KenKen</h2>
      <p>Fill the grid with the numbers <strong>1 up to the grid size</strong> (1–4 on a 4×4, and so on).</p>
      <p>• Each number appears <strong>once in every row and every column</strong>.<br>
      • The numbers in each outlined cage must make the <strong>target in the corner</strong> using its operation:
      add (+), subtract (−), multiply (×) or divide (÷). For − and ÷ the order doesn't matter.<br>
      • A cage with no sign is just that number.<br>
      • Numbers can repeat inside a cage, as long as they're not in the same row or column.</p>
      <p><strong>Typing:</strong> click a square, then type a number or use the buttons. Turn on
      <strong>Notes</strong> to pencil in small possibilities. <strong>Check</strong> shows any mistakes.</p>
      <p>Puzzles grow through the week: 4×4 on Monday up to 7×7 on the weekend.</p>`,
  });
  Shell.start(game);
})();
