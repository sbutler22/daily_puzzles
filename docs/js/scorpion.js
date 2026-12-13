// Scorpion: one deck, 7 columns. Build four King-to-Ace runs, one per suit.
(() => {
  const SUITS = ["S", "H", "D", "C"];
  const TEMPLATE = Cards.makeDeck(SUITS, 1); // 52 cards
  const dec = Cards.decoder(TEMPLATE), enc = Cards.enc;
  const table = Cards.createTable(document.getElementById("table"), TEMPLATE);
  const NC = 7;
  let shell;

  const top = (arr) => arr[arr.length - 1];

  // ---------- rules ----------
  // Any face-up card can be moved, taking every card on top of it along.
  function canPlaceOn(card, col) {
    if (!col.length) return card.rank === 13;
    const t = top(col);
    return t.suit === card.suit && t.rank === card.rank + 1;
  }
  function isRun(col, idx) {
    if (!col[idx] || !col[idx].up) return false;
    for (let i = idx; i < col.length - 1; i++) {
      const a = col[i], b = col[i + 1];
      if (!b.up || a.suit !== b.suit || a.rank !== b.rank + 1) return false;
    }
    return true;
  }
  function flipTop(col) { if (col.length) top(col).up = true; }
  function checkComplete(s) {
    let any = false;
    s.tableau.forEach((col) => {
      if (col.length < 13) return;
      const start = col.length - 13;
      if (col[start].rank === 13 && isRun(col, start)) {
        s.done.push(col.splice(start, 13));
        flipTop(col);
        any = true;
      }
    });
    return any;
  }

  function move(from, idx, to) {
    shell.act((s) => {
      s.tableau[to].push(...s.tableau[from].splice(idx));
      flipTop(s.tableau[from]);
      return checkComplete(s) ? "A full suit is complete!" : true;
    });
  }
  function deal() {
    if (shell.won) return;
    if (!shell.state.stock.length) { shell.message("The three extra cards have already been dealt."); return; }
    shell.act((s) => {
      for (let i = 0; i < 3 && s.stock.length; i++) {
        const c = s.stock.shift();
        c.up = true;
        s.tableau[i].push(c);
      }
      return checkComplete(s) ? "A full suit is complete!" : "Dealt the last three cards onto the first three columns.";
    });
  }

  function movesFrom(s, from, idx) {
    const col = s.tableau[from];
    const card = col[idx];
    const below = col[idx - 1];
    const out = [];
    for (let to = 0; to < NC; to++) {
      if (to === from) continue;
      const dest = s.tableau[to];
      if (!canPlaceOn(card, dest)) continue;
      let score = 1;
      if (!dest.length) {
        if (idx === 0) continue; // King already at the top of its column
        score = below && !below.up ? 4 : 0.5;
      } else {
        if (below && below.up && below.suit === card.suit && below.rank === card.rank + 1) continue;
        if (below && !below.up) score += 5;
        if (idx === 0) score += 1.5;
        if (isRun(col, idx)) score += 1;
      }
      out.push({ from, idx, to, score });
    }
    return out.sort((a, b) => b.score - a.score);
  }
  function allMoves(s) {
    const out = [];
    s.tableau.forEach((col, from) => col.forEach((c, idx) => { if (c.up) out.push(...movesFrom(s, from, idx)); }));
    return out.sort((a, b) => b.score - a.score);
  }

  function locate(s, id) {
    for (let c = 0; c < NC; c++) {
      const idx = s.tableau[c].findIndex((x) => x.id === id);
      if (idx >= 0) return { where: "tableau", col: c, idx };
    }
    if (s.stock.some((x) => x.id === id)) return { where: "stock" };
    return { where: "done" };
  }

  const game = {
    id: "scorpion",
    name: "Scorpion",
    helpHTML: `<h2>How to play Scorpion</h2>
      <p>Build <strong>four runs from King down to Ace</strong>, one in each suit.
      Each finished run is cleared away. Clear all four to win.</p>
      <p>• A card can go on the card <strong>one higher of the same suit</strong> (e.g. 9♣ on 10♣).<br>
      • You can move <strong>any face-up card</strong>, and every card on top of it comes along — they don't have to be in order.<br>
      • Only a <strong>King</strong> (with whatever is on it) can go into an empty column.<br>
      • The three cards in the stock can be dealt once, onto the first three columns.</p>
      <p><strong>Tip:</strong> double-click (or double-tap) a card to send it to its spot, or drag it. Getting at the face-down
      cards early is the key to Scorpion.</p>`,

    newState(seed) {
      const deck = Daily.shuffle(Cards.makeDeck(SUITS, 1), Daily.rng("scorpion", seed));
      const tableau = Array.from({ length: NC }, () => []);
      let k = 0;
      for (let c = 0; c < NC; c++) {
        for (let r = 0; r < 7; r++) {
          const card = deck[k++];
          card.up = !(c < 4 && r < 3);
          tableau[c].push(card);
        }
      }
      return { tableau, stock: deck.slice(k), done: [] };
    },
    snapshot: (s) => ({ t: s.tableau.map((c) => c.map(enc)), s: s.stock.map(enc), d: s.done.map((r) => r.map(enc)) }),
    restore: (p) => ({ tableau: p.t.map((c) => c.map(dec)), stock: p.s.map(dec), done: p.d.map((r) => r.map(dec)) }),
    isWon: (s) => s.done.length === 4,
    solverInput(s) {
      const v = (c) => SUITS.indexOf(c.suit) * 13 + c.rank - 1;
      return {
        cols: s.tableau.map((c) => c.map(v)),
        down: s.tableau.map((c) => c.filter((x) => !x.up).length),
        stock: s.stock.map(v), done: s.done.length,
      };
    },
    extraStat: (s) => ({ label: "Suits", value: `${s.done.length}/4` }),

    render(s, sh) {
      const L = table.computeLayout(NC, 96);
      const { cw, ch, x0, totalW, colX } = L;
      const M = 0.62, mw = cw * M, mh = ch * M;
      const topH = L.topH = mh + 30;
      L.availH += ch - mh;  // the smaller top row leaves more room for the columns
      // finished suits, top left
      for (let i = 0; i < 4; i++) table.placeSlot("f" + i, x0 + i * (mw + 8), 0, "mini");
      s.done.forEach((run, i) => run.forEach((c) => {
        if (c.rank === 13) table.place(c, x0 + i * (mw + 8), 0, 10, true, null, M); else table.hide(c);
      }));
      const fl = table.label("found");
      fl.textContent = `${s.done.length} of 4 suits complete`;
      Object.assign(fl.style, { left: x0 + "px", top: mh + 5 + "px" });
      // stock, top right
      const stockX = x0 + totalW - mw;
      table.placeSlot("stock", stockX, 0, "mini");
      s.stock.forEach((c, i) => table.place(c, stockX - (s.stock.length - 1 - i) * mw * 0.12, 0, 10 + i, false, "stock-pile", M));
      const sl = table.label("stock");
      sl.textContent = s.stock.length ? "3 cards to deal" : "Stock dealt";
      Object.assign(sl.style, { left: "auto", right: table.el.clientWidth - (stockX + mw) + "px", top: mh + 5 + "px" });
      // tableau
      let maxBottom = 0;
      s.tableau.forEach((col, c) => {
        table.placeSlot("col" + c, colX(c), topH);
        const firstUp = col.findIndex((x) => x.up);
        maxBottom = Math.max(maxBottom,
          table.layColumn(col, colX(c), topH, 10, sh.won || firstUp < 0 ? Infinity : firstUp));
      });
      table.el.style.height = Math.max(maxBottom, topH + ch) + ch * 0.6 + 40 + "px";
    },

    hint(s, sh) {
      const m = allMoves(s).find((x) => x.score >= 1);
      if (m) {
        const col = s.tableau[m.from], dest = s.tableau[m.to];
        table.flash([
          ...col.slice(m.idx).map(table.cardEl),
          dest.length ? table.cardEl(top(dest)) : table.slot("col" + m.to),
        ]);
        sh.message(`Try moving the ${Cards.label(col[m.idx])}.`);
      } else if (s.stock.length) {
        table.flash(s.stock.map(table.cardEl));
        sh.message("Try dealing the three stock cards (top right).");
      } else {
        sh.message("No helpful moves left. Try Undo, or Restart this deal.");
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
          return { els: col.slice(loc.idx).map(table.cardEl), payload: { from: loc.col, idx: loc.idx } };
        },
        tap({ from, idx }) {
          const s = shell.state;
          const card = s.tableau[from][idx];
          const opts = movesFrom(s, from, idx);
          if (opts.length) { move(from, idx, opts[0].to); return; }
          for (let to = 0; to < NC; to++) {
            if (to !== from && s.tableau[to].length && canPlaceOn(card, s.tableau[to])) { move(from, idx, to); return; }
          }
          Cards.shake(table.cardEl(card));
          shell.message(card.rank === 13
            ? "Kings can only move into an empty column."
            : `The ${Cards.label(card)} can only go on the ${Cards.label({ rank: card.rank + 1, suit: card.suit })}.`);
          shell.render();
        },
        drop({ from, idx }, center) {
          const s = shell.state;
          const to = table.columnAt(center.x);
          if (to < 0 || to === from) return false;
          const card = s.tableau[from][idx];
          if (!canPlaceOn(card, s.tableau[to])) {
            shell.message(s.tableau[to].length
              ? (card.rank === 13 ? "Kings can only move into an empty column."
                : `The ${Cards.label(card)} can only go on the ${Cards.label({ rank: card.rank + 1, suit: card.suit })}.`)
              : "Only a King can go into an empty column.");
            return false;
          }
          move(from, idx, to);
          return true;
        },
        cancel() { shell.render(); },
      });
    },
  };

  Shell.start(game);
})();
