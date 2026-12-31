import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../components/ui.tsx';
import { useAuth } from '../online/auth.tsx';
import { configured, errorKey, type Profile, supabase } from '../online/supabase.ts';

export function Leaderboard() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const [rows, setRows] = useState<Profile[] | null>(null);
  const [error, setError] = useState<string | null>(configured ? null : 'errors.not_configured');
  useEffect(() => {
    if (!configured) return;
    void supabase.from('profiles').select('*').order('rating', { ascending: false }).order('wins', { ascending: false }).order('created_at').limit(100)
      .then(({ data, error }) => { if (error) setError(errorKey(error)); else setRows(data as Profile[]); });
  }, []);
  return (
    <main className="page">
      <h1>{t('leaderboard.title')}</h1>
      {error ? <p className="error" role="alert">{t(error)}</p> : !rows ? <p className="muted">{t('app.loading')}</p>
        : !rows.length ? <p className="muted">{t('leaderboard.empty')}</p> : (
          <table className="board-table">
            <thead><tr><th>{t('leaderboard.rank')}</th><th>{t('leaderboard.player')}</th><th className="r">{t('leaderboard.rating')}</th><th className="r">{t('leaderboard.record')}</th></tr></thead>
            <tbody>
              {rows.map((p, i) => (
                <tr key={p.id} className={p.id === session?.user.id ? 'mine' : ''}>
                  <td className={`rank rank-${i + 1}`}>{i + 1}</td>
                  <td><span className="cell-player"><Avatar id={p.avatar} size={32} />{p.username}</span></td>
                  <td className="r"><b>{p.rating}</b></td>
                  <td className="r muted">{p.wins} / {p.draws} / {p.losses}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
    </main>
  );
}
