import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Header } from './components/Header.tsx';
import { ToastProvider } from './components/ui.tsx';
import { initI18n } from './lib/i18n.ts';
import { SettingsProvider } from './lib/settings.tsx';
import { AuthProvider } from './online/auth.tsx';
import { AuthPage } from './pages/Auth.tsx';
import { Home } from './pages/Home.tsx';
import { Leaderboard } from './pages/Leaderboard.tsx';
import { LocalGamePage } from './pages/LocalGame.tsx';
import { OnlineGamePage } from './pages/OnlineGame.tsx';
import { ProfilePage } from './pages/Profile.tsx';
import { ReviewPage } from './pages/Review.tsx';
import './styles.css';

initI18n();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter basename={import.meta.env.BASE_URL}>
            <Header />
            <Routes>
              <Route path="/" element={<Home />} />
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
