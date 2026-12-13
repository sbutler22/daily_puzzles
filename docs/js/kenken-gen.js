// KenKen generator: random Latin square, random cages with operations,
// kept only when the puzzle has exactly one solution.
const KenKenGen = (() => {
  const bitCount = (x) => { let c = 0; while (x) { x &= x - 1; c++; } return c; };

  function latinSquare(n, rand) {
    const rows = Daily.shuffle([...Array(n).keys()], rand);
    const cols = Daily.shuffle([...Array(n).keys()], rand);
    const syms = Daily.shuffle([...Array(n).keys()].map((x) => x + 1), rand);
    const g = new Array(n * n);
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) g[r * n + c] = syms[(rows[r] + cols[c]) % n];
    return g;
  }

  // Split the grid into connected cages of 1–4 cells.
  function makeCages(n, rand, sizeWeights) {
    const owner = new Array(n * n).fill(-1);
    const cages = [];
    const order = Daily.shuffle([...Array(n * n).keys()], rand);
    const pickSize = () => {
      let x = rand() * sizeWeights.reduce((a, b) => a + b, 0);
      for (let k = 0; k < sizeWeights.length; k++) { x -= sizeWeights[k]; if (x < 0) return k + 1; }
      return 2;
    };
    const nbrs = (i) => {
      const r = Math.floor(i / n), c = i % n, out = [];
      if (r > 0) out.push(i - n); if (r < n - 1) out.push(i + n);
      if (c > 0) out.push(i - 1); if (c < n - 1) out.push(i + 1);
      return out;
    };
    for (const start of order) {
      if (owner[start] >= 0) continue;
      const id = cages.length;
      const cells = [start];
      owner[start] = id;
      const want = pickSize();
      while (cells.length < want) {
        const frontier = [];
        cells.forEach((c) => nbrs(c).forEach((x) => { if (owner[x] < 0 && !frontier.includes(x)) frontier.push(x); }));
        if (!frontier.length) break;
        const next = frontier[Math.floor(rand() * frontier.length)];
        owner[next] = id;
        cells.push(next);
      }
      cages.push({ cells });
    }
    // Merge stray single cells into a neighbor cage, so few cells are simply given away.
    const singles = cages.filter((c) => c.cells.length === 1);
    const maxSingles = Math.max(1, Math.floor(n / 3));
    for (const cg of Daily.shuffle(singles, rand).slice(maxSingles)) {
      if (cg.cells.length !== 1) continue;
      const cell = cg.cells[0];
      const options = nbrs(cell).map((x) => owner[x]).filter((o) => o !== owner[cell] && cages[o].cells.length < 4);
      if (!options.length) continue;
      const target = options[Math.floor(rand() * options.length)];
      cages[target].cells.push(cell);
      cg.cells = [];
      owner[cell] = target;
    }
    const kept = cages.filter((c) => c.cells.length);
    kept.forEach((c, i) => c.cells.forEach((x) => { owner[x] = i; }));
    return { cages: kept, owner };
  }

  function chooseOp(vals, rand) {
    if (vals.length === 1) return { op: "", target: vals[0] };
    if (vals.length === 2) {
      const [a, b] = [Math.max(...vals), Math.min(...vals)];
      const r = rand();
      if (a % b === 0 && r < 0.4) return { op: "÷", target: a / b };
      if (r < 0.7) return { op: "−", target: a - b };
      return r < 0.85 ? { op: "+", target: a + b } : { op: "×", target: a * b };
    }
    const prod = vals.reduce((x, y) => x * y, 1);
    if (rand() < 0.45 && prod <= 720) return { op: "×", target: prod };
    return { op: "+", target: vals.reduce((x, y) => x + y, 0) };
  }

  function fits(op, target, vals) {
    switch (op) {
      case "": return vals[0] === target;
      case "+": return vals.reduce((a, b) => a + b, 0) === target;
      case "×": return vals.reduce((a, b) => a * b, 1) === target;
      case "−": return Math.abs(vals[0] - vals[1]) === target;
      case "÷": return Math.max(...vals) / Math.min(...vals) === target;
    }
    return false;
  }

  // All value tuples for a cage that satisfy its math and don't repeat within a row/column.
  function cageTuples(n, cage) {
    const cells = cage.cells, k = cells.length, out = [];
    const vals = new Array(k);
    (function rec(i) {
      if (i === k) { if (fits(cage.op, cage.target, vals)) out.push(vals.slice()); return; }
      for (let v = 1; v <= n; v++) {
        let ok = true;
        for (let j = 0; j < i; j++) {
          const a = cells[i], b = cells[j];
          if (vals[j] === v && (Math.floor(a / n) === Math.floor(b / n) || a % n === b % n)) { ok = false; break; }
        }
        if (!ok) continue;
        vals[i] = v;
        rec(i + 1);
      }
    })(0);
    return out;
  }

  // Count solutions (up to `limit`) with constraint propagation + backtracking.
  function countSolutions(n, cages, owner, limit = 2) {
    const full = ((1 << n) - 1) << 1;
    const tuples = cages.map((c) => cageTuples(n, c));
    let count = 0;

    function propagate(dom) {
      let changed = true;
      while (changed) {
        changed = false;
        // cage consistency
        for (let ci = 0; ci < cages.length; ci++) {
          const cells = cages[ci].cells;
          const allowed = new Array(cells.length).fill(0);
          let any = false;
          for (const t of tuples[ci]) {
            let ok = true;
            for (let j = 0; j < cells.length; j++) if (!(dom[cells[j]] & (1 << t[j]))) { ok = false; break; }
            if (!ok) continue;
            any = true;
            for (let j = 0; j < cells.length; j++) allowed[j] |= 1 << t[j];
          }
          if (!any) return false;
          for (let j = 0; j < cells.length; j++) {
            const nd = dom[cells[j]] & allowed[j];
            if (nd !== dom[cells[j]]) { dom[cells[j]] = nd; changed = true; }
          }
        }
        // rows and columns: singles eliminate from peers; hidden singles
        for (let line = 0; line < 2 * n; line++) {
          const cells = [];
          for (let k = 0; k < n; k++) cells.push(line < n ? line * n + k : k * n + (line - n));
          for (const c of cells) {
            if (bitCount(dom[c]) === 1) {
              for (const o of cells) {
                if (o !== c && dom[o] & dom[c]) { dom[o] &= ~dom[c]; changed = true; if (!dom[o]) return false; }
              }
            }
          }
          for (let v = 1; v <= n; v++) {
            let spot = -1, cnt = 0;
            for (const c of cells) if (dom[c] & (1 << v)) { spot = c; cnt++; }
            if (cnt === 0) return false;
            if (cnt === 1 && dom[spot] !== 1 << v) { dom[spot] = 1 << v; changed = true; }
          }
        }
      }
      return true;
    }

    function search(dom) {
      if (!propagate(dom)) return false;
      let best = -1, bestN = 99;
      for (let i = 0; i < n * n; i++) {
        const k = bitCount(dom[i]);
        if (k > 1 && k < bestN) { bestN = k; best = i; }
      }
      if (best < 0) { count++; return count >= limit; }
      for (let v = 1; v <= n; v++) {
        if (!(dom[best] & (1 << v))) continue;
        const d2 = dom.slice();
        d2[best] = 1 << v;
        if (search(d2)) return true;
      }
      return false;
    }
    search(new Array(n * n).fill(full));
    return count;
  }

  const WEIGHTS = {
    4: [1, 5, 3, 0.5],
    5: [1, 5, 3.5, 1],
    6: [1, 4.5, 4, 1.5],
    7: [1, 4, 4, 2],
  };

  function generate(n, rand) {
    for (let attempt = 0; attempt < 400; attempt++) {
      const solution = latinSquare(n, rand);
      const { cages, owner } = makeCages(n, rand, WEIGHTS[n] || WEIGHTS[6]);
      cages.forEach((cg) => Object.assign(cg, chooseOp(cg.cells.map((i) => solution[i]), rand)));
      if (countSolutions(n, cages, owner, 2) === 1) {
        cages.forEach((cg) => { cg.cells.sort((a, b) => a - b); });
        return { n, solution, cages, owner, attempts: attempt + 1 };
      }
    }
    throw new Error("Could not make a KenKen puzzle");
  }

  return { generate, countSolutions, fits };
})();
if (typeof module !== "undefined") module.exports = KenKenGen;
