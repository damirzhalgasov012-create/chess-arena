export type TimeKey = '1+0' | '3+2' | '5+0' | '10+0' | '15+10';
export type TimeChoice = TimeKey | 'none';
export type Category = 'bullet' | 'blitz' | 'rapid';

export const TIME_CONTROLS: { key: TimeKey; category: Category; baseMs: number; incMs: number }[] = [
  { key: '1+0', category: 'bullet', baseMs: 60_000, incMs: 0 },
  { key: '3+2', category: 'blitz', baseMs: 180_000, incMs: 2_000 },
  { key: '5+0', category: 'blitz', baseMs: 300_000, incMs: 0 },
  { key: '10+0', category: 'rapid', baseMs: 600_000, incMs: 0 },
  { key: '15+10', category: 'rapid', baseMs: 900_000, incMs: 10_000 },
];
export const findTime = (key: TimeChoice) => TIME_CONTROLS.find((t) => t.key === key) ?? null;
