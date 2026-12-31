// Rules shared by the browser and the server function. Keep free of imports.
export type Color = 'w' | 'b';
export type Result = '1-0' | '0-1' | '1/2-1/2' | '*';
export type Reason =
  | 'checkmate' | 'stalemate' | 'repetition' | 'insufficient' | 'fifty'
  | 'agreement' | 'resign' | 'timeout' | 'timeoutInsufficient' | 'aborted';
export interface Outcome { result: Result; reason: Reason }

interface Position {
  turn(): Color;
  isCheckmate(): boolean;
  isStalemate(): boolean;
  isInsufficientMaterial(): boolean;
  isThreefoldRepetition(): boolean;
  isDrawByFiftyMoves(): boolean;
}

export const winFor = (c: Color): Result => (c === 'w' ? '1-0' : '0-1');
export const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

export function outcomeOf(chess: Position): Outcome | null {
  if (chess.isCheckmate()) return { result: winFor(other(chess.turn())), reason: 'checkmate' };
  const draw = (reason: Reason): Outcome => ({ result: '1/2-1/2', reason });
  if (chess.isStalemate()) return draw('stalemate');
  if (chess.isInsufficientMaterial()) return draw('insufficient');
  if (chess.isThreefoldRepetition()) return draw('repetition');
  if (chess.isDrawByFiftyMoves()) return draw('fifty');
  return null;
}

/** King alone, or king plus a single minor piece, cannot win on time. */
function canWinOnTime(fen: string, c: Color): boolean {
  const pieces = fen.split(' ')[0].replace(/[^a-z]/gi, '')
    .split('').filter((p) => (p === p.toUpperCase()) === (c === 'w'))
    .join('').toLowerCase().replace('k', '');
  return !(pieces === '' || pieces === 'b' || pieces === 'n');
}

export function timeoutOutcome(fen: string, flagged: Color): Outcome {
  const winner = other(flagged);
  return canWinOnTime(fen, winner)
    ? { result: winFor(winner), reason: 'timeout' }
    : { result: '1/2-1/2', reason: 'timeoutInsufficient' };
}
