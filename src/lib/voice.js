/**
 * SakhiNidhi High-Reliability Sound & Voice Engine
 * - Instant zero-latency Web Audio soundbox synthesizer (< 5ms)
 * - Auto-recovering AudioContext with mobile gesture unlock
 * - Fail-safe Text-To-Speech with synchronized playback & watchdog
 * - Spoken Amount Announcer (Soundbox style for transactions)
 * - Intelligent Voice Command Parser for Tribal SHG Accounting
 */

import audioService from './audioService';

let cachedVoices = [];
let audioCtx = null;
let activeUtterance = null;
let isAudioUnlocked = false;

/**
 * Universal Mobile AudioContext with Auto-Recovery
 */
export function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;

  try {
    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch (err) {
    console.warn('AudioContext notice:', err);
    return null;
  }
}

/**
 * Mobile Audio Hardware Unlock (Standard silent buffer technique)
 */
export function unlockAudio() {
  try {
    audioService.unlock();
  } catch {}
  if (isAudioUnlocked) return;
  try {
    const ctx = getAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
      isAudioUnlocked = true;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        cachedVoices = window.speechSynthesis.getVoices();
        window.speechSynthesis.resume();
      } catch {}
    }
  } catch (e) {
    console.warn('Unlock audio notice:', e);
  }
}

// Attach gesture unlock to common user interaction events
if (typeof window !== 'undefined') {
  const unlockEvents = ['touchstart', 'touchend', 'click', 'keydown', 'pointerdown'];
  const handleInteraction = () => {
    unlockAudio();
    if (isAudioUnlocked) {
      unlockEvents.forEach(evt => window.removeEventListener(evt, handleInteraction, { capture: true }));
    }
  };
  unlockEvents.forEach(evt => window.addEventListener(evt, handleInteraction, { capture: true, passive: true }));

  // Load voices asynchronously
  if ('speechSynthesis' in window) {
    try {
      cachedVoices = window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        try {
          cachedVoices = window.speechSynthesis.getVoices();
        } catch {}
      };
    } catch {}
  }
}

// Pre-render PCM WAV Data URIs for bulletproof, zero-latency mobile audio playback
function encodeWav(sampleRate, samples) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  // RIFF header
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return 'data:audio/wav;base64,' + btoa(binary);
}

export function generateChimes() {
  const rate = 22050;
  try {
    // 1. Tap (0.05s)
    const tapLen = Math.floor(rate * 0.05);
    const tapSamples = new Float32Array(tapLen);
    for (let i = 0; i < tapLen; i++) {
      const t = i / rate;
      const freq = 880 - (440 * (i / tapLen));
      tapSamples[i] = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 40) * 0.6;
    }

    // 2. Coin (0.28s - 1318 Hz bell)
    const coinLen = Math.floor(rate * 0.28);
    const coinSamples = new Float32Array(coinLen);
    for (let i = 0; i < coinLen; i++) {
      const t = i / rate;
      coinSamples[i] = (Math.sin(2 * Math.PI * 1318.5 * t) + 0.3 * Math.sin(2 * Math.PI * 2637 * t)) * Math.exp(-t * 12) * 0.7;
    }

    // 3. Cash / Payment Soundbox (0.42s - 4-tone chord C5, E5, G5, C6)
    const cashLen = Math.floor(rate * 0.42);
    const cashSamples = new Float32Array(cashLen);
    const freqs = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < cashLen; i++) {
      const t = i / rate;
      let sum = 0;
      freqs.forEach((f, idx) => {
        const toneStart = idx * 0.07;
        if (t >= toneStart) {
          const toneT = t - toneStart;
          sum += Math.sin(2 * Math.PI * f * toneT) * Math.exp(-toneT * 8);
        }
      });
      cashSamples[i] = sum * 0.35;
    }

    // 4. Success (0.32s - Rising arpeggio)
    const succLen = Math.floor(rate * 0.32);
    const succSamples = new Float32Array(succLen);
    const sFreqs = [440, 554.37, 659.25, 880];
    for (let i = 0; i < succLen; i++) {
      const t = i / rate;
      let sum = 0;
      sFreqs.forEach((f, idx) => {
        const toneStart = idx * 0.07;
        if (t >= toneStart) {
          const toneT = t - toneStart;
          sum += Math.sin(2 * Math.PI * f * toneT) * Math.exp(-toneT * 9);
        }
      });
      succSamples[i] = sum * 0.35;
    }

    // 5. Error (0.20s - warning buzz)
    const errLen = Math.floor(rate * 0.20);
    const errSamples = new Float32Array(errLen);
    for (let i = 0; i < errLen; i++) {
      const t = i / rate;
      errSamples[i] = (Math.sin(2 * Math.PI * 220 * t) > 0 ? 0.3 : -0.3) * Math.exp(-t * 6);
    }

    return {
      tap: encodeWav(rate, tapSamples),
      coin: encodeWav(rate, coinSamples),
      cash: encodeWav(rate, cashSamples),
      success: encodeWav(rate, succSamples),
      error: encodeWav(rate, errSamples)
    };
  } catch {
    return {};
  }
}

let cachedWavChimes = null;

export function getWavChimes() {
  if (!cachedWavChimes) {
    cachedWavChimes = generateChimes();
  }
  return cachedWavChimes;
}

export const wavChimes = new Proxy({}, {
  get(_target, prop) {
    return getWavChimes()[prop];
  },
  ownKeys() {
    return Reflect.ownKeys(getWavChimes());
  },
  getOwnPropertyDescriptor(_target, prop) {
    const chimes = getWavChimes();
    if (Object.prototype.hasOwnProperty.call(chimes, prop)) {
      return { enumerable: true, configurable: true, value: chimes[prop] };
    }
    return undefined;
  },
  has(_target, prop) {
    return prop in getWavChimes();
  }
});

/**
 * Instant Web Audio / HTML5 Soundbox Chime Player (< 5ms zero latency, 100% offline, loud & clear)
 * Plays reliably on every Android WebView and mobile browser
 */
export function playChime(type = 'tap') {
  try {
    audioService.play(type).catch(() => {});
  } catch {}
}

/**
 * Backward compatibility alias
 */
export function warmUpAudio() {
  unlockAudio();
}

/**
 * Normalizes Devanagari (०-९) and Ol Chiki (᱐-᱙) numerals to ASCII digits (0-9)
 */
function normalizeNumerals(str) {
  if (!str) return '';
  const numeralMap = {
    '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
    '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
    '᱐': '0', '᱑': '1', '᱒': '2', '᱓': '3', '᱔': '4',
    '᱕': '5', '᱖': '6', '᱗': '7', '᱘': '8', '᱙': '9'
  };
  return String(str).replace(/[०-९᱐-᱙]/g, d => numeralMap[d] || d);
}

/**
 * Parses spoken Hindi/English number words or phrases into integer amounts.
 */
export function parseSpokenAmount(spokenText) {
  if (!spokenText) return null;

  let raw = normalizeNumerals(String(spokenText)).toLowerCase().trim();

  // 1. Direct number check (e.g. "500", "1,500", "100.50", ".50", "100 rupees", "₹ 200")
  const cleaned = raw.replace(/(\d),(?=(?:\d{2,3},)*\d{3}\b)/g, '$1');
  const numMatch = cleaned.match(/(?:^|[\s₹])(\.\d+)|(\d+(?:\.\d+)?)/);
  if (numMatch) {
    const num = Number(numMatch[1] || numMatch[2]);
    if (!isNaN(num) && num > 0) return num;
  }

  // 2. Hindi & English words map
  const wordMap = {
    'shunya': 0, 'zero': 0, 'शून्य': 0,
    'ek': 1, 'one': 1, 'एक': 1,
    'do': 2, 'two': 2, 'दो': 2,
    'teen': 3, 'three': 3, 'तीन': 3,
    'chaar': 4, 'char': 4, 'four': 4, 'चार': 4,
    'paanch': 5, 'panch': 5, 'five': 5, 'पाँच': 5, 'पांच': 5,
    'chhe': 6, 'che': 6, 'six': 6, 'छह': 6, 'छ': 6,
    'saat': 7, 'seven': 7, 'सात': 7,
    'aath': 8, 'eight': 8, 'आठ': 8,
    'nau': 9, 'nine': 9, 'नौ': 9,
    'das': 10, 'ten': 10, 'दस': 10,
    'gyaarah': 11, 'eleven': 11, 'ग्यारह': 11,
    'baarah': 12, 'twelve': 12, 'बारह': 12,
    'terah': 13, 'thirteen': 13, 'तेरह': 13,
    'chaudah': 14, 'fourteen': 14, 'चौदह': 14,
    'pandrah': 15, 'fifteen': 15, 'पंद्रह': 15,
    'solah': 16, 'sixteen': 16, 'सोलह': 16,
    'satrah': 17, 'seventeen': 17, 'सत्रह': 17,
    'athaarah': 18, 'atharah': 18, 'eighteen': 18, 'अट्ठारह': 18,
    'unnees': 19, 'nineteen': 19, 'उन्नीस': 19,
    'bees': 20, 'twenty': 20, 'बीस': 20,
    'pachees': 25, 'pachis': 25, 'पच्चीस': 25,
    'tees': 30, 'thirty': 30, 'तीस': 30,
    'paithees': 35, 'paintis': 35, 'पैंतीस': 35,
    'chaalis': 40, 'chalis': 40, 'forty': 40, 'चालीस': 40,
    'pachaas': 50, 'pachas': 50, 'fifty': 50, 'पचास': 50,
    'saath': 60, 'sath': 60, 'sixty': 60, 'साठ': 60,
    'sattar': 70, 'seventy': 70, 'सत्तर': 70,
    'assi': 80, 'eighty': 80, 'अस्सी': 80,
    'nabbe': 90, 'ninety': 90, 'नब्बे': 90,
    'sau': 100, 'so': 100, 'hundred': 100, 'सौ': 100,
    'hazaar': 1000, 'hazar': 1000, 'thousand': 1000, 'हज़ार': 1000, 'हजार': 1000,
    'lakh': 100000, 'lac': 100000, 'लाख': 100000
  };

  // Colloquial compounds
  if (raw.includes('dedh sau') || raw.includes('derh sau') || raw.includes('डेढ़ सौ')) return 150;
  if (raw.includes('dhai sau') || raw.includes('ढाई सौ')) return 250;
  if (raw.includes('dedh hazaar') || raw.includes('डेढ़ हजार') || raw.includes('डेढ़ हज़ार')) return 1500;
  if (raw.includes('dhai hazaar') || raw.includes('ढाई हजार') || raw.includes('ढाई हज़ार')) return 2500;

  // Single exact word match (e.g. "sau", "सौ", "पचास")
  if (wordMap[raw] !== undefined) {
    return wordMap[raw];
  }

  let total = 0;
  const words = raw.split(/[\s,]+/);

  for (let i = 0; i < words.length; i++) {
    const w = words[i];

    if (w === 'sau' || w === 'so' || w === 'hundred' || w === 'सौ') {
      if (total === 0) total = 100;
      else total = total * 100;
    } else if (w === 'hazaar' || w === 'hazar' || w === 'thousand' || w === 'हज़ार' || w === 'हजार') {
      if (total === 0) total = 1000;
      else total = total * 1000;
    } else if (w === 'lakh' || w === 'lac' || w === 'लाख') {
      if (total === 0) total = 100000;
      else total = total * 100000;
    } else if (wordMap[w] !== undefined) {
      const nextW = words[i + 1];
      if (nextW === 'sau' || nextW === 'so' || nextW === 'hundred' || nextW === 'सौ') {
        total += wordMap[w] * 100;
        i++;
      } else if (nextW === 'hazaar' || nextW === 'hazar' || nextW === 'thousand' || nextW === 'हज़ार' || nextW === 'हजार') {
        total += wordMap[w] * 1000;
        i++;
      } else {
        total += wordMap[w];
      }
    }
  }

  return total > 0 ? total : null;
}

/**
 * Normalizes any Indian name (Devanagari or English) to a clean phonetic key
 * Allows robust cross-language matching: "सीता" <-> "Sita", "सुमित्रा" <-> "Sumitra",
 * "पार्वती" <-> "Parvati", "बिरबाहा" <-> "Birbaha", "मालती" <-> "Malati", etc.
 */
export function toPhoneticKey(name) {
  if (!name) return '';
  let str = String(name).trim();
  if (/[\u1C50-\u1C7F]/.test(str)) {
    str = olChikiToDevanagari(str);
  }
  str = str.toLowerCase();

  // 1. Transliterate Devanagari to Latin phonetics
  const devToLat = {
    'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
    'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
    'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
    'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
    'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
    'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
    'ष': 'sh', 'स': 's', 'ह': 'h', 'ड़': 'r', 'ढ़': 'rh',
    'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u',
    'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ँ': 'n', '्': '',
    'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u',
    'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ri'
  };

  str = str.split('').map(c => devToLat[c] !== undefined ? devToLat[c] : c).join('');

  // 2. Phonetic simplifications:
  str = str
    .replace(/[vw]/g, 'b')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/sh/g, 's')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/ch/g, 'c')
    .replace(/jh/g, 'j')
    .replace(/ph/g, 'p')
    .replace(/bh/g, 'b')
    .replace(/aa/g, 'a')
    .replace(/[^a-z0-9]/g, '');

  return str;
}

const KNOWN_TRIBAL_NAME_TRANSLITS = {
  'sita': ['सीता', 'sita'],
  'parvati': ['पार्वती', 'पारबती', 'parvati', 'parbati', 'parboti'],
  'malati': ['मालती', 'मालति', 'malti', 'malati'],
  'sumitra': ['सुमित्रा', 'सुमितरा', 'sumitra', 'sumi'],
  'birbaha': ['बिरबाहा', 'बीरबाहा', 'बिरबहा', 'birbaha'],
  'jasmani': ['जसमनी', 'jasmani', 'jasmi'],
  'sukurmani': ['सुकुरमनी', 'शुकुरमनी', 'sukurmani', 'shukurmani'],
  'salomi': ['सलोमी', 'salomi'],
  'champa': ['चंपा', 'चम्पा', 'champa'],
  'mani': ['मनी', 'मानी', 'mani'],
  'anita': ['अनिता', 'anita'],
  'sunita': ['सुनीता', 'sunita'],
  'geeta': ['गीता', 'geeta', 'gita']
};

/**
 * Intelligent Meeting Voice Command Parser
 * Recognizes attendance and saving amounts by member name across all 5 languages.
 * e.g. "सीता 100", "सुमित्रा 50", "पार्वती सौ", "Birbaha 200", "सब उपस्थित"
 */
export function parseMeetingVoiceCommand(spokenText, members = []) {
  if (!spokenText) return { type: 'UNKNOWN', raw: '' };

  const raw = normalizeNumerals(String(spokenText)).toLowerCase().trim();

  // 1. Navigation Commands
  if (raw.includes('अगला') || raw.includes('आगे') || /\bnext\b/i.test(raw) || raw.includes('ᱞᱟᱦᱟ')) {
    return { type: 'NEXT_STEP' };
  }
  if (raw.includes('पिछला') || raw.includes('पीछे') || /\bback\b/i.test(raw) || /\bprevious\b/i.test(raw) || raw.includes('ᱛᱟᱭᱚᱢ')) {
    return { type: 'PREV_STEP' };
  }
  if (raw.includes('मीटिंग पूरी') || raw.includes('मीटिंग समाप्त') || raw.includes('बैठक समाप्त') || /(?:^|[\s,।|.!?])लॉक(?:$|[\s,।|.!?])/.test(raw) || /\block\b/i.test(raw) || raw.includes('finish meeting')) {
    return { type: 'LOCK_MEETING' };
  }

  // 2. Attendance Commands: "All present" across languages
  if (
    raw.includes('सब उपस्थित') || raw.includes('सभी उपस्थित') ||
    raw.includes('सब हाजिर') || raw.includes('सभी हाज़िर') ||
    raw.includes('all present') || raw.includes('sab present') ||
    raw.includes('ᱡᱚᱛᱚ ᱦᱟᱡᱤᱨ') || raw.includes('सोबेन मेनाको') || raw.includes('सोबेन मेनाकोवा')
  ) {
    return {
      type: 'ALL_PRESENT',
      spokenFeedback: 'सभी सदस्य उपस्थित दर्ज किए गए।'
    };
  }

  // 3. Match Member Name against member roster
  let matchedMember = null;
  let matchedToken = '';

  const words = raw.split(/[\s,]+/);

  for (const m of members) {
    const fullName = (m.name || '').trim();
    const firstName = fullName.split(/\s+/)[0] || fullName;
    const lowerFirst = firstName.toLowerCase();
    const memberKey = toPhoneticKey(firstName);

    // 3a. Known transliterations dictionary match (instant exact check)
    const variants = KNOWN_TRIBAL_NAME_TRANSLITS[lowerFirst] || [lowerFirst, fullName.toLowerCase()];
    const foundDirect = variants.find(v => raw.includes(v.toLowerCase()));
    if (foundDirect) {
      matchedMember = m;
      matchedToken = foundDirect;
      break;
    }

    // 3b. Phonetic word match (handles any custom or tribal name)
    for (const w of words) {
      const wKey = toPhoneticKey(w);
      if (wKey && memberKey) {
        // Match exact phonetic key or vowel-stripped skeleton (e.g. prbt == prbt)
        const skel1 = memberKey.replace(/[aeiou]/g, '');
        const skel2 = wKey.replace(/[aeiou]/g, '');
        if (wKey === memberKey || (skel1 && skel1.length >= 3 && skel1 === skel2)) {
          matchedMember = m;
          matchedToken = w;
          break;
        }
      }
    }
    if (matchedMember) break;
  }

  // 4. If a member matched:
  if (matchedMember) {
    // Check for explicit attendance toggles for this member
    if (raw.includes('अनुपस्थित') || raw.includes('गैरहाजिर') || /\babsent\b/i.test(raw) || /\bnahi\b/i.test(raw) || raw.includes('ᱵᱟᱹᱱᱩᱜ') || raw.includes('बानू')) {
      return {
        type: 'MEMBER_ATTENDANCE',
        member: matchedMember,
        status: 'absent',
        spokenFeedback: `${matchedMember.name} अनुपस्थित दर्ज हुई।`
      };
    }
    if (raw.includes('उपस्थित') || raw.includes('हाजिर') || raw.includes('हाज़िर') || /\bpresent\b/i.test(raw) || raw.includes('ᱢᱮᱱᱟᱭᱟ') || raw.includes('मेना')) {
      return {
        type: 'MEMBER_ATTENDANCE',
        member: matchedMember,
        status: 'present',
        spokenFeedback: `${matchedMember.name} उपस्थित दर्ज हुई।`
      };
    }

    // Extract amount: isolate remaining text after removing member name token
    const remainingText = matchedToken ? raw.replace(matchedToken, '').trim() : raw;
    const amount = parseSpokenAmount(remainingText) || parseSpokenAmount(raw);

    if (amount) {
      return {
        type: 'RECORD_SAVING',
        member: matchedMember,
        amount,
        spokenFeedback: `${matchedMember.name} की बचत ${amount} रुपये दर्ज हो गई।`
      };
    }
  }

  // 5. Standalone amount (e.g. "100", "पचास", "दो सौ रुपये")
  const loneAmount = parseSpokenAmount(raw);
  if (loneAmount) {
    return {
      type: 'AMOUNT_ONLY',
      amount: loneAmount,
      spokenFeedback: `${loneAmount} रुपये`
    };
  }

  return { type: 'UNKNOWN', raw };
}

/**
 * Global App Voice Command Parser
 * Supports:
 * - Meeting/Member commands (ALL_PRESENT, MEMBER_ATTENDANCE, NEXT_STEP, PREV_STEP, LOCK_MEETING, RECORD_SAVING)
 * - Dialog Confirmations (CONFIRM, CANCEL)
 * - Quick-Add Money / Savings (ADD_MONEY)
 * - Screen Navigation (NAVIGATE -> home | meeting | loans | ckyc | reports | bank)
 * - Standalone amounts (AMOUNT_ONLY)
 */
export function parseAppVoiceCommand(spokenText, members = []) {
  if (!spokenText || !String(spokenText).trim()) {
    return { type: 'UNKNOWN', raw: '' };
  }

  const raw = normalizeNumerals(String(spokenText)).toLowerCase().trim();

  // 1. Meeting / member-specific intents first
  const meetingCmd = parseMeetingVoiceCommand(spokenText, members);
  if (
    meetingCmd.type === 'ALL_PRESENT' ||
    meetingCmd.type === 'MEMBER_ATTENDANCE' ||
    meetingCmd.type === 'NEXT_STEP' ||
    meetingCmd.type === 'PREV_STEP' ||
    meetingCmd.type === 'LOCK_MEETING' ||
    meetingCmd.type === 'RECORD_SAVING'
  ) {
    return meetingCmd;
  }

  // 2. Transaction / Dialog Confirmations (CONFIRM / CANCEL)
  const tokens = raw.split(/[\s,।|.!?]+/).filter(Boolean);
  const cancelPhrases = ['रद्द करें', 'बंद करो', 'रद्द करो'];
  const cancelTokens = new Set(['नहीं', 'रद्द', 'cancel', 'no', 'abort', 'बानू', 'बातिल']);
  if (cancelPhrases.some(p => raw.includes(p)) || tokens.some(t => cancelTokens.has(t))) {
    return {
      type: 'CANCEL',
      raw,
      spokenFeedback: 'रद्द किया गया'
    };
  }

  const confirmPhrases = ['ठीक है', 'सही है', 'पक्का करें'];
  const confirmTokens = new Set(['हाँ', 'हां', 'पक्का', 'confirm', 'yes', 'ok', 'okay', 'सती', 'हें']);
  if (confirmPhrases.some(p => raw.includes(p)) || tokens.some(t => confirmTokens.has(t))) {
    return {
      type: 'CONFIRM',
      raw,
      spokenFeedback: 'पुष्टि की गई'
    };
  }

  // 3. Add Money / Quick Savings (without matched member)
  const hasAddMoneyKeyword = /(जोड़|जमा|बचत|पैसे|रुपये|रुपए|\badd\b|\bdeposit\b|\bsave\b|\bsaving\b|\bsavings\b|\bmoney\b)/i.test(raw);
  const hasNavVerb = /(खोल|जाओ|दिखाओ|\bopen\b|\bgo\b|\bshow\b|\bpage\b|\btab\b|नेल|झीज|ᱡᱷᱤᱡ)/i.test(raw);
  const extractedAmount = parseSpokenAmount(raw);
  const explicitAddPhrase =
    raw.includes('add money') ||
    raw.includes('add saving') ||
    raw.includes('पैसे जोड़') ||
    raw.includes('बचत जोड़') ||
    raw.includes('बचत दर्ज') ||
    raw.includes('जमा कर');

  if (hasAddMoneyKeyword && ((extractedAmount && extractedAmount > 0) || (explicitAddPhrase && !hasNavVerb))) {
    return {
      type: 'ADD_MONEY',
      amount: extractedAmount || null,
      member: null,
      raw,
      spokenFeedback: extractedAmount ? `₹${extractedAmount} बचत जोड़ने के लिए तैयार` : 'बचत राशि दर्ज करें'
    };
  }

  // 4. Screen Navigation across 5 languages
  if ((raw.includes('बैंक') || /\bbank\b/.test(raw)) && !raw.includes('पासबुक') && !raw.includes('passbook')) {
    return { type: 'NAVIGATE', target: 'bank', raw, spokenFeedback: 'बैंक डैशबोर्ड खोल रहे हैं' };
  }

  if (
    raw.includes('ckyc') || raw.includes('kyc') ||
    raw.includes('केवाईसी') || raw.includes('सीकेवाईसी') ||
    raw.includes('सदस्य') || /\bmembers?\b/.test(raw) ||
    raw.includes('आधार') || raw.includes('पैन') ||
    raw.includes('दस्तावेज') || raw.includes('दस्तावेज़') ||
    raw.includes('सोहेद') || raw.includes('ᱥᱚᱦᱮᱫ')
  ) {
    return { type: 'NAVIGATE', target: 'ckyc', raw, spokenFeedback: 'सदस्य CKYC खोल रहे हैं' };
  }

  if (
    /\bloans?\b/.test(raw) || raw.includes('ऋण') || raw.includes('कर्ज') ||
    /(?:^|[\s,।|.!?])लोन(?:$|[\s,।|.!?])/.test(raw) || raw.includes('किस्त') || raw.includes('किश्त') ||
    /\bemi\b/.test(raw) || /(?:^|[\s,।|.!?])रिण(?:$|[\s,।|.!?])/.test(raw) || raw.includes('ᱨᱤᱬ')
  ) {
    return { type: 'NAVIGATE', target: 'loans', raw, spokenFeedback: 'ऋण खाता खोल रहे हैं' };
  }

  if (
    /\breports?\b/.test(raw) || raw.includes('रिपोर्ट') ||
    raw.includes('पासबुक') || raw.includes('passbook') ||
    raw.includes('हिसाब') || raw.includes('खाता') ||
    raw.includes('स्कोर') || /\bscore\b/.test(raw) || raw.includes('रजिस्टर')
  ) {
    return { type: 'NAVIGATE', target: 'reports', raw, spokenFeedback: 'रिपोर्ट और पासबुक खोल रहे हैं' };
  }

  if (
    /\bmeeting\b/.test(raw) || raw.includes('मीटिंग') || raw.includes('बैठक') ||
    raw.includes('मितिंग') || raw.includes('दुपड़ुब') || raw.includes('ᱫᱩᱯᱲᱩᱵ') ||
    raw.includes('बचत') || /\bsavings?\b/.test(raw) ||
    raw.includes('हाजिरी') || /\battendance\b/.test(raw)
  ) {
    const isSavingsStep = raw.includes('बचत') || /\bsavings?\b/.test(raw);
    return {
      type: 'NAVIGATE',
      target: 'meeting',
      ...(isSavingsStep ? { step: 2 } : {}),
      raw,
      spokenFeedback: isSavingsStep ? 'साप्ताहिक बचत खोल रहे हैं' : 'साप्ताहिक बैठक खोल रहे हैं'
    };
  }

  if (
    /\bhome\b/.test(raw) || raw.includes('होम') || /(?:^|[\s,।|.!?])घर(?:$|[\s,।|.!?])/.test(raw) ||
    raw.includes('मुख्य') || /\bdashboard\b/.test(raw) || raw.includes('डैशबोर्ड') ||
    raw.includes('ओड़ाः') || raw.includes('ᱳᱲᱟᱜ')
  ) {
    return { type: 'NAVIGATE', target: 'home', raw, spokenFeedback: 'होम स्क्रीन खोल रहे हैं' };
  }

  // 5. Fallback to standalone amount or UNKNOWN
  if (meetingCmd.type === 'AMOUNT_ONLY') {
    return meetingCmd;
  }

  return { type: 'UNKNOWN', raw };
}

/**
 * Translates Santhali Ol Chiki script (U+1C50 to U+1C7F) into natural phonetic Devanagari.
 * Standard Indian Android/iOS TTS engines do not have native Ol Chiki font rasterizers and glitch.
 * This conversion combines consonants, matras, aspirates (oh), and digits so standard Indian
 * voice engines pronounce authentic Santhali words clearly and fluently.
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

    if (c === 'ᱷ') { // Aspirator modifier (oh)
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

    if (c === 'ᱸ') {
      result += 'ं';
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

  return result;
}

/**
 * Sanitizes and adapts text for Text-to-Speech across multiple languages.
 */
export function sanitizeSpokenText(text, _lang = 'hi') {
  if (!text) return '';
  let str = String(text);

  // Transliterate Ol Chiki if present so Indian TTS pronounces it naturally
  if (/[\u1C50-\u1C7F]/.test(str)) {
    str = olChikiToDevanagari(str);
  }

  // Remove markdown formatting and raw symbols
  str = str.replace(/[*_#`~>]/g, ' ').replace(/\s+/g, ' ').trim();

  return str;
}

/**
 * Returns the BCP-47 speech recognition / TTS locale for any app language code.
 */
export function getSpeechRecognitionLang(lang = 'hi') {
  const code = String(lang || 'hi').trim().toLowerCase();
  if (code === 'en' || code.startsWith('en-') || code.startsWith('en_')) {
    return 'en-IN';
  }
  // hi, sat, ho, unr, mun -> Indian Hindi speech engine
  return 'hi-IN';
}

/**
 * High-Reliability Text-To-Speech with Dynamic Multi-Language Selection
 * Automatically synchronizes with current app language (hi, en, sat, ho, unr, mun)
 */
export async function speak(text, options = {}) {
  const savedLang = typeof localStorage !== 'undefined' ? localStorage.getItem('sakhinidhi_lang') : null;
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

  // Ensure AudioContext is warm
  unlockAudio();

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    if (onEnd) onEnd();
    return;
  }

  try {
    // Cancel any previous speech
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.resume();
    } catch {}

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.rate = rate;
    utterance.pitch = 1.0;

    // Retain global reference so Android WebView GC doesn't abort speech mid-sentence
    activeUtterance = utterance;

    // Find best available matching voice
    let voices = cachedVoices.length > 0 ? cachedVoices : window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) {
      try {
        cachedVoices = window.speechSynthesis.getVoices();
        voices = cachedVoices;
      } catch {}
    }

    const isEnglish = lang === 'en' || String(lang).startsWith('en');
    let selectedVoice = null;
    let targetLang = isEnglish ? 'en-IN' : 'hi-IN';

    if (voices && voices.length > 0) {
      if (isEnglish) {
        // Look specifically for English voices
        const enIn = voices.find(v => {
          const l = v.lang.toLowerCase().replace('_', '-');
          return l === 'en-in';
        });
        const anyEn = voices.find(v => v.lang.toLowerCase().startsWith('en'));
        selectedVoice = enIn || anyEn || null;
        if (selectedVoice) targetLang = selectedVoice.lang;
      } else {
        // Hindi, Santhali, Ho, Mundari (unr/mun) -> use Hindi / Indian voice
        const hiVoice = voices.find(v => v.lang.toLowerCase().startsWith('hi'));
        const inVoice = voices.find(v => {
          const l = v.lang.toLowerCase();
          return l.includes('in') && !l.startsWith('en');
        });
        selectedVoice = hiVoice || inVoice || voices.find(v => v.default) || voices[0];
        if (selectedVoice) targetLang = selectedVoice.lang;
      }
    }

    utterance.lang = targetLang;
    if (selectedVoice) {
      // Only assign real SpeechSynthesisVoice instances. In some environments
      // (e.g. headless/test mocks) getVoices() returns plain objects, and
      // assigning them throws a TypeError that would abort speech entirely.
      try {
        if (typeof SpeechSynthesisVoice === 'undefined' || selectedVoice instanceof SpeechSynthesisVoice) {
          utterance.voice = selectedVoice;
        }
      } catch {
        // Keep the lang-only fallback; native engine will pick a matching voice
      }
    }

    let finished = false;
    const cleanup = () => {
      if (finished) return;
      finished = true;
      activeUtterance = null;
      if (onEnd) {
        try { onEnd(); } catch {}
      }
    };

    utterance.onend = cleanup;
    utterance.onerror = (e) => {
      console.warn('SpeechSynthesis notice:', e);
      cleanup();
    };

    // Watchdog timer: on Android WebView, if onend never fires, ensure UI is unblocked
    const watchdogDuration = Math.max(3000, cleanText.length * 150);
    setTimeout(() => {
      if (!finished) {
        cleanup();
      }
    }, watchdogDuration);

    // Call synchronously inside user gesture call stack
    window.speechSynthesis.speak(utterance);
  } catch (err) {
    console.warn('Speech synthesis notice:', err);
    activeUtterance = null;
    if (onEnd) onEnd();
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
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      if (activeUtterance) {
        activeUtterance = null;
      }
      window.speechSynthesis.cancel();
    } catch {}
  }
}

/**
 * Haptic feedback helper
 */
export function triggerHaptic(type = 'success') {
  if (typeof window !== 'undefined' && 'navigator' in window && navigator.vibrate) {
    try {
      if (type === 'success') {
        navigator.vibrate([60, 40, 80]);
      } else if (type === 'error') {
        navigator.vibrate([150, 60, 150]);
      } else {
        navigator.vibrate(30);
      }
    } catch {}
  }
}

let activeRecognition = null;

/**
 * Safely stops and cleans up any active speech recognition session
 */
export function stopVoiceRecognition() {
  if (activeRecognition) {
    try {
      activeRecognition.abort();
    } catch {}
    activeRecognition = null;
  }
}

/**
 * Robust Speech Recognition Wrapper
 * Prevents audio corruption by stopping ongoing TTS before starting the microphone,
 * handling Android WebView permissions, and safely cleaning up on completion.
 */
export function startVoiceRecognition({ onResult, onError, onEnd, lang = 'hi-IN' }) {
  if (typeof window === 'undefined') return null;
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    if (onError) onError('Speech recognition not supported in this browser. Please use the keypad.');
    return null;
  }

  // 1. Immediately stop any active speech synthesis and previous recognition
  stopSpeaking();
  stopVoiceRecognition();

  try {
    const recognition = new SpeechRecognition();
    recognition.lang = String(lang || '').includes('-') ? lang : getSpeechRecognitionLang(lang);
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 3;

    activeRecognition = recognition;

    let isCompleted = false;

    recognition.onresult = (event) => {
      if (isCompleted) return;
      isCompleted = true;

      // Immediately abort and release the microphone hardware so no speaker audio leaks into mic
      stopVoiceRecognition();

      try {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        const parsedAmount = parseSpokenAmount(transcript);
        if (onResult) {
          onResult({ transcript, amount: parsedAmount });
        }
      } catch (err) {
        if (onError) onError(err.message);
      }
    };

    recognition.onerror = (err) => {
      isCompleted = true;
      activeRecognition = null;
      // Benign events like user silence ('no-speech') or user cancel ('aborted') should not show scary errors
      if (err.error === 'no-speech' || err.error === 'aborted') {
        if (onEnd) onEnd();
        return;
      }
      console.warn('SpeechRecognition notice:', err.error);
      if (onError) onError(err.error || 'Mic error');
    };

    recognition.onend = () => {
      isCompleted = true;
      activeRecognition = null;
      if (onEnd) onEnd();
    };

    recognition.start();
    return recognition;
  } catch (err) {
    activeRecognition = null;
    console.warn('Failed to start speech recognition:', err);
    if (onError) onError(err.message);
    return null;
  }
}

