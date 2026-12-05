import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

try {
  require('intl-pluralrules');
} catch {
  // Optional polyfill when native Intl.PluralRules is already complete (e.g. Node/modern Hermes)
}

import en from './en.json';
import hi from './hi.json';
import sat from './sat.json';
import ho from './ho.json';
import unr from './unr.json';
import { getAppSetting, setAppSetting } from '../services/db';
import { getSecret, saveSecret } from '../services/secureStorage';

export const SUPPORTED_LANGUAGES = ['hi', 'en', 'sat', 'ho', 'unr'];

export const LANGUAGE_OPTIONS = [
  { code: 'hi', label: 'हिन्दी', nativeLabel: 'हिन्दी', englishName: 'Hindi' },
  { code: 'sat', label: 'ᱥᱟᱱᱛᱟᱲᱤ', nativeLabel: 'ᱥᱟᱱᱛᱟᱲᱤ', englishName: 'Santali' },
  { code: 'ho', label: 'हो (Ho)', nativeLabel: 'हो (Ho)', englishName: 'Ho' },
  { code: 'unr', label: 'मुंडारी (Mundari)', nativeLabel: 'मुंडारी (Mundari)', englishName: 'Mundari' },
  { code: 'en', label: 'English', nativeLabel: 'English', englishName: 'English' }
];

export const OL_CHIKI_FONT_FAMILY = 'NotoSansOlChiki';

function resolveOlChikiFontAsset() {
  try {
    return require('../../assets/fonts/NotoSansOlChiki-Regular.ttf');
  } catch {
    return null;
  }
}

const olChikiFontAsset = resolveOlChikiFontAsset();
export const OL_CHIKI_FONT_MAP = olChikiFontAsset
  ? { [OL_CHIKI_FONT_FAMILY]: olChikiFontAsset }
  : null;

export function normalizeLanguageCode(lang) {
  if (!lang) return 'hi';
  const lower = String(lang).trim().toLowerCase();
  const base = lower.split(/[-_]/)[0];
  if (base === 'mun') return 'unr';
  return SUPPORTED_LANGUAGES.includes(base) ? base : 'hi';
}

export function getFontFamilyForLanguage(lang) {
  return normalizeLanguageCode(lang) === 'sat' ? OL_CHIKI_FONT_FAMILY : undefined;
}

if (!i18n.isInitialized) {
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
      lng: 'hi',
      fallbackLng: ['hi', 'en'],
      interpolation: {
        escapeValue: false
      }
    });
}

export async function initAppLanguage() {
  let saved = null;
  try {
    saved = await getAppSetting('language');
  } catch {
    // SQLite may not be ready in isolated test harnesses
  }

  if (!saved) {
    try {
      saved = await getSecret('sakhinidhi_lang');
    } catch {
      // Ignore secure store unavailability
    }
  }

  const normalized = normalizeLanguageCode(saved || 'hi');
  await i18n.changeLanguage(normalized);
  return normalized;
}

export async function changeAppLanguage(lang) {
  const normalized = normalizeLanguageCode(lang);
  await i18n.changeLanguage(normalized);

  try {
    await setAppSetting('language', normalized);
  } catch {
    // Ignore SQLite errors if DB is unavailable
  }

  try {
    await saveSecret('sakhinidhi_lang', normalized);
  } catch {
    // Ignore secure store errors
  }

  return normalized;
}

export default i18n;
