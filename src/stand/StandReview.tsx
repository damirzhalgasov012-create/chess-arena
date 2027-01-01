import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Board } from '../components/Board.tsx';
import { MoveList, type PlayerInfo, PlayerBar, StepButtons, useArrowKeys } from '../components/GameParts.tsx';
import { ExportPgn, ImportPgn } from '../components/PgnModal.tsx';
import { captured, type Color, other } from '../game/chess.ts';
import { useSettings } from '../lib/settings.tsx';
import { playSound, soundFor } from '../lib/sounds.ts';
import { ABILITY_NAME, replayStand, type Setup, START, startState } from './game.ts';
import { StandLayer, useStandFx } from './StandFx.tsx';

/** Step-by-step replay of a Stand Battle. Stockfish can't grade abilities, so there are no marks. */
export function StandReview({ game, pgn }: { game: { headers: Record<string, string>; tokens: string[]; setup: Setup }; pgn: string }) {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const { plies } = useMemo(() => replayStand(game.tokens, startState(START, game.setup)), [game]);
  const [index, setIndex] = useState(0);
  const [side, setSide] = useState<Color>('w');
  const [dialog, setDialog] = useState<'export' | 'import' | null>(null);
  const fx = useStandFx(plies, index, false);
  const go = (i: number) => {
    if (settings.sound && i === index + 1 && !plies[index].ability) playSound(soundFor(plies[index]));
    setIndex(i);
  };
  useArrowKeys(index, plies.length, go);
  const ply = plies[index - 1];
  const fen = ply?.after ?? START;
  const { taken, balance } = captured(plies.slice(0, index), fen);
  const name = (c: Color): PlayerInfo => {
    const v = game.headers[c === 'w' ? 'White' : 'Black'];
    return { name: v && v !== '?' ? v : t(c === 'w' ? 'color.white' : 'color.black'), avatar: `${c}K-purple` };
  };
  const bar = (c: Color) => <PlayerBar player={name(c)} side={c} taken={taken[c]} lead={c === 'w' ? balance : -balance} clock={null} />;
  return (
    <main className="game stand-mode">
      <div className="board-col">
        {bar(other(side))}
        <Board fen={fx.fen ?? fen} orientation={side} lastMove={ply} stopped={!!ply?.stop} marks={fx.playing ? [] : ply?.copies} still={!!fx.playing}>
          <StandLayer fx={fx.playing} ply={ply} orientation={side} />
        </Board>
        {bar(side)}
      </div>
      <aside className="sidebar">
        <h2 className="side-title">{t('review.title')}</h2>
        <div className="verdict">
          <p><b>{ply ? ply.san : t('review.start')}</b></p>
          <p className="muted">{ply?.ability ? `${ABILITY_NAME[ply.ability]}: ${t(`stand.about.${ply.ability}`)}` : t('review.hint')}</p>
        </div>
        <MoveList moves={plies} index={index} onSelect={go} />
        <StepButtons index={index} max={plies.length} go={go} />
        <div className="actions">
          <button className="btn" onClick={() => setSide(other(side))}>⇅ {t('game.flip')}</button>
          <button className="btn" onClick={() => setDialog('export')}>⎘ {t('pgn.exportTitle')}</button>
          <button className="btn wide" onClick={() => setDialog('import')}>{t('pgn.importTitle')}</button>
        </div>
      </aside>
      {dialog === 'export' && <ExportPgn pgn={pgn} onClose={() => setDialog(null)} />}
      {dialog === 'import' && <ImportPgn onClose={() => setDialog(null)} />}
    </main>
  );
}
