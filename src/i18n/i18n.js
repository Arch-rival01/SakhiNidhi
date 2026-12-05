import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import en from './en.json';
import hi from './hi.json';
import sat from './sat.json';
import ho from './ho.json';
import unr from './unr.json';

export const SUPPORTED_LANGUAGES = ['hi', 'en', 'sat', 'ho', 'unr'];

export function normalizeLanguageCode(lang) {
  if (!lang) return 'hi';
  const lower = String(lang).trim().toLowerCase();
  if (lower === 'mun') return 'unr';
  return SUPPORTED_LANGUAGES.includes(lower) ? lower : 'hi';
}

const rawSavedLang = typeof localStorage !== 'undefined' ? localStorage.getItem('sakhinidhi_lang') : null;
const savedLang = rawSavedLang ? normalizeLanguageCode(rawSavedLang) : 'hi';

function applyLanguageToDom(lang) {
  const canonical = normalizeLanguageCode(lang);
  if (typeof document !== 'undefined') {
    if (document.documentElement) {
      document.documentElement.lang = canonical;
    }
    if (document.body?.classList) {
      document.body.classList.remove('lang-sat', 'lang-hi', 'lang-ho', 'lang-mun', 'lang-unr', 'lang-en');
      document.body.classList.add(`lang-${canonical}`);
      if (canonical === 'unr') {
        document.body.classList.add('lang-mun');
      }
    }
  }
}

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      hi: { translation: hi },
      sat: { translation: sat },
      ho: { translation: ho },
      unr: { translation: unr },
      mun: { translation: unr }
    },
    lng: savedLang,
    fallbackLng: ['hi', 'en'],
    interpolation: {
      escapeValue: false
    }
  });

i18n.on('languageChanged', applyLanguageToDom);

export function changeAppLanguage(lang) {
  const canonical = normalizeLanguageCode(lang);
  i18n.changeLanguage(canonical);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('sakhinidhi_lang', canonical);
  }
  applyLanguageToDom(canonical);
  return canonical;
}

// Initial setup of document lang & body font class
applyLanguageToDom(savedLang);

export default i18n;

