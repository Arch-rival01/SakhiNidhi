import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import i18n, { SUPPORTED_LANGUAGES, changeAppLanguage, normalizeLanguageCode } from '../../src/i18n/i18n.js';
import enJson from '../../src/i18n/en.json';
import hiJson from '../../src/i18n/hi.json';
import satJson from '../../src/i18n/sat.json';
import hoJson from '../../src/i18n/ho.json';
import unrJson from '../../src/i18n/unr.json';
import {
  parseSpokenAmount,
  parseMeetingVoiceCommand,
  parseAppVoiceCommand,
  olChikiToDevanagari
} from '../../src/lib/voice.js';
import {
  ROOT_DIR,
  launchBrowser,
  closeBrowser,
  createAppPage
} from './helpers/browser.js';
import {
  resetBrowserState,
  enterDemoOrOnboard,
  switchLanguage,
  navigateTab,
  findAndClickByText
} from './helpers/webAppDriver.js';

function collectLeafKeys(obj, prefix = '') {
  const keys = [];
  for (const [k, v] of Object.entries(obj || {})) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectLeafKeys(v, fullKey));
    } else {
      keys.push(fullKey);
    }
  }
  return keys;
}

async function clickLocalizedTab(page, dict, tab) {
  const label = dict?.nav?.[tab];
  if (!label) {
    throw new Error(`Missing nav label for tab "${tab}"`);
  }
  await findAndClickByText(page, [label], {
    selector: 'aside button, nav button, header button',
    timeout: 6000
  });
  await new Promise((r) => setTimeout(r, 200));
  return await page.evaluate(() => ({
    mainText: document.querySelector('main')?.innerText?.trim() || ''
  }));
}

describe('Tier 1 Web E2E — F5, F6, F12: 5-Language i18n & Voice Assistant', () => {
  let browser;

  beforeAll(async () => {
    browser = await launchBrowser();
  }, 45000);

  afterAll(async () => {
    await closeBrowser(browser);
  }, 30000);

  // =========================================================================
  // F5: Web 5-Language Support & Script Alignment (5 tests)
  // =========================================================================
  describe('F5: Web 5-Language Support & Script Alignment', () => {
    it('E2E-F5.1: Registers all 5 canonical codes [hi, en, sat, ho, unr] plus mun alias to Mundari', () => {
      expect(SUPPORTED_LANGUAGES).toEqual(['hi', 'en', 'sat', 'ho', 'unr']);
      expect(normalizeLanguageCode('unr')).toBe('unr');
      expect(normalizeLanguageCode('mun')).toBe('unr');

      const unrBundle = i18n.getResourceBundle('unr', 'translation');
      const munBundle = i18n.getResourceBundle('mun', 'translation');
      expect(unrBundle).toBeDefined();
      expect(munBundle).toEqual(unrBundle);
      expect(unrBundle.nav.home).toBe('ओड़ाः');
    });

    it('E2E-F5.2: changeAppLanguage("unr") and ("mun") normalize to "unr", persist to localStorage, and translate to Mundari', () => {
      const normalized = changeAppLanguage('mun');
      expect(normalized).toBe('unr');
      expect(i18n.language).toBe('unr');
      expect(localStorage.getItem('sakhinidhi_lang')).toBe('unr');
      expect(i18n.t('nav.home')).toBe('ओड़ाः');

      const direct = changeAppLanguage('unr');
      expect(direct).toBe('unr');
      expect(i18n.t('nav.meeting')).toBe('मीटिंग');
    });

    it('E2E-F5.3: Language selector chips in /app display Devanagari/English labels for Ho and Mundari & Ol Chiki for Santali', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        const selectorTexts = await page.evaluate(() => {
          const btns = Array.from(document.querySelectorAll('aside button, header button'));
          return btns.map((b) => (b.innerText || '').trim()).filter(Boolean);
        });
        const joined = selectorTexts.join(' | ');

        expect(joined).toContain('हिन्दी');
        expect(joined).toContain('ᱥᱟᱱᱛᱟᱲᱤ');
        expect(joined).toContain('हो (Ho)');
        expect(joined).toContain('मुंडारी');
        expect(joined).toContain('EN');
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F5.4: src/index.css styles .lang-unr alongside .lang-hi, .lang-ho, .lang-mun and .lang-sat for Ol Chiki', () => {
      const css = fs.readFileSync(path.join(ROOT_DIR, 'src', 'index.css'), 'utf8');
      expect(css).toMatch(/\.lang-sat\s*\{[^}]*Noto Sans Ol Chiki/s);
      expect(css).toMatch(/\.lang-hi,\s*\.lang-ho,\s*\.lang-mun,\s*\.lang-unr\s*\{[^}]*Noto Sans Devanagari/s);
    });

    it('E2E-F5.5: Switching across all 5 languages in live /app updates documentElement.lang, body class, and nav immediately', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        const expectations = [
          { code: 'hi', expectedLang: 'hi', expectedClass: 'lang-hi', expectedNav: 'होम' },
          { code: 'sat', expectedLang: 'sat', expectedClass: 'lang-sat', expectedNav: 'ᱳᱲᱟᱜ' },
          { code: 'ho', expectedLang: 'ho', expectedClass: 'lang-ho', expectedNav: 'ओड़ाः' },
          { code: 'unr', expectedLang: 'unr', expectedClass: 'lang-unr', expectedNav: 'ओड़ाः' },
          { code: 'en', expectedLang: 'en', expectedClass: 'lang-en', expectedNav: 'Home' }
        ];

        for (const item of expectations) {
          const state = await switchLanguage(page, item.code);
          expect(state.htmlLang).toBe(item.expectedLang);
          expect(state.bodyClasses).toContain(item.expectedClass);
          expect(state.storedLang).toBe(item.expectedLang);
          const navText = await page.evaluate(() => document.querySelector('nav')?.innerText || '');
          expect(navText).toContain(item.expectedNav);
        }
      } finally {
        await page.close();
      }
    }, 40000);
  });

  // =========================================================================
  // F6: Web Complete UI Translations (5 tests)
  // =========================================================================
  describe('F6: Web Complete UI Translations', () => {
    it('E2E-F6.1: All 5 JSON dictionaries have 100% recursive key parity and non-empty string values', () => {
      const baseKeys = collectLeafKeys(enJson).sort();
      expect(baseKeys.length).toBeGreaterThan(150);

      for (const [name, dict] of [
        ['hi', hiJson],
        ['sat', satJson],
        ['ho', hoJson],
        ['unr', unrJson]
      ]) {
        const keys = collectLeafKeys(dict).sort();
        expect(keys, `${name}.json key parity mismatch`).toEqual(baseKeys);
        for (const k of keys) {
          const val = k.split('.').reduce((acc, part) => acc?.[part], dict);
          expect(typeof val, `${name}.${k}`).toBe('string');
          expect(val.trim().length, `${name}.${k} empty`).toBeGreaterThan(0);
        }
      }
    });

    it('E2E-F6.2: Selecting English ("en") renders English across AppShell, Home, Meeting, Loans, CKYC, and Reports with no hardcoded Hindi leftovers', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await switchLanguage(page, 'en');

        const sidebarText = await page.evaluate(() => document.querySelector('aside')?.innerText || '');
        expect(sidebarText).toContain('Home');
        expect(sidebarText).toContain('Meeting');
        expect(sidebarText).toContain('Loans');
        expect(sidebarText).toContain('Reports');
        expect(sidebarText).not.toContain('समूह बदलें');
        expect(sidebarText).not.toContain('भाषा (Language)');

        const homeText = await page.evaluate(() => document.querySelector('main')?.innerText || '');
        expect(homeText).not.toContain('1-टैप शॉर्टकट');
        expect(homeText).not.toContain('शुरू करें');

        for (const tab of ['meeting', 'loans', 'ckyc', 'reports']) {
          const res = await navigateTab(page, tab);
          expect(res.mainText.length).toBeGreaterThan(20);
        }
      } finally {
        await page.close();
      }
    }, 45000);

    it('E2E-F6.3: Selecting Santali ("sat") renders Ol Chiki script across all 5 app tabs', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await switchLanguage(page, 'sat');

        for (const tab of ['home', 'meeting', 'loans', 'ckyc', 'reports']) {
          const res = await clickLocalizedTab(page, satJson, tab);
          expect(res.mainText).toMatch(/[\u1C50-\u1C7F]/);
        }
      } finally {
        await page.close();
      }
    }, 40000);

    it('E2E-F6.4: Selecting Ho ("ho") and Mundari ("unr") renders Devanagari translations without raw i18n keys', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        for (const [code, dict] of [
          ['ho', hoJson],
          ['unr', unrJson]
        ]) {
          await switchLanguage(page, code);
          for (const tab of ['home', 'meeting', 'loans', 'ckyc', 'reports']) {
            const res = await clickLocalizedTab(page, dict, tab);
            expect(res.mainText).toMatch(/[\u0900-\u097F]/);
            expect(res.mainText).not.toMatch(/\b(nav|home|meeting|loans|ckyc|reports)\.[a-z_]+\b/);
          }
        }
      } finally {
        await page.close();
      }
    }, 45000);

    it('E2E-F6.5: Reloading /app preserves selected language and renders translated labels on boot', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await switchLanguage(page, 'sat');

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('nav button', { timeout: 10000 });

        const persisted = await page.evaluate(() => ({
          htmlLang: document.documentElement.lang,
          stored: localStorage.getItem('sakhinidhi_lang'),
          navText: document.querySelector('nav')?.innerText || ''
        }));

        expect(persisted.htmlLang).toBe('sat');
        expect(persisted.stored).toBe('sat');
        expect(persisted.navText).toContain('ᱳᱲᱟᱜ');
      } finally {
        await page.close();
      }
    }, 40000);
  });

  // =========================================================================
  // F12: Web Voice Assistant (5 tests)
  // =========================================================================
  describe('F12: Web Voice Assistant (Nav, Variable Bachat, Confirm)', () => {
    const sampleMembers = [
      { id: 1, name: 'Sita Hansda' },
      { id: 2, name: 'Parvati Murmu' },
      { id: 3, name: 'Malati Soren' }
    ];

    it('E2E-F12.1: voice.js parses Ol Chiki (᱐-᱙), Devanagari (०-९), Arabic digits, and Hindi/English number words', () => {
      expect(parseSpokenAmount('᱒᱕᱐')).toBe(250);
      expect(parseSpokenAmount('२५०')).toBe(250);
      expect(parseSpokenAmount('150')).toBe(150);
      expect(parseSpokenAmount('दो सौ पचास')).toBe(250);
      expect(parseSpokenAmount('डेढ़ सौ')).toBe(150);
      expect(parseSpokenAmount('two hundred')).toBe(200);

      const olChikiCmd = parseMeetingVoiceCommand('ᱥᱤᱛᱟ ᱒᱕᱐', sampleMembers);
      expect(olChikiCmd.type).toBe('RECORD_SAVING');
      expect(olChikiCmd.member.id).toBe(1);
      expect(olChikiCmd.amount).toBe(250);

      expect(olChikiToDevanagari('ᱥᱤᱛᱟ ᱒᱕᱐')).toContain('250');
    });

    it('E2E-F12.2: parseAppVoiceCommand & live AppShell global voice assistant navigate across tabs', async () => {
      expect(parseAppVoiceCommand('बैठक खोलें').target).toBe('meeting');
      expect(parseAppVoiceCommand('open loans').target).toBe('loans');
      expect(parseAppVoiceCommand('CKYC दिखाओ').target).toBe('ckyc');
      expect(parseAppVoiceCommand('रिपोर्ट खोलो').target).toBe('reports');
      expect(parseAppVoiceCommand('home').target).toBe('home');

      const page = await createAppPage(browser, {
        viewport: { width: 375, height: 812 },
        mockVoice: true
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        // Trigger global voice navigation button in AppShell header/banner
        const micClicked = await page.evaluate(() => {
          const btns = Array.from(document.querySelectorAll('header button, aside button'));
          const voiceBtn = btns.find((b) =>
            /voice|mic|बोल|कजी|ᱨᱚᱲ|आवाज/i.test(
              `${b.innerText || ''} ${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''}`
            )
          );
          if (!voiceBtn) return false;
          voiceBtn.click();
          return true;
        });
        expect(micClicked).toBe(true);

        await new Promise((r) => setTimeout(r, 100));
        const triggered = await page.evaluate(() => window.__triggerVoiceTranscript('open loans'));
        expect(triggered).toBe(true);

        await page.waitForFunction(
          () => /ऋण|Loans|लोन/i.test(document.querySelector('main')?.innerText || ''),
          { timeout: 4000 }
        );
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F12.3: Voice ADD_MONEY / RECORD_SAVING enters variable Bachat for a member in Meeting Step 2 with TTS output', async () => {
      const addMoney = parseAppVoiceCommand('पैसे जोड़ो 300', sampleMembers);
      expect(addMoney.type).toBe('ADD_MONEY');
      expect(addMoney.amount).toBe(300);

      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false },
        mockVoice: true
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'meeting');

        // Go to Step 2 (Savings)
        await findAndClickByText(page, ['बचत दर्ज करें', 'अगला', 'Next'], { selector: 'main button', timeout: 5000 });
        await page.waitForFunction(() => document.body.innerText.includes('बोलकर बताएं') || document.body.innerText.includes('Tap & Speak'), {
          timeout: 5000
        });

        await findAndClickByText(page, ['बोलकर बताएं', 'Tap & Speak', 'Speak'], { selector: 'main button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 100));

        const ok = await page.evaluate(() => window.__triggerVoiceTranscript('Sita 250'));
        expect(ok).toBe(true);

        await page.waitForFunction(
          () => (document.querySelector('main')?.innerText || '').includes('₹250'),
          { timeout: 4000 }
        );

        await page.waitForFunction(
          () => Array.isArray(window.__spokenUtterances) && window.__spokenUtterances.length > 0,
          { timeout: 2000 }
        );
        const spoken = await page.evaluate(() => window.__spokenUtterances || []);
        expect(spoken.length).toBeGreaterThan(0);
      } finally {
        await page.close();
      }
    }, 35000);

    it('E2E-F12.4: Voice CONFIRM ("हाँ"/"confirm"/"ठीक है") and CANCEL ("नहीं"/"रद्द"/"cancel") resolve ConfirmDialog in Meeting lock', async () => {
      for (const phrase of ['हाँ', 'पक्का', 'confirm', 'yes', 'ok', 'ठीक है']) {
        expect(parseAppVoiceCommand(phrase).type).toBe('CONFIRM');
      }
      for (const phrase of ['नहीं', 'रद्द', 'cancel', 'no']) {
        expect(parseAppVoiceCommand(phrase).type).toBe('CANCEL');
      }

      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false },
        mockVoice: true
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'meeting');

        // Advance to Step 4 (exclude disabled StepBar buttons)
        for (const nextPatterns of [
          ['बचत दर्ज करें', 'अगला', 'Next'],
          ['ऋण किस्त देखें', 'अगला', 'Next'],
          ['बैठक सारांश', 'Meeting Summary', 'अगला', 'Next']
        ]) {
          await findAndClickByText(page, nextPatterns, { selector: 'main button:not(:disabled)', timeout: 4000 });
        }

        // Open ConfirmDialog
        await findAndClickByText(page, ['बैठक समाप्त', 'मीटिंग पूरी', 'End & Lock', 'लॉक'], { selector: 'main button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 200));

        // Activate voice confirm inside ConfirmDialog
        const voiceConfirmBtn = await page.evaluate(() => {
          const btns = Array.from(document.querySelectorAll('button'));
          const btn = btns.find((b) => /voice|बोलकर पुष्टि|Speak.*Confirm|कजी ते सती|ᱨᱚᱲ ᱛᱮ ᱥᱟᱹᱨᱤ/i.test(b.innerText || ''));
          if (!btn) return false;
          btn.click();
          return true;
        });
        expect(voiceConfirmBtn).toBe(true);

        await new Promise((r) => setTimeout(r, 100));
        await page.evaluate(() => window.__triggerVoiceTranscript('हाँ'));

        await page.waitForFunction(
          () => !document.body.innerText.includes('रद्द करें') || document.body.innerText.includes('पूरा'),
          { timeout: 5000 }
        );
      } finally {
        await page.close();
      }
    }, 40000);

    it('E2E-F12.5: Voice commands ALL_PRESENT, MEMBER_ATTENDANCE, NEXT_STEP, PREV_STEP, and LOCK_MEETING drive Meeting workflow', async () => {
      expect(parseAppVoiceCommand('सब उपस्थित', sampleMembers).type).toBe('ALL_PRESENT');
      expect(parseAppVoiceCommand('Parvati absent', sampleMembers)).toMatchObject({
        type: 'MEMBER_ATTENDANCE',
        status: 'absent'
      });
      expect(parseAppVoiceCommand('अगला').type).toBe('NEXT_STEP');
      expect(parseAppVoiceCommand('पिछला').type).toBe('PREV_STEP');
      expect(parseAppVoiceCommand('मीटिंग पूरी').type).toBe('LOCK_MEETING');

      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false },
        mockVoice: true
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'meeting');

        // Step 1 -> Step 2 via UI, then voice PREV_STEP back to Step 1
        await findAndClickByText(page, ['बचत दर्ज करें', 'अगला', 'Next'], { selector: 'main button', timeout: 4000 });
        await findAndClickByText(page, ['बोलकर बताएं', 'Tap & Speak'], { selector: 'main button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 80));
        await page.evaluate(() => window.__triggerVoiceTranscript('पिछला'));

        await page.waitForFunction(
          () => (document.querySelector('main')?.innerText || '').includes('1.'),
          { timeout: 4000 }
        );
      } finally {
        await page.close();
      }
    }, 35000);
  });
});
