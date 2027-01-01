import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useEvaluation } from '../engine/useEvaluation.ts';
import { captured, type Color, type MoveInput, type Outcome } from '../game/chess.ts';
import { useSettings } from '../lib/settings.tsx';
import { playSound, soundFor } from '../lib/sounds.ts';
import type { Ply } from '../stand/game.ts';
import { StandLayer, useStandFx } from '../stand/StandFx.tsx';
import { StandLog } from '../stand/StandLog.tsx';
import { StandPanel, type StandProps, useAbilityChoice } from '../stand/StandPanel.tsx';
import { Board } from './Board.tsx';
import { type ClockInfo, EvalBar, MoveList, type PlayerInfo, PlayerBar, StepButtons, useArrowKeys } from './GameParts.tsx';
import { ExportPgn } from './PgnModal.tsx';
import { Confirm, Modal } from './ui.tsx';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface GameViewProps {
  moves: Ply[];
  players: Record<Color, PlayerInfo>;
  clock: ClockInfo | null;
  orientation: Color;
  onFlip: () => void;
  canMove: (c: Color) => boolean;
  onMove: (m: MoveInput) => void;
  outcome: Outcome | null;
  /** The user's own side, when there is exactly one. */
  me: Color | null;
  /** Never enable while a rated online game is in progress. */
  allowEval: boolean;
  pgn: () => string;
  onNewGame: () => void;
  onResign: () => void;
  onOfferDraw: () => void;
  drawPending?: boolean;
  onUndo?: () => void;
  canUndo?: boolean;
  abortable?: boolean;
  banner?: ReactNode;
  resultExtra?: ReactNode;
  /** Present in Stand Battle games only. */
  stand?: StandProps;
}

export function GameView(p: GameViewProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { moves, players, outcome, orientation } = p;
  const max = moves.length;

  // null = follow the live position
  const [viewed, setViewed] = useState<number | null>(null);
  const index = viewed === null ? max : Math.min(viewed, max);
  const go = (i: number) => setViewed(i >= max ? null : i);
  useArrowKeys(index, max, go);
  const fen = index ? moves[index - 1].after : START_FEN;

  const fx = useStandFx(moves, index, !!p.stand?.fast);
  const busy = !!fx.playing;
  const abilities = useAbilityChoice(p.stand, busy || !!outcome || index !== max);

  const seen = useRef(max);
  useEffect(() => {
    if (max > seen.current) {
      setViewed(null);
      if (settings.sound && !moves[max - 1].ability) playSound(soundFor(moves[max - 1]));
    }
    seen.current = max;
  }, [max]); // eslint-disable-line react-hooks/exhaustive-deps

  const [dialog, setDialog] = useState<'resign' | 'new' | 'pgn' | 'result' | null>(null);
  const hadOutcome = useRef(!!outcome);
  useEffect(() => {
    if (outcome && !hadOutcome.current) {
      setDialog('result');
    }
    if (!outcome) setDialog((d) => (d === 'result' ? null : d));
    hadOutcome.current = !!outcome;
  }, [outcome]); // eslint-disable-line react-hooks/exhaustive-deps

  // An ability that ends the game finishes its effect first.
  const showResult = dialog === 'result' && !!outcome && !busy;
  useEffect(() => { if (showResult && settings.sound) playSound('end'); }, [showResult]); // eslint-disable-line react-hooks/exhaustive-deps

  const showEval = p.allowEval && settings.evalBar;
  const value = useEvaluation(fen, showEval);
  const { taken, balance } = captured(moves.slice(0, index), fen);
  const bar = (side: Color) => (
    <PlayerBar player={players[side]} side={side} taken={taken[side]} lead={side === 'w' ? balance : -balance} clock={p.clock && outcome ? { ...p.clock, active: null } : p.clock} />
  );
  const newGame = () => (outcome || !max ? p.onNewGame() : setDialog('new'));
  const review = () => navigate('/review', { state: { pgn: p.pgn() } });

  return (
    <main className={`game ${p.stand ? 'stand-mode' : ''} ${p.stand && p.stand.state.sides[p.me ?? p.stand.side].stand === 'tw' ? 'tw' : ''}`}>
      {showEval && <EvalBar value={value} orientation={orientation} />}
      <div className="board-col">
        {bar(orientation === 'w' ? 'b' : 'w')}
        <Board fen={fx.fen ?? fen} orientation={orientation} lastMove={moves[index - 1]}
          canMove={(c) => !outcome && !busy && index === max && p.canMove(c)} onMove={p.onMove}
          pick={abilities.pick} marks={busy ? [] : moves[index - 1]?.copies} still={busy} stopped={!!moves[index - 1]?.stop}>
          <StandLayer fx={fx.playing} ply={moves[index - 1]} orientation={orientation} />
        </Board>
        {bar(orientation)}
      </div>
      <aside className="sidebar">
        {p.stand && !outcome && <StandPanel stand={p.stand} control={abilities} busy={busy} />}
        {p.stand && <StandLog moves={moves} index={index} />}
        <h2 className="side-title">{t('game.moves')}</h2>
        <MoveList moves={moves} index={index} onSelect={go} />
        {outcome && <div className="result-line"><b>{outcome.result === '*' ? '–' : outcome.result}</b> {t(`result.reason.${outcome.reason}`)}</div>}
        {p.banner}
        <StepButtons index={index} max={max} go={go} />
        <div className="actions">
          {outcome ? (
            <>
              <button className="btn primary wide" onClick={newGame}>{t('game.newGame')}</button>
              <button className="btn wide" disabled={!max} onClick={review}>{t('game.review')}</button>
            </>
          ) : (
            <>
              <button className="btn" disabled={p.drawPending || p.abortable} onClick={p.onOfferDraw}>½ {p.drawPending ? t('game.drawOffered') : t('game.draw')}</button>
              <button className="btn" onClick={() => setDialog('resign')}>⚑ {p.abortable ? t('game.abort') : t('game.resign')}</button>
              {p.onUndo && <button className="btn" disabled={!p.canUndo} onClick={p.onUndo}>↶ {t('game.undo')}</button>}
              {p.onUndo && <button className="btn" onClick={newGame}>＋ {t('game.newGame')}</button>}
            </>
          )}
          <button className="btn" onClick={p.onFlip}>⇅ {t('game.flip')}</button>
          <button className="btn" disabled={!max} onClick={() => setDialog('pgn')}>⎘ {t('game.pgn')}</button>
        </div>
      </aside>

      {dialog === 'resign' && !outcome && (
        <Confirm text={p.abortable ? t('game.confirmAbort') : t('game.confirmResign')} onNo={() => setDialog(null)}
          onYes={() => { setDialog(null); p.onResign(); }} />
      )}
      {dialog === 'new' && <Confirm text={t('game.confirmNew')} onNo={() => setDialog(null)} onYes={() => { setDialog(null); p.onNewGame(); }} />}
      {dialog === 'pgn' && <ExportPgn pgn={p.pgn()} onClose={() => setDialog(null)} />}
      {showResult && (
        <Modal className="result" onClose={() => setDialog(null)} title={resultTitle(outcome, p.me, players, t)}>
          <p className="muted center">{t(`result.reason.${outcome.reason}`)}</p>
          {p.resultExtra}
          <button className="btn primary big" onClick={() => { setDialog(null); p.onNewGame(); }}>{t('game.newGame')}</button>
          <button className="btn" disabled={!max} onClick={review}>{t('game.review')}</button>
        </Modal>
      )}
    </main>
  );
}

function resultTitle(o: Outcome, me: Color | null, players: Record<Color, PlayerInfo>, t: TFunction) {
  if (o.result === '*') return t('result.aborted');
  if (o.result === '1/2-1/2') return t('result.draw');
  const winner: Color = o.result === '1-0' ? 'w' : 'b';
  if (me) return t(winner === me ? 'result.youWin' : 'result.youLose');
  const name = players[winner].name;
  return name ? t('result.wins', { name }) : t(winner === 'w' ? 'result.whiteWins' : 'result.blackWins');
}
