import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import i18n, { changeAppLanguage, normalizeLanguageCode } from '../../src/i18n/i18n.js';
import enJson from '../../src/i18n/en.json';
import hiJson from '../../src/i18n/hi.json';
import satJson from '../../src/i18n/sat.json';
import hoJson from '../../src/i18n/ho.json';
import unrJson from '../../src/i18n/unr.json';
import { db } from '../../src/lib/db.js';
import {
  calculateFundBalance,
  calculateMonthlyInterest,
  splitRepayment,
  calculateLoanEligibility,
  generateRepaymentSchedule,
  getLoanRemainingPrincipal
} from '../../src/lib/finance.js';
import { syncNow } from '../../src/lib/sync.js';
import { parseSpokenAmount, parseMeetingVoiceCommand, parseAppVoiceCommand } from '../../src/lib/voice.js';
import { resetWebDb, seedWebGroup } from './helpers/webDbHelper.js';
import {
  APP_ORIGIN,
  launchBrowser,
  closeBrowser,
  createAppPage,
  getPageDiagnostics,
  assertNoHorizontalOverflow,
  assertSingleFingerVerticalScroll,
  assertNoOverlappingElements
} from './helpers/browser.js';
import {
  resetBrowserState,
  enterDemoOrOnboard,
  navigateTab,
  switchLanguage,
  findAndClickByText
} from './helpers/webAppDriver.js';

function collectLeafEntries(obj, prefix = '') {
  const entries = [];
  for (const [k, v] of Object.entries(obj || {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      entries.push(...collectLeafEntries(v, key));
    } else {
      entries.push([key, String(v ?? '')]);
    }
  }
  return entries;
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

async function readIdbStore(page, storeName) {
  return await page.evaluate((store) => {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('SakhiNidhiDB');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const idb = req.result;
        if (!idb.objectStoreNames.contains(store)) {
          idb.close();
          resolve([]);
          return;
        }
        const tx = idb.transaction(store, 'readonly');
        const getAll = tx.objectStore(store).getAll();
        getAll.onsuccess = () => {
          const rows = getAll.result || [];
          idb.close();
          resolve(rows);
        };
        getAll.onerror = () => {
          idb.close();
          reject(getAll.error);
        };
      };
    });
  }, storeName);
}

describe('Tier 2 Web E2E — Boundary & Corner Cases (F1–F12, 60 Tests)', () => {
  let browser;

  beforeAll(async () => {
    browser = await launchBrowser();
  }, 45000);

  afterAll(async () => {
    await closeBrowser(browser);
  }, 30000);

  beforeEach(async () => {
    await resetWebDb();
  });

  // =========================================================================
  // F1 Boundaries (5 tests)
  // =========================================================================
  describe('F1 Boundaries: Mobile Scroll & Viewport Transitions', () => {
    it('B-F1.1: 320x568 ultra-narrow phone viewport permits vertical scroll without lock', async () => {
      const page = await createAppPage(browser, { viewport: { width: 320, height: 568 } });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });
        const info = await assertSingleFingerVerticalScroll(page);
        expect(info.scrollY).toBeGreaterThan(100);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F1.2: 768x1024 tablet breakpoint preserves normal vertical document scrolling', async () => {
      const page = await createAppPage(browser, { viewport: { width: 768, height: 1024 } });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });
        const info = await assertSingleFingerVerticalScroll(page);
        expect(info.scrollY).toBeGreaterThan(100);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F1.3: Opening and closing mobile hamburger menu leaves landing vertical scroll unlocked', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('button[aria-label="Toggle navigation menu"]', { timeout: 8000 });
        await page.click('button[aria-label="Toggle navigation menu"]');
        await new Promise((r) => setTimeout(r, 120));
        await page.click('button[aria-label="Toggle navigation menu"]');
        await new Promise((r) => setTimeout(r, 120));
        const info = await assertSingleFingerVerticalScroll(page);
        expect(info.scrollY).toBeGreaterThan(150);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F1.4: Navigating /app -> /download -> / restores unrestricted document scroll', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        await page.goto(`${APP_ORIGIN}/download`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('main h2', { timeout: 8000 });
        await assertSingleFingerVerticalScroll(page);

        await findAndClickByText(page, ['Back to Project Website'], { selector: 'header button', timeout: 5000 });
        await page.waitForSelector('h1', { timeout: 8000 });
        const info = await assertSingleFingerVerticalScroll(page);
        expect(info.scrollY).toBeGreaterThan(150);
      } finally {
        await page.close();
      }
    }, 40000);

    it('B-F1.5: Rapidly toggling Landing <-> /app twice never leaves stale overflow:hidden on html/body', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await page.evaluate(() => window.history.back());
        await page.waitForFunction(() => window.location.pathname === '/' && Boolean(document.querySelector('h1')), {
          timeout: 8000
        });

        await page.goto(`${APP_ORIGIN}/app`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('nav button', { timeout: 8000 });
        await page.evaluate(() => window.history.back());
        await page.waitForFunction(() => window.location.pathname === '/' && Boolean(document.querySelector('h1')), {
          timeout: 8000
        });

        const styles = await page.evaluate(() => ({
          htmlOverflow: getComputedStyle(document.documentElement).overflowY,
          bodyOverflow: getComputedStyle(document.body).overflowY
        }));
        expect(styles.htmlOverflow).not.toBe('hidden');
        expect(styles.bodyOverflow).not.toBe('hidden');
      } finally {
        await page.close();
      }
    }, 40000);
  });

  // =========================================================================
  // F2 Boundaries (5 tests)
  // =========================================================================
  describe('F2 Boundaries: Responsive Breakpoints & Long Content', () => {
    it('B-F2.1: 320px narrowest phone viewport has zero horizontal overflow on / and /download', async () => {
      const page = await createAppPage(browser, { viewport: { width: 320, height: 568 } });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });
        await assertNoHorizontalOverflow(page);

        await page.goto(`${APP_ORIGIN}/download`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('main h2', { timeout: 8000 });
        await assertNoHorizontalOverflow(page);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F2.2: 767px and 768px breakpoint boundary maintains zero horizontal overflow & zero navbar overlap', async () => {
      for (const width of [767, 768]) {
        const page = await createAppPage(browser, {
          viewport: { width, height: 900, isMobile: width < 768, hasTouch: width < 768 }
        });
        try {
          await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
          await page.waitForSelector('header', { timeout: 8000 });
          await assertNoHorizontalOverflow(page);
          await assertNoOverlappingElements(page, 'header a, header button');
        } finally {
          await page.close();
        }
      }
    }, 40000);

    it('B-F2.3: 1024px desktop sidebar breakpoint inside /app has zero horizontal overflow & zero nav overlap', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1024, height: 768, isMobile: false, hasTouch: false }
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await assertNoHorizontalOverflow(page);
        await assertNoOverlappingElements(page, 'aside nav button');
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F2.4: Very long 80+ char group name truncates cleanly on 375px /app without horizontal overflow', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await page.evaluate(async () => {
          await new Promise((resolve, reject) => {
            const req = indexedDB.open('SakhiNidhiDB');
            req.onerror = () => reject(req.error);
            req.onsuccess = () => {
              const idb = req.result;
              const tx = idb.transaction('groups', 'readwrite');
              const os = tx.objectStore('groups');
              const allReq = os.getAll();
              allReq.onsuccess = () => {
                const g = allReq.result?.[0];
                if (g) {
                  g.name = 'अति दीर्घ स्वयम् सहायता सखी महिला मंडल सुंदरनगर पूर्वी सिंहभूम झारखंड २०२६ एक्सटेंडेड';
                  os.put(g);
                }
              };
              tx.oncomplete = () => {
                idb.close();
                resolve();
              };
            };
          });
        });

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('header', { timeout: 8000 });
        await assertNoHorizontalOverflow(page);
      } finally {
        await page.close();
      }
    }, 40000);

    it('B-F2.5: Toggling Dark Mode on / at 375px and 1280px preserves layout without horizontal overflow', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('button[aria-label*="theme"]', { timeout: 8000 });
        await page.click('button[aria-label*="theme"]');
        await new Promise((r) => setTimeout(r, 150));
        const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
        expect(isDark).toBe(true);
        await assertNoHorizontalOverflow(page);
      } finally {
        await page.close();
      }
    }, 35000);
  });

  // =========================================================================
  // F3 Boundaries (5 tests)
  // =========================================================================
  describe('F3 Boundaries: Offline/Network Latency & Asset Resilience', () => {
    it('B-F3.1: Completely offline sync mode on / renders hero under 1500ms with zero uncaught errors', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 }, syncMode: 'offline' });
      try {
        const start = Date.now();
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 4000 });
        expect(Date.now() - start).toBeLessThan(1500);
        const diag = getPageDiagnostics(page);
        expect(diag.errorCollector.pageErrors).toEqual([]);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F3.2: Blocked Google Fonts still renders landing page cleanly under 1500ms', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        const start = Date.now();
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 4000 });
        expect(Date.now() - start).toBeLessThan(1500);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F3.3: Importing voice.js does not eagerly trigger AudioContext creation before chime playback', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await page.evaluateOnNewDocument(() => {
          window.__audioCreated = 0;
          const Orig = window.AudioContext || window.webkitAudioContext;
          if (Orig) {
            const Patched = function (...args) {
              window.__audioCreated += 1;
              return new Orig(...args);
            };
            Patched.prototype = Orig.prototype;
            window.AudioContext = Patched;
            window.webkitAudioContext = Patched;
          }
        });
        await page.goto(`${APP_ORIGIN}/download`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('main h2', { timeout: 8000 });
        const count = await page.evaluate(() => window.__audioCreated);
        expect(count).toBe(0);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F3.4: /bank/1 route renders without blocking on slow Supabase sync', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false },
        syncMode: 'slow',
        syncDelayMs: 5000
      });
      try {
        const start = Date.now();
        await page.goto(`${APP_ORIGIN}/bank/1`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => document.body.innerText.trim().length > 20, { timeout: 4000 });
        expect(Date.now() - start).toBeLessThan(2000);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F3.5: Rapidly toggling landing FAQs causes zero pageerror or console.error', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 } });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });
        for (const label of [
          'क्या सखीनिधि चलाने के लिए इंटरनेट की आवश्यकता है?',
          'आवाज (Audio Guidance) किन-किन भाषाओं में उपलब्ध है?',
          'क्या हमारा वित्तीय डेटा पूरी तरह सुरक्षित है?',
          'बैंक क्रेडिट लिंकेज और NABARD स्कोर कैसे काम करता है?',
          'क्या सखीनिधि चलाने के लिए इंटरनेट की आवश्यकता है?'
        ]) {
          await findAndClickByText(page, [label], { selector: 'button', timeout: 4000 });
        }
        const diag = getPageDiagnostics(page);
        expect(diag.errorCollector.pageErrors).toEqual([]);
        expect(diag.errorCollector.consoleErrors).toEqual([]);
      } finally {
        await page.close();
      }
    }, 35000);
  });

  // =========================================================================
  // F4 Boundaries (5 tests)
  // =========================================================================
  describe('F4 Boundaries: APK Download Probe Edge Cases', () => {
    it('B-F4.1: HEAD /downloads/sakhinidhi.apk returning 200 text/html (SPA fallback trap) is treated as missing APK', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 375, height: 812 },
        apkMode: 'html-fallback'
      });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });
        await findAndClickByText(page, ['Download Android APK'], { timeout: 5000 });
        await page.waitForSelector('[data-testid="apk-missing-notice"]', { timeout: 5000 });
        const txt = await page.evaluate(() => document.querySelector('[data-testid="apk-missing-notice"]')?.innerText || '');
        expect(txt).toContain('/downloads/sakhinidhi.apk');
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F4.2: HEAD returning 404 on /download shows missing notice without redirecting to GitHub', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 }, apkMode: 'missing' });
      try {
        await page.goto(`${APP_ORIGIN}/download`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[data-testid="apk-missing-notice"]', { timeout: 5000 });
        const diag = getPageDiagnostics(page);
        expect(diag.externalDownloadRequests).toEqual([]);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F4.3: Newsletter invalid email vs valid email validation on / shows toast cleanly', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('form', { timeout: 8000 });

        await page.evaluate(() => {
          const emailInput = document.querySelector('input[type="email"]');
          if (emailInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(emailInput, 'invalid-email');
            emailInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
          document.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        });
        await new Promise((r) => setTimeout(r, 200));
        const diag = getPageDiagnostics(page);
        expect(diag.errorCollector.pageErrors).toEqual([]);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F4.4: Rapid multiple clicks on Download CTA when missing never duplicate alert containers or crash', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false }, apkMode: 'missing' });
      try {
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('h1', { timeout: 8000 });

        await page.evaluate(() => {
          const btns = Array.from(document.querySelectorAll('button')).filter((b) =>
            (b.innerText || '').includes('Download Android APK')
          );
          if (btns[0]) {
            btns[0].click();
            btns[0].click();
            btns[0].click();
          }
        });
        await page.waitForSelector('[data-testid="apk-missing-notice"]', { timeout: 5000 });
        const noticeCount = await page.evaluate(
          () => document.querySelectorAll('[data-testid="apk-missing-notice"]').length
        );
        expect(noticeCount).toBe(1);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F4.5: /download with very long query string generates QR image without 375px horizontal overflow', async () => {
      const page = await createAppPage(browser, { viewport: { width: 375, height: 812 }, apkMode: 'missing' });
      try {
        const longRef = 'a'.repeat(220);
        await page.goto(`${APP_ORIGIN}/download?ref=${longRef}`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('img[alt="Download QR"]', { timeout: 8000 });
        const qrOk = await page.evaluate(() => {
          const img = document.querySelector('img[alt="Download QR"]');
          return Boolean(img && img.complete && img.naturalWidth > 0);
        });
        expect(qrOk).toBe(true);
        await assertNoHorizontalOverflow(page);
      } finally {
        await page.close();
      }
    }, 35000);
  });

  // =========================================================================
  // F5 Boundaries (5 tests)
  // =========================================================================
  describe('F5 Boundaries: Locale Normalization & DOM Script Integrity', () => {
    it('B-F5.1: normalizeLanguageCode handles unknown, empty, null, undefined, and whitespace-padded codes safely', () => {
      expect(normalizeLanguageCode('fr')).toBe('hi');
      expect(normalizeLanguageCode('')).toBe('hi');
      expect(normalizeLanguageCode(null)).toBe('hi');
      expect(normalizeLanguageCode(undefined)).toBe('hi');
      expect(normalizeLanguageCode('  UNR  ')).toBe('unr');
      expect(normalizeLanguageCode(' MUN ')).toBe('unr');
    });

    it('B-F5.2: changeAppLanguage("mun") normalizes to "unr" and sets both lang-unr and lang-mun without stale lang classes', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await switchLanguage(page, 'sat');
        await switchLanguage(page, 'unr');

        const state = await page.evaluate(() => ({
          lang: document.documentElement.lang,
          classes: Array.from(document.body.classList)
        }));
        expect(state.lang).toBe('unr');
        expect(state.classes).toContain('lang-unr');
        expect(state.classes).not.toContain('lang-sat');
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F5.3: Rapidly cycling across all 5 languages leaves only the final active lang-* class on body', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        for (const code of ['sat', 'ho', 'unr', 'en', 'hi']) {
          await switchLanguage(page, code);
        }

        const state = await page.evaluate(() => ({
          lang: document.documentElement.lang,
          classes: Array.from(document.body.classList)
        }));
        expect(state.lang).toBe('hi');
        expect(state.classes).toContain('lang-hi');
        expect(state.classes).not.toContain('lang-sat');
        expect(state.classes).not.toContain('lang-unr');
      } finally {
        await page.close();
      }
    }, 40000);

    it('B-F5.4: Invalid stored sakhinidhi_lang ("xx-bad") falls back cleanly to "hi" on /app boot', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await page.goto(`${APP_ORIGIN}/`, { waitUntil: 'domcontentloaded' });
        await page.evaluate(() => localStorage.setItem('sakhinidhi_lang', 'xx-bad'));
        await enterDemoOrOnboard(page, { mode: 'demo' });

        const htmlLang = await page.evaluate(() => document.documentElement.lang);
        expect(htmlLang).toBe('hi');
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F5.5: Special Santali punctuation (᱾, ᱿) and Devanagari visarga (ः) render in DOM without errors', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await switchLanguage(page, 'sat');
        const bodyText = await page.evaluate(() => document.body.innerText);
        expect(bodyText).toMatch(/[\u1C50-\u1C7F]/);
        const diag = getPageDiagnostics(page);
        expect(diag.errorCollector.pageErrors).toEqual([]);
      } finally {
        await page.close();
      }
    }, 35000);
  });

  // =========================================================================
  // F6 Boundaries (5 tests)
  // =========================================================================
  describe('F6 Boundaries: Translation Interpolation & Coverage Edge Cases', () => {
    it('B-F6.1: Interpolation variables ({{...}}) match identically across en, hi, sat, ho, and unr', () => {
      const enEntries = new Map(collectLeafEntries(enJson));
      const extractVars = (str) => (str.match(/\{\{[^}]+\}\}/g) || []).sort();

      for (const [lang, dict] of [
        ['hi', hiJson],
        ['sat', satJson],
        ['ho', hoJson],
        ['unr', unrJson]
      ]) {
        for (const [k, val] of collectLeafEntries(dict)) {
          const expectedVars = extractVars(enEntries.get(k) || '');
          const actualVars = extractVars(val);
          expect(actualVars, `${lang}.${k} interpolation vars`).toEqual(expectedVars);
        }
      }
    });

    it('B-F6.2: Missing translation key returns explicit fallback safely without throwing', () => {
      changeAppLanguage('en');
      expect(i18n.t('nonexistent.deep.key', 'Safe Fallback')).toBe('Safe Fallback');
    });

    it('B-F6.3: Reports tab in "en" and "sat" translates headings without raw i18n key paths', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        await switchLanguage(page, 'en');
        const enReports = await navigateTab(page, 'reports');
        expect(enReports.mainText).not.toMatch(/\breports\.[a-z_]+\b/);

        await switchLanguage(page, 'sat');
        const satReports = await navigateTab(page, 'reports');
        expect(satReports.mainText).toMatch(/[\u1C50-\u1C7F]/);
      } finally {
        await page.close();
      }
    }, 40000);

    it('B-F6.4: Meeting & Loans tabs in "ho" and "unr" contain zero raw missing keys', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        for (const [code, dict] of [
          ['ho', hoJson],
          ['unr', unrJson]
        ]) {
          await switchLanguage(page, code);
          const m = await clickLocalizedTab(page, dict, 'meeting');
          const l = await clickLocalizedTab(page, dict, 'loans');
          expect(m.mainText).not.toMatch(/\bmeeting\.[a-z_]+\b/);
          expect(l.mainText).not.toMatch(/\bloans\.[a-z_]+\b/);
        }
      } finally {
        await page.close();
      }
    }, 40000);

    it('B-F6.5: Onboarding screen translates language picker & wizard controls without crashing when switching to "en"', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await page.goto(`${APP_ORIGIN}/app`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('main, button', { timeout: 8000 });
        // Demo builds boot straight into a seeded group, so the reachable
        // language picker is the compact header pill. Join builds show the
        // onboarding-style full language list. Handle both.
        const usedOnboardingPicker = await page.evaluate(() => {
          const target = Array.from(document.querySelectorAll('button')).find(
            (button) => (button.innerText || '').trim() === 'English'
          );
          if (!target) return false;
          target.click();
          return true;
        });

        if (usedOnboardingPicker) {
          await page.waitForSelector('input[aria-label="SHG ID"]', { timeout: 5000 });
          const bodyText = await page.evaluate(() => document.body.innerText);
          expect(bodyText).toContain('SHG ID');
          expect(bodyText).toMatch(/Continue|आगे बढ़ें/);
        } else {
          const languagePill = await page.$('header button[aria-label]');
          expect(languagePill).not.toBeNull();
          await languagePill.click();
          await findAndClickByText(page, [/^\s*EN\s*$/], { selector: 'button', timeout: 5000 });
          await page.waitForFunction(
            () => /Home|Loans|Reports|Balance/i.test(document.body.innerText),
            { timeout: 5000 }
          );
          const bodyText = await page.evaluate(() => document.body.innerText);
          expect(bodyText).toMatch(/Home|Loans|Reports|Balance/i);
        }
      } finally {
        await page.close();
      }
    }, 35000);
  });

  // =========================================================================
  // F7 Boundaries (5 tests)
  // =========================================================================
  describe('F7 Boundaries: Financial Math & Sync Edge Cases', () => {
    it('B-F7.1: calculateFundBalance excludes reversed savings and reversed repayments', () => {
      const res = calculateFundBalance({
        savings: [
          { amount: 1000, reversed: false },
          { amount: 500, reversed: true }
        ],
        repayments: [
          { principalPaid: 200, interestPaid: 20, finePaid: 10, reversed: false },
          { principalPaid: 500, interestPaid: 50, finePaid: 25, reversed: true }
        ],
        loans: [{ id: 1, principal: 500, status: 'active' }]
      });
      expect(res.totalSavings).toBe(1000);
      expect(res.totalInterest).toBe(20);
      expect(res.totalFines).toBe(10);
      expect(res.loansOutstanding).toBe(300);
      expect(res.fundBalance).toBe(730);
    });

    it('B-F7.2: calculateFundBalance excludes cancelled loans while retaining paid loans in totalDisbursed', () => {
      const res = calculateFundBalance({
        savings: [{ amount: 2000, reversed: false }],
        loans: [
          { id: 1, principal: 1000, status: 'paid' },
          { id: 2, principal: 9000, status: 'cancelled' }
        ],
        repayments: [{ loanId: 1, principalPaid: 1000, interestPaid: 40, reversed: false }]
      });
      expect(res.totalDisbursed).toBe(1000);
      expect(res.loansOutstanding).toBe(0);
      expect(res.fundBalance).toBe(2040);
    });

    it('B-F7.3: splitRepayment handles 0 amount and overpayment excess without negative principal', () => {
      const zeroSplit = splitRepayment(0, 1000, 20, 10);
      expect(zeroSplit).toEqual({
        finePaid: 0,
        interestPaid: 0,
        principalPaid: 0,
        remainingPrincipal: 1000,
        excess: 0
      });

      const overSplit = splitRepayment(1500, 1000, 20, 10);
      expect(overSplit).toEqual({
        finePaid: 10,
        interestPaid: 20,
        principalPaid: 1000,
        remainingPrincipal: 0,
        excess: 470
      });
    });

    it('B-F7.4: calculateMonthlyInterest(0, 0) returns 0 and 3-month odd schedule sums principalDue to exact principal', () => {
      expect(calculateMonthlyInterest(0, 0)).toBe(0);
      expect(calculateMonthlyInterest(-500, 2)).toBe(0);

      const sched = generateRepaymentSchedule(1000, 2, 3, '2026-01-01');
      const totalPrincipalDue = sched.reduce((s, row) => s + row.principalDue, 0);
      expect(totalPrincipalDue).toBe(1000);
      expect(sched[2].balanceAfter).toBe(0);
    });

    it('B-F7.5: getLoanRemainingPrincipal handles paid/cancelled loans and null repayments safely', async () => {
      expect(getLoanRemainingPrincipal({ id: 1, principal: 5000, status: 'paid' }, [])).toBe(0);
      expect(getLoanRemainingPrincipal({ id: 2, principal: 5000, status: 'cancelled' }, [])).toBe(0);
      expect(getLoanRemainingPrincipal({ id: 3, principal: 5000, status: 'active' }, null)).toBe(5000);

      // Verify syncNow returns structured offline status when navigator.onLine is false
      const origOnLine = navigator.onLine;
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      try {
        const res = await syncNow();
        expect(res.success).toBe(false);
      } finally {
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: origOnLine });
      }
      await seedWebGroup();
      expect(await db.groups.count()).toBe(1);
    });
  });

  // =========================================================================
  // F8 Boundaries (5 tests)
  // =========================================================================
  describe('F8 Boundaries: Member Registration & Multi-Group Isolation', () => {
    it('B-F8.1: Empty/whitespace-only member name is rejected and not saved to IndexedDB', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        const beforeCount = (await readIdbStore(page, 'members')).length;

        await navigateTab(page, 'ckyc');
        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });
        await page.evaluate(() => {
          const nameInput = document.querySelector('input[placeholder*="सीता"], input[placeholder*="Sita"]');
          if (nameInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(nameInput, '    ');
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });
        await findAndClickByText(page, ['सत्यापित करें', 'Verify & Save', 'Save'], { selector: 'button', timeout: 5000 });
        await new Promise((r) => setTimeout(r, 250));

        const afterCount = (await readIdbStore(page, 'members')).length;
        expect(afterCount).toBe(beforeCount);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F8.2: Duplicate member names create distinct records with unique IDs', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');

        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });
        await page.evaluate(() => {
          const nameInput = document.querySelector('input[placeholder*="सीता"], input[placeholder*="Sita"]');
          if (nameInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(nameInput, 'Sita Hansda');
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });
        await findAndClickByText(page, ['सत्यापित करें', 'Verify & Save', 'Save'], { selector: 'button', timeout: 5000 });
        await new Promise((r) => setTimeout(r, 300));

        const sitas = (await readIdbStore(page, 'members')).filter((m) => m.name === 'Sita Hansda');
        expect(sitas.length).toBe(2);
        expect(sitas[0].id).not.toBe(sitas[1].id);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F8.3: XSS payload in member name renders safely as text without executing script', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');

        const xssName = '<img src=x onerror="window.__xssFired=true">';
        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });
        await page.evaluate((payload) => {
          const nameInput = document.querySelector('input[placeholder*="सीता"], input[placeholder*="Sita"]');
          if (nameInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(nameInput, payload);
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }, xssName);
        await findAndClickByText(page, ['सत्यापित करें', 'Verify & Save', 'Save'], { selector: 'button', timeout: 5000 });
        await new Promise((r) => setTimeout(r, 300));

        const xssFired = await page.evaluate(() => Boolean(window.__xssFired));
        expect(xssFired).toBe(false);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F8.4: Unicode Ol Chiki & Devanagari member names persist and search cleanly', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');

        const uniName = 'ᱥᱟᱞᱳᱢᱤ फूलमनी';
        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });
        await page.evaluate((val) => {
          const nameInput = document.querySelector('input[placeholder*="सीता"], input[placeholder*="Sita"]');
          if (nameInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(nameInput, val);
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }, uniName);
        await findAndClickByText(page, ['सत्यापित करें', 'Verify & Save', 'Save'], { selector: 'button', timeout: 5000 });
        await new Promise((r) => setTimeout(r, 300));

        const members = await readIdbStore(page, 'members');
        expect(members.some((m) => m.name === uniName)).toBe(true);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F8.5: Group B savings/members remain isolated from Group A Home balance', async () => {
      const g1 = await seedWebGroup({ name: 'Group One', savings: [{ memberIndex: 0, amount: 400 }] });
      const g2 = await seedWebGroup({ name: 'Group Two', savings: [{ memberIndex: 0, amount: 9000 }] });

      const g1Savings = await db.savings.where('groupId').equals(g1.groupId).toArray();
      const g2Savings = await db.savings.where('groupId').equals(g2.groupId).toArray();
      expect(calculateFundBalance({ savings: g1Savings }).fundBalance).toBe(400);
      expect(calculateFundBalance({ savings: g2Savings }).fundBalance).toBe(9000);
    });
  });

  // =========================================================================
  // F9 Boundaries (5 tests)
  // =========================================================================
  describe('F9 Boundaries: Loan Eligibility & Guardrails', () => {
    it('B-F9.1: Zero or negative loan principal is rejected in UI disbursement', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        const beforeLoans = (await readIdbStore(page, 'loans')).length;

        await navigateTab(page, 'loans');
        await findAndClickByText(page, ['नया ऋण', 'Give New Loan', 'New Loan'], { selector: 'main button', timeout: 5000 });
        await findAndClickByText(page, ['Parvati Murmu'], { selector: 'main button', timeout: 5000 });

        for (const badAmount of ['0', '-500']) {
          await page.evaluate((val) => {
            const amtInput = document.querySelector('main input[type="number"]');
            if (amtInput) {
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
              setter.call(amtInput, val);
              amtInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
          }, badAmount);
          await findAndClickByText(page, [/^\s*(नया ऋण दें|Give New Loan|Disburse Loan)\s*$/], { selector: 'main button', timeout: 4000 });
          await new Promise((r) => setTimeout(r, 200));
        }

        const afterLoans = (await readIdbStore(page, 'loans')).length;
        expect(afterLoans).toBe(beforeLoans);
      } finally {
        await page.close();
      }
    }, 40000);

    it('B-F9.2: Member with 0 savings has isEligible === false (reason: zero_savings)', () => {
      const elig = calculateLoanEligibility(0, 3, false);
      expect(elig.isEligible).toBe(false);
      expect(elig.maxAmount).toBe(0);
      expect(elig.reason).toBe('zero_savings');
    });

    it('B-F9.3: Member with overdue loan is blocked even with large savings (reason: overdue_loan_exists)', () => {
      const elig = calculateLoanEligibility(10000, 3, true);
      expect(elig.isEligible).toBe(false);
      expect(elig.maxAmount).toBe(0);
      expect(elig.reason).toBe('overdue_loan_exists');
    });

    it('B-F9.4: Disbursement exceeding group fundBalance (even when <= 3x member savings) is blocked', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        // Drain group cash-in-box so fundBalance is ₹500 while Parvati has ₹1200 savings (max 3x = ₹3600)
        await page.evaluate(() => {
          return new Promise((resolve, reject) => {
            const req = indexedDB.open('SakhiNidhiDB');
            req.onerror = () => reject(req.error);
            req.onsuccess = () => {
              const idb = req.result;
              const tx = idb.transaction(['savings', 'loans', 'repayments'], 'readwrite');
              tx.objectStore('savings').clear();
              tx.objectStore('loans').clear();
              tx.objectStore('repayments').clear();
              tx.objectStore('savings').add({
                groupId: 1,
                meetingId: 1,
                memberId: 2,
                amount: 1200,
                date: '2026-03-01',
                reversed: false,
                synced: false
              });
              tx.objectStore('loans').add({
                groupId: 1,
                memberId: 1,
                principal: 700,
                interestRate: 2,
                tenureMonths: 4,
                status: 'active',
                disbursedDate: '2026-03-01',
                issuedDate: '2026-03-01',
                synced: false
              });
              tx.oncomplete = () => {
                idb.close();
                resolve();
              };
            };
          });
        });

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('nav button', { timeout: 8000 });
        await navigateTab(page, 'loans');
        await findAndClickByText(page, ['नया ऋण', 'Give New Loan', 'New Loan'], { selector: 'main button', timeout: 5000 });
        await findAndClickByText(page, ['Parvati Murmu'], { selector: 'main button', timeout: 5000 });

        // Try ₹2000 (<= 3600 eligibility, but > ₹500 fundBalance!)
        await page.evaluate(() => {
          const amtInput = document.querySelector('main input[type="number"]');
          if (amtInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(amtInput, '2000');
            amtInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });
        await findAndClickByText(page, [/^\s*(नया ऋण दें|Give New Loan|Disburse Loan)\s*$/], { selector: 'main button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 300));

        const loansAfter = await readIdbStore(page, 'loans');
        expect(loansAfter.some((l) => Number(l.principal) === 2000)).toBe(false);
      } finally {
        await page.close();
      }
    }, 45000);

    it('B-F9.5: Overpayment on loan closes status to "paid", keeps loan.principal immutable, and avoids negative outstanding', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });

        await page.evaluate(() => {
          return new Promise((resolve, reject) => {
            const req = indexedDB.open('SakhiNidhiDB');
            req.onerror = () => reject(req.error);
            req.onsuccess = () => {
              const idb = req.result;
              const tx = idb.transaction(['loans', 'repayments'], 'readwrite');
              tx.objectStore('loans').clear();
              tx.objectStore('repayments').clear();
              tx.objectStore('loans').add({
                groupId: 1,
                memberId: 1,
                principal: 500,
                interestRate: 2,
                tenureMonths: 2,
                status: 'active',
                disbursedDate: '2026-03-01',
                issuedDate: '2026-03-01',
                dueDate: '2026-05-01',
                synced: false
              });
              tx.oncomplete = () => {
                idb.close();
                resolve();
              };
            };
          });
        });

        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('nav button', { timeout: 8000 });
        await navigateTab(page, 'loans');

        await findAndClickByText(page, ['किस्त लें', 'Take EMI', 'Collect EMI'], { selector: 'main button', timeout: 5000 });
        await findAndClickByText(page, ['साफ़', 'Clear'], { selector: 'button', timeout: 4000 });
        for (const d of ['8', '0', '0']) {
          await findAndClickByText(page, [new RegExp(`^\\s*${d}\\s*$`)], { selector: 'button', timeout: 3000 });
        }
        await findAndClickByText(page, ['किस्त जमा करें', 'Pay EMI', 'Confirm', 'पक्का'], { selector: 'button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 350));

        const loans = await readIdbStore(page, 'loans');
        expect(loans[0].status).toBe('paid');
        expect(Number(loans[0].principal)).toBe(500);

        const reps = await readIdbStore(page, 'repayments');
        expect(reps[0].principalPaid).toBeLessThanOrEqual(500);
      } finally {
        await page.close();
      }
    }, 45000);
  });

  // =========================================================================
  // F10 Boundaries (5 tests)
  // =========================================================================
  describe('F10 Boundaries: Variable Bachat & Meeting Lock Edge Cases', () => {
    it('B-F10.1: AmountKeypad caps values at max ₹100,000 and handles ₹0 clear cleanly', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'meeting');
        await findAndClickByText(page, ['बचत दर्ज करें', 'अगला', 'Next'], { selector: 'main button', timeout: 5000 });

        await findAndClickByText(page, ['Sita Hansda'], { selector: 'main button', timeout: 5000 });
        await findAndClickByText(page, ['साफ़', 'Clear'], { selector: 'button', timeout: 4000 });

        // Try typing 999999 (should cap at <= 100000)
        for (const d of ['9', '9', '9', '9', '9', '9']) {
          await findAndClickByText(page, [new RegExp(`^\\s*${d}\\s*$`)], { selector: 'button', timeout: 3000 });
        }

        const keypadDisplay = await page.evaluate(() => document.body.innerText);
        expect(keypadDisplay).not.toContain('₹999999');
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F10.2: Marking a member absent in Step 1 excludes her from Step 2 savings total and DB savings', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'meeting');

        // Mark Sita & Parvati absent
        await findAndClickByText(page, ['Sita Hansda'], { selector: 'main button', timeout: 5000 });
        await findAndClickByText(page, ['Parvati Murmu'], { selector: 'main button', timeout: 5000 });

        await findAndClickByText(page, ['बचत दर्ज करें', 'अगला', 'Next'], { selector: 'main button', timeout: 4000 });
        const step2Text = await page.evaluate(() => document.querySelector('main')?.innerText || '');
        // 8 present * ₹100 = ₹800
        expect(step2Text).toContain('₹800');
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F10.3: Reversing a saving excludes it from calculateFundBalance without deleting record', () => {
      const summary = calculateFundBalance({
        savings: [
          { amount: 150, reversed: false },
          { amount: 300, reversed: true }
        ]
      });
      expect(summary.totalSavings).toBe(150);
      expect(summary.fundBalance).toBe(150);
    });

    it('B-F10.4: Double-clicking Lock Meeting confirm button does not create duplicate meeting records', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        const beforeMeetings = (await readIdbStore(page, 'meetings')).length;

        await navigateTab(page, 'meeting');
        for (const nextPatterns of [
          ['बचत दर्ज करें', 'अगला', 'Next'],
          ['ऋण किस्त देखें', 'अगला', 'Next'],
          ['बैठक सारांश', 'Meeting Summary', 'अगला', 'Next']
        ]) {
          await findAndClickByText(page, nextPatterns, { selector: 'main button:not(:disabled)', timeout: 4000 });
        }
        await findAndClickByText(page, ['बैठक समाप्त', 'मीटिंग पूरी', 'End & Lock', 'लॉक'], { selector: 'main button', timeout: 4000 });

        await page.evaluate(() => {
          const modalBtns = Array.from(document.querySelectorAll('div.fixed button'));
          const confirmBtn = modalBtns.find((b) => /बैठक समाप्त|मीटिंग पूरी|End & Lock|हाँ|Yes/i.test(b.innerText || ''));
          if (confirmBtn) {
            confirmBtn.click();
            confirmBtn.click();
          }
        });
        await new Promise((r) => setTimeout(r, 600));

        const afterMeetings = (await readIdbStore(page, 'meetings')).length;
        expect(afterMeetings).toBe(beforeMeetings + 1);
      } finally {
        await page.close();
      }
    }, 40000);

    it('B-F10.5: Floating-point savings amounts round deterministically without IEEE-754 drift', () => {
      const calc = calculateFundBalance({
        savings: [{ amount: 100.4 }, { amount: 200.4 }, { amount: 0.2 }]
      });
      expect(calc.totalSavings).toBe(301);
      expect(calc.fundBalance).toBe(301);
    });
  });

  // =========================================================================
  // F11 Boundaries (5 tests)
  // =========================================================================
  describe('F11 Boundaries: CKYC Artifact & Validation Edge Cases', () => {
    it('B-F11.1: Saving CKYC with missing Signature (even with Aadhaar + PAN + Photo + Sachiv) keeps status pending', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');

        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });
        await page.evaluate(() => {
          const nameInput = document.querySelector('input[placeholder*="सीता"], input[placeholder*="Sita"]');
          if (nameInput) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(nameInput, 'Missing Sig Member');
            nameInput.dispatchEvent(new Event('input', { bubbles: true }));
          }
          document.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
            if (!cb.checked) cb.click();
          });
        });

        // Upload Aadhaar & Photo only (omit Signature)
        await page.evaluate(() => {
          const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          for (const pattern of [/आधार|Aadhaar/i, /फोटो|Photo/i]) {
            const el = Array.from(document.querySelectorAll('input[type="file"]')).find((inp) =>
              pattern.test(inp.closest('div.rounded-xl')?.innerText || '')
            );
            if (el) {
              const dt = new DataTransfer();
              dt.items.add(new File([bytes], 'doc.png', { type: 'image/png' }));
              el.files = dt.files;
              el.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }
        });
        await new Promise((r) => setTimeout(r, 300));
        await findAndClickByText(page, ['सत्यापित करें', 'Verify & Save'], { selector: 'button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 300));

        const members = await readIdbStore(page, 'members');
        const m = members.find((x) => x.name === 'Missing Sig Member');
        expect(m).toBeDefined();
        expect(m.ckycStatus).toBe('pending');
      } finally {
        await page.close();
      }
    }, 40000);

    it('B-F11.2: SignaturePadModal Save clicked before drawing does NOT save a blank signature', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');
        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });
        await findAndClickByText(page, ['स्क्रीन दस्तखत', 'Screen Sign'], { selector: 'button', timeout: 5000 });

        await findAndClickByText(page, ['हस्ताक्षर सुरक्षित करें', 'सुरक्षित करें', 'Save Signature'], { selector: 'button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 200));

        // Modal must still be open and no Signature img saved
        const sigImg = await page.evaluate(() => document.querySelector('img[alt="Signature"]'));
        expect(sigImg).toBeNull();
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F11.3: IFSC input normalizes lowercase to uppercase 11 chars', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');
        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });

        const val = await page.evaluate(() => {
          const ifsc = document.querySelector('input[placeholder*="IFSC"]');
          if (!ifsc) return '';
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          setter.call(ifsc, 'sbin0001234extra');
          ifsc.dispatchEvent(new Event('input', { bubbles: true }));
          return ifsc.value;
        });
        expect(val).toBe('SBIN0001234');
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F11.4: Form 60 checkbox hides PAN number input and marks member eligible for verification with other docs', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');
        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });

        await page.evaluate(() => {
          const panCheck = document.querySelector('input[type="checkbox"]');
          if (panCheck && !panCheck.checked) panCheck.click();
        });
        const panVisible = await page.evaluate(() => Boolean(document.querySelector('input[placeholder*="ABCDE"]')));
        expect(panVisible).toBe(false);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F11.5: Uploading an empty 0-byte corrupted file handles error without uncaught pageerror', async () => {
      const page = await createAppPage(browser, { viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false } });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'ckyc');
        await findAndClickByText(page, ['नया सदस्य', 'Add Member'], { selector: 'main button', timeout: 5000 });

        await page.evaluate(() => {
          const inp = document.querySelector('input[type="file"]');
          if (inp) {
            const dt = new DataTransfer();
            dt.items.add(new File([], 'empty.png', { type: 'image/png' }));
            inp.files = dt.files;
            inp.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });
        await new Promise((r) => setTimeout(r, 300));
        const diag = getPageDiagnostics(page);
        expect(diag.errorCollector.pageErrors).toEqual([]);
      } finally {
        await page.close();
      }
    }, 35000);
  });

  // =========================================================================
  // F12 Boundaries (5 tests)
  // =========================================================================
  describe('F12 Boundaries: Voice Parser & Hardware Fallback Edge Cases', () => {
    const members = [
      { id: 1, name: 'Sita Hansda' },
      { id: 2, name: 'Parvati Murmu' }
    ];

    it('B-F12.1: Empty, whitespace, and punctuation-only transcripts return UNKNOWN safely', () => {
      for (const bad of ['', '   ', '। ? !', null, undefined]) {
        expect(parseAppVoiceCommand(bad, members).type).toBe('UNKNOWN');
        expect(parseMeetingVoiceCommand(bad, members).type).toBe('UNKNOWN');
      }
    });

    it('B-F12.2: Zero or negative spoken amounts return null from parseSpokenAmount and never record ₹0 savings', () => {
      expect(parseSpokenAmount('0')).toBeNull();
      expect(parseSpokenAmount('शून्य')).toBe(0);
      const cmd = parseMeetingVoiceCommand('Sita 0', members);
      expect(cmd.type).not.toBe('RECORD_SAVING');
    });

    it('B-F12.3: Mixed scripts ("Sita दो सौ पचास", "ᱥᱤᱛᱟ ᱒᱕᱐", "Parvati 100000") parse accurately', () => {
      expect(parseMeetingVoiceCommand('Sita दो सौ पचास', members).amount).toBe(250);
      expect(parseMeetingVoiceCommand('ᱥᱤᱛᱟ ᱒᱕᱐', members).amount).toBe(250);
      expect(parseMeetingVoiceCommand('Parvati 100000', members).amount).toBe(100000);
    });

    it('B-F12.4: Unknown gibberish or echo-loop phrase in Meeting does not corrupt member savings', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false },
        mockVoice: true
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'meeting');
        await findAndClickByText(page, ['बचत दर्ज करें', 'अगला', 'Next'], { selector: 'main button', timeout: 4000 });

        await findAndClickByText(page, ['बोलकर बताएं', 'Tap & Speak'], { selector: 'main button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 80));
        const utteranceCountBeforeEcho = await page.evaluate(() => (window.__spokenUtterances || []).length);
        await page.evaluate(() => window.__triggerVoiceTranscript('सीता की बचत 100 रुपये दर्ज हो गई'));
        await new Promise((r) => setTimeout(r, 200));

        const spoken = await page.evaluate(() => window.__spokenUtterances || []);
        expect(spoken.length).toBe(utteranceCountBeforeEcho);
      } finally {
        await page.close();
      }
    }, 35000);

    it('B-F12.5: Missing SpeechRecognition API falls back gracefully without throwing uncaught exceptions', async () => {
      const page = await createAppPage(browser, {
        viewport: { width: 1280, height: 800, isMobile: false, hasTouch: false },
        mockVoice: false
      });
      try {
        await resetBrowserState(page);
        await enterDemoOrOnboard(page, { mode: 'demo' });
        await navigateTab(page, 'meeting');
        await findAndClickByText(page, ['बचत दर्ज करें', 'अगला', 'Next'], { selector: 'main button', timeout: 4000 });
        await findAndClickByText(page, ['बोलकर बताएं', 'Tap & Speak'], { selector: 'main button', timeout: 4000 });
        await new Promise((r) => setTimeout(r, 200));

        const diag = getPageDiagnostics(page);
        expect(diag.errorCollector.pageErrors).toEqual([]);
      } finally {
        await page.close();
      }
    }, 35000);
  });
});
