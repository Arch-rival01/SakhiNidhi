import * as Haptics from 'expo-haptics';
import { play as playAudio } from './audio';
import {
  olChikiToDevanagari,
  sanitizeSpokenText,
  getTtsLocaleForLanguage,
  speakText,
  stopSpeaking
} from './permissions';

export { olChikiToDevanagari, sanitizeSpokenText };

/**
 * Normalizes Devanagari (०-९) and Ol Chiki (᱐-᱙) numerals to ASCII digits (0-9).
 */
export function normalizeNumerals(str) {
  if (!str) return '';
  const numeralMap = {
    '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
    '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
    '᱐': '0', '᱑': '1', '᱒': '2', '᱓': '3', '᱔': '4',
    '᱕': '5', '᱖': '6', '᱗': '7', '᱘': '8', '᱙': '9'
  };
  return String(str).replace(/[०-९᱐-᱙]/g, (d) => numeralMap[d] || d);
}

/**
 * Parses spoken Hindi, English, Santali, Ho, and Mundari number words or numerals into integer amounts.
 */
export function parseSpokenAmount(spokenText) {
  if (!spokenText) return null;

  const raw = normalizeNumerals(String(spokenText)).toLowerCase().trim();
  const compactDigits = raw.replace(/(\d),(\d)/g, '$1$2');

  // Reject negative numbers and negative phrasing ("-500", "-५०० रुपये", "minus 500")
  if (
    /^-\s*/.test(compactDigits) ||
    /(?:^|[\s₹,(])-\s*\d/.test(compactDigits) ||
    /(?:^|\s)(?:minus|negative|माइनस)(?:\s|$)/i.test(raw)
  ) {
    return null;
  }

  // 1. Direct digits (supports "500", "10,000", "₹ 200", "५००", "᱕᱐᱐")
  const directMatch = compactDigits.match(/\d+/);
  if (directMatch) {
    const num = parseInt(directMatch[0], 10);
    return !isNaN(num) && num > 0 ? num : null;
  }

  // 2. Colloquial Hindi compounds
  if (raw.includes('dedh sau') || raw.includes('derh sau') || raw.includes('डेढ़ सौ')) return 150;
  if (raw.includes('dhai sau') || raw.includes('ढाई सौ')) return 250;
  if (raw.includes('dedh hazaar') || raw.includes('डेढ़ हजार') || raw.includes('डेढ़ हज़ार')) return 1500;
  if (raw.includes('dhai hazaar') || raw.includes('ढाई हजार') || raw.includes('ढाई हज़ार')) return 2500;

  // 3. Multi-language number word dictionary (Hindi, English, Santali, Ho, Mundari)
  const wordMap = {
    'shunya': 0, 'zero': 0, 'शून्य': 0,
    'ek': 1, 'one': 1, 'एक': 1, 'mid': 1, 'मिद': 1, 'मियद': 1, 'miyod': 1, 'mīd': 1, 'ᱢᱤᱫ': 1,
    'do': 2, 'two': 2, 'दो': 2, 'bar': 2, 'बार': 2, 'बार्': 2, 'ᱵᱟᱨ': 2,
    'teen': 3, 'three': 3, 'तीन': 3, 'ape': 3, 'अपे': 3, 'ᱟᱯᱮ': 3,
    'chaar': 4, 'char': 4, 'four': 4, 'चार': 4, 'upun': 4, 'उपुन': 4, 'ᱩᱯᱩᱱ': 4,
    'paanch': 5, 'panch': 5, 'five': 5, 'पाँच': 5, 'पांच': 5, 'mone': 5, 'मोड़े': 5, 'ᱢᱚᱬᱮ': 5,
    'chhe': 6, 'che': 6, 'six': 6, 'छह': 6, 'छ': 6, 'turui': 6, 'तुरुई': 6, 'ᱛᱩᱨᱩᱭ': 6,
    'saat': 7, 'seven': 7, 'सात': 7, 'eae': 7, 'एयाय': 7, 'ᱮᱭᱟᱭ': 7,
    'aath': 8, 'eight': 8, 'आठ': 8, 'iral': 8, 'इराल': 8, 'ᱤᱨᱟᱹᱞ': 8,
    'nau': 9, 'nine': 9, 'नौ': 9, 'are': 9, 'आरे': 9, 'ᱟᱨᱮ': 9,
    'das': 10, 'ten': 10, 'दस': 10, 'gel': 10, 'गेल': 10, 'ᱜᱮᱞ': 10,
    'gyaarah': 11, 'eleven': 11, 'ग्यारह': 11,
    'baarah': 12, 'twelve': 12, 'बारह': 12,
    'terah': 13, 'thirteen': 13, 'तेरह': 13,
    'chaudah': 14, 'fourteen': 14, 'चौदह': 14,
    'pandrah': 15, 'fifteen': 15, 'पंद्रह': 15,
    'solah': 16, 'sixteen': 16, 'सोलह': 16,
    'satrah': 17, 'seventeen': 17, 'सत्रह': 17,
    'athaarah': 18, 'atharah': 18, 'eighteen': 18, 'अट्ठारह': 18,
    'unnees': 19, 'nineteen': 19, 'उन्नीस': 19,
    'bees': 20, 'twenty': 20, 'बीस': 20, 'hisi': 20, 'हिसी': 20, 'ᱤᱥᱤ': 20,
    'pachees': 25, 'pachis': 25, 'पच्चीस': 25,
    'tees': 30, 'thirty': 30, 'तीस': 30,
    'paithees': 35, 'paintis': 35, 'पैंतीस': 35,
    'chaalis': 40, 'chalis': 40, 'forty': 40, 'चालीस': 40,
    'pachaas': 50, 'pachas': 50, 'fifty': 50, 'पचास': 50,
    'saath': 60, 'sath': 60, 'sixty': 60, 'साठ': 60,
    'sattar': 70, 'seventy': 70, 'सत्तर': 70,
    'assi': 80, 'eighty': 80, 'अस्सी': 80,
    'nabbe': 90, 'ninety': 90, 'नब्बे': 90,
    'sau': 100, 'so': 100, 'hundred': 100, 'सौ': 100, 'saay': 100, 'साय': 100, 'ᱥᱟᱭ': 100,
    'hazaar': 1000, 'hazar': 1000, 'hajar': 1000, 'thousand': 1000, 'हज़ार': 1000, 'हजार': 1000, 'ᱦᱟᱡᱟᱨ': 1000,
    'lakh': 100000, 'lac': 100000, 'लाख': 100000
  };

  if (wordMap[raw] !== undefined) {
    return wordMap[raw] > 0 ? wordMap[raw] : null;
  }

  const isHundredWord = (w) => w === 'sau' || w === 'so' || w === 'hundred' || w === 'सौ' || w === 'saay' || w === 'साय' || w === 'ᱥᱟᱭ';
  const isThousandWord = (w) => w === 'hazaar' || w === 'hazar' || w === 'hajar' || w === 'thousand' || w === 'हज़ार' || w === 'हजार' || w === 'ᱦᱟᱡᱟᱨ';
  const isLakhWord = (w) => w === 'lakh' || w === 'lac' || w === 'लाख';

  let total = 0;
  const words = raw.split(/[\s,]+/).filter(Boolean);

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (isHundredWord(w)) {
      total = total === 0 ? 100 : total * 100;
    } else if (isThousandWord(w)) {
      total = total === 0 ? 1000 : total * 1000;
    } else if (isLakhWord(w)) {
      total = total === 0 ? 100000 : total * 100000;
    } else if (wordMap[w] !== undefined) {
      const nextW = words[i + 1];
      if (isHundredWord(nextW)) {
        total += wordMap[w] * 100;
        i++;
      } else if (isThousandWord(nextW)) {
        total += wordMap[w] * 1000;
        i++;
      } else if (isLakhWord(nextW)) {
        total += wordMap[w] * 100000;
        i++;
      } else {
        total += wordMap[w];
      }
    }
  }

  return total > 0 ? total : null;
}

/**
 * Normalizes Devanagari, Ol Chiki, or Latin names to a clean phonetic comparison key.
 */
export function toPhoneticKey(name) {
  if (!name) return '';
  let str = String(name).trim();
  if (/[\u1C50-\u1C7F]/.test(str)) {
    str = olChikiToDevanagari(str);
  }
  str = str.toLowerCase();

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

  str = str.split('').map((c) => (devToLat[c] !== undefined ? devToLat[c] : c)).join('');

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
  'sita': ['सीता', 'सीता', 'ᱥᱤᱛᱟ', 'sita'],
  'parvati': ['पार्वती', 'पारबती', 'ᱯᱟᱨᱵᱚᱛᱤ', 'parvati', 'parbati', 'parboti'],
  'sunita': ['सुनीता', 'ᱥᱩᱱᱤᱛᱟ', 'sunita'],
  'bahamuni': ['बहामुनी', 'बहामनी', 'bahamuni', 'bahamani'],
  'maloti': ['मालोती', 'मालती', 'मालति', 'maloti', 'malati', 'malti'],
  'sumitra': ['सुमित्रा', 'सुमितरा', 'sumitra', 'sumi'],
  'anjali': ['अंजली', 'अंजलि', 'anjali'],
  'meena': ['मीना', 'mina', 'meena'],
  'aarti': ['आरती', 'aarti', 'arti'],
  'rita': ['रीता', 'rita', 'reeta'],
  'birbaha': ['बिरबाहा', 'बीरबाहा', 'बिरबहा', 'birbaha'],
  'jasmani': ['जसमनी', 'jasmani', 'jasmi'],
  'sukurmani': ['सुकुरमनी', 'शुकुरमनी', 'sukurmani', 'shukurmani'],
  'salomi': ['सलोमी', 'salomi'],
  'champa': ['चंपा', 'चम्पा', 'champa'],
  'mani': ['मनी', 'मानी', 'mani'],
  'anita': ['अनिता', 'anita'],
  'geeta': ['गीता', 'geeta', 'gita'],
  'soren': ['सोरेन', 'ᱥᱳᱨᱮᱱ', 'soren'],
  'murmu': ['मुर्मू', 'मुरमू', 'ᱢᱩᱨᱢᱩ', 'murmu'],
  'hansda': ['हांसदा', 'हंसदा', 'ᱦᱟᱸᱥᱫᱟ', 'hansda'],
  'baske': ['बास्के', 'baske'],
  'tudu': ['टुडू', 'tudu'],
  'kisku': ['किस्कू', 'kisku'],
  'hembram': ['हेंब्रम', 'hembram'],
  'marandi': ['मरांडी', 'marandi'],
  'besra': ['बेसरा', 'besra'],
  'chaude': ['चौड़े', 'chaude']
};

function findVariantsForToken(token) {
  const key = toPhoneticKey(token);
  const direct = KNOWN_TRIBAL_NAME_TRANSLITS[token.toLowerCase()];
  if (direct) return direct;
  for (const [, list] of Object.entries(KNOWN_TRIBAL_NAME_TRANSLITS)) {
    if (list.some((v) => toPhoneticKey(v) === key)) {
      return list;
    }
  }
  return [token.toLowerCase()];
}

function tokenMatchesWord(memberToken, inputWords, rawLower) {
  const mKey = toPhoneticKey(memberToken);
  if (!mKey) return null;

  const variants = findVariantsForToken(memberToken);
  const directVariant = variants.find((v) => {
    const vl = v.toLowerCase();
    return inputWords.includes(vl) || rawLower.includes(vl);
  });
  if (directVariant) return directVariant;

  for (const w of inputWords) {
    const wKey = toPhoneticKey(w);
    if (!wKey) continue;
    const skel1 = mKey.replace(/[aeiou]/g, '');
    const skel2 = wKey.replace(/[aeiou]/g, '');
    if (wKey === mKey || (skel1.length >= 3 && skel1 === skel2)) {
      return w;
    }
  }
  return null;
}

function matchMemberInTranscript(rawLower, members) {
  if (!Array.isArray(members) || members.length === 0) return { member: null, matchedTokens: [] };

  const words = rawLower.split(/[\s,।|.!?]+/).filter(Boolean);
  let best = { score: 0, member: null, matchedTokens: [] };

  for (const m of members) {
    const fullName = String(m?.name || '').trim();
    if (!fullName) continue;
    const nameTokens = fullName.split(/\s+/).filter(Boolean);
    const fullKey = toPhoneticKey(fullName);
    const rawKey = toPhoneticKey(rawLower);

    // Full name exact substring match
    if (rawLower.includes(fullName.toLowerCase()) || (fullKey.length >= 5 && rawKey.includes(fullKey))) {
      const score = 100 + fullName.length;
      if (score > best.score) {
        best = { score, member: m, matchedTokens: nameTokens };
      }
      continue;
    }

    // Multi-token match (e.g., first name + surname in Devanagari/Ol Chiki/Latin)
    let tokenHits = 0;
    const matched = [];
    for (let i = 0; i < nameTokens.length; i++) {
      const hit = tokenMatchesWord(nameTokens[i], words, rawLower);
      if (hit) {
        tokenHits += (i === 0 ? 2 : 3);
        matched.push(hit);
      }
    }

    if (tokenHits > best.score) {
      best = { score: tokenHits, member: m, matchedTokens: matched };
    }
  }

  return best.score > 0 ? { member: best.member, matchedTokens: best.matchedTokens } : { member: null, matchedTokens: [] };
}

/**
 * Intelligent Meeting Voice Command Parser
 * Recognizes attendance, navigation, lock, and custom per-member saving amounts across all 5 languages.
 */
export function parseMeetingVoiceCommand(spokenText, members = []) {
  if (!spokenText) return { type: 'UNKNOWN', raw: '' };

  const raw = normalizeNumerals(String(spokenText)).toLowerCase().trim();

  // 1. Meeting step & lock commands
  if (raw.includes('अगला') || raw.includes('आगे') || raw.includes('next step') || raw === 'next' || raw.includes('माड़ांग') || raw.includes('ᱞᱟᱦᱟ')) {
    return { type: 'NEXT_STEP', raw };
  }
  if (raw.includes('पिछला') || raw.includes('पीछे') || raw.includes('previous') || raw === 'back' || raw.includes('तायोम') || raw.includes('ᱛᱟᱭᱚᱢ')) {
    return { type: 'PREV_STEP', raw };
  }
  if (
    raw.includes('मीटिंग पूरी') || raw.includes('मीटिंग समाप्त') ||
    raw.includes('बैठक समाप्त') || raw.includes('बैठक लॉक') ||
    raw.includes('लॉक') || raw.includes('lock meeting') ||
    raw.includes('finish meeting') || raw.includes('ᱫᱩᱯᱲᱩᱵ ᱞᱚᱠ')
  ) {
    return { type: 'LOCK_MEETING', raw };
  }

  // 2. "All present" across 5 languages
  if (
    raw.includes('सब उपस्थित') || raw.includes('सभी उपस्थित') ||
    raw.includes('सब हाजिर') || raw.includes('सभी हाज़िर') ||
    raw.includes('all present') || raw.includes('sab present') ||
    raw.includes('ᱡᱚᱛᱚ ᱦᱟᱡᱤᱨ') || raw.includes('सोबेन मेनाको') || raw.includes('सोबेन मेनाकोवा')
  ) {
    return {
      type: 'ALL_PRESENT',
      raw,
      spokenFeedback: 'सभी सदस्य उपस्थित दर्ज किए गए।'
    };
  }

  // 2b. "Set savings amount for ALL present members" across all 5 languages
  const hasAllKeyword = /(\ball\b|\beveryone\b|\beverybody\b|\beach\b|sabko|sabhi|sab\b|सभी|सबको|सब\b|हर एक|प्रत्येक|जोटो|सोबेन|ᱡᱚᱛᱚ|ᱥᱟᱱᱟᱢ|ᱥᱚᱵᱮᱱ)/i.test(raw);
  const hasAttendanceWord = /(उपस्थित|हाजिर|हाज़िर|अनुउपस्थित|अनुपस्थित|गैरहाजिर|\bpresent\b|\babsent\b|मेना|बानू|ᱦᱟᱡᱤᱨ|ᱵᱟᱹᱱᱩᱜ)/i.test(raw);
  if (hasAllKeyword && !hasAttendanceWord) {
    const allAmount = parseSpokenAmount(raw);
    if (allAmount && allAmount > 0) {
      return {
        type: 'SET_ALL_SAVINGS',
        amount: allAmount,
        raw,
        spokenFeedback: `सभी उपस्थित सदस्यों की बचत ${allAmount} रुपये दर्ज की गई।`
      };
    }
  }

  // 3. Match member (prioritizing full name over first name)
  const { member: matchedMember, matchedTokens } = matchMemberInTranscript(raw, members);

  if (matchedMember) {
    if (
      raw.includes('अनुपस्थित') || raw.includes('गैरहाजिर') ||
      raw.includes('absent') || raw.includes('nahi') ||
      raw.includes('नहीं') || raw.includes('नाही') ||
      raw.includes('ᱵᱟᱹᱱᱩᱜ') || raw.includes('बानू')
    ) {
      return {
        type: 'MEMBER_ATTENDANCE',
        member: matchedMember,
        status: 'absent',
        raw,
        spokenFeedback: `${matchedMember.name} अनुपस्थित दर्ज हुई।`
      };
    }

    if (
      raw.includes('उपस्थित') || raw.includes('हाजिर') || raw.includes('हाज़िर') ||
      raw.includes('present') || raw.includes('ᱢᱮᱱᱟᱭᱟ') || raw.includes('मेना')
    ) {
      return {
        type: 'MEMBER_ATTENDANCE',
        member: matchedMember,
        status: 'present',
        raw,
        spokenFeedback: `${matchedMember.name} उपस्थित दर्ज हुई।`
      };
    }

    let remainingText = raw;
    for (const tok of matchedTokens) {
      remainingText = remainingText.replace(tok.toLowerCase(), ' ');
    }
    const amount = parseSpokenAmount(remainingText.trim()) || parseSpokenAmount(raw);
    if (amount) {
      return {
        type: 'RECORD_SAVING',
        intent: 'ADD_MONEY',
        member: matchedMember,
        amount,
        raw,
        spokenFeedback: `${matchedMember.name} की बचत ${amount} रुपये दर्ज हो गई।`
      };
    }
  }

  // 4. Standalone amount
  const loneAmount = parseSpokenAmount(raw);
  if (loneAmount) {
    return {
      type: 'AMOUNT_ONLY',
      amount: loneAmount,
      raw,
      spokenFeedback: `${loneAmount} रुपये`
    };
  }

  return { type: 'UNKNOWN', raw };
}

const TARGET_TO_TAB = {
  home: 'HomeTab',
  meeting: 'MeetingTab',
  loans: 'LoansTab',
  ckyc: 'CkycTab',
  reports: 'ReportsTab'
};

/**
 * Global Mobile App Voice Command Parser
 * Supports NAVIGATE (with target + tabName + params), ADD_MONEY / RECORD_SAVING,
 * CONFIRM / CANCEL, meeting commands, and standalone amounts.
 */
export function parseAppVoiceCommand(spokenText, optionsOrMembers = {}) {
  if (!spokenText || !String(spokenText).trim()) {
    return { type: 'UNKNOWN', raw: '' };
  }

  const members = Array.isArray(optionsOrMembers)
    ? optionsOrMembers
    : (optionsOrMembers?.members || []);
  const raw = normalizeNumerals(String(spokenText)).toLowerCase().trim();

  // 1. Meeting / member intents
  const meetingCmd = parseMeetingVoiceCommand(spokenText, members);
  if (
    meetingCmd.type === 'ALL_PRESENT' ||
    meetingCmd.type === 'SET_ALL_SAVINGS' ||
    meetingCmd.type === 'MEMBER_ATTENDANCE' ||
    meetingCmd.type === 'NEXT_STEP' ||
    meetingCmd.type === 'PREV_STEP' ||
    meetingCmd.type === 'LOCK_MEETING' ||
    meetingCmd.type === 'RECORD_SAVING'
  ) {
    return meetingCmd;
  }

  // 2. Confirm / Cancel (word/phrase boundary aware; never match Hindi possessive 'का')
  const tokens = raw.split(/[\s,।|.!?]+/).filter(Boolean);
  const boundedPhraseText = ` ${tokens.join(' ')} `;
  const cancelPhrases = ['रद्द करें', 'रद्द करो', 'बंद करो', 'मत करो', 'बातिल मे'];
  const cancelTokens = new Set([
    'नहीं', 'नाही', 'रद्द', 'कैंसल', 'cancel', 'no', 'abort',
    'बानू', 'बातिल', 'ᱵᱟᱝ', 'ᱵᱟᱹᱛᱤᱞ'
  ]);
  if (
    cancelPhrases.some((p) => boundedPhraseText.includes(` ${p} `)) ||
    tokens.some((t) => cancelTokens.has(t))
  ) {
    return {
      type: 'CANCEL',
      raw,
      spokenFeedback: 'रद्द किया गया'
    };
  }

  const confirmPhrases = ['ठीक है', 'सही है', 'पक्का करें', 'सती मे'];
  const confirmTokens = new Set(['हाँ', 'हां', 'पक्का', 'confirm', 'yes', 'ok', 'okay', 'सती', 'हें', 'ᱥᱟᱹᱨᱤ', 'ᱦᱮᱸ']);
  if (
    confirmPhrases.some((p) => boundedPhraseText.includes(` ${p} `)) ||
    tokens.some((t) => confirmTokens.has(t))
  ) {
    return {
      type: 'CONFIRM',
      raw,
      spokenFeedback: 'पुष्टि की गई'
    };
  }

  // 3. Add Money / Quick Savings (without matched member)
  const hasAddMoneyKeyword = /(जोड़|जोड़ाव|जमा|बचत|पैसे|रुपये|रुपए|टका|ᱥᱮᱞᱮᱫ|\badd\b|\bdeposit\b|\bsave\b|\bsaving\b|\bsavings\b|\bmoney\b)/i.test(raw);
  const hasNavVerb = /(खोल|जाओ|दिखाओ|\bopen\b|\bgo\b|\bshow\b|\bpage\b|\btab\b|नेल|झीज|ᱡᱷᱤᱡ)/i.test(raw);
  const extractedAmount = parseSpokenAmount(raw);
  const explicitAddPhrase =
    raw.includes('add money') ||
    raw.includes('add saving') ||
    raw.includes('पैसे जोड़') ||
    raw.includes('बचत जोड़') ||
    raw.includes('बचत दर्ज') ||
    raw.includes('जमा कर') ||
    raw.includes('टका जोड़ाव');

  if (hasAddMoneyKeyword && ((extractedAmount && extractedAmount > 0) || (explicitAddPhrase && !hasNavVerb))) {
    return {
      type: 'ADD_MONEY',
      amount: extractedAmount || null,
      member: null,
      raw,
      spokenFeedback: extractedAmount ? `₹${extractedAmount} बचत जोड़ने के लिए तैयार` : 'बचत राशि दर्ज करें'
    };
  }

  // 4. Screen Navigation across all 5 languages
  if (
    raw.includes('ckyc') || raw.includes('kyc') ||
    raw.includes('केवाईसी') || raw.includes('सीकेवाईसी') ||
    raw.includes('सदस्य') || /\bmembers?\b/.test(raw) ||
    raw.includes('आधार') || raw.includes('पैन') ||
    raw.includes('दस्तावेज') || raw.includes('दस्तावेज़') ||
    raw.includes('सोहेद') || raw.includes('ᱥᱚᱦᱮᱫ')
  ) {
    return {
      type: 'NAVIGATE',
      target: 'ckyc',
      tabName: TARGET_TO_TAB.ckyc,
      raw,
      spokenFeedback: 'सदस्य CKYC खोल रहे हैं'
    };
  }

  if (
    /\bloans?\b/.test(raw) || raw.includes('ऋण') || raw.includes('कर्ज') ||
    raw.includes('लोन') || raw.includes('किस्त') || raw.includes('किश्त') ||
    /\bemi\b/.test(raw) || raw.includes('रिण') || raw.includes('ᱨᱤᱬ')
  ) {
    return {
      type: 'NAVIGATE',
      target: 'loans',
      tabName: TARGET_TO_TAB.loans,
      raw,
      spokenFeedback: 'ऋण खाता खोल रहे हैं'
    };
  }

  if (
    /\breports?\b/.test(raw) || raw.includes('रिपोर्ट') ||
    raw.includes('पासबुक') || raw.includes('passbook') ||
    raw.includes('हिसाब') || raw.includes('खाता') ||
    raw.includes('स्कोर') || /\bscore\b/.test(raw) ||
    raw.includes('रजिस्टर') || raw.includes('ᱨᱤᱯᱳᱨᱴ')
  ) {
    return {
      type: 'NAVIGATE',
      target: 'reports',
      tabName: TARGET_TO_TAB.reports,
      raw,
      spokenFeedback: 'रिपोर्ट और पासबुक खोल रहे हैं'
    };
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
      tabName: TARGET_TO_TAB.meeting,
      ...(isSavingsStep ? { params: { initialStep: 2 } } : {}),
      raw,
      spokenFeedback: isSavingsStep ? 'साप्ताहिक बचत खोल रहे हैं' : 'साप्ताहिक बैठक खोल रहे हैं'
    };
  }

  if (
    /\bhome\b/.test(raw) || raw.includes('होम') || raw.includes('घर') ||
    raw.includes('मुख्य') || /\bdashboard\b/.test(raw) || raw.includes('डैशबोर्ड') ||
    raw.includes('ओड़ाः') || raw.includes('ᱳᱲᱟᱜ')
  ) {
    return {
      type: 'NAVIGATE',
      target: 'home',
      tabName: TARGET_TO_TAB.home,
      raw,
      spokenFeedback: 'होम स्क्रीन खोल रहे हैं'
    };
  }

  // 5. Fallback to standalone amount
  if (meetingCmd.type === 'AMOUNT_ONLY') {
    return meetingCmd;
  }

  return { type: 'UNKNOWN', raw };
}

/**
 * Listens for a voice command through a test transcript, injected native bridge, or Android speech recognition.
 */
export async function listenForVoiceCommand({
  lang = 'hi',
  members = [],
  context = 'global',
  transcript,
  onResult,
  onError
} = {}) {
  await stopSpeaking();

  // 1. Deterministic transcript execution (in-app quick phrase / text input / tests)
  if (typeof transcript === 'string' && transcript.trim().length > 0) {
    const command = parseAppVoiceCommand(transcript, { members, context });
    const result = {
      ok: true,
      source: 'transcript',
      transcript: transcript.trim(),
      command
    };
    if (typeof onResult === 'function') {
      onResult(result);
    }
    return result;
  }

  // 2. Optional runtime native STT bridge if injected by native wrapper
  const nativeBridge = globalThis.__SAKHINIDHI_NATIVE_STT__;
  const startFn =
    typeof nativeBridge === 'function'
      ? nativeBridge
      : nativeBridge?.startListening || nativeBridge?.listen;

  if (typeof startFn === 'function') {
    try {
      const locale = getTtsLocaleForLanguage(lang);
      const nativeOutput = await startFn({ lang: locale, locale });
      const heardText = typeof nativeOutput === 'string'
        ? nativeOutput
        : (nativeOutput?.transcript || nativeOutput?.text || '');

      if (!heardText || !String(heardText).trim()) {
        const emptyErr = { ok: false, fallbackRequired: true, reason: 'empty_transcript' };
        if (typeof onError === 'function') onError(emptyErr);
        return emptyErr;
      }

      const command = parseAppVoiceCommand(heardText, { members, context });
      const result = {
        ok: true,
        source: 'native_stt',
        transcript: String(heardText).trim(),
        command
      };
      if (typeof onResult === 'function') {
        onResult(result);
      }
      return result;
    } catch (err) {
      const errObj = {
        ok: false,
        fallbackRequired: true,
        reason: 'stt_error',
        error: err?.message || String(err)
      };
      if (typeof onError === 'function') onError(errObj);
      return errObj;
    }
  }

  // 3. Native Android SpeechRecognizer, configured by the Expo plugin.
  try {
    const { ExpoSpeechRecognitionModule } = await import('./nativeSpeechRecognition.js');
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission?.granted) {
      const denied = {
        ok: false,
        fallbackRequired: true,
        reason: 'permission_denied'
      };
      onError?.(denied);
      return denied;
    }

    return await new Promise((resolve) => {
      let settled = false;
      let timeoutId;
      let endGraceTimer;
      let latestTranscript = '';
      const subscriptions = [];

      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        clearTimeout(endGraceTimer);
        subscriptions.forEach((subscription) => subscription.remove());
        resolve(result);
      };

      const fail = (reason, error) => {
        const result = {
          ok: false,
          fallbackRequired: true,
          reason,
          ...(error ? { error: error.message || String(error) } : {})
        };
        finish(result);
        onError?.(result);
      };

      const emitTranscript = (heardText) => {
        const command = parseAppVoiceCommand(heardText, { members, context });
        const result = {
          ok: true,
          source: 'native_stt',
          transcript: heardText.trim(),
          command
        };
        finish(result);
        onResult?.(result);
      };

      subscriptions.push(ExpoSpeechRecognitionModule.addListener('result', (event) => {
        const heardText = event.results
          ?.map((item) => item?.transcript)
          .find((text) => typeof text === 'string' && text.trim());
        if (heardText) latestTranscript = heardText.trim();
        if (!event?.isFinal) return;
        if (!latestTranscript) {
          fail('empty_transcript');
          return;
        }
        emitTranscript(latestTranscript);
      }));

      subscriptions.push(ExpoSpeechRecognitionModule.addListener('error', (event) => {
        if (latestTranscript) {
          emitTranscript(latestTranscript);
          return;
        }
        fail(event?.error || 'stt_error', event);
      }));

      subscriptions.push(ExpoSpeechRecognitionModule.addListener('end', () => {
        if (settled) return;
        endGraceTimer = setTimeout(() => {
          if (settled) return;
          if (latestTranscript) {
            emitTranscript(latestTranscript);
          } else {
            fail('empty_transcript');
          }
        }, 250);
      }));

      timeoutId = setTimeout(() => {
        try { ExpoSpeechRecognitionModule.stop(); } catch {}
        if (latestTranscript) {
          emitTranscript(latestTranscript);
        } else {
          fail('recognition_timeout');
        }
      }, 15000);

      try {
        ExpoSpeechRecognitionModule.start({
          lang: getTtsLocaleForLanguage(lang),
          interimResults: true,
          continuous: false,
          maxAlternatives: 1
        });
      } catch (error) {
        fail('stt_error', error);
      }
    });
  } catch (error) {
    const unavailable = {
      ok: false,
      fallbackRequired: true,
      reason: 'stt_unavailable',
      error: error?.message || String(error)
    };
    onError?.(unavailable);
    return unavailable;
  }
}

/**
 * Triple confirmation helper: plays audio chime, triggers haptics, and speaks localized TTS.
 */
export async function announceVoiceConfirmation({
  sound = 'success',
  text = '',
  lang = 'hi',
  haptic = 'success'
} = {}) {
  if (sound) {
    try {
      await playAudio(sound);
    } catch {
      // Audio playback failure must not block confirmation
    }
  }

  if (haptic) {
    try {
      if (haptic === 'error' && Haptics?.notificationAsync) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType?.Error || 'error');
      } else if (haptic === 'warning' && Haptics?.notificationAsync) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType?.Warning || 'warning');
      } else if (haptic === 'tap' && Haptics?.impactAsync) {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle?.Light || 'light');
      } else if (Haptics?.notificationAsync) {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType?.Success || 'success');
      }
    } catch {
      // Haptics unavailable on web/simulators
    }
  }

  if (text && String(text).trim()) {
    await speakText(text, lang);
  }
}
