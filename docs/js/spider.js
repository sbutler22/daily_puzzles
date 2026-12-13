// Spider Solitaire, two suits.
(() => {
  const SUITS = ["S", "H"];
  const TEMPLATE = Cards.makeDeck(SUITS, 4); // 104 cards
  const dec = Cards.decoder(TEMPLATE), enc = Cards.enc;
  const table = Cards.createTable(document.getElementById("table"), TEMPLATE);
  let shell;

  // ---------- rules ----------
  function isRun(col, idx) {
    if (!col[idx] || !col[idx].up) return false;
    for (let i = idx; i < col.length - 1; i++) {
      const a = col[i], b = col[i + 1];
      if (!b.up || a.suit !== b.suit || a.rank !== b.rank + 1) return false;
    }
    return true;
  }
  function canPlaceOn(card, col) {
    if (!col.length) return true;
    const top = col[col.length - 1];
    return top.up && top.rank === card.rank + 1;
  }
  function flipTop(col) { if (col.length) col[col.length - 1].up = true; }
  function checkComplete(s, ci) {
    const col = s.tableau[ci];
    if (col.length < 13) return false;
    const start = col.length - 13;
    if (col[start].rank !== 13 || !isRun(col, start)) return false;
    s.done.push(col.splice(start, 13));
    s.score += 100;
    flipTop(col);
    return true;
  }

  function moveRun(from, idx, to) {
    shell.act((s) => {
      s.tableau[to].push(...s.tableau[from].splice(idx));
      flipTop(s.tableau[from]);
      s.score--;
      return checkComplete(s, to) ? "Nice — a full run is complete!" : true;
    });
  }

  function deal() {
    const s = shell.state;
    if (shell.won) return;
    if (!s.stock.length) { shell.message("The stock is empty — no more rows to deal."); return; }
    const onTable = s.tableau.reduce((n, c) => n + c.length, 0);
    if (s.tableau.some((c) => !c.length) && onTable >= 10) {
      shell.message("Fill every empty column before dealing a new row.");
      table.flash(s.tableau.map((c, i) => (c.length ? null : table.slot("col" + i))), 1500);
      return;
    }
    shell.act((st) => {
      for (let i = 0; i < 10 && st.stock.length; i++) {
        const card = st.stock.pop();
        card.up = true;
        st.tableau[i].push(card);
      }
      st.score--;
      let completed = false;
      for (let i = 0; i < 10; i++) completed = checkComplete(st, i) || completed;
      return completed ? "Nice — a full run is complete!" : true;
    });
  }

  // ---------- possible moves (hints and tap-to-move) ----------
  function movesFrom(s, from, idx) {
    const col = s.tableau[from];
    const card = col[idx];
    const below = col[idx - 1];
    const sittingOnNext = below && below.up && below.rank === card.rank + 1;
    const out = [];
    for (let to = 0; to < 10; to++) {
      if (to === from) continue;
      const dest = s.tableau[to];
      if (!canPlaceOn(card, dest)) continue;
      const top = dest[dest.length - 1];
      let score = 0;
      if (!dest.length) {
        if (idx === 0) continue;
        score -= 2;
      } else if (top.suit === card.suit) score += 4;
      if (below && !below.up) score += 3;
      if (idx === 0 && dest.length) score += 2;
      if (sittingOnNext) {
        if (below.suit === card.suit) continue;
        if (!(top && top.suit === card.suit)) continue;
      }
      score += (col.length - idx) * 0.05;
      out.push({ from, idx, to, score });
    }
    return out;
  }
  function allMoves(s) {
    const out = [];
    s.tableau.forEach((col, from) => {
      for (let idx = col.length - 1; idx >= 0 && isRun(col, idx); idx--) out.push(...movesFrom(s, from, idx));
    });
    return out.sort((a, b) => b.score - a.score);
  }

  function locate(s, id) {
    for (let c = 0; c < 10; c++) {
      const idx = s.tableau[c].findIndex((x) => x.id === id);
      if (idx >= 0) return { where: "tableau", col: c, idx };
    }
    if (s.stock.some((x) => x.id === id)) return { where: "stock" };
    return { where: "done" };
  }

  // ---------- the game ----------
  const game = {
    id: "spider",
    name: "Spider",
    helpHTML: `<h2>How to play Spider</h2>
      <p>Build runs from <strong>King down to Ace in one suit</strong>.
      A finished run is cleared from the table. Clear all 8 runs to win.</p>
      <p>• Any card can go on a card <strong>one rank higher</strong>, of either suit.<br>
      • A group can be moved together only if it's <strong>all one suit</strong> and in order.<br>
      • Any card or group can go into an empty column.<br>
      • Click the stock (top right) to deal one new card onto every column.</p>
      <p><strong>Tip:</strong> double-click (or double-tap) a card and it will jump to the best spot.
      Or drag it where you want it.</p>`,

    newState(seed) {
      const deck = Daily.shuffle(Cards.makeDeck(SUITS, 4), Daily.rng("spider", seed));
      const tableau = Array.from({ length: 10 }, () => []);
      for (let i = 0; i < 54; i++) tableau[i % 10].push(deck[i]);
      tableau.forEach((col) => { col[col.length - 1].up = true; });
      return { tableau, stock: deck.slice(54), done: [], score: 500 };
    },
    snapshot: (s) => ({
      t: s.tableau.map((c) => c.map(enc)), s: s.stock.map(enc),
      d: s.done.map((r) => r.map(enc)), sc: s.score,
    }),
    restore: (p) => ({
      tableau: p.t.map((c) => c.map(dec)), stock: p.s.map(dec),
      done: p.d.map((r) => r.map(dec)), score: p.sc,
    }),
    isWon: (s) => s.done.length === 8,
    // Position in the form the winnability checker expects.
    solverInput(s) {
      const v = (c) => SUITS.indexOf(c.suit) * 13 + c.rank - 1;
      const st = s.stock.map(v), stock = [];
      while (st.length) { const row = []; for (let i = 0; i < 10 && st.length; i++) row.push(st.pop()); stock.push(row); }
      return {
        cols: s.tableau.map((c) => c.map(v)),
        down: s.tableau.map((c) => c.filter((x) => !x.up).length),
        stock, done: s.done.length,
      };
    },
    extraStat: (s) => ({ label: "Score", value: s.score }),

    render(s, sh) {
      const L = table.computeLayout(10);
      const { cw, ch, x0, totalW, colX } = L;
      // The top row uses smaller cards so the columns get more room.
      const M = 0.62, mw = cw * M, mh = ch * M;
      const topH = L.topH = mh + 30;
      L.availH += ch - mh;  // the smaller top row leaves more room for the columns
      // completed runs, top left
      const fStep = Math.min(mw * 0.45, (totalW / 2 - mw) / 7);
      table.placeSlot("found", x0, 0, "mini");
      s.done.forEach((run, i) => run.forEach((card) => {
        if (card.rank === 13) table.place(card, x0 + i * fStep, 0, 10 + i, true, null, M);
        else table.hide(card);
      }));
      const fl = table.label("found");
      fl.textContent = `${s.done.length} of 8 runs complete`;
      Object.assign(fl.style, { left: x0 + "px", top: mh + 5 + "px" });

      // stock, top right
      const stockX = x0 + totalW - mw;
      const deals = Math.ceil(s.stock.length / 10);
      table.placeSlot("stock", stockX, 0, "mini");
      s.stock.forEach((card, i) => {
        const group = Math.floor(i / 10);
        table.place(card, stockX - (deals - 1 - group) * mw * 0.2, 0, 10 + i, false, "stock-pile", M);
      });
      const sl = table.label("stock");
      sl.textContent = deals ? `${deals} deal${deals > 1 ? "s" : ""} left` : "No deals left";
      Object.assign(sl.style, { left: "auto", right: table.el.clientWidth - (stockX + mw) + "px", top: mh + 5 + "px" });

      // tableau
      let maxBottom = 0;
      s.tableau.forEach((col, c) => {
        table.placeSlot("col" + c, colX(c), topH);
        let runStart = col.length;
        while (runStart > 0 && isRun(col, runStart - 1)) runStart--;
        maxBottom = Math.max(maxBottom, table.layColumn(col, colX(c), topH, 10, sh.won ? Infinity : runStart));
      });
      table.el.style.height = Math.max(maxBottom, topH + ch) + ch * 0.5 + 24 + "px";
    },

    hint(s, sh) {
      const moves = allMoves(s).filter((m) => m.score > -1);
      if (moves.length) {
        const m = moves[0];
        const col = s.tableau[m.from];
        const dest = s.tableau[m.to];
        table.flash([
          ...col.slice(m.idx).map(table.cardEl),
          dest.length ? table.cardEl(dest[dest.length - 1]) : table.slot("col" + m.to),
        ]);
        sh.message(`Try moving the ${Cards.label(col[m.idx])}.`);
      } else if (s.stock.length) {
        sh.message("No good moves on the table — try dealing a new row (click the stock, top right).");
        table.flash(s.stock.slice(-10).map(table.cardEl));
      } else {
        sh.message("No moves left. Try Undo, or Restart this deal.");
      }
    },

    onKey(e) {
      if (e.key === "h" || e.key === "H") game.hint(shell.state, shell);
      else if (e.key === "d" || e.key === "D") deal();
    },

    init(sh) {
      shell = sh;
      Cards.enableDrag(table.el, {
        start(id, el) {
          if (shell.won) return null;
          table.clearHints();
          const s = shell.state;
          const loc = locate(s, id);
          if (loc.where === "stock") { deal(); return null; }
          if (loc.where !== "tableau") return null;
          const col = s.tableau[loc.col];
          if (!col[loc.idx].up) return null;
          if (!isRun(col, loc.idx)) {
            Cards.shake(el);
            shell.message("Only cards of the same suit in order can be moved together.");
            return null;
          }
          return { els: col.slice(loc.idx).map(table.cardEl), payload: { from: loc.col, idx: loc.idx } };
        },
        tap({ from, idx }) {
          const s = shell.state;
          const card = s.tableau[from][idx];
          const options = movesFrom(s, from, idx).sort((a, b) => b.score - a.score);
          const best = options.find((o) => s.tableau[o.to].length) || options[0];
          if (best) { moveRun(from, idx, best.to); return; }
          for (let to = 0; to < 10; to++) {
            if (to !== from && s.tableau[to].length && canPlaceOn(card, s.tableau[to])) { moveRun(from, idx, to); return; }
          }
          Cards.shake(table.cardEl(card));
          shell.message(`The ${Cards.label(card)} has nowhere to go right now.`);
          shell.render();
        },
        drop({ from, idx }, center) {
          const s = shell.state;
          const to = table.columnAt(center.x);
          if (to < 0 || to === from) return false;
          const card = s.tableau[from][idx];
          if (!canPlaceOn(card, s.tableau[to])) {
            const top = s.tableau[to][s.tableau[to].length - 1];
            shell.message(`The ${Cards.label(card)} can't go on the ${Cards.label(top)}.`);
            return false;
          }
          moveRun(from, idx, to);
          return true;
        },
        cancel() { shell.render(); },
      });
    },
  };

  Shell.start(game);
})();
