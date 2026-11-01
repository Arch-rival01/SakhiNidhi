import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { localStore } from '../lib/storage';

import en from './en.json';
import hi from './hi.json';
import sat from './sat.json';
import ho from './ho.json';
import mun from './mun.json';

const savedLang = localStore.getItem('sakhinidhi_lang');

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      hi: { translation: hi },
      sat: { translation: sat },
      ho: { translation: ho },
      mun: { translation: mun }
    },
    lng: savedLang || 'hi',
    fallbackLng: ['hi', 'en'],
    interpolation: {
      escapeValue: false
    }
  });

export function changeAppLanguage(lang) {
  i18n.changeLanguage(lang);
  localStore.setItem('sakhinidhi_lang', lang);
}

export default i18n;
