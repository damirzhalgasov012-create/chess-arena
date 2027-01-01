import { Chess } from 'chess.js';
import { expect, test } from 'vitest';
import type { Engine } from '../src/engine/engine.ts';
import { botToken, trimmed } from '../src/stand/bot.ts';
import { playToken, rollLoveTrain, standOutcome, startState } from '../supabase/functions/game/stand.ts';

/** Stands in for Stockfish: first legal move, no score. */
const engine = {
  search: async (fen: string) => {
    const m = new Chess(fen, { skipValidation: true }).moves({ verbose: true })[0];
    return { best: m?.lan ?? null, score: null };
  },
} as unknown as Engine;

test('the computer always finds a legal answer, with or without abilities', async () => {
  let s = startState();
  let used = 0;
  for (let i = 0; i < 60; i++) {
    const over = standOutcome(s);
    if (over && over !== 'rescue') break;
    const r = await botToken(engine, s, { id: 'master', depth: 1 }, 100);
    expect(r).not.toBeNull();
    const { state, ply } = playToken(s, r!.move === 'LT' ? rollLoveTrain(s)! : r!.move);
    if (ply.ability) used++;
    s = state;
  }
  expect(used).toBeGreaterThan(3);
}, 30_000);

test('the computer escapes from mate when it can', async () => {
  let s = startState();
  for (const m of ['f3', 'e5', 'g4', 'Qh4']) s = playToken(s, m).state;
  expect((await botToken(engine, s, { id: 'beginner', depth: 1 }, 100))!.move).toMatch(/^(NV:|LT)/);
});

test('positions sent to the engine never have impossible material', () => {
  const fen = 'rnbqkbnr/pppppppp/2q5/8/8/P3P3/1PPP1PPP/RNBQKBNR w KQkq - 1 3';
  expect(trimmed(fen)).toBe('rnbqkbnr/1ppppppp/2q5/8/8/P3P3/1PPP1PPP/RNBQKBNR w KQkq - 1 3');
  expect(trimmed('rnbrkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 1 2')).toBe('rnbrkbnr/1ppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 1 2');
});

test('the computer plays The World: stops time, prepares attacks and lets it go again', async () => {
  for (const setup of [{ w: 'tw', b: 'tw' }, { w: 'd4c', b: 'tw', sandbox: true }] as const) {
    let s = startState(undefined, setup);
    const used = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const over = standOutcome(s);
      if (over && over !== 'rescue') break;
      const r = await botToken(engine, s, { id: 'master', depth: 1 }, 100);
      const { state, ply } = playToken(s, r!.move === 'LT' ? rollLoveTrain(s)! : r!.move);
      if (ply.ability) used.add(ply.ability);
      s = state;
    }
    expect(used.size).toBeGreaterThan(2);
    expect(used.has('zw')).toBe(used.has('ze'));
  }
}, 40_000);
