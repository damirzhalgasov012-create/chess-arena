import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router-dom';
import { Avatar, AVATARS, useToast } from '../components/ui.tsx';
import { useAuth } from '../online/auth.tsx';
import { errorKey, type GameRow, type Profile, supabase } from '../online/supabase.ts';
import { USERNAME } from './Auth.tsx';

type Finished = GameRow & { white: { username: string } | null; black: { username: string } | null };

export function ProfilePage() {
  const { t } = useTranslation();
  const { ready, session, profile } = useAuth();
  if (ready && !session) return <Navigate to="/auth" replace />;
  if (!profile) return <p className="page-note">{t('app.loading')}</p>;
  return <ProfileView profile={profile} />;
}

function ProfileView({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { refresh } = useAuth();
  const [username, setUsername] = useState(profile.username);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [games, setGames] = useState<Finished[] | null>(null);
  const changed = username !== profile.username || avatar !== profile.avatar;

  useEffect(() => {
    void supabase.from('games')
      .select('*, white:profiles!games_white_id_fkey(username), black:profiles!games_black_id_fkey(username)')
      .eq('status', 'finished').neq('result', '*').or(`white_id.eq.${profile.id},black_id.eq.${profile.id}`)
      .order('finished_at', { ascending: false }).limit(50)
      .then(({ data, error }) => { if (error) toast(t(errorKey(error))); setGames((data as Finished[] | null) ?? []); });
  }, [profile.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!USERNAME.test(username)) return toast(t('errors.username_invalid'));
    const { error } = await supabase.from('profiles').update({ username, avatar }).eq('id', profile.id);
    if (error) return toast(t(errorKey(error)));
    await refresh();
    toast(t('common.saved'));
  };

  return (
    <main className="page">
      <div className="profile-head">
        <Avatar id={avatar} size={84} />
        <div>
          <h1>{profile.username}</h1>
          <p><b>{t('leaderboard.rating')}: {profile.rating}</b></p>
          <p className="muted">{t('leaderboard.record')}: {profile.wins} / {profile.draws} / {profile.losses}</p>
        </div>
        <button className="btn" onClick={() => void supabase.auth.signOut()}>{t('nav.logout')}</button>
      </div>
      <label className="field"><span>{t('auth.username')}</span>
        <input value={username} maxLength={20} onChange={(e) => setUsername(e.target.value)} /></label>
      <h3>{t('profile.avatar')}</h3>
      <div className="avatars">
        {AVATARS.map((a, i) => (
          <button key={a} className={a === avatar ? 'selected' : ''} aria-pressed={a === avatar} aria-label={`${t('profile.avatar')} ${i + 1}`} onClick={() => setAvatar(a)}><Avatar id={a} size={52} /></button>
        ))}
      </div>
      <button className="btn primary" disabled={!changed} onClick={save}>{t('common.save')}</button>
      <h2>{t('profile.history')}</h2>
      {!games ? <p className="muted">{t('app.loading')}</p> : !games.length ? <p className="muted">{t('profile.noGames')}</p> : (
        <table className="board-table">
          <tbody>
            {games.map((g) => {
              const white = g.white_id === profile.id;
              const kind = g.result === '1/2-1/2' ? 'draw' : (g.result === '1-0') === white ? 'win' : 'loss';
              const delta = white ? g.white_delta : g.black_delta;
              return (
                <tr key={g.id}>
                  <td><b className={`kind-${kind}`}>{t(`profile.${kind}`)}</b></td>
                  <td>{g.white?.username ?? '?'} – {g.black?.username ?? '?'}</td>
                  <td>{g.time_control}</td>
                  <td className="muted">{t(`result.reason.${g.reason}`)}</td>
                  <td className="r">{delta !== null && `${delta > 0 ? '+' : ''}${delta}`}</td>
                  <td className="r muted">{new Date(g.created_at).toLocaleDateString(i18n.language)}</td>
                  <td className="r">{g.moves.length > 0 && <Link to={`/review?game=${g.id}`}>{t('game.review')}</Link>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </main>
  );
}
