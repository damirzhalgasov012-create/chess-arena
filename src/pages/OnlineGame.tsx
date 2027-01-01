import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { PlayerInfo } from '../components/GameParts.tsx';
import { GameView } from '../components/GameView.tsx';
import { useToast } from '../components/ui.tsx';
import { buildPgn, type Color, type MoveInput, type PgnInfo, replay, type Outcome, other } from '../game/chess.ts';
import { remaining } from '../game/localGame.ts';
import { buildStandPgn, isFast, parseSetup, pauseFor, playOut, playToken, STOP_MS } from '../stand/game.ts';
import { useAuth } from '../online/auth.tsx';
import { errorKey, gameAction, type GameAction, type GameRow, type Profile, supabase } from '../online/supabase.ts';

export function OnlineGamePage() {
  const { id = '' } = useParams();
  return <OnlineGame key={id} id={id} />;
}

/** The server owns the game; this screen mirrors its row and sends requests. */
function OnlineGame({ id }: { id: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const { ready, session, refresh } = useAuth();
  const userId = session?.user.id;

  const [game, setGame] = useState<GameRow | null>(null);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [missing, setMissing] = useState(false);
  /** Our move, shown at once and dropped when the server answers. */
  const [pending, setPending] = useState<{ ply: number; san: string; at: number } | null>(null);
  /** Server clock minus ours. */
  const [offset, setOffset] = useState(0);

  const accept = useCallback((row: GameRow) => {
    setGame((old) => (old && old.version > row.version ? old : row));
    setPending((p) => (p && (row.moves.length > p.ply || row.status === 'finished') ? null : p));
  }, []);
  const fetchGame = useCallback(async () => {
    const { data, error } = await supabase.from('games').select('*').eq('id', id).maybeSingle();
    if (data) accept(data as GameRow);
    else if (!error || error.code === '22P02') setMissing(true);
  }, [id, accept]);

  useEffect(() => {
    if (!userId) return;
    void fetchGame();
    const asked = Date.now();
    void supabase.rpc('server_now').then(({ data }) => {
      if (data) setOffset(Date.parse(data) - (asked + Date.now()) / 2);
    });
    const channel = supabase.channel(`game:${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${id}` },
        (payload) => accept(payload.new as GameRow))
      // Catches anything that happened before the subscription went live or while offline.
      .subscribe((status) => { if (status === 'SUBSCRIBED') void fetchGame(); });
    const onVisible = () => { if (!document.hidden) void fetchGame(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void supabase.removeChannel(channel);
    };
  }, [id, userId, fetchGame, accept]);

  const active = game?.status === 'active';
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(fetchGame, 10_000); // safety net if Realtime drops
    return () => clearInterval(timer);
  }, [active, fetchGame]);

  const [whiteId, blackId] = [game?.white_id, game?.black_id];
  useEffect(() => {
    const ids = [whiteId, blackId].filter((x): x is string => !!x);
    if (!ids.length) return;
    void supabase.from('profiles').select('*').in('id', ids).then(({ data }) => {
      if (data) setProfiles(Object.fromEntries((data as Profile[]).map((p) => [p.id, p])));
    });
  }, [whiteId, blackId]);

  const wasActive = useRef(false);
  useEffect(() => {
    if (wasActive.current && game?.status === 'finished') void refresh();
    wasActive.current = active;
  }, [active, game?.status, refresh]);

  const sans = useMemo(() => {
    const base = game?.moves ?? [];
    return pending && pending.ply === base.length ? [...base, pending.san] : base;
  }, [game?.moves, pending]);
  const isStand = !!game?.stand;
  const setup = useMemo(() => (game?.stand ? parseSetup(game.stand) : null), [game?.stand]);
  const fast = isFast(game?.time_control ?? '');
  const { moves, turn, stand, rescue, outcome: over } = useMemo(() => playOut(sans, setup), [sans, setup]);
  const me: Color | null = !game || !userId ? null : game.white_id === userId ? 'w' : game.black_id === userId ? 'b' : null;

  const clock = useMemo(() => {
    if (!game) return null;
    const ms = { w: game.white_ms, b: game.black_ms };
    let since: number | null = Date.parse(game.last_move_at) - offset;
    if (pending && sans.length > game.moves.length) {
      const last = moves.at(-1)!;
      ms[last.color] = remaining(ms[last.color], since, pending.at) + (turn === last.color ? 0 : game.increment_ms);
      since = pauseFor(last, fast) + (!last.stop ? pending.at : last.ability === 'zw' ? pending.at + STOP_MS : Math.max(since, pending.at));
    }
    if (game.status === 'finished' || over) since = null;
    return { ms, since, active: turn };
  }, [game, offset, pending, sans.length, turn, moves, over, fast]);

  const act = useCallback(async (action: GameAction, extra?: object) => {
    try {
      await gameAction(id, action, extra);
      await fetchGame();
      return true;
    } catch (e) {
      await fetchGame();
      if (action !== 'claim_timeout') {
        setPending(null);
        const key = errorKey(e);
        if (key !== 'errors.game_over') toast(t(key));
      }
      return false;
    }
  }, [id, fetchGame, toast, t]);

  // Either player's browser may report a fallen flag; the server checks it.
  const { since } = clock ?? { since: null };
  const left = clock ? clock.ms[turn] : 0;
  useEffect(() => {
    if (!active || !me || since === null) return;
    let timer: ReturnType<typeof setTimeout>;
    const claim = async () => { if (!(await act('claim_timeout'))) timer = setTimeout(claim, 1500); };
    timer = setTimeout(claim, remaining(left, since, Date.now()) + Math.max(0, since - Date.now()) + 200);
    return () => clearTimeout(timer);
  }, [active, me, since, left, act]);

  // Stopped time: its owner ends it on the second; the other browser steps in if that fails.
  const stopEnds = active && stand?.stop && !pending && since !== null ? since : undefined;
  const ply = game?.moves.length;
  useEffect(() => {
    if (!stopEnds || !me) return;
    let timer: ReturnType<typeof setTimeout>;
    const end = async () => {
      const own = turn === me && Date.now() < stopEnds + 1200;
      if (!(await (own ? act('move', { move: 'ZE', ply }) : act('claim_timeout')))) timer = setTimeout(end, 1500);
    };
    timer = setTimeout(end, stopEnds - Date.now() + (turn === me ? 0 : 2000));
    return () => clearTimeout(timer);
  }, [stopEnds, me, turn, ply, act]);

  const [flipped, setFlipped] = useState(false);

  if (ready && !session) return <Notice text={t('errors.not_authenticated')} to="/auth" label={t('nav.login')} />;
  if (missing) return <Notice text={t('errors.not_found')} to="/" label={t('nav.play')} />;
  if (!game) return <p className="page-note">{t('app.loading')}</p>;

  const outcome = game.status === 'finished' ? ({ result: game.result, reason: game.reason } as Outcome) : null;
  const player = (side: Color): PlayerInfo => {
    const p = profiles[(side === 'w' ? game.white_id : game.black_id) ?? ''];
    return { name: p?.username ?? '…', avatar: p?.avatar ?? 'wP-green', rating: side === 'w' ? game.white_rating : game.black_rating };
  };
  const players = { w: player('w'), b: player('b') };

  const move = (m: MoveInput | string) => {
    // Love Train's results come from the server, so there is nothing to show yet.
    if (m === 'LT') return void act('move', { move: m, ply: game.moves.length });
    let san: string;
    try {
      san = stand ? playToken(stand, m).ply.token : replay(sans).chess.move(m).san;
    } catch { return; }
    setPending({ ply: game.moves.length, san, at: Date.now() });
    void act('move', { move: san, ply: game.moves.length });
  };

  const facing = me ?? 'w';
  const delta = me === 'w' ? game.white_delta : me === 'b' ? game.black_delta : null;
  const base = me === 'b' ? game.black_rating : game.white_rating;

  return (
    <GameView
      moves={moves} players={players} me={me} outcome={outcome} clock={clock}
      allowEval={!!outcome}
      orientation={flipped ? other(facing) : facing} onFlip={() => setFlipped(!flipped)}
      canMove={(c) => active && c === me && c === turn && !pending && stand?.stop?.moves !== 0}
      onMove={move}
      pgn={() => game.pgn ?? (!setup ? buildPgn : (s: string[], info: PgnInfo) => buildStandPgn(s, info, setup))(sans, { event: 'Online game', white: players.w.name, black: players.b.name, timeControl: game.time_control, outcome })}
      onNewGame={() => navigate(isStand ? '/stand' : '/', { state: game.rated ? { queue: game.time_control } : { view: 'online' } })}
      onResign={() => void act('resign')}
      onOfferDraw={() => void act('offer_draw')}
      drawPending={!!me && game.draw_offer === me}
      abortable={new Set(moves.map((m) => m.color)).size < 2}
      stand={stand && me ? {
        state: stand, side: me, canAct: active && turn === me && !pending, fast, onAbility: move, stopEnds,
        rescue: rescue && active ? { mine: turn === me } : null,
        onAcceptMate: () => void act('accept_mate'),
      } : undefined}
      banner={!outcome && me && game.draw_offer === other(me) && (
        <div className="draw-banner" role="alert">
          <span>½ {t('game.drawIncoming')}</span>
          <button className="btn small primary" onClick={() => void act('accept_draw')}>{t('game.accept')}</button>
          <button className="btn small" onClick={() => void act('decline_draw')}>{t('game.decline')}</button>
        </div>
      )}
      resultExtra={!game.rated ? <p className="center muted">{t('invite.unrated')}</p> : delta !== null && (
        <p className="center rating-change">
          {t('result.rating', { rating: Math.max(100, base + delta), delta: `${delta > 0 ? '+' : ''}${delta}` })}
        </p>
      )}
    />
  );
}

export function Notice({ text, to, label }: { text: string; to: string; label: string }) {
  return <div className="page-note"><p>{text}</p><Link className="btn primary" to={to}>{label}</Link></div>;
}
