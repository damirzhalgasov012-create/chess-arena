// Stand Battle rules (D4C), shared by the browser and the server function.
// A game is a list of tokens: plain SAN moves plus ability tokens such as "BW:a1c4".
// Random results are written into the token, so replaying a game always gives the same position.
import { Chess } from 'chess.js';
import { type Color, type Outcome, other, winFor } from './rules.ts';

export type Ability = 'bw' | 'ps' | 'de' | 'nv' | 'lt';
export const ABILITIES: Ability[] = ['bw', 'ps', 'de', 'nv', 'lt'];
/** Own turns to wait, and uses per game. */
export const COOLDOWN: Record<Ability, number> = { bw: 4, ps: 4, de: 3, nv: 0, lt: 3 };
export const LIMIT: Record<Ability, number> = { bw: 5, ps: Infinity, de: Infinity, nv: 1, lt: 3 };
export const MAX_COPIES = 3;
export const COPY_TURNS = 3;

/** Animation lengths. Clocks wait for them, so an effect never costs anyone time. */
export const FX_MS: Record<Ability, number> = { bw: 2200, ps: 2000, de: 1900, nv: 2200, lt: 2400 };
export const FX_QUICK_MS = 650;
export const isFast = (timeControl: string) => timeControl === '1+0' || timeControl === '3+2';
export const pauseFor = (ability: Ability | undefined, fast: boolean) =>
  !ability ? 0 : fast ? FX_QUICK_MS : FX_MS[ability];

/** FEN letters, a8 first. */
type Squares = (string | null)[];
export interface Copy { square: string; owner: Color; left: number }
interface Side { cd: Record<Ability, number>; used: Record<Ability, number>; queenCopied: boolean; queenErased: boolean; noStand?: boolean }
export interface StandState { fen: string; copies: Copy[]; sides: Record<Color, Side>; keys: string[] }

export interface StandPly {
  token: string; san: string; color: Color; before: string; after: string; from: string; to: string;
  captured?: string;
  ability?: Ability;
  /** Piece the ability acts on, as a FEN letter. */
  piece?: string;
  /** Love Train: the square hit by the ray. */
  hit?: string;
  /** Where the king that used the ability stood. */
  king: string;
  copies: Copy[];
  /** Copies whose time ran out with this move. */
  expired: string[];
}

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const side = (): Side => ({
  cd: { bw: 0, ps: 0, de: 0, nv: 0, lt: 0 }, used: { bw: 0, ps: 0, de: 0, nv: 0, lt: 0 },
  queenCopied: false, queenErased: false,
});
/** `stands`: which kings have a stand ("wb" is both). */
export function startState(fen = START, stands = 'wb'): StandState {
  const make = (c: Color): Side => (stands.includes(c) ? side() : { ...side(), noStand: true });
  const s: StandState = { fen, copies: [], sides: { w: make('w'), b: make('b') }, keys: [] };
  return { ...s, keys: [keyOf(s)] };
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
const isMated = (s: StandState) => checked(readBoard(s.fen), turnOfFen(s.fen)) && !chessOf(s.fen).moves().length;

// ---- What each ability may do right now. An empty list means "not available".

const copyAt = (s: StandState, sq: string) => s.copies.find((c) => c.square === sq);
const ready = (s: StandState, a: Ability) => {
  const me = s.sides[turnOfFen(s.fen)];
  return !me.noStand && me.cd[a] === 0 && me.used[a] < LIMIT[a];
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
  if (s.sides[c].noStand) return 'noStand';
  if (s.sides[c].used[a] >= LIMIT[a]) return 'spent';
  if (s.sides[c].cd[a] > 0) return 'cooldown';
  if (a === 'lt') return !checked(readBoard(s.fen), c) ? 'needsCheck' : deflections(s) ? 'ready' : 'noTarget';
  if (a === 'nv') return !mated ? 'needsMate' : valentinePawns(s).length ? 'ready' : 'noTarget';
  if (mated) return 'mated';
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
  const m = typeof move === 'string' ? /^(BW|PS|DE|NV|LT):([a-h][1-8])([a-h][1-8])?(?:=([QRBN]))?(?:x([a-h][1-8]))?$/.exec(move) : null;
  const bad = (): never => { throw new Error('illegal_move'); };

  let next = [...board];
  let copies = s.copies.map((c) => ({ ...c }));
  let ep = '-';
  let resets = false;
  let label: string;
  let token: string;
  let extra: Partial<StandPly> & { from: string; to: string };
  let ability: Ability | undefined;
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

  const expired: string[] = [];
  const spendsTurn = ability !== 'nv';
  if (spendsTurn) {
    for (const a of ABILITIES) sides[me].cd[a] = Math.max(0, sides[me].cd[a] - 1);
    for (const c of copies.filter((x) => x.owner === me)) {
      c.left = Math.max(0, c.left - 1);
      if (c.left) continue;
      const without = [...next];
      without[at(c.square)] = null;
      // A copy shielding its own king stays until it can leave safely.
      if (checked(without, me)) continue;
      next = without;
      expired.push(c.square);
      if (ep !== '-' && c.square === ep[0] + (me === 'w' ? '4' : '5')) ep = '-';
    }
    copies = copies.filter((c) => !expired.includes(c.square));
  }
  if (ability) {
    sides[me].cd[ability] = COOLDOWN[ability];
    sides[me].used[ability]++;
    if (ability === 'ps') copies.push({ square: extra.to, owner: me, left: COPY_TURNS });
  }

  const fen = [
    writeBoard(next), spendsTurn ? other(me) : me, castling(rights, next), ep,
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

export function writeStandPgn(tokens: string[], headers: Record<string, string>, stands = 'wb'): string {
  const { plies } = replayStand(tokens, startState(START, stands));
  let last = '';
  const text = plies.map((p) => {
    const [, turn, , , , n] = p.before.split(' ');
    const mark = `${n}${turn === 'w' ? '.' : '...'}`;
    const show = turn === 'w' ? mark !== last : last !== `${n}.`;
    last = `${n}.`;
    return `${show ? `${mark} ` : ''}${p.token}`;
  });
  const all: Record<string, string> = { ...headers, Variant: 'Stand Battle' };
  all.WhiteStand = stands.includes('w') ? 'D4C' : '-';
  all.BlackStand = stands.includes('b') ? 'D4C' : '-';
  const head = Object.entries(all).map(([k, v]) => `[${k} "${v.replace(/[\\"]/g, '\\$&')}"]`);
  return `${head.join('\n')}\n\n${[...text, headers.Result ?? '*'].join(' ')}`;
}
export const isStandPgn = (pgn: string) => /^\s*\[Variant "Stand Battle"\]/m.test(pgn);
export function readStandPgn(pgn: string): { headers: Record<string, string>; tokens: string[]; stands: string } | null {
  const headers: Record<string, string> = {};
  const body = pgn.replace(/^\s*\[(\w+) "((?:[^"\\]|\\.)*)"\]\s*$/gm, (_, k, v) => {
    headers[k] = v.replace(/\\(.)/g, '$1');
    return '';
  });
  const tokens = body.replace(/\{[^}]*\}/g, ' ').split(/\s+/)
    .filter((x) => x && !/^(\d+\.+|1-0|0-1|1\/2-1\/2|\*)$/.test(x));
  const stands = (headers.WhiteStand === '-' ? '' : 'w') + (headers.BlackStand === '-' ? '' : 'b');
  try {
    replayStand(tokens, startState(START, stands));
  } catch {
    return null;
  }
  return tokens.length ? { headers, tokens, stands } : null;
}
