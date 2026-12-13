// Shared game shell: daily vs practice mode, saving, undo, timer, stats, dialogs.
// Each game supplies its own rules and drawing through the `game` object.
//
// game = {
//   id, name,                         // "spider", "Spider"
//   helpHTML,                         // rules shown in the "?" dialog
//   newState(seed),                   // build a fresh puzzle from a seed string
//   snapshot(state) -> plain object   // compact copy for undo/saving
//   restore(snap, seed) -> state      // rebuild state from a snapshot
//   render(state, shell),             // draw everything
//   isWon(state),
//   init(shell)          (optional)   // wire up input once
//   hint(state, shell)   (optional)
//   extraStat(state)     (optional)   // {label, value} shown next to Moves
//   onKey(e, state, shell) (optional)
//   winDetail(state)     (optional)   // extra sentence for the win dialog
//   label(seed)          (optional)   // e.g. "Medium · 6×6" under the date
// }
const Shell = (() => {
  const HISTORY_LIMIT = 400;
  const SAVED_HISTORY = 80;

  function start(game) {
    const today = Daily.todayKey();
    const shell = {
      game, today, mode: "daily", seed: null,
      state: null, moves: 0, elapsed: 0, started: false, won: false, history: [],
    };
    const $ = (id) => document.getElementById(id);

    const saveKey = () => `${game.id}:${shell.mode}`;

    function save() {
      Daily.store.set(saveKey(), {
        seed: shell.seed, dateKey: today, moves: shell.moves, elapsed: shell.elapsed,
        started: shell.started, won: shell.won,
        snap: game.snapshot(shell.state),
        history: shell.won ? [] : shell.history.slice(-SAVED_HISTORY),
      });
    }

    function loadSaved(mode) {
      const s = Daily.store.get(`${game.id}:${mode}`);
      if (!s || !s.snap) return null;
      if (mode === "daily" && (s.dateKey !== today || s.seed !== today)) return null;
      try {
        return { ...s, state: game.restore(s.snap, s.seed) };
      } catch (err) {
        console.warn("Could not restore saved game", err);
        return null;
      }
    }

    function setGame(seed, saved) {
      shell.seed = seed;
      if (saved) {
        shell.state = saved.state;
        shell.moves = saved.moves || 0;
        shell.elapsed = saved.elapsed || 0;
        shell.started = !!saved.started;
        shell.won = !!saved.won;
        shell.history = saved.history || [];
      } else {
        shell.state = game.newState(seed);
        shell.moves = 0; shell.elapsed = 0; shell.started = false; shell.won = false;
        shell.history = [];
      }
    }

    // ---- actions ----
    // Run `mutate(state)`. Return false from it to cancel (nothing is recorded).
    shell.act = function (mutate, opts = {}) {
      if (shell.won) return false;
      const before = { g: game.snapshot(shell.state), m: shell.moves };
      const result = mutate(shell.state);
      if (result === false) {
        shell.state = game.restore(before.g, shell.seed);
        return false;
      }
      shell.history.push(before);
      if (shell.history.length > HISTORY_LIMIT) shell.history.shift();
      if (!shell.started) {
        shell.started = true;
        if (shell.mode === "daily") Daily.markPlayed(game.id, today);
      }
      if (opts.countMove !== false) shell.moves++;
      if (typeof result === "string") shell.message(result);
      else if (!opts.keepMessage) shell.message("");
      if (game.isWon(shell.state)) {
        shell.won = true;
        save();
        shell.render();
        setTimeout(showWin, opts.winDelay ?? 450);
        return true;
      }
      save();
      shell.render();
      return true;
    };

    shell.undo = function () {
      if (shell.won || !shell.history.length) { shell.message("Nothing to undo."); return; }
      const prev = shell.history.pop();
      shell.state = game.restore(prev.g, shell.seed);
      shell.moves = prev.m;
      shell.message("");
      save();
      shell.render();
    };

    shell.save = save;

    shell.render = function () {
      game.render(shell.state, shell);
      $("moves").textContent = shell.moves;
      $("time").textContent = Daily.formatTime(shell.elapsed);
      const extra = game.extraStat && game.extraStat(shell.state);
      const extraEl = $("extraStat");
      if (extraEl) {
        extraEl.hidden = !extra;
        if (extra) extraEl.innerHTML = `${extra.label} <strong>${extra.value}</strong>`;
      }
      const undoBtn = $("undoBtn");
      if (undoBtn) undoBtn.disabled = !shell.history.length || shell.won;
    };

    let msgTimer;
    shell.message = function (text, ms = 4500) {
      const m = $("message");
      if (!m) return;
      m.textContent = text || "";
      clearTimeout(msgTimer);
      if (text) msgTimer = setTimeout(() => { m.textContent = ""; }, ms);
    };

    // ---- modes ----
    function updateModeUI() {
      const banner = $("modeBanner");
      const btn = $("modeBtn");
      const extra = game.label ? " · " + game.label(shell.seed, shell.state) : "";
      if (shell.mode === "daily") {
        $("dateLabel").textContent = Daily.prettyDate(today) + extra;
        if (banner) banner.hidden = true;
        if (btn) btn.textContent = "Practice game";
      } else {
        $("dateLabel").textContent = "Practice game" + extra;
        if (banner) {
          banner.hidden = false;
          banner.textContent = "Practice puzzle — doesn't count toward your streak.";
        }
        if (btn) btn.textContent = "Back to today's puzzle";
      }
    }

    shell.startDaily = function () {
      shell.mode = "daily";
      setGame(today, loadSaved("daily"));
      updateModeUI();
      shell.message("");
      shell.render();
      if (shell.won) setTimeout(showAlreadySolved, 300);
    };

    shell.startPractice = function (fresh) {
      shell.mode = "practice";
      const saved = !fresh && loadSaved("practice");
      if (saved && !saved.won) setGame(saved.seed, saved);
      else setGame("practice-" + Math.floor(Math.random() * 1e9), null);
      save();
      updateModeUI();
      shell.message("");
      shell.render();
    };

    shell.restart = function () {
      Cards.showModal("<h2>Start over?</h2><p>This puzzle will go back to the beginning. Your timer keeps running.</p>", [
        { label: "Cancel" },
        { label: "Restart", primary: true, action: () => {
          const keep = shell.elapsed, started = shell.started;
          setGame(shell.seed, null);
          shell.elapsed = keep; shell.started = started;
          save(); shell.render(); shell.message("Back to the start.");
        } },
      ]);
    };

    // ---- dialogs ----
    function statsHTML() {
      const s = Daily.getStats(game.id);
      return `<div class="stat-row">
        <div><strong>${s.won}</strong>${s.won === 1 ? "day" : "days"} solved</div>
        <div><strong>${Daily.currentStreak(game.id)}</strong>day streak</div>
        <div><strong>${s.bestTime === null ? "–" : Daily.formatTime(s.bestTime)}</strong>best time</div>
      </div>`;
    }

    function showWin() {
      const detail = game.winDetail ? " " + game.winDetail(shell.state, shell) : "";
      if (shell.mode === "daily") {
        Daily.recordWin(game.id, today, shell.elapsed);
        Cards.showModal(
          `<h2>You did it! 🎉</h2>
           <p>Today's ${game.name} solved in <strong>${Daily.formatTime(shell.elapsed)}</strong>
           with ${shell.moves} moves.${detail}</p>${statsHTML()}`,
          [
            { label: "Play a practice game", action: () => shell.startPractice(true) },
            { label: "Back to puzzles", primary: true, action: () => { location.href = "index.html"; } },
          ],
        );
      } else {
        Cards.showModal(
          `<h2>Solved! 🎉</h2><p>Practice puzzle finished in <strong>${Daily.formatTime(shell.elapsed)}</strong>
           with ${shell.moves} moves.${detail}</p>`,
          [
            { label: "Today's puzzle", action: shell.startDaily },
            { label: "Another practice game", primary: true, action: () => shell.startPractice(true) },
          ],
        );
      }
    }

    function showAlreadySolved() {
      Cards.showModal(
        `<h2>Already solved today ✓</h2><p>A new ${game.name} arrives tomorrow.
         In the meantime you can play a practice game.</p>${statsHTML()}`,
        [
          { label: "Look at the board", action: () => {} },
          { label: "Practice game", primary: true, action: () => shell.startPractice(false) },
        ],
      );
    }

    // ---- "Was this winnable?" ----
    let worker = null;
    const solved = new Map();
    function runCheck(fromStart) {
      const state = fromStart ? game.newState(shell.seed) : shell.state;
      const input = game.solverInput(state);
      const cacheKey = fromStart ? "start:" + shell.seed : null;
      const show = (r) => {
        const where = fromStart ? "this deal" : "where you are now";
        let html;
        if (r.result === "win") {
          html = fromStart
            ? `<h2>Yes, it's winnable ✓</h2><p>There is a way to win this deal.</p>`
            : `<h2>Still winnable ✓</h2><p>You can still win from where you are now.</p>`;
        } else if (r.result === "lose") {
          html = fromStart
            ? `<h2>Not winnable</h2><p>No sequence of moves wins this deal — it was impossible from the start.</p>`
            : `<h2>No way to win from here</h2><p>Every possible line of play from this position gets stuck.
               Try <strong>Undo</strong> a few moves, or check whether the deal was winnable from the start.</p>`;
        } else {
          html = `<h2>Couldn't tell</h2><p>There were too many possibilities to try them all in time, so I can't say
            for sure whether ${where} can be won.${game.id === "fortythieves" ? " That happens often with Forty Thieves." : ""}</p>`;
        }
        html += `<p class="fine">The checker plays with every card known, including face-down cards and the stock.</p>`;
        Cards.showModal(html, [{ label: "OK", primary: true }]);
      };
      if (cacheKey && solved.has(cacheKey)) { show(solved.get(cacheKey)); return; }
      if (worker) worker.terminate();
      try { worker = new Worker("js/solver-worker.js"); }
      catch (err) { Cards.showModal("<h2>Sorry</h2><p>The checker couldn't start in this browser.</p>", [{ label: "OK" }]); return; }
      const w = worker;
      Cards.showModal(`<h2>Checking…</h2><p>Trying every line of play. This can take up to half a minute.</p>
        <div class="spinner" aria-hidden="true"></div>`,
        [{ label: "Cancel", action: () => { w.terminate(); if (worker === w) worker = null; } }]);
      w.onmessage = (e) => {
        if (worker !== w) return;
        worker = null;
        w.terminate();
        if (cacheKey && e.data.result !== "unknown") solved.set(cacheKey, e.data);
        show(e.data);
      };
      w.onerror = () => {
        if (worker !== w) return;
        worker = null;
        Cards.showModal("<h2>Sorry</h2><p>Something went wrong while checking.</p>", [{ label: "OK" }]);
      };
      w.postMessage({ game: game.id, deal: input, timeLimitMs: 28000 });
    }

    shell.checkWinnable = function () {
      if (shell.started && !shell.won) {
        Cards.showModal(`<h2>Is it winnable?</h2><p>Check the whole deal from the start, or from where you are now?</p>`, [
          { label: "From where I am now", action: () => runCheck(false) },
          { label: "From the start", primary: true, action: () => runCheck(true) },
        ]);
      } else {
        runCheck(true);
      }
    };

    shell.showHelp = function () {
      Cards.showModal(`<div class="help">${game.helpHTML}</div>`, [{ label: "Let's play", primary: true }]);
    };

    // ---- wiring ----
    const bind = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
    bind("undoBtn", () => shell.undo());
    bind("hintBtn", () => { if (!shell.won && game.hint) game.hint(shell.state, shell); });
    bind("restartBtn", () => shell.restart());
    bind("helpBtn", () => shell.showHelp());
    if (game.solverInput) {
      const btn = document.createElement("button");
      btn.id = "winnableBtn";
      btn.title = "Was this deal winnable?";
      btn.textContent = "Winnable?";
      btn.onclick = () => shell.checkWinnable();
      const before = $("restartBtn");
      before.parentNode.insertBefore(btn, before);
    }
    bind("modeBtn", () => (shell.mode === "daily" ? shell.startPractice(false) : shell.startDaily()));

    document.addEventListener("keydown", (e) => {
      if (!$("modal").hidden) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); shell.undo(); return; }
      if (game.onKey) game.onKey(e, shell.state, shell);
    });

    setInterval(() => {
      if (shell.state && shell.started && !shell.won && !document.hidden) {
        shell.elapsed++;
        $("time").textContent = Daily.formatTime(shell.elapsed);
        if (shell.elapsed % 5 === 0) save();
      }
    }, 1000);

    let resizeTimer;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => shell.state && shell.render(), 80);
    });

    if (game.init) game.init(shell);
    shell.startDaily();
    const seenKey = `${game.id}:seenHelp`;
    if (!Daily.store.get(seenKey)) {
      Daily.store.set(seenKey, true);
      if (!shell.won) shell.showHelp();
    }
    return shell;
  }

  return { start };
})();
