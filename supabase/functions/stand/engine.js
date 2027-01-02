// GENERATED from public/stand/index.html (script id="engine") by build; tests/stand-online.test.ts checks that they agree.
/* ===== ENGINE: chess rules, stands and the computer player. No page access: it also runs in a worker. =====
   Squares are 0..63, a1 = 0, h8 = 63. Pieces: 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king; black is negative. */
const Core = (() => {
  const STANDS = {
    // To add a stand: list its abilities here and give each one a rule in `ATTACKS` and a scene in `SCENES`.
    // `ms` is how long its stopped time lasts.
    world: { name: 'THE WORLD', abilities: ['stop', 'muda', 'knives', 'donut', 'roller'], ms: 9000, cry: 'ZA WARUDO!' },
    star: { name: 'STAR PLATINUM', abilities: ['stop', 'ora', 'finger', 'dodge', 'bullet'], ms: 5000, cry: 'STAR PLATINUM: THE WORLD!' },
    // `limit` is how often an ability works in one game.
    d4c: { name: 'D4C', abilities: ['flag', 'collapse', 'train', 'swap', 'clones'], limit: { train: 3, swap: 1 } },
    kc: { name: 'KING CRIMSON', abilities: ['erase', 'epitaph', 'pierce', 'mist'], ms: 10000 },
    // Tusk grows during the game: see LOCKS.
    tusk: { name: 'TUSK', abilities: ['nail', 'hole', 'worm', 'spin', 'barrage'] },
  };
  const ATTACKS = ['muda', 'knives', 'donut', 'roller', 'ora', 'finger', 'bullet', 'collapse', 'pierce', 'nail', 'spin', 'barrage'];
  const SPECIAL = ['flag', 'train', 'swap', 'clones', 'erase', 'epitaph', 'mist', 'hole', 'worm'];
  const COPIES = 3, GHOST_MOVES = 5; // ghostly copies made at once, and the moves each of them lives for
  const GLIDE = 5, PIERCE_REACH = 2; // how far King Crimson's king goes in one step of erased time, and how far its hand reaches
  const TOOK = 3, TRAP_TURNS = 2, ICE_TURNS = 3; // captures that open Act 2; enemy turns a hole waits and a struck neighbour stands still
  /** What Tusk has to live through before an ability opens. `E` is S.evo of its colour. */
  const LOCKS = { hole: (E) => E.took >= TOOK, worm: (E) => E.check, spin: (E) => E.knight, barrage: (E) => E.knight };
  const COOLDOWN = 2;
  const MATE_MS = 10000; // how long D4C may look for a way out of mate
  const ORA_REACH = 5;
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const LET = ' PNBRQK';
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const HOPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  const rank = (s) => s >> 3, file = (s) => s & 7;
  const name = (s) => 'abcdefgh'[file(s)] + (rank(s) + 1);
  const square = (n) => 'abcdefgh'.indexOf(n[0]) + (n[1] - 1) * 8;
  // Precomputed rays and jumps.
  const RAYS = [], KN = [], KG = [], PAWN = { 1: [], '-1': [] };
  for (let s = 0; s < 64; s++) {
    const go = (dr, df) => { const r = rank(s) + dr, f = file(s) + df; return r < 0 || r > 7 || f < 0 || f > 7 ? -1 : r * 8 + f; };
    RAYS.push(DIRS.map(([dr, df]) => { const l = []; for (let n = 1; n < 8; n++) { const q = go(dr * n, df * n); if (q < 0) break; l.push(q); } return l; }));
    KN.push(HOPS.map(([a, b]) => go(a, b)).filter((q) => q >= 0));
    KG.push(DIRS.map(([a, b]) => go(a, b)).filter((q) => q >= 0));
    for (const c of [1, -1]) PAWN[c].push([go(c, -1), go(c, 1)].filter((q) => q >= 0));
  }
  const kingAt = (b, c) => b.indexOf(6 * c);

  /** Squares from which colour `by` attacks `s`. With `any`, stops at the first. */
  function attackers(b, s, by, any) {
    const out = [];
    for (const q of KN[s]) if (b[q] === 2 * by) { out.push(q); if (any) return out; }
    for (const q of KG[s]) if (b[q] === 6 * by) { out.push(q); if (any) return out; }
    for (const q of PAWN[-by][s]) if (b[q] === by) { out.push(q); if (any) return out; }
    for (let d = 0; d < 8; d++) {
      const ray = RAYS[s][d];
      for (let i = 0; i < ray.length; i++) {
        const p = b[ray[i]];
        if (!p) continue;
        if (p === 5 * by || p === (d < 4 ? 4 : 3) * by) { out.push(ray[i]); if (any) return out; }
        break;
      }
    }
    return out;
  }
  const attacked = (b, s, by) => attackers(b, s, by, true).length > 0;
  /** A king that has walked through erased time (S.veil) cannot be checked until the enemy has answered. */
  const inCheck = (S, c = S.t) => S.veil !== c && attacked(S.b, kingAt(S.b, c), -c);

  // ---- Moves. m = { from, to, p: promotion piece or 0, x: captured piece, ep, castle }
  function pseudo(S, only) {
    const { b, t } = S, out = [];
    const add = (from, to, x = b[to], more) => out.push({ from, to, p: 0, x, ...more });
    for (let s = 0; s < 64; s++) {
      const p = b[s] * t;
      if (p <= 0 || (only && p !== only) || S.ice?.[s]?.c === t) continue;
      if (p === 1) {
        const push = (to, x, more) => { if (rank(to) === 0 || rank(to) === 7) for (const q of [5, 2, 4, 3]) out.push({ from: s, to, p: q, x, ...more }); else add(s, to, x, more); };
        const one = s + 8 * t;
        if (!b[one]) { push(one, 0); const two = one + 8 * t; if (rank(s) === (t > 0 ? 1 : 6) && !b[two]) add(s, two, 0); }
        for (const q of PAWN[t][s]) { if (b[q] * t < 0) push(q, b[q]); else if (q === S.ep) push(q, -t, { ep: true }); }
      } else if (p === 2) { for (const q of KN[s]) if (b[q] * t <= 0) add(s, q); }
      else if (p === 6) {
        for (const q of KG[s]) if (b[q] * t <= 0) add(s, q);
        const home = t > 0 ? 4 : 60, [ks, qs] = t > 0 ? [1, 2] : [4, 8];
        if (s === home && (S.c & (ks | qs)) && !attacked(b, s, -t)) {
          if ((S.c & ks) && !S.ice?.[s + 3] && !b[s + 1] && !b[s + 2] && !attacked(b, s + 1, -t)) add(s, s + 2, 0, { castle: true });
          if ((S.c & qs) && !S.ice?.[s - 4] && !b[s - 1] && !b[s - 2] && !b[s - 3] && !attacked(b, s - 1, -t)) add(s, s - 2, 0, { castle: true });
        }
      } else for (let d = p === 3 ? 4 : 0; d < (p === 4 ? 4 : 8); d++) for (const q of RAYS[s][d]) {
        if (b[q] * t <= 0) add(s, q);
        if (b[q]) break;
      }
    }
    return out;
  }
  function put(b, m, t) {
    b[m.to] = m.p ? m.p * t : b[m.from];
    b[m.from] = 0;
    if (m.ep) b[m.to - 8 * t] = 0;
    if (m.castle) { const k = m.to > m.from; b[k ? m.to + 1 : m.to - 2] = 0; b[k ? m.to - 1 : m.to + 1] = 4 * t; }
  }
  function unput(b, m, t) {
    b[m.from] = m.p ? t : b[m.to];
    b[m.to] = m.ep ? 0 : m.x;
    if (m.ep) b[m.to - 8 * t] = -t;
    if (m.castle) { const k = m.to > m.from; b[k ? m.to + 1 : m.to - 2] = 4 * t; b[k ? m.to - 1 : m.to + 1] = 0; }
  }
  const rights = (b, c) => c & ((b[4] === 6 ? (b[7] === 4 ? 1 : 0) | (b[0] === 4 ? 2 : 0) : 0) | (b[60] === -6 ? (b[63] === -4 ? 4 : 0) | (b[56] === -4 ? 8 : 0) : 0));

  /** Ordinary legal moves; in stopped time, the steps the king may take. */
  function legal(S) {
    if (S.stop?.erase) return glides(S).map((to) => ({ from: kingAt(S.b, S.t), to, p: 0, x: 0 }));
    if (S.stop) {
      // Waiting blows have as good as landed, so their victims no longer guard anything.
      return pseudo(S, 6).filter((m) => {
        if (m.castle || Math.abs(m.x) === 6) return false;
        const b = S.b.slice(); put(b, m, S.t);
        return !attacked(settle(b, S.stop.q, S.t), m.to, -S.t);
      });
    }
    // A ghost on its last move is gone once it has made it, so it can no longer shield the king.
    const last = (m) => S.g[m.from]?.n === 1;
    return pseudo(S).filter((m) => {
      if (Math.abs(m.x) === 6) return false;
      put(S.b, m, S.t); const p = S.b[m.to]; if (last(m)) S.b[m.to] = 0;
      const k = kingAt(S.b, S.t), ok = S.veil === S.t ? gap(k, kingAt(S.b, -S.t)) > 1 : !attacked(S.b, k, -S.t); S.b[m.to] = p; unput(S.b, m, S.t); return ok;
    });
  }

  // ---- The stands. No ability spends the turn; each works once a turn and then waits COOLDOWN own turns.
  const zone = (s) => { const l = []; for (let r = rank(s) + 1; r >= rank(s) - 1; r--) for (let f = file(s) - 1; f <= file(s) + 1; f++) if (r >= 0 && r < 8 && f >= 0 && f < 8) l.push(r * 8 + f); return l; };
  const gap = (a, b) => Math.max(Math.abs(rank(a) - rank(b)), Math.abs(file(a) - file(b)));
  const lineTo = (k, s) => RAYS[k].find((ray) => ray.includes(s));
  /** The bullet flies until it has gone through two enemies, or meets an own piece or the enemy king. */
  function pierced(b, ray, t) { const l = []; for (const s of ray || []) { const p = b[s] * t; if (p > 0 || p === -6 || l.length === 2) break; if (p < 0) l.push(s); } return l; }
  /** What a blow struck by the king on `k` destroys. Own pieces and the enemy king are never touched. */
  function victims(b, a, sq, t, k = kingAt(b, t)) {
    if (a === 'bullet') return pierced(b, lineTo(k, sq), t);
    if (a === 'collapse') return b[sq] && Math.abs(b[sq]) !== 6 ? [sq] : []; // own pieces too
    if (a === 'nail') return b[sq] === -t ? [sq] : []; // pawns only
    return (a === 'roller' ? zone(sq) : [sq]).filter((s) => b[s] * t < 0 && b[s] !== -6 * t);
  }
  /** The board once the waiting blows have landed. */
  function settle(b, q, t) { const r = b.slice(); for (const h of q) for (const s of h.v) if (r[s] * t < 0) r[s] = 0; return r; }
  const now = (S) => (S.stop ? settle(S.b, S.stop.q, S.t) : S.b);
  /** Squares within an attack's reach that hold a target. */
  function targets(S, a) {
    const k = kingAt(S.b, S.t), b = now(S), out = [];
    if (a === 'bullet') return RAYS[k].flatMap((ray) => pierced(b, ray, S.t)).sort((x, y) => x - y);
    if (a === 'nail') return RAYS[k].map((ray) => ray.find((s) => b[s])).filter((s) => s !== undefined && b[s] === -S.t).sort((x, y) => x - y);
    if (a === 'spin') return RAYS[k].slice(0, 4).flat().filter((s) => victims(b, a, s, S.t, k).length).sort((x, y) => x - y);
    if (a === 'barrage') return KG[k].filter((s) => victims(b, a, s, S.t, k).length).sort((x, y) => x - y);
    for (let s = 0; s < 64; s++) {
      if ((a === 'donut' || a === 'finger') && !lineTo(k, s)) continue;
      if ((a === 'ora' && gap(k, s) > ORA_REACH) || (a === 'pierce' && gap(k, s) > PIERCE_REACH)) continue;
      if (victims(b, a, s, S.t, k).length) out.push(s);
    }
    return out;
  }
  // ---- King Crimson
  /** Where the king may step while time is erased: up to GLIDE squares in a line, through anything, onto a free square. */
  function glides(S, k = kingAt(S.b, S.t)) { const e = kingAt(S.b, -S.t); return RAYS[k].flatMap((ray) => ray.slice(0, GLIDE).filter((q) => !S.b[q] && gap(q, e) > 1)); }
  /** The shortest walk through erased time to each square that can be reached: { square: [squares on the way] }. */
  function walks(S) {
    const k = kingAt(S.b, S.t), b = S.b.slice(), way = { [k]: [] }, edge = [k]; b[k] = 0;
    for (const q of edge) for (const to of glides({ b, t: S.t }, q)) if (!way[to]) { way[to] = [...way[q], to]; edge.push(to); }
    return way;
  }
  /** The whole use of erased time that brings the king to a square. */
  const passage = (S, to) => { const k = kingAt(S.b, S.t), path = walks(S)[to] || []; return [{ k: 'hit', a: 'erase' }, ...path.map((q, i) => ({ k: 'move', from: i ? path[i - 1] : k, to: q, p: 0 })), { k: 'go' }]; };
  /** The state after such a walk; only what the rules need to look further. */
  const passed = (S, to) => { const b = S.b.slice(); b[kingAt(b, S.t)] = 0; b[to] = 6 * S.t; return { ...S, b, veil: S.t, stop: null, used: [...S.used, 'erase'] }; };
  /** Whether colour `c` may not see what stands on a square, because of the other side's blood mist. */
  const fogged = (S, s, c) => !!S.mist && S.mist.t !== c && zone(S.mist.sq).includes(s);
  // ---- Tusk
  // S.evo: what each side has lived through { took: captures, hot: in check since the turn began, check, knight: escaped from check, and by a knight }.
  // S.traps: holes in space [{ t: owner, sq, n: enemy turns left }]. S.ice: pieces that cannot move { square: { c: colour, n: own turns left } }.
  const open = (S, a, c = S.t) => !LOCKS[a] || LOCKS[a](S.evo[c]);
  /** The act a side's stand has reached: 1..4. */
  const stage = (S, c) => { const E = S.evo[c]; return E.knight ? 4 : E.check ? 3 : E.took >= TOOK ? 2 : 1; };
  /** Free squares a nail flies over, where it may leave a hole. */
  const holes = (S) => { const out = []; for (const ray of RAYS[kingAt(S.b, S.t)]) for (const s of ray) { if (S.b[s]) break; if (!S.traps.some((x) => x.t === S.t && x.sq === s)) out.push(s); } return out.sort((x, y) => x - y); };
  /** The strongest enemy next to a square struck by the golden spin; it freezes. -1 if there is none. */
  function chilled(b, sq, t) { let best = -1; for (const s of KG[sq]) if (b[s] * t < 0 && b[s] !== -6 * t && (best < 0 || Math.abs(b[s]) > Math.abs(b[best]))) best = s; return best; }
  const chill = (S, b, sq) => { const s = chilled(b, sq, S.t); return s < 0 ? S.ice : { ...S.ice, [s]: { c: -S.t, n: ICE_TURNS } }; };
  /** A piece that has come to rest on an enemy hole falls in. Kings step over it. */
  function spring(S0, S, ev) {
    S.traps = S.traps.filter((x) => { const p = S.b[x.sq]; if (p * x.t >= 0 || p === -6 * x.t || p === S0.b[x.sq]) return true; (ev.fell ||= []).push({ sq: x.sq, p, a: 'hole', ghost: !!S.g[x.sq] }); S.b[x.sq] = 0; return false; });
    if (ev.fell) { S.fresh = true; tidy(S); }
  }
  // ---- D4C
  // Ghostly copies are ordinary pieces on the board; S.g says where they are: { square: { c: colour, n: moves left } }.
  /** Keeps the ghosts that are still on the board after pieces have vanished. */
  const haunt = (g, b) => Object.fromEntries(Object.entries(g).filter(([s, x]) => b[s] * x.c > 0));
  /** The ghosts after pieces went from one square to another. */
  function follow(g, steps) { const r = { ...g }; for (const [a] of steps) delete r[a]; for (const [a, z] of steps) if (g[a]) r[z] = g[a]; else delete r[z]; return r; }
  const real = (S, s) => S.b[s] * S.t > 0 && S.b[s] !== 6 * S.t && !S.g[s];
  /** Puts a copy of each given piece on the nearest free square, a quiet one if there is a choice. */
  function clone(S, list) {
    const b = S.b.slice(), g = { ...S.g }, made = [];
    for (const from of list) {
      const p = b[from]; let best = -1, low = Infinity;
      for (let s = 0; s < 64; s++) {
        if (b[s] || (Math.abs(p) === 1 && (rank(s) === 0 || rank(s) === 7))) continue;
        const d = Math.hypot(rank(s) - rank(from), file(s) - file(from)) + (attacked(b, s, -S.t) ? 0.9 : 0); if (d < low) { low = d; best = s; }
      }
      if (best >= 0) { b[best] = p; g[best] = { c: S.t, n: GHOST_MOVES }; made.push({ from, sq: best, p }); }
    }
    return { b, g, made };
  }
  /** Whether these pieces may be copied now: the copies must not wall in a checked king. */
  function clonable(S, list) {
    if (list.length !== COPIES || !list.every((s) => real(S, s))) return false;
    const N = struck(S, { a: 'clones', list }); return N.b.join() !== S.b.join() && (!inCheck(N) || !!escape(N));
  }
  const thrice = (S) => S.b.flatMap((_, s) => (real(S, s) ? [[s, s, s]] : []));
  /** Where the flag may carry the own piece on `from`. Towards the own king means they change places. */
  const reach = new WeakMap(), burrow = new WeakMap(); // positions are never changed once played, so answers can be kept
  /** Where the wormhole may take an own piece or the king: any free square, or an enemy, which is destroyed. */
  const wormTo = (S, from) => flagTo(S, from, true);
  function flagTo(S, from, worm = false) {
    const kept = worm ? burrow : reach; let m = kept.get(S); if (!m) kept.set(S, (m = [])); if (m[from]) return m[from];
    const t = S.t, k = kingAt(S.b, t), p = S.b[from] * t, was = inCheck(S), out = (m[from] = []); if (p <= 0) return out;
    const last = (s) => rank(s) === 0 || rank(s) === 7;
    for (let to = 0; to < 64; to++) {
      const x = S.b[to] * t, trade = !worm && x > 0 && to !== from && (p === 6 || x === 6);
      if (to === from || x === -6 || (x > 0 && !trade) || (!worm && p === 6 && x < 0)) continue;
      if ((p === 1 && last(to)) || (trade && x === 1 && last(from))) continue; // no pawns on the last ranks
      const b = S.b.slice(); b[to] = S.b[from]; b[from] = trade ? S.b[to] : 0;
      const hit = attacked(b, p === 6 ? to : trade ? from : k, -t);
      // The king never lands under attack; another piece may be moved while in check if a move still saves the king.
      if (!hit || (was && p !== 6 && !trade && legal({ ...S, b }).length)) out.push(to);
    }
    return out;
  }
  /** Love Train: the checking pieces are turned away, and a ray falls on a random enemy; `r` in 0..1 picks it. */
  function train(S, r = 0) {
    const t = S.t, k = kingAt(S.b, t), b = S.b.slice(), moves = [], mine = []; b.forEach((p, s) => { if (p * t > 0 && p !== 6 * t) mine.push(s); });
    for (let l = attackers(b, k, -t); l.length; l = attackers(b, k, -t)) for (const from of l) { moves.push({ from, p: b[from] }); b[from] = 0; }
    for (const m of moves) {
      let top = -Infinity; m.to = m.from;
      for (let s = 0; s < 64; s++) {
        if (b[s] || moves.some((x) => x.from === s) || (Math.abs(m.p) === 1 && (rank(s) === 0 || rank(s) === 7))) continue;
        b[s] = m.p;
        if (!attacked(b, k, -t)) { const v = -gap(m.from, s) * 2 - Math.max(0, ...mine.map((q) => (attackers(b, q, -t).includes(s) ? Math.abs(b[q]) * 3 : 0))); if (v > top) { top = v; m.to = s; } }
        b[s] = 0;
      }
      b[m.to] = m.p;
    }
    // The ray spares a piece whose loss would open a line to the king again.
    const prey = []; for (let s = 0; s < 64; s++) if (b[s] * t < 0 && b[s] !== -6 * t) { const p = b[s]; b[s] = 0; if (!attacked(b, k, -t)) prey.push(s); b[s] = p; }
    const sq = prey.length ? prey[Math.min(prey.length - 1, Math.floor(r * prey.length))] : -1, gone = sq < 0 ? [] : [{ sq, p: b[sq], a: 'train', king: k }];
    if (sq >= 0) b[sq] = 0;
    return { b, moves, gone };
  }
  /** The best free square for a king on any part of the board, or -1. */
  function haven(S) {
    const all = S.b.flatMap((p, s) => (p ? [] : [s]));
    for (const s of shelter(S, all)) { const b = S.b.slice(); b[s] = b[kingAt(b, S.t)]; b[kingAt(S.b, S.t)] = 0; if (legal({ ...S, b }).length) return s; }
    return -1;
  }
  const left = (S, a, c = S.t) => S.left[c][a] ?? Infinity;
  const mated = (S) => inCheck(S) && !legal(S).length;

  /** A frozen piece that is taken or carried away is frozen no more. */
  const thaw = (ice, was, b) => Object.fromEntries(Object.entries(ice).filter(([s]) => b[s] && b[s] === was[s]));
  /** The position after an ability; only what the rules need to look further. */
  function struck(S, h) {
    let b = now(S).slice(), { g } = S;
    if (h.a === 'clones') ({ b, g } = clone(S, h.list));
    else if (h.a === 'flag' || h.a === 'worm') { g = follow(g, S.b[h.to] * S.t > 0 ? [[h.from, h.to], [h.to, h.from]] : [[h.from, h.to]]); const x = b[h.to]; b[h.to] = b[h.from]; b[h.from] = x * S.t > 0 ? x : 0; }
    else if (h.a === 'train') { const r = train(S, h.r); b = r.b; g = follow(g, r.moves.map((m) => [m.from, m.to])); }
    else if (h.a === 'swap') { const k = kingAt(b, S.t); b[haven(S)] = 6 * S.t; b[k] = 0; }
    else if (ATTACKS.includes(h.a)) for (const s of victims(b, h.a, h.sq, S.t)) b[s] = 0;
    const ice = h.a === 'spin' ? chill(S, b, h.sq) : S.ice;
    return { ...S, b, ice: thaw(ice, S.b, b), veil: h.a === 'erase' ? S.t : S.veil, g: haunt(g, b), stop: null, used: [...S.used, h.a] };
  }
  const idle = (S, a) => STANDS[S.st[S.t]]?.abilities.includes(a) && open(S, a) && !S.cd[S.t][a] && !S.used.includes(a) && left(S, a) > 0;
  /** What may lead out of a mate. Of the flag's many uses only those that matter are tried. */
  function* ways(S) {
    for (const a of ATTACKS) if (idle(S, a)) for (const sq of targets(S, a)) yield { k: 'hit', a, sq };
    if (!S.stop && idle(S, 'erase')) yield { k: 'hit', a: 'erase' };
    if (S.stop || !['d4c', 'tusk'].includes(S.st[S.t])) return;
    const k = kingAt(S.b, S.t);
    for (const [a, where] of [['flag', flagTo], ['worm', wormTo]]) if (idle(S, a)) {
      const to = haven(S); if (to >= 0) yield { k: 'hit', a, from: k, to };
      if (a === 'worm') for (const x of wormTo(S, k)) if (S.b[x]) yield { k: 'hit', a, from: k, to: x };
      const path = new Set(attackers(S.b, k, -S.t).flatMap((q) => [q, ...(lineTo(k, q) || []).filter((x) => gap(k, x) < gap(k, q))]));
      for (let from = 0; from < 64; from++) if (S.b[from] * S.t > 0 && from !== k) for (const x of where(S, from)) if (path.has(x)) yield { k: 'hit', a, from, to: x };
    }
    if (idle(S, 'clones')) for (const list of thrice(S)) { const N = struck(S, { a: 'clones', list }); if (!inCheck(N)) yield { k: 'hit', a: 'clones', list }; }
    if (idle(S, 'train') && inCheck(S)) yield { k: 'hit', a: 'train', r: 0 };
    if (idle(S, 'swap') && mated(S) && haven(S) >= 0) yield { k: 'hit', a: 'swap' };
  }
  /**
   * The blows that lead to a position with an ordinary move, or null if there are none. The search is cut short in
   * huge cases, and then assumes that hope remains: the blows run out, so the answer becomes exact in time.
   */
  function escape(S, room = { n: 500 }) {
    if (legal(S).length || (S.veil === S.t && S.used.at(-1) === 'erase' && glides(S).length)) return [];
    for (const hit of ways(S)) {
      if (--room.n < 0) return [hit];
      const more = escape(struck(S, hit), room); if (more) return [hit, ...more];
    }
    return null;
  }
  /** Squares an attack may be aimed at right now, whatever its cooldown. It must not leave the own king mated. */
  const aims = (S, a) => a === 'mist' ? S.b.map((_, s) => s) : a === 'hole' ? holes(S) : targets(S, a).filter((sq) => { const N = struck(S, { a, sq }); return !inCheck(N) || !!escape(N); });
  /** 'ready' | 'cooldown' | 'used' (this turn) | 'noTarget' | 'auto' (works by itself) | 'wait' (for check or mate) | 'spent' | 'locked' (Tusk has not grown enough) | 'none' */
  function status(S, a, c = S.t) {
    const st = S.st[c];
    if (!st || !STANDS[st].abilities.includes(a)) return 'none';
    if (!open(S, a, c)) return 'locked';
    if (left(S, a, c) <= 0) return 'spent';
    if (S.cd[c][a] > 0) return 'cooldown';
    if (a === 'dodge') return 'auto';
    if (S.stop?.erase && c === S.t) return S.used.includes(a) ? 'used' : 'erased'; // nothing strikes inside erased time
    if (a === 'swap' || a === 'train') {
      if (c === S.t && S.used.includes(a)) return 'used';
      return c === S.t && (a === 'train' ? inCheck(S) : mated(S) && haven(S) >= 0) ? 'ready' : 'wait';
    }
    if (c !== S.t) return 'ready';
    if (S.used.includes(a) || (a === 'stop' && (S.stop || S.used.includes('clash')))) return 'used';
    if (a === 'epitaph') return S.vision ? 'used' : 'ready';
    if (a === 'erase' || a === 'mist') return 'ready';
    if (a === 'clones') return thrice(S).some((l) => clonable(S, l)) ? 'ready' : 'noTarget';
    if (a === 'flag') return S.b.some((p, s) => p * S.t > 0 && flagTo(S, s).length) ? 'ready' : 'noTarget';
    if (a === 'worm') return S.b.some((p, s) => p * S.t > 0 && wormTo(S, s).length) ? 'ready' : 'noTarget';
    return a === 'stop' || aims(S, a).length ? 'ready' : 'noTarget';
  }
  /** Stopping time while the other stand's own time stop is charged makes the two collide. */
  const clashes = (S) => S.cdOn && !!STANDS[S.st[-S.t]]?.abilities.includes('stop') && !S.cd[-S.t].stop;
  /** The given squares where the king would be safe, the best first. */
  function shelter(S, list) {
    const t = S.t, b = S.b.slice(), out = []; b[kingAt(b, t)] = 0;
    for (const s of list) {
      if (b[s] || attacked(b, s, -t)) continue;
      b[s] = 6 * t;
      // Few enemies looking at the squares around, own pieces close by, and not far up the board.
      out.push([s, KG[s].reduce((n, q) => n + (b[q] * t > 0 ? 2 : 0) - (attacked(b, q, -t) ? 3 : 0), 0) + attackers(b, s, t).length - (t > 0 ? rank(s) : 7 - rank(s)) * 2]);
      b[s] = 0;
    }
    return out.sort((x, y) => y[1] - x[1]).map((x) => x[0]);
  }
  /** Super Reflexes: the safest free square next to a checked king, or -1. */
  const dodgeTo = (S) => shelter(S, KG[kingAt(S.b, S.t)])[0] ?? -1;
  const noCd = (st) => Object.fromEntries((STANDS[st]?.abilities || []).map((a) => [a, 0]));
  const key = (S) => S.b.join() + S.t + S.c + S.ep + Object.entries(S.g).map(([s, x]) => `g${s}:${x.n}`).join('') + (S.veil ? 'v' + S.veil : '') + Object.entries(S.ice).map(([s, x]) => `i${s}:${x.n}`).join('');

  function start({ white = null, black = null, cooldown = true, fen = START } = {}) {
    const [bd, t, c, ep, h, n] = fen.split(' '), b = Array(64).fill(0);
    bd.split('/').forEach((line, i) => { let f = 0; for (const ch of line) { if (ch > '0' && ch < '9') f += +ch; else { const p = LET.indexOf(ch.toUpperCase()); b[(7 - i) * 8 + f++] = ch === ch.toUpperCase() ? p : -p; } } });
    const S = { b, t: t === 'w' ? 1 : -1, c: [...c].reduce((x, ch) => x | ({ K: 1, Q: 2, k: 4, q: 8 }[ch] || 0), 0), ep: ep === '-' ? -1 : square(ep), h: +h || 0, n: +n || 1,
      st: { 1: white, '-1': black }, cdOn: cooldown, cd: { 1: noCd(white), '-1': noCd(black) }, left: { 1: { ...STANDS[white]?.limit }, '-1': { ...STANDS[black]?.limit } }, g: {}, used: [], stop: null, fresh: false, seen: {},
      // King Crimson: whose king is out of reach; the mist { t, sq }; the turns being foreseen { t, back, mine, reply, done };
      // and, once they are undone, what they were { t, mine, reply, now }.
      veil: 0, mist: null, vision: null, fate: null,
      evo: { 1: { took: 0, hot: false, check: false, knight: false }, '-1': { took: 0, hot: false, check: false, knight: false } }, traps: [], ice: {} };
    S.evo[S.t].hot = inCheck(S);
    S.c = rights(b, S.c); S.seen[key(S)] = 1;
    return S;
  }
  const copy = (S) => ({ ...S, b: S.b.slice(), cd: { 1: { ...S.cd[1] }, '-1': { ...S.cd[-1] } }, left: { 1: { ...S.left[1] }, '-1': { ...S.left[-1] } }, g: { ...S.g }, evo: { 1: { ...S.evo[1] }, '-1': { ...S.evo[-1] } }, traps: S.traps.slice(), ice: { ...S.ice }, used: S.used.slice(), stop: S.stop && { ...S.stop, q: S.stop.q.slice() }, seen: { ...S.seen } });

  /** After pieces have vanished: castling and en passant need theirs to be still there. */
  function tidy(S) { S.g = haunt(S.g, S.b); S.c = rights(S.b, S.c); if (S.ep >= 0 && (S.b[S.ep] || S.b[S.ep - 8 * S.t] !== -S.t)) S.ep = -1; }
  /** Passes the turn. Returns the king's dodge if the next side's stand saves it from check. */
  function endTurn(S, reset) {
    for (const a in S.cd[S.t]) S.cd[S.t][a] = !S.cdOn ? 0 : S.used.includes(a) ? COOLDOWN : Math.max(0, S.cd[S.t][a] - 1);
    S.used = []; S.c = rights(S.b, S.c);
    S.traps = S.traps.flatMap((x) => (x.t === S.t ? [x] : x.n > 1 ? [{ ...x, n: x.n - 1 }] : []));
    S.ice = Object.fromEntries(Object.entries(S.ice).flatMap(([s, x]) => (x.c !== S.t ? [[s, x]] : x.n > 1 ? [[s, { ...x, n: x.n - 1 }]] : [])));
    S.h = reset || S.fresh ? 0 : S.h + 1; S.fresh = false; if (S.t < 0) S.n++;
    S.t = -S.t;
    if (S.veil === S.t) S.veil = 0;
    if (S.mist?.t === S.t) S.mist = null;
    if (S.fate?.t === S.t) S.fate = null;
    if (S.vision?.t === S.t) S.vision = { ...S.vision, done: true };
    let dodge = null;
    if (S.cd[S.t].dodge === 0 && inCheck(S)) {
      const from = kingAt(S.b, S.t), to = dodgeTo(S);
      if (to >= 0) { S.b[to] = S.b[from]; S.b[from] = 0; if (S.cdOn) S.cd[S.t].dodge = COOLDOWN; tidy(S); dodge = { t: S.t, from, to }; }
    }
    if (Object.values(S.ice).some((x) => x.c === S.t) && !inCheck(S) && !escape(S)) S.ice = {}; // the cold must not make a draw by itself
    S.evo[S.t].hot = inCheck(S) || !!dodge;
    const k = key(S); S.seen[k] = (S.seen[k] || 0) + 1;
    return dodge;
  }

  /**
   * Plays an action and returns the new state with a description of what happened.
   * Actions: { k: 'move', from, to, p } | { k: 'stop' } | { k: 'hit', a, sq } | { k: 'go' } (time starts again)
   * D4C: { k: 'hit', a: 'clones', list: [three squares] } | { k: 'hit', a: 'flag', from, to } | { k: 'hit', a: 'train', r } | { k: 'hit', a: 'swap' }
   */
  function play(S0, act) {
    const r = perform(S0, act), { S, ev } = r;
    if (act.k !== 'rewind') S.ice = thaw(S.ice, S0.b, S.b);
    if (S.st[ev.t] === 'tusk' && act.k !== 'rewind') { const l = Object.keys(LOCKS).filter((a) => !open(S0, a, ev.t) && open(S, a, ev.t)); if (l.length) ev.grown = { act: stage(S, ev.t), open: l }; }
    // The foreseen turns are kept, so that they can be shown, and repeated, once time has gone back.
    if (S0.vision && S.vision) { const who = ev.t === S.vision.t ? 'mine' : 'reply'; S.vision = { ...S.vision, [who]: [...S.vision[who], act] }; }
    if (S0.fate && S.fate && ev.t === S.fate.t) S.fate = { ...S.fate, now: [...S.fate.now, act] };
    return r;
  }
  /** Tusk: { k: 'hit', a: 'hole', sq } | { k: 'hit', a: 'worm', from, to } */
  /** King Crimson: { k: 'hit', a: 'erase' | 'epitaph' } | { k: 'hit', a: 'mist', sq } | { k: 'rewind' } (the foreseen turns are undone) */
  function perform(S0, act) {
    const S = copy(S0), t = S.t, king = kingAt(S.b, t), ev = { k: act.k, t, king, gone: [], held: false };
    const bad = () => { throw new Error('illegal'); };
    if (act.k === 'move') {
      const m = legal(S0).find((x) => x.from === act.from && x.to === act.to && x.p === (act.p || 0)) || bad();
      Object.assign(ev, { from: m.from, to: m.to, p: m.p, castle: m.castle, x: m.x });
      if (m.x) ev.gone.push({ sq: m.ep ? m.to - 8 * t : m.to, p: m.x });
      if (!S.stop) ev.text = san(S0, m);
      const pawn = Math.abs(S.b[m.from]) === 1;
      put(S.b, m, t); S.g = follow(S.g, [[m.from, m.to]]);
      const ghost = S.g[m.to];
      if (ghost) { const n = ghost.n - 1; if (n) S.g[m.to] = { ...ghost, n }; else { ev.faded = { sq: m.to, p: S.b[m.to] }; S.b[m.to] = 0; } }
      S.g = haunt(S.g, S.b);
      if (S.stop) {
        S.stop.acted = true; S.stop.steps++; if (m.x) S.stop.reset = true;
        ev.text = (m.x ? 'Kx' : 'K') + name(m.to); ev.held = true; S.c = rights(S.b, S.c);
        return { S, ev };
      }
      spring(S0, S, ev);
      const E = S.evo[t]; if (m.x) E.took++;
      if (E.hot) { E.check = true; if (Math.abs(S0.b[m.from]) === 2 && inCheck(S0)) E.knight = true; E.hot = false; }
      // En passant only counts when an enemy pawn stands ready to use it.
      const ready = pawn && !ev.faded && !ev.fell && Math.abs(m.to - m.from) === 16 && [m.to - 1, m.to + 1].some((q) => rank(q) === rank(m.to) && S.b[q] === -t);
      S.ep = ready ? m.from + 8 * t : -1;
      ev.dodge = endTurn(S, pawn || !!m.x);
    } else if (act.k === 'stop') {
      if (status(S0, 'stop') !== 'ready') bad();
      const mine = STANDS[S.st[t]], other = STANDS[S.st[-t]];
      if (clashes(S0)) {
        // Both are undone. The defender's stop is spent; the one who struck first may try again next turn.
        S.used.push('clash'); S.cd[-t].stop = COOLDOWN;
        return { S, ev: { ...ev, a: 'stop', clash: true, text: `${mine.name.replace(/THE | PLATINUM/, '')} vs ${other.name.replace(/THE | PLATINUM/, '')}!` } };
      }
      S.used.push('stop'); S.stop = { q: [], steps: 0, acted: false, reset: false };
      return { S, ev: { ...ev, a: 'stop', text: mine.cry } };
    } else if (act.k === 'rewind') {
      if (!S0.vision?.done) bad();
      const { back, mine, reply } = S0.vision, N = copy(back); N.vision = null; N.fate = { t, mine, reply, now: [] };
      return { S: N, ev: { ...ev, king: kingAt(N.b, t), text: '⟲', was: S0.b } };
    } else if (act.k === 'hit' && ['erase', 'epitaph', 'mist'].includes(act.a)) {
      if (status(S0, act.a) !== 'ready' || (act.a === 'mist' && !(act.sq >= 0 && act.sq < 64))) bad();
      S.used.push(act.a); ev.a = act.a; ev.text = { erase: 'TIME ERASED', epitaph: 'EPITAPH', mist: 'BLOOD MIST ' + name(act.sq ?? 0) }[act.a];
      if (act.a === 'erase') S.stop = { q: [], steps: 0, acted: false, reset: false, erase: true };
      else if (act.a === 'mist') { S.mist = { t, sq: act.sq }; ev.sq = act.sq; }
      else S.vision = { t, back: copy(S), mine: [], reply: [] };
      return { S, ev };
    } else if (act.k === 'hit' && act.a === 'hole') {
      if (status(S0, 'hole') !== 'ready' || !holes(S0).includes(act.sq)) bad();
      S.used.push('hole'); S.traps.push({ t, sq: act.sq, n: TRAP_TURNS });
      return { S, ev: { ...ev, a: 'hole', sq: act.sq, text: 'HOLE ' + name(act.sq) } };
    } else if (act.k === 'hit' && SPECIAL.includes(act.a)) {
      if (status(S0, act.a) !== 'ready' || (act.a === 'flag' && !flagTo(S0, act.from).includes(act.to)) || (act.a === 'worm' && !wormTo(S0, act.from).includes(act.to)) || (act.a === 'clones' && !clonable(S0, act.list))) bad();
      const letter = (p) => LET[Math.abs(p)].replace('P', '');
      if (act.a === 'flag' || act.a === 'worm') {
        const p = S.b[act.from], x = S.b[act.to]; Object.assign(ev, { from: act.from, to: act.to, p, trade: x * t > 0 ? x : 0 });
        if (x * t < 0) ev.gone = [{ sq: act.to, p: x, a: act.a, king }];
        ev.text = `${act.a === 'flag' ? 'FLAG' : 'WORMHOLE'} ${letter(p)}${name(act.from)}${ev.trade ? '⇄' + letter(x) : x ? '×' : '→'}${name(act.to)}`;
      } else if (act.a === 'train') { const r = train(S0, act.r); ev.moves = r.moves; ev.gone = r.gone; ev.text = 'LOVE TRAIN' + r.gone.map((g) => ' ×' + name(g.sq)).join(''); }
      else if (act.a === 'clones') { ev.made = clone(S0, act.list).made; ev.text = 'COPIES ' + ev.made.map((m) => letter(m.p) + name(m.sq)).join(' '); }
      else Object.assign(ev, { from: king, to: haven(S0), text: 'ALTERNATE KING ' + name(haven(S0)) });
      ev.a = act.a; { const N = struck(S0, act); S.b = N.b; S.g = N.g; } S.used.push(act.a);
      if (act.a === 'worm' && S.evo[t].hot && Math.abs(ev.p) === 2 && inCheck(S0) && !inCheck(S)) Object.assign(S.evo[t], { check: true, knight: true }); if (act.a in S.left[t]) S.left[t][act.a]--;
      S.fresh = true; tidy(S); spring(S0, S, ev);
    } else if (act.k === 'hit') {
      if (!ATTACKS.includes(act.a) || status(S0, act.a) !== 'ready' || !aims(S0, act.a).includes(act.sq)) bad();
      Object.assign(ev, { a: act.a, sq: act.sq, text: (act.a === 'barrage' ? 'ORA ORA' : act.a.toUpperCase()) + ' ' + name(act.sq) });
      const b = now(S), v = victims(b, act.a, act.sq, t), hit = v.map((sq) => ({ sq, p: b[sq], a: act.a, king }));
      ev.kingCaught = act.a === 'roller' && zone(act.sq).includes(kingAt(S.b, -t));
      S.used.push(act.a);
      if (S.stop) {
        S.stop.q.push({ a: act.a, sq: act.sq, king, v }); S.stop.acted = true;
        return { S, ev: { ...ev, held: true, will: hit } };
      }
      ev.gone = hit; for (const s of v) S.b[s] = 0;
      if (act.a === 'spin') { const s = chilled(S.b, act.sq, t); S.ice = chill(S, S.b, act.sq); if (s >= 0) ev.froze = { sq: s, p: S.b[s] }; }
      S.fresh = true; tidy(S);
    } else if (act.k === 'go') {
      if (!S.stop) bad();
      const { q, acted, reset, erase } = S.stop; if (erase) { S.veil = t; ev.erase = true; }
      ev.queue = q; ev.text = '▶'; ev.acted = acted;
      const gone = new Set();
      for (const h of q) for (const sq of h.v) if (S.b[sq] * t < 0 && !gone.has(sq)) { gone.add(sq); ev.gone.push({ sq, p: S.b[sq], a: h.a, king: h.king }); }
      ev.kingCaught = q.some((h) => h.a === 'roller' && zone(h.sq).includes(kingAt(S.b, -t)));
      for (const sq of gone) S.b[sq] = 0;
      if (gone.size) ev.text += ' ×' + gone.size;
      S.stop = null; if (reset || gone.size) S.fresh = true; tidy(S);
    } else bad();
    for (const x of ev.gone) { const m = ev.moves?.find((q) => q.to === x.sq); x.ghost = !!S0.g[m ? m.from : x.sq]; }
    if (ev.fell) ev.text += ' ↯' + ev.fell.map((x) => name(x.sq)).join(' ');
    if (ev.dodge) ev.text = ev.text.replace(/[+#]$/, '') + '+ ⤳K' + name(ev.dodge.to);
    if (S.t !== t && inCheck(S)) { ev.check = true; ev.text = ev.text.replace(/[+#]$/, '') + (result(S)?.why === 'mate' ? '#' : '+'); }
    return { S, ev };
  }

  function san(S, m) {
    const p = Math.abs(S.b[m.from]);
    if (m.castle) return m.to > m.from ? 'O-O' : 'O-O-O';
    if (p === 1) return (m.x ? name(m.from)[0] + 'x' : '') + name(m.to) + (m.p ? '=' + LET[m.p] : '');
    const same = legal(S).filter((x) => x.to === m.to && x.from !== m.from && S.b[x.from] === S.b[m.from]);
    const by = !same.length ? '' : !same.some((x) => file(x.from) === file(m.from)) ? name(m.from)[0] : !same.some((x) => rank(x.from) === rank(m.from)) ? name(m.from)[1] : name(m.from);
    return LET[p] + by + (m.x ? 'x' : '') + name(m.to);
  }

  const alone = (b, c) => { const l = b.filter((p) => p * c > 0).map(Math.abs); return l.length === 1 || (l.length === 2 && (l.includes(2) || l.includes(3))); };
  /** null while the game goes on, else { win: 1 | -1 | 0, why }. */
  function result(S) {
    if (S.stop) return null;
    if (!escape(S)) return inCheck(S) ? { win: -S.t, why: 'mate' } : { win: 0, why: 'stalemate' };
    if (alone(S.b, 1) && alone(S.b, -1)) return { win: 0, why: 'material' };
    if (S.seen[key(S)] >= 3) return { win: 0, why: 'repetition' };
    if (S.h >= 100) return { win: 0, why: 'fifty' };
    return null;
  }
  const onlyAbility = (S) => !S.stop && !legal(S).length && !!escape(S);
  const flag = (S) => (S.b.filter((p) => p * -S.t > 0).length === 1 ? { win: 0, why: 'timeDraw' } : { win: -S.t, why: 'time' });

  // ---- Computer player: alpha-beta over ordinary chess, with abilities tried at the root.
  const VAL = [0, 100, 320, 330, 500, 900, 0];
  const centre = (s) => 3.5 - Math.max(Math.abs(rank(s) - 3.5), Math.abs(file(s) - 3.5));
  const PST = [null, [], [], [], [], [], [], []]; // from White's side; [7] is the king in the endgame
  for (let s = 0; s < 64; s++) {
    const r = rank(s), f = file(s), c = centre(s), mid = f > 1 && f < 6;
    PST[1][s] = r === 0 || r === 7 ? 0 : [0, 0, 4, 10, 22, 42, 80][r] + (r === 3 && (f === 3 || f === 4) ? 18 : 0) - (r === 1 && (f === 3 || f === 4) ? 14 : 0) + (r > 1 && mid ? 4 : 0);
    PST[2][s] = c * 17 - 30; PST[3][s] = c * 9 - 12 + (r === 0 ? -8 : 0);
    PST[4][s] = (r === 6 ? 18 : 0) + (r === 0 && (f === 3 || f === 4) ? 9 : 0); PST[5][s] = c * 4 - 5;
    PST[6][s] = r === 0 ? (f > 5 || f === 2 ? 28 : f === 1 || f === 0 ? 20 : f === 3 || f === 5 ? -8 : 0) : -22 * r; PST[7][s] = c * 14 - 20;
  }
  function evaluate(b, t) {
    let sum = 0, heavy = 0; const bishops = [0, 0]; let wk = 0, bk = 0;
    for (let s = 0; s < 64; s++) {
      const p = b[s]; if (!p) continue;
      if (p === 6) { wk = s; continue; } if (p === -6) { bk = s; continue; }
      if (p > 0) { sum += VAL[p] + PST[p][s]; if (p > 1) heavy += VAL[p]; if (p === 3) bishops[0]++; }
      else { sum -= VAL[-p] + PST[-p][s ^ 56]; if (p < -1) heavy += VAL[-p]; if (p === -3) bishops[1]++; }
    }
    const k = heavy < 2600 ? 7 : 6;
    sum += PST[k][wk] - PST[k][bk ^ 56] + (bishops[0] > 1 ? 30 : 0) - (bishops[1] > 1 ? 30 : 0);
    return sum * t;
  }
  const MATE = 30000;
  function searcher(deadline) {
    let nodes = 0; const killers = [], hist = new Int32Array(4096), memo = new Map();
    class Out extends Error {}
    const order = (list, ply, first) => {
      for (const m of list) m.s = first && m.from === first.from && m.to === first.to && m.p === first.p ? 1e9 : m.x ? 1e6 + Math.abs(m.x) * 100 - 0 : m.p === 5 ? 9e5 : killers[ply] === m.from * 64 + m.to ? 8e5 : hist[m.from * 64 + m.to];
      return list.sort((a, b) => b.s - a.s);
    };
    const step = (S, m) => {
      const old = [S.c, S.ep]; const pawn = Math.abs(S.b[m.from]) === 1;
      put(S.b, m, S.t); S.c = rights(S.b, S.c); S.ep = pawn && Math.abs(m.to - m.from) === 16 ? (m.from + m.to) / 2 : -1; S.t = -S.t;
      return old;
    };
    const back = (S, m, old) => { S.t = -S.t; unput(S.b, m, S.t); [S.c, S.ep] = old; };
    function quiet(S, a, b, left) {
      if ((++nodes & 1023) === 0 && Date.now() > deadline) throw new Out();
      const e = evaluate(S.b, S.t); if (e >= b) return e; if (e > a) a = e;
      if (!left) return e;
      let best = e;
      for (const m of order(pseudo(S).filter((x) => x.x || x.p === 5), 99)) {
        if (Math.abs(m.x) === 6) return MATE;
        if (e + VAL[Math.abs(m.x)] + 200 < a && !m.p) continue;
        const o = step(S, m);
        const bad = attacked(S.b, kingAt(S.b, -S.t), S.t);
        const v = bad ? -Infinity : -quiet(S, -b, -a, left - 1);
        back(S, m, o);
        if (v > best) { best = v; if (v > a) a = v; if (a >= b) break; }
      }
      return best;
    }
    function dive(S, depth, a, b, ply) {
      if ((++nodes & 1023) === 0 && Date.now() > deadline) throw new Out();
      const check = attacked(S.b, kingAt(S.b, S.t), -S.t);
      if (check) depth++;
      if (depth <= 0) return quiet(S, a, b, 6);
      const k = S.b.join('') + S.t + S.c + '.' + S.ep, hit = memo.get(k);
      if (hit && hit.d >= depth && Math.abs(hit.v) < MATE - 200 && (hit.f === 0 || (hit.f > 0 ? hit.v >= b : hit.v <= a))) return hit.v;
      const a0 = a; let best = -Infinity, bm = null, n = 0;
      for (const m of order(pseudo(S), ply, hit?.m)) {
        if (Math.abs(m.x) === 6) return MATE;
        const o = step(S, m);
        if (attacked(S.b, kingAt(S.b, -S.t), S.t)) { back(S, m, o); continue; }
        let v; n++;
        try {
          const less = n > 4 && depth > 2 && !check && !m.x && !m.p ? 1 : 0;
          v = -dive(S, depth - 1 - less, n > 1 ? -a - 1 : -b, -a, ply + 1);
          if (n > 1 && v > a && (v < b || less)) v = -dive(S, depth - 1, -b, -a, ply + 1);
        } finally { back(S, m, o); }
        if (v > best) { best = v; bm = m; if (v > a) a = v; if (a >= b) { if (!m.x) { killers[ply] = m.from * 64 + m.to; hist[m.from * 64 + m.to] += depth * depth; } break; } }
      }
      if (!n) return check ? -MATE + ply : 0;
      if (memo.size < 150000) memo.set(k, { d: depth, v: best, f: best >= b ? 1 : best <= a0 ? -1 : 0, m: bm });
      return best;
    }
    return { dive, Out };
  }

  /** A mate found by ordinary chess may still be undone by the loser's stand. `v` is for colour t. */
  const unsure = (v, S, t) => (Math.abs(v) > MATE - 200 && S.st[v > 0 ? -t : t] ? Math.sign(v) * (2000 - (MATE - Math.abs(v))) : v);
  /** Scores of the side to move's ordinary moves, best first. */
  function rate(S0, depth, ms) {
    const S = { b: S0.b.slice(), t: S0.t, c: S0.c, ep: S0.ep, ice: S0.ice };
    const end = Date.now() + ms, { dive, Out } = searcher(end);
    let list = legal(S0).map((m) => ({ m, v: 0 }));
    const kept = new Map(), open = (N, m) => { const k = m.from * 64 + m.to; if (!kept.has(k)) kept.set(k, Date.now() > end ? -900 : -(rate(N, 1, 30)[0]?.v ?? 0) - 60); return kept.get(k); };
    for (let d = 1; d <= depth; d++) {
      const now = []; let best = -Infinity;
      try {
        for (const { m } of list) {
          const { S: N } = play(S0, { k: 'move', ...m }); const r = result(N);
          // A wide window keeps the scores comparable, so weaker levels can choose among them.
          const bare = !r && N.veil === S0.t && attacked(N.b, kingAt(N.b, S0.t), -S0.t); // safe for now, but it has to get away next turn
          let v = r ? (r.win * S0.t) * MATE : bare ? open(N, m) : -dive({ b: N.b, t: N.t, c: N.c, ep: N.ep, ice: N.ice }, d - 1, -MATE, -(best - 60 < -MATE ? -MATE : best - 60), 1);
          if (!r) v = unsure(v, N, S0.t); // a mate is not certain against a stand
          now.push({ m, v }); if (v > best) best = v;
        }
      } catch (e) {
        if (!(e instanceof Out)) throw e;
        if (now.length) { const done = new Set(now.map((x) => x.m)); if (now[0].m === list[0].m) list = [...now.sort((a, b) => b.v - a.v), ...list.filter((x) => !done.has(x.m)).map((x) => ({ ...x, v: -Infinity }))]; }
        break;
      }
      list = now.sort((a, b) => b.v - a.v);
      if (best > MATE - 100) break;
    }
    return list;
  }
  const loot = (S, a, sq) => { const b = now(S); return victims(b, a, sq, S.t).reduce((n, s) => n + VAL[Math.abs(b[s])], 0); };
  const bestAims = (S, a, n) => aims(S, a).map((sq) => ({ sq, v: loot(S, a, sq) })).sort((x, y) => y.v - x.v).slice(0, n);
  /** Where a walk through erased time is worth a closer look: safe squares, the ones next to prey first. */
  function landings(S, n) {
    const t = S.t, hand = status(S, 'pierce') !== 'cooldown' && !S.used.includes('pierce'), way = walks(S), out = [];
    for (const s of Object.keys(way).map(Number)) {
      const N = passed(S, s), bare = attacked(N.b, s, -t); let prey = 0;
      if (hand) for (let q = 0; q < 64; q++) if (S.b[q] * t < 0 && S.b[q] !== -6 * t && gap(s, q) <= PIERCE_REACH) prey = Math.max(prey, VAL[Math.abs(S.b[q])]);
      out.push({ s, v: prey - (bare ? 1500 : 0) - gap(s, t > 0 ? 4 : 60) * 12 });
    }
    return out.sort((x, y) => y.v - x.v).slice(0, n).map((x) => x.s);
  }
  /** Acts that end the danger to a king without ordinary moves; a use of erased time includes its walk. */
  const rescue = (S) => escape(S).reduce((l, a) => [...l, ...(a.a === 'erase' ? passage(S, landings(S, 1)[0]) : [a])], []);
  /** The uses of abilities worth a closer look. */
  function tries(S, rnd) {
    const t = S.t, out = [];
    for (const a of ATTACKS) if (status(S, a) === 'ready') for (const { sq } of bestAims(S, a, 3)) if (now(S)[sq] * t < 0) out.push({ k: 'hit', a, sq });
    if (status(S, 'worm') === 'ready') {
      const list = [], k = kingAt(S.b, t);
      S.b.forEach((p, from) => { if (p * t > 0) for (const to of wormTo(S, from)) if (S.b[to] * t < 0) { const b = S.b.slice(); b[to] = p; b[from] = 0; list.push({ from, to, v: VAL[Math.abs(S.b[to])] - (p !== 6 * t && attacked(b, to, -t) ? VAL[Math.abs(p)] : 0) }); } });
      for (const { from, to } of list.sort((x, y) => y.v - x.v).slice(0, 5)) out.push({ k: 'hit', a: 'worm', from, to });
      const to = inCheck(S) ? haven(S) : -1; if (to >= 0) out.push({ k: 'hit', a: 'worm', from: k, to });
    }
    if (S.st[t] !== 'd4c') return out;
    if (status(S, 'flag') === 'ready') {
      const list = [];
      S.b.forEach((p, from) => { if (p * t > 0 && p !== 6 * t) for (const to of flagTo(S, from)) if (S.b[to] * t < 0) { const b = S.b.slice(); b[to] = p; b[from] = 0; list.push({ from, to, v: VAL[Math.abs(S.b[to])] - (attacked(b, to, -t) ? VAL[Math.abs(p)] : 0) }); } });
      for (const { from, to } of list.sort((x, y) => y.v - x.v).slice(0, 5)) out.push({ k: 'hit', a: 'flag', from, to });
      const k = kingAt(S.b, t), to = inCheck(S) ? haven(S) : -1; if (to >= 0) out.push({ k: 'hit', a: 'flag', from: k, to });
      if (inCheck(S)) { const trade = flagTo(S, k).filter((s) => S.b[s] * t > 0)[0]; if (trade !== undefined) out.push({ k: 'hit', a: 'flag', from: k, to: trade }); }
    }
    if (status(S, 'clones') === 'ready') out.push(...thrice(S).sort((x, y) => Math.abs(S.b[y[0]]) - Math.abs(S.b[x[0]])).slice(0, 3).filter((l) => clonable(S, l)).map((list) => ({ k: 'hit', a: 'clones', list })));
    if (status(S, 'train') === 'ready') out.push({ k: 'hit', a: 'train', r: rnd() });
    return out;
  }
  /** Ghosts do not last, so the fewer moves they have left, the less of their value counts. For White. */
  const faint = (S) => Object.entries(S.g).reduce((v, [s, x]) => v - x.c * VAL[Math.abs(S.b[s])] * (1 - 0.1 * x.n), 0);
  const sober = (v, S, c) => (Math.abs(v) > MATE - 200 ? v : v + faint(S) * c);
  /** What the position is worth to the side to move, which still has its ordinary move ahead. */
  const worth = (S, depth = 1, ms = 60) => { const r = result(S); return r ? r.win * S.t * MATE : sober(rate(S, depth, ms)[0]?.v ?? -MATE, S, S.t); };

  // ---- Values for the evaluation bar and the game review
  /** Ordinary chess value of a position in centipawns for White; the deepest search that finished in time. */
  function gauge(S, depth = 5, ms = 300) {
    const r = result(S); if (r) return r.win * MATE;
    // After a blow the other king may already stand in check, which ordinary search takes for a won game.
    if (attacked(S.b, kingAt(S.b, -S.t), S.t)) return worth(S, Math.min(3, depth), ms) * S.t;
    const { dive, Out } = searcher(Date.now() + ms);
    let v = evaluate(S.b, S.t);
    try { for (let d = 1; d <= depth; d++) v = dive({ b: S.b.slice(), t: S.t, c: S.c, ep: S.ep, ice: S.ice }, d, -MATE, MATE, 1); } catch (e) { if (!(e instanceof Out)) throw e; }
    return sober(unsure(v * S.t, S, 1), S, 1);
  }
  /**
   * What the best turn here would have been, and the value it leads to, measured just like the turn played.
   * An ability kept for later is not lost, so a turn of plain chess (`plain`) is compared with the best plain
   * move; a stronger ability is only mentioned in `power`.
   */
  function judge(S, plain, depth = 4, ms = 300) {
    if (result(S)) return null;
    const best = (use) => {
      const acts = plan(S, { depth, ms, noise: 0 }, use, Math.random).map((a) => (a.k === 'move' ? { k: 'move', from: a.from, to: a.to, p: a.p } : a));
      let N = S; const text = [];
      for (const a of acts) { const r = play(N, a); N = r.S; text.push(r.ev.text); }
      return { acts, text: text.join(' '), v: gauge(N, depth, ms) };
    };
    const full = best(true), able = full.acts[0].k !== 'move';
    return plain && able ? { ...best(false), power: { text: full.text, v: full.v } } : full;
  }

  const LEVELS = {
    easy: { depth: 0, ms: 50, noise: 0, power: 0.3 },
    normal: { depth: 2, ms: 300, noise: 70, power: 0.55 },
    medium: { depth: 3, ms: 700, noise: 20, power: 0.85 },
    hard: { depth: 12, ms: 1500, noise: 0, power: 1 },
  };
  const same = (a, b) => a.length === b.length && a.every((x, i) => x.k === b[i].k && x.a === b[i].a && x.from === b[i].from && x.to === b[i].to && x.sq === b[i].sq && (x.p || 0) === (b[i].p || 0) && String(x.list) === String(b[i].list));
  const run = (S, acts) => acts.reduce((x, a) => play(x, a).S, S);
  /** A whole turn for the computer: abilities, if any, and then the move. */
  function think(S, level, limit = Infinity, rnd = Math.random) {
    const f = S.fate;
    // Fate repeats itself: the same turn brings the same answer.
    if (f && f.t !== S.t && same(f.now, f.mine)) return f.reply;
    if (S.traps.some((x) => x.t !== S.t)) {
      // It does not know of the other side's holes. If one swallows a piece halfway through the turn, it thinks again.
      const acts = think({ ...S, traps: S.traps.filter((x) => x.t === S.t) }, level, limit, rnd), done = []; let N = S;
      for (const a of acts) { try { N = play(N, a).S; } catch { break; } done.push(a); if (N.t !== S.t) return done; }
      return N.t !== S.t || result(N) ? done : [...done, ...think(N, level, limit, rnd)];
    }
    if (S.mist && S.mist.t !== S.t) return grope(S, level, limit, rnd);
    let acts = turn(S, level, limit, rnd);
    if (f && f.t === S.t) {
      // It has seen the answer. A turn that went well is played again; otherwise it looks for another one.
      const ahead = (l) => { try { const N = run(S, l); return result(N) ? result(N).win * S.t * MATE : gauge(N, 3, 250) * S.t; } catch { return -Infinity; } };
      const seen = ahead([...f.mine, ...f.reply]);
      if (same(acts, f.mine)) { const old = f.mine.at(-1), other = rate(run(S, f.mine.slice(0, -1)), 3, 400).find(({ m }) => m.from !== old.from || m.to !== old.to); if (other) acts = [...f.mine.slice(0, -1), { k: 'move', ...other.m }]; }
      return seen >= ahead(acts) - 30 ? f.mine : acts;
    }
    // What the search cannot weigh: hiding the king, and looking ahead when the enemy has something to take.
    const power = LEVELS[level].power * 0.5, extra = [];
    if (acts.length && status(S, 'mist') === 'ready' && rnd() < power) {
      const N = run(S, acts), t = S.t; if (result(N)) return acts;
      const worthOf = (s) => zone(s).reduce((n, q) => n + (N.b[q] === 6 * t ? 500 : N.b[q] * t > 0 ? VAL[N.b[q] * t] * (attacked(N.b, q, -t) ? 1 : 0.3) : 0), 0);
      extra.push({ k: 'hit', a: 'mist', sq: N.b.map((_, s) => [worthOf(s), s]).sort((a, b) => b[0] - a[0])[0][1] });
    }
    if (acts.length && status(S, 'epitaph') === 'ready' && !inCheck(S) && rnd() < power) { const N = run(S, acts); if (!result(N) && legal(N).some((m) => m.x)) extra.push({ k: 'hit', a: 'epitaph' }); }
    if (acts.length && status(S, 'hole') === 'ready' && rnd() < power * 2) {
      // A hole goes where the enemy most wants to come.
      const M = run(S, acts.slice(0, -1)), N = run(M, acts.slice(-1)); let sq;
      if (!result(N)) { const may = holes(M); sq = rate(N, 2, 200).slice(0, 8).find(({ m }) => may.includes(m.to) && !N.b[m.to] && Math.abs(N.b[m.from]) !== 6)?.m.to; }
      if (sq !== undefined) extra.push({ k: 'hit', a: 'hole', sq });
    }
    return [...acts.slice(0, -1), ...extra, ...acts.slice(-1)];
  }
  /** A turn against the blood mist: the computer sees that something stands there, but not what, and plays by that. */
  function grope(S, level, limit, rnd) {
    const t = S.t, b = S.b.map((p, s) => (p * t < 0 && p !== -6 * t && fogged(S, s, t) ? -2 * t : p)), B = { ...S, b, mist: null, c: rights(b, S.c), ep: -1 };
    try { const acts = turn(B, level, limit, rnd), N = run(S, acts); if (acts.length && (N.t !== t || result(N))) return acts; } catch { /* the mist hid something: an ordinary move then */ }
    if (!legal(S).length) return turn(S, level, limit, rnd);
    const may = legal(S), fits = (m) => may.some((x) => x.from === m.from && x.to === m.to && x.p === m.p);
    const list = level === 'easy' ? [] : rate(B, Math.min(3, LEVELS[level].depth), Math.min(LEVELS[level].ms, limit)).filter((x) => fits(x.m));
    return [{ k: 'move', ...(list[0]?.m || may[Math.floor(rnd() * may.length)]) }];
  }
  function turn(S, level, limit, rnd) {
    const L = LEVELS[level], any = (l) => l[Math.floor(rnd() * l.length)];
    if (level === 'easy') {
      const acts = legal(S).length ? [] : rescue(S); let N = acts.reduce((x, a) => play(x, a).S, S);
      const ready = [...ATTACKS, 'flag', 'train', 'clones', 'erase', 'worm'].filter((a) => status(N, a) === 'ready'), use = ready.length && rnd() < L.power && any(ready);
      const foes = use && ATTACKS.includes(use) ? aims(N, use).filter((sq) => N.b[sq] * N.t < 0) : [], where = use === 'worm' ? wormTo : flagTo, from = where === wormTo || use === 'flag' ? any(N.b.flatMap((p, q) => (p * N.t > 0 && where(N, q).length ? [q] : []))) : -1;
      const act = !use ? null : use === 'flag' || use === 'worm' ? { k: 'hit', a: use, from, to: any(where(N, from)) } : use === 'train' ? { k: 'hit', a: use, r: rnd() } : use === 'clones' ? { k: 'hit', a: use, list: any(thrice(N).filter((l) => clonable(N, l))) } : foes.length ? { k: 'hit', a: use, sq: any(foes) } : null;
      if (!acts.length && use === 'erase') { const way = passage(N, any(landings(N, 12))), M = way.reduce((x, a) => play(x, a).S, N); if (legal(M).length) { N = M; acts.push(...way); } }
      if (!acts.length && act) { const M = play(N, act).S; if (legal(M).length) { N = M; acts.push(act); } }
      return result(N) ? acts : [...acts, { k: 'move', ...any(legal(N)) }];
    }
    return plan(S, { ...L, ms: Math.min(L.ms, limit) }, rnd() < L.power, rnd);
  }
  /** The king's walk in stopped time to the loose pieces it can reach, as lists of actions; each is a prefix of the next. */
  function raid(S) {
    const walks = []; let N = S, acts = [];
    for (let n = 0; n < 4 && acts.length < 10; n++) {
      let best = null; const seen = new Set([kingAt(N.b, N.t)]); let edge = [{ N, path: [] }];
      for (let d = 1; d < 5 && edge.length && !best; d++) {
        const next = [];
        for (const e of edge) for (const m of legal(e.N)) {
          const act = { k: 'move', from: m.from, to: m.to, p: 0 }, path = [...e.path, act];
          if (m.x) { if (!best || Math.abs(m.x) > best.x) best = { x: Math.abs(m.x), path, N: play(e.N, act).S }; }
          else if (!seen.has(m.to)) { seen.add(m.to); next.push({ N: play(e.N, act).S, path }); }
        }
        edge = next;
      }
      if (!best) break;
      N = best.N; acts = [...acts, ...best.path]; walks.push({ N, acts });
    }
    return walks;
  }
  /** What a move does for Tusk's next act. */
  const growth = (S, m) => { if (S.st[S.t] !== 'tusk') return 0; const E = S.evo[S.t]; return (m.x && E.took < TOOK ? 25 : 0) + (!E.knight && E.hot && Math.abs(S.b[m.from]) === 2 && inCheck(S) ? 120 : 0); };
  function plan(S, L, use, rnd) {
    const acts = []; let N = S; const go = (...l) => { for (const a of l) { acts.push(a); N = play(N, a).S; } };
    if (!legal(S).length) go(...rescue(S));
    use = use && !!S.st[S.t]; const win = use && legal(N).length ? worth(N, Math.min(2, L.depth), L.ms / 4) : 0;
    if (use && win < MATE - 100) {
      let v = worth(N);
      const end = Date.now() + L.ms / 2;
      // Abilities are free, so each blow that improves the position is struck, the best one first.
      const blows = (M) => {
        const list = [];
        for (let n = 0; n < 4; n++) {
          let best = null;
          for (const act of tries(M, rnd)) {
            if (Date.now() > end && best) break;
            const x = worth(struck(M, act)); if (!best || x > best.x) best = { act, x };
          }
          if (!best || best.x < v + 15) break;
          list.push(best.act); M = play(M, best.act).S; v = best.x;
        }
        return list;
      };
      if (status(N, 'erase') === 'ready') {
        // Is a walk behind the enemy, with the blow that follows, better than staying?
        const stay = blows(N), base = v; let best = { v: v + 40, to: -1 };
        for (const to of landings(N, 5)) {
          if (Date.now() > end + L.ms / 3) break;
          const M = passed(N, to); let x = worth(M);
          for (const { sq } of bestAims(M, 'pierce', 2)) if (status(M, 'pierce') === 'ready') x = Math.max(x, worth(struck(M, { a: 'pierce', sq })));
          if (x > best.v) best = { v: x, to };
        }
        if (best.to >= 0) { go(...passage(N, best.to)); v = worth(N); go(...blows(N)); } else { v = base; go(...stay); }
      } else if (status(N, 'stop') === 'ready') {
        if (clashes(N)) { go({ k: 'stop' }); go(...blows(N)); }
        else {
          const M = play(N, { k: 'stop' }).S, hits = blows(M), H = hits.reduce((x, a) => play(x, a).S, M);
          let best = { v: v + 30, acts: [] };
          for (const w of raid(H)) { const x = worth(play(w.N, { k: 'go' }).S); if (x > best.v) best = { v: x, acts: w.acts }; }
          // Without a walk for the king the blows land just as well in running time.
          if (best.acts.length || hits.length > 1) go({ k: 'stop' }, ...hits, ...best.acts, { k: 'go' }); else go(...hits);
        }
      } else go(...blows(N));
    }
    if (result(N)) return acts;
    const list = rate(N, L.depth, L.ms).map((x) => ({ ...x, v: x.v + (rnd() - 0.5) * 2 * L.noise + growth(N, x.m) })).sort((a, b) => b.v - a.v);
    return list.length ? [...acts, { k: 'move', ...list[0].m }] : acts;
  }

  return { TOOK, stage, holes, wormTo, STANDS, ATTACKS, COOLDOWN, MATE_MS, START, VAL, start, play, legal, aims, escape, status, victims, zone, settle, targets, clashes, flagTo, left, mated, haven, fogged, walks, passage, real, clonable, COPIES, GHOST_MOVES, result, flag, inCheck, onlyAbility, kingAt, think, gauge, judge, MATE, name, square, rank, file, pseudo, put, unput, rights, attacked };
})();

export default Core;
