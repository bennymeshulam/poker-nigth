// Texas Hold'em odds. A card is 0..51: rank = card >> 2 (0 is a two, 12 is an ace), suit = card & 3.
window.pokerOdds = (() => {
  // Highest straight in a rank mask, as the bit of its top card (ace also counts low), or 0.
  const straight = mask => {
    const m = mask << 1 | mask >> 12;
    for (let top = 13; top >= 4; top--) if ((m >> (top - 4) & 31) === 31) return top;
    return 0;
  };
  // The n highest ranks of a mask packed into one comparable number.
  const tops = (mask, n) => {
    let out = 0;
    for (let r = 12; n; r--) {
      if (r < 0) { out <<= 4; n--; } else if (mask >> r & 1) { out = out << 4 | r; n--; }
    }
    return out;
  };
  const count = new Uint8Array(13), suits = new Uint16Array(4), suitCount = new Uint8Array(4);
  // Best five of the given cards: a bigger number is a better hand, score >> 20 is its category.
  const score = cards => {
    count.fill(0); suits.fill(0); suitCount.fill(0);
    let all = 0;
    for (const c of cards) { count[c >> 2]++; suits[c & 3] |= 1 << (c >> 2); suitCount[c & 3]++; all |= 1 << (c >> 2); }
    let flush = -1;
    for (let s = 0; s < 4; s++) if (suitCount[s] >= 5) flush = s;
    if (flush >= 0) { const t = straight(suits[flush]); if (t) return 8 << 20 | t; }
    let four = -1, three = -1, two = -1, two2 = -1;
    for (let r = 12; r >= 0; r--) {
      if (count[r] === 4) { if (four < 0) four = r; }
      else if (count[r] === 3 && three < 0) three = r;
      else if (count[r] >= 2) { if (two < 0) two = r; else if (two2 < 0) two2 = r; }
    }
    if (four >= 0) return 7 << 20 | four << 4 | tops(all & ~(1 << four), 1);
    if (three >= 0 && two >= 0) return 6 << 20 | three << 4 | two;
    if (flush >= 0) return 5 << 20 | tops(suits[flush], 5);
    const t = straight(all);
    if (t) return 4 << 20 | t;
    if (three >= 0) return 3 << 20 | three << 8 | tops(all & ~(1 << three), 2);
    if (two2 >= 0) return 2 << 20 | two << 8 | two2 << 4 | tops(all & ~(1 << two | 1 << two2), 1);
    if (two >= 0) return 1 << 20 | two << 12 | tops(all & ~(1 << two), 3);
    return tops(all, 5);
  };

  // Calls done([{ win, tie }]) in percent. With up to two cards to come every board is checked;
  // before the flop it samples. Returns a function that cancels the run.
  const run = (hands, board, done, samples = 120000) => {
    const used = new Set([...hands.flat(), ...board]), deck = [];
    for (let c = 0; c < 52; c++) if (!used.has(c)) deck.push(c);
    const need = 5 - board.length, win = hands.map(() => 0), tie = hands.map(() => 0);
    const seven = hands.map(h => [...h, ...board, 0, 0, 0, 0, 0].slice(0, 7)), at = 2 + board.length;
    const pts = hands.map(() => 0);
    let total = 0, stop = false;
    const play = next => {
      let best = -1, n = 0;
      for (let i = 0; i < seven.length; i++) {
        for (let k = 0; k < need; k++) seven[i][at + k] = next[k];
        const p = pts[i] = score(seven[i]);
        if (p > best) { best = p; n = 1; } else if (p === best) n++;
      }
      for (let i = 0; i < pts.length; i++) if (pts[i] === best) (n === 1 ? win : tie)[i]++;
      total++;
    };
    const finish = () => done(hands.map((_, i) => ({ win: win[i] / total * 100, tie: tie[i] / total * 100 })));
    const step = () => {
      if (stop) return;
      if (need <= 2) {
        if (!need) play([]);
        else for (let a = 0; a < deck.length; a++) {
          if (need === 1) play([deck[a]]);
          else for (let b = a + 1; b < deck.length; b++) play([deck[a], deck[b]]);
        }
        return finish();
      }
      const until = performance.now() + 14;
      while (total < samples && performance.now() < until) {
        for (let n = 0; n < 200; n++) {
          for (let k = 0; k < need; k++) {
            const j = k + Math.floor(Math.random() * (deck.length - k)), c = deck[k];
            deck[k] = deck[j]; deck[j] = c;
          }
          play(deck);
        }
      }
      total < samples ? setTimeout(step) : finish();
    };
    setTimeout(step);
    return () => { stop = true; };
  };
  return { score, run };
})();
