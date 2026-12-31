import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '../../locales/en.json';
import kk from '../../locales/kk.json';
import ru from '../../locales/ru.json';

export const LANGS = [
  { code: 'kk', label: 'ҚАЗ', name: 'Қазақша' },
  { code: 'ru', label: 'РУС', name: 'Русский' },
  { code: 'en', label: 'ENG', name: 'English' },
] as const;
type Lang = (typeof LANGS)[number]['code'];

export function pickLanguage(saved: string | null, preferred: readonly string[]): Lang {
  const match = (tag: string) => LANGS.find((l) => l.code === tag.toLowerCase().split('-')[0])?.code;
  if (saved && match(saved)) return match(saved)!;
  for (const tag of preferred) if (match(tag)) return match(tag)!;
  return 'en';
}

const KEY = 'language';
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

export function initI18n() {
  i18n.on('languageChanged', (lng) => {
    document.documentElement.lang = lng;
    document.title = i18n.t('app.title');
  });
  void i18n.use(initReactI18next).init({
    resources: { en: { translation: en }, kk: { translation: kk }, ru: { translation: ru } },
    lng: pickLanguage(read(), navigator.languages ?? [navigator.language]),
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  });
}

export function setLanguage(code: string) {
  try { localStorage.setItem(KEY, code); } catch { /* not remembered */ }
  void i18n.changeLanguage(code);
}
