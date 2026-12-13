// Forty Thieves: two decks, 10 columns of 4, build down by suit, one pass through the stock.
(() => {
  const SUITS = ["S", "H", "D", "C"];
  const TEMPLATE = Cards.makeDeck(SUITS, 2); // 104 cards
  const dec = Cards.decoder(TEMPLATE), enc = Cards.enc;
  const table = Cards.createTable(document.getElementById("table"), TEMPLATE);
  const NC = 10;
  let shell;

  // ---------- rules ----------
  const top = (arr) => arr[arr.length - 1];

  function isRun(col, idx) {
    for (let i = idx; i < col.length - 1; i++) {
      const a = col[i], b = col[i + 1];
      if (a.suit !== b.suit || a.rank !== b.rank + 1) return false;
    }
    return idx < col.length;
  }
  function canPlaceOn(card, col) {
    if (!col.length) return true;
    const t = top(col);
    return t.suit === card.suit && t.rank === card.rank + 1;
  }
  // No free cells in Forty Thieves, so a group can only be moved as far as
  // single-card moves through empty columns would allow: 2^(empty columns).
  function maxRun(s, toEmpty) {
    const empty = s.tableau.filter((c) => !c.length).length - (toEmpty ? 1 : 0);
    return 2 ** Math.max(0, empty);
  }
  // Each foundation spot holds one suit: two of each, in this order.
  const FOUNDATION_SUITS = ["S", "H", "D", "C", "S", "H", "D", "C"];
  function foundationFor(s, card, only = -1) {
    for (let f = 0; f < 8; f++) {
      if (only >= 0 && f !== only) continue;
      if (FOUNDATION_SUITS[f] === card.suit && s.found[f].length === card.rank - 1) return f;
    }
    return -1;
  }
  // When the stock and waste are empty and every column is already in suit order, finish for her.
  function autoFinish(s) {
    if (s.stock.length || s.waste.length) return false;
    if (!s.tableau.every((c) => !c.length || isRun(c, 0))) return false;
    let moved = true;
    while (moved) {
      moved = false;
      for (const col of s.tableau) {
        if (col.length) {
          const f = foundationFor(s, top(col));
          if (f >= 0) { s.found[f].push(col.pop()); moved = true; }
        }
      }
    }
    return true;
  }
  function settle(s, msg) {
    if (autoFinish(s)) return "Everything's in order — finishing up!";
    return msg || true;
  }

  // ---------- actions ----------
  function getSource(s, src) { return src.type === "waste" ? s.waste : s.tableau[src.col]; }

  function moveToColumn(src, to) {
    shell.act((s) => {
      const from = getSource(s, src);
      const cards = from.splice(src.idx);
      s.tableau[to].push(...cards);
      return settle(s);
    });
  }
  function moveToFoundation(src) {
    shell.act((s) => {
      const from = getSource(s, src);
      const card = from.pop();
      s.found[foundationFor(s, card)].push(card);
      return settle(s);
    });
  }
  function draw() {
    if (shell.won) return;
    if (!shell.state.stock.length) { shell.message("The stock is empty — Forty Thieves only goes through it once."); return; }
    shell.act((s) => {
      const c = s.stock.pop();
      c.up = true;
      s.waste.push(c);
      return settle(s);
    });
  }

  // Legal destinations for the card(s) at src, best first.
  function options(s, src) {
    const from = getSource(s, src);
    const card = from[src.idx];
    const n = from.length - src.idx;
    const out = [];
    if (n === 1) {
      const f = foundationFor(s, card);
      if (f >= 0) out.push({ to: "found", score: 10 });
    }
    const below = src.type === "tableau" ? from[src.idx - 1] : null;
    const alreadyHome = below && below.suit === card.suit && below.rank === card.rank + 1;
    for (let to = 0; to < NC; to++) {
      if (src.type === "tableau" && to === src.col) continue;
      const dest = s.tableau[to];
      if (!canPlaceOn(card, dest)) continue;
      if (n > maxRun(s, !dest.length)) continue;
      let score;
      if (dest.length) {
        if (alreadyHome) continue;
        score = src.type === "waste" ? 4 : 2;
        if (src.type === "tableau" && src.idx === 0) score += 2;
        else if (below && foundationFor(s, below) >= 0) score += 3;
      } else {
        if (src.type === "tableau" && src.idx === 0) continue;
        score = src.type === "waste" ? 0.5 : 0;
        if (alreadyHome) score -= 2;
      }
      out.push({ to, score });
    }
    return out.sort((a, b) => b.score - a.score);
  }

  function allMoves(s) {
    const out = [];
    if (s.waste.length) {
      const src = { type: "waste", idx: s.waste.length - 1 };
      options(s, src).forEach((o) => out.push({ src, ...o }));
    }
    s.tableau.forEach((col, c) => {
      for (let idx = col.length - 1; idx >= 0 && isRun(col, idx); idx--) {
        const src = { type: "tableau", col: c, idx };
        options(s, src).forEach((o) => out.push({ src, ...o }));
      }
    });
    return out.sort((a, b) => b.score - a.score);
  }

  function doMove(src, opt) {
    if (opt.to === "found") moveToFoundation(src);
    else moveToColumn(src, opt.to);
  }

  function locate(s, id) {
    for (let c = 0; c < NC; c++) {
      const idx = s.tableau[c].findIndex((x) => x.id === id);
      if (idx >= 0) return { type: "tableau", col: c, idx };
    }
    const w = s.waste.findIndex((x) => x.id === id);
    if (w >= 0) return { type: "waste", idx: w };
    if (s.stock.some((x) => x.id === id)) return { type: "stock" };
    return { type: "found" };
  }

  // ---------- layout positions shared by render and drop ----------
  function topRowX(i) { return table.layout.colX(i); } // 0 stock, 1 waste, 2-9 foundations

  // ---------- the game ----------
  const game = {
    id: "fortythieves",
    name: "Forty Thieves",
    helpHTML: `<h2>How to play Forty Thieves</h2>
      <p>Move all 104 cards up to the <strong>8 foundations</strong> (top right), each one
      built <strong>Ace up to King in the suit shown on its spot</strong>.</p>
      <p>• On the table, build <strong>down in the same suit</strong> (e.g. 7♥ on 8♥).<br>
      • An empty column takes any card.<br>
      • Click the stock (top left) to turn over one card at a time. You only go through it <strong>once</strong>.<br>
      • You can move a same-suit group if you have enough empty columns to shuffle it over one card
      at a time (1 card with no empty columns, 2 with one, 4 with two…).</p>
      <p><strong>Tip:</strong> double-click (or double-tap) a card to send it to the best spot — up to a
      foundation if it can go. Or drag it where you want it.
      Forty Thieves is a hard game; winning often takes a few tries!</p>`,

    newState(seed) {
      const deck = Daily.shuffle(Cards.makeDeck(SUITS, 2), Daily.rng("fortythieves", seed));
      const tableau = Array.from({ length: NC }, () => []);
      for (let i = 0; i < 40; i++) { deck[i].up = true; tableau[i % NC].push(deck[i]); }
      return { tableau, stock: deck.slice(40), waste: [], found: Array.from({ length: 8 }, () => []) };
    },
    snapshot: (s) => ({
      t: s.tableau.map((c) => c.map(enc)), s: s.stock.map(enc), w: s.waste.map(enc), f: s.found.map((p) => p.map(enc)),
    }),
    restore: (p) => ({
      tableau: p.t.map((c) => c.map(dec)), stock: p.s.map(dec), waste: p.w.map(dec), found: p.f.map((x) => x.map(dec)),
    }),
    isWon: (s) => s.found.every((p) => p.length === 13),
    solverInput(s) {
      const v = (c) => SUITS.indexOf(c.suit) * 13 + c.rank - 1;
      const found = SUITS.map((su) => {
        const counts = s.found.filter((_, f) => FOUNDATION_SUITS[f] === su).map((p) => p.length);
        return counts.sort((a, b) => b - a);
      });
      return {
        cols: s.tableau.map((c) => c.map(v)),
        stock: s.stock.map(v).reverse(), // next card to turn over first
        waste: s.waste.map(v), found,
      };
    },
    extraStat: (s) => ({ label: "Home", value: `${s.found.reduce((n, p) => n + p.length, 0)}/104` }),

    render(s, sh) {
      const { cw, ch, topH, colX } = table.computeLayout(NC);
      // stock
      table.placeSlot("stock", topRowX(0), 0);
      s.stock.forEach((c, i) => table.place(c, topRowX(0), 0, 10 + i, false, "stock-pile"));
      const sl = table.label("stock");
      sl.textContent = `${s.stock.length} left`;
      Object.assign(sl.style, { left: topRowX(0) + "px", width: cw + "px", top: ch + 5 + "px" });
      // waste: only the top card can be played
      table.placeSlot("waste", topRowX(1), 0);
      s.waste.forEach((c, i) => {
        const el = table.place(c, topRowX(1), 0, 10 + i, true);
        if (i === s.waste.length - 1 && !sh.won) el.classList.add("movable");
      });
      // foundations
      s.found.forEach((pile, f) => {
        const slot = table.placeSlot("f" + f, topRowX(2 + f), 0, "foundation");
        if (!slot.firstChild) {
          const suit = FOUNDATION_SUITS[f];
          slot.innerHTML = `<span class="slot-suit${suit === "H" || suit === "D" ? " red" : ""}">${Cards.SUIT_SYMBOL[suit]}</span>`;
        }
        pile.forEach((c, i) => table.place(c, topRowX(2 + f), 0, 10 + i, true));
      });
      // tableau
      let maxBottom = 0;
      s.tableau.forEach((col, c) => {
        table.placeSlot("col" + c, colX(c), topH);
        let runStart = col.length;
        while (runStart > 0 && isRun(col, runStart - 1)) runStart--;
        maxBottom = Math.max(maxBottom, table.layColumn(col, colX(c), topH, 10, sh.won ? Infinity : runStart));
      });
      table.el.style.height = Math.max(maxBottom, topH + ch) + 24 + "px";
    },

    hint(s, sh) {
      const m = allMoves(s).find((x) => x.score > 0);
      if (m) {
        const from = getSource(s, m.src);
        const cards = from.slice(m.src.idx);
        let target;
        if (m.to === "found") target = table.slot("f" + foundationFor(s, cards[0]));
        else target = s.tableau[m.to].length ? table.cardEl(top(s.tableau[m.to])) : table.slot("col" + m.to);
        table.flash([...cards.map(table.cardEl), target]);
        sh.message(`Try moving the ${Cards.label(cards[0])}${m.to === "found" ? " up to a foundation" : ""}.`);
      } else if (s.stock.length) {
        table.flash([table.cardEl(top(s.stock))]);
        sh.message("Nothing useful on the table — turn over a card from the stock.");
      } else {
        sh.message("No useful moves left. Try Undo, or Restart this deal.");
      }
    },

    onKey(e) {
      if (e.key === "h" || e.key === "H") game.hint(shell.state, shell);
      else if (e.key === "d" || e.key === "D" || e.key === " ") { e.preventDefault(); draw(); }
    },

    init(sh) {
      shell = sh;
      Cards.enableDrag(table.el, {
        start(id, el) {
          if (shell.won) return null;
          table.clearHints();
          const s = shell.state;
          const loc = locate(s, id);
          if (loc.type === "stock") { draw(); return null; }
          if (loc.type === "found") return null;
          if (loc.type === "waste") {
            if (loc.idx !== s.waste.length - 1) return null;
            return { els: [el], payload: loc };
          }
          const col = s.tableau[loc.col];
          if (!isRun(col, loc.idx)) {
            Cards.shake(el);
            shell.message("Only a same-suit group in order can be moved together.");
            return null;
          }
          return { els: col.slice(loc.idx).map(table.cardEl), payload: loc };
        },
        tap(src) {
          const s = shell.state;
          const opts = options(s, src);
          if (opts.length) { doMove(src, opts[0]); return; }
          const card = getSource(s, src)[src.idx];
          const n = getSource(s, src).length - src.idx;
          Cards.shake(table.cardEl(card));
          const fits = s.tableau.some((c, i) => !(src.type === "tableau" && i === src.col) && c.length && canPlaceOn(card, c));
          shell.message(fits && n > 1
            ? `That group of ${n} is too long to move — you need more empty columns.`
            : `The ${Cards.label(card)} has nowhere to go right now.`);
          shell.render();
        },
        drop(src, center) {
          const s = shell.state;
          const card = getSource(s, src)[src.idx];
          const n = getSource(s, src).length - src.idx;
          const { ch, topH } = table.layout;
          // Dropped in the top row, over the foundations?
          if (center.y < topH - ch * 0.15 && center.x > topRowX(2) - table.layout.cw * 0.5) {
            if (n === 1 && foundationFor(s, card) >= 0) { moveToFoundation(src); return true; }
            if (card.rank === 1 && n === 1) { shell.message("Both spots for that suit are already started."); return false; }
            shell.message(`The ${Cards.label(card)} can't go up yet.`);
            return false;
          }
          const to = table.columnAt(center.x);
          if (to < 0 || (src.type === "tableau" && to === src.col)) return false;
          if (!canPlaceOn(card, s.tableau[to])) {
            shell.message(card.rank === 13
              ? "A King can only go into an empty column."
              : `The ${Cards.label(card)} needs to go on the ${Cards.label({ rank: card.rank + 1, suit: card.suit })}.`);
            return false;
          }
          if (n > maxRun(s, !s.tableau[to].length)) {
            shell.message(`That group of ${n} is too long to move — you need more empty columns.`);
            return false;
          }
          moveToColumn(src, to);
          return true;
        },
        cancel() { shell.render(); },
      });
    },
  };

  Shell.start(game);
})();
