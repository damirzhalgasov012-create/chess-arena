import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PieceIcon } from '../components/ui.tsx';
import { type Color, other } from '../game/chess.ts';
import {
  ABILITIES, type Ability, ABILITY_ICON, ABILITY_NAME, copySquares, erasable, LIMIT, readBoard, statusOf,
  type StandState, teleports, turnOfFen, valentinePawns,
} from './game.ts';

export interface StandProps {
  state: StandState;
  /** Whose abilities the panel shows. */
  side: Color;
  /** The user may use them right now. */
  canAct: boolean;
  /** Receives a full token, or just "LT": its results are rolled elsewhere. */
  onAbility: (token: string) => void;
  /** Mate that can still be answered, and until when (null: no countdown). */
  rescue: { until: number | null; mine: boolean } | null;
  onAcceptMate: () => void;
  fast: boolean;
}

interface Choice { fen: string; ability: Ability; from?: string; to?: string }
const SQUARES = Array.from({ length: 64 }, (_, i) => 'abcdefgh'[i % 8] + (8 - (i >> 3)));

/** The choice of ability, piece and square, one step at a time. */
export function useAbilityChoice(stand: StandProps | undefined, busy: boolean) {
  const [raw, setChoice] = useState<Choice | null>(null);
  const state = stand?.state;
  const canAct = !!stand?.canAct && !busy;
  // Against mate the pawns are offered straight away: there is little time.
  const auto: Choice | null = canAct && stand?.rescue?.mine && statusOf(state!, 'nv') === 'ready' ? { fen: state!.fen, ability: 'nv' } : null;
  const choice = canAct && raw?.fen === state?.fen ? raw : auto;

  const finish = (token: string) => { setChoice(null); stand?.onAbility(token); };
  const start = (ability: Ability) => {
    if (!canAct || !state) return;
    if (ability === 'lt') return finish('LT');
    setChoice(raw?.ability === ability && raw.fen === state.fen ? null : { fen: state.fen, ability });
  };
  let squares: string[] = [];
  if (choice && state && !choice.to) {
    const { ability, from } = choice;
    const board = readBoard(state.fen);
    if (ability === 'nv') squares = valentinePawns(state);
    else if (ability === 'de') squares = erasable(state);
    else {
      const targets = ability === 'bw' ? teleports : copySquares;
      squares = from ? targets(state, from) : SQUARES.filter((sq, i) => board[i] && targets(state, sq).length);
    }
  }
  const pick = (sq: string) => {
    if (!choice || !state) return;
    const { ability, from } = choice;
    if (!squares.includes(sq)) return from ? setChoice({ fen: choice.fen, ability }) : undefined;
    if (ability === 'nv' || ability === 'de') return finish(`${ability.toUpperCase()}:${sq}`);
    if (!from) return setChoice({ ...choice, from: sq });
    const pawn = readBoard(state.fen)[SQUARES.indexOf(from)]!.toLowerCase() === 'p';
    if (ability === 'bw' && pawn && /[18]/.test(sq)) return setChoice({ ...choice, to: sq });
    finish(`${ability.toUpperCase()}:${from}${sq}`);
  };
  const promote = (p: string) => { if (choice?.to) finish(`BW:${choice.from}${choice.to}=${p}`); };
  return {
    choice, start, promote, cancel: () => setChoice(null), manual: !!raw && choice === raw,
    pick: choice ? { squares, selected: choice.from, step: choice.from ? 'to' as const : 'from' as const, onPick: pick } : null,
  };
}

export function StandPanel({ stand, control, busy }: { stand: StandProps; control: ReturnType<typeof useAbilityChoice>; busy: boolean }) {
  const { t } = useTranslation();
  const { state, side, rescue } = stand;
  const { choice } = control;
  const turn = turnOfFen(state.fen);
  const mated = !!rescue;
  const prompt = !choice ? null : choice.to ? t('game.promotion')
    : choice.from ? t('stand.chooseSquare') : choice.ability === 'nv' ? t('stand.choosePawn')
      : choice.ability === 'de' ? t('stand.chooseEnemy') : t('stand.choosePiece');
  const enemy = state.sides[other(side)];
  return (
    <section className="stand-panel" aria-label="D4C">
      {rescue && (
        <div className="rescue" role="alert">
          <b>{rescue.mine ? t('stand.rescue') : t('stand.rescueWait')}</b>
          {rescue.until && <Countdown until={rescue.until} />}
          {rescue.mine && <button className="btn small" disabled={busy} onClick={stand.onAcceptMate}>{t('stand.acceptMate')}</button>}
        </div>
      )}
      {ABILITIES.map((a) => {
        const { cd, used } = state.sides[side];
        // Only the side to move has a full status; the other can still see its cooldowns.
        const status = side === turn ? statusOf(state, a, mated)
          : used[a] >= LIMIT[a] ? 'spent' : cd[a] ? 'cooldown' : a === 'nv' ? 'needsMate' : a === 'lt' ? 'needsCheck' : 'ready';
        const usable = stand.canAct && !busy && status === 'ready';
        const wait = Math.max(0, cd[a]);
        return (
          <button key={a} className={`ability ab-${a} ${status} ${choice?.ability === a ? 'chosen' : ''}`} disabled={!usable}
            aria-pressed={choice?.ability === a} onClick={() => control.start(a)}>
            <span className="ability-icon">{status === 'cooldown' ? wait : ABILITY_ICON[a]}</span>
            <span className="ability-text">
              <b>{ABILITY_NAME[a]}</b>
              <small>{t(`stand.about.${a}`)}</small>
              <small className="ability-status">
                {status === 'cooldown' ? t('stand.status.cooldown', { count: wait }) : t(`stand.status.${status}`)}
                {Number.isFinite(LIMIT[a]) && status !== 'spent' && ` · ${t('stand.left', { left: LIMIT[a] - used[a] })}`}
                {a === 'ps' && state.sides[side].queenCopied && ` · ${t('stand.queenUsed')}`}
                {a === 'de' && state.sides[side].queenErased && ` · ${t('stand.queenUsed')}`}
              </small>
            </span>
          </button>
        );
      })}
      {prompt && (
        <div className="stand-prompt" role="status">
          <span>{prompt}</span>
          {choice?.to && <span className="stand-promo">{['Q', 'R', 'B', 'N'].map((p) => (
            <button key={p} aria-label={t(`piece.${p.toLowerCase()}`)} title={t(`piece.${p.toLowerCase()}`)} onClick={() => control.promote(p)}><PieceIcon code={side + p} /></button>
          ))}</span>}
          {control.manual && <button className="btn small" onClick={control.cancel}>{t('common.cancel')}</button>}
        </div>
      )}
      <p className="enemy-stand" title={t('stand.enemy')}>
        <span>{t('stand.enemy')}</span>
        {ABILITIES.map((a) => {
          const spent = enemy.used[a] >= LIMIT[a];
          return <i key={a} className={spent ? 'spent' : enemy.cd[a] ? 'waiting' : ''} title={ABILITY_NAME[a]}>{spent ? '✕' : enemy.cd[a] || ABILITY_ICON[a]}</i>;
        })}
      </p>
    </section>
  );
}

function Countdown({ until }: { until: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(timer);
  }, []);
  return <span className="countdown">{Math.min(5, Math.max(0, Math.ceil((until - Date.now()) / 1000)))}</span>;
}
