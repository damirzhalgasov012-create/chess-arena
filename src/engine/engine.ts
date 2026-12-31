/** Score from White's point of view. */
export type Score = { cp: number } | { mate: number };

export interface SearchResult { best: string | null; score: Score | null }
export interface SearchOptions { depth: number; movetime?: number; onInfo?: (score: Score) => void }

interface Job extends SearchOptions {
  position: string;
  sign: 1 | -1;
  score: Score | null;
  cancelled: boolean;
  resolve: (r: SearchResult | null) => void;
  reject: (e: Error) => void;
}

/** Reads an exact score from an "info" line; bounds are not final values. */
export function parseScore(line: string, sign: 1 | -1): Score | null {
  const m = /^info .*\bscore (cp|mate) (-?\d+)\b(?! (?:lower|upper)bound)/.exec(line);
  if (!m) return null;
  const n = Number(m[2]) * sign;
  return m[1] === 'cp' ? { cp: n } : { mate: n };
}

const FILE = `${import.meta.env.BASE_URL}stockfish/stockfish-19-lite-single.js`;

/**
 * One Stockfish instance in a Web Worker. Starting a search cancels the one in
 * progress; a cancelled search resolves to null.
 */
export class Engine {
  private worker: Worker;
  private current: Job | null = null;
  private next: Job | null = null;
  private error: Error | null = null;

  constructor(skill = 20) {
    this.worker = new Worker(FILE);
    this.worker.onmessage = (e) => this.onLine(String(e.data));
    this.worker.onerror = () => {
      this.error = new Error('engine_failed');
      this.current?.reject(this.error);
      this.next?.reject(this.error);
      this.current = this.next = null;
    };
    this.send('uci');
    this.send('setoption name Hash value 16');
    this.send(`setoption name Skill Level value ${skill}`);
  }

  get broken() { return !!this.error; }

  /** `moves` (UCI, from `fen`) lets the engine see repetitions. */
  search(fen: string, moves: string[], options: SearchOptions): Promise<SearchResult | null> {
    if (this.error) return Promise.reject(this.error);
    const whiteToMove = (fen.split(' ')[1] === 'w') === (moves.length % 2 === 0);
    return new Promise((resolve, reject) => {
      const job: Job = {
        ...options, resolve, reject, score: null, cancelled: false, sign: whiteToMove ? 1 : -1,
        position: `position fen ${fen}${moves.length ? ` moves ${moves.join(' ')}` : ''}`,
      };
      if (!this.current) return this.start(job);
      this.next?.resolve(null);
      this.next = job;
      this.current.cancelled = true;
      this.send('stop');
    });
  }

  cancel() {
    this.next?.resolve(null);
    this.next = null;
    if (this.current && !this.current.cancelled) {
      this.current.cancelled = true;
      this.send('stop');
    }
  }

  dispose() {
    this.worker.terminate();
    this.current?.resolve(null);
    this.next?.resolve(null);
    this.current = this.next = null;
  }

  private send(line: string) {
    this.worker.postMessage(line);
  }

  private start(job: Job) {
    this.current = job;
    this.send(job.position);
    this.send(`go depth ${job.depth}${job.movetime ? ` movetime ${Math.round(job.movetime)}` : ''}`);
  }

  private onLine(line: string) {
    const job = this.current;
    if (!job) return;
    const score = parseScore(line, job.sign);
    if (score) {
      job.score = score;
      if (!job.cancelled) job.onInfo?.(job.score);
    } else if (line.startsWith('bestmove')) {
      const best = line.split(' ')[1];
      this.current = null;
      job.resolve(job.cancelled ? null : { best: best === '(none)' ? null : best, score: job.score });
      const next = this.next;
      this.next = null;
      if (next) this.start(next);
    }
  }
}

export type LevelId = 'beginner' | 'easy' | 'intermediate' | 'advanced' | 'master';
export const LEVELS: { id: LevelId; skill: number; depth: number }[] = [
  { id: 'beginner', skill: 0, depth: 1 },
  { id: 'easy', skill: 3, depth: 3 },
  { id: 'intermediate', skill: 8, depth: 6 },
  { id: 'advanced', skill: 14, depth: 10 },
  { id: 'master', skill: 20, depth: 16 },
];
export const findLevel = (id: LevelId) => LEVELS.find((l) => l.id === id)!;
