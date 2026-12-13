// Shared helpers for every game: dates, seeded randomness, saving, stats.
const Daily = (() => {
  const PREFIX = "dailypuzzles:";

  // "2026-12-13" in the visitor's local time zone, so a new puzzle appears at local midnight.
  function todayKey(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function addDays(key, n) {
    const [y, m, d] = key.split("-").map(Number);
    return todayKey(new Date(y, m - 1, d + n));
  }

  function prettyDate(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(undefined, {
      weekday: "long", month: "long", day: "numeric",
    });
  }

  // Turn a string into a 32-bit seed, then a fast deterministic random generator.
  function hashString(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Same game + same seed string => same puzzle for everyone.
  function rng(game, seedStr) {
    return mulberry32(hashString(game + "|" + seedStr));
  }

  function shuffle(arr, rand) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // localStorage can be unavailable (private browsing etc.), so never let it crash a game.
  const store = {
    get(key, fallback = null) {
      try {
        const v = localStorage.getItem(PREFIX + key);
        return v === null ? fallback : JSON.parse(v);
      } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch {}
    },
    remove(key) {
      try { localStorage.removeItem(PREFIX + key); } catch {}
    },
  };

  function formatTime(sec) {
    sec = Math.floor(sec);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = String(sec % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
  }

  // ---- Stats per game: played, won, streak of consecutive daily wins, best time ----
  function getStats(game) {
    return store.get("stats:" + game, {
      played: 0, won: 0, streak: 0, bestStreak: 0,
      lastWinDate: null, bestTime: null, playedDates: [],
    });
  }

  function markPlayed(game, dateKey) {
    const s = getStats(game);
    if (!s.playedDates.includes(dateKey)) {
      s.playedDates.push(dateKey);
      s.playedDates = s.playedDates.slice(-400);
      s.played++;
      store.set("stats:" + game, s);
    }
  }

  function recordWin(game, dateKey, seconds) {
    const s = getStats(game);
    if (s.lastWinDate === dateKey) return s; // already counted
    s.won++;
    s.streak = s.lastWinDate === addDays(dateKey, -1) ? s.streak + 1 : 1;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    s.lastWinDate = dateKey;
    if (s.bestTime === null || seconds < s.bestTime) s.bestTime = seconds;
    store.set("stats:" + game, s);
    store.set(`solved:${game}:${dateKey}`, true);
    return s;
  }

  function currentStreak(game) {
    const s = getStats(game);
    const today = todayKey();
    if (s.lastWinDate === today || s.lastWinDate === addDays(today, -1)) return s.streak;
    return 0;
  }

  function isSolved(game, dateKey = todayKey()) {
    return !!store.get(`solved:${game}:${dateKey}`, false);
  }

  return {
    todayKey, addDays, prettyDate, rng, shuffle, store, formatTime,
    getStats, markPlayed, recordWin, currentStreak, isSolved,
  };
})();
