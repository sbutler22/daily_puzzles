// Shared board for number-grid puzzles (KenKen, Sudoku): selection, typing, notes,
// number pad, conflict highlighting, check and hint. Builds a `game` object for Shell.
//
// cfg = {
//   id, name, helpHTML,
//   makePuzzle(seed) -> { n, givens[], solution[], region[], cageLabel{cell: text}, groups[[cells]], label }
//   badCells(puz, vals) (optional) -> Set of cells whose cage math is wrong (when complete)
// }
const GridGame = (() => {
  function create(cfg) {
    const boardEl = document.getElementById("board");
    const padEl = document.getElementById("pad");
    const cache = new Map();
    let shell, sel = -1, notesMode = false, builtFor = null, cellEls = [];

    const puzzleFor = (seed) => {
      if (!cache.has(seed)) cache.set(seed, cfg.makePuzzle(seed));
      return cache.get(seed);
    };

    function peersOf(puz, i) {
      const set = new Set();
      puz.groups.forEach((g) => { if (g.includes(i)) g.forEach((j) => j !== i && set.add(j)); });
      return set;
    }

    // ---------- building the board ----------
    function build(puz) {
      sel = -1;
      const n = puz.n;
      boardEl.innerHTML = "";
      boardEl.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
      boardEl.dataset.n = n;
      cellEls = [];
      for (let i = 0; i < n * n; i++) {
        const r = Math.floor(i / n), c = i % n;
        const el = document.createElement("div");
        el.className = "cell";
        el.setAttribute("role", "gridcell");
        if (c < n - 1 && puz.region[i] !== puz.region[i + 1]) el.classList.add("edge-r");
        if (r < n - 1 && puz.region[i] !== puz.region[i + n]) el.classList.add("edge-b");
        if (puz.givens[i]) el.classList.add("given");
        const lab = puz.cageLabel[i];
        el.innerHTML = `${lab ? `<span class="cage">${lab}</span>` : ""}<span class="val"></span><div class="notes"></div>`;
        el.addEventListener("pointerdown", (e) => { e.preventDefault(); select(i); });
        boardEl.appendChild(el);
        cellEls.push(el);
      }
      padEl.innerHTML = "";
      const nums = document.createElement("div");
      nums.className = "pad-row";
      const tools = document.createElement("div");
      tools.className = "pad-row";
      padEl.append(nums, tools);
      for (let d = 1; d <= n; d++) {
        const b = document.createElement("button");
        b.className = "num";
        b.textContent = d;
        b.onclick = () => enter(d);
        nums.appendChild(b);
      }
      const erase = document.createElement("button");
      erase.className = "tool";
      erase.innerHTML = "&#9003; Erase";
      erase.onclick = () => clearCell();
      const notes = document.createElement("button");
      notes.className = "tool notes-toggle";
      notes.id = "notesBtn";
      notes.onclick = () => { notesMode = !notesMode; updateNotesBtn(); };
      tools.append(erase, notes);
      updateNotesBtn();
      builtFor = puz;
    }

    function updateNotesBtn() {
      const b = document.getElementById("notesBtn");
      if (!b) return;
      b.innerHTML = notesMode ? "&#9998; Notes: <strong>On</strong>" : "&#9998; Notes: Off";
      b.classList.toggle("on", notesMode);
      boardEl.classList.toggle("notes-mode", notesMode);
    }

    function sizeBoard(n) {
      const top = boardEl.getBoundingClientRect().top + window.scrollY;
      const avail = window.innerHeight - top - 160;
      const size = Math.max(270, Math.min(560, window.innerWidth - 24, avail));
      boardEl.style.width = size + "px";
      boardEl.style.height = size + "px";
      boardEl.style.setProperty("--cell", size / n + "px");
    }

    function select(i) {
      if (shell.won) return;
      sel = i;
      game.render(shell.state, shell);
    }

    // ---------- editing ----------
    function enter(d) {
      const s = shell.state, puz = s.puz;
      if (shell.won) return;
      if (sel < 0) { shell.message("Pick a square first."); return; }
      if (puz.givens[sel]) { shell.message("That number is part of the puzzle."); return; }
      if (notesMode) {
        if (s.vals[sel]) { shell.message("Erase the number first to add notes there."); return; }
        shell.act((st) => { st.notes[sel] ^= 1 << d; }, { countMove: false });
        return;
      }
      shell.act((st) => {
        if (st.vals[sel] === d) { st.vals[sel] = 0; return; }
        st.vals[sel] = d;
        st.notes[sel] = 0;
        peersOf(puz, sel).forEach((j) => { st.notes[j] &= ~(1 << d); });
      });
    }
    function clearCell() {
      const s = shell.state;
      if (shell.won || sel < 0 || s.puz.givens[sel]) return;
      if (!s.vals[sel] && !s.notes[sel]) return;
      shell.act((st) => { st.vals[sel] = 0; st.notes[sel] = 0; });
    }

    function moveSel(dr, dc) {
      const n = shell.state.puz.n;
      if (sel < 0) { select(0); return; }
      const r = (Math.floor(sel / n) + dr + n) % n, c = ((sel % n) + dc + n) % n;
      select(r * n + c);
    }

    function conflicts(puz, vals) {
      const bad = new Set();
      puz.groups.forEach((g) => {
        const seen = new Map();
        g.forEach((i) => {
          const v = vals[i];
          if (!v) return;
          if (seen.has(v)) { bad.add(i); bad.add(seen.get(v)); } else seen.set(v, i);
        });
      });
      return bad;
    }

    // ---------- the game object for Shell ----------
    const game = {
      id: cfg.id,
      name: cfg.name,
      helpHTML: cfg.helpHTML,
      label: (seed) => puzzleFor(seed).label,

      newState(seed) {
        const puz = puzzleFor(seed);
        sel = -1;
        return { puz, vals: puz.givens.slice(), notes: new Array(puz.n * puz.n).fill(0), hints: 0 };
      },
      snapshot: (s) => ({ v: s.vals.slice(), no: s.notes.slice(), h: s.hints }),
      restore: (p, seed) => ({ puz: puzzleFor(seed), vals: p.v.slice(), notes: p.no.slice(), h: p.h, hints: p.h }),
      isWon: (s) => s.vals.every((v, i) => v === s.puz.solution[i]),
      extraStat: (s) => (s.hints ? { label: "Hints", value: s.hints } : null),
      winDetail: (s) => (s.hints ? `You used ${s.hints} hint${s.hints > 1 ? "s" : ""}.` : "No hints needed!"),

      render(s, sh) {
        const puz = s.puz, n = puz.n;
        if (builtFor !== puz) build(puz);
        sizeBoard(n);
        boardEl.classList.toggle("solved", sh.won);
        const bad = conflicts(puz, s.vals);
        const cageBad = cfg.badCells ? cfg.badCells(puz, s.vals) : new Set();
        const selVal = sel >= 0 ? s.vals[sel] : 0;
        const peers = sel >= 0 ? peersOf(puz, sel) : new Set();
        const counts = new Array(n + 1).fill(0);
        s.vals.forEach((v) => { if (v) counts[v]++; });
        cellEls.forEach((el, i) => {
          const v = s.vals[i];
          el.querySelector(".val").textContent = v || "";
          const notesEl = el.querySelector(".notes");
          if (!v && s.notes[i]) {
            notesEl.dataset.n = n;
            let h = "";
            for (let d = 1; d <= n; d++) h += `<span>${s.notes[i] & (1 << d) ? d : ""}</span>`;
            notesEl.innerHTML = h;
          } else notesEl.innerHTML = "";
          el.classList.toggle("selected", i === sel && !sh.won);
          el.classList.toggle("peer", peers.has(i) && !sh.won);
          el.classList.toggle("same", !!v && v === selVal && i !== sel && !sh.won);
          el.classList.toggle("conflict", bad.has(i));
          el.classList.toggle("cage-bad", cageBad.has(i));
        });
        padEl.querySelectorAll("button.num").forEach((b, k) => {
          b.classList.toggle("complete", counts[k + 1] >= n);
        });
      },

      hint(s, sh) {
        const puz = s.puz;
        const wrong = (i) => s.vals[i] !== puz.solution[i];
        let target = sel >= 0 && wrong(sel) ? sel : -1;
        if (target < 0) target = s.vals.findIndex((v, i) => v && wrong(i));
        if (target < 0) {
          // pick the empty square with the fewest possibilities, so the hint is useful
          let best = -1, bestK = 99;
          s.vals.forEach((v, i) => {
            if (v) return;
            const used = new Set([...peersOf(puz, i)].map((j) => s.vals[j]));
            const k = puz.n - [...used].filter(Boolean).length;
            if (k < bestK) { bestK = k; best = i; }
          });
          target = best;
        }
        if (target < 0) return;
        sel = target;
        shell.act((st) => {
          st.vals[target] = puz.solution[target];
          st.notes[target] = 0;
          peersOf(puz, target).forEach((j) => { st.notes[j] &= ~(1 << puz.solution[target]); });
          st.hints++;
          return "Filled in one square for you.";
        });
      },

      onKey(e, s, sh) {
        const n = s.puz.n;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const k = e.key;
        if (/^[1-9]$/.test(k) && Number(k) <= n) { enter(Number(k)); e.preventDefault(); }
        else if (k === "Backspace" || k === "Delete" || k === "0") { clearCell(); e.preventDefault(); }
        else if (k === "ArrowUp") { moveSel(-1, 0); e.preventDefault(); }
        else if (k === "ArrowDown") { moveSel(1, 0); e.preventDefault(); }
        else if (k === "ArrowLeft") { moveSel(0, -1); e.preventDefault(); }
        else if (k === "ArrowRight") { moveSel(0, 1); e.preventDefault(); }
        else if (k === "n" || k === "N" || k === " ") { notesMode = !notesMode; updateNotesBtn(); e.preventDefault(); }
        else if (k === "h" || k === "H") game.hint(s, sh);
      },

      init(sh) {
        shell = sh;
        document.getElementById("checkBtn").onclick = () => {
          const s = shell.state;
          if (shell.won) return;
          const wrong = [];
          s.vals.forEach((v, i) => { if (v && v !== s.puz.solution[i]) wrong.push(i); });
          if (!wrong.length) {
            shell.message(s.vals.some((v) => !v) ? "Everything so far is correct. 👍" : "All correct!");
            return;
          }
          wrong.forEach((i) => cellEls[i].classList.add("wrong"));
          setTimeout(() => cellEls.forEach((el) => el.classList.remove("wrong")), 2500);
          shell.message(`${wrong.length} square${wrong.length > 1 ? "s are" : " is"} wrong (shown in red).`);
        };
      },
    };
    return game;
  }
  return { create };
})();
