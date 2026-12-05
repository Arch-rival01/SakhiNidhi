import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../mobile/src/services/nativeSpeechRecognition.js', () => ({
  ExpoSpeechRecognitionModule: {
    requestPermissionsAsync: vi.fn().mockResolvedValue({ granted: true }),
    addListener: vi.fn(),
    start: vi.fn(),
    stop: vi.fn()
  }
}));

import { ExpoSpeechRecognitionModule } from '../../mobile/src/services/nativeSpeechRecognition.js';
import i18n, {
  changeAppLanguage,
  normalizeLanguageCode,
  SUPPORTED_LANGUAGES
} from '../../mobile/src/i18n/index.js';
import en from '../../mobile/src/i18n/en.json';
import hi from '../../mobile/src/i18n/hi.json';
import sat from '../../mobile/src/i18n/sat.json';
import ho from '../../mobile/src/i18n/ho.json';
import unr from '../../mobile/src/i18n/unr.json';
import {
  listenForVoiceCommand,
  parseAppVoiceCommand
} from '../../mobile/src/services/voice.js';

const dictionaries = { en, hi, sat, ho, unr };
const speechListeners = new Map();

beforeEach(() => {
  vi.clearAllMocks();
  speechListeners.clear();
  delete globalThis.__SAKHINIDHI_NATIVE_STT__;
  ExpoSpeechRecognitionModule.requestPermissionsAsync.mockResolvedValue({ granted: true });
  ExpoSpeechRecognitionModule.addListener.mockImplementation((event, listener) => {
    speechListeners.set(event, listener);
    return { remove: () => speechListeners.delete(event) };
  });
});

function collectLeafKeys(value, prefix = '') {
  return Object.entries(value).flatMap(([key, child]) => {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    return child && typeof child === 'object' && !Array.isArray(child)
      ? collectLeafKeys(child, fullKey)
      : [fullKey];
  });
}

describe('Tier 1: Mobile five-language UI and voice workflows', () => {
  it('switches and persists each supported language with complete non-empty translations', async () => {
    expect(SUPPORTED_LANGUAGES).toEqual(['hi', 'en', 'sat', 'ho', 'unr']);
    expect(normalizeLanguageCode('mun')).toBe('unr');
    const expectedKeys = collectLeafKeys(en).sort();

    for (const [code, dictionary] of Object.entries(dictionaries)) {
      expect(collectLeafKeys(dictionary).sort()).toEqual(expectedKeys);
      for (const key of expectedKeys) {
        const value = key.split('.').reduce((node, part) => node?.[part], dictionary);
        expect(typeof value, `${code}.${key}`).toBe('string');
        expect(value.trim().length, `${code}.${key}`).toBeGreaterThan(0);
      }

      await changeAppLanguage(code);
      expect(i18n.language).toBe(code);
      expect(i18n.t('nav.home')).toBe(dictionary.nav.home);
    }
  });

  it('keeps the most recently requested language after rapid repeated selections', async () => {
    await Promise.all(['en', 'sat', 'ho', 'unr', 'hi'].map(changeAppLanguage));

    expect(i18n.language).toBe('hi');
    expect(i18n.t('nav.home')).toBe(hi.nav.home);
  });

  it('parses voice savings, navigation, and transaction confirmation commands', async () => {
    const members = [
      { id: 7, name: 'Sita Hansda' },
      { id: 8, name: 'Parvati Murmu' }
    ];

    expect(parseAppVoiceCommand('Sita 250', { members, context: 'meeting' })).toMatchObject({
      type: 'RECORD_SAVING',
      amount: 250,
      member: { id: 7 }
    });
    expect(parseAppVoiceCommand('open loans').target).toBe('loans');
    expect(parseAppVoiceCommand('पक्का').type).toBe('CONFIRM');
    expect(parseAppVoiceCommand('रद्द').type).toBe('CANCEL');

    const results = [];
    const response = await listenForVoiceCommand({
      lang: 'hi',
      members,
      context: 'meeting',
      transcript: 'Parvati 75',
      onResult: (result) => results.push(result)
    });

    expect(response).toMatchObject({
      ok: true,
      source: 'transcript',
      command: { type: 'RECORD_SAVING', amount: 75, member: { id: 8 } }
    });
    expect(results).toHaveLength(1);
  });

  it('uses Android speech recognition and routes the recognized command', async () => {
    const onResult = vi.fn();
    const response = listenForVoiceCommand({ lang: 'en', onResult });

    await vi.waitFor(() => {
      expect(ExpoSpeechRecognitionModule.requestPermissionsAsync).toHaveBeenCalledOnce();
      expect(ExpoSpeechRecognitionModule.start).toHaveBeenCalledWith({
        lang: 'en-IN',
        interimResults: false,
        continuous: false,
        maxAlternatives: 1
      });
    });

    speechListeners.get('result')({
      isFinal: true,
      results: [{ transcript: 'open loans' }]
    });

    await expect(response).resolves.toMatchObject({
      ok: true,
      source: 'native_stt',
      transcript: 'open loans',
      command: { type: 'NAVIGATE', target: 'loans' }
    });
    expect(onResult).toHaveBeenCalledOnce();
    expect(speechListeners.size).toBe(0);
  });

  it('does not start speech recognition when microphone permission is denied', async () => {
    ExpoSpeechRecognitionModule.requestPermissionsAsync.mockResolvedValueOnce({ granted: false });

    await expect(listenForVoiceCommand({ lang: 'hi' })).resolves.toMatchObject({
      ok: false,
      fallbackRequired: true,
      reason: 'permission_denied'
    });
    expect(ExpoSpeechRecognitionModule.start).not.toHaveBeenCalled();
  });
});
