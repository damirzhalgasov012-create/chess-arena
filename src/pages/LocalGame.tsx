import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { GameView } from '../components/GameView.tsx';
import type { PlayerInfo } from '../components/GameParts.tsx';
import { Confirm, useToast } from '../components/ui.tsx';
import { Engine, findLevel, type Score } from '../engine/engine.ts';
import { buildPgn, type Color, type PgnInfo, other, replay } from '../game/chess.ts';
import { freshState, LOCAL_KEY, type LocalConfig, newConfig, type SavedLocal, setupOf } from '../game/localConfig.ts';
import { createReducer, type LocalState, opponentWins, remaining } from '../game/localGame.ts';
import { useSettings } from '../lib/settings.tsx';
import { load, save } from '../lib/storage.ts';
import { botToken } from '../stand/bot.ts';
import { isFast, mateOutcome, pauseFor, playOut, buildStandPgn, rollLoveTrain, rulesFor, START as START_FEN } from '../stand/game.ts';
import { useAuth } from '../online/auth.tsx';

/** Same-device and vs-computer games. The game survives a page reload. */
export function LocalGamePage() {
  const passed = (useLocation().state as { config?: LocalConfig } | null)?.config;
  let saved = load<SavedLocal>('session', LOCAL_KEY);
  if ((saved?.config.stand as unknown) === true) saved = null; // from before kings could have different stands
  // A saved game must still be playable under today's rules.
  if (saved) try { playOut(saved.state.sans, setupOf(saved.config)); } catch { saved = null; }
  const config = passed ?? saved?.config;
  if (!config) return <Navigate to="/" replace />;
  const state = saved?.config.id === config.id ? saved.state : freshState(config);
  return <LocalGame key={config.id} config={config} initial={state} />;
}

function LocalGame({ config, initial }: { config: LocalConfig; initial: LocalState }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const { settings } = useSettings();
  const { profile } = useAuth();
  const isStand = !!config.stand;
  const setup = useMemo(() => setupOf(config), [config]);
  const fast = isFast(config.time);
  const reducer = useMemo(() => createReducer(rulesFor(setup, fast)), [setup, fast]);
  const [state, dispatch] = useReducer(reducer, initial);
  const { moves, turn, stand, rescue } = useMemo(() => playOut(state.sans, setup), [state.sans, setup]);
  const human = config.mode === 'computer' ? config.human : null;
  const isOver = !!state.outcome;

  useEffect(() => save('session', LOCAL_KEY, { config, state } satisfies SavedLocal), [config, state]);

  // Flag exactly when the running clock hits zero.
  useEffect(() => {
    if (state.since === null) return;
    // The clock may be waiting for an effect, or for time to start again.
    const wait = remaining(state.ms[turn], state.since, Date.now()) + Math.max(0, state.since - Date.now());
    const timer = setTimeout(() => dispatch({ type: 'flag', now: Date.now() }), wait + 10);
    return () => clearTimeout(timer);
  }, [state.since, state.ms, turn]);

  // Stopped time starts again by itself.
  useEffect(() => {
    if (!state.stopEnds || isOver) return;
    const timer = setTimeout(() => dispatch({ type: 'move', move: 'ZE', now: Date.now() }), state.stopEnds - Date.now());
    return () => clearTimeout(timer);
  }, [state.stopEnds, isOver]);

  // Computer opponent
  const engine = useRef<Engine | null>(null);
  const botScore = useRef<Score | null>(null);
  const level = config.mode === 'computer' ? findLevel(config.level) : null;
  useEffect(() => {
    if (!level) return;
    engine.current = new Engine(level.skill);
    return () => { engine.current?.dispose(); engine.current = null; };
  }, [level]);
  useEffect(() => {
    if (!level || isOver || turn === human) return;
    let live = true;
    // Let the player's ability finish before answering it.
    const started = Date.now() + pauseFor(moves.at(-1), fast);
    const left = state.timed ? remaining(state.ms[turn], state.since, started) : Infinity;
    const pause = Math.min(500, left / 40);
    if (stand) {
      const timer = setTimeout(() => {
        const thinking = Date.now();
        if (engine.current?.broken) {
          engine.current.dispose();
          engine.current = new Engine(level.skill);
        }
        botToken(engine.current!, stand, level, Math.max(60, Math.min(1500, left / 25))).then((r) => {
          if (!live) return;
          if (!r) return rescue ? dispatch({ type: 'end', outcome: mateOutcome(stand), now: Date.now() }) : undefined;
          botScore.current = { cp: Math.round(r.score * 100) * (turn === 'w' ? 1 : -1) };
          const move = r.move === 'LT' ? rollLoveTrain(stand)! : r.move;
          setTimeout(() => { if (live) dispatch({ type: 'move', move, now: Date.now() }); }, Math.max(0, pause - (Date.now() - thinking)));
        }).catch(() => { if (live) toast(t('errors.engine')); });
      }, started - Date.now());
      return () => { live = false; clearTimeout(timer); engine.current?.cancel(); };
    }
    engine.current?.search(START_FEN, replay(state.sans).moves.map((m) => m.lan), {
      depth: level.depth, movetime: Math.max(30, Math.min(2000, left / 30)),
    }).then((r) => {
      if (!live || !r?.best) return;
      botScore.current = r.score;
      const move = { from: r.best.slice(0, 2), to: r.best.slice(2, 4), promotion: r.best[4] };
      setTimeout(() => { if (live) dispatch({ type: 'move', move, now: Date.now() }); },
        Math.max(0, pause - (Date.now() - started)));
    }).catch(() => { if (live) toast(t('errors.engine')); });
    return () => { live = false; engine.current?.cancel(); };
  }, [state.sans, isOver]); // eslint-disable-line react-hooks/exhaustive-deps

  // Orientation: fixed vs the computer; follows the side to move on one device.
  const [flipped, setFlipped] = useState(false);
  const [facing, setFacing] = useState<Color>(human ?? (settings.autoFlip ? turn : 'w'));
  useEffect(() => {
    if (human || isOver) return;
    if (!settings.autoFlip) return setFacing('w');
    const timer = setTimeout(() => setFacing(turn), 450 + pauseFor(moves.at(-1), fast)); // let the move land first
    return () => clearTimeout(timer);
  }, [turn, human, isOver, settings.autoFlip]);

  const [drawAsk, setDrawAsk] = useState(false);
  const offerDraw = () => {
    if (!human) return setDrawAsk(true);
    const s = botScore.current;
    const forBot = !s ? null : 'mate' in s ? Math.sign(s.mate) * 10_000 : s.cp;
    const own = forBot === null ? null : human === 'w' ? -forBot : forBot;
    if (own !== null && (own <= -50 || (Math.abs(own) <= 20 && state.sans.length >= 80))) {
      dispatch({ type: 'end', outcome: { result: '1/2-1/2', reason: 'agreement' }, now: Date.now() });
    } else toast(t('computer.drawDeclined'));
  };

  const players = useMemo((): Record<Color, PlayerInfo> => {
    if (config.mode === 'friend') {
      return { w: { name: config.names.w, avatar: 'wP-green' }, b: { name: config.names.b, avatar: 'bP-gold' } };
    }
    const you: PlayerInfo = { name: profile?.username ?? t('game.you'), avatar: profile?.avatar ?? 'wP-green' };
    const bot: PlayerInfo = {
      name: t('computer.name', { level: t(`${config.stand ? 'stand' : 'computer'}.levels.${config.level}`) }), avatar: 'bQ-blue',
      note: !isOver && turn !== human ? t('computer.thinking') : undefined,
    };
    return human === 'w' ? { w: you, b: bot } : { w: bot, b: you };
  }, [config, profile, t, isOver, turn, human]);

  // Against the computer, undo goes back to the player's own last move.
  let keep = human ? moves.findLastIndex((m) => m.color === human) : moves.length - 1;
  while (keep > 0 && moves[keep - 1].stop) keep--; // stopped time is taken back as a whole
  const undoPlies = moves.length - keep;

  return (
    <>
      <GameView
        moves={moves} players={players} me={human} outcome={state.outcome} allowEval={!isStand}
        clock={state.timed ? { ms: state.ms, since: state.since, active: turn } : null}
        orientation={flipped ? other(facing) : facing} onFlip={() => setFlipped(!flipped)}
        canMove={(c) => c === turn && (!human || c === human)}
        onMove={(move) => dispatch({ type: 'move', move, now: Date.now() })}
        pgn={() => (!setup ? buildPgn : (sans: string[], info: PgnInfo) => buildStandPgn(sans, info, setup))(state.sans, {
          event: config.mode === 'computer' ? 'vs Computer' : 'Same device', white: players.w.name, black: players.b.name,
          timeControl: config.time === 'none' ? '-' : config.time, outcome: state.outcome,
        })}
        onNewGame={() => navigate('/game', { replace: true, state: { config: newConfig(config) } })}
        onResign={() => dispatch({ type: 'end', outcome: opponentWins(human ?? turn), now: Date.now() })}
        onOfferDraw={offerDraw}
        onUndo={() => dispatch({ type: 'undo', plies: undoPlies, now: Date.now() })}
        canUndo={human ? moves.some((m) => m.color === human) : moves.length > 0}
        stand={stand ? {
          state: stand, side: human ?? turn, canAct: !isOver && (!human || turn === human), fast, stopEnds: state.stopEnds,
          onAbility: (token) => {
            const move = token === 'LT' ? rollLoveTrain(stand) : token;
            if (move) dispatch({ type: 'move', move, now: Date.now() });
          },
          rescue: rescue && !isOver ? { mine: !human || turn === human } : null,
          onAcceptMate: () => dispatch({ type: 'end', outcome: mateOutcome(stand), now: Date.now() }),
        } : undefined}
      />
      {drawAsk && !isOver && (
        <Confirm text={t('game.drawAsk', { name: players[turn].name })} yes={t('game.accept')} no={t('game.decline')}
          onNo={() => setDrawAsk(false)}
          onYes={() => {
            setDrawAsk(false);
            dispatch({ type: 'end', outcome: { result: '1/2-1/2', reason: 'agreement' }, now: Date.now() });
          }} />
      )}
    </>
  );
}
