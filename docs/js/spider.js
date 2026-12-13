// Spider Solitaire, two suits. One shared deal per day, plus practice games.
(() => {
  const GAME = "spider";
  const SUITS = ["S", "H"];
  const TEMPLATE = Cards.makeDeck(SUITS, 4); // 104 cards; id -> rank/suit
  const HISTORY_LIMIT = 300;

  const tableEl = document.getElementById("table");
  const els = new Map(); // card id -> element
  let slotEls = [];
  let stockLabel, foundationLabel;
  let layout = null;
  let state = null;
  let mode = "daily";
  const today = Daily.todayKey();

  // ---------- state encoding (compact, for undo and saving) ----------
  const enc = (c) => c.id * 2 + (c.up ? 1 : 0);
  const dec = (code) => { const t = TEMPLATE[code >> 1]; return { id: t.id, rank: t.rank, suit: t.suit, up: !!(code & 1) }; };

  function snapshot() {
    return {
      t: state.tableau.map((col) => col.map(enc)),
      s: state.stock.map(enc),
      d: state.done.map((run) => run.map(enc)),
      m: state.moves, sc: state.score,
    };
  }
  function restore(snap) {
    state.tableau = snap.t.map((col) => col.map(dec));
    state.stock = snap.s.map(dec);
    state.done = snap.d.map((run) => run.map(dec));
    state.moves = snap.m; state.score = snap.sc;
  }

  function newGame(seedStr) {
    const deck = Daily.shuffle(Cards.makeDeck(SUITS, 4), Daily.rng(GAME, seedStr));
    const tableau = Array.from({ length: 10 }, () => []);
    for (let i = 0; i < 54; i++) tableau[i % 10].push(deck[i]);
    tableau.forEach((col) => { col[col.length - 1].up = true; });
    return {
      seed: seedStr, dateKey: today,
      tableau, stock: deck.slice(54), done: [],
      moves: 0, score: 500, elapsed: 0, started: false, won: false, history: [],
    };
  }

  // ---------- saving ----------
  const saveKey = () => (mode === "daily" ? "spider:daily" : "spider:practice");
  function save() {
    const snap = snapshot();
    Daily.store.set(saveKey(), {
      seed: state.seed, dateKey: state.dateKey, elapsed: state.elapsed,
      started: state.started, won: state.won,
      history: state.won ? [] : state.history.slice(-60),
      ...snap,
    });
  }
  function load(key) {
    const saved = Daily.store.get(key);
    if (!saved || !saved.t) return null;
    const s = { seed: saved.seed, dateKey: saved.dateKey, elapsed: saved.elapsed || 0,
      started: saved.started, won: saved.won, history: saved.history || [] };
    state = s;
    restore(saved);
    return s;
  }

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
    if (col.length === 0) return true;
    const top = col[col.length - 1];
    return top.up && top.rank === card.rank + 1;
  }
  function flipTop(col) {
    if (col.length && !col[col.length - 1].up) col[col.length - 1].up = true;
  }
  function checkComplete(ci) {
    const col = state.tableau[ci];
    if (col.length < 13) return false;
    const start = col.length - 13;
    if (col[start].rank !== 13 || !isRun(col, start)) return false;
    state.done.push(col.splice(start, 13));
    state.score += 100;
    flipTop(col);
    return true;
  }

  function pushHistory() {
    state.history.push(snapshot());
    if (state.history.length > HISTORY_LIMIT) state.history.shift();
  }

  function begin() {
    if (!state.started) {
      state.started = true;
      if (mode === "daily") Daily.markPlayed(GAME, state.dateKey);
    }
  }

  function moveRun(from, idx, to) {
    pushHistory();
    begin();
    const run = state.tableau[from].splice(idx);
    state.tableau[to].push(...run);
    flipTop(state.tableau[from]);
    state.moves++; state.score--;
    const completed = checkComplete(to);
    afterAction(completed ? "Nice — a full run is complete!" : null);
  }

  function deal() {
    if (state.won) return;
    if (!state.stock.length) { setMessage("The stock is empty — no more rows to deal."); return; }
    const tableauCount = state.tableau.reduce((n, c) => n + c.length, 0);
    if (state.tableau.some((c) => c.length === 0) && tableauCount >= 10) {
      setMessage("Fill every empty column before dealing a new row.");
      state.tableau.forEach((c, i) => { if (!c.length) flashSlot(i); });
      return;
    }
    pushHistory();
    begin();
    for (let i = 0; i < 10 && state.stock.length; i++) {
      const card = state.stock.pop();
      card.up = true;
      state.tableau[i].push(card);
    }
    state.moves++; state.score--;
    let completed = false;
    for (let i = 0; i < 10; i++) completed = checkComplete(i) || completed;
    afterAction(completed ? "Nice — a full run is complete!" : null);
  }

  function undo() {
    if (!state.history.length || state.won) { setMessage("Nothing to undo."); return; }
    restore(state.history.pop());
    afterAction(null);
  }

  function afterAction(msg) {
    setMessage(msg || "");
    if (state.done.length === 8 && !state.won) {
      state.won = true;
      save();
      render();
      setTimeout(showWin, 450);
      return;
    }
    save();
    render();
  }

  // ---------- possible moves (for hints and tap-to-move) ----------
  function movesFrom(from, idx) {
    const col = state.tableau[from];
    const card = col[idx];
    const below = col[idx - 1];
    const out = [];
    const sittingOnNext = below && below.up && below.rank === card.rank + 1;
    for (let to = 0; to < 10; to++) {
      if (to === from) continue;
      const dest = state.tableau[to];
      if (!canPlaceOn(card, dest)) continue;
      const top = dest[dest.length - 1];
      let score = 0;
      if (dest.length === 0) {
        if (idx === 0) continue; // moving a whole column into an empty one does nothing
        score -= 2;
      } else if (top.suit === card.suit) score += 4;
      if (below && !below.up) score += 3;
      if (idx === 0 && dest.length) score += 2;
      if (sittingOnNext) {
        if (below.suit === card.suit) continue; // already in a perfect spot
        if (!(top && top.suit === card.suit)) continue; // sideways move, no gain
      }
      score += (col.length - idx) * 0.05;
      out.push({ from, idx, to, score });
    }
    return out;
  }

  function allMoves() {
    const out = [];
    state.tableau.forEach((col, from) => {
      for (let idx = col.length - 1; idx >= 0 && isRun(col, idx); idx--) out.push(...movesFrom(from, idx));
    });
    return out.sort((a, b) => b.score - a.score);
  }

  function hint() {
    if (state.won) return;
    clearHints();
    const moves = allMoves().filter((m) => m.score > -1);
    if (moves.length) {
      const m = moves[0];
      const col = state.tableau[m.from];
      for (let i = m.idx; i < col.length; i++) els.get(col[i].id).classList.add("hint");
      const dest = state.tableau[m.to];
      if (dest.length) els.get(dest[dest.length - 1].id).classList.add("hint");
      else slotEls[m.to].classList.add("hint");
      setMessage(`Try moving the ${Cards.label(col[m.idx])}.`);
      setTimeout(clearHints, 1800);
    } else if (state.stock.length) {
      setMessage("No good moves on the table — try dealing a new row (click the stock, top right).");
      state.stock.slice(-10).forEach((c) => els.get(c.id).classList.add("hint"));
      setTimeout(clearHints, 1800);
    } else {
      setMessage("No moves left. Try Undo, or Restart this deal.");
    }
  }
  function clearHints() {
    tableEl.querySelectorAll(".hint").forEach((e) => e.classList.remove("hint"));
  }
  function flashSlot(i) {
    slotEls[i].classList.add("hint");
    setTimeout(() => slotEls[i].classList.remove("hint"), 1500);
  }

  // ---------- finding cards ----------
  function locate(id) {
    for (let c = 0; c < 10; c++) {
      const idx = state.tableau[c].findIndex((x) => x.id === id);
      if (idx >= 0) return { where: "tableau", col: c, idx };
    }
    if (state.stock.some((x) => x.id === id)) return { where: "stock" };
    return { where: "done" };
  }

  // ---------- layout & rendering ----------
  function computeLayout() {
    const pad = 12;
    const innerW = tableEl.clientWidth - pad * 2;
    const gap = Math.max(4, innerW * 0.012);
    const cw = Math.min(104, (innerW - 9 * gap) / 10);
    const ch = cw * 1.4;
    const totalW = 10 * cw + 9 * gap;
    const x0 = pad + (innerW - totalW) / 2;
    const topH = ch + 30;
    const viewTop = tableEl.getBoundingClientRect().top + window.scrollY;
    const availH = Math.max(ch * 3, window.innerHeight - viewTop - topH - 16);
    return { cw, ch, gap, x0, totalW, topH, availH, colX: (i) => x0 + i * (cw + gap) };
  }

  function buildElements() {
    tableEl.innerHTML = "";
    els.clear();
    slotEls = [];
    for (let i = 0; i < 10; i++) {
      const s = document.createElement("div");
      s.className = "slot";
      tableEl.appendChild(s);
      slotEls.push(s);
    }
    const stockSlot = document.createElement("div");
    stockSlot.className = "slot stock-slot";
    tableEl.appendChild(stockSlot);
    for (let i = 0; i < 8; i++) {
      const f = document.createElement("div");
      f.className = "slot foundation-slot";
      tableEl.appendChild(f);
    }
    stockLabel = document.createElement("div");
    stockLabel.className = "pile-label";
    foundationLabel = document.createElement("div");
    foundationLabel.className = "pile-label";
    tableEl.append(stockLabel, foundationLabel);
    TEMPLATE.forEach((t) => {
      const el = Cards.createElement(t);
      tableEl.appendChild(el);
      els.set(t.id, el);
    });
  }

  function place(el, x, y, z, up, extraClass) {
    el.style.left = x + "px";
    el.style.top = y + "px";
    el.style.zIndex = z;
    el.style.display = "";
    el.classList.toggle("down", !up);
    el.classList.remove("movable", "stock-pile");
    if (extraClass) el.classList.add(extraClass);
  }

  function render() {
    layout = computeLayout();
    const { cw, ch, gap, x0, totalW, topH, availH, colX } = layout;
    tableEl.style.setProperty("--cw", cw + "px");
    tableEl.style.setProperty("--ch", ch + "px");

    // Foundations (completed runs), top left
    const fStep = Math.min(cw * 0.35, (totalW / 2 - cw) / 7);
    const fSlots = tableEl.querySelectorAll(".foundation-slot");
    fSlots.forEach((s, i) => {
      s.style.left = x0 + i * fStep + "px"; s.style.top = "0px";
      s.style.display = i === 0 ? "" : "none";
    });
    state.done.forEach((run, i) => {
      run.forEach((card) => {
        const el = els.get(card.id);
        if (card.rank === 13) place(el, x0 + i * fStep, 0, 10 + i, true);
        else el.style.display = "none";
      });
    });
    foundationLabel.textContent = `${state.done.length} of 8 runs complete`;
    foundationLabel.style.left = x0 + "px";
    foundationLabel.style.top = ch + 5 + "px";
    foundationLabel.style.textAlign = "left";

    // Stock, top right: one small stack per remaining deal
    const stockX = x0 + totalW - cw;
    const deals = Math.ceil(state.stock.length / 10);
    const stockSlot = tableEl.querySelector(".stock-slot");
    stockSlot.style.left = stockX + "px"; stockSlot.style.top = "0px";
    state.stock.forEach((card, i) => {
      const group = Math.floor(i / 10);
      const x = stockX - (deals - 1 - group) * cw * 0.16;
      place(els.get(card.id), x, 0, 10 + i, false, "stock-pile");
    });
    stockLabel.textContent = deals ? `${deals} deal${deals > 1 ? "s" : ""} left` : "No deals left";
    stockLabel.style.left = "auto";
    stockLabel.style.right = tableEl.clientWidth - (stockX + cw) + "px";
    stockLabel.style.top = ch + 5 + "px";

    // Tableau
    let maxBottom = 0;
    state.tableau.forEach((col, c) => {
      const x = colX(c);
      slotEls[c].style.left = x + "px";
      slotEls[c].style.top = topH + "px";
      let down = ch * 0.11, up = ch * 0.27;
      const nDown = col.filter((k) => !k.up).length, nUp = col.length - nDown;
      const needed = nDown * down + Math.max(0, nUp - 1) * up + ch;
      if (needed > availH && col.length > 1) {
        const f = Math.max((availH - ch) / (needed - ch), 0.55);
        down *= f; up *= f;
      }
      let y = topH;
      let runStart = col.length;
      while (runStart > 0 && isRun(col, runStart - 1)) runStart--;
      col.forEach((card, i) => {
        const el = els.get(card.id);
        place(el, x, y, 10 + i, card.up);
        if (i >= runStart && !state.won) el.classList.add("movable");
        if (i < col.length - 1) y += card.up ? up : down;
      });
      maxBottom = Math.max(maxBottom, y + ch);
    });
    tableEl.style.height = Math.max(maxBottom, topH + ch) + 24 + "px";
    updateStats();
  }

  // ---------- interaction ----------
  Cards.enableDrag(tableEl, {
    start(id, el) {
      if (state.won) return null;
      clearHints();
      const loc = locate(id);
      if (loc.where === "stock") { deal(); return null; }
      if (loc.where !== "tableau") return null;
      const col = state.tableau[loc.col];
      if (!col[loc.idx].up) return null;
      if (!isRun(col, loc.idx)) {
        Cards.shake(el);
        setMessage("Only cards of the same suit in order can be moved together.");
        return null;
      }
      return {
        els: col.slice(loc.idx).map((c) => els.get(c.id)),
        payload: { from: loc.col, idx: loc.idx },
      };
    },
    tap({ from, idx }) {
      const options = movesFrom(from, idx);
      const card = state.tableau[from][idx];
      // Prefer same-suit builds, then any build, then an empty column.
      options.sort((a, b) => b.score - a.score);
      const best = options.find((o) => state.tableau[o.to].length) || options[0];
      if (!best) {
        // movesFrom skips "pointless" moves; fall back to any legal one.
        for (let to = 0; to < 10; to++) {
          if (to !== from && state.tableau[to].length && canPlaceOn(card, state.tableau[to])) {
            moveRun(from, idx, to); return;
          }
        }
        Cards.shake(els.get(card.id));
        setMessage(`The ${Cards.label(card)} has nowhere to go right now.`);
        render();
        return;
      }
      moveRun(from, idx, best.to);
    },
    drop({ from, idx }, center) {
      const { cw, colX } = layout;
      let target = -1, bestD = Infinity;
      for (let c = 0; c < 10; c++) {
        const d = Math.abs(colX(c) + cw / 2 - center.x);
        if (d < bestD) { bestD = d; target = c; }
      }
      if (bestD > cw * 0.9 || target === from) return false;
      const card = state.tableau[from][idx];
      if (!canPlaceOn(card, state.tableau[target])) {
        const top = state.tableau[target][state.tableau[target].length - 1];
        setMessage(`The ${Cards.label(card)} can't go on the ${Cards.label(top)}.`);
        return false;
      }
      moveRun(from, idx, target);
      return true;
    },
    cancel() { render(); },
  });

  // ---------- UI chrome ----------
  let msgTimer;
  function setMessage(text) {
    const m = document.getElementById("message");
    m.textContent = text;
    clearTimeout(msgTimer);
    if (text) msgTimer = setTimeout(() => { m.textContent = ""; }, 4500);
  }

  function updateStats() {
    document.getElementById("moves").textContent = state.moves;
    document.getElementById("score").textContent = state.score;
    document.getElementById("time").textContent = Daily.formatTime(state.elapsed);
    document.getElementById("undoBtn").disabled = !state.history.length || state.won;
  }

  function updateModeUI() {
    const banner = document.getElementById("modeBanner");
    const btn = document.getElementById("modeBtn");
    if (mode === "daily") {
      document.getElementById("dateLabel").textContent = Daily.prettyDate(today);
      banner.hidden = true;
      btn.textContent = "Practice game";
    } else {
      document.getElementById("dateLabel").textContent = "Practice game";
      banner.hidden = false;
      banner.innerHTML = "Practice deal — doesn't count toward your streak.";
      btn.textContent = "Back to today's deal";
    }
  }

  function startDaily() {
    mode = "daily";
    const saved = load("spider:daily");
    if (!saved || saved.dateKey !== today || saved.seed !== today) state = newGame(today);
    updateModeUI();
    render();
    if (state.won) setTimeout(showAlreadySolved, 300);
  }

  function startPractice(fresh) {
    mode = "practice";
    const saved = !fresh && load("spider:practice");
    if (!saved || saved.won) state = newGame("practice-" + Math.floor(Math.random() * 1e9));
    save();
    updateModeUI();
    render();
  }

  function statsHTML() {
    const s = Daily.getStats(GAME);
    return `<div class="stat-row">
      <div><strong>${s.won}</strong>days solved</div>
      <div><strong>${Daily.currentStreak(GAME)}</strong>day streak</div>
      <div><strong>${s.bestTime === null ? "–" : Daily.formatTime(s.bestTime)}</strong>best time</div>
    </div>`;
  }

  function showWin() {
    if (mode === "daily") {
      Daily.recordWin(GAME, state.dateKey, state.elapsed);
      Cards.showModal(
        `<h2>You did it! 🎉</h2>
         <p>Today's Spider solved in <strong>${Daily.formatTime(state.elapsed)}</strong>
         with ${state.moves} moves (score ${state.score}).</p>${statsHTML()}`,
        [
          { label: "Play a practice game", action: () => startPractice(true) },
          { label: "Back to puzzles", primary: true, action: () => { location.href = "index.html"; } },
        ],
      );
    } else {
      Cards.showModal(
        `<h2>Solved! 🎉</h2><p>Practice deal finished in <strong>${Daily.formatTime(state.elapsed)}</strong>
         with ${state.moves} moves.</p>`,
        [
          { label: "Today's deal", action: startDaily },
          { label: "Another practice game", primary: true, action: () => startPractice(true) },
        ],
      );
    }
  }

  function showAlreadySolved() {
    Cards.showModal(
      `<h2>Already solved today ✓</h2><p>A new Spider deal arrives tomorrow.
       In the meantime you can play a practice game.</p>${statsHTML()}`,
      [
        { label: "Look at the board", action: () => {} },
        { label: "Practice game", primary: true, action: () => startPractice(false) },
      ],
    );
  }

  function showHelp() {
    Cards.showModal(
      `<h2>How to play Spider</h2>
       <p style="text-align:left">Build runs from <strong>King down to Ace in one suit</strong>.
       A finished run is cleared from the table. Clear all 8 runs to win.</p>
       <p style="text-align:left">• Any card can go on a card <strong>one rank higher</strong>, of either suit.<br>
       • A group can be moved together only if it's <strong>all one suit</strong> and in order.<br>
       • Any card or group can go into an empty column.<br>
       • Click the stock (top right) to deal one new card onto every column.</p>
       <p style="text-align:left"><strong>Tip:</strong> tap or click a card and it will jump to the best spot.
       Or drag it where you want it.</p>`,
      [{ label: "Let's play", primary: true }],
    );
  }

  document.getElementById("undoBtn").onclick = undo;
  document.getElementById("hintBtn").onclick = hint;
  document.getElementById("helpBtn").onclick = showHelp;
  document.getElementById("restartBtn").onclick = () => {
    Cards.showModal("<h2>Start over?</h2><p>This deal will go back to the beginning. Your timer keeps running.</p>", [
      { label: "Cancel" },
      { label: "Restart", primary: true, action: () => {
        const keep = state.elapsed, started = state.started;
        state = newGame(state.seed);
        state.elapsed = keep; state.started = started;
        save(); render(); setMessage("Back to the start of this deal.");
      } },
    ]);
  };
  document.getElementById("modeBtn").onclick = () => (mode === "daily" ? startPractice(false) : startDaily());

  document.addEventListener("keydown", (e) => {
    if (!document.getElementById("modal").hidden) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
    else if (e.key === "h" || e.key === "H") hint();
    else if (e.key === "d" || e.key === "D") deal();
  });

  // Timer: runs only while the game is in progress and the page is visible.
  setInterval(() => {
    if (state && state.started && !state.won && !document.hidden) {
      state.elapsed++;
      document.getElementById("time").textContent = Daily.formatTime(state.elapsed);
      if (state.elapsed % 5 === 0) save();
    }
  }, 1000);

  let resizeTimer;
  window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(render, 80); });

  buildElements();
  startDaily();
  if (!Daily.store.get("spider:seenHelp")) { Daily.store.set("spider:seenHelp", true); if (!state.won) showHelp(); }
})();
