import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useSearchParams } from 'react-router-dom';
import { Header } from './components/Header.tsx';
import { ToastProvider } from './components/ui.tsx';
import { initI18n } from './lib/i18n.ts';
import { SettingsProvider } from './lib/settings.tsx';
import { AuthProvider, useAuth } from './online/auth.tsx';
import { pendingInvite } from './online/invites.ts';
import { AuthPage } from './pages/Auth.tsx';
import { Home } from './pages/Home.tsx';
import { InvitePage } from './pages/Invite.tsx';
import { Leaderboard } from './pages/Leaderboard.tsx';
import { LocalGamePage } from './pages/LocalGame.tsx';
import { OnlineGamePage } from './pages/OnlineGame.tsx';
import { ProfilePage } from './pages/Profile.tsx';
import { ReviewPage } from './pages/Review.tsx';
import './styles.css';

initI18n();

/** Home, unless the player came from an invite link or has one left to answer. */
function Start() {
  const linked = useSearchParams()[0].get('invite');
  const { session } = useAuth();
  const invite = linked ?? (session ? pendingInvite() : null);
  return invite ? <Navigate to={`/invite/${encodeURIComponent(invite)}`} replace /> : <Home />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter basename={import.meta.env.BASE_URL}>
            <Header />
            <Routes>
              <Route path="/" element={<Start />} />
              <Route path="/invite/:id" element={<InvitePage />} />
              <Route path="/stand" element={<Home key="stand" stand />} />
              <Route path="/game" element={<LocalGamePage />} />
              <Route path="/online/:id" element={<OnlineGamePage />} />
              <Route path="/review" element={<ReviewPage />} />
              <Route path="/leaderboard" element={<Leaderboard />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </SettingsProvider>
  </StrictMode>,
);
