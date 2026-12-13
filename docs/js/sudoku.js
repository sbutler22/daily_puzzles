// Sudoku, with difficulty that rises through the week.
(() => {
  const LEVEL_BY_DAY = ["hard", "easy", "easy", "medium", "medium", "hard", "hard"]; // Sun..Sat
  const NAMES = { easy: "Easy", medium: "Medium", hard: "Hard" };

  function levelFor(seed) {
    const key = /^\d{4}-\d{2}-\d{2}$/.test(seed) ? seed : Daily.todayKey();
    const [y, m, d] = key.split("-").map(Number);
    return LEVEL_BY_DAY[new Date(y, m - 1, d).getDay()];
  }

  function makePuzzle(seed) {
    const level = levelFor(seed);
    const p = SudokuGen.generate(Daily.rng("sudoku", seed), level);
    const groups = [];
    for (let k = 0; k < 9; k++) {
      groups.push([...Array(81).keys()].filter((i) => SudokuGen.ROW[i] === k));
      groups.push([...Array(81).keys()].filter((i) => SudokuGen.COL[i] === k));
      groups.push([...Array(81).keys()].filter((i) => SudokuGen.BOX[i] === k));
    }
    return {
      n: 9, solution: p.solution, givens: p.puzzle,
      region: SudokuGen.BOX.slice(), cageLabel: {}, groups,
      label: NAMES[level],
    };
  }

  const game = GridGame.create({
    id: "sudoku",
    name: "Sudoku",
    makePuzzle,
    helpHTML: `<h2>How to play Sudoku</h2>
      <p>Fill every empty square with a number from <strong>1 to 9</strong> so that each
      <strong>row</strong>, each <strong>column</strong> and each <strong>3×3 box</strong>
      has every number exactly once.</p>
      <p><strong>Typing:</strong> click a square, then type a number or use the buttons.
      Turn on <strong>Notes</strong> to pencil in small possibilities. When you place a number,
      it's erased from the notes in that row, column and box for you.</p>
      <p>Repeated numbers turn red. <strong>Check</strong> shows any squares that are wrong, and
      <strong>Hint</strong> fills one in.</p>
      <p>Easy on Monday and Tuesday, medium midweek, hard from Friday through Sunday.</p>`,
  });
  Shell.start(game);
})();
