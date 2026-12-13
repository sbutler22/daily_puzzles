// Shared playing-card tools for the solitaire games.
const Cards = (() => {
  const SUIT_SYMBOL = { S: "♠", H: "♥", D: "♦", C: "♣" };
  const RED = new Set(["H", "D"]);
  const SUIT_FILE = { S: "spade", H: "heart", D: "diamond", C: "club" };
  const RANK_FILE = [null, "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "jack", "queen", "king"];
  const RANK_LABEL = [null, "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

  // Build a deck: `suits` is a list like ["S","H"]; `copies` is how many of each suit.
  function makeDeck(suits, copies) {
    const deck = [];
    let id = 0;
    for (let c = 0; c < copies; c++)
      for (const s of suits)
        for (let r = 1; r <= 13; r++) deck.push({ id: id++, rank: r, suit: s, up: false });
    return deck;
  }

  function isRed(card) { return RED.has(card.suit); }

  function label(card) { return RANK_LABEL[card.rank] + SUIT_SYMBOL[card.suit]; }

  function createElement(card) {
    const el = document.createElement("div");
    el.className = "card " + (isRed(card) ? "red" : "black");
    el.dataset.id = card.id;
    const rank = RANK_LABEL[card.rank];
    const file = `${SUIT_FILE[card.suit]}_${RANK_FILE[card.rank]}`;
    el.innerHTML = `<img src="img/cards/${file}.webp?v=4" alt="" draggable="false">`;
    el.setAttribute("aria-label", `${rank} of ${{ S: "spades", H: "hearts", D: "diamonds", C: "clubs" }[card.suit]}`);
    return el;
  }

  // ---------- Modal ----------
  function showModal(html, buttons) {
    const modal = document.getElementById("modal");
    document.getElementById("modalBody").innerHTML = html;
    const bar = document.getElementById("modalButtons");
    bar.innerHTML = "";
    buttons.forEach((b, i) => {
      const btn = document.createElement("button");
      btn.textContent = b.label;
      if (b.primary) btn.className = "primary";
      btn.onclick = () => { hideModal(); b.action && b.action(); };
      bar.appendChild(btn);
      if (i === buttons.length - 1) setTimeout(() => btn.focus(), 30);
    });
    modal.hidden = false;
  }
  function hideModal() { document.getElementById("modal").hidden = true; }

  // ---------- Drag & tap ----------
  // handlers.start(cardId) -> { els: [elements to move], payload } or null
  // handlers.tap(payload)            called on a double-click / double-tap
  // handlers.drop(payload, {x, y}) -> true if a move happened (center of the lead card, page coords)
  // handlers.cancel() -> put cards back (usually just re-render)
  function enableDrag(container, handlers) {
    let drag = null;
    let lastTap = null;
    const THRESHOLD = 6;
    const DOUBLE_MS = 450;

    container.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || drag) return;
      const el = e.target.closest(".card");
      if (!el) return;
      const res = handlers.start(Number(el.dataset.id), el);
      if (!res) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      drag = {
        el, res, pointerId: e.pointerId,
        x0: e.clientX, y0: e.clientY, moved: false,
        origin: res.els.map((c) => ({ c, left: parseFloat(c.style.left), top: parseFloat(c.style.top), z: c.style.zIndex })),
      };
    });

    container.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (!drag.moved && Math.hypot(dx, dy) < THRESHOLD) return;
      if (!drag.moved) {
        drag.moved = true;
        drag.origin.forEach((o, i) => { o.c.classList.add("dragging"); o.c.style.zIndex = 2000 + i; });
      }
      drag.origin.forEach((o) => {
        o.c.style.left = o.left + dx + "px";
        o.c.style.top = o.top + dy + "px";
      });
    });

    function finish(e, cancelled) {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const d = drag;
      drag = null;
      d.origin.forEach((o) => o.c.classList.remove("dragging"));
      if (cancelled) { handlers.cancel(); return; }
      if (!d.moved) {
        const now = Date.now();
        const id = d.el.dataset.id;
        if (lastTap && lastTap.id === id && now - lastTap.t < DOUBLE_MS) {
          lastTap = null;
          handlers.tap(d.res.payload);
        } else {
          lastTap = { id, t: now };
        }
        return;
      }
      lastTap = null;
      const lead = d.origin[0];
      const cw = lead.c.offsetWidth, ch = lead.c.offsetHeight;
      const center = {
        x: parseFloat(lead.c.style.left) + cw / 2,
        y: parseFloat(lead.c.style.top) + ch / 2,
      };
      if (!handlers.drop(d.res.payload, center)) handlers.cancel();
    }
    container.addEventListener("pointerup", (e) => finish(e, false));
    container.addEventListener("pointercancel", (e) => finish(e, true));
  }

  function shake(el) {
    if (!el) return;
    el.classList.remove("shake");
    void el.offsetWidth;
    el.classList.add("shake");
  }

  // ---------- Table helper: one element per card, plus named empty slots and labels ----------
  function createTable(tableEl, deckTemplate) {
    tableEl.innerHTML = "";
    const els = new Map();
    const slots = new Map();
    const labels = new Map();
    const t = { el: tableEl, els, layout: null };

    t.slot = (name, cls = "") => {
      if (!slots.has(name)) {
        const s = document.createElement("div");
        s.className = "slot " + cls;
        tableEl.insertBefore(s, tableEl.firstChild);
        slots.set(name, s);
      }
      return slots.get(name);
    };
    t.label = (name) => {
      if (!labels.has(name)) {
        const l = document.createElement("div");
        l.className = "pile-label";
        tableEl.appendChild(l);
        labels.set(name, l);
      }
      return labels.get(name);
    };
    t.placeSlot = (name, x, y, cls) => {
      const s = t.slot(name, cls);
      if (cls) cls.split(" ").forEach((c) => c && s.classList.add(c));
      s.style.left = x + "px"; s.style.top = y + "px"; s.style.display = "";
      return s;
    };
    deckTemplate.forEach((c) => {
      const el = createElement(c);
      tableEl.appendChild(el);
      els.set(c.id, el);
    });
    // Cards glide to their new spot. While a card is moving it is lifted above
    // everything else, so it never slides underneath other cards.
    const MOVE_MS = 340;
    t.place = (card, x, y, z, up, extraClass, scale = 1) => {
      const el = els.get(card.id);
      const moving = el._x !== undefined && el.style.display !== "none" &&
        (Math.abs(el._x - x) > 0.5 || Math.abs(el._y - y) > 0.5);
      el._x = x; el._y = y;
      el.style.left = x + "px";
      el.style.top = y + "px";
      clearTimeout(el._zTimer);
      if (moving) {
        el.style.zIndex = 1000 + z;
        el._zTimer = setTimeout(() => { el.style.zIndex = z; }, MOVE_MS + 40);
      } else {
        el.style.zIndex = z;
      }
      el.style.display = "";
      el.style.transform = scale === 1 ? "" : `scale(${scale})`;
      el.classList.toggle("down", !up);
      el.classList.remove("movable", "stock-pile");
      if (extraClass) el.classList.add(extraClass);
      return el;
    };
    t.hide = (card) => { els.get(card.id).style.display = "none"; };
    t.cardEl = (card) => els.get(card.id);

    // Card size and column positions for `ncols` columns across the table.
    t.computeLayout = (ncols, maxCw = 104) => {
      const pad = 12;
      const innerW = tableEl.clientWidth - pad * 2;
      const gap = Math.max(4, innerW * 0.012);
      const cw = Math.min(maxCw, (innerW - (ncols - 1) * gap) / ncols);
      const ch = cw * 1.457;
      const totalW = ncols * cw + (ncols - 1) * gap;
      const x0 = pad + (innerW - totalW) / 2;
      const topH = ch + 30;
      const viewTop = tableEl.getBoundingClientRect().top + window.scrollY;
      const availH = Math.max(ch * 3, window.innerHeight - viewTop - topH - 16);
      tableEl.style.setProperty("--cw", cw + "px");
      tableEl.style.setProperty("--ch", ch + "px");
      t.layout = { ncols, cw, ch, gap, x0, totalW, topH, availH, colX: (i) => x0 + i * (cw + gap) };
      return t.layout;
    };

    // Lay out a fanned column; squeezes the spacing when it would run off the screen.
    // Returns the y position of the bottom edge.
    // The corner index (rank with the suit under it) takes the top 26% of a card,
    // so face-up cards are never squeezed closer than that. Long columns make the page scroll.
    const UP_MIN = 0.27, UP_FULL = 0.3, DOWN_MIN = 0.06, DOWN_FULL = 0.11;
    t.layColumn = (col, x, y0, zBase, movableFrom = Infinity) => {
      const { ch, availH } = t.layout;
      let down = ch * DOWN_FULL, up = ch * UP_FULL;
      const nDown = col.filter((k) => !k.up).length;
      const nUp = col.length - nDown;
      const height = () => nDown * down + Math.max(0, nUp - 1) * up + ch;
      if (height() > availH) down = ch * DOWN_MIN;
      if (height() > availH && nUp > 1) {
        up = Math.max(ch * UP_MIN, (availH - ch - nDown * down) / (nUp - 1));
      }
      let y = y0;
      col.forEach((card, i) => {
        const el = t.place(card, x, y, zBase + i, card.up);
        if (i >= movableFrom) el.classList.add("movable");
        if (i < col.length - 1) y += card.up ? up : down;
      });
      return y + ch;
    };

    // Which column (0..ncols-1) a dropped card's center is over, or -1.
    t.columnAt = (centerX) => {
      const { ncols, cw, colX } = t.layout;
      let best = -1, bestD = Infinity;
      for (let c = 0; c < ncols; c++) {
        const d = Math.abs(colX(c) + cw / 2 - centerX);
        if (d < bestD) { bestD = d; best = c; }
      }
      return bestD <= cw * 0.9 ? best : -1;
    };

    t.clearHints = () => tableEl.querySelectorAll(".hint").forEach((e) => e.classList.remove("hint"));
    t.flash = (elsToFlash, ms = 1800) => {
      t.clearHints();
      elsToFlash.filter(Boolean).forEach((e) => e.classList.add("hint"));
      setTimeout(t.clearHints, ms);
    };
    return t;
  }

  // Compact encoding of a card (id + face-up flag) for snapshots.
  const enc = (c) => c.id * 2 + (c.up ? 1 : 0);
  function decoder(template) {
    return (code) => {
      const t = template[code >> 1];
      return { id: t.id, rank: t.rank, suit: t.suit, up: !!(code & 1) };
    };
  }

  return { SUIT_SYMBOL, makeDeck, isRed, label, createElement, showModal, hideModal, enableDrag, shake,
    createTable, enc, decoder };
})();
