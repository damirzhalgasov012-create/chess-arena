import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink } from 'react-router-dom';
import { LANGS, setLanguage } from '../lib/i18n.ts';
import { FX_MODES, type FxMode, useSettings } from '../lib/settings.tsx';
import { useAuth } from '../online/auth.tsx';
import { Avatar, Modal, Toggle } from './ui.tsx';

function Slider({ label, value, disabled, onChange }: { label: string; value: number; disabled: boolean; onChange: (v: number) => void }) {
  return (
    <label className="toggle"><b>{label}</b>
      <input type="range" min={0} max={100} step={5} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function SettingsModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { settings, set } = useSettings();
  return (
    <Modal title={t('settings.title')} onClose={onClose}>
      <Toggle label={t('settings.sound')} checked={settings.sound} onChange={(sound) => set({ sound })} />
      <Slider label={t('settings.volume')} value={settings.volume} disabled={!settings.sound} onChange={(volume) => set({ volume })} />
      <Slider label={t('settings.standVolume')} value={settings.standVolume} disabled={!settings.sound} onChange={(standVolume) => set({ standVolume })} />
      <label className="toggle"><b>{t('settings.standFx')}</b>
        <select className="lang" value={settings.standFx} onChange={(e) => set({ standFx: e.target.value as FxMode })}>
          {FX_MODES.map((m) => <option key={m} value={m}>{t(`settings.fx.${m}`)}</option>)}
        </select>
      </label>
      <Toggle label={t('settings.legalMoves')} checked={settings.legalMoves} onChange={(legalMoves) => set({ legalMoves })} />
      <Toggle label={t('settings.evalBar')} hint={t('settings.evalBarHint')} checked={settings.evalBar} onChange={(evalBar) => set({ evalBar })} />
      <Toggle label={t('settings.autoFlip')} hint={t('settings.autoFlipHint')} checked={settings.autoFlip} onChange={(autoFlip) => set({ autoFlip })} />
    </Modal>
  );
}

export function Header() {
  const { t, i18n } = useTranslation();
  const { ready, session, profile } = useAuth();
  const [open, setOpen] = useState(false);
  return (
    <header className="header">
      <Link to="/" className="brand"><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} /><span>Chess Arena</span></Link>
      <nav>
        <NavLink to="/" end>{t('nav.play')}</NavLink>
        <NavLink to="/leaderboard">{t('nav.leaderboard')}</NavLink>
      </nav>
      <div className="header-right">
        {session ? (
          <Link to="/profile" className="me" title={t('nav.profile')}>
            {profile && <><Avatar id={profile.avatar} size={30} /><span>{profile.username}</span><b>{profile.rating}</b></>}
          </Link>
        ) : ready && (
          <>
            <Link to="/auth" className="btn small">{t('nav.login')}</Link>
            <Link to="/auth?mode=signup" className="btn small primary hide-narrow">{t('nav.signup')}</Link>
          </>
        )}
        <button className="icon-btn" onClick={() => setOpen(true)} aria-label={t('nav.settings')} title={t('nav.settings')}>⚙</button>
        <select className="lang" value={i18n.language} onChange={(e) => setLanguage(e.target.value)} aria-label={t('nav.language')} title={t('nav.language')}>
          {LANGS.map((l) => <option key={l.code} value={l.code} lang={l.code}>{l.label}</option>)}
        </select>
      </div>
      {open && <SettingsModal onClose={() => setOpen(false)} />}
    </header>
  );
}
