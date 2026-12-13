// "Was this deal winnable?" — a search over every possible line of play, run in a
// background worker so the page stays responsive.
//
// The solvers play with every card known (including face-down ones and the stock),
// so "winnable" means: some sequence of legal moves wins this deal.
// Results: "win" (found a way), "lose" (every possibility tried — no way to win),
// or "unknown" (gave up before finishing; too many possibilities to try them all).
//
// Message in:  { game: "spider" | "scorpion" | "fortythieves", deal, timeLimitMs }
// Message out: { result, nodes, ms }

const Solvers = (() => {
  // ---------- shared search ----------
  // 52-bit hash of a list of small integers (two 32-bit FNV-1a variants combined).
  function hashInts(ints) {
    let a = 0x811c9dc5, b = 0x01000193 ^ 0x9e3779b9;
    for (let i = 0; i < ints.length; i++) {
      const v = ints[i] + 1;
      a = Math.imul(a ^ v, 16777619);
      b = Math.imul(b ^ (v * 31 + 7), 2246822519);
      b ^= b >>> 15;
    }
    return (a >>> 0) * 2097152 + ((b >>> 0) & 0x1fffff);
  }

  // Depth-first search with a memory of positions already explored.
  // `rules` = { key(s), isWon(s), moves(s) -> [{ score, apply() -> newState }] }
  function search(start, rules, timeLimitMs, maxStates = 2500000) {
    const t0 = Date.now();
    const seen = new Set();
    let nodes = 0, gaveUp = false;
    const stack = [{ s: start, moves: null, i: 0 }];
    seen.add(rules.key(start));
    while (stack.length) {
      const top = stack[stack.length - 1];
      if (!top.moves) {
        if (rules.isWon(top.s)) return { result: "win", nodes, ms: Date.now() - t0 };
        top.moves = rules.moves(top.s).sort((x, y) => y.score - x.score);
      }
      if (top.i >= top.moves.length) { stack.pop(); continue; }
      const next = top.moves[top.i++].apply();
      nodes++;
      if ((nodes & 2047) === 0 && (Date.now() - t0 > timeLimitMs || seen.size > maxStates)) { gaveUp = true; break; }
      const k = rules.key(next);
      if (seen.has(k)) continue;
      seen.add(k);
      stack.push({ s: next, moves: null, i: 0 });
    }
    return { result: gaveUp ? "unknown" : "lose", nodes, ms: Date.now() - t0 };
  }

  // Depth-first, but always trying the child position that looks best first.
  function greedyDepthFirst(start, rules, timeLimitMs, maxStates = 2500000) {
    const wrapped = {
      key: rules.key, isWon: rules.isWon,
      moves(st) {
        return rules.moves(st).map((m) => {
          const next = m.apply();
          return { score: rules.evaluate(next) + m.score * 0.5, apply: () => next };
        });
      },
    };
    return search(start, wrapped, timeLimitMs, maxStates);
  }

  // Best-first search: always expand the most promising position seen so far
  // (rules.evaluate). Better than depth-first for games like Forty Thieves.
  function bestFirst(start, rules, timeLimitMs, maxStates = 1500000) {
    const t0 = Date.now();
    const seen = new Set([rules.key(start)]);
    const heap = [];
    let nodes = 0, counter = 0;
    const push = (s, pri) => {
      const item = { s, pri, n: counter++ };
      heap.push(item);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (better(heap[p], heap[i])) break;
        [heap[p], heap[i]] = [heap[i], heap[p]]; i = p;
      }
    };
    const better = (a, b) => a.pri > b.pri || (a.pri === b.pri && a.n > b.n);
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i;
          if (l < heap.length && better(heap[l], heap[m])) m = l;
          if (r < heap.length && better(heap[r], heap[m])) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
        }
      }
      return top;
    };
    push(start, rules.evaluate(start));
    while (heap.length) {
      const { s } = pop();
      if (rules.isWon(s)) return { result: "win", nodes, ms: Date.now() - t0 };
      for (const mv of rules.moves(s)) {
        const next = mv.apply();
        nodes++;
        const k = rules.key(next);
        if (seen.has(k)) continue;
        seen.add(k);
        push(next, rules.evaluate(next));
      }
      if ((nodes & 1023) < 40 && (Date.now() - t0 > timeLimitMs || seen.size > maxStates)) {
        return { result: "unknown", nodes, ms: Date.now() - t0 };
      }
    }
    return { result: "lose", nodes, ms: Date.now() - t0 };
  }

  // Cards are small integers: suit * 13 + (rank - 1).
  const rankOf = (v) => (v % 13) + 1;
  const suitOf = (v) => Math.floor(v / 13);

  // ---------- Spider (two suits) ----------
  // deal: { cols: [[v...]], down: [n...], stock: [[10 v's] per deal, in deal order] }
  function spider(deal, timeLimitMs) {
    const start = { cols: deal.cols, down: deal.down, dealt: 0, done: deal.done || 0 };
    const stock = deal.stock;

    function finishCol(cols, down, i) {
      // remove a completed K..A same-suit run from the end of column i, flip the new top
      const c = cols[i];
      let done = 0;
      if (c.length >= 13 && c.length - 13 >= down[i]) {
        const st = c.length - 13;
        let ok = rankOf(c[st]) === 13;
        for (let k = st; ok && k < c.length - 1; k++) {
          ok = suitOf(c[k]) === suitOf(c[k + 1]) && rankOf(c[k]) === rankOf(c[k + 1]) + 1;
        }
        if (ok) { cols[i] = c.slice(0, st); done = 1; }
      }
      if (down[i] > 0 && down[i] >= cols[i].length) down[i] = cols[i].length - 1;
      return done;
    }

    const rules = {
      key(s) {
        const ints = [s.dealt];
        for (let i = 0; i < 10; i++) { ints.push(99, s.down[i]); ints.push(...s.cols[i]); }
        return hashInts(ints);
      },
      isWon: (s) => s.done === 8,
      moves(s) {
        const out = [];
        let firstEmpty = -1;
        for (let i = 0; i < 10; i++) if (!s.cols[i].length) { firstEmpty = i; break; }
        for (let f = 0; f < 10; f++) {
          const col = s.cols[f];
          if (!col.length) continue;
          let r = col.length - 1;
          while (r > s.down[f] && suitOf(col[r - 1]) === suitOf(col[r]) && rankOf(col[r - 1]) === rankOf(col[r]) + 1) r--;
          for (let k = r; k < col.length; k++) {
            const card = col[k];
            const below = k > 0 ? col[k - 1] : -1;
            const belowUp = k > s.down[f];
            const sitsOnNext = k > 0 && belowUp && rankOf(below) === rankOf(card) + 1;
            for (let t = 0; t < 10; t++) {
              if (t === f) continue;
              const dest = s.cols[t];
              let score;
              if (!dest.length) {
                if (t !== firstEmpty || k === 0) continue;
                if (k > r) continue;
                score = -4 + (k === s.down[f] && s.down[f] > 0 ? 6 : 0);
              } else {
                const tt = dest[dest.length - 1];
                if (rankOf(tt) !== rankOf(card) + 1) continue;
                const same = suitOf(tt) === suitOf(card);
                if (sitsOnNext && !same) continue;      // sideways move, gains nothing
                if (k > r && !same) continue;           // don't split a suited run onto another suit
                score = (same ? 10 : 0) + (k === s.down[f] && s.down[f] > 0 ? 8 : 0) + (k === 0 ? 6 : 0);
              }
              score += (col.length - k) * 0.1;
              out.push({ score, apply: () => {
                const cols = s.cols.slice(), down = s.down.slice();
                cols[t] = s.cols[t].concat(col.slice(k));
                cols[f] = col.slice(0, k);
                let done = s.done;
                if (down[f] > 0 && down[f] >= cols[f].length) down[f] = cols[f].length - 1;
                done += finishCol(cols, down, t);
                return { cols, down, dealt: s.dealt, done };
              } });
            }
          }
        }
        const onTable = s.cols.reduce((n, c) => n + c.length, 0);
        if (s.dealt < stock.length && (firstEmpty < 0 || onTable < 10)) {
          out.push({ score: -20, apply: () => {
            const cols = s.cols.slice(), down = s.down.slice();
            const row = stock[s.dealt];
            let done = s.done;
            for (let i = 0; i < 10; i++) cols[i] = s.cols[i].concat([row[i]]);
            for (let i = 0; i < 10; i++) done += finishCol(cols, down, i);
            return { cols, down, dealt: s.dealt + 1, done };
          } });
        }
        return out;
      },
    };
    return search(start, rules, timeLimitMs);
  }

  // ---------- Scorpion ----------
  // deal: { cols: [[v...]] (7), down: [n...], stock: [v, v, v] }
  function scorpion(deal, timeLimitMs) {
    const start = { cols: deal.cols, down: deal.down, dealt: deal.stock.length ? 0 : 1, done: deal.done || 0 };
    const stock = deal.stock;
    function finishAll(cols, down) {
      let done = 0;
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (c.length >= 13 && c.length - 13 >= down[i]) {
          const st = c.length - 13;
          let ok = rankOf(c[st]) === 13;
          for (let k = st; ok && k < c.length - 1; k++) {
            ok = suitOf(c[k]) === suitOf(c[k + 1]) && rankOf(c[k]) === rankOf(c[k + 1]) + 1;
          }
          if (ok) { cols[i] = c.slice(0, st); done++; }
        }
        if (down[i] > 0 && down[i] >= cols[i].length) down[i] = cols[i].length - 1;
      }
      return done;
    }
    const rules = {
      key(s) {
        const ints = [s.dealt];
        for (let i = 0; i < 7; i++) { ints.push(99, s.down[i]); ints.push(...s.cols[i]); }
        return hashInts(ints);
      },
      isWon: (s) => s.done === 4,
      moves(s) {
        const out = [];
        let firstEmpty = -1;
        for (let i = 0; i < 7; i++) if (!s.cols[i].length) { firstEmpty = i; break; }
        for (let f = 0; f < 7; f++) {
          const col = s.cols[f];
          for (let k = s.down[f]; k < col.length; k++) {
            const card = col[k];
            if (k > 0 && k > s.down[f]) {
              const b = col[k - 1];
              if (suitOf(b) === suitOf(card) && rankOf(b) === rankOf(card) + 1) continue; // already in place
            }
            const reveals = k === s.down[f] && s.down[f] > 0;
            for (let t = 0; t < 7; t++) {
              if (t === f) continue;
              const dest = s.cols[t];
              let score;
              if (!dest.length) {
                if (t !== firstEmpty || rankOf(card) !== 13 || k === 0) continue;
                score = reveals ? 9 : 2;
              } else {
                const tt = dest[dest.length - 1];
                if (suitOf(tt) !== suitOf(card) || rankOf(tt) !== rankOf(card) + 1) continue;
                score = 4 + (reveals ? 10 : 0) + (k === 0 ? 3 : 0) - (col.length - k) * 0.2;
              }
              out.push({ score, apply: () => {
                const cols = s.cols.slice(), down = s.down.slice();
                cols[t] = s.cols[t].concat(col.slice(k));
                cols[f] = col.slice(0, k);
                if (down[f] > 0 && down[f] >= cols[f].length) down[f] = cols[f].length - 1;
                const done = s.done + finishAll(cols, down);
                return { cols, down, dealt: s.dealt, done };
              } });
            }
          }
        }
        if (!s.dealt) {
          out.push({ score: -5, apply: () => {
            const cols = s.cols.slice(), down = s.down.slice();
            for (let i = 0; i < stock.length; i++) cols[i] = s.cols[i].concat([stock[i]]);
            const done = s.done + finishAll(cols, down);
            return { cols, down, dealt: 1, done };
          } });
        }
        return out;
      },
    };
    return search(start, rules, timeLimitMs);
  }

  // ---------- Forty Thieves ----------
  // deal: { cols: [[v...]] (10, all face up), stock: [v...] in draw order }
  // Foundations: two piles per suit; stored per suit as [higher, lower] counts.
  function fortyThieves(deal, timeLimitMs) {
    const stock = deal.stock;

    // Move cards up whenever it can never hurt: Aces, and any card whose two
    // lower same-suit cards are both already up (so nothing could need it as a base).
    function autoUp(s) {
      let changed = true;
      while (changed) {
        changed = false;
        const tryCard = (v) => {
          const su = suitOf(v), r = rankOf(v);
          const [hi, lo] = s.found[su];
          if (lo === r - 1 && hi >= r - 1) { s.found[su] = [hi, r].sort((x, y) => y - x); return true; }
          if (hi === r - 1 && lo >= r - 1) { s.found[su] = [r, lo].sort((x, y) => y - x); return true; }
          return false;
        };
        for (let i = 0; i < 10; i++) {
          const c = s.cols[i];
          if (c.length && tryCard(c[c.length - 1])) { s.cols[i] = c.slice(0, -1); changed = true; }
        }
        if (s.waste.length && tryCard(s.waste[s.waste.length - 1])) { s.waste = s.waste.slice(0, -1); changed = true; }
      }
      return s;
    }
    function fits(s, v) {
      const [hi, lo] = s.found[suitOf(v)];
      const r = rankOf(v);
      return hi === r - 1 || lo === r - 1;
    }
    function putUp(found, v) {
      const f = found.slice();
      const su = suitOf(v), r = rankOf(v);
      const [hi, lo] = found[su];
      f[su] = (lo === r - 1 ? [hi, r] : [r, lo]).sort((x, y) => y - x);
      return f;
    }
    const copy = (s) => ({ cols: s.cols.slice(), waste: s.waste, drawn: s.drawn, found: s.found.slice() });

    const start = autoUp({
      cols: deal.cols.map((c) => c.slice()), waste: (deal.waste || []).slice(), drawn: 0,
      found: deal.found || [[0, 0], [0, 0], [0, 0], [0, 0]],
    });
    const rules = {
      key(s) {
        // columns are interchangeable, so sort them for a canonical position
        const colKeys = s.cols.map((c) => hashInts(c)).sort((a, b) => a - b);
        const ints = [s.drawn, ...s.waste, 99];
        s.found.forEach(([h, l]) => ints.push(h, l));
        colKeys.forEach((h) => ints.push(h % 1000003, Math.floor(h / 1000003) % 1000003));
        return hashInts(ints);
      },
      isWon: (s) => s.found.every(([h, l]) => h === 13 && l === 13),
      // How promising a position looks: cards home, empty columns, tidy columns, small waste.
      evaluate(s) {
        let home = 0;
        s.found.forEach(([h, l]) => { home += h + l; });
        let empties = 0, breaks = 0, buried = 0;
        for (const c of s.cols) {
          if (!c.length) { empties++; continue; }
          for (let i = 0; i < c.length - 1; i++) {
            if (suitOf(c[i]) !== suitOf(c[i + 1]) || rankOf(c[i]) !== rankOf(c[i + 1]) + 1) breaks++;
          }
          // low cards buried deep are bad: they are needed soon
          for (let i = 0; i < c.length - 1; i++) {
            const r = rankOf(c[i]);
            const need = Math.min(...s.found[suitOf(c[i])]);
            if (r <= need + 2) buried += c.length - 1 - i;
          }
        }
        return home * 10 + empties * 8 - breaks * 2 - buried * 1.5 - s.waste.length * 0.7;
      },
      moves(s) {
        const out = [];
        const empties = s.cols.reduce((n, c) => n + (c.length ? 0 : 1), 0);
        let firstEmpty = -1;
        for (let i = 0; i < 10; i++) if (!s.cols[i].length) { firstEmpty = i; break; }
        // waste top
        if (s.waste.length) {
          const v = s.waste[s.waste.length - 1];
          if (fits(s, v)) out.push({ score: 20 - rankOf(v) * 0.5, apply: () => {
            const n = copy(s); n.waste = s.waste.slice(0, -1); n.found = putUp(s.found, v); return autoUp(n);
          } });
          for (let t = 0; t < 10; t++) {
            const d = s.cols[t];
            if (d.length) {
              const tt = d[d.length - 1];
              if (suitOf(tt) !== suitOf(v) || rankOf(tt) !== rankOf(v) + 1) continue;
            } else if (t !== firstEmpty) continue;
            out.push({ score: d.length ? 6 : 1, apply: () => {
              const n = copy(s); n.waste = s.waste.slice(0, -1); n.cols[t] = d.concat([v]); return autoUp(n);
            } });
          }
        }
        // columns
        for (let f = 0; f < 10; f++) {
          const col = s.cols[f];
          if (!col.length) continue;
          const v = col[col.length - 1];
          if (fits(s, v)) out.push({ score: 18 - rankOf(v) * 0.5 + (col.length === 1 ? 3 : 0), apply: () => {
            const n = copy(s); n.cols[f] = col.slice(0, -1); n.found = putUp(s.found, v); return autoUp(n);
          } });
          let r = col.length - 1;
          while (r > 0 && suitOf(col[r - 1]) === suitOf(col[r]) && rankOf(col[r - 1]) === rankOf(col[r]) + 1) r--;
          const card = col[r];
          const len = col.length - r;
          for (let t = 0; t < 10; t++) {
            if (t === f) continue;
            const d = s.cols[t];
            if (d.length) {
              const tt = d[d.length - 1];
              if (suitOf(tt) !== suitOf(card) || rankOf(tt) !== rankOf(card) + 1) continue;
              if (len > 2 ** empties) continue;
            } else {
              if (t !== firstEmpty || r === 0) continue;
              if (len > 2 ** (empties - 1)) continue;
            }
            let score = d.length ? 3 : -1;
            if (r === 0) score += 4;
            else if (fits(s, col[r - 1])) score += 5;
            out.push({ score, apply: () => {
              const n = copy(s); n.cols[t] = d.concat(col.slice(r)); n.cols[f] = col.slice(0, r); return autoUp(n);
            } });
          }
        }
        if (s.drawn < stock.length) {
          out.push({ score: -3, apply: () => {
            const n = copy(s); n.waste = s.waste.concat([stock[s.drawn]]); n.drawn = s.drawn + 1; return autoUp(n);
          } });
        }
        return out;
      },
    };
    // Two different strategies each get half the time; they tend to crack different deals.
    const first = greedyDepthFirst(start, rules, timeLimitMs / 2);
    if (first.result !== "unknown") return first;
    const second = bestFirst(start, rules, timeLimitMs / 2);
    second.nodes += first.nodes; second.ms += first.ms;
    return second;
  }

  return { spider, scorpion, fortyThieves };
})();

if (typeof module !== "undefined") module.exports = Solvers;
if (typeof self !== "undefined" && typeof self.postMessage === "function" && typeof window === "undefined") {
  self.onmessage = (e) => {
    const { game, deal, timeLimitMs = 25000 } = e.data;
    const fn = { spider: Solvers.spider, scorpion: Solvers.scorpion, fortythieves: Solvers.fortyThieves }[game];
    self.postMessage(fn(deal, timeLimitMs));
  };
}
