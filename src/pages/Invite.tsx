import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Avatar } from '../components/ui.tsx';
import { useAuth } from '../online/auth.tsx';
import { forgetInvite, inviteLink, type InviteState, joinInvite, rememberInvite } from '../online/invites.ts';
import { errorKey, supabase } from '../online/supabase.ts';
import type { StandId } from '../stand/game.ts';
import { savedStand, saveStand, StandPicker } from '../stand/StandPicker.tsx';
import { Notice } from './OnlineGame.tsx';

/** The host waits here with the link; the friend lands here from it. */
export function InvitePage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { ready, session } = useAuth();
  const userId = session?.user.id;
  const [invite, setInvite] = useState<InviteState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (userId) forgetInvite();
    else rememberInvite(id);
  }, [ready, userId, id]);

  const [stand, setStand] = useState(savedStand);
  const [agreed, setAgreed] = useState<StandId | '-' | undefined>();
  const live = useRef(false);
  const check = useCallback(async () => {
    try {
      const state = await joinInvite(id, agreed);
      if (!live.current) return;
      setError(null);
      if (state.status === 'started') navigate(`/online/${state.game_id}`, { replace: true });
      else setInvite(state);
    } catch (e) {
      if (live.current) setError(errorKey(e));
    }
  }, [id, navigate, agreed]);

  const gone = invite?.status === 'gone';
  useEffect(() => {
    if (!userId || gone) return;
    live.current = true;
    void check();
    const timer = setInterval(check, 3000);
    // Phones freeze the page while the host is in a messenger: report back at once.
    const onVisible = () => { if (!document.hidden) void check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      live.current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId, gone, check]);

  if (ready && !session) {
    return (
      <main className="page narrow">
        <h1>{t('invite.invited')}</h1>
        <p className="muted">{t('invite.loginFirst')}</p>
        <Link className="btn primary big" to="/auth?mode=signup">{t('nav.signup')}</Link>
        <Link className="btn" to="/auth">{t('nav.login')}</Link>
      </main>
    );
  }
  if (gone) return <Notice text={t('invite.gone')} to="/" label={t('nav.play')} />;
  if (!invite) return error ? <Notice text={t(error)} to="/" label={t('nav.play')} /> : <p className="page-note">{t('app.loading')}</p>;

  const cancel = () => {
    void supabase.rpc('cancel_invite', { p_id: id }).then(() => navigate(invite.stand ? '/stand' : '/'));
  };
  return (
    <main className={`page narrow ${invite.stand ? 'stand-mode' : ''}`}>
      {invite.stand && <p className="stand-tag">{t('stand.title')}</p>}
      {invite.mine ? <HostView id={id} time={invite.time_control!} onCancel={cancel} /> : (
        <div className="stack center invite">
          <Avatar id={invite.avatar!} size={84} />
          <h1>{t('invite.from', { name: invite.host })}</h1>
          <p className="muted">{invite.time_control} · {t('invite.unrated')}</p>
          {invite.choose ? (
            <>
              <StandPicker label={t('stand.pick')} value={stand} onChange={(v) => { setStand(v); saveStand(v); }} />
              <button className="btn primary big" onClick={() => setAgreed(stand ?? '-')}>{t('common.start')}</button>
            </>
          ) : <><p role="status">{t('invite.hostAway', { name: invite.host })}</p><progress aria-hidden="true" /></>}
        </div>
      )}
      {error && <p className="error" role="alert">{t(error)}</p>}
    </main>
  );
}

function HostView({ id, time, onCancel }: { id: string; time: string; onCancel: () => void }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const link = inviteLink(id);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      field.current?.select();
      document.execCommand('copy');
    }
    setCopied(true);
  };
  return (
    <div className="stack invite">
      <h1>{t('invite.ready')}</h1>
      <p className="muted">{time} · {t('invite.unrated')}</p>
      <p>{t('invite.send')}</p>
      <input ref={field} readOnly value={link} aria-label={t('invite.link')} onFocus={(e) => e.target.select()} />
      <button className="btn primary big" onClick={copy}>{copied ? t('common.copied') : t('invite.copy')}</button>
      <a className="btn" target="_blank" rel="noreferrer"
        href={`https://wa.me/?text=${encodeURIComponent(`${t('invite.message')} ${link}`)}`}>{t('invite.whatsapp')}</a>
      <p role="status" className="center">{t('invite.waiting')}</p>
      <progress aria-hidden="true" />
      <p className="muted small-text">{t('invite.stay')}</p>
      <button className="btn" onClick={onCancel}>{t('invite.cancel')}</button>
    </div>
  );
}
