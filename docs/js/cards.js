// Shared playing-card tools for the solitaire games.
const Cards = (() => {
  const SUIT_SYMBOL = { S: "♠", H: "♥", D: "♦", C: "♣" };
  const RED = new Set(["H", "D"]);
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
    const sym = SUIT_SYMBOL[card.suit];
    const center = card.rank > 10
      ? `<div class="face-letter">${rank}<br><small>${sym}</small></div>`
      : `<div class="pip">${sym}</div>`;
    el.innerHTML = `<span class="corner">${rank}</span><span class="corner-suit">${sym}</span>${center}`;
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
  // handlers.tap(payload)
  // handlers.drop(payload, {x, y}) -> true if a move happened (center of the lead card, page coords)
  // handlers.cancel() -> put cards back (usually just re-render)
  function enableDrag(container, handlers) {
    let drag = null;
    const THRESHOLD = 6;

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
      if (!d.moved) { handlers.tap(d.res.payload); return; }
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

  return { SUIT_SYMBOL, makeDeck, isRed, label, createElement, showModal, hideModal, enableDrag, shake };
})();
