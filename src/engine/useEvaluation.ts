import { useEffect, useRef, useState } from 'react';
import { Engine, type Score } from './engine.ts';
import { terminalScore } from './evaluation.ts';

export interface LiveEval { score: Score; label?: string }

/** Live evaluation of one position; keeps the previous value while thinking. */
export function useEvaluation(fen: string, enabled: boolean): LiveEval | null {
  const [value, setValue] = useState<LiveEval | null>(null);
  const engine = useRef<Engine | null>(null);

  useEffect(() => {
    if (!enabled) return;
    engine.current = new Engine();
    return () => {
      engine.current?.dispose();
      engine.current = null;
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return setValue(null);
    const over = terminalScore(fen);
    if (over) {
      engine.current?.cancel();
      return setValue(over);
    }
    let live = true;
    let depth = 0;
    engine.current?.search(fen, [], {
      depth: 14, movetime: 1500,
      // Skip the noisy first few depths so the bar doesn't jump around.
      onInfo: (score) => { if (live && ++depth > 5) setValue({ score }); },
    }).then((r) => { if (live && r?.score) setValue({ score: r.score }); }).catch(() => {});
    return () => { live = false; };
  }, [fen, enabled]);

  return value;
}
