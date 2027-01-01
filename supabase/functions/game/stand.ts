// Stand Battle rules (D4C and The World), shared by the browser and the server function.
// A game is a list of tokens: plain SAN moves plus ability tokens such as "BW:a1c4".
// Random results are written into the token, so replaying a game always gives the same position.
import { Chess } from 'chess.js';
import { type Color, type Outcome, other, winFor } from './rules.ts';

export type StandId = 'd4c' | 'tw';
/** Which stand each king has. `sandbox` removes the waiting between uses. */
export interface Setup { w: StandId | null; b: StandId | null; sandbox?: boolean }

/** 'ze' is not a button: it is the moment stopped time starts again. */
export type Ability = 'bw' | 'ps' | 'de' | 'nv' | 'lt' | 'zw' | 'mb' | 'kn' | 'dp' | 'rr' | 'ze';
export const ABILITIES: Record<StandId, Ability[]> = {
  d4c: ['bw', 'ps', 'de', 'nv', 'lt'],
  tw: ['zw', 'mb', 'kn', 'dp', 'rr'],
};
const ALL: Ability[] = [...ABILITIES.d4c, ...ABILITIES.tw];
export type Attack = 'mb' | 'kn' | 'dp' | 'rr';
const isAttack = (a: Ability): a is Attack => a === 'mb' || a === 'kn' || a === 'dp' || a === 'rr';
/** Own turns to wait, and uses per game. */
export const COOLDOWN: Record<Ability, number> = { bw: 4, ps: 4, de: 3, nv: 0, lt: 3, zw: 4, mb: 2, kn: 2, dp: 2, rr: 4, ze: 0 };
export const LIMIT: Record<Ability, number> = {
  bw: 5, ps: Infinity, de: Infinity, nv: 1, lt: 3, zw: Infinity, mb: Infinity, kn: Infinity, dp: Infinity, rr: Infinity, ze: Infinity,
};
export const MAX_COPIES = 3;
export const COPY_TURNS = 3;
/** Own turns before a stand's abilities can first be used (not in the sandbox). */
const WARMUP: Partial<Record<Ability, number>> = { zw: 4, mb: 3, kn: 3, dp: 2, rr: 5 };
/** The World: how long time stands still. Only the king walks in it, as often as it likes. */
export const STOP_MS = 9000;

/** Animation lengths. Clocks wait for them, so an effect never costs anyone time. */
export const FX_MS: Record<Ability, number> = {
  bw: 2200, ps: 2000, de: 1900, nv: 2200, lt: 2400, zw: 1900, mb: 2300, kn: 2000, dp: 1700, rr: 3000, ze: 2100,
};
/** Attacks prepared in stopped time are shorter: they only strike when it ends. */
const HELD_MS: Record<Attack, number> = { mb: 1300, kn: 1100, dp: 900, rr: 1700 };
export const FX_QUICK_MS = 650;
export const isFast = (timeControl: string) => timeControl === '1+0' || timeControl === '3+2';
type Timed = Pick<StandPly, 'ability' | 'stop' | 'hits'>;
export function fxLength(p: Partial<Timed>): number {
  if (!p.ability) return 0;
  if (p.stop && isAttack(p.ability)) return HELD_MS[p.ability];
  return p.ability === 'ze' && !p.hits?.length ? 900 : FX_MS[p.ability];
}
export const pauseFor = (p: Partial<Timed> | undefined, fast: boolean) =>
  !p?.ability ? 0 : fast ? FX_QUICK_MS : fxLength(p);

/** FEN letters, a8 first. */
type Squares = (string | null)[];
export interface Copy { square: string; owner: Color; left: number }
interface Side {
  stand: StandId | null; sandbox: boolean;
  cd: Record<Ability, number>; used: Record<Ability, number>; queenCopied: boolean; queenErased: boolean;
}
/** Stopped time: the side to move keeps the turn, and attacks wait in the queue. */
/** `king` is where the blow came from; `steps` counts the king's moves. */
export interface Stop { queue: { ability: Attack; square: string; king?: string }[]; steps: number; acted: boolean; resets: boolean }
export interface StandState { fen: string; copies: Copy[]; sides: Record<Color, Side>; keys: string[]; stop?: Stop }

export interface StandPly {
  token: string; san: string; color: Color; before: string; after: string; from: string; to: string;
  captured?: string;
  ability?: Ability;
  /** Piece the ability acts on, as a FEN letter. */
  piece?: string;
  /** Love Train: the square hit by the ray. */
  hit?: string;
  /** The World: every piece removed by this move. */
  hits?: { square: string; piece: string; ability: Attack }[];
  /** Attacks carried out when time starts again. */
  released?: Stop['queue'];
  /** Set while time is stopped after this move. */
  stop?: Stop;
  /** Where the king that used the ability stood. */
  king: string;
  copies: Copy[];
  /** Copies whose time ran out with this move. */
  expired: string[];
}

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const zeros = () => Object.fromEntries([...ALL, 'ze'].map((a) => [a, 0])) as Record<Ability, number>;
const BOTH_D4C: Setup = { w: 'd4c', b: 'd4c' };
export function startState(fen = START, setup: Setup = BOTH_D4C): StandState {
  const make = (c: Color): Side => ({
    stand: setup[c], sandbox: !!setup.sandbox,
    cd: { ...zeros(), ...(setup[c] === 'tw' && !setup.sandbox && WARMUP) }, used: zeros(), queenCopied: false, queenErased: false,
  });
  const s: StandState = { fen, copies: [], sides: { w: make('w'), b: make('b') }, keys: [] };
  return { ...s, keys: [keyOf(s)] };
}
/** "d4c/tw": White's and Black's stands as stored with an online game; "-" is none. */
export function parseSetup(text: string): Setup {
  const [w, b = w] = text.split('/').map((x) => (x === 'd4c' || x === 'tw' ? x : null));
  return { w, b };
}
export const turnOfFen = (fen: string) => fen.split(' ')[1] as Color;

// ---- Board helpers

const at = (sq: string) => (8 - Number(sq[1])) * 8 + sq.charCodeAt(0) - 97;
const name = (i: number) => String.fromCharCode(97 + (i % 8)) + (8 - (i >> 3));
export const colorOf = (p: string): Color => (p === p.toUpperCase() ? 'w' : 'b');
const lastRank = (i: number) => i < 8 || i > 55;

export function readBoard(fen: string): Squares {
  const out: Squares = [];
  for (const ch of fen.split(' ')[0]) {
    if (ch === '/') continue;
    if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) out.push(null);
    else out.push(ch);
  }
  return out;
}
export function writeBoard(b: Squares): string {
  const rows = [];
  for (let r = 0; r < 8; r++) {
    rows.push(b.slice(r * 8, r * 8 + 8).map((p) => p ?? '1').join('').replace(/1+/g, (x) => String(x.length)));
  }
  return rows.join('/');
}
export const pieceAt = (fen: string, sq: string) => readBoard(fen)[at(sq)];
/** The same position with some squares emptied or refilled; used for animation frames. */
export function patchFen(fen: string, changes: Record<string, string | null>): string {
  const b = readBoard(fen);
  for (const sq in changes) b[at(sq)] = changes[sq];
  return [writeBoard(b), ...fen.split(' ').slice(1)].join(' ');
}
const kingOf = (b: Squares, c: Color) => b.indexOf(c === 'w' ? 'K' : 'k');

const LINES = [[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const JUMPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];

/** Squares from which `by` attacks `target`. */
export function attackers(b: Squares, target: number, by: Color): number[] {
  const found: number[] = [];
  const [row, col] = [target >> 3, target % 8];
  const look = (r: number, c: number) => (r < 0 || r > 7 || c < 0 || c > 7 ? undefined : b[r * 8 + c]);
  const own = (p: string | null | undefined, kinds: string) => !!p && colorOf(p) === by && kinds.includes(p.toLowerCase());
  LINES.forEach(([dr, dc], d) => {
    for (let n = 1; n < 8; n++) {
      const p = look(row + dr * n, col + dc * n);
      if (p === undefined) return;
      if (!p) continue;
      if (own(p, d < 4 ? 'rq' : 'bq') || (n === 1 && own(p, 'k'))) found.push((row + dr * n) * 8 + col + dc * n);
      return;
    }
  });
  for (const [dr, dc] of JUMPS) if (own(look(row + dr, col + dc), 'n')) found.push((row + dr) * 8 + col + dc);
  const back = by === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) if (own(look(row + back, col + dc), 'p')) found.push((row + back) * 8 + col + dc);
  return found;
}
const checked = (b: Squares, c: Color) => attackers(b, kingOf(b, c), other(c)).length > 0;

const chessOf = (fen: string) => new Chess(fen, { skipValidation: true });
const isMated = (s: StandState) => !s.stop && checked(readBoard(s.fen), turnOfFen(s.fen)) && !chessOf(s.fen).moves().length;

// ---- What each ability may do right now. An empty list means "not available".

const copyAt = (s: StandState, sq: string) => s.copies.find((c) => c.square === sq);
const ready = (s: StandState, a: Ability) => {
  const me = s.sides[turnOfFen(s.fen)];
  return !!me.stand && ABILITIES[me.stand].includes(a) && me.cd[a] === 0 && me.used[a] < LIMIT[a];
};
const own = (s: StandState, enemy = false) => {
  const c = enemy ? other(turnOfFen(s.fen)) : turnOfFen(s.fen);
  return readBoard(s.fen).flatMap((p, i) => (p && colorOf(p) === c ? [{ p, i }] : []));
};

function movedTo(b: Squares, from: number, to: number, piece = b[from]): Squares {
  const next = [...b];
  next[from] = null;
  next[to] = piece;
  return next;
}

/** Between Worlds: squares the piece on `from` may be sent to. */
export function teleports(s: StandState, from: string): string[] {
  const b = readBoard(s.fen);
  const me = turnOfFen(s.fen);
  const p = b[at(from)];
  if (!p || colorOf(p) !== me) return [];
  const home = me === 'w' ? 7 : 0;
  return b.flatMap((q, i) => {
    if (q || (p.toLowerCase() === 'p' && i >> 3 === home)) return [];
    return checked(movedTo(b, at(from), i), me) ? [] : [name(i)];
  });
}
/** Parallel Self: squares where a copy of the piece on `from` may appear. */
export function copySquares(s: StandState, from: string): string[] {
  const b = readBoard(s.fen);
  const me = turnOfFen(s.fen);
  const p = b[at(from)];
  if (!p || colorOf(p) !== me || p.toLowerCase() === 'k' || copyAt(s, from)) return [];
  if (p.toLowerCase() === 'q' && s.sides[me].queenCopied) return [];
  return b.flatMap((q, i) => {
    if (q || (p.toLowerCase() === 'p' && lastRank(i))) return [];
    const next = [...b];
    next[i] = p;
    return checked(next, me) ? [] : [name(i)];
  });
}
/** Double Existence: enemy pieces that may be erased. */
export function erasable(s: StandState): string[] {
  const b = readBoard(s.fen);
  const me = turnOfFen(s.fen);
  return own(s, true).flatMap(({ p, i }) => {
    if (p.toLowerCase() === 'k' || (p.toLowerCase() === 'q' && s.sides[me].queenErased)) return [];
    const next = [...b];
    next[i] = null;
    return checked(next, me) ? [] : [name(i)];
  });
}
/** The New Valentine: pawns the mated king may replace. */
export function valentinePawns(s: StandState): string[] {
  const b = readBoard(s.fen);
  const me = turnOfFen(s.fen);
  return own(s).flatMap(({ p, i }) => {
    if (p.toLowerCase() !== 'p') return [];
    const next = movedTo(b, kingOf(b, me), i);
    // The same player moves next, so the enemy king may not be left in check either.
    return checked(next, me) || checked(next, other(me)) ? [] : [name(i)];
  });
}
/** Love Train: the checking piece and the squares it may be thrown to. */
function deflections(s: StandState): { from: string; to: string[] } | null {
  const b = readBoard(s.fen);
  const me = turnOfFen(s.fen);
  const checkers = attackers(b, kingOf(b, me), other(me));
  if (checkers.length !== 1) return null;
  const pawn = b[checkers[0]]!.toLowerCase() === 'p';
  const to = b.flatMap((q, i) =>
    (q || (pawn && lastRank(i)) || checked(movedTo(b, checkers[0], i), me) ? [] : [name(i)]));
  return to.length ? { from: name(checkers[0]), to } : null;
}
/** The World: the squares a blow would clear. Kings and own pieces are never touched. */
export function struck(b: Squares, a: Attack, square: string, me: Color): string[] {
  const [row, col] = [at(square) >> 3, at(square) % 8];
  const reach = a === 'rr' ? 1 : 0;
  return b.flatMap((p, i) =>
    (p && colorOf(p) !== me && p.toLowerCase() !== 'k' && Math.abs((i >> 3) - row) <= reach && Math.abs((i % 8) - col) <= reach ? [name(i)] : []));
}
const without = (b: Squares, squares: string[]) => {
  const next = [...b];
  for (const sq of squares) next[at(sq)] = null;
  return next;
};
/** The board as it will be once every waiting attack has landed. */
const settled = (b: Squares, queue: Stop['queue'], me: Color) =>
  without(b, queue.flatMap((q) => struck(b, q.ability, q.square, me)));

/** The World: squares an attack may be aimed at (for the road roller, the centre of its 3×3 zone). */
export function strikeSquares(s: StandState, a: Attack): string[] {
  const b = readBoard(s.fen);
  const me = turnOfFen(s.fen);
  const queue = s.stop?.queue ?? [];
  const now = settled(b, queue, me);
  let squares = b.map((_, i) => name(i));
  if (a === 'dp') {
    // The first piece in each direction from the king.
    const k = kingOf(b, me);
    squares = LINES.flatMap(([dr, dc]) => {
      for (let r = (k >> 3) + dr, c = (k % 8) + dc; r >= 0 && r < 8 && c >= 0 && c < 8; r += dr, c += dc) {
        if (b[r * 8 + c]) return [name(r * 8 + c)];
      }
      return [];
    });
  }
  return squares.filter((sq) => {
    const hit = struck(now, a, sq, me);
    return hit.length > 0 && !checked(without(now, hit), me);
  });
}
function rayTargets(b: Squares, me: Color): string[] {
  return b.flatMap((p, i) => {
    if (!p || colorOf(p) === me || p.toLowerCase() === 'k') return [];
    const next = [...b];
    next[i] = null;
    return checked(next, me) ? [] : [name(i)];
  });
}
/** Rolls Love Train's random results. The server does this in online games. */
export function rollLoveTrain(s: StandState, random: () => number = Math.random): string | null {
  const d = ready(s, 'lt') ? deflections(s) : null;
  if (!d) return null;
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  const to = pick(d.to);
  const targets = rayTargets(movedTo(readBoard(s.fen), at(d.from), at(to)), turnOfFen(s.fen));
  return `LT:${d.from}${to}${targets.length ? `x${pick(targets)}` : ''}`;
}

export type Status = 'noStand' | 'ready' | 'cooldown' | 'spent' | 'copies' | 'noTarget' | 'needsCheck' | 'needsMate' | 'mated';

/** Whether the side to move can use an ability, and if not, why. */
export function statusOf(s: StandState, a: Ability, mated = isMated(s)): Status {
  const c = turnOfFen(s.fen);
  const { stand } = s.sides[c];
  if (!stand || !ABILITIES[stand].includes(a)) return 'noStand';
  if (s.sides[c].used[a] >= LIMIT[a]) return 'spent';
  if (s.sides[c].cd[a] > 0) return 'cooldown';
  if (a === 'lt') return !checked(readBoard(s.fen), c) ? 'needsCheck' : deflections(s) ? 'ready' : 'noTarget';
  if (a === 'nv') return !mated ? 'needsMate' : valentinePawns(s).length ? 'ready' : 'noTarget';
  if (mated) return 'mated';
  if (a === 'zw') return s.stop ? 'cooldown' : 'ready';
  if (isAttack(a)) return strikeSquares(s, a).length ? 'ready' : 'noTarget';
  if (a === 'ps' && s.copies.filter((x) => x.owner === c).length >= MAX_COPIES) return 'copies';
  const any = a === 'de' ? erasable(s).length > 0
    : own(s).some(({ i }) => (a === 'bw' ? teleports : copySquares)(s, name(i)).length > 0);
  return any ? 'ready' : 'noTarget';
}
export const rescues = (s: StandState): Ability[] => (['nv', 'lt'] as const).filter((a) => statusOf(s, a, true) === 'ready');

// ---- Playing a token

const keyOf = (s: StandState) => JSON.stringify([s.fen.split(' ').slice(0, 4), s.copies, s.sides]);

/** Rights survive only while king and rook are both at home. */
function castling(rights: string, b: Squares): string {
  const home = { K: ['e1', 'h1', 'K', 'R'], Q: ['e1', 'a1', 'K', 'R'], k: ['e8', 'h8', 'k', 'r'], q: ['e8', 'a8', 'k', 'r'] };
  const kept = [...rights].filter((r) => {
    const h = home[r as 'K'];
    return h && b[at(h[0])] === h[2] && b[at(h[1])] === h[3];
  });
  return kept.join('') || '-';
}

/** Throws when the token is not legal in this position. */
export function playToken(s: StandState, move: string | { from: string; to: string; promotion?: string }): { state: StandState; ply: StandPly } {
  const [, turn, rights, , half, full] = s.fen.split(' ');
  const me = turn as Color;
  const board = readBoard(s.fen);
  const king = name(kingOf(board, me));
  if (move === 'ZW' || move === 'ZE') return stopTime(s, move);
  const m = typeof move === 'string' ? /^(BW|PS|DE|NV|LT|MB|KN|DP|RR):([a-h][1-8])([a-h][1-8])?(?:=([QRBN]))?(?:x([a-h][1-8]))?$/.exec(move) : null;
  const bad = (): never => { throw new Error('illegal_move'); };

  let next = [...board];
  let copies = s.copies.map((c) => ({ ...c }));
  let ep = '-';
  let resets = false;
  let label: string;
  let token: string;
  let extra: Partial<StandPly> & { from: string; to: string };
  let ability: Ability | undefined;
  let hits: StandPly['hits'];
  const sides = structuredClone(s.sides);
  const drop = (sq: string) => { copies = copies.filter((c) => c.square !== sq); };
  const carry = (from: string, to: string) => { for (const c of copies) if (c.square === from) c.square = to; };

  if (m) {
    const [, kind, from, to, promo, hit] = m;
    ability = kind.toLowerCase() as Ability;
    if (statusOf(s, ability) !== 'ready') bad();
    const piece = board[at(from)]!;
    token = move as string;
    extra = { from, to: to ?? from, piece };
    if (ability === 'bw') {
      const promotes = piece?.toLowerCase() === 'p' && !!to && lastRank(at(to));
      if (!to || hit || !teleports(s, from).includes(to) || promotes !== !!promo) bad();
      next = movedTo(board, at(from), at(to), promo ? (me === 'w' ? promo : promo.toLowerCase()) : piece);
      carry(from, to);
      resets = promotes && !copyAt(s, from);
      label = `BW ${from}→${to}${promo ? `=${promo}` : ''}`;
    } else if (ability === 'ps') {
      if (!to || hit || promo || !copySquares(s, from).includes(to)) bad();
      next[at(to)] = piece;
      if (piece.toLowerCase() === 'q') sides[me].queenCopied = true;
      label = `PS ${from}→${to}`;
    } else if (ability === 'de') {
      if (to || hit || promo || !erasable(s).includes(from)) bad();
      next[at(from)] = null;
      if (piece.toLowerCase() === 'q') sides[me].queenErased = true;
      extra.captured = piece.toLowerCase();
      resets = !copyAt(s, from);
      drop(from);
      label = `DE ×${from}`;
    } else if (isAttack(ability)) {
      if (to || hit || promo || !strikeSquares(s, ability).includes(from)) bad();
      label = `${LABEL[ability]} ${from}`;
      if (s.stop) {
        // It hangs in the air until time starts again.
        const side = sides[me];
        side.used[ability]++;
        side.cd[ability] = side.sandbox ? 0 : COOLDOWN[ability];
        const stop: Stop = { ...s.stop, queue: [...s.stop.queue, { ability, square: from, king }], acted: true };
        return {
          state: { ...s, sides, stop },
          ply: { ...extra, token, san: label, color: me, before: s.fen, after: s.fen, ability, king, copies, expired: [], stop },
        };
      }
      hits = land(board, [{ ability, square: from }], me);
      next = without(board, hits.map((h) => h.square));
      resets = hits.some((h) => !copyAt(s, h.square));
      hits.forEach((h) => drop(h.square));
      if (ability === 'rr') label += ` ×${hits.length}`;
      if (hits.length === 1) extra.captured = hits[0].piece.toLowerCase();
    } else if (ability === 'nv') {
      if (to || hit || promo || !valentinePawns(s).includes(from)) bad();
      next = movedTo(board, at(king), at(from));
      extra = { from: king, to: from, piece: board[at(king)]! };
      drop(from);
      resets = true;
      label = `NV ${king}→${from}`;
    } else {
      const d = deflections(s)!;
      if (!to || promo || d.from !== from || !d.to.includes(to)) bad();
      next = movedTo(board, at(from), at(to));
      carry(from, to);
      const targets = rayTargets(next, me);
      if (hit ? !targets.includes(hit) : targets.length) bad();
      if (hit) {
        extra.hit = hit;
        extra.captured = next[at(hit)]!.toLowerCase();
        next[at(hit)] = null;
        drop(hit);
      }
      resets = true;
      label = `LT ${from}→${to}${hit ? ` ×${hit}` : ''}`;
    }
  } else {
    const chess = chessOf(s.fen);
    const played = chess.move(move);
    // Only possible in stopped time, when the enemy king can't step aside.
    if (played.captured === 'k' || (s.stop && played.piece !== 'k')) bad();
    const wasCopy = !!copyAt(s, played.from);
    const victim = played.isEnPassant() ? played.to[0] + played.from[1] : played.to;
    const tookCopy = !!copyAt(s, victim);
    if (played.captured) drop(victim);
    carry(played.from, played.to);
    next = readBoard(chess.fen());
    ep = chess.fen().split(' ')[3];
    resets = (played.piece === 'p' && !wasCopy) || (!!played.captured && !tookCopy);
    token = label = played.san.replace(/[+#]$/, '');
    extra = { from: played.from, to: played.to, captured: played.captured };
  }

  if (s.stop) {
    // Time stands still: the turn, the cooldowns and the copies' lives don't move on.
    if (checked(settled(next, s.stop.queue, me), me)) bad();
    const fen = [writeBoard(next), me, castling(rights, next), '-', half, full].join(' ');
    const stop: Stop = { ...s.stop, steps: s.stop.steps + 1, acted: true, resets: s.stop.resets || resets };
    return {
      state: { ...s, fen, copies, stop },
      ply: { ...extra, token, san: label, color: me, before: s.fen, after: fen, king, copies, expired: [], stop },
    };
  }
  return endTurn(s, { next, copies, sides, ep, resets, ability, extra: { ...extra, hits }, token, label, king });
}

const LABEL: Record<Attack, string> = { mb: 'MUDA', kn: 'KNIVES', dp: 'DONUT', rr: 'ROLLER' };
const land = (b: Squares, queue: Stop['queue'], me: Color) => {
  const gone = new Set<string>();
  return queue.flatMap((q) => struck(b, q.ability, q.square, me).flatMap((square) => {
    if (gone.has(square)) return [];
    gone.add(square);
    return [{ square, piece: b[at(square)]!, ability: q.ability }];
  }));
};

/** Stops time, or starts it again and lets every waiting attack land. */
function stopTime(s: StandState, token: 'ZW' | 'ZE'): { state: StandState; ply: StandPly } {
  const me = turnOfFen(s.fen);
  const board = readBoard(s.fen);
  const king = name(kingOf(board, me));
  const base = { token, color: me, from: king, to: king, king, before: s.fen, after: s.fen, copies: s.copies, expired: [] };
  const sides = structuredClone(s.sides);
  if (token === 'ZW') {
    if (statusOf(s, 'zw') !== 'ready') throw new Error('illegal_move');
    sides[me].used.zw++;
    sides[me].cd.zw = sides[me].sandbox ? 0 : COOLDOWN.zw;
    const stop: Stop = { queue: [], steps: 0, acted: false, resets: false };
    return { state: { ...s, sides, stop }, ply: { ...base, san: 'ZA WARUDO!', ability: 'zw', stop } };
  }
  if (!s.stop) throw new Error('illegal_move');
  const { stop, ...rest } = s;
  // Nothing was done, so the turn has not been used.
  if (!stop.acted) return { state: { ...rest, sides }, ply: { ...base, san: '▶', ability: 'ze' } };
  const hits = land(board, stop.queue, me);
  const gone = hits.map((h) => h.square);
  return endTurn(rest, {
    next: without(board, gone), copies: s.copies.filter((c) => !gone.includes(c.square)).map((c) => ({ ...c })), sides, ep: '-',
    resets: stop.resets || hits.some((h) => !copyAt(s, h.square)), ability: 'ze',
    extra: { from: king, to: king, hits, released: stop.queue }, token, label: `▶${hits.map((h) => ` ×${h.square}`).join('')}`, king,
    waiting: ['zw', ...stop.queue.map((q) => q.ability)],
  });
}

interface Done {
  next: Squares; copies: Copy[]; sides: Record<Color, Side>; ep: string; resets: boolean; ability?: Ability;
  extra: Partial<StandPly> & { from: string; to: string }; token: string; label: string; king: string;
  /** Used in stopped time, so their waiting starts now rather than this turn counting towards it. */
  waiting?: Ability[];
}
function endTurn(s: StandState, d: Done): { state: StandState; ply: StandPly } {
  const [, turn, rights, , half, full] = s.fen.split(' ');
  const me = turn as Color;
  const { sides, resets, ability, extra, token, label, king } = d;
  let { next, copies, ep } = d;
  const expired: string[] = [];
  const spendsTurn = ability !== 'nv';
  if (spendsTurn) {
    for (const a of ALL) if (!d.waiting?.includes(a)) sides[me].cd[a] = Math.max(0, sides[me].cd[a] - 1);
    for (const c of copies.filter((x) => x.owner === me)) {
      c.left = Math.max(0, c.left - 1);
      if (c.left) continue;
      const rest = without(next, [c.square]);
      // A copy shielding its own king stays until it can leave safely.
      if (checked(rest, me)) continue;
      next = rest;
      expired.push(c.square);
      if (ep !== '-' && c.square === ep[0] + (me === 'w' ? '4' : '5')) ep = '-';
    }
    copies = copies.filter((c) => !expired.includes(c.square));
  }
  if (ability) {
    if (!d.waiting) sides[me].cd[ability] = sides[me].sandbox ? 0 : COOLDOWN[ability];
    sides[me].used[ability]++;
    if (ability === 'ps') copies.push({ square: extra.to, owner: me, left: COPY_TURNS });
  }

  const fen = [
    writeBoard(next), spendsTurn ? other(me) : me, castling(stunned(rights, extra, ability, next, me), next), ep,
    resets ? 0 : Number(half) + 1, Number(full) + (spendsTurn && me === 'b' ? 1 : 0),
  ].join(' ');
  const state: StandState = { fen, copies, sides, keys: s.keys };
  state.keys = [...s.keys, keyOf(state)];
  const suffix = checked(next, turnOfFen(fen)) ? (chessOf(fen).moves().length ? '+' : '#') : '';
  return {
    state,
    ply: { ...extra, token, san: label + suffix, color: me, before: s.fen, after: fen, ability, king, copies, expired },
  };
}

/** A king caught by the road roller survives, but may no longer castle. */
function stunned(rights: string, p: Pick<StandPly, 'from' | 'released'>, ability: Ability | undefined, b: Squares, me: Color): string {
  const zones = ability === 'rr' ? [p.from] : (p.released ?? []).filter((q) => q.ability === 'rr').map((q) => q.square);
  const k = kingOf(b, other(me));
  const caught = zones.some((z) => Math.abs((at(z) >> 3) - (k >> 3)) <= 1 && Math.abs((at(z) % 8) - (k % 8)) <= 1);
  return caught ? rights.replace(me === 'w' ? /[kq]/g : /[KQ]/g, '') : rights;
}

export function replayStand(tokens: string[], start = startState()): { state: StandState; plies: StandPly[] } {
  let state = start;
  const plies = tokens.map((t) => {
    const r = playToken(state, t);
    state = r.state;
    return r.ply;
  });
  return { state, plies };
}

export const mateOutcome = (s: StandState): Outcome => ({ result: winFor(other(turnOfFen(s.fen))), reason: 'checkmate' });

/** 'rescue' means checkmate, but the mated player can still answer with an ability. */
export function standOutcome(s: StandState): Outcome | 'rescue' | null {
  if (s.stop) return null;
  const draw = (reason: Outcome['reason']): Outcome => ({ result: '1/2-1/2', reason });
  const chess = chessOf(s.fen);
  if (!chess.moves().length) {
    if (!chess.inCheck()) return draw('stalemate');
    return rescues(s).length ? 'rescue' : mateOutcome(s);
  }
  if (chess.isInsufficientMaterial()) return draw('insufficient');
  const key = s.keys.at(-1);
  if (s.keys.filter((k) => k === key).length >= 3) return draw('repetition');
  if (Number(s.fen.split(' ')[4]) >= 100) return draw('fifty');
  return null;
}

// ---- Text format: PGN headers with ability tokens among the moves

export const STAND_NAME: Record<StandId, string> = { d4c: 'D4C', tw: 'The World' };

export function writeStandPgn(tokens: string[], headers: Record<string, string>, setup = BOTH_D4C): string {
  const { plies } = replayStand(tokens, startState(START, setup));
  let last = '';
  const text = plies.map((p) => {
    const [, turn, , , , n] = p.before.split(' ');
    const mark = `${n}${turn === 'w' ? '.' : '...'}`;
    const show = turn === 'w' ? mark !== last : last !== `${n}.`;
    last = `${n}.`;
    return `${show ? `${mark} ` : ''}${p.token}`;
  });
  const all: Record<string, string> = { ...headers, Variant: 'Stand Battle' };
  all.WhiteStand = setup.w ? STAND_NAME[setup.w] : '-';
  all.BlackStand = setup.b ? STAND_NAME[setup.b] : '-';
  if (setup.sandbox) all.Sandbox = '1';
  const head = Object.entries(all).map(([k, v]) => `[${k} "${v.replace(/[\\"]/g, '\\$&')}"]`);
  return `${head.join('\n')}\n\n${[...text, headers.Result ?? '*'].join(' ')}`;
}
export const isStandPgn = (pgn: string) => /^\s*\[Variant "Stand Battle"\]/m.test(pgn);
export function readStandPgn(pgn: string): { headers: Record<string, string>; tokens: string[]; setup: Setup } | null {
  const headers: Record<string, string> = {};
  const body = pgn.replace(/^\s*\[(\w+) "((?:[^"\\]|\\.)*)"\]\s*$/gm, (_, k, v) => {
    headers[k] = v.replace(/\\(.)/g, '$1');
    return '';
  });
  const tokens = body.replace(/\{[^}]*\}/g, ' ').split(/\s+/)
    .filter((x) => x && !/^(\d+\.+|1-0|0-1|1\/2-1\/2|\*)$/.test(x));
  const id = (v?: string): StandId | null => (v === '-' ? null : v === STAND_NAME.tw ? 'tw' : 'd4c');
  const setup: Setup = { w: id(headers.WhiteStand), b: id(headers.BlackStand), ...(headers.Sandbox && { sandbox: true }) };
  try {
    replayStand(tokens, startState(START, setup));
  } catch {
    return null;
  }
  return tokens.length ? { headers, tokens, setup } : null;
}
