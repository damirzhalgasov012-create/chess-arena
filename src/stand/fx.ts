// Turns an ability into a timed script. Times are those of the full version, in ms.
import { type Ability, patchFen, pieceAt, type Ply } from './game.ts';

const [VIOLET, PALE, SPARK, GOLD, SUN] = ['#8060FF', '#C7B5FF', '#F0E9FF', '#F5C542', '#FFE7A0'];

export interface Ghost { piece: string; square: string; start: number; end: number; kind: 'in' | 'out' | 'glow' | 'left' | 'right' | 'stay' }
export interface Burst { at: number; square: string; count: number; color: string; inward?: boolean }
export interface Script {
  frames: { at: number; fen: string }[];
  portals: { square: string; start: number; end: number; gold?: boolean }[];
  ghosts: Ghost[];
  bursts: Burst[];
  link?: { from: string; to: string; start: number; end: number };
  beam?: { square: string; start: number; end: number };
  flash?: { square: string; at: number };
  /** The king leaves its square at this moment. */
  kingLeaves?: number;
}

export function scriptFor(p: Ply): Script {
  const { from, to, before, after } = p;
  const piece = p.piece!;
  const king = pieceAt(before, p.king!)!;
  const arrived = pieceAt(after, to) ?? piece;
  const byAbility: Record<Ability, () => Script> = {
    bw: () => ({
      frames: [{ at: 650, fen: patchFen(before, { [from]: null }) }, { at: 1300, fen: after }],
      portals: [{ square: from, start: 300, end: 1100 }, { square: to, start: 750, end: 1750 }],
      ghosts: [{ piece, square: from, start: 650, end: 900, kind: 'out' }, { piece: arrived, square: to, start: 950, end: 1300, kind: 'in' }],
      bursts: [
        { at: 0, square: p.king!, count: 8, color: PALE }, { at: 300, square: from, count: 12, color: VIOLET, inward: true },
        { at: 650, square: from, count: 16, color: PALE }, { at: 1300, square: to, count: 12, color: VIOLET },
      ],
      link: { from, to, start: 850, end: 1300 },
      kingLeaves: from === p.king ? 650 : undefined,
    }),
    ps: () => ({
      frames: [{ at: 1100, fen: after }],
      portals: [{ square: from, start: 300, end: 900 }, { square: to, start: 500, end: 1500 }],
      ghosts: [
        { piece, square: to, start: 700, end: 1100, kind: 'in' },
        { piece, square: from, start: 1100, end: 1500, kind: 'glow' }, { piece, square: to, start: 1100, end: 1500, kind: 'glow' },
      ],
      bursts: [{ at: 300, square: from, count: 10, color: PALE, inward: true }, { at: 1100, square: to, count: 14, color: SPARK }],
      link: { from, to, start: 900, end: 1500 },
    }),
    de: () => ({
      frames: [{ at: 650, fen: patchFen(before, { [from]: null }) }, { at: 1350, fen: after }],
      portals: [{ square: from, start: 300, end: 1900 }],
      ghosts: [{ piece, square: from, start: 650, end: 1350, kind: 'left' }, { piece, square: from, start: 650, end: 1350, kind: 'right' }],
      bursts: [{ at: 300, square: from, count: 12, color: '#B8A5FF', inward: true }, { at: 1350, square: from, count: 30, color: SPARK }],
      flash: { square: from, at: 1350 },
    }),
    nv: () => ({
      frames: [{ at: 1150, fen: patchFen(before, { [from]: null, [to]: null }) }, { at: 1850, fen: after }],
      portals: [{ square: from, start: 350, end: 1500 }, { square: to, start: 750, end: 2100 }],
      ghosts: [
        { piece: pieceAt(before, to)!, square: to, start: 1150, end: 1500, kind: 'out' },
        { piece: king, square: from, start: 1150, end: 1500, kind: 'out' }, { piece: king, square: to, start: 1500, end: 1850, kind: 'in' },
      ],
      bursts: [{ at: 1150, square: to, count: 10, color: PALE }, { at: 1500, square: to, count: 14, color: SPARK, inward: true }],
      link: { from, to, start: 750, end: 1500 },
      kingLeaves: 1150,
    }),
    lt: () => {
      const moved = patchFen(before, { [from]: null, [to]: piece });
      const hit = p.hit;
      const struck = hit ? pieceAt(moved, hit)! : null;
      return {
        frames: [
          { at: 700, fen: patchFen(before, { [from]: null }) }, { at: 1100, fen: moved },
          ...(hit ? [{ at: 1750, fen: patchFen(moved, { [hit]: null }) }] : []), { at: 2100, fen: after },
        ],
        portals: [{ square: p.king!, start: 300, end: 2300, gold: true }],
        ghosts: [
          { piece, square: from, start: 700, end: 900, kind: 'out' }, { piece, square: to, start: 900, end: 1100, kind: 'in' },
          ...(hit ? [{ piece: struck!, square: hit, start: 1750, end: 2100, kind: 'out' } as const] : []),
        ],
        bursts: [
          { at: 300, square: p.king!, count: 14, color: GOLD }, { at: 700, square: from, count: 8, color: SUN },
          ...(hit ? [{ at: 1750, square: hit, count: 26, color: GOLD }] : []),
        ],
        beam: hit ? { square: hit, start: 1500, end: 2150 } : undefined,
        flash: hit ? { square: hit, at: 1750 } : undefined,
      };
    },
  };
  return byAbility[p.ability!]();
}
