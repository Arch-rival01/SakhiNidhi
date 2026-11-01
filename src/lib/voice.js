/**
 * SakhiNidhi Sound & Voice Engine (React Native / Expo)
 * - Soundbox chimes: pre-rendered WAV assets played with expo-audio
 * - Text-To-Speech: expo-speech (hi-IN / en-IN voices)
 * - Haptics: expo-haptics
 * - Voice input: expo-speech-recognition (needs a development build; falls back to keypad in Expo Go)
 * - Hindi number parser, voice command parser and Ol Chiki transliterator (unchanged from web)
 */

import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { localStore } from './storage';
import { parseSpokenAmount, sanitizeSpokenText } from './voiceParser';

let SpeechRecognition = null;
try {
  SpeechRecognition = require('expo-speech-recognition').ExpoSpeechRecognitionModule;
} catch {
  SpeechRecognition = null;
}

const CHIME_SOURCES = {
  tap: require('../../assets/sounds/tap.wav'),
  coin: require('../../assets/sounds/coin.wav'),
  cash: require('../../assets/sounds/cash.wav'),
  success: require('../../assets/sounds/success.wav'),
  error: require('../../assets/sounds/error.wav')
};

const chimePlayers = {};
let isAudioUnlocked = false;
let cachedVoices = [];

function getChimePlayer(type) {
  const key = CHIME_SOURCES[type] ? type : 'tap';
  if (!chimePlayers[key]) {
    chimePlayers[key] = createAudioPlayer(CHIME_SOURCES[key]);
    chimePlayers[key].volume = 0.95;
  }
  return chimePlayers[key];
}

/**
 * Configures the audio session once (plays even when the phone is on silent)
 * and preloads chimes and the voice list.
 */
export function unlockAudio() {
  if (isAudioUnlocked) return;
  isAudioUnlocked = true;
  setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false }).catch(() => {});
  Object.keys(CHIME_SOURCES).forEach(getChimePlayer);
  Speech.getAvailableVoicesAsync()
    .then(voices => { cachedVoices = voices || []; })
    .catch(() => {});
}

/**
 * Backward compatibility alias
 */
export function warmUpAudio() {
  unlockAudio();
}

/**
 * Kept for API compatibility with the web build (no Web Audio context on native)
 */
export function getAudioContext() {
  return null;
}

/**
 * Instant soundbox chime ('tap' | 'coin' | 'cash' | 'success' | 'error')
 */
export function playChime(type = 'tap') {
  try {
    unlockAudio();
    const player = getChimePlayer(type);
    player.seekTo(0);
    player.play();
  } catch {}
}

export * from './voiceParser';

function pickVoice(lang) {
  const isEnglish = lang === 'en' || String(lang).startsWith('en');
  const voices = cachedVoices || [];
  const norm = (v) => String(v.language || '').toLowerCase().replace('_', '-');
  if (isEnglish) {
    const voice = voices.find(v => norm(v) === 'en-in') || voices.find(v => norm(v).startsWith('en'));
    return { language: voice?.language || 'en-IN', voice: voice?.identifier };
  }
  // Hindi, Santhali, Ho, Mundari -> use Hindi / Indian voice
  const voice = voices.find(v => norm(v).startsWith('hi')) ||
    voices.find(v => norm(v).endsWith('-in') && !norm(v).startsWith('en'));
  return { language: voice?.language || 'hi-IN', voice: voice?.identifier };
}

/**
 * Text-To-Speech with language-matched voice
 * Automatically synchronizes with current app language (hi, en, sat, ho, mun)
 */
export async function speak(text, options = {}) {
  const savedLang = localStore.getItem('sakhinidhi_lang');
  const lang = options.lang || savedLang || 'hi';
  const { rate = 1.0, onEnd } = options;

  if (!text) {
    if (onEnd) onEnd();
    return;
  }

  // 1. Sanitize text for multi-language safety
  const cleanText = sanitizeSpokenText(text, lang);
  if (!cleanText) {
    if (onEnd) onEnd();
    return;
  }

  // Stop any active microphone listening before speaking so the mic never records the phone's own speaker
  stopVoiceRecognition();
  unlockAudio();

  let finished = false;
  const cleanup = () => {
    if (finished) return;
    finished = true;
    if (onEnd) {
      try { onEnd(); } catch {}
    }
  };

  try {
    Speech.stop();
    const { language, voice } = pickVoice(lang);
    Speech.speak(cleanText, {
      language,
      voice,
      rate,
      pitch: 1.0,
      onDone: cleanup,
      onStopped: cleanup,
      onError: (e) => {
        console.warn('Speech notice:', e);
        cleanup();
      }
    });

    // Watchdog: if the engine never reports completion, unblock the UI
    const watchdogDuration = Math.max(3000, cleanText.length * 150);
    setTimeout(cleanup, watchdogDuration);
  } catch (err) {
    console.warn('Speech synthesis notice:', err);
    cleanup();
  }
}

/**
 * Spoken Amount Announcer (Paytm / Soundbox style)
 * e.g. speakAmount(100) -> plays 'cash' chime and announces "100 रुपये"
 */
export function speakAmount(amount, prefix = '') {
  playChime('cash');
  triggerHaptic('success');
  const num = Number(amount) || 0;
  const spoken = prefix ? `${prefix} ${num} रुपये` : `${num} रुपये`;
  speak(spoken);
}

/**
 * Stop any ongoing speech
 */
export function stopSpeaking() {
  try {
    Speech.stop();
  } catch {}
}

/**
 * Haptic feedback helper
 */
export function triggerHaptic(type = 'success') {
  try {
    if (type === 'success') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else if (type === 'error') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  } catch {}
}

let activeRecognition = null;

/**
 * Whether native speech recognition is available (false in Expo Go)
 */
export function isVoiceRecognitionAvailable() {
  try {
    return Boolean(SpeechRecognition && SpeechRecognition.isRecognitionAvailable());
  } catch {
    return false;
  }
}

/**
 * Safely stops and cleans up any active speech recognition session
 */
export function stopVoiceRecognition() {
  if (activeRecognition) {
    const session = activeRecognition;
    activeRecognition = null;
    session.cleanup();
    try {
      SpeechRecognition?.abort();
    } catch {}
    // Mirror the web 'end' event so listening UIs reset when another action cancels the mic
    if (!session.isCompleted()) session.onEnd?.();
  }
}

/**
 * Speech Recognition Wrapper (same callback contract as the web build)
 * onResult({ transcript, amount }), onError(message), onEnd()
 */
export function startVoiceRecognition({ onResult, onError, onEnd, lang = 'hi-IN' }) {
  if (!isVoiceRecognitionAvailable()) {
    if (onError) onError('Voice input needs the installed app build. Please use the keypad.');
    return null;
  }

  // 1. Immediately stop any active speech synthesis and previous recognition
  stopSpeaking();
  stopVoiceRecognition();

  let isCompleted = false;
  const subs = [];
  const session = {
    cleanup: () => {
      while (subs.length) {
        try { subs.pop().remove(); } catch {}
      }
    },
    abort: () => stopVoiceRecognition(),
    isCompleted: () => isCompleted,
    onEnd
  };
  activeRecognition = session;

  const finish = () => {
    if (activeRecognition === session) activeRecognition = null;
    session.cleanup();
  };

  subs.push(SpeechRecognition.addListener('result', (event) => {
    if (isCompleted || !event.isFinal) return;
    isCompleted = true;
    const transcript = event.results?.[0]?.transcript || '';
    stopVoiceRecognition();
    try {
      const parsedAmount = parseSpokenAmount(transcript);
      if (onResult) onResult({ transcript, amount: parsedAmount });
    } catch (err) {
      if (onError) onError(err.message);
    }
  }));

  subs.push(SpeechRecognition.addListener('error', (event) => {
    isCompleted = true;
    finish();
    // Benign events like user silence ('no-speech') or user cancel ('aborted') should not show scary errors
    if (event.error === 'no-speech' || event.error === 'aborted') {
      if (onEnd) onEnd();
      return;
    }
    console.warn('SpeechRecognition notice:', event.error, event.message);
    if (onError) onError(event.message || event.error || 'Mic error');
  }));

  subs.push(SpeechRecognition.addListener('end', () => {
    isCompleted = true;
    finish();
    if (onEnd) onEnd();
  }));

  SpeechRecognition.requestPermissionsAsync()
    .then((perm) => {
      if (activeRecognition !== session) return;
      if (!perm.granted) {
        finish();
        if (onError) onError('Microphone permission denied');
        return;
      }
      SpeechRecognition.start({
        lang,
        interimResults: false,
        maxAlternatives: 3,
        continuous: false
      });
    })
    .catch((err) => {
      finish();
      console.warn('Failed to start speech recognition:', err);
      if (onError) onError(err.message);
    });

  return session;
}
