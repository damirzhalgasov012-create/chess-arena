import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import { Board } from '../components/Board.tsx';
import { START_FEN } from '../components/GameView.tsx';
import { ImportPgn } from '../components/PgnModal.tsx';
import { PieceIcon, Toggle, useToast } from '../components/ui.tsx';
import { type LevelId, LEVELS } from '../engine/engine.ts';
import type { Color } from '../game/chess.ts';
import { newConfig } from '../game/localConfig.ts';
import { useSettings } from '../lib/settings.tsx';
import { load, save } from '../lib/storage.ts';
import { findTime, TIME_CONTROLS, type TimeChoice, type TimeKey } from '../lib/timeControls.ts';
import { StandFigure } from '../stand/StandFigure.tsx';
import { useAuth } from '../online/auth.tsx';
import { configured, errorKey, supabase } from '../online/supabase.ts';
import { useMatchmaking } from '../online/useMatchmaking.ts';

type View = 'main' | 'computer' | 'friend' | 'same' | 'online';
const ICONS = { bullet: '➤', blitz: '⚡', rapid: '⏱' };

function TimeCards({ value, onChange, allowNone }: { value: TimeChoice; onChange: (v: TimeChoice) => void; allowNone?: boolean }) {
  const { t } = useTranslation();
  const card = (key: TimeChoice, label: ReactNode) => (
    <button key={key} type="button" className={`card ${value === key ? 'selected' : ''}`} aria-pressed={value === key} onClick={() => onChange(key)}>{label}</button>
  );
  // Set-up forms use a compact grid so everything fits on one screen.
  if (allowNone) {
    return (
      <>
        <h3>{t('time.title')}</h3>
        <div className="times-grid" role="group" aria-label={t('time.title')}>
          {card('none', t('time.none'))}
          {TIME_CONTROLS.map((x) => card(x.key, <><i className={`cat-${x.category}`} title={t(`time.${x.category}`)}>{ICONS[x.category]}</i> {x.key}</>))}
        </div>
      </>
    );
  }
  return (
    <div className="times" role="group" aria-label={t('time.title')}>
      {(['bullet', 'blitz', 'rapid'] as const).map((c) => (
        <div key={c}>
          <h3><i className={`cat-${c}`}>{ICONS[c]}</i> {t(`time.${c}`)}</h3>
          <div className="cards">{TIME_CONTROLS.filter((x) => x.category === c).map((x) => card(x.key, x.key))}</div>
        </div>
      ))}
    </div>
  );
}

export function Home({ stand }: { stand?: boolean }) {
  const { t } = useTranslation();
  const [view, setView] = useState<View>((useLocation().state as { view?: View } | null)?.view ?? 'main');
  return (
    <main className={`game home ${stand ? 'stand-mode' : ''}`}>
      <div className="board-col"><Board fen={START_FEN} orientation="w">{stand && <div className="home-stand"><StandFigure /></div>}</Board></div>
      <aside className="sidebar panel">
        {view === 'main' && (stand ? <StandMain open={setView} /> : <MainPanel open={setView} />)}
        {view === 'computer' && <Sub title={t('computer.title')} back={() => setView('main')}><ComputerSetup stand={stand} /></Sub>}
        {view === 'friend' && (
          <Sub title={t('friend.title')} back={() => setView('main')}>
            <Option piece="wP" title={t('friend.same')} hint={t('friend.sameHint')} onClick={() => setView('same')} />
            <Option piece="bN" title={t('friend.online')} hint={t('friend.onlineHint')} onClick={() => setView('online')} />
          </Sub>
        )}
        {view === 'same' && <Sub title={t('friend.same')} back={() => setView('friend')}><FriendSetup stand={stand} /></Sub>}
        {view === 'online' && <Sub title={t('friend.online')} back={() => setView('friend')}><InviteSetup stand={stand} /></Sub>}
      </aside>
    </main>
  );
}

function Sub({ title, back, children }: { title: string; back: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <>
      <div className="panel-head">
        <button className="icon-btn" onClick={back} aria-label={t('common.back')} title={t('common.back')}>←</button>
        <h1>{title}</h1>
      </div>
      {children}
    </>
  );
}

function Option({ piece, title, hint, onClick }: { piece: string; title: string; hint: string; onClick: () => void }) {
  return (
    <button className="option" onClick={onClick}>
      <span className="option-icon"><PieceIcon code={piece} /></span>
      <span><b>{title}</b><small>{hint}</small></span>
    </button>
  );
}

function MainPanel({ open }: { open: (v: View) => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { ready, session } = useAuth();
  const [time, setTime] = useState<TimeKey>(() => {
    const saved = load<TimeKey>('local', 'time');
    return saved && findTime(saved) ? saved : '10+0';
  });
  const [searching, setSearching] = useState<TimeKey | null>(null);
  const [importing, setImporting] = useState(false);

  const since = useMatchmaking(session?.user.id, session?.access_token, searching, (e) => {
    setSearching(null);
    toast(t(errorKey(e)));
  });
  const [, tick] = useState(0);
  useEffect(() => {
    if (since === null) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [since]);

  const play = (key: TimeKey) => {
    if (!configured) return toast(t('errors.not_configured'));
    if (!session) return navigate('/auth');
    setSearching(key);
  };
  // "New Game" after an online game searches again right away.
  const queued = (location.state as { queue?: TimeKey } | null)?.queue;
  useEffect(() => {
    if (!queued || !session) return;
    navigate('.', { replace: true, state: null });
    setTime(queued);
    setSearching(queued);
  }, [queued, session, navigate]);

  if (searching) {
    return (
      <div className="searching" role="status">
        <div className="spinner"><PieceIcon code="wN" /></div>
        <h1>{t('queue.searching')}</h1>
        <p className="muted">{searching} · {t(`time.${findTime(searching)!.category}`)}</p>
        <p>{t('queue.waiting', { time: formatWait(since) })}</p>
        <button className="btn big" onClick={() => setSearching(null)}>{t('queue.cancel')}</button>
      </div>
    );
  }
  return (
    <>
      <h1 className="center">{t('home.title')}</h1>
      <TimeCards value={time} onChange={(v) => { setTime(v as TimeKey); save('local', 'time', v); }} />
      <button className="btn primary big" onClick={() => play(time)}>{t('home.online')}</button>
      {ready && !session && <p className="muted center small-text">{t('home.loginToPlay')}</p>}
      <Option piece="bQ" title={t('home.computer')} hint={t('home.computerHint')} onClick={() => open('computer')} />
      <Option piece="wP" title={t('home.friend')} hint={t('home.friendHint')} onClick={() => open('friend')} />
      <button className="option stand-entry" onClick={() => navigate('/stand')}>
        <span className="option-icon"><StandFigure /></span>
        <span><b>{t('stand.title')}</b><small>{t('stand.hint')}</small></span>
      </button>
      <Option piece="wR" title={t('home.importPgn')} hint={t('home.importHint')} onClick={() => setImporting(true)} />
      {importing && <ImportPgn onClose={() => setImporting(false)} />}
    </>
  );
}

/** Stand Battle's own start page: pick a stand, then an opponent. */
function StandMain({ open }: { open: (v: View) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [importing, setImporting] = useState(false);
  return (
    <>
      <div className="panel-head">
        <button className="icon-btn" onClick={() => navigate('/')} aria-label={t('common.back')} title={t('common.back')}>←</button>
        <h1>{t('stand.title')}</h1>
      </div>
      <h3>{t('stand.pick')}</h3>
      <button className="stand-card selected" aria-pressed="true">
        <StandFigure />
        <span><b>D4C</b><small>Dirty Deeds Done Dirt Cheap</small><small>{t('stand.tagline')}</small></span>
      </button>
      <p className="muted small-text">{t('stand.both')}</p>
      <Option piece="bQ" title={t('home.computer')} hint={t('home.computerHint')} onClick={() => open('computer')} />
      <Option piece="wP" title={t('home.friend')} hint={t('home.friendHint')} onClick={() => open('friend')} />
      <Option piece="wR" title={t('home.importPgn')} hint={t('home.importHint')} onClick={() => setImporting(true)} />
      {importing && <ImportPgn onClose={() => setImporting(false)} />}
    </>
  );
}
const formatWait = (since: number | null) => {
  const s = since === null ? 0 : Math.floor((Date.now() - since) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function ColorCards({ value, onChange }: { value: Color | 'random'; onChange: (c: Color | 'random') => void }) {
  const { t } = useTranslation();
  return (
    <>
      <h3>{t('computer.color')}</h3>
      <div className="cards" role="group" aria-label={t('computer.color')}>
        {([['w', 'white'], ['random', 'random'], ['b', 'black']] as const).map(([c, name]) => (
          <button key={c} className={`card color ${value === c ? 'selected' : ''}`} aria-pressed={value === c} onClick={() => onChange(c)}>
            <span className="color-icon">{c === 'random' ? '?' : <PieceIcon code={`${c}K`} />}</span>{t(`color.${name}`)}
          </button>
        ))}
      </div>
    </>
  );
}

function InviteSetup({ stand }: { stand?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const { session } = useAuth();
  const [time, setTime] = useState<TimeKey>('10+0');
  const [choice, setChoice] = useState<Color | 'random'>('random');
  const [busy, setBusy] = useState(false);
  const create = async () => {
    if (!configured) return toast(t('errors.not_configured'));
    if (!session) return navigate('/auth');
    setBusy(true);
    const { data, error } = await supabase.rpc('create_invite', { p_time_control: time, p_color: choice, ...(stand && { p_stand: 'd4c' }) });
    if (!error) return navigate(`/invite/${data}`);
    setBusy(false);
    toast(t(errorKey(error)));
  };
  return (
    <>
      <TimeCards value={time} onChange={(v) => setTime(v as TimeKey)} />
      <ColorCards value={choice} onChange={setChoice} />
      <button className="btn primary big" disabled={busy} onClick={create}>{t('invite.create')}</button>
      <p className="muted center small-text">{t(session ? 'invite.unrated' : 'errors.not_authenticated')}</p>
    </>
  );
}

function ComputerSetup({ stand }: { stand?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const saved = load<{ level: LevelId; choice: Color | 'random'; time: TimeChoice; botStand?: boolean }>('local', 'computer');
  const [level, setLevel] = useState<LevelId>(saved?.level ?? 'beginner');
  const [choice, setChoice] = useState<Color | 'random'>(saved?.choice ?? 'w');
  const [time, setTime] = useState<TimeChoice>(saved?.time ?? 'none');
  const [botStand, setBotStand] = useState(saved?.botStand ?? true);
  const start = () => {
    save('local', 'computer', { level, choice, time, botStand });
    navigate('/game', { state: { config: newConfig({ mode: 'computer', level, choice, time, stand, botStand }) } });
  };
  return (
    <>
      {stand && (
        <>
          <h3>{t('stand.bot')}</h3>
          <div className="cards" role="group" aria-label={t('stand.bot')}>
            {[true, false].map((v) => (
              <button key={String(v)} className={`card ${botStand === v ? 'selected' : ''}`} aria-pressed={botStand === v} onClick={() => setBotStand(v)}>
                {t(v ? 'stand.botWith' : 'stand.botWithout')}
              </button>
            ))}
          </div>
        </>
      )}
      <h3>{t('computer.level')}</h3>
      <div className="levels" role="group" aria-label={t('computer.level')}>
        {LEVELS.map((l, i) => (
          <button key={l.id} className={`card level ${level === l.id ? 'selected' : ''}`} aria-pressed={level === l.id} onClick={() => setLevel(l.id)}>
            <span>{t(`computer.levels.${l.id}`)}</span>
            <span className="pips" aria-hidden="true">{LEVELS.map((x, j) => <i key={x.id} className={j <= i ? 'on' : ''} />)}</span>
          </button>
        ))}
      </div>
      <ColorCards value={choice} onChange={setChoice} />
      <TimeCards value={time} onChange={setTime} allowNone />
      <button className="btn primary big" onClick={start}>{t('common.start')}</button>
    </>
  );
}

function FriendSetup({ stand }: { stand?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { settings, set } = useSettings();
  const saved = load<{ names: Record<Color, string>; time: TimeChoice }>('local', 'friend');
  const [names, setNames] = useState(saved?.names ?? { w: '', b: '' });
  const [time, setTime] = useState<TimeChoice>(saved?.time ?? 'none');
  return (
    <form className="stack" onSubmit={(e) => {
      e.preventDefault();
      save('local', 'friend', { names, time });
      const filled = { w: names.w.trim() || t('friend.player1'), b: names.b.trim() || t('friend.player2') };
      navigate('/game', { state: { config: newConfig({ mode: 'friend', names: filled, time, stand }) } });
    }}>
      {(['w', 'b'] as const).map((c) => (
        <label key={c} className="field">
          <span>{t(c === 'w' ? 'friend.whiteName' : 'friend.blackName')}</span>
          <input value={names[c]} maxLength={20} autoFocus={c === 'w'} autoComplete="off"
            placeholder={t(c === 'w' ? 'friend.player1' : 'friend.player2')} onChange={(e) => setNames({ ...names, [c]: e.target.value })} />
        </label>
      ))}
      <TimeCards value={time} onChange={setTime} allowNone />
      <Toggle label={t('settings.autoFlip')} checked={settings.autoFlip} onChange={(autoFlip) => set({ autoFlip })} />
      <button className="btn primary big">{t('common.start')}</button>
    </form>
  );
}
