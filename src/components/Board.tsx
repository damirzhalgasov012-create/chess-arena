import { Chess, type Square } from 'chess.js';
import { type CSSProperties, type ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Chessboard } from 'react-chessboard';
import { type Color, kingInCheck, type MoveInput } from '../game/chess.ts';
import { useSettings } from '../lib/settings.tsx';
import { PieceIcon } from './ui.tsx';

const HIGHLIGHT = 'rgba(255, 255, 51, 0.5)';
const DOT = 'radial-gradient(circle, rgba(0,0,0,.18) 0 17%, transparent 18%)';
const RING = 'radial-gradient(circle, transparent 0 57%, rgba(0,0,0,.18) 58% 70%, transparent 71%)';
const CHECK = 'radial-gradient(circle, rgba(255,0,0,.95) 0%, rgba(231,0,0,.8) 30%, rgba(169,0,0,0) 75%)';
const NO_STYLE: CSSProperties = {};

export interface BoardProps {
  fen: string;
  orientation: Color;
  /** Side(s) the user may move right now. */
  canMove?: (color: Color) => boolean;
  onMove?: (move: MoveInput) => void;
  lastMove?: { from: string; to: string } | null;
  badge?: { square: string; grade: string; icon: string } | null;
  arrow?: { from: string; to: string } | null;
  /** Choosing squares for an ability; replaces ordinary moves while set. */
  pick?: { squares: string[]; selected?: string; step: 'from' | 'to' | 'strike'; /** The choice covers the 3×3 squares around it. */ zone?: boolean; onPick: (square: string) => void } | null;
  /** Temporary copies and the turns they have left. */
  marks?: { square: string; left: number }[];
  /** Time is stopped (The World). */
  stopped?: boolean;
  /** Pieces jump instead of sliding (an effect is moving them). */
  still?: boolean;
  children?: ReactNode;
}

function squarePosition(square: string, orientation: Color) {
  const col = square.charCodeAt(0) - 97;
  const row = 8 - Number(square[1]);
  return orientation === 'w' ? { col, row } : { col: 7 - col, row: 7 - row };
}

export function Board({ fen, orientation, canMove, onMove, lastMove, badge, arrow, pick, marks, still, stopped, children }: BoardProps) {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const chess = useMemo(() => new Chess(fen, { skipValidation: true }), [fen]);
  const turn = chess.turn();
  const movable = !pick && !!onMove && !!canMove?.(turn);

  // Selection belongs to one position; a new position drops it.
  const [picked, setPicked] = useState<{ fen: string; from: string; promoteTo?: string } | null>(null);
  const active = movable && picked?.fen === fen ? picked : null;
  const selected = active?.from ?? null;

  const targets = useMemo(
    () => (selected ? chess.moves({ square: selected as Square, verbose: true }).filter((m) => m.captured !== 'k') : []), [chess, selected]);
  /** In stopped time only the king walks. */
  const mine = (square: string) => { const p = chess.get(square as Square); return p?.color === turn && (!stopped || p.type === 'k'); };

  const attempt = (from: string, to: string): 'none' | 'moved' | 'promote' => {
    const options = chess.moves({ square: from as Square, verbose: true }).filter((m) => m.to === to && m.captured !== 'k');
    if (!options.length) return 'none';
    if (options[0].promotion) {
      setPicked({ fen, from, promoteTo: to });
      return 'promote';
    }
    setPicked(null);
    onMove?.({ from, to });
    return 'moved';
  };

  // The 3×3 zone follows the mouse; on a touch screen the first tap shows it and the second confirms.
  const [aim, setAim] = useState<string | null>(null);
  const click = (square: string) => {
    if (pick?.zone && aim !== square && pick.squares.includes(square)) return setAim(square);
    if (pick) {
      setAim(null);
      return pick.onPick(square);
    }
    if (!movable) return;
    if (active?.promoteTo) return setPicked(null);
    if (selected && selected !== square && attempt(selected, square) !== 'none') return;
    setPicked(mine(square) && square !== selected ? { fen, from: square } : null);
  };

  const styles = useMemo(() => {
    const layers: Record<string, string[]> = {};
    const add = (sq: string, layer: string) => (layers[sq] ??= []).push(layer);
    if (settings.legalMoves) for (const m of targets) add(m.to, m.captured ? RING : DOT);
    if (pick) {
      const tone = pick.zone ? 'rgba(229,185,76,.22)' : pick.step === 'strike' ? 'rgba(229,150,50,.6)' : pick.step === 'to' ? 'rgba(90,220,120,.5)' : 'rgba(128,96,255,.55)';
      if (pick.zone && aim && pick.squares.includes(aim)) {
        for (const c of [-1, 0, 1]) for (const r of [-1, 0, 1]) {
          add(String.fromCharCode(aim.charCodeAt(0) + c) + (Number(aim[1]) + r), 'linear-gradient(rgba(224,72,45,.55), rgba(224,72,45,.55))');
        }
      }
      for (const sq of pick.squares) add(sq, `linear-gradient(${tone}, ${tone})`);
      if (pick.selected) add(pick.selected, 'linear-gradient(rgba(167,139,250,.9), rgba(167,139,250,.9))');
    }
    const king = kingInCheck(fen);
    if (king) add(king, CHECK);
    const tint = `linear-gradient(${HIGHLIGHT}, ${HIGHLIGHT})`;
    for (const sq of new Set([lastMove?.from, lastMove?.to, selected])) if (sq) add(sq, tint);
    return Object.fromEntries(Object.entries(layers).map(([sq, l]) => [sq, { backgroundImage: l.join(', ') }]));
  }, [targets, fen, lastMove?.from, lastMove?.to, selected, settings.legalMoves, pick, aim]);

  const promo = active?.promoteTo ? squarePosition(active.promoteTo, orientation) : null;
  const mark = badge ? squarePosition(badge.square, orientation) : null;

  return (
    <div className={`board ${stopped ? 'time-stop' : ''}`} data-fen={fen}>
      <Chessboard options={{
        id: 'board',
        position: fen,
        boardOrientation: orientation === 'w' ? 'white' : 'black',
        darkSquareStyle: { backgroundColor: '#779556' },
        lightSquareStyle: { backgroundColor: '#ebecd0' },
        darkSquareNotationStyle: { color: '#ebecd0' },
        lightSquareNotationStyle: { color: '#779556' },
        dropSquareStyle: movable ? { boxShadow: 'inset 0 0 0 4px rgba(255,255,255,.75)' } : NO_STYLE,
        squareStyles: styles,
        animationDurationInMs: still ? 0 : 180,
        allowDragging: movable,
        dragActivationDistance: 4,
        canDragPiece: ({ piece }) => movable && piece.pieceType[0] === turn && (!stopped || piece.pieceType[1] === 'K'),
        onPieceDrag: ({ square }) => { if (square) setPicked({ fen, from: square }); },
        onPieceDrop: ({ sourceSquare, targetSquare }) =>
          movable && !!targetSquare && attempt(sourceSquare, targetSquare) === 'moved',
        onMouseOverSquare: ({ square }) => { if (pick?.zone && window.matchMedia('(hover: hover)').matches) setAim(square); },
        onSquareClick: ({ square }) => click(square),
        arrows: arrow ? [{ startSquare: arrow.from, endSquare: arrow.to, color: 'rgba(129,182,76,.9)' }] : [],
      }} />
      {marks?.map((m) => {
        const p = squarePosition(m.square, orientation);
        return <span key={m.square} className="copy-mark" style={{ left: `${p.col * 12.5}%`, top: `${p.row * 12.5}%` }}><i>{m.left || '…'}</i></span>;
      })}
      {children}
      {mark && badge && (
        <span className={`badge grade-${badge.grade}`} style={{ left: `${(mark.col + 1) * 12.5}%`, top: `${mark.row * 12.5}%` }}
          title={t(`review.grade.${badge.grade}`)}>{badge.icon}</span>
      )}
      {promo && active && (
        <>
          <div className="promo-shade" onClick={() => setPicked(null)} />
          <div className="promo" role="dialog" aria-label={t('game.promotion')} title={t('game.promotion')}
            style={{ left: `${promo.col * 12.5}%`, ...(promo.row === 0 ? { top: 0 } : { bottom: 0, flexDirection: 'column-reverse' }) }}>
            {(['q', 'n', 'r', 'b'] as const).map((p) => (
              <button key={p} autoFocus={p === 'q'} aria-label={t(`piece.${p}`)} title={t(`piece.${p}`)} onClick={() => {
                setPicked(null);
                onMove?.({ from: active.from, to: active.promoteTo!, promotion: p });
              }}><PieceIcon code={turn + p.toUpperCase()} /></button>
            ))}
            <button className="promo-close" onClick={() => setPicked(null)} aria-label={t('common.cancel')}>✕</button>
          </div>
        </>
      )}
    </div>
  );
}
