import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../online/auth.tsx';
import { configured, errorKey, supabase } from '../online/supabase.ts';

export const USERNAME = /^[\p{L}\p{N}_-]{3,20}$/u;

export function AuthPage() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const signup = useSearchParams()[0].get('mode') === 'signup';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(configured ? null : 'errors.not_configured');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  if (session) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (signup && !USERNAME.test(username)) return setError('errors.username_invalid');
    setBusy(true);
    try {
      if (signup) {
        const { data: same } = await supabase.from('profiles').select('id').ilike('username', username.replace(/_/g, '\\_')).limit(1);
        if (same?.length) return setError('errors.username_taken');
        const { data, error } = await supabase.auth.signUp({
          email, password, options: { data: { username }, emailRedirectTo: window.location.origin + import.meta.env.BASE_URL },
        });
        if (error) return setError(errorKey(error));
        // With confirmations on, Supabase hides existing accounts behind an empty identity list.
        if (data.user && !data.user.identities?.length) return setError('errors.email_exists');
        if (!data.session) setSent(true);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) setError(errorKey(error));
      }
    } catch (err) {
      setError(errorKey(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page narrow">
      <h1>{t(signup ? 'auth.signupTitle' : 'auth.loginTitle')}</h1>
      {sent ? <p className="success" role="status">{t('auth.checkEmail', { email })}</p> : (
        <form className="stack" onSubmit={submit}>
          {signup && (
            <label className="field"><span>{t('auth.username')}</span>
              <input required value={username} maxLength={20} autoComplete="username" onChange={(e) => setUsername(e.target.value)} />
              <small>{t('auth.usernameHint')}</small></label>
          )}
          <label className="field"><span>{t('auth.email')}</span>
            <input required type="email" value={email} autoComplete="email" onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="field"><span>{t('auth.password')}</span>
            <input required type="password" minLength={6} value={password} autoComplete={signup ? 'new-password' : 'current-password'} onChange={(e) => setPassword(e.target.value)} />
            {signup && <small>{t('auth.passwordHint')}</small>}</label>
          {error && <p className="error" role="alert">{t(error)}</p>}
          <button className="btn primary big" disabled={busy || !configured}>{t(signup ? 'nav.signup' : 'nav.login')}</button>
        </form>
      )}
      <Link to={signup ? '/auth' : '/auth?mode=signup'} onClick={() => { setSent(false); setError(null); }}>{t(signup ? 'auth.toLogin' : 'auth.toSignup')}</Link>
    </main>
  );
}
