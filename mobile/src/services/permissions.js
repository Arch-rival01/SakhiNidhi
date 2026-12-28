import { Alert, Platform, ToastAndroid } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Speech from 'expo-speech';
import i18n, { normalizeLanguageCode } from '../i18n';

/**
 * SakhiNidhi Native Permissions & Multi-Language Voice Synthesis Engine
 * Works 100% offline using Android's native TextToSpeech driver.
 */

export function olChikiToDevanagari(text) {
  if (!text) return '';
  const str = String(text);
  if (!/[\u1C50-\u1C7F]/.test(str)) return str;

  const consonants = {
    'ᱛ': 'त', 'ᱜ': 'ग', 'ᱝ': 'ङ', 'ᱞ': 'ल',
    'ᱠ': 'क', 'ᱡ': 'ज', 'ᱢ': 'म', 'ᱣ': 'व',
    'ᱥ': 'स', 'ᱦ': 'ह', 'ᱧ': 'ञ', 'ᱨ': 'र',
    'ᱪ': 'च', 'ᱫ': 'द', 'ᱬ': 'ण', 'ᱭ': 'य',
    'ᱯ': 'प', 'ᱰ': 'ड', 'ᱱ': 'न', 'ᱲ': 'ड़',
    'ᱴ': 'ट', 'ᱵ': 'ब', 'ᱶ': 'व'
  };

  const aspirates = {
    'क': 'ख', 'ग': 'घ', 'च': 'छ', 'ज': 'झ',
    'ट': 'ठ', 'ड': 'ढ', 'त': 'थ', 'द': 'ध',
    'प': 'फ', 'ब': 'भ'
  };

  const vowels = {
    'ᱚ': { initial: 'अ', matra: '' },
    'ᱟ': { initial: 'आ', matra: 'ा' },
    'ᱤ': { initial: 'इ', matra: 'ि' },
    'ᱩ': { initial: 'उ', matra: 'ु' },
    'ᱮ': { initial: 'ए', matra: 'े' },
    'ᱳ': { initial: 'ओ', matra: 'ो' }
  };

  const digits = {
    '᱐': '0', '᱑': '1', '᱒': '2', '᱓': '3', '᱔': '4',
    '᱕': '5', '᱖': '6', '᱗': '7', '᱘': '8', '᱙': '9'
  };

  let result = '';
  let prevWasConsonant = false;
  let lastConsonant = '';

  const chars = Array.from(str);
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];

    if (c === 'ᱷ') {
      if (prevWasConsonant && aspirates[lastConsonant]) {
        result = result.slice(0, -lastConsonant.length) + aspirates[lastConsonant];
        lastConsonant = aspirates[lastConsonant];
      } else {
        result += 'ह';
        lastConsonant = 'ह';
        prevWasConsonant = true;
      }
      continue;
    }

    if (consonants[c]) {
      result += consonants[c];
      lastConsonant = consonants[c];
      prevWasConsonant = true;
      continue;
    }

    if (vowels[c]) {
      if (prevWasConsonant) {
        result += vowels[c].matra;
      } else {
        result += vowels[c].initial;
      }
      prevWasConsonant = false;
      lastConsonant = '';
      continue;
    }

    if (c === 'ᱸ' || c === '\u1C7A') {
      result += 'ं';
      continue;
    }
    if (c === '\u1C79' || c === '\u1C7B') {
      continue;
    }
    if (c === '\u1C7C') {
      prevWasConsonant = false;
      lastConsonant = '';
      continue;
    }
    if (c === 'ᱽ') {
      result += '्';
      continue;
    }
    if (c === '᱾') {
      result += '।';
      prevWasConsonant = false;
      continue;
    }
    if (c === '᱿') {
      result += '॥';
      prevWasConsonant = false;
      continue;
    }
    if (digits[c]) {
      result += digits[c];
      prevWasConsonant = false;
      continue;
    }

    result += c;
    prevWasConsonant = false;
    lastConsonant = '';
  }

  return result.replace(/[\u1C50-\u1C7F]/g, '');
}

export function sanitizeSpokenText(text, _lang = 'hi') {
  if (!text) return '';
  let str = String(text);

  if (/[\u1C50-\u1C7F]/.test(str)) {
    str = olChikiToDevanagari(str);
  }

  str = str.replace(/[*_#`~>]/g, ' ').replace(/\s+/g, ' ').trim();
  return str;
}

export function getTtsLocaleForLanguage(lang = 'hi') {
  const code = normalizeLanguageCode(lang || i18n.language || 'hi');
  return code === 'en' ? 'en-IN' : 'hi-IN';
}

export async function requestCameraPermission() {
  if (Platform.OS === 'web') return true;
  try {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        i18n.t('permissions.camera_title', { defaultValue: 'कैमरा अनुमति आवश्यक है' }),
        i18n.t('permissions.camera_message', {
          defaultValue: 'सखीनिधि को सदस्यों की CKYC फोटो और दस्तावेज खींचने के लिए कैमरे की अनुमति चाहिए। कृपया सेटिंग्स में जाकर अनुमति दें।'
        }),
        [{ text: i18n.t('permissions.ok_button', { defaultValue: 'ठीक है' }) }]
      );
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[SakhiNidhi Permissions] Error requesting camera permission:', err);
    return false;
  }
}

export async function requestMediaLibraryPermission() {
  if (Platform.OS === 'web') return true;
  try {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        i18n.t('permissions.media_title', { defaultValue: 'स्टोरेज अनुमति आवश्यक है' }),
        i18n.t('permissions.media_message', {
          defaultValue: 'दस्तावेज और पासबुक रसीदें सेव करने के लिए गैलरी/स्टोरेज की अनुमति चाहिए।'
        }),
        [{ text: i18n.t('permissions.ok_button', { defaultValue: 'ठीक है' }) }]
      );
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[SakhiNidhi Permissions] Error requesting media library permission:', err);
    return false;
  }
}

export async function requestAllAppPermissions() {
  if (Platform.OS === 'web') return true;
  const camGranted = await requestCameraPermission();
  const mediaGranted = await requestMediaLibraryPermission();
  return camGranted && mediaGranted;
}

export async function stopSpeaking() {
  try {
    if (Speech && typeof Speech.isSpeakingAsync === 'function') {
      const speaking = await Speech.isSpeakingAsync();
      if (speaking && typeof Speech.stop === 'function') {
        await Speech.stop();
      }
    } else if (Speech && typeof Speech.stop === 'function') {
      await Speech.stop();
    }
  } catch (err) {
    console.warn('[SakhiNidhi Audio] Error stopping speech:', err);
  }
}

/**
 * 100% Offline-Capable Multi-Language Native Text-To-Speech
 * Supports (text, lang, options) or (text, options)
 */
export async function speakText(text, langOrOptions = {}, maybeOptions = {}) {
  if (!text) return;

  let requestedLang = i18n.language || 'hi';
  let options = {};
  if (typeof langOrOptions === 'string') {
    requestedLang = langOrOptions;
    options = maybeOptions || {};
  } else if (langOrOptions && typeof langOrOptions === 'object') {
    options = langOrOptions;
    requestedLang = options.lang || i18n.language || 'hi';
  }

  const normalizedLang = normalizeLanguageCode(requestedLang);
  const cleanText = sanitizeSpokenText(text, normalizedLang);
  if (!cleanText) return;

  try {
    await stopSpeaking();

    const desiredLocale = getTtsLocaleForLanguage(normalizedLang);
    const isEnglish = desiredLocale === 'en-IN';
    let targetLanguage = desiredLocale;

    try {
      const voices = await Speech.getAvailableVoicesAsync();
      if (Array.isArray(voices) && voices.length > 0) {
        if (isEnglish) {
          const enIn = voices.find((v) => {
            const l = String(v.language || '').toLowerCase().replace('_', '-');
            return l === 'en-in';
          });
          const anyEn = voices.find((v) =>
            String(v.language || '').toLowerCase().startsWith('en')
          );
          if (enIn) targetLanguage = enIn.language || 'en-IN';
          else if (anyEn) targetLanguage = anyEn.language || 'en-IN';
          else targetLanguage = 'en-IN';
        } else {
          const hasHindiVoice = voices.some((v) => {
            const l = String(v.language || '').toLowerCase();
            const id = String(v.identifier || '').toLowerCase();
            return l.startsWith('hi') || l.includes('hin') || id.includes('hin');
          });
          targetLanguage = hasHindiVoice ? 'hi-IN' : desiredLocale;
        }
      } else {
        targetLanguage = desiredLocale;
      }
    } catch {
      targetLanguage = desiredLocale;
    }

    if (Platform.OS === 'android') {
      const toastMsg = i18n.t('permissions.tts_speaking_toast', {
        defaultValue: 'बोल रहा है... (वॉल्यूम चेक करें)'
      });
      ToastAndroid.show(`🔊 ${toastMsg}`, ToastAndroid.SHORT);
    }

    Speech.speak(cleanText, {
      language: targetLanguage,
      pitch: options.pitch || 1.0,
      rate: options.rate || 0.94,
      onStart: options.onStart,
      onDone: options.onDone,
      onStopped: options.onStopped,
      onError: (err) => {
        console.warn('[SakhiNidhi Audio] TTS error encountered, attempting raw fallback:', err);
        try {
          Speech.speak(cleanText, {
            language: targetLanguage,
            pitch: 1.0,
            rate: 0.95,
            onDone: options.onDone
          });
        } catch (innerErr) {
          console.error('[SakhiNidhi Audio] Critical TTS failure:', innerErr);
        }
      }
    });
  } catch (err) {
    console.error('[SakhiNidhi Audio] Fatal error invoking Speech.speak:', err);
  }
}

export async function speakHindi(text, options = {}) {
  return speakText(text, options?.lang || i18n.language || 'hi', options);
}
