// Turns an ability into a timed script. Times are those of the full version, in ms.
import { type Ability, fxLength, patchFen, pieceAt, type Ply } from './game.ts';
import { HIT } from './worldFx.ts';

const [VIOLET, PALE, SPARK, GOLD, SUN] = ['#8060FF', '#C7B5FF', '#F0E9FF', '#F5C542', '#FFE7A0'];

export interface Ghost { piece: string; square: string; start: number; end: number; kind: 'in' | 'out' | 'glow' | 'left' | 'right' | 'shake' | 'fly' | 'crush' | 'rise' | 'fall' }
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

/** The World: the canvas draws the blows; this moves the pieces they land on. */
function worldScript(p: Ply): Script {
  const { from, before, after } = p;
  const king = pieceAt(before, p.king!)!;
  const held = !!p.stop;
  const hits = p.hits ?? [];
  const gone = (list: typeof hits) => Object.fromEntries(list.map((h) => [h.square, null]));
  const base: Script = { frames: [], portals: [], ghosts: [], bursts: [{ at: 0, square: p.king!, count: 10, color: GOLD }] };
  const target = pieceAt(before, from);
  const end = fxLength(p);
  if (p.ability === 'mb') {
    const land = held ? 1100 : HIT.mb;
    base.frames.push({ at: 400, fen: patchFen(before, { [from]: null }) }, { at: held ? land : land + 60, fen: after });
    base.ghosts.push({ piece: target!, square: from, start: 400, end: land, kind: 'shake' });
    if (!held) base.ghosts.push({ piece: target!, square: from, start: land, end: land + 300, kind: 'out' });
    if (!held) base.bursts.push({ at: land, square: from, count: 26, color: SUN });
  } else if (p.ability === 'kn' && !held) {
    base.frames.push({ at: HIT.kn, fen: after });
    base.ghosts.push({ piece: target!, square: from, start: HIT.kn, end: HIT.kn + 300, kind: 'out' });
    base.bursts.push({ at: HIT.kn, square: from, count: 24, color: '#DCE4EE' });
  } else if (p.ability === 'dp' && !held) {
    base.frames.push({ at: HIT.dp + 100, fen: after });
    base.ghosts.push({ piece: target!, square: from, start: HIT.dp + 100, end: HIT.dp + 700, kind: 'fly' });
    base.bursts.push({ at: HIT.dp, square: from, count: 16, color: '#FF5A4D' });
  } else if (p.ability === 'rr') {
    const down = held ? 1250 : HIT.rrEnd + 150;
    const flat = gone(hits);
    base.frames.push({ at: 150, fen: patchFen(before, { [p.king!]: null }) });
    if (!held) base.frames.push({ at: HIT.rr, fen: patchFen(before, { ...flat, [p.king!]: null }) });
    base.frames.push({ at: down + 350, fen: after });
    base.kingLeaves = 150;
    base.ghosts.push({ piece: king, square: p.king!, start: 150, end: 650, kind: 'rise' }, { piece: king, square: p.king!, start: down, end: down + 350, kind: 'fall' },
      ...hits.map((h) => ({ piece: h.piece, square: h.square, start: HIT.rr, end: HIT.rrEnd, kind: 'crush' as const })));
    if (!held) base.bursts.push(...hits.map((h) => ({ at: HIT.rrEnd, square: h.square, count: 8, color: SUN })));
  } else if (p.ability === 'ze' && hits.length) {
    const early = hits.filter((h) => h.ability !== 'rr');
    base.frames.push({ at: HIT.ze, fen: patchFen(before, gone(early)) }, { at: HIT.zeRoller, fen: after });
    for (const h of hits) {
      const at = h.ability === 'rr' ? HIT.zeRoller : HIT.ze;
      base.ghosts.push({ piece: h.piece, square: h.square, start: at, end: at + (h.ability === 'dp' ? 600 : 300), kind: h.ability === 'dp' ? 'fly' : 'out' });
      base.bursts.push({ at, square: h.square, count: h.ability === 'rr' ? 8 : 18, color: SUN });
    }
  }
  if (!base.frames.length) base.frames.push({ at: Math.min(300, end / 2), fen: after });
  return base;
}

export function scriptFor(p: Ply): Script {
  if ((['zw', 'mb', 'kn', 'dp', 'rr', 'ze'] as Ability[]).includes(p.ability!)) return worldScript(p);
  const { from, to, before, after } = p;
  const piece = p.piece!;
  const king = pieceAt(before, p.king!)!;
  const arrived = pieceAt(after, to) ?? piece;
  const byAbility: Record<'bw' | 'ps' | 'de' | 'nv' | 'lt', () => Script> = {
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
  return byAbility[p.ability as 'bw']();
}
