import { Chess } from 'chess.js';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Board } from '../components/Board.tsx';
import { EvalGraph } from '../components/EvalGraph.tsx';
import { EvalBar, MoveList, type PlayerInfo, PlayerBar, StepButtons, useArrowKeys } from '../components/GameParts.tsx';
import { ExportPgn, ImportPgn } from '../components/PgnModal.tsx';
import { Engine } from '../engine/engine.ts';
import { accuracy, type Evaluated, formatScore, GRADE_ICON, gradeMove, GRADES, terminalScore } from '../engine/evaluation.ts';
import { captured, type Color, other, type ParsedGame, parsePgn } from '../game/chess.ts';
import { useSettings } from '../lib/settings.tsx';
import { playSound, soundFor } from '../lib/sounds.ts';
import { load, save } from '../lib/storage.ts';
import { isStandPgn, readStandPgn } from '../stand/game.ts';
import { StandReview } from '../stand/StandReview.tsx';
import { supabase } from '../online/supabase.ts';
import { Notice } from './OnlineGame.tsx';

export function ReviewPage() {
  const { t } = useTranslation();
  const passed = (useLocation().state as { pgn?: string } | null)?.pgn;
  const gameId = useSearchParams()[0].get('game');
  const [pgn, setPgn] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (passed) {
      save('session', 'review', passed);
      return setPgn(passed);
    }
    if (!gameId) return setPgn(load<string>('session', 'review'));
    let live = true;
    setPgn(undefined);
    void supabase.from('games').select('pgn').eq('id', gameId).maybeSingle()
      .then(({ data }) => { if (live) setPgn(data?.pgn ?? null); });
    return () => { live = false; };
  }, [passed, gameId]);

  const stand = useMemo(() => (pgn && isStandPgn(pgn) ? readStandPgn(pgn) : null), [pgn]);
  const game = useMemo(() => (pgn && !stand ? parsePgn(pgn) : null), [pgn, stand]);
  if (pgn === undefined) return <p className="page-note">{t('app.loading')}</p>;
  if (stand) return <StandReview key={pgn} game={stand} pgn={pgn!} />;
  if (!game) return <Notice text={t('review.empty')} to="/" label={t('nav.play')} />;
  return <Review key={pgn} game={game} pgn={pgn!} />;
}

function useAnalysis(fens: string[]) {
  const [evals, setEvals] = useState<(Evaluated | undefined)[]>(() => fens.map(() => undefined));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const engine = new Engine();
    let live = true;
    (async () => {
      // Backwards, so the engine's memory of later positions sharpens earlier ones.
      for (let i = fens.length - 1; i >= 0 && live; i--) {
        const over = terminalScore(fens[i]);
        const r = over ? { best: null, ...over } : await engine.search(fens[i], [], { depth: 16, movetime: 1000 });
        if (!live || !r?.score) continue;
        const value = { ...r, score: r.score };
        setEvals((old) => old.map((e, j) => (j === i ? value : e)));
      }
    })().catch(() => { if (live) setFailed(true); });
    return () => { live = false; engine.dispose(); };
  }, [fens]);
  return { evals, failed };
}

function Review({ game, pgn }: { game: ParsedGame; pgn: string }) {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const { moves, startFen, headers } = game;
  const fens = useMemo(() => [startFen, ...moves.map((m) => m.after)], [moves, startFen]);
  const { evals, failed } = useAnalysis(fens);
  const [index, setIndex] = useState(0);
  const [side, setSide] = useState<Color>('w');
  const [dialog, setDialog] = useState<'export' | 'import' | null>(null);

  const go = (i: number) => {
    if (settings.sound && i === index + 1) playSound(soundFor(moves[index]));
    setIndex(i);
  };
  useArrowKeys(index, moves.length, go);

  const grades = useMemo(() => moves.map((m, i) => {
    const [a, b] = [evals[i], evals[i + 1]];
    return a && b ? gradeMove(a, b, m) : undefined;
  }), [moves, evals]);
  const scores = useMemo(() => evals.slice(1).map((e) => e && (e.label ?? formatScore(e.score))), [evals]);
  const done = evals.filter(Boolean).length;

  const move = moves[index - 1];
  const grade = grades[index - 1];
  const before = evals[index - 1];
  // Show what should have been played instead of an imperfect move.
  const better = move && before?.best && before.best !== move.lan ? before.best : null;
  const betterSan = useMemo(() => {
    if (!better || !move) return null;
    try {
      return new Chess(move.before, { skipValidation: true })
        .move({ from: better.slice(0, 2), to: better.slice(2, 4), promotion: better[4] }).san;
    } catch { return null; }
  }, [better, move]);

  const { taken, balance } = captured(moves.slice(0, index), fens[index]);
  const known = (v: string | undefined) => (v && v !== '?' ? v : null);
  const players: Record<Color, PlayerInfo> = {
    w: { name: known(headers.White) ?? t('color.white'), avatar: 'wK-green', rating: Number(headers.WhiteElo) || undefined },
    b: { name: known(headers.Black) ?? t('color.black'), avatar: 'bK-gold', rating: Number(headers.BlackElo) || undefined },
  };
  const bar = (c: Color) => <PlayerBar player={players[c]} side={c} taken={taken[c]} lead={c === 'w' ? balance : -balance} clock={null} />;
  const percent = (c: Color) => { const a = accuracy(evals, moves, c); return a === null ? '–' : a.toFixed(1); };
  const count = (c: Color, g: string) => moves.filter((m, i) => m.color === c && grades[i] === g).length;

  return (
    <main className="game review">
      <EvalBar value={evals[index] ?? null} orientation={side} />
      <div className="board-col">
        {bar(other(side))}
        <Board fen={fens[index]} orientation={side} lastMove={move}
          badge={move && grade ? { square: move.to, grade, icon: GRADE_ICON[grade] } : null}
          arrow={better ? { from: better.slice(0, 2), to: better.slice(2, 4) } : null} />
        {bar(side)}
        <EvalGraph evals={evals} grades={grades} moves={moves} index={index} onSelect={setIndex} />
      </div>
      <aside className="sidebar">
        <h2 className="side-title">{t('review.title')}</h2>
        {failed ? <p className="error">{t('errors.engine')}</p> : done < evals.length && (
          <div className="progress" role="status">
            <span>{t('review.analyzing', { percent: Math.floor((done / evals.length) * 100) })}</span>
            <progress max={evals.length} value={done} />
          </div>
        )}
        <table className="summary">
          <thead>
            <tr><th /><th scope="col">{players.w.name}</th><th scope="col">{players.b.name}</th></tr>
          </thead>
          <tbody>
            <tr className="acc"><th scope="row">{t('review.accuracy')}</th><td><b className="on-white">{percent('w')}</b></td><td><b className="on-black">{percent('b')}</b></td></tr>
            {GRADES.map((g) => (
              <tr key={g}><th scope="row"><i className={`grade grade-${g}`}>{GRADE_ICON[g]}</i>{t(`review.grade.${g}`)}</th><td>{count('w', g)}</td><td>{count('b', g)}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="verdict">
          {move ? (
            <>
              <p>{grade && <i className={`grade grade-${grade}`}>{GRADE_ICON[grade]}</i>}<b>{move.san}</b>{grade && <> – {t(`review.grade.${grade}`)}</>}</p>
              <p className="muted">{betterSan ? t('review.best', { move: betterSan }) : '\u00a0'}</p>
            </>
          ) : <><p><b>{t('review.start')}</b></p><p className="muted">{t('review.hint')}</p></>}
        </div>
        <MoveList moves={moves} index={index} onSelect={setIndex} grades={grades} scores={scores} />
        <StepButtons index={index} max={moves.length} go={go} />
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
